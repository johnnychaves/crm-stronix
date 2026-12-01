// Textos do ContractModal que dependem de números que o modal já calcula. Ficam
// aqui, puros, para o teste cobrir cada estado sem montar a tela.
import { SEAM_KIND, seamLabel } from './renewal.js';

const fmtDate = (d) => (d ? d.toLocaleDateString('pt-BR') : '—');
const monthsLabel = (n) => (Number(n) === 1 ? '1 mês' : `${Number(n) || 0} meses`);

// A faixa fixa embaixo das opções de início. Sempre diz alguma coisa, para a
// altura do modal não mudar quando um aviso entra ou sai. Ordem: a regra dos dois
// dias, o aviso de encaixe (vermelho na sobreposição, âmbar no resto), a falta da
// data, a emenda perfeita, a falta do plano (sem plano não há fim) e, por fim, a
// vigência.
export function startStatusOf({ problem = null, warning = null, severe = false, startsAt = null, endsAt = null, seam = null, planMonths = 0 } = {}) {
  if (problem) return { tone: 'bad', text: problem };
  if (warning) return { tone: severe ? 'bad' : 'warn', text: warning };
  if (!startsAt) return { tone: 'warn', text: 'Escolha a data de início.' };
  if (seam?.kind === SEAM_KIND.EMENDA) return { tone: 'ok', text: seamLabel(seam) };
  if (!endsAt) return { tone: 'warn', text: 'Escolha um plano para ver a vigência.' };
  return { tone: 'ok', text: `Vigência de ${fmtDate(startsAt)} a ${fmtDate(endsAt)}, ${monthsLabel(planMonths)}.` };
}

// O que falta para confirmar, ou texto vazio, dito em frase curta para o rodapé.
// A ordem é: trava do contrato, plano, data, motivo. A trava do contrato vem
// primeiro porque nada que a pessoa escolha a resolve (contrato trancado, por
// exemplo) e a faixa da vigência já a mostra: o rodapé não pode pedir outra
// coisa. O botão fica desligado de qualquer jeito, então a ordem dos avisos do
// handleConfirm não importa.
// `pagamento` é o problema das parcelas da parte Pagamento (Financeiro do
// cliente, só com o Stronix 2.0): a soma que não bate, ou a parcela sem valor
// ou sem data.
// `adicionalForaDaTabela` (adicional de modalidade, só com o Stronix 2.0): algum
// adicional com preço diferente da tabela também pede o motivo. `adicional` é o
// problema do valor do adicional (campo vazio ou inválido).
export function confirmBlockOf({ plan = null, startsAt = null, startProblem = null, hasDiscount = false, adicionalForaDaTabela = false, reason = null, adicional = null, pagamento = null, responsavel = null } = {}) {
  if (startProblem) return 'Veja o aviso da vigência.';
  if (!plan) return 'Escolha um plano.';
  if (!startsAt) return 'Escolha a data de início.';
  if (hasDiscount && !reason) return 'Escolha o motivo do desconto.';
  if (adicionalForaDaTabela && !reason) return 'Escolha o motivo do preço do adicional.';
  if (adicional) return adicional;
  if (responsavel) return responsavel;
  if (pagamento) return pagamento;
  return '';
}

// A nota ao lado de "Motivo do desconto".
export function reasonHintOf({ hasDiscount = false, reason = null } = {}) {
  if (!hasDiscount) return 'escolha quando houver desconto';
  return reason ? '' : 'obrigatório';
}
