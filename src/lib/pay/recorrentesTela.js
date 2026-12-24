// As contas da aba Recorrentes do Financeiro (STRONIX Pay): quem está com a
// cobrança automática ligada, quanto está previsto para o mês que vem, quem
// pede atenção e o que sai do cartão nos próximos 7 dias. Puro e sem pacote.
import { somarMeses } from '../financeiro/titulos.js';
import {
  REC_STATUS, abertasDoContrato, cartaoAVencer, cartaoTexto, ehContratoRecorrente, proximaCobranca, situacaoDaRecorrencia, somarDias,
} from './recorrencia.js';
import { payLigado } from './link.js';

export const DIAS_DA_LISTA = 7;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const COBRANDO = [REC_STATUS.ATIVA, REC_STATUS.RECUSADA];
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

// Até que dia as parcelas em aberto precisam ser lidas: o fim do mês que vem.
export const fimDoMesQueVem = (hoje) => somarDias(somarMeses(`${hoje.slice(0, 7)}-01`, 2), -1);

// Os contratos de recorrência da aba: os que valem, no recorte de consultor e
// no "Só os dele". O cliente de teste aparece só na ficha.
export const contratosDaAba = (contratos, { resp = [], dono = null } = {}) => (contratos || []).filter((c) => ehContratoRecorrente(c)
  && c.status !== 'cancelado' && c.recorrencia?.status !== REC_STATUS.ENCERRADA && c.teste !== true
  && (!dono || c.consultantAuthUid === dono) && (!resp.length || resp.includes(c.consultantId)));

// Os contratos com cartão na ficha: os de recorrência que valem, com o Pay
// ligado ou com a cobrança já em andamento.
export const contratosNoCartao = (contratos, appUser) => (contratos || []).filter((c) => ehContratoRecorrente(c)
  && c.status !== 'cancelado' && c.recorrencia?.status !== REC_STATUS.ENCERRADA && (c.recorrencia || payLigado(appUser)));

const ORDEM = { bloqueada: 0, recusada: 1, vencido: 2, semCartao: 3, vencendo: 4 };

// Por que o contrato pede alguém, ou null.
function atencaoDe(contrato, titulos, hoje) {
  const rec = contrato.recorrencia;
  const s = situacaoDaRecorrencia({ contrato, titulos, hoje });
  if (!rec?.cartaoId) return { tipo: 'semCartao', selo: 'Falta o cartão', texto: rec?.linkAte && rec.linkAte < hoje ? `O link venceu em ${ddmm(rec.linkAte)}` : 'O aluno ainda não cadastrou o cartão' };
  if (rec.status === REC_STATUS.BLOQUEADA) return { tipo: 'bloqueada', selo: 'Bloqueado', texto: `As tentativas acabaram em ${ddmm(rec.bloqueadaEm)}` };
  if (rec.status === REC_STATUS.RECUSADA) return { tipo: 'recusada', selo: 'Recusado', texto: s.texto.replace(/\.$/, '') };
  if (contrato.status === 'trancado' || rec.saida) return null;
  if (s.titulo === 'Cartão vencido') return { tipo: 'vencido', selo: 'Cartão vencido', texto: `O ${cartaoTexto(rec.cartao)} venceu` };
  if (cartaoAVencer(rec.cartao, hoje)) return { tipo: 'vencendo', selo: 'Cartão vencendo', texto: `O ${cartaoTexto(rec.cartao)} vence em ${rec.cartao.venceEm.slice(5)}/${rec.cartao.venceEm.slice(0, 4)}` };
  return null;
}

// `titulos` são as parcelas em aberto (as vencidas e as até o fim do mês que
// vem). Devolve { ligados, previsto: { mes, centavos, qtd }, atencao, proximos }.
export function painelDosRecorrentes({ contratos, titulos, hoje }) {
  const mesQueVem = somarMeses(`${hoje.slice(0, 7)}-01`, 1).slice(0, 7);
  const ate = somarDias(hoje, DIAS_DA_LISTA);
  const previsto = { mes: MESES[Number(mesQueVem.slice(5)) - 1], centavos: 0, qtd: 0 };
  const atencao = [];
  const proximos = [];
  let ligados = 0;
  for (const contrato of contratos) {
    const rec = contrato.recorrencia;
    const pede = atencaoDe(contrato, titulos, hoje);
    const prox = proximaCobranca({ contrato, titulos, hoje });
    if (pede) atencao.push({ ...pede, contrato, valorCentavos: prox?.valorCentavos ?? null });
    if (!rec?.cartaoId || !COBRANDO.includes(rec.status) || contrato.status === 'trancado') continue;
    ligados += 1;
    for (const t of abertasDoContrato(contrato.id, titulos)) {
      if (t.vencimento.slice(0, 7) !== mesQueVem || (rec.saida?.ate && t.vencimento > rec.saida.ate)) continue;
      previsto.centavos += t.valorCentavos;
      previsto.qtd += 1;
    }
    if (prox && prox.dia <= ate) proximos.push({ ...prox, contrato });
  }
  atencao.sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo] || String(a.contrato.leadName || '').localeCompare(String(b.contrato.leadName || ''), 'pt-BR'));
  proximos.sort((a, b) => a.dia.localeCompare(b.dia) || String(a.contrato.leadName || '').localeCompare(String(b.contrato.leadName || ''), 'pt-BR'));
  return { ligados, previsto, atencao, proximos };
}

// "1 bloqueado, 2 sem cartão", para o número de quem pede atenção.
const NOMES = { bloqueada: ['bloqueado', 'bloqueados'], recusada: ['recusado', 'recusados'], vencido: ['cartão vencido', 'cartões vencidos'], semCartao: ['sem cartão', 'sem cartão'], vencendo: ['cartão vencendo', 'cartões vencendo'] };
export function resumoDaAtencao(atencao) {
  if (!atencao.length) return 'Tudo em ordem';
  return Object.keys(ORDEM).map((tipo) => [tipo, atencao.filter((a) => a.tipo === tipo).length]).filter(([, n]) => n)
    .map(([tipo, n]) => `${n} ${NOMES[tipo][n === 1 ? 0 : 1]}`).join(', ');
}
