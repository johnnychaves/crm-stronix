// A Meta diária do professor no STRONIX Coach: o que vai na lista e o que se
// aceita no contato. Puro: recebe objetos simples e não toca o banco (o banco
// mora no _coachMetaDados.js). As contas são as da Meta do professor daqui
// (src/lib/faltosos/metaProfessor.js), para os dois sistemas dizerem o mesmo.
// Aprovado pelo Johnny em 22/12/2026: https://claude.ai/artifact/ASJukkFcUtudEDYvXfWT7Q.
import { contactOf, contactLabel } from '../src/lib/guardian.js';
import { resumoDaPresenca } from '../src/lib/presencaResumo.js';
import { diaEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { normalizarConfigFaltosos } from '../src/lib/faltosos/configFaltosos.js';
import { motivoNaTela } from '../src/lib/faltosos/risco.js';
import { emConversaDeCancelar } from '../src/lib/coordenacao.js';
import { chaveDaTarefa } from '../src/lib/faltosos/contatoDeFalta.js';
import {
  CANAIS, diasSemVir, feitosDaSemana, inicioDosFeitos, pendentesDe, pendentesDeRisco, resultadoTexto, ultimoContatoDe,
} from '../src/lib/faltosos/metaProfessor.js';
import { zapIntegrationState, ZAP_STATE } from '../src/lib/zapIntegration.js';

export const META_MENSAGENS = Object.freeze({
  limite: 'Muitos pedidos. Tente de novo mais tarde.',
  pedido: 'Pedido inválido.',
  bloqueada: 'O acesso desta academia está pausado. Fale com o gestor.',
  pessoa: 'O seu acesso não inclui a Meta diária. Fale com o gestor.',
  deOutro: 'Esse aluno não é da sua carteira.',
  sumiu: 'Esse aluno não está mais na lista.',
  mudou: 'A tarefa deste aluno mudou. A lista foi atualizada.',
  resultado: 'Escolha o que aconteceu.',
  causa: 'Escolha o que está acontecendo.',
  motivo: 'Escolha o motivo.',
  dia: 'Escolha o dia combinado, de hoje até 60 dias.',
  canal: 'Escolha como foi o contato.',
});

const OBS_MAX = 500;
const texto = (v) => (typeof v === 'string' ? v.trim() : '');
const digitos = (v) => String(v ?? '').replace(/\D/g, '');
export const idValido = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200 && !v.includes('/');
export const iso = (v) => (typeof v?.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null)?.toISOString() ?? null;

// { professorId } da leitura: um professor, ou null para a academia inteira.
export function lerPedidoDaMeta(corpo) {
  const professorId = corpo?.professorId ?? null;
  return professorId === null || idValido(professorId) ? { professorId } : null;
}

const PAPEIS_QUE_VEEM_TUDO = new Set(['dono', 'coordenacao']);

// Quem registra. O Coach já conferiu o login: manda o uid daqui e, para o dono
// que entrou só com a conta do Coach (sem uid), o nome e o papel.
export function lerPessoa(corpo) {
  const p = corpo?.pessoa;
  const uid = p?.uid ?? null;
  if (uid !== null) return idValido(uid) ? { uid, nome: null, papel: null } : null;
  const nome = texto(p?.nome).slice(0, 120);
  return nome && PAPEIS_QUE_VEEM_TUDO.has(p?.papel) ? { uid: null, nome, papel: p.papel } : null;
}

// O professor só mexe no aluno dele; dono e coordenação, em qualquer um.
export const podeRegistrar = (pessoa, estado) => PAPEIS_QUE_VEEM_TUDO.has(pessoa.papel)
  || (pessoa.papel === 'professor' && Boolean(pessoa.professorId) && pessoa.professorId === estado?.professorId);

// O contato pedido, ou null quando nem o formato serve. O resultado e o que ele
// pede quem confere é o detalheDoCoach, com o estado relido.
export function lerContato(corpo) {
  const { leadId, chave, canal, resultado } = corpo || {};
  const curto = (v) => (typeof v === 'string' && v.length <= 40 ? v : null);
  if (!idValido(leadId) || typeof chave !== 'string' || !chave || chave.length > 200) return null;
  return {
    leadId, chave,
    canal: CANAIS.some((c) => c.id === canal) ? canal : null,
    resultado: curto(resultado),
    causa: curto(corpo.causa), motivo: curto(corpo.motivo), dia: curto(corpo.dia),
    observacao: texto(corpo.observacao).slice(0, OBS_MAX),
  };
}

export function contatoDe(lead, agora) {
  const c = contactOf(lead, agora);
  const telefone = digitos(c.phone);
  return { telefone: telefone.length >= 10 ? telefone : null, responsavel: c.viaGuardian ? contactLabel(c) : null };
}

// "11001..." dos 30 dias até hoje, o mais antigo primeiro.
export const presencaDe = (lead, hojeDia) => {
  const p = resumoDaPresenca(lead, hojeDia);
  return p ? { texto: p.longo, vezes30: p.vezes30, dias: p.marcas.map((m) => (m ? '1' : '0')).join(''), tom: p.tom } : null;
};

function itemDaMeta(estado, lead, grupo, hojeDia, agora) {
  const ultimo = ultimoContatoDe(estado);
  const risco = grupo === 'risco' ? lead?.risco || null : null;
  return {
    leadId: estado.id,
    nome: texto(lead?.name) || 'Aluno',
    grupo,
    chave: chaveDaTarefa(estado),
    professorId: estado.professorId ?? null,
    // Desde quando a tarefa espera, para a coordenação ver o que está parado.
    desde: estado.tarefa.criadaEm ?? null,
    marco: grupo === 'falta' ? estado.tarefa.marco ?? null : null,
    urgente: grupo === 'falta' && Boolean(estado.urgente || estado.tarefa.urgente),
    contratoTerminaEm: estado.contratoTerminaEm ?? null,
    diasSemVir: grupo === 'falta' ? diasSemVir(estado, hojeDia) : null,
    ultimaPresenca: estado.ultimaPresenca ?? null,
    risco: risco && {
      tipo: risco.tipo ?? null, nivel: risco.nivel ?? null, motivo: motivoNaTela(risco, lead.clienteSince, hojeDia), antes: risco.antes ?? null, agora: risco.agora ?? null,
    },
    presenca: presencaDe(lead, hojeDia),
    contato: contatoDe(lead, agora),
    ultimoContato: ultimo && {
      canal: ultimo.canal ?? null, resultado: resultadoTexto(ultimo.resultado), em: iso(ultimo.feitaEm), por: texto(ultimo.feitaPorNome) || null,
    },
  };
}

// A resposta da coach-meta. `estados` são os documentos de stronix_faltosos do
// recorte ({ id, ...doc }) e `leads` um mapa por id com os clientes do recorte.
export function montarMeta({ estados, leads, config, tenant, hojeDia, agora }) {
  const cfg = normalizarConfigFaltosos(config);
  // O aluno que saiu da academia some da lista antes de a conta da manhã fechar.
  // Quem disse que quer cancelar também sai: a conversa é da coordenação.
  const vivos = estados.filter((d) => leads.has(d.id) && !emConversaDeCancelar(leads.get(d.id), { estado: d, agora, hojeDia }));
  const nomeDe = (id) => leads.get(id)?.name || '';
  const faltas = pendentesDe(vivos, hojeDia, nomeDe);
  const riscos = pendentesDeRisco(vivos, nomeDe);
  const feitos = feitosDaSemana(estados, inicioDosFeitos(cfg, hojeDia));
  const semana = somarDias(hojeDia, -29);
  return {
    geradoEm: agora.toISOString(),
    hoje: hojeDia,
    // Sem a catraca, os faltosos vêm da importação e não há risco.
    catraca: Boolean(cfg.ultimaContaCatraca),
    contaDe: cfg.ultimaContaCatraca ?? null,
    marcos: cfg.marcos,
    stronizap: zapIntegrationState(tenant?.integrations?.zap) === ZAP_STATE.CONECTADO,
    itens: [
      ...faltas.map((d) => itemDaMeta(d, leads.get(d.id), 'falta', hojeDia, agora)),
      ...riscos.map((d) => itemDaMeta(d, leads.get(d.id), 'risco', hojeDia, agora)),
    ],
    feitos: feitos.map((d) => ({
      chave: d.chaveFeito, leadId: d.id, nome: texto(nomeDe(d.id)) || 'Aluno', professorId: d.professorId ?? null,
      grupo: d.tarefa.tipo === 'risco' ? 'risco' : 'falta',
      resultado: d.tarefa.status === 'voltou' ? 'Já voltou' : resultadoTexto(d.tarefa.resultado),
      treino: ['quer_treino_novo', 'ajustar_treino'].includes(d.tarefa.resultado),
      em: iso(d.tarefa.feitaEm), por: texto(d.tarefa.feitaPorNome) || null,
    })),
    // Quantas vezes cada aluno veio nos últimos 30 dias, para o Coach escolher
    // quem monta treino primeiro. Quem nunca passou na catraca fica de fora.
    frequencia: Object.fromEntries([...leads.values()]
      .filter((l) => Array.isArray(l.presenca?.dias))
      .map((l) => [l.id, new Set(l.presenca.dias.filter((d) => d >= semana && d <= hojeDia)).size])),
  };
}

export const hojeDe = (agora) => diaEmBrasilia(agora);
