// Regras de LEITURA das tabelas da STRONIX Gestão (etapa 4, passo 2 do plano da
// divisão). Cada tabela diz quem a lê, com as mesmas contas do firestore.rules
// (o `allow read` da coleção de origem). As funções privado.* espelham as do
// firestore.rules com o mesmo nome: pode, podePadrao, alcanceTudo, atende,
// escreveNoLead, mexeNoFinanceiro, daAula e professorDeFabrica.
//
// Gravar não passa por aqui: nenhuma tabela recebe insert, update nem delete
// do navegador. As gravações chegam no passo 3, em funções do banco (uma por
// ação, como vender ou receber), que conferem as regras de gravar.
//
// Toda regra já parte da academia do token e da academia não bloqueada
// (inTenant e tenantActive). As exceções dizem isso no campo `base`.

const modulo = "privado.tem_modulo('faltosos')";
const pode = (...ps) => `privado.pode(array[${ps.map((p) => `'${p}'`).join(', ')}])`;
const metasOuGerencial = `(privado.atende() or ${pode('cfg.metas', 'tela.gerencial')})`;
const financeiro = (dono) =>
  `${modulo} and privado.mexe_no_financeiro() and (privado.alcance_tudo('financeiro') or ${dono} = privado.uid())`;

// base: 'ativa' (inTenant e tenantActive, o padrão), 'academia' (só inTenant).
// leitura: a condição a mais, ou null quando basta a base.
export const REGRAS = {
  academias: { especial: 'academias' },
  usuarios: { base: 'academia', leitura: null },
  perfis: { base: 'academia', leitura: modulo },
  equipe: { leitura: pode('cfg.equipe') },

  leads: { leitura: null },
  interacoes: { leitura: null },
  origens: { leitura: null },
  etapas: { leitura: null },
  etiquetas: { leitura: null },
  motivos_perda: { leitura: null },
  dores: { leitura: null },
  funis: { leitura: null },
  modalidades: { leitura: null },
  unidades: { leitura: null },
  professores: { leitura: null },
  planos: { leitura: null },
  contratos: { leitura: null },
  agendamentos: { leitura: null },
  exp_vagas: { leitura: null },
  agenda_grades: { leitura: null },
  meta_dias_batidos: { leitura: null },
  rotina_modelos: { leitura: null },
  rotina_versoes: { leitura: null },
  rotina_marcas: { leitura: null },

  agenda_fixos: { leitura: modulo },
  agenda_aulas: { leitura: modulo },
  faltosos: { leitura: modulo },
  freepass: { leitura: modulo },
  nps_pesquisas: { leitura: modulo },
  presencas_mes: { leitura: modulo },
  presenca_dias: { leitura: modulo },

  registro: { leitura: `not privado.professor_de_fabrica() and privado.pode_padrao(array['ficha.registro'])` },
  metas: { leitura: `${modulo} and ${metasOuGerencial}` },
  comissao_regras: { leitura: `${modulo} and ${metasOuGerencial}` },
  comissao_fechamentos: { leitura: `${modulo} and ${pode('cfg.metas')}` },
  comissao_fechamento_pessoas: {
    leitura: `${modulo} and (${pode('cfg.metas')} or (privado.atende() and auth_uid = privado.uid()))`,
  },
  // stronix_config: a regra geral, menos o documento comissoes, que tem a dele.
  configuracoes: { leitura: `(id <> 'comissoes' or (${modulo} and ${metasOuGerencial}))` },

  titulos: { leitura: financeiro('dono_auth_uid') },
  comprovantes: { leitura: financeiro('dono_auth_uid') },

  importacoes_nextfit: { leitura: `${modulo} and ${pode('faltosos.importar')}` },
  nextfit_alunos: { leitura: `${modulo} and ${pode('faltosos.importar')}` },
  catraca_vinculos: { leitura: `${modulo} and ${pode('cfg.conexoes')}` },
};

// As funções que leem o cadastro e a academia rodam como dono (security
// definer), sem passar pela RLS das tabelas que elas leem, e cada uma lê só a
// linha de quem está no token. Nenhuma recebe a academia nem o usuário de fora.
const FUNCOES = String.raw`
create schema if not exists privado;
comment on schema privado is 'Funções das regras de acesso da Gestão (RLS). Espelham as do firestore.rules.';
revoke all on schema privado from public;
grant usage on schema privado to authenticated;

-- O token de quem pede (o ID token do Firebase pela integração de terceiros do
-- Supabase, ou o do próprio Supabase depois). Sem token, objeto vazio.
create function privado.claims() returns jsonb language sql stable set search_path = '' as $f$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$f$;

-- request.auth.uid
create function privado.uid() returns text language sql stable set search_path = '' as $f$
  select nullif(privado.claims()->>'sub', '')
$f$;

-- request.auth.token.tenantId: a academia de quem pede, gravada no claim pelo servidor.
create function privado.academia_atual() returns text language sql stable set search_path = '' as $f$
  select case when privado.uid() is null then null else nullif(privado.claims()->>'tenantId', '') end
$f$;

-- isSuperAdmin
create function privado.super_admin() returns boolean language sql stable set search_path = '' as $f$
  select privado.uid() is not null and coalesce(privado.claims()->'superAdmin' = 'true'::jsonb, false)
$f$;

-- tenantActive: sem a academia na tabela, libera (como sem o documento no
-- Firestore); nega a suspensa, o teste vencido e a mensalidade atrasada há mais de 3 dias.
create function privado.academia_ativa() returns boolean language sql stable security definer set search_path = '' as $f$
  select coalesce((
    select a.status is distinct from 'suspended'
      and not (a.status = 'trial' and a.teste_ate is not null and a.teste_ate < now())
      and not (a.outros->>'paymentStatus' = 'overdue'
        and espelho.data(a.outros->>'paymentOverdueSince') is not null
        and now() - espelho.data(a.outros->>'paymentOverdueSince') > interval '3 days')
    from gestao.academias a where a.id = privado.academia_atual()
  ), true)
$f$;

-- hasModule: aqui a falta fecha (academia sem a linha ou sem a lista não tem módulo).
create function privado.tem_modulo(m text) returns boolean language sql stable security definer set search_path = '' as $f$
  select coalesce((select m = any(a.modulos) from gestao.academias a where a.id = privado.academia_atual()), false)
$f$;

-- O cadastro de quem pede: stronix_users/{uid}. O cadastro antigo, com id
-- diferente do uid, a regra não enxerga, como no Firestore.
-- Um tipo próprio, para a regra não prender as colunas de gestao.usuarios.
create type privado.cadastro as (id text, papel text, acesso jsonb, professor_id text);
create function privado.eu() returns privado.cadastro language sql stable security definer set search_path = '' as $f$
  select row(u.id, u.papel, u.acesso, u.professor_id)::privado.cadastro
  from gestao.usuarios u where u.academia_id = privado.academia_atual() and u.id = privado.uid()
$f$;

create function privado.tem_cadastro() returns boolean language sql stable set search_path = '' as $f$
  select (privado.eu()).id is not null
$f$;

-- isAdmin
create function privado.gestor() returns boolean language sql stable set search_path = '' as $f$
  select coalesce((privado.eu()).papel = 'admin', false)
$f$;

-- isProfessor
create function privado.professor() returns boolean language sql stable set search_path = '' as $f$
  select coalesce((privado.eu()).papel = 'professor', false)
$f$;

-- temCopia: a cópia do perfil no cadastro (acesso), que só o servidor grava.
create function privado.tem_copia() returns boolean language sql stable set search_path = '' as $f$
  select coalesce(jsonb_typeof((privado.eu()).acesso) = 'object', false)
$f$;

create function privado.permissoes() returns text[] language sql stable set search_path = '' as $f$
  select coalesce(array(select jsonb_array_elements_text(
    case when jsonb_typeof((privado.eu()).acesso->'permissoes') = 'array' then (privado.eu()).acesso->'permissoes' else '[]' end)), '{}')
$f$;

-- pode: o que era só do gestor. O gestor, ou a cópia com uma das permissões.
create function privado.pode(ps text[]) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor() or (privado.tem_copia() and privado.permissoes() && ps)
$f$;

-- podePadrao: o que já era de quem vende. Sem cadastro ou sem cópia passa.
create function privado.pode_padrao(ps text[]) returns boolean language sql stable set search_path = '' as $f$
  select not privado.tem_cadastro() or not privado.tem_copia() or privado.gestor() or privado.permissoes() && ps
$f$;

-- alcanceTudo: "Só os dele" é a cópia com alcance 'meu' na área.
create function privado.alcance_tudo(area text) returns boolean language sql stable set search_path = '' as $f$
  select privado.gestor() or not privado.tem_cadastro() or not privado.tem_copia()
    or coalesce((privado.eu()).acesso->'alcance'->>area, 'tudo') <> 'meu'
$f$;

create function privado.professor_de_fabrica() returns boolean language sql stable set search_path = '' as $f$
  select privado.professor() and not privado.tem_copia()
$f$;

-- atende: a conta do atendeLeads (src/lib/acesso.js).
create function privado.atende() returns boolean language sql stable set search_path = '' as $f$
  select not privado.tem_cadastro() or privado.gestor()
    or case when not privado.tem_copia() then not privado.professor()
      when jsonb_typeof((privado.eu()).acesso->'atende') = 'boolean' then ((privado.eu()).acesso->>'atende')::boolean
      else not privado.professor() end
$f$;

create function privado.escreve_no_lead() returns boolean language sql stable set search_path = '' as $f$
  select privado.atende() or privado.pode(array['ficha.mudarFase', 'lead.perda', 'lead.responsavel', 'cadastro.editar',
    'indicacao.cadastrar', 'contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar',
    'contrato.transferir', 'contrato.darDias', 'freepass.lancar', 'cfg.manutencao'])
$f$;

create function privado.mexe_no_financeiro() returns boolean language sql stable set search_path = '' as $f$
  select privado.escreve_no_lead() or privado.pode(array['tela.financeiro', 'fin.receber', 'fin.vencimento',
    'fin.renegociar', 'fin.cobranca', 'fin.cancelar', 'fin.desfazer'])
$f$;

-- daAula: o cadastro ligado a um professor.
create function privado.da_aula() returns boolean language sql stable set search_path = '' as $f$
  select (privado.eu()).professor_id is not null
$f$;

-- inTenant e tenantActive juntos: a base de quase toda leitura.
create function privado.na_academia() returns boolean language sql stable set search_path = '' as $f$
  select privado.academia_atual() is not null
$f$;

create function privado.na_academia_ativa() returns boolean language sql stable set search_path = '' as $f$
  select privado.na_academia() and privado.academia_ativa()
$f$;

revoke all on all functions in schema privado from public, anon;
grant execute on all functions in schema privado to authenticated;
`;

// Cada chamada de função sem coluna vai dentro de (select ...), para o Postgres
// calcular uma vez por consulta e não uma vez por linha.
export const embrulhar = (expr) =>
  expr.replace(/privado\.[a-z_]+\((?:array\[[^\]]*\]|'[^']*')?\)/g, (m) => `(select ${m})`);

function politica(tabela, regra) {
  if (regra.especial === 'academias') {
    return `create policy leitura on gestao.academias for select to authenticated
  using (${embrulhar('privado.super_admin()')} or id = ${embrulhar('privado.academia_atual()')});`;
  }
  const base = regra.base === 'academia' ? 'privado.na_academia()' : 'privado.na_academia_ativa()';
  const partes = [`academia_id = privado.academia_atual()`, base];
  if (regra.leitura) partes.push(regra.leitura);
  return `create policy leitura on gestao.${tabela} for select to authenticated
  using (${embrulhar(partes.join('\n    and '))});`;
}

export function gerarRegras(regras = REGRAS) {
  const nomes = Object.keys(regras);
  const politicas = nomes.map((t) => politica(t, regras[t])).join('\n\n');
  return `-- Regras de acesso (RLS) das tabelas da STRONIX Gestão: etapa 4, passo 2 do plano da divisão.
-- GERADO por scripts/gerar-regras-gestao.js a partir de supabase/gestao/regras.js. Não edite à mão.
--
-- Só leitura. Quem lê cada tabela segue o allow read da coleção no firestore.rules,
-- com as funções privado.* espelhando as de lá. Ninguém do navegador grava: as
-- gravações chegam no passo 3, em funções do banco. Até o schema gestao ser
-- exposto na API e a integração do Firebase ser ligada no Supabase, nenhum
-- navegador chega a essas tabelas.
${FUNCOES}
grant usage on schema gestao to authenticated;

${politicas}

grant select on ${nomes.map((t) => `gestao.${t}`).join(', ')} to authenticated;
`;
}

// As tabelas das coleções que nasceram depois de 14/12 (TABELAS_NOVAS, em
// tabelas.js), com o allow read de cada coleção no firestore.rules. As que só o
// servidor lê (soServidor em tabelas.js) ficam sem política, como sem allow read.
const veClube = `${modulo} and not privado.professor_de_fabrica() and privado.pode_padrao(array['clube.entregar', 'clube.montar'])`;
const mensagens = `${modulo} and ${pode('mensagens.montar')}`;
const feed = `${modulo} and ${pode('feed.postar')}`;
const pagar = `${modulo} and ${pode('pagar.ver')}`;

export const REGRAS_NOVAS = {
  contrato_modelos: { leitura: modulo },
  contrato_modelo_versoes: { leitura: modulo },
  assinaturas: { leitura: `${modulo} and not privado.professor_de_fabrica()` },
  notas: { leitura: financeiro('dono_auth_uid') },

  mensagens_automacoes: { leitura: mensagens },
  mensagens_config: { leitura: `id = 'ajustes' and ${mensagens}` },
  mensagens_fila: { leitura: mensagens },
  mensagens_saidas: { leitura: mensagens },
  mensagens_reguas: { leitura: mensagens },
  mensagens_reguas_config: { leitura: `id = 'leads' and ${mensagens}` },

  feed_postagens: { leitura: feed },
  feed_comentarios: { leitura: feed },
  feed_config: { leitura: `id = 'pedidos' and ${feed}` },

  contas_pagar: { leitura: pagar },
  pagar_recorrentes: { leitura: pagar },
  fornecedores: { leitura: pagar },

  clube_premios: { leitura: veClube },
  clube_resgates: { leitura: veClube },
  clube_pix: { leitura: veClube },
};

// As respostas e os totais do NPS nasceram como tabelas só do servidor (passo 4),
// mas a tela Pesquisas e a Carreira os leem pelo navegador (useNpsDados), como o
// firestore.rules deixa. Sem a política, o app no Supabase os veria vazios.
export const REGRAS_NPS = {
  nps_respostas: { leitura: `${modulo} and ${pode('pesquisas.montar')}` },
  nps_totais: {
    leitura: `${modulo} and (${pode('carreira.equipe', 'pesquisas.montar')}
      or (privado.da_aula() and professor_id = (privado.eu()).professor_id))`,
  },
};

const COMENTARIOS_NPS = {
  nps_respostas: 'Respostas da pesquisa de NPS (id é pesquisa_lead). Lê quem cuida das pesquisas. Firestore: artifacts/{academia}/public/data/stronix_nps_respostas/{id}.',
  nps_totais: 'Totais da pesquisa de NPS por professor (id é pesquisa_professor). Lê quem cuida das pesquisas ou da carreira, e o professor os dele. Firestore: artifacts/{academia}/public/data/stronix_nps_totais/{id}.',
};

export function gerarRegrasNovas(regras = REGRAS_NOVAS, nps = REGRAS_NPS) {
  const todas = { ...regras, ...nps };
  const nomes = Object.keys(todas);
  const politicas = nomes.map((t) => politica(t, todas[t])).join('\n\n');
  const comentarios = Object.keys(nps)
    .map((t) => `comment on table gestao.${t} is '${COMENTARIOS_NPS[t].replace(/'/g, "''")}';`)
    .join('\n');
  return `-- Regras de leitura (RLS) das tabelas das coleções que nasceram depois de 14/12/2026,
-- e as do NPS que o navegador lê. GERADO por scripts/gerar-regras-gestao.js a partir de
-- supabase/gestao/regras.js. Não edite à mão.
--
-- Quem lê cada tabela segue o allow read da coleção no firestore.rules. As que só o
-- servidor lê (feed_curtidas, feed_vistas, catraca_aparelhos, catraca_liberacoes,
-- pay_cartoes, comunidade_estado, notas_estado, mensagens_reguas_leads, clube_pontos,
-- clube_estado e mensagens_emails) ficam sem política, e o navegador não as lê.

${politicas}

${comentarios}

grant select on ${nomes.map((t) => `gestao.${t}`).join(', ')} to authenticated;
`;
}
