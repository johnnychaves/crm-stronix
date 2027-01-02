// O bloqueio por inadimplência da Gestão (Johnny, 24/12/2026: "preciso que o
// gestão bloqueie o cadastro quando houver inadimplência, e isso precisa ser
// configurável"). Substitui a decisão de 22/12, em que a Gestão só copiava o
// bloqueio da Next Fit.
//
// Nada é gravado no cliente: a conta roda na leitura, sobre as parcelas em
// aberto dele (de qualquer contrato ou avulsa). Por isso receber, renegociar,
// cancelar ou trocar o vencimento desbloqueia na hora. A única marca no lead é a
// liberação por alguns dias:
//   bloqueioLiberado: { ate, em, motivo, porId, porNome }
// que vale até o dia `ate`, inclusive. Depois dele, quem ainda deve volta a
// ficar bloqueado sozinho.
//
// A configuração é o mapa `bloqueio` de stronix_config/financeiro
// (financeiro/config.js): { ligado, dias, recepcao, app, equipe }.
// Puro: a tela e a api (catraca e app do aluno) leem daqui.
import { configBloqueio } from './financeiro/config.js';
import { ddmm, diaValido, diasEntre, somarDias } from './faltosos/dias.js';

export const LIBERAR_DIAS = Object.freeze([1, 3, 7, 15]);
export const LIBERAR_MAX = 30;
export const MOTIVO_DO_LIBERAR_MAX = 200;

/**
 * As parcelas vencidas juntadas por cliente. `titulos` pode trazer de tudo: só
 * a que está em aberto e venceu antes de `hoje` conta.
 * @returns {Map<string, {maisAntiga: string, centavos: number, parcelas: number}>}
 */
export function vencidasPorCliente(titulos, hoje) {
  const mapa = new Map();
  for (const t of titulos || []) {
    if (!t?.leadId || t.status !== 'aberto' || !diaValido(t.vencimento) || t.vencimento >= hoje) continue;
    const v = mapa.get(t.leadId) || { maisAntiga: t.vencimento, centavos: 0, parcelas: 0 };
    if (t.vencimento < v.maisAntiga) v.maisAntiga = t.vencimento;
    v.centavos += Number.isInteger(t.valorCentavos) ? t.valorCentavos : 0;
    v.parcelas += 1;
    mapa.set(t.leadId, v);
  }
  return mapa;
}

/** A liberação gravada no lead, ou null quando está fora do formato. */
export function liberacaoDe(lead) {
  const l = lead?.bloqueioLiberado;
  return l && diaValido(l.ate) ? l : null;
}

/**
 * O bloqueio de um cliente hoje. `maisAntiga` é o vencimento (AAAA-MM-DD) da
 * parcela em aberto mais antiga. null quando ele não deve, quando o atraso ainda
 * cabe na folga ou quando o bloqueio está desligado.
 * @returns {{bloqueado: boolean, desde: string, atraso: number, vencimento: string, liberadoAte: string|null}|null}
 */
export function bloqueioDoCliente({ maisAntiga, lead = null, config, hoje }) {
  const regra = configBloqueio(config?.bloqueio);
  if (!regra.ligado || !diaValido(maisAntiga)) return null;
  const atraso = diasEntre(maisAntiga, hoje);
  if (atraso <= regra.dias) return null;
  const liberacao = liberacaoDe(lead);
  const liberado = Boolean(liberacao) && liberacao.ate >= hoje;
  const comeca = somarDias(maisAntiga, regra.dias + 1);
  // Quem foi liberado e não pagou voltou a ficar bloqueado no dia seguinte.
  const volta = liberacao && !liberado ? somarDias(liberacao.ate, 1) : comeca;
  return {
    bloqueado: !liberado,
    desde: volta > comeca ? volta : comeca,
    atraso,
    vencimento: maisAntiga,
    liberadoAte: liberado ? liberacao.ate : null,
  };
}

/** `onde` é 'recepcao', 'app' ou 'equipe': o bloqueio vale ali? */
export function travaEm(bloqueio, onde, config) {
  return Boolean(bloqueio?.bloqueado) && configBloqueio(config?.bloqueio)[onde] === true;
}

const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

export const textoDoBloqueio = (b) => `Bloqueado: parcela vencida há ${dias(b.atraso)}`;
export const textoDaLiberacao = (b) => `Liberado até ${ddmm(b.liberadoAte)}, com parcela vencida há ${dias(b.atraso)}`;

/** O problema do pedido de liberar, ou '' quando dá para gravar. */
export function problemaDoLiberar({ ate, motivo, hoje }) {
  if (!diaValido(ate)) return 'Escolha até quando liberar.';
  if (ate < hoje) return 'Escolha de hoje em diante.';
  if (diasEntre(hoje, ate) > LIBERAR_MAX) return `Libere por no máximo ${LIBERAR_MAX} dias.`;
  if (!String(motivo || '').trim()) return 'Escreva o motivo.';
  if (String(motivo).trim().length > MOTIVO_DO_LIBERAR_MAX) return `O motivo tem no máximo ${MOTIVO_DO_LIBERAR_MAX} letras.`;
  return '';
}

export const linhaDaLiberacao = ({ ate, motivo }) => `Bloqueio por inadimplência liberado até ${ddmm(ate)}. Motivo: ${motivo.trim().replace(/\.+$/, '')}.`;
export const LINHA_DO_REBLOQUEAR = 'Liberação cancelada: o bloqueio por inadimplência voltou a valer.';
