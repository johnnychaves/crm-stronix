// A pesquisa de NPS no app do aluno do STRONIX Coach (Johnny, 22/12/2026,
// proposta https://claude.ai/artifact/SQVYBBTNuxyeAiG943TJ9Y). A Gestão é a
// dona: a pesquisa, as respostas e os totais moram aqui, e o Coach não guarda
// nada. Ações do Coach, pela chave sck_, no POST do api/zap.js:
// - coach-nps: a pesquisa que este aluno pode responder agora, com as perguntas
//   prontas (o nome do professor já no texto), ou null.
// - coach-nps-responder: grava a resposta, com o mesmo id da página do link.
// - coach-nps-avisos (sem aluno): o Coach pergunta de tempos em tempos quem
//   deve receber o aviso no celular. Cada aviso sai daqui uma vez só.
// O Coach confere quem é o aluno (login, stronilead_id e liberação) antes de
// chamar; aqui chega o `leadId`.
import { checkRateLimit } from './_rateLimit.js';
import { invalidData, refusal, scrubbedError } from './_zapLead.js';
import { responder } from './_catracaBase.js';
import { ddmmDoDia, diaDeBrasilia, horaInteiraDeBrasilia } from './_horarioDeBrasilia.js';
import {
  gravarResposta, jaRespondeu, lerAlunoDaPesquisa, lerBaseDaPesquisa, lerPesquisasAbertas, lerQuemRespondeu, marcarAvisoDaPesquisa,
} from './_npsDados.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { ehTeste } from '../src/lib/clienteTeste.js';
import { normalizeContracts } from '../src/lib/operacional/base.js';
import { planosDoProfessor } from '../src/lib/professor/carteira.js';
import { ACADEMIA_ID, COMENTARIO_MAX, notasDaResposta, oQueAvalia, perguntasDoAluno } from '../src/lib/professor/pesquisas.js';

const HORA = 60 * 60 * 1000;
// O Hoje do app pergunta a cada abertura. Por academia, um teto para a chave
// vazada não varrer os alunos.
export const NPS_LIMITES = Object.freeze({
  aluno: { limit: 120, windowMs: HORA },
  responder: { limit: 10, windowMs: HORA },
  academia: { limit: 6000, windowMs: HORA },
  avisos: { limit: 30, windowMs: HORA },
});
// O aviso sai das 9h às 20h de Brasília. O lembrete vai nos 3 últimos dias, e só
// para a pesquisa cujo primeiro aviso saiu 3 dias antes ou mais.
export const AVISO_DAS = 9;
export const AVISO_ATE = 20;
export const LEMBRETE_DIAS = 3;
// O Coach espera a resposta por 20 s. Depois deste tempo o aviso não é marcado,
// senão ele contaria como enviado e ninguém receberia.
export const AVISO_PRAZO_MS = 14_000;

const LEAD_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ACOES = new Set(['coach-nps', 'coach-nps-responder', 'coach-nps-avisos']);

export const NPS_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  leadId: 'Aluno inválido.',
  aluno: 'Aluno não encontrado.',
  pesquisaId: 'Pesquisa inválida.',
  fechada: 'Esta pesquisa já terminou.',
  mudou: 'O seu professor mudou. Confira a pergunta e dê a nota de novo.',
  ja: 'Você já respondeu esta pesquisa.',
  notas: 'Dê uma nota de 0 a 10 em cada pergunta.',
  comentario: `Escreva até ${COMENTARIO_MAX} letras.`,
});

export async function handleNpsDoApp(req, res, abrirPeloCoach) {
  const acao = req.body?.action;
  if (!ACOES.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
  try {
    const acesso = await abrirPeloCoach(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, tenant } = acesso;
    if (acao === 'coach-nps-avisos') return await avisos({ res, tenantId, tenant });
    const leadId = req.body?.leadId;
    if (typeof leadId !== 'string' || !LEAD_RE.test(leadId)) return responder(res, invalidData('leadId', NPS_MENSAGENS.leadId));
    const limites = await Promise.all([
      checkRateLimit(`coach-nps:${tenantId}`, NPS_LIMITES.academia),
      checkRateLimit(`coach-nps:${tenantId}:${leadId}`, NPS_LIMITES.aluno),
      acao === 'coach-nps-responder' ? checkRateLimit(`coach-nps-responder:${tenantId}:${leadId}`, NPS_LIMITES.responder) : { ok: true },
    ]);
    if (limites.some((l) => !l.ok)) return responder(res, refusal(429, 'limite', NPS_MENSAGENS.limite));
    const c = { req, res, tenantId, tenant, leadId, agora: new Date() };
    return acao === 'coach-nps' ? await ver(c) : await receber(c);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

// O contrato do cliente de teste fica fora das contas (normalizeContracts); aqui
// é o app dele, que a equipe usa para conferir as telas, então ele entra sem a
// marca. A resposta dele não é gravada.
const doApp = (contratos) => normalizeContracts(contratos.map((c) => ({ ...c, teste: false })));

// A pesquisa aberta que este aluno responde, com o que ele avalia, ou null.
async function pesquisaDoAluno({ tenantId, leadId, agora }) {
  const pesquisas = await lerPesquisasAbertas(tenantId, agora);
  // Quase sempre não há pesquisa: nada mais é lido.
  if (!pesquisas.length) return {};
  const { lead, professor, contratos, planos, modalidades } = await lerAlunoDaPesquisa(tenantId, leadId);
  if (!lead) return { semAluno: true };
  const base = { lead, professor, contratos: doApp(contratos), planos: planosDoProfessor(planos, modalidades), agora };
  for (const pesquisa of pesquisas) {
    const avalia = oQueAvalia({ ...base, pesquisa });
    if (avalia) return { pesquisa, lead, professor: avalia.professor };
  }
  return { lead };
}

async function ver({ res, tenantId, tenant, leadId, agora }) {
  const { pesquisa, lead, professor, semAluno } = await pesquisaDoAluno({ tenantId, leadId, agora });
  if (semAluno) return responder(res, refusal(404, 'aluno_nao_encontrado', NPS_MENSAGENS.aluno));
  if (!pesquisa) return res.status(200).json({ pesquisa: null });
  if (!ehTeste(lead) && await jaRespondeu(tenantId, pesquisa.id, leadId)) return res.status(200).json({ pesquisa: null, respondida: true });
  return res.status(200).json({
    pesquisa: {
      id: pesquisa.id,
      fim: pesquisa.fim,
      perguntas: perguntasDoAluno(pesquisa, professor)
        .map((q) => ({ ...q, tipo: q.id === ACADEMIA_ID ? 'academia' : 'professor' })),
      professor: professor
        ? { id: professor.id, nome: String(professor.nome || '').trim(), photoUrl: professor.photoUrl || null }
        : null,
      academia: { nome: tenant?.displayName || tenantId, logoUrl: tenant?.settings?.logoFundoEscuroUrl || tenant?.settings?.logoUrl || null },
    },
  });
}

async function receber({ req, res, tenantId, leadId, agora }) {
  const pesquisaId = req.body?.pesquisaId;
  if (typeof pesquisaId !== 'string' || !LEAD_RE.test(pesquisaId)) return responder(res, invalidData('pesquisaId', NPS_MENSAGENS.pesquisaId));
  const comentario = typeof req.body?.comentario === 'string' ? req.body.comentario.trim() : '';
  if (comentario.length > COMENTARIO_MAX) return responder(res, invalidData('comentario', NPS_MENSAGENS.comentario));
  const { pesquisa, lead, professor, semAluno } = await pesquisaDoAluno({ tenantId, leadId, agora });
  if (semAluno) return responder(res, refusal(404, 'aluno_nao_encontrado', NPS_MENSAGENS.aluno));
  if (pesquisa?.id !== pesquisaId) return responder(res, refusal(409, 'fechada', NPS_MENSAGENS.fechada));
  // O professor pode ter mudado entre abrir e enviar. As perguntas têm os mesmos
  // ids, então a nota dada a um iria para o total do outro: o app diz quem o
  // aluno avaliou e, se não é mais ele, busca a pesquisa outra vez.
  if ((req.body?.professorId ?? null) !== (professor?.id ?? null)) return responder(res, refusal(409, 'mudou', NPS_MENSAGENS.mudou));
  const lidas = notasDaResposta(req.body?.notas, perguntasDoAluno(pesquisa, professor));
  if (!lidas) return responder(res, invalidData('notas', NPS_MENSAGENS.notas));
  if (ehTeste(lead)) return res.status(201).json({ ok: true, teste: true });
  const gravou = await gravarResposta(tenantId, { pesquisa, professor, aluno: lead, ...lidas, comentario, via: 'app' });
  if (!gravou) return responder(res, refusal(409, 'ja_respondeu', NPS_MENSAGENS.ja));
  return res.status(201).json({ ok: true });
}

const diaDoTexto = (iso) => {
  const [a, m, d] = String(iso).split('-').map(Number);
  return Date.UTC(a, m - 1, d) / (24 * HORA);
};

// 'abertura', 'lembrete' ou null: o aviso que a pesquisa deve agora.
export function avisoDevido(pesquisa, agora) {
  const h = horaInteiraDeBrasilia(agora);
  if (!(h >= AVISO_DAS && h < AVISO_ATE)) return null;
  const abertura = getSafeDateOrNull(pesquisa?.avisoAberturaEm);
  if (!abertura) return 'abertura';
  if (pesquisa.avisoLembreteEm) return null;
  const hoje = diaDeBrasilia(agora);
  return hoje >= diaDoTexto(pesquisa.fim) - LEMBRETE_DIAS && hoje - diaDeBrasilia(abertura) >= LEMBRETE_DIAS ? 'lembrete' : null;
}
const CAMPO_DO_AVISO = Object.freeze({ abertura: 'avisoAberturaEm', lembrete: 'avisoLembreteEm' });

// O texto serve a quem avalia o professor e a quem avalia só a academia.
export const textoDoAvisoDaPesquisa = (tipo, pesquisa) => (tipo === 'abertura'
  ? 'Dê a sua nota e conte como está sendo treinar com a gente. Leva um minuto.'
  : `A pesquisa termina em ${ddmmDoDia(diaDoTexto(pesquisa.fim))}. Dê a sua nota, leva um minuto.`);

async function avisos({ res, tenantId, tenant }) {
  const vez = await checkRateLimit(`coach-nps-avisos:${tenantId}`, NPS_LIMITES.avisos);
  if (!vez.ok) return responder(res, refusal(429, 'limite', NPS_MENSAGENS.limite));
  const agora = new Date();
  const academia = tenant?.displayName || null;
  const pesquisa = (await lerPesquisasAbertas(tenantId, agora)).find((p) => avisoDevido(p, agora));
  if (!pesquisa) return res.status(200).json({ academia, avisos: [] });

  // A lista fica pronta antes de marcar: se a leitura falhar ou demorar mais do
  // que o Coach espera, o aviso fica para a próxima pergunta dele.
  const [base, responderam] = await Promise.all([lerBaseDaPesquisa(tenantId), lerQuemRespondeu(tenantId, pesquisa.id)]);
  const tipo = avisoDevido(pesquisa, agora);
  const professores = new Map(base.professores.map((p) => [p.id, p]));
  const planos = planosDoProfessor(base.planos, base.modalidades);
  const porLead = new Map();
  doApp(base.contratos).forEach((c) => porLead.set(c.leadId, [...(porLead.get(c.leadId) || []), c]));
  const leadIds = base.leads
    .filter((lead) => !responderam.has(lead.id) && oQueAvalia({
      pesquisa, lead, professor: professores.get(lead.professorId) ?? null, contratos: porLead.get(lead.id) || [], planos, agora,
    }))
    .map((lead) => lead.id);

  if (Date.now() - agora.getTime() > AVISO_PRAZO_MS) {
    console.warn('coach-nps-avisos: a leitura demorou, o aviso fica para a próxima vez');
    return res.status(200).json({ academia, avisos: [] });
  }
  const marcada = await marcarAvisoDaPesquisa(tenantId, pesquisa.id, CAMPO_DO_AVISO[tipo], (p) => p.situacao === 'aberta' && avisoDevido(p, agora) === tipo);
  if (!marcada) return res.status(200).json({ academia, avisos: [] });
  return res.status(200).json({ academia, avisos: [{ pesquisaId: marcada.id, tipo, texto: textoDoAvisoDaPesquisa(tipo, marcada), leadIds }] });
}
