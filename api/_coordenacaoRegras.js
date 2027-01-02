// A Meta diária do coordenador e do gestor no STRONIX Coach: o que vai na lista
// e o que se aceita nos pedidos. Puro: o banco mora no _coordenacaoDados.js, e
// as regras da conversa, no src/lib/coordenacao.js.
import { diaEmBrasilia, diaValido, diasEntre, somarDias } from '../src/lib/faltosos/dias.js';
import { COORDENACAO_TYPE } from '../src/lib/leads.js';
import { isContactInteraction } from '../src/lib/crm/contact.js';
import { resultadoTexto } from '../src/lib/faltosos/metaProfessor.js';
import { motivoTexto } from '../src/lib/motivos.js';
import {
  AREAS, canalValido, chamarHoje, chaveDoPedido, chaveDoVencimento, contatoDoVencimento, motivoDeNaoRenovar, motivoValido, passouDoPrazo,
  pedidoDe, prazoDaConversa, resultadoDaArea, semanaDoTime, situacaoDoPedido, temContratoValendo, vencimentoDe,
} from '../src/lib/coordenacao.js';
import { normalizeExpiredWindowDays } from '../src/lib/expiredGoal.js';
import { summarizeCohort } from '../src/lib/operacional/renewal.js';
import { zapIntegrationState, ZAP_STATE } from '../src/lib/zapIntegration.js';
import { contatoDe, idValido, iso, META_MENSAGENS, presencaDe } from './_coachMetaRegras.js';

export const COORDENACAO_MENSAGENS = Object.freeze({
  ...META_MENSAGENS,
  pessoa: 'Esta lista é da coordenação. Fale com o gestor.',
  soGestor: 'Só o gestor responde esse pedido.',
  mudou: 'Essa conversa mudou. A lista foi atualizada.',
  sumiu: 'Esse aluno não está mais na lista.',
  semContrato: 'Esse aluno não tem contrato valendo.',
  jaAberto: 'Já tem uma conversa aberta com esse aluno.',
  motivo: 'Escolha o motivo.',
  login: 'Entre de novo na Gestão.',
  soGestao: 'Essa ação é da STRONIX Gestão.',
});

const texto = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const curto = (v) => (typeof v === 'string' && v.length <= 40 ? v : null);

// { leadId, area, chave, canal, resultado, observacao, pedirAoGestor } ou
// { problema } com o campo.
export function lerContatoDaCoordenacao(corpo) {
  const { leadId, area, chave, canal, resultado } = corpo || {};
  if (!idValido(leadId) || !AREAS.includes(area) || typeof chave !== 'string' || !chave || chave.length > 300) return { problema: 'pedido' };
  if (!canalValido(canal)) return { problema: 'canal' };
  if (!resultadoDaArea(area, curto(resultado))) return { problema: 'resultado' };
  // O motivo de quem não quer renovar vem da Gestão; o Coach não o manda. Na
  // conversa de quem quer cancelar vale o do pedido.
  const { motivo = null } = corpo;
  if (motivo !== null && (area === 'cancelamento' || !motivoDeNaoRenovar(motivo))) return { problema: 'motivo' };
  return { leadId, area, chave, canal, resultado, motivo, observacao: texto(corpo.observacao), pedirAoGestor: texto(corpo.pedirAoGestor, 300) };
}
// Só o que a conta da equipe usa das tarefas dos professores: sem telefone,
// presença nem contrato, que não aparecem nessa tela.
export const turmaDaCoordenacao = ({ itens, feitos }) => ({
  itens: itens.map(({ leadId, nome, professorId, grupo, desde }) => ({ leadId, nome, professorId, grupo, desde: iso(desde) ?? (typeof desde === 'string' ? desde : null) })),
  feitos: feitos.map(({ leadId, nome, professorId, grupo, em, resultado }) => ({ leadId, nome, professorId, grupo, em, voltou: resultado === 'Já voltou' })),
});
export function lerMarcar(corpo) {
  if (!idValido(corpo?.leadId)) return { problema: 'pedido' };
  if (!motivoValido(corpo.motivo)) return { problema: 'motivo' };
  return { leadId: corpo.leadId, motivo: corpo.motivo, observacao: texto(corpo.observacao) };
}
export function lerDecisao(corpo) {
  const { leadId, chave, decisao } = corpo || {};
  if (!idValido(leadId) || typeof chave !== 'string' || !chave || chave.length > 300 || !curto(decisao)) return { problema: 'pedido' };
  return { leadId, chave, decisao, resposta: texto(corpo.resposta, 300) };
}
// Uma segunda-feira de até um ano atrás. A semana de hoje quando não veio.
export function lerSemana(corpo, hojeDia) {
  const dia = corpo?.semana ?? hojeDia;
  if (!diaValido(dia) || dia > hojeDia || dia < somarDias(hojeDia, -371)) return null;
  return semanaDoTime(dia);
}

export const toleranciaDe = (geral) => normalizeExpiredWindowDays(geral?.renewalGraceDays);

const ultimoPara = (area, u) => (u ? {
  canal: u.canal ?? null, resultado: resultadoDaArea(area, u.resultado)?.label ?? null, observacao: u.observacao || null, dia: u.dia ?? null, por: u.porNome ?? null,
} : null);

function pessoaNaLista(lead, hojeDia, agora) {
  return {
    leadId: lead.id, nome: texto(lead.name, 120) || 'Aluno', professorId: lead.professorId ?? null, consultor: texto(lead.consultantName, 80) || null,
    plano: texto(lead.currentPlanName, 120) || null, fimDia: lead.currentContractEndsAt ? diaEmBrasilia(lead.currentContractEndsAt) : null,
    presenca: presencaDe(lead, hojeDia), ultimaPresenca: lead.presenca?.ultimoDia ?? null, contato: contatoDe(lead, agora),
  };
}

const pedidoPara = (p, situacao, hojeDia) => ({
  motivo: motivoTexto(p.motivo) || null, observacao: p.observacao || null, abertoDia: p.abertoDia, prazo: prazoDaConversa(p.abertoDia),
  passouDoPrazo: passouDoPrazo(p, situacao, hojeDia), origem: p.origem ?? null, por: p.porNome ?? null, tentativas: p.tentativas || 0,
  estado: p.estado, voltaEm: p.voltaEm ?? null, confereEm: p.confereEm ?? null, sumiuDeNovo: p.estado === 'ficou' && situacao === 'conversar',
  gestor: p.gestor ? {
    texto: p.gestor.texto || null, por: p.gestor.porNome ?? null, dia: p.gestor.dia ?? null,
    resposta: p.gestor.resposta ? { decisao: p.gestor.resposta.decisao, texto: p.gestor.resposta.texto || null, por: p.gestor.resposta.porNome ?? null, dia: p.gestor.resposta.dia ?? null } : null,
  } : null,
});

// Uma linha de "O que o time fez": o contato do professor pelo Coach e o da
// coordenação. A decisão do gestor também é uma linha.
export function linhaDoTime(i) {
  const daCoordenacao = i.type === COORDENACAO_TYPE;
  const tarefa = daCoordenacao ? i.area : i.marco == null ? 'risco' : 'falta';
  return {
    id: i.id, em: iso(i.createdAt), dia: i.timeDia ?? null, por: texto(i.consultantName, 80) || 'Equipe', professorId: i.actorProfessorId ?? null,
    leadId: i.leadId, nome: texto(i.leadName, 120) || 'Aluno', tarefa, marco: i.marco ?? null, canal: i.canal ?? null, codigo: i.resultado ?? null,
    resultado: (daCoordenacao ? i.resultadoTexto : resultadoTexto(i.resultado)) || null,
    detalhe: motivoTexto(i.motivo || i.causa) || null, combinado: i.dia ?? null, observacao: i.observacao || null,
  };
}
export const montarTime = (linhas) => linhas.map(linhaDoTime).sort((a, b) => String(b.em).localeCompare(String(a.em)));

// Os últimos contatos de pessoas da equipe com o aluno, do mais novo.
export const contatosDoAluno = (interacoes) => interacoes
  .filter((i) => i.consultantName && (i.type === COORDENACAO_TYPE || i.type === 'absence_contact' || (isContactInteraction(i) && i.type !== 'daily_goal_done' && i.type !== 'status_change')))
  .slice(0, 6)
  .map((i) => ({ em: iso(i.createdAt), por: texto(i.consultantName, 80), texto: texto(i.text, 220) }));

// Os quatro números do gestor.
function resumoDe(leads, estados, coorte, hojeDia, agora) {
  const comContrato = leads.filter((l) => temContratoValendo(l, agora));
  const ids = new Set(comContrato.map((l) => l.id));
  const desde = somarDias(hojeDia, -6);
  return {
    comContrato: comContrato.length,
    vieram7: comContrato.filter((l) => l.presenca?.ultimoDia && l.presenca.ultimoDia >= desde).length,
    faltosos: estados.filter((e) => e.status === 'faltando' && ids.has(e.id)).length,
    emRisco: estados.filter((e) => e.status === 'risco' && ids.has(e.id)).length,
    venceram: summarizeCohort(coorte).cohort,
    renovaram: summarizeCohort(coorte).counts.renew,
  };
}

const ORDEM_DA_CONVERSA = ['conversar', 'gestor'];
export function montarCoordenacao({ leads, estados, geral, linhas, coorte = null, tenant, hojeDia, agora }) {
  const tolerancia = toleranciaDe(geral);
  const estadoDe = new Map(estados.map((e) => [e.id, e]));
  const itens = [];
  const depois = [];
  const esperando = [];
  for (const lead of leads) {
    const estado = estadoDe.get(lead.id) || null;
    const pessoa = () => pessoaNaLista(lead, hojeDia, agora);
    const pedido = pedidoDe(lead, estado);
    const situacao = pedido && situacaoDoPedido(pedido, {
      valendo: temContratoValendo(lead, agora), ultimaPresenca: lead.presenca?.ultimoDia ?? null, hojeDia,
    });
    if (situacao) {
      const item = {
        ...pessoa(), area: 'cancelamento', situacao, chave: chaveDoPedido(pedido), pedido: pedidoPara(pedido, situacao, hojeDia), ultimo: ultimoPara('cancelamento', pedido.ultimo),
      };
      (ORDEM_DA_CONVERSA.includes(situacao) ? itens : esperando).push(item);
      if (situacao !== 'conferindo') continue;
    }
    // Quem disse que ia cancelar e deixou o contrato acabar não é chamado para renovar.
    if (!situacao && pedido && ['trancar', 'encerrar'].includes(pedido.estado) && diasEntre(pedido.abertoDia, hojeDia) <= 90) continue;
    const v = vencimentoDe(lead, { agora, hojeDia, tolerancia });
    if (!v) continue;
    if (v.area === 'depois') { depois.push({ leadId: lead.id, nome: texto(lead.name, 120) || 'Aluno', professorId: lead.professorId ?? null, fimDia: v.fimDia, faltam: v.faltam, consultor: texto(lead.consultantName, 80) || null, presenca: presencaDe(lead, hojeDia) }); continue; }
    if (!chamarHoje(lead, v, hojeDia)) continue;
    itens.push({ ...pessoa(), area: v.area, faltam: v.faltam, chave: chaveDoVencimento(lead, v), ultimo: ultimoPara(v.area, contatoDoVencimento(lead, v)) });
  }
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  itens.sort((a, b) => (a.area === b.area
    ? (a.area === 'cancelamento' ? a.pedido.abertoDia.localeCompare(b.pedido.abertoDia) : a.area === 'vencido' ? b.faltam - a.faltam : a.faltam - b.faltam)
    : AREAS.indexOf(a.area) - AREAS.indexOf(b.area)) || porNome(a, b));
  depois.sort((a, b) => a.faltam - b.faltam || porNome(a, b));
  return {
    geradoEm: agora.toISOString(), hoje: hojeDia, semana: semanaDoTime(hojeDia), tolerancia,
    stronizap: zapIntegrationState(tenant?.integrations?.zap) === ZAP_STATE.CONECTADO,
    itens, depois, esperando, time: montarTime(linhas),
    resumo: coorte ? resumoDe(leads, estados, coorte, hojeDia, agora) : null,
  };
}
