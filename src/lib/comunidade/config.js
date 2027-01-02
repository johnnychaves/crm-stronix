// A Comunidade do app do aluno (Johnny, 24/12/2026): a meta da academia no mês,
// o ranking e as conquistas, na aba Feed do STRONIX Coach. Aqui moram a chave
// (nasce desligada) e a meta de cada mês, com o prêmio que vale para todos.
// Decisões do Johnny: todo aluno participa, sem escolha no app; a recepção tira o
// nome de quem pedir, e menor de 18 fica sem o nome até o responsável autorizar.
//
// Puro: a api/ lê. Só importa as contas de dia.
import { somarDias } from '../faltosos/dias.js';

export const CONFIG_COMUNIDADE_ID = 'comunidade';

// O selo Novo no cartão da Loja some sozinho depois desta data.
export const COMUNIDADE_NOVO_ATE = '2027-02-28';

export const ALVO_LIMITES = Object.freeze([10, 100_000]);
export const PREMIO_MAX = 120;

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const mesValido = (mes) => typeof mes === 'string' && MES_RE.test(mes);

const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeDoMes = (mes) => (mesValido(mes) ? NOMES[Number(mes.slice(5)) - 1] : '');

// O mês `n` depois (ou antes) deste, em 'AAAA-MM'.
export function somarMes(mes, n) {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5)) - 1 + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}
export const ultimoDiaDoMes = (mes) => somarDias(`${somarMes(mes, 1)}-01`, -1);

const alvoValido = (n) => Number.isInteger(n) && n >= ALVO_LIMITES[0] && n <= ALVO_LIMITES[1];
const textoDoPremio = (v) => (typeof v === 'string' ? v.trim().slice(0, PREMIO_MAX) : '');

export function configDaComunidade(dados) {
  const metas = {};
  for (const [mes, m] of Object.entries(dados?.metas ?? {})) {
    if (mesValido(mes)) metas[mes] = { alvo: alvoValido(m?.alvo) ? m.alvo : null, premio: textoDoPremio(m?.premio) };
  }
  return { ligada: dados?.ligada === true, metas };
}

// A sugestão sai do melhor dos três últimos meses fechados mais 3%, para cima, na
// centena: dá para alcançar, mas pede um pouco mais do que já foi feito.
export function metaSugerida(totais) {
  const melhor = Math.max(0, ...(totais || []).slice(-3).map((t) => Number(t?.total) || 0));
  if (!melhor) return null;
  const passo = melhor >= 1000 ? 100 : 10;
  return Math.ceil((melhor * 1.03) / passo) * passo;
}

// A meta que vale no mês: a que a academia escreveu e, sem ela, a sugerida.
export function metaDoMes(config, mes, totais) {
  const escrita = config?.metas?.[mes];
  return {
    alvo: escrita?.alvo ?? metaSugerida(totais),
    premio: escrita?.premio ?? '',
    escrita: escrita?.alvo != null,
  };
}

export function problemaDaMeta({ alvo, premio }) {
  if (!alvoValido(alvo)) return { campo: 'alvo', texto: `A meta é um número de treinos, de ${ALVO_LIMITES[0]} a ${ALVO_LIMITES[1].toLocaleString('pt-BR')}.` };
  if (String(premio ?? '').trim().length > PREMIO_MAX) return { campo: 'premio', texto: `O prêmio cabe em ${PREMIO_MAX} letras.` };
  return null;
}
export const metaParaGravar = ({ alvo, premio }) => ({ alvo, premio: textoDoPremio(premio) });
