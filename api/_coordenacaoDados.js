// O banco da Meta do coordenador e do gestor. Só aqui se toca o Firestore: na
// migração para o Supabase, troca-se este arquivo.
import { adminDb, admin } from './_firebaseAdmin.js';
import { colecaoDaAcademia, PATHS } from './_catracaBase.js';
import { ehTeste } from '../src/lib/clienteTeste.js';
import { COORDENACAO_TYPE, getInteractionSecurityFields } from '../src/lib/leads.js';
import { tarefaNoLead } from '../src/lib/mensagens/reguasEnvio.js';
import { normalizeContracts } from '../src/lib/operacional/base.js';
import { renewalCohort } from '../src/lib/operacional/renewal.js';
import { instanteDeBrasilia } from './_horarioDeBrasilia.js';
import { somarDias } from '../src/lib/faltosos/dias.js';
import {
  chaveDoPedido, chaveDoVencimento, contatoNoPedido, contatoNoVencimento, decisaoDoGestor, DECISOES, notaDoConsultor, pedidoDe, pedidoNovo,
  podeMarcarPedido, resultadoDaArea, situacaoDoPedido, temContratoValendo, textoDaCoordenacao, textoDaDecisao, vencimentoDe,
} from '../src/lib/coordenacao.js';
import { toleranciaDe } from './_coordenacaoRegras.js';
import { CAMPOS_DO_LEAD, doTime, quemDe } from './_coachMetaDados.js';

const CAMPOS = [...CAMPOS_DO_LEAD, 'contatoDaCoordenacao', 'consultantId', 'consultantName', 'currentPlanName', 'renewalDeclined', 'renewalDeclineReason', 'renewalDeclinedAt'];
const col = colecaoDaAcademia;
const docs = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
const servidor = () => admin.firestore.FieldValue.serverTimestamp();

export const lerTime = async (tenantId, semana) => docs(await col(tenantId, PATHS.INTERACOES).where('timeSemana', '==', semana).get());

// Os contratos que terminam de um mês e meio atrás em diante: os que venceram
// no mês e os que vieram no lugar deles.
async function lerCoorte(tenantId, leads, geral, hojeDia, agora) {
  const inicio = instanteDeBrasilia(`${hojeDia.slice(0, 7)}-01`, '00:00');
  const crus = docs(await col(tenantId, 'stronix_contratos').where('endsAt', '>=', new Date(inicio.getTime() - 45 * 86400000)).get());
  return renewalCohort(normalizeContracts(crus), {
    start: inicio, end: instanteDeBrasilia(somarDias(hojeDia, 1), '00:00'), asOf: agora, graceDays: toleranciaDe(geral), leadsById: new Map(leads.map((l) => [l.id, l])),
  });
}

// `comTurma` traz junto a configuração dos faltosos: com os mesmos alunos e
// estados se faz a conta das tarefas dos professores, sem ler a base duas vezes.
export async function lerCoordenacao(tenantId, { semana, hojeDia, agora, comResumo, comTurma = false }) {
  const [ls, es, cfg, linhas, faltosos] = await Promise.all([
    col(tenantId, PATHS.LEADS).where('lifecycleBucket', '==', 'cliente').select(...CAMPOS).get(),
    col(tenantId, PATHS.FALTOSOS).get(),
    col(tenantId, 'stronix_config').doc('general').get(),
    lerTime(tenantId, semana),
    comTurma ? col(tenantId, 'stronix_config').doc('faltosos').get() : null,
  ]);
  const leads = docs(ls).filter((l) => !ehTeste(l));
  const geral = cfg.exists ? cfg.data() : null;
  return { leads, estados: docs(es), geral, linhas, config: faltosos?.exists ? faltosos.data() : null, coorte: comResumo ? await lerCoorte(tenantId, leads, geral, hojeDia, agora) : null };
}

export const lerInteracoesDoAluno = async (tenantId, leadId, limite) => docs(await col(tenantId, PATHS.INTERACOES).where('leadId', '==', leadId).orderBy('createdAt', 'desc').limit(limite).get());

const interacaoDe = ({ lead, pessoa, hojeDia, area, canal = null, resultado, resultadoTexto, observacao = '', motivo = null, texto, via = 'coach' }) => {
  const quem = quemDe(pessoa);
  return {
    leadId: lead.id, leadName: lead.name || null, consultantName: quem.name, ...getInteractionSecurityFields(lead, quem),
    actorId: quem.id, actorAuthUid: quem.authUid, createdAt: servidor(), type: COORDENACAO_TYPE,
    area, canal, resultado, resultadoTexto, motivo, via, text: texto, ...doTime(pessoa, hojeDia, observacao),
  };
};

async function abrir(tx, tenantId, leadId) {
  const leadRef = col(tenantId, PATHS.LEADS).doc(leadId);
  const lead = await tx.get(leadRef);
  const estado = await tx.get(col(tenantId, PATHS.FALTOSOS).doc(leadId));
  const geral = await tx.get(col(tenantId, 'stronix_config').doc('general'));
  if (!lead.exists) return null;
  return { leadRef, lead: { ...lead.data(), id: leadId }, estado: estado.exists ? estado.data() : null, geral: geral.exists ? geral.data() : null };
}
const situacaoDe = (lead, pedido, hojeDia, agora) => situacaoDoPedido(pedido, {
  valendo: temContratoValendo(lead, agora), ultimaPresenca: lead.presenca?.ultimoDia ?? null, hojeDia,
});

// O contato da renovação, do vencido ou da conversa de quem quer cancelar, numa
// transação que relê o aluno: a linha na ficha, o estado e o recado do
// consultor entram juntos, ou nada. { ok, voltaEm, consultor } ou { erro }.
// `via` diz de onde veio: 'coach' ou, pela Gestão, null.
export function gravarContatoDaCoordenacao(tenantId, c, pessoa, { hojeDia, agora, via = 'coach' }) {
  return adminDb.runTransaction(async (tx) => {
    const a = await abrir(tx, tenantId, c.leadId);
    if (!a) return { erro: 'sumiu' };
    const { lead } = a;
    const quem = quemDe(pessoa);
    const r = resultadoDaArea(c.area, c.resultado);
    const dados = { ...c, quem, agora: servidor(), hojeDia };
    let patch;
    let motivo = c.motivo ?? null;
    let voltaEm;
    if (c.area === 'cancelamento') {
      const pedido = pedidoDe(lead, a.estado);
      if (!pedido || !situacaoDe(lead, pedido, hojeDia, agora) || chaveDoPedido(pedido) !== c.chave) return { erro: 'mudou' };
      const novo = contatoNoPedido(pedido, dados);
      motivo = pedido.motivo;
      voltaEm = novo.voltaEm ?? novo.confereEm;
      patch = { pedidoCancelar: novo };
    } else {
      const v = vencimentoDe(lead, { agora, hojeDia, tolerancia: toleranciaDe(a.geral) });
      if (!v || v.area !== c.area || chaveDoVencimento(lead, v) !== c.chave) return { erro: 'mudou' };
      const novo = contatoNoVencimento(lead, v, dados);
      voltaEm = novo.voltaEm;
      patch = { contatoDaCoordenacao: novo };
    }
    const recado = r.consultor ? tarefaNoLead(lead, { tipo: 'Mensagem', nota: notaDoConsultor(r, quem, hojeDia), agora }) : null;
    tx.update(a.leadRef, { ...patch, ...(recado || {}) });
    tx.set(col(tenantId, PATHS.INTERACOES).doc(), interacaoDe({
      lead, pessoa, hojeDia, area: c.area, canal: c.canal, resultado: c.resultado, resultadoTexto: r.label, observacao: c.observacao, motivo, via, texto: textoDaCoordenacao(c),
    }));
    return { ok: true, voltaEm: voltaEm ?? null, consultor: r.consultor ? lead.consultantName || null : null };
  });
}

// "Quer cancelar" marcado pela coordenação (Coach) ou por quem abre a ficha.
export function marcarPedido(tenantId, { leadId, motivo, observacao }, pessoa, { origem, hojeDia, agora, via }) {
  return adminDb.runTransaction(async (tx) => {
    const a = await abrir(tx, tenantId, leadId);
    if (!a) return { erro: 'sumiu' };
    if (pessoa.papel === 'professor' && (!pessoa.professorId || a.lead.professorId !== pessoa.professorId)) return { erro: 'deOutro' };
    const erro = podeMarcarPedido(a.lead, { estado: a.estado, agora, hojeDia });
    if (erro) return { erro };
    tx.update(a.leadRef, { pedidoCancelar: pedidoNovo({ origem, quem: quemDe(pessoa), motivo, observacao, agora: servidor(), hojeDia }) });
    tx.set(col(tenantId, PATHS.INTERACOES).doc(), interacaoDe({
      lead: a.lead, pessoa, hojeDia, area: 'cancelamento', resultado: 'quer_cancelar', resultadoTexto: 'Quer cancelar', observacao, motivo, via,
      texto: textoDaCoordenacao({ area: 'cancelamento', motivo, observacao }),
    }));
    return { ok: true };
  });
}

export function gravarDecisao(tenantId, { leadId, chave, decisao, resposta }, pessoa, { hojeDia, agora, via = 'coach' }) {
  return adminDb.runTransaction(async (tx) => {
    const a = await abrir(tx, tenantId, leadId);
    const pedido = a && pedidoDe(a.lead, a.estado);
    if (!pedido) return { erro: 'sumiu' };
    if (situacaoDe(a.lead, pedido, hojeDia, agora) !== 'gestor' || chaveDoPedido(pedido) !== chave) return { erro: 'mudou' };
    const quem = quemDe(pessoa);
    const novo = decisaoDoGestor(pedido, { decisao, resposta, quem, agora: servidor(), hojeDia });
    if (!novo) return { erro: 'pedido' };
    const recado = decisao === 'encerrar'
      ? tarefaNoLead(a.lead, { tipo: 'Mensagem', nota: notaDoConsultor(resultadoDaArea('cancelamento', 'encerrar'), quem, hojeDia), agora }) : null;
    tx.update(a.leadRef, { pedidoCancelar: novo, ...(recado || {}) });
    tx.set(col(tenantId, PATHS.INTERACOES).doc(), interacaoDe({
      lead: a.lead, pessoa, hojeDia, area: 'cancelamento', resultado: `gestor_${decisao}`, resultadoTexto: DECISOES[decisao], observacao: resposta, motivo: pedido.motivo, via,
      texto: textoDaDecisao({ decisao, resposta }),
    }));
    return { ok: true };
  });
}
