// As contas da tela Transferir carteira (Configurações → Manutenção da base):
// recortes, estrato da porcentagem, quem vai para quem e os textos de cada
// linha. A regra dos modos mora em ./transferencia.js; aqui ela vira a lista da
// tela. A tela e o transferenciaTela.test.js leem daqui.
import { isClientLead } from '../leads.js';
import { CONTRACT_STATUS, deriveLeadContractStatus } from '../contracts.js';
import { diasEntre, diaValido, mesDoDia, somarDias } from '../faltosos/dias.js';
import { MODO, TIPO, TURNO_JANELA_DIAS, marcarPorPorcentagem, marcarPorTurno } from './transferencia.js';

// O que entra na lista. Consultor: os três recortes do Migrar leads de antes,
// que cobrem a base inteira. Professor: os alunos (clientes) e o resto que
// ainda está com o professor (ex-alunos e leads da aula experimental).
export const ESCOPOS = Object.freeze({
  [TIPO.CONSULTOR]: [
    { id: 'abertos', label: 'Leads em aberto', match: (l) => !isClientLead(l) && l.status !== 'Perda' },
    { id: 'clientes', label: 'Clientes ativos', match: (l) => isClientLead(l) },
    { id: 'perdas', label: 'Perdas', match: (l) => !isClientLead(l) && l.status === 'Perda' },
  ],
  [TIPO.PROFESSOR]: [
    { id: 'clientes', label: 'Clientes', match: (l) => isClientLead(l) },
    { id: 'outros', label: 'Ex-alunos e outros', match: (l) => !isClientLead(l) },
  ],
});
export const ESCOPO_PADRAO = Object.freeze({ [TIPO.CONSULTOR]: ['abertos'], [TIPO.PROFESSOR]: ['clientes'] });

export const DIAS_PARA_FALTANDO = 14;

// A situação do aluno para a porcentagem misturada: vencendo, faltando (sem
// vir há mais de 14 dias pela catraca) ou em dia. Lead e perda são situações
// à parte. Sem a catraca (presencaOn false), não existe "faltando".
export function situacaoDe(lead, { agora = new Date(), hojeDia, limiarDias = 30, presencaOn = false } = {}) {
  if (!isClientLead(lead)) return lead?.status === 'Perda' ? 'perda' : 'lead';
  if (deriveLeadContractStatus(lead, agora, limiarDias) === CONTRACT_STATUS.A_VENCER) return 'vencendo';
  if (presencaOn) {
    const ultimo = lead?.presenca?.ultimoDia;
    if (!diaValido(ultimo) || (diaValido(hojeDia) && diasEntre(ultimo, hojeDia) > DIAS_PARA_FALTANDO)) return 'faltando';
  }
  return 'em-dia';
}

export const SITUACAO_TEXTO = Object.freeze({
  'em-dia': 'em dia', vencendo: 'vencendo', faltando: 'sem vir há mais de 14 dias', lead: 'lead em aberto', perda: 'perda',
});

// Os meses de stronix_presencas que cobrem a janela do turno (90 dias).
export function mesesDaJanela(hojeDia) {
  if (!diaValido(hojeDia)) return [];
  const meses = new Set();
  for (let i = 0; i < TURNO_JANELA_DIAS; i += 1) meses.add(mesDoDia(somarDias(hojeDia, -i)));
  return [...meses].sort();
}

// Junta os dias dos documentos mensais de um aluno.
export function diasDosMeses(docs) {
  const dias = {};
  for (const d of docs || []) if (d?.dias && typeof d.dias === 'object') Object.assign(dias, d.dias);
  return dias;
}

// A marcação que o modo sugere: Map leadId → índice da fatia (0 nos modos
// total e turno). semDados são os alunos sem horário suficiente no turno.
export function marcacaoDoModo({ modo, alunos, turno, turnoDe, fatias, estratoDe }) {
  if (modo === MODO.TURNO) {
    const { marcados, semDados } = marcarPorTurno(alunos, turno, turnoDe);
    return { base: new Map([...marcados].map((id) => [id, 0])), semDados };
  }
  if (modo === MODO.PORCENTAGEM) {
    const porId = marcarPorPorcentagem(alunos, (fatias || []).map((f, i) => ({ id: i, pct: f.pct })), estratoDe);
    return { base: porId, semDados: new Set() };
  }
  return { base: new Map((alunos || []).map((a) => [a.id, 0])), semDados: new Set() };
}

// Quem vai para quem, depois dos ajustes à mão (ajustes: Map leadId → true
// ou false). Cada linha marcada recebe o id de quem recebe ou um motivo:
// 'falta' (ainda não escolheu quem recebe) ou 'modalidade' (quem recebe não dá
// a modalidade do aluno). A marcada à mão fora da sugestão vai para a primeira
// fatia.
export function destinos({ tipo, modo, alunos, base, ajustes, fatias, paraUnico, paraPorModalidade, modalidadeDe, professores }) {
  const daModalidade = new Map((professores || []).map((p) => [p.id, p.modalidadeIds || []]));
  const saida = new Map();
  for (const a of alunos || []) {
    const marcado = ajustes?.has(a.id) ? ajustes.get(a.id) : base.has(a.id);
    if (!marcado) continue;
    const mod = tipo === TIPO.PROFESSOR ? modalidadeDe?.(a) ?? null : null;
    const para = modo === MODO.PORCENTAGEM
      ? fatias?.[base.get(a.id) ?? 0]?.para || null
      : (mod && paraPorModalidade?.[mod]) || paraUnico || null;
    if (!para) saida.set(a.id, { motivo: 'falta' });
    else if (mod && !(daModalidade.get(para) || []).includes(mod)) saida.set(a.id, { motivo: 'modalidade', para });
    else saida.set(a.id, { para });
  }
  return saida;
}

// Os itens do pedido (só quem tem para quem ir) e quantos vão para cada pessoa.
export function itensDoPedido(mapa) {
  const itens = [];
  const porPessoa = new Map();
  for (const [leadId, d] of mapa) {
    if (!d.para || d.motivo) continue;
    itens.push({ leadId, para: d.para });
    porPessoa.set(d.para, (porPessoa.get(d.para) || 0) + 1);
  }
  return { itens, porPessoa };
}

export const MOTIVO_TEXTO = Object.freeze({
  nao_achado: 'não existe mais',
  mudou: 'mudou de dono no meio do caminho',
  modalidade: 'quem recebe não dá a modalidade',
});

// Páginas de 30 (regra do Johnny: lista com mais de 30 itens vai em páginas).
export const POR_PAGINA = 30;
export const paginas = (n) => Math.max(1, Math.ceil(n / POR_PAGINA));
export const pagina = (lista, p) => lista.slice((p - 1) * POR_PAGINA, p * POR_PAGINA);

// Busca sem acento e sem caixa pelo nome.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const buscar = (alunos, termo) => {
  const t = semAcento(termo).trim();
  return t ? alunos.filter((a) => semAcento(a.nome).includes(t)) : alunos;
};

// Textos das duas telas.
export const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '—';
export const horaTexto = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
