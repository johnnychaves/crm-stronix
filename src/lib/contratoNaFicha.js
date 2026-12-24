// Os textos do contrato na aba Contratos da ficha: a frase da vigência, as
// modalidades, as aulas por semana, as parcelas pagas, o trancamento que resta
// e quando o contrato antigo acabou. Puro: a tela só desenha. Desenho B,
// escolhido pelo Johnny em 24/12/2026
// (https://claude.ai/artifact/EzfAKu1K39Brn5NbpNb5Sa).
import { CONTRACT_STATUS } from './contracts.js';
import { CONTRACT_ORIGIN, HISTORY_STATUS } from './contractHistory.js';
import { originTextOf, shortContractId } from './contractsTab.js';
import { calendarDaysBetween, getSafeDateOrNull } from './dates.js';
import { modalidadesDoContrato } from './planos.js';
import { agendaDoContrato } from './agenda/regra.js';
import { restaTrancamentoTexto } from './contratosRegras.js';
import { situacaoDoTitulo } from './financeiro/titulos.js';

export const fmtDia = (d) => getSafeDateOrNull(d)?.toLocaleDateString('pt-BR') ?? '—';
const plural = (n, um, mais) => `${n} ${n === 1 ? um : mais}`;
const dias = (n) => plural(n, 'dia', 'dias');
const maiuscula = (t) => t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1);
const minuscula = (t) => (t ? t.charAt(0).toLocaleLowerCase('pt-BR') + t.slice(1) : null);

// A frase grande do card e a linha de apoio. A contagem é a do
// heroCountdownOf (ou da contagemDaVolta, no trancado com volta marcada); o
// contrato fechado diz quando e por que acabou.
export function fraseDaVigencia({ contrato, status, facts, countdown, pct, now = new Date() }) {
  if (status === CONTRACT_STATUS.CANCELADO) {
    const para = contrato?.transferidoPara;
    if (para) {
      return {
        frase: 'Transferido',
        apoio: [`${para.leadNome ? `para ${para.leadNome}, ` : ''}em ${fmtDia(facts.cancelledAt)}`, Number.isInteger(para.dias) && dias(para.dias)].filter(Boolean).join(', '),
      };
    }
    return { frase: 'Cancelado', apoio: [`em ${fmtDia(facts.cancelledAt)}`, minuscula(facts.cancelReason)].filter(Boolean).join(', ') };
  }
  if (status === CONTRACT_STATUS.VENCIDO) {
    const n = calendarDaysBetween(contrato?.endsAt, now) || 0;
    return { frase: n > 0 ? `Venceu há ${dias(n)}` : 'Venceu hoje', apoio: `em ${fmtDia(contrato?.endsAt)}` };
  }
  const { label, days, note } = countdown;
  if (status === CONTRACT_STATUS.AGENDADO) return { frase: days > 0 ? `Começa em ${dias(days)}` : 'Começa hoje', apoio: null };
  if (status === CONTRACT_STATUS.TRANCADO) return { frase: label === 'Volta hoje' ? label : `${label} ${dias(days)}`, apoio: note.replace(' · ', ', ') };
  if (note === 'vence hoje') return { frase: 'Vence hoje', apoio: null };
  return { frase: `${days === 1 ? 'Falta' : 'Faltam'} ${dias(days)}`, apoio: `${pct}% do contrato já passou` };
}

const nomeDaModalidade = (modalities, id) => (modalities || []).find((m) => m?.id === id)?.name ?? null;
const juntar = (nomes) => (nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0]);

// As modalidades do plano e dos adicionais, e quantas aulas por semana cada
// uma dá (só com a regra da agenda). O contrato sem plano no catálogo, como o
// importado, devolve null: não se inventa.
export function modalidadesNaFicha(contrato, { planos, modalities, comAgenda = false } = {}) {
  const plano = (planos || []).find((p) => p?.id && p.id === contrato?.planId) || null;
  const nomes = modalidadesDoContrato(contrato, plano).map((id) => nomeDaModalidade(modalities, id)).filter(Boolean);
  if (!nomes.length) return null;
  const semana = !comAgenda ? [] : Object.entries(agendaDoContrato(contrato, plano) || {})
    .map(([id, r]) => ({ nome: nomeDaModalidade(modalities, id), aulas: Number(r?.aulasSemana) || 0 }))
    .filter((s) => s.nome && s.aulas > 0);
  // Com uma modalidade só, o nome não se repete embaixo.
  const texto = semana.map((s) => `${nomes.length > 1 ? `${s.nome}, ` : ''}${plural(s.aulas, 'vez', 'vezes')} por semana`).join('; ');
  return { nomes: juntar(nomes), semana: texto || null };
}

const ddmmaaaa = (iso) => String(iso || '').split('-').reverse().join('/');

// Como está o pagamento do contrato, pelas parcelas dele (`titulos`, o que a
// ficha já leu; null sem o Financeiro). A parcela paga em parte só conta como
// paga quando o restante também entrou. Sem parcela, null.
export function pagamentoDoContrato(titulos, contratoId, hoje) {
  const doContrato = (titulos || []).filter((t) => contratoId && t.contratoId === contratoId && t.status !== 'cancelado');
  const parcelas = doContrato.filter((t) => !t.restanteDe);
  if (!parcelas.length) return null;
  const abertas = doContrato.filter((t) => t.status === 'aberto').sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
  const devendo = new Set(abertas.map((t) => t.restanteDe).filter(Boolean));
  // O restante de um restante leva à parcela de origem.
  const origem = new Map(doContrato.map((t) => [t.id, t.restanteDe]));
  for (const id of [...devendo]) for (let de = origem.get(id); de && !devendo.has(de); de = origem.get(de)) devendo.add(de);
  const pagas = parcelas.filter((t) => t.status === 'pago' && !devendo.has(t.id)).length;
  const vencidas = abertas.filter((t) => situacaoDoTitulo(t, hoje) === 'vencido').length;
  const total = parcelas.length;
  const proxima = abertas[0];
  const texto = !abertas.length ? (total === 1 ? 'Pago' : `As ${total} parcelas pagas`)
    : total === 1 ? 'Em aberto' : `${pagas} de ${total} parcelas pagas`;
  const apoio = vencidas ? plural(vencidas, 'parcela vencida', 'parcelas vencidas')
    : proxima ? `${total === 1 ? 'vence' : 'próxima'} em ${ddmmaaaa(proxima.vencimento)}` : null;
  return { texto, apoio, alerta: vencidas > 0 };
}

// "Restam 30 dias e 2 vezes" e o que já foi usado. `disponivel` é o do
// trancamentoDisponivel. No contrato fechado só interessa o que foi usado.
export function trancamentoDoContrato(disponivel, { fechado = false } = {}) {
  if (!disponivel) return null;
  const { regra, pode, diasUsados, vezesUsadas } = disponivel;
  const usou = vezesUsadas || diasUsados ? `${dias(diasUsados)}${vezesUsadas ? `, ${plural(vezesUsadas, 'vez', 'vezes')}` : ''}` : null;
  if (fechado) return { texto: usou || 'Nunca trancou', apoio: null };
  const jaUsou = usou && `já usou ${usou}`;
  if (!regra.permite) return { texto: 'Não permite', apoio: jaUsou };
  if (!pode) return { texto: 'Já usou tudo', apoio: jaUsou };
  return { texto: restaTrancamentoTexto(disponivel)?.replace(/ de trancamento\.$/, '') ?? 'Sem limite', apoio: jaUsou };
}

// De onde o contrato veio: "2ª renovação" e, embaixo, o contrato de antes.
export function origemDoContrato(origin) {
  const antes = origin?.previous;
  if (origin?.kind === CONTRACT_ORIGIN.TRANSFERENCIA) {
    return { texto: maiuscula(originTextOf(origin)), apoio: [origin.dias && dias(origin.dias), origin.deContratoId && `contrato ${shortContractId(origin.deContratoId)}`].filter(Boolean).join(', ') || null };
  }
  const ate = origin?.kind !== CONTRACT_ORIGIN.RENOVACAO && origin?.coverageEnd ? `, até ${fmtDia(origin.coverageEnd)}` : '';
  return { texto: maiuscula(originTextOf(origin)), apoio: antes?.planName ? `veio de ${antes.planName}${ate}` : null };
}

// Quando o contrato antigo acabou, a única coisa ao lado do nome com a linha
// fechada (Johnny, 24/12/2026).
export function fimDoAnterior(f) {
  if (f.neverTookEffect) return 'Nunca começou';
  if (f.status === HISTORY_STATUS.TRANSFERIDO) return `Transferido em ${fmtDia(f.actualEnd)}`;
  if (f.status === CONTRACT_STATUS.CANCELADO) return `Cancelado em ${fmtDia(f.actualEnd)}`;
  if (f.status === HISTORY_STATUS.EM_USO || f.status === CONTRACT_STATUS.ATIVO || f.status === CONTRACT_STATUS.A_VENCER) return `Em uso até ${fmtDia(f.actualEnd)}`;
  if (f.status === CONTRACT_STATUS.TRANCADO) return 'Trancado';
  if (f.status === CONTRACT_STATUS.AGENDADO) return `Começa em ${fmtDia(f.start)}`;
  return `Terminou em ${fmtDia(f.actualEnd)}`;
}

// Como acabou, por extenso, na linha aberta.
export function comoTerminou(f) {
  if (f.neverTookEffect) return { texto: 'Nunca começou', apoio: f.cancelReason };
  if (f.status === HISTORY_STATUS.TRANSFERIDO) return { texto: 'Foi para outra pessoa', apoio: null };
  if (f.status === CONTRACT_STATUS.CANCELADO) return { texto: 'Cancelado', apoio: f.cancelReason };
  if (f.status === HISTORY_STATUS.RENOVADO) return { texto: 'Renovou', apoio: f.endReason.text };
  if (f.status === CONTRACT_STATUS.VENCIDO) return { texto: 'Venceu', apoio: f.endReason.text };
  return null;
}
