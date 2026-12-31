// A Meta diária do coordenador e do gestor no STRONIX Coach (aprovado pelo
// Johnny em 23/12/2026): renovações, vencidos, quem quer cancelar e o que o
// time fez. Pela chave sck_, no POST do api/zap.js:
// - coach-coordenacao { resumo }: a lista da academia, a semana do time e, para
//   o gestor, os quatro números;
// - coach-coordenacao-time { semana }: outra semana do time;
// - coach-coordenacao-aluno { leadId }: o que a equipe registrou na ficha do
//   aluno, para a Linha do tempo do Coach ("contatos" segue até a web nova do
//   Coach estar no ar);
// - coach-coordenacao-contato, -marcar e -decidir: as gravações.
// Quem vê o quê o Coach confere; na gravação o papel é relido.
// Da equipe logada na Gestão, pelo ID token:
// - cancelamento-marcar: o "Quer cancelar" da ficha;
// - meta-coordenacao, -contato e -decidir: a mesma lista na Meta diária daqui
//   (Johnny, 31/12/2026), para o gestor e quem segue a Meta do Coordenador.
import { verifyRequest } from './_firebaseAdmin.js';
import { podeNoServidor } from './_perfis.js';
import { checkRateLimit } from './_rateLimit.js';
import { lerAcademia } from './_coachDados.js';
import { responder } from './_catracaBase.js';
import { invalidData, refusal, scrubbedError, tenantBlocked } from './_zapLead.js';
import { academiaAtiva } from './_coachEquipe.js';
import { ACTIONS, can, isGestor, metaDe } from '../src/lib/acesso.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { hojeDe, idValido, lerPessoa, montarMeta } from './_coachMetaRegras.js';
import { pessoaDaEquipe } from './_coachMetaDados.js';
import {
  contatosDoAluno, COORDENACAO_MENSAGENS as M, lerContatoDaCoordenacao, lerDecisao, lerMarcar, lerSemana, montarCoordenacao, montarTime, turmaDaCoordenacao,
} from './_coordenacaoRegras.js';
import { registrosDoAluno, REGISTROS_LIDOS } from './_registrosDoAluno.js';
import { gravarContatoDaCoordenacao, gravarDecisao, lerInteracoesDoAluno, lerCoordenacao, lerTime, marcarPedido } from './_coordenacaoDados.js';

const HORA = 60 * 60 * 1000;
export const COORDENACAO_LEITURA_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });
export const COORDENACAO_GRAVACAO_LIMITE = Object.freeze({ limit: 600, windowMs: HORA });

const STATUS_DO_ERRO = { sumiu: 404, deOutro: 403, mudou: 409, semContrato: 409, jaAberto: 409 };
const CODIGO = { deOutro: 'de_outro', semContrato: 'sem_contrato', jaAberto: 'ja_aberto' };
const recusa = (erro) => (STATUS_DO_ERRO[erro] ? refusal(STATUS_DO_ERRO[erro], CODIGO[erro] || erro, M[erro]) : invalidData(erro, M[erro]));

const LEITURAS = new Set(['coach-coordenacao', 'coach-coordenacao-time', 'coach-coordenacao-aluno']);
const GRAVACOES = {
  'coach-coordenacao-contato': { ler: lerContatoDaCoordenacao, gravar: gravarContatoDaCoordenacao },
  'coach-coordenacao-marcar': { ler: lerMarcar, gravar: (t, p, pessoa, quando) => marcarPedido(t, p, pessoa, { ...quando, origem: 'coordenacao', via: 'coach' }) },
  'coach-coordenacao-decidir': { ler: lerDecisao, gravar: gravarDecisao },
};

async function ler(acao, corpo, tenantId, tenant, agora) {
  const hojeDia = hojeDe(agora);
  if (acao === 'coach-coordenacao-aluno') {
    if (!idValido(corpo?.leadId)) return null;
    const interacoes = await lerInteracoesDoAluno(tenantId, corpo.leadId, REGISTROS_LIDOS);
    return { contatos: contatosDoAluno(interacoes), registros: registrosDoAluno(interacoes), cortado: interacoes.length === REGISTROS_LIDOS };
  }
  const semana = lerSemana(corpo, hojeDia);
  if (!semana) return null;
  if (acao === 'coach-coordenacao-time') return { semana, time: montarTime(await lerTime(tenantId, semana)) };
  const dados = await lerCoordenacao(tenantId, { semana: lerSemana({}, hojeDia), hojeDia, agora, comResumo: corpo?.resumo === true });
  return montarCoordenacao({ ...dados, tenant, hojeDia, agora });
}

export async function handleCoordenacao(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    if (!academiaAtiva(tenant)) return responder(res, refusal(403, 'academia_bloqueada', M.bloqueada));
    const lendo = LEITURAS.has(acao);
    const gravacao = Object.hasOwn(GRAVACOES, acao) ? GRAVACOES[acao] : null;
    if (!lendo && !gravacao) return res.status(400).json({ error: 'Ação inválida' });
    const limite = await checkRateLimit(`coach-coordenacao${lendo ? '' : '-gravar'}:${tenantId}`, lendo ? COORDENACAO_LEITURA_LIMITE : COORDENACAO_GRAVACAO_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', M.limite));
    const agora = new Date();
    if (lendo) {
      const corpo = await ler(acao, req.body, tenantId, tenant, agora);
      return corpo ? res.status(200).json(corpo) : responder(res, recusa('pedido'));
    }
    const lida = lerPessoa(req.body);
    if (!lida) return responder(res, recusa('pedido'));
    const pessoa = lida.uid ? await pessoaDaEquipe(tenantId, lida.uid) : lida;
    if (!pessoa || !['dono', 'coordenacao'].includes(pessoa.papel)) return responder(res, refusal(403, 'sem_acesso', M.pessoa));
    if (acao === 'coach-coordenacao-decidir' && pessoa.papel !== 'dono') return responder(res, refusal(403, 'so_gestor', M.soGestor));
    const pedido = gravacao.ler(req.body);
    if (pedido.problema) return responder(res, recusa(pedido.problema));
    const r = await gravacao.gravar(tenantId, pedido, pessoa, { hojeDia: hojeDe(agora), agora });
    return r.erro ? responder(res, recusa(r.erro)) : res.status(200).json(r);
  } catch (e) {
    throw scrubbedError(String(acao || 'coach-coordenacao').slice(0, 40), e);
  }
}

// O "Quer cancelar" da ficha, para toda a equipe que abre o cliente.
export async function handleCancelamento(req, res) {
  if (req.body?.action !== 'cancelamento-marcar') return res.status(400).json({ error: 'Ação inválida' });
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return responder(res, refusal(401, 'nao_autenticado', M.login));
    const { tenantId } = auth;
    const [{ membro }, tenant] = await Promise.all([podeNoServidor(tenantId, auth.uid, ACTIONS.TELA_CLIENTES), lerAcademia(tenantId)]);
    if (!membro || !can(membro, ACTIONS.TELA_CLIENTES)) return responder(res, refusal(403, 'sem_acesso', M.pessoa));
    if (!hasModule(tenant, MODULES.FALTOSOS)) return responder(res, refusal(403, 'so_gestao', M.soGestao));
    const agora = new Date();
    if (tenantBlocked(tenant, agora)) return responder(res, refusal(403, 'academia_bloqueada', M.bloqueada));
    const limite = await checkRateLimit(`cancelamento:${tenantId}:${auth.uid}`, COORDENACAO_GRAVACAO_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', M.limite));
    const pedido = lerMarcar(req.body);
    if (pedido.problema) return responder(res, recusa(pedido.problema));
    const pessoa = { uid: auth.uid, id: membro.id ?? null, nome: membro.name || membro.email || 'Equipe', papel: null, professorId: membro.professorId || null };
    const r = await marcarPedido(tenantId, pedido, pessoa, { origem: 'gestao', hojeDia: hojeDe(agora), agora, via: null });
    return r.erro ? responder(res, recusa(r.erro)) : res.status(200).json(r);
  } catch (e) {
    throw scrubbedError('cancelamento-marcar', e);
  }
}

const GRAVACOES_DA_GESTAO = {
  'meta-coordenacao-contato': { ler: lerContatoDaCoordenacao, gravar: gravarContatoDaCoordenacao },
  'meta-coordenacao-decidir': { ler: lerDecisao, gravar: gravarDecisao, soGestor: true },
};

// A Meta do Coordenador e a do Gestor na Meta diária da Gestão.
export async function handleMetaDaCoordenacao(req, res) {
  const acao = req.body?.action;
  const gravacao = Object.hasOwn(GRAVACOES_DA_GESTAO, String(acao)) ? GRAVACOES_DA_GESTAO[acao] : null;
  if (acao !== 'meta-coordenacao' && !gravacao) return res.status(400).json({ error: 'Ação inválida' });
  try {
    const auth = await verifyRequest(req);
    if (!auth?.tenantId) return responder(res, refusal(401, 'nao_autenticado', M.login));
    const { tenantId } = auth;
    const [{ membro }, tenant] = await Promise.all([podeNoServidor(tenantId, auth.uid, ACTIONS.META_VER_OUTROS), lerAcademia(tenantId)]);
    const gestor = isGestor(membro);
    if (!membro || (!gestor && metaDe(membro) !== 'coordenador')) return responder(res, refusal(403, 'sem_acesso', M.pessoa));
    if (gravacao?.soGestor && !gestor) return responder(res, refusal(403, 'so_gestor', M.soGestor));
    if (!hasModule(tenant, MODULES.FALTOSOS)) return responder(res, refusal(403, 'so_gestao', M.soGestao));
    const agora = new Date();
    if (tenantBlocked(tenant, agora)) return responder(res, refusal(403, 'academia_bloqueada', M.bloqueada));
    const limite = await checkRateLimit(`${acao}:${tenantId}:${auth.uid}`, gravacao ? COORDENACAO_GRAVACAO_LIMITE : COORDENACAO_LEITURA_LIMITE);
    if (!limite.ok) return responder(res, refusal(429, 'limite', M.limite));
    const hojeDia = hojeDe(agora);
    if (!gravacao) {
      const dados = await lerCoordenacao(tenantId, { semana: lerSemana({}, hojeDia), hojeDia, agora, comResumo: gestor, comTurma: true });
      const turma = montarMeta({ estados: dados.estados, leads: new Map(dados.leads.map((l) => [l.id, l])), config: dados.config, tenant, hojeDia, agora });
      return res.status(200).json({ ...montarCoordenacao({ ...dados, tenant, hojeDia, agora }), turma: turmaDaCoordenacao(turma) });
    }
    const pedido = gravacao.ler(req.body);
    if (pedido.problema) return responder(res, recusa(pedido.problema));
    const pessoa = { uid: auth.uid, id: membro.id ?? null, nome: membro.name || membro.email || 'Equipe', papel: null, professorId: membro.professorId || null };
    const r = await gravacao.gravar(tenantId, pedido, pessoa, { hojeDia, agora, via: null });
    return r.erro ? responder(res, recusa(r.erro)) : res.status(200).json(r);
  } catch (e) {
    throw scrubbedError(String(acao).slice(0, 40), e);
  }
}
