// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas): o que
// foi vendido no período, os contratos pela conta do Gerencial (soldContracts e
// saleTypeOf) e as avulsas lançadas à mão. Puro. As datas são texto AAAA-MM-DD
// do calendário de Brasília, como em telaFinanceiro.js.
import { ddmm, recusaDoIntervalo, somarDias } from './telaFinanceiro.js';

export const PERIODOS_VENDAS = Object.freeze(['hoje', 'semana', 'mes', 'mes-passado']);
const PADRAO = 'semana';
const ROTULO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', 'mes-passado': 'Mês passado' });
// 0 é domingo, como o getUTCDay.
const diaDaSemana = (dia) => new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)))).getUTCDay();

// O período da aba olha para trás (no A receber ele olha para frente). O
// intervalo que vale ganha do atalho e é cortado em hoje; o que começa depois
// de hoje não tem venda e cai no padrão.
export function janelaVendas({ periodo = null, de = null, ate = null } = {}, hoje) {
  if (recusaDoIntervalo(de, ate) === null && de <= hoje) {
    const fim = ate > hoje ? hoje : ate;
    return { tipo: 'intervalo', de, ate: fim, rotulo: `${ddmm(de)} a ${ddmm(fim)}` };
  }
  const p = PERIODOS_VENDAS.includes(periodo) ? periodo : PADRAO;
  if (p === 'hoje') return { tipo: p, de: hoje, ate: hoje, rotulo: ROTULO[p] };
  if (p === 'semana') return { tipo: p, de: somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7)), ate: hoje, rotulo: ROTULO[p] };
  if (p === 'mes') return { tipo: p, de: `${hoje.slice(0, 8)}01`, ate: hoje, rotulo: ROTULO[p] };
  const fimDoPassado = somarDias(`${hoje.slice(0, 8)}01`, -1);
  return { tipo: p, de: `${fimDoPassado.slice(0, 8)}01`, ate: fimDoPassado, rotulo: ROTULO[p] };
}
