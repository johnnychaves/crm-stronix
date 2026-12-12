// O que a cópia pede ao Postgres, num lugar só. Recebe `consulta(texto, params)`
// e devolve as linhas; assim os testes trocam o banco por um falso em memória.

const UPSERT = `
with u as (
  insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, criado_em, atualizado_em, copiado_em, apagado_em)
  select r.caminho, r.colecao, r.tenant_id, r.doc_id, r.pai, r.dados, r.criado_em, r.atualizado_em, $2::timestamptz, null
  from jsonb_to_recordset($1::text::jsonb) as r(caminho text, colecao text, tenant_id text, doc_id text, pai text,
                                          dados jsonb, criado_em timestamptz, atualizado_em timestamptz)
  on conflict (caminho) do update set
    colecao = excluded.colecao, tenant_id = excluded.tenant_id, doc_id = excluded.doc_id, pai = excluded.pai,
    dados = excluded.dados, criado_em = coalesce(excluded.criado_em, espelho.documentos.criado_em),
    atualizado_em = excluded.atualizado_em, copiado_em = excluded.copiado_em, apagado_em = null
  where espelho.documentos.copiado_em <= excluded.copiado_em
  returning 1
) select count(*)::int as n from u`;

const iso = (v) => (v == null ? null : new Date(v).toISOString());

export function criarBanco(consulta) {
  const um = async (texto, params) => (await consulta(texto, params))[0] || null;

  return {
    async copiaAberta(tipo) {
      const r = await um(
        `select id, inicio, erro from espelho.copias where tipo = $1 and fim is null order by id desc limit 1`, [tipo]);
      return r ? { id: Number(r.id), inicio: iso(r.inicio), erro: r.erro ?? null } : null;
    },

    // Fecha a cópia com erro. O erro que ela já tinha fica no fim do texto.
    async fecharCopia(id, { erro }) {
      await consulta(
        `update espelho.copias set fim = now(),
           erro = case when erro is null then $2 else $2 || ': ' || erro end,
           cursor = coalesce(cursor, '{}'::jsonb) - 'ocupado_ate' where id = $1`, [id, erro]);
    },

    // Última cópia do tipo terminada sem erro depois de `desde`.
    async ultimaFeita(tipo, desdeIso) {
      const r = await um(
        `select id, inicio, fim from espelho.copias
          where tipo = $1 and fim is not null and erro is null and inicio >= $2::timestamptz
          order by inicio desc limit 1`, [tipo, desdeIso]);
      return r ? { id: Number(r.id), inicio: iso(r.inicio), fim: iso(r.fim) } : null;
    },

    async novaCopia(tipo, cursor) {
      const r = await um(
        `insert into espelho.copias (tipo, cursor) values ($1, $2::text::jsonb) returning id, inicio`,
        [tipo, JSON.stringify(cursor)]);
      return { id: Number(r.id), inicio: iso(r.inicio) };
    },

    // Pega a vez da cópia: só quando ninguém está com ela (prazo vencido ou vazio).
    // Devolve o cursor, ou null se outra execução está rodando.
    async tomarVez(id, ateIso, agoraIso) {
      const r = await um(
        `update espelho.copias
            set cursor = jsonb_set(coalesce(cursor, '{}'::jsonb), '{ocupado_ate}', to_jsonb($2::text))
          where id = $1 and fim is null
            and (cursor->>'ocupado_ate' is null or (cursor->>'ocupado_ate')::timestamptz < $3::timestamptz)
          returning cursor`, [id, ateIso, agoraIso]);
      return r ? r.cursor : null;
    },

    async salvar(id, cursor, { lidos = 0, gravados = 0, apagados = 0 } = {}) {
      await consulta(
        `update espelho.copias set cursor = $2::text::jsonb,
           lidos = lidos + $3, gravados = gravados + $4, apagados = apagados + $5 where id = $1`,
        [id, JSON.stringify(cursor), lidos, gravados, apagados]);
    },

    async terminar(id, cursor) {
      await consulta(
        `update espelho.copias set fim = now(), erro = null, cursor = $2::text::jsonb where id = $1`,
        [id, JSON.stringify(cursor)]);
    },

    async registrarErro(id, mensagem) {
      await consulta(
        `update espelho.copias set erro = $2,
           cursor = coalesce(cursor, '{}'::jsonb) - 'ocupado_ate' where id = $1`, [id, mensagem]);
    },

    async gravar(linhas, copiadoEmIso) {
      if (!linhas.length) return 0;
      const r = await um(UPSERT, [JSON.stringify(linhas), copiadoEmIso]);
      return r ? Number(r.n) : 0;
    },

    async paresNoEspelho() {
      const linhas = await consulta(
        `select distinct pai, colecao from espelho.documentos where apagado_em is null`, []);
      return linhas.map((l) => ({ pai: l.pai, colecao: l.colecao }));
    },

    async tenantsNoEspelho() {
      const linhas = await consulta(
        `select distinct tenant_id from espelho.documentos where tenant_id is not null`, []);
      return linhas.map((l) => l.tenant_id);
    },

    // Quantos ativos a coleção tem e quantos não foram vistos desde `antes`.
    async contarApagaveis(pai, colecao, antesIso) {
      const r = await um(
        `select count(*)::int as ativos,
                count(*) filter (where copiado_em < $3::timestamptz)::int as candidatos
           from espelho.documentos
          where pai is not distinct from $1 and colecao = $2 and apagado_em is null`,
        [pai, colecao, antesIso]);
      return { ativos: Number(r?.ativos || 0), candidatos: Number(r?.candidatos || 0) };
    },

    async contarAtivos(pai, colecao) {
      const r = await um(
        `select count(*)::int as n from espelho.documentos
          where pai is not distinct from $1 and colecao = $2 and apagado_em is null`, [pai, colecao]);
      return Number(r?.n || 0);
    },

    // Amostra ao acaso do espelho, para a conferência ler de novo no Firestore.
    async amostra(n) {
      const linhas = await consulta(
        `select caminho, dados, copiado_em from espelho.documentos
          where apagado_em is null order by random() limit $1`, [n]);
      return linhas.map((l) => ({ caminho: l.caminho, dados: l.dados, copiado_em: iso(l.copiado_em) }));
    },

    async gravarConferencias(dia, linhas) {
      if (!linhas.length) return;
      await consulta(
        `insert into espelho.conferencias (dia, tenant_id, colecao, medida, firestore, espelho)
         select $1::date, r.tenant_id, r.colecao, r.medida, r.firestore, r.espelho
           from jsonb_to_recordset($2::text::jsonb)
             as r(tenant_id text, colecao text, medida text, firestore numeric, espelho numeric)`,
        [dia, JSON.stringify(linhas)]);
    },

    async marcarApagados(pai, colecao, antesIso) {
      const r = await um(
        `with u as (
           update espelho.documentos set apagado_em = now()
            where pai is not distinct from $1 and colecao = $2 and apagado_em is null
              and copiado_em < $3::timestamptz
           returning 1
         ) select count(*)::int as n from u`, [pai, colecao, antesIso]);
      return Number(r?.n || 0);
    },

    // As medidas que não bateram num dia: 'amostra' ou o caminho da coleção.
    async diferencasDoDia(dia) {
      const linhas = await consulta(
        `select distinct case when medida = 'amostra' then 'amostra' else colecao end as chave
           from espelho.conferencias where dia = $1::date and not bate`, [dia]);
      return linhas.map((l) => l.chave);
    },

    // A conferência das tabelas da Gestão (schema gestao) contra o espelho. A
    // função do banco preenche o que mudou antes de comparar. Só contagens e somas.
    async conferirTabelas(dia) {
      const linhas = await consulta(
        `select academia_id, tabela, medida, no_espelho, na_tabela, bate
           from espelho.conferir_tabelas($1::date)`, [dia]);
      const n = (v) => (v == null ? null : Number(v));
      return linhas.map((l) => ({
        academia_id: l.academia_id ?? null, tabela: l.tabela, medida: l.medida,
        no_espelho: n(l.no_espelho), na_tabela: n(l.na_tabela), bate: Boolean(l.bate),
      }));
    },

    // As medidas das tabelas que não bateram num dia, como 'tabela:medida'.
    async diferencasDasTabelas(dia) {
      const linhas = await consulta(
        `select distinct tabela || ':' || medida as chave
           from espelho.conferencias_tabelas where dia = $1::date and not bate`, [dia]);
      return linhas.map((l) => l.chave);
    },

    async temConferencia(dia) {
      const r = await um(`select exists(select 1 from espelho.conferencias where dia = $1::date) as tem`, [dia]);
      return Boolean(r?.tem);
    },

    // Reserva o aviso do dia. Devolve o id quando é para mandar: aviso novo, ou
    // um que ficou sem ser enviado. O aviso já enviado não volta no mesmo dia.
    async reservarAlerta(dia, chave, assunto) {
      const r = await um(
        `insert into espelho.alertas (dia, chave, assunto) values ($1::date, $2, $3)
         on conflict (dia, chave) do update
           set tentativas = espelho.alertas.tentativas + 1, assunto = excluded.assunto, erro = null
           where espelho.alertas.enviado_em is null
         returning id`, [dia, chave, assunto]);
      return r ? Number(r.id) : null;
    },

    async marcarAlerta(id, erro) {
      await consulta(
        `update espelho.alertas set enviado_em = case when $2::text is null then now() end, erro = $2
          where id = $1`, [id, erro]);
    },
  };
}
