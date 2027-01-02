// A Comunidade do app do aluno para a equipe, pelo ID token. Sem função nova na
// Vercel: o api/zap.js delega para cá.
// - comunidade-resumo: a página da Loja (a soma do mês, a meta sugerida e quem está
//   sem o nome). Responde também desligada, para a meta ser montada antes.
// - comunidade-nome { leadId, fazer }: a recepção tira ou devolve o nome e a foto de um
//   aluno pela ficha, e guarda que o responsável do menor autorizou.
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { scrubbedError } from './_zapLead.js';
import { lerBase, lerConfigDaComunidade, lerLead, lerRetrato, lerSemNome, mudarNome } from './_comunidadeDados.js';
import { ACTIONS, can } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { birthIsoOf } from '../src/lib/aniversario.js';
import { montarRegistro, mudanca } from '../src/lib/registro.js';
import { metaDoMes, metaSugerida, somarMes } from '../src/lib/comunidade/config.js';
import { ehMenor } from '../src/lib/comunidade/contas.js';

const HORA = 60 * 60 * 1000;
export const COMUNIDADE_EQUIPE_LIMITE = Object.freeze({ limit: 300, windowMs: HORA });
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

export const COMUNIDADE_EQUIPE_MSG = Object.freeze({
  login: 'Entre de novo na Gestão.',
  semPermissao: 'Essa ação não está liberada para o seu acesso.',
  soGestao: 'A Comunidade é da STRONIX Gestão.',
  limite: 'Muitos pedidos seguidos. Tente de novo daqui a pouco.',
  invalido: 'Pedido inválido.',
  nao_achado: 'Não achei esse cliente. Atualize a tela.',
  maior: 'Essa pessoa já tem 18 anos. Não precisa da autorização do responsável.',
});

const FAZER = Object.freeze({
  tirar: { patch: { comunidadeSemNome: true }, era: 'Aparece', ficou: 'Não aparece' },
  devolver: { patch: { comunidadeSemNome: false }, era: 'Não aparece', ficou: 'Aparece' },
  autorizar: { patch: { comunidadeResponsavelOk: true }, era: 'Não aparece (menor de idade)', ficou: 'Aparece, com a autorização do responsável', menor: true },
  desautorizar: { patch: { comunidadeResponsavelOk: false }, era: 'Aparece, com a autorização do responsável', ficou: 'Não aparece (menor de idade)', menor: true },
});

const PERMISSAO = Object.freeze({ 'comunidade-resumo': ACTIONS.CFG_CONTRATOS, 'comunidade-nome': ACTIONS.CADASTRO_EDITAR });
const recusar = (res, status, error) => res.status(status).json({ error, message: COMUNIDADE_EQUIPE_MSG[error] });

export async function handleComunidade(req, res) {
  const acao = req.body?.action;
  const permissao = PERMISSAO[acao];
  if (!permissao) return recusar(res, 400, 'invalido');
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return recusar(res, 401, 'login');
    const { tenantId } = auth;
    const { membro } = await podeNoServidor(tenantId, auth.uid, permissao);
    if (!membro || !can(membro, permissao)) return recusar(res, 403, 'semPermissao');
    const tenant = await lerAcademia(tenantId);
    if (!tenant || !hasModule(tenant, MODULES.FALTOSOS)) return recusar(res, 403, 'soGestao');
    const limite = await checkRateLimit(`comunidade:${tenantId}:${auth.uid}`, COMUNIDADE_EQUIPE_LIMITE);
    if (!limite.ok) return recusar(res, 429, 'limite');
    res.setHeader?.('Cache-Control', 'no-store');
    const agora = new Date();
    const c = { req, res, tenantId, membro: { ...membro, authUid: auth.uid }, agora, hoje: hojeEmBrasilia(agora) };
    return acao === 'comunidade-resumo' ? await resumo(c) : await nome(c);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

async function resumo({ res, tenantId, agora, hoje }) {
  const mes = hoje.slice(0, 7);
  const [config, base] = await Promise.all([lerConfigDaComunidade(tenantId), lerBase(tenantId, mes, { agora, hoje })]);
  const retrato = await lerRetrato(tenantId, mes, { agora, hoje, base });
  const semNome = await lerSemNome(tenantId, { agora, hoje });
  return res.status(200).json({
    ok: true,
    mes,
    total: retrato.total,
    alvo: metaDoMes(config, mes, base.totais).alvo,
    sugerida: metaSugerida(base.totais),
    // Para o mês que vem, o deste ainda não fechou: a sugestão é a mesma.
    proximo: somarMes(mes, 1),
    meses: base.totais.slice(-4),
    noRanking: retrato.noRanking.length,
    naMeta: retrato.mural.length,
    semNome,
  });
}

async function nome({ req, res, tenantId, membro, hoje }) {
  const { leadId, fazer } = req.body;
  const oQue = Object.hasOwn(FAZER, String(fazer)) ? FAZER[fazer] : null;
  if (typeof leadId !== 'string' || !ID_RE.test(leadId) || !oQue) return recusar(res, 400, 'invalido');
  const lead = await lerLead(tenantId, leadId);
  if (!lead || lead.lifecycleBucket !== 'cliente') return recusar(res, 404, 'nao_achado');
  if (oQue.menor && !ehMenor({ ...lead, nascimento: birthIsoOf(lead.birthDate) }, hoje)) return recusar(res, 409, 'maior');
  const [campo, valor] = Object.entries(oQue.patch)[0];
  // Pedido repetido não grava outra linha no Registro geral.
  if ((lead[campo] === true) !== valor) {
    const linha = montarRegistro({
      tipo: 'comunidade_nome', leadId, leadNome: lead.name, appUser: membro, mudancas: [mudanca('Nome e foto para os colegas', oQue.era, oQue.ficou)],
    });
    await mudarNome(tenantId, leadId, { patch: oQue.patch, linha, mes: hoje.slice(0, 7) });
  }
  return res.status(200).json({ ok: true, [campo]: valor });
}
