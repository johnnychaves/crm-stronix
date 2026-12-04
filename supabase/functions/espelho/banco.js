// Todo o SQL da função. `q(texto, params)` devolve as linhas (array).
// No Deno é o `sql.unsafe` do pacote postgres; nos testes, um Postgres local.

// Mesma gravação da carga inicial: não volta dado para trás.
const UPSERT = `
with r as (
  insert into espelho.documentos (caminho, colecao, tenant_id, doc_id, pai, dados, criado_em, atualizado_em, copiado_em, apagado_em)
  select r.caminho, r.colecao, r.tenant_id, r.doc_id, r.pai, r.dados, r.criado_em, r.atualizado_em, now(), null
  from jsonb_to_recordset($1::jsonb) as r(caminho text, colecao text, tenant_id text, doc_id text, pai text,
                                           dados jsonb, criado_em timestamptz, atualizado_em timestamptz)
  on conflict (caminho) do update set
    colecao = excluded.colecao, tenant_id = excluded.tenant_id, doc_id = excluded.doc_id, pai = excluded.pai,
    dados = excluded.dados,
    criado_em = coalesce(excluded.criado_em, espelho.documentos.criado_em),
    atualizado_em = excluded.atualizado_em, copiado_em = excluded.copiado_em, apagado_em = null
  where espelho.documentos.copiado_em <= excluded.copiado_em
    and (espelho.documentos.atualizado_em is null or excluded.atualizado_em is null
         or espelho.documentos.atualizado_em <= excluded.atualizado_em)
  returning 1)
select count(*)::int as n from r`;

const PASSADA = `id, inicio, fim, erro, cursor`;

export function banco(q) {
  return {
    async ultimaPassada() {
      const [p] = await q(`select ${PASSADA} from espelho.copias
        where tipo = 'continua' and colecao is null order by inicio desc limit 1`);
      return p || null;
    },

    async abrirPassada(cursor) {
      const [p] = await q(`insert into espelho.copias (tipo, cursor) values ('continua', $1::jsonb)
        returning ${PASSADA}`, [JSON.stringify(cursor)]);
      return p;
    },

    // Trava a passada até `ate`, para duas chamadas não andarem juntas.
    async travar(id, ate) {
      const r = await q(`update espelho.copias
        set cursor = cursor || jsonb_build_object('trava_ate', $2::text)
        where id = $1 and fim is null and erro is null
          and coalesce((cursor->>'trava_ate')::timestamptz, '-infinity') < now()
        returning id`, [id, ate]);
      return r.length === 1;
    },

    async salvar(id, cursor, { lidos = 0, gravados = 0, apagados = 0 } = {}) {
      await q(`update espelho.copias set cursor = $2::jsonb,
        lidos = lidos + $3, gravados = gravados + $4, apagados = apagados + $5 where id = $1`,
      [id, JSON.stringify(cursor), lidos, gravados, apagados]);
    },

    async fechar(id, cursor, erro = null) {
      await q(`update espelho.copias set cursor = $2::jsonb, fim = now(), erro = $3 where id = $1`,
        [id, JSON.stringify(cursor), erro]);
    },

    async gravarLinhas(linhas) {
      if (!linhas.length) return 0;
      const [r] = await q(UPSERT, [JSON.stringify(linhas)]);
      return r.n;
    },

    // Marca como apagado o que a passada não viu. Recusa quando seria apagar
    // demais de uma vez (sinal de leitura errada, não de exclusão de verdade).
    async marcarApagados(colecao, inicio, { minimo = 10, fracao = 0.2 } = {}) {
      const [c] = await q(`select count(*) filter (where copiado_em < $2)::int as some,
          count(*)::int as total
        from espelho.documentos where colecao = $1 and apagado_em is null`, [colecao, inicio]);
      if (c.some > Math.max(minimo, c.total * fracao)) return { recusado: true, n: c.some };
      if (!c.some) return { n: 0 };
      const r = await q(`update espelho.documentos set apagado_em = now()
        where colecao = $1 and apagado_em is null and copiado_em < $2 returning 1`, [colecao, inicio]);
      return { n: r.length };
    },

    async colecoesConhecidas() {
      return (await q(`select distinct colecao from espelho.documentos`)).map((r) => r.colecao);
    },

    async academias() {
      return (await q(`select distinct tenant_id from espelho.documentos where tenant_id is not null`))
        .map((r) => r.tenant_id);
    },

    // Uma linha por coleção de verdade (pai + nome), com quantos estão vivos.
    async contagens() {
      return q(`select pai, colecao, tenant_id, (count(*) filter (where apagado_em is null))::int as n
        from espelho.documentos group by 1, 2, 3 order by 1 nulls first, 2`);
    },

    async gravarConferencia(dia, linhas) {
      await q(`delete from espelho.conferencias where dia = $1 and medida = 'documentos'`, [dia]);
      if (!linhas.length) return;
      await q(`insert into espelho.conferencias (dia, tenant_id, colecao, medida, firestore, espelho)
        select $1::date, r.tenant_id, r.colecao, 'documentos', r.firestore, r.espelho
        from jsonb_to_recordset($2::jsonb) as r(tenant_id text, colecao text, firestore numeric, espelho numeric)`,
      [dia, JSON.stringify(linhas)]);
    },
  };
}
