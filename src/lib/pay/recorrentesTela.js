// As contas da aba Recorrentes do Financeiro (STRONIX Pay): quem está com a
// cobrança automática ligada, quem pede atenção, o que sai do cartão nos
// próximos 12 meses e a lista de todos. Puro e sem pacote.
import { getSafeDateOrNull } from '../dates.js';
import { hojeEmBrasilia, somarMeses } from '../financeiro/titulos.js';
import {
  REC_STATUS, abertasDoContrato, andamento, cartaoAVencer, cartaoTexto, ehContratoRecorrente, fimDoPlanoTexto, proximaCobranca, renovaDoContrato,
  situacaoDaRecorrencia,
} from './recorrencia.js';
import { payLigado } from './link.js';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const COBRANDO = [REC_STATUS.ATIVA, REC_STATUS.RECUSADA];
const nome = (c) => String(c.leadName || '');
const cobrando = (c) => Boolean(c.recorrencia?.cartaoId) && COBRANDO.includes(c.recorrencia.status) && c.status !== 'trancado';
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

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

// `titulos` são as parcelas dos contratos; sem elas (só o número do menu e da
// aba), quem pede atenção é o mesmo. Devolve { ligados, atencao }.
export function painelDosRecorrentes({ contratos, titulos, hoje }) {
  const atencao = contratos.map((contrato) => {
    const pede = atencaoDe(contrato, titulos, hoje);
    return pede && { ...pede, contrato };
  }).filter(Boolean);
  atencao.sort((a, b) => ORDEM[a.tipo] - ORDEM[b.tipo] || nome(a.contrato).localeCompare(nome(b.contrato), 'pt-BR'));
  return { ligados: contratos.filter(cobrando).length, atencao };
}

// "1 bloqueado, 2 sem cartão", para o número de quem pede atenção.
const NOMES = { bloqueada: ['bloqueado', 'bloqueados'], recusada: ['recusado', 'recusados'], vencido: ['cartão vencido', 'cartões vencidos'], semCartao: ['sem cartão', 'sem cartão'], vencendo: ['cartão vencendo', 'cartões vencendo'] };
export function resumoDaAtencao(atencao) {
  if (!atencao.length) return 'Tudo em ordem';
  return Object.keys(ORDEM).map((tipo) => [tipo, atencao.filter((a) => a.tipo === tipo).length]).filter(([, n]) => n)
    .map(([tipo, n]) => `${n} ${NOMES[tipo][n === 1 ? 0 : 1]}`).join(', ');
}

// --- O que ainda vai sair do cartão (Johnny, 25/12/2026: "recorrentes futuros") ---

export const MESES_A_FRENTE = 12;
export const nomeDoMes = (mes) => MESES[Number(mes.slice(5, 7)) - 1] || '';
export const fimDoContrato = (c) => { const d = getSafeDateOrNull(c?.endsAt); return d ? hojeEmBrasilia(d) : null; };
const renovaMesmo = (c) => renovaDoContrato(c) && !c.recorrencia?.saida && !c.recorrencia?.semRenovacao;

// Mês a mês, o que sai do cartão: as parcelas já contratadas (`certo`) e as que
// só existem se o plano renovar (`renova`), pelo valor da última parcela de
// hoje. A vencida e a recusada contam no dia da próxima tentativa. O contrato
// sem cartão, o bloqueado e o trancado ficam fora: o cartão deles não é cobrado.
export function mesesDoCartao({ contratos, titulos, hoje, quantos = MESES_A_FRENTE }) {
  const primeiro = `${hoje.slice(0, 7)}-01`;
  const meses = Array.from({ length: quantos }, (_, i) => ({ mes: somarMeses(primeiro, i).slice(0, 7), certoCentavos: 0, renovaCentavos: 0, itens: [] }));
  const porMes = new Map(meses.map((m) => [m.mes, m]));
  const por = (contrato, item) => {
    const m = porMes.get(item.dia.slice(0, 7));
    if (!m) return;
    m[item.renova ? 'renovaCentavos' : 'certoCentavos'] += item.valorCentavos;
    m.itens.push({ ...item, contrato });
  };
  for (const c of contratos.filter(cobrando)) {
    const ate = c.recorrencia.saida?.ate;
    const abertas = abertasDoContrato(c.id, titulos).filter((t) => !ate || t.vencimento <= ate);
    const prox = proximaCobranca({ contrato: c, titulos, hoje });
    for (const t of abertas) {
      const dia = t.id === prox?.tituloId ? prox.dia : t.vencimento < hoje ? hoje : t.vencimento;
      por(c, { id: t.id, dia, rotulo: t.rotulo, valorCentavos: t.valorCentavos, renova: false });
    }
    const fim = fimDoContrato(c);
    const ultima = titulos.filter((t) => t.contratoId === c.id && t.status !== 'cancelado' && !t.restanteDe).sort((a, b) => b.vencimento.localeCompare(a.vencimento))[0];
    if (!fim || !ultima || !renovaMesmo(c)) continue;
    for (let i = 0; i < quantos; i += 1) por(c, { id: `${c.id}-r${i}`, dia: somarMeses(fim, i), rotulo: 'se renovar', valorCentavos: ultima.valorCentavos, renova: true });
  }
  for (const m of meses) m.itens.sort((a, b) => a.dia.localeCompare(b.dia) || nome(a.contrato).localeCompare(nome(b.contrato), 'pt-BR'));
  return meses;
}

// Tudo o que falta cobrar do que já foi contratado, também depois de 12 meses.
export const faltaCobrar = ({ contratos, titulos }) => contratos.filter(cobrando).reduce((s, c) => {
  const ate = c.recorrencia.saida?.ate;
  return s + abertasDoContrato(c.id, titulos).filter((t) => !ate || t.vencimento <= ate).reduce((n, t) => n + t.valorCentavos, 0);
}, 0);

// Todos os recorrentes, por nome, com o que a tabela mostra de cada um.
export function listaDosRecorrentes({ contratos, titulos, hoje }) {
  return contratos.map((contrato) => {
    const pede = atencaoDe(contrato, titulos, hoje);
    const s = situacaoDaRecorrencia({ contrato, titulos, hoje });
    const prox = cobrando(contrato) ? proximaCobranca({ contrato, titulos, hoje }) : null;
    const daVez = prox || abertasDoContrato(contrato.id, titulos)[0] || null;
    return {
      contrato,
      ...andamento(contrato.id, titulos),
      cartao: contrato.recorrencia?.cartaoId ? cartaoTexto(contrato.recorrencia.cartao) : null,
      proximaEm: prox?.dia ?? null,
      valorCentavos: daVez?.valorCentavos ?? null,
      fim: fimDoPlanoTexto(contrato, fimDoContrato(contrato)),
      naoRenova: !renovaMesmo(contrato),
      atencao: Boolean(pede),
      selo: pede ? { tom: pede.tipo === 'bloqueada' || pede.tipo === 'vencido' || pede.tipo === 'recusada' ? 'rosa' : 'ambar', texto: pede.selo } : { tom: s.tom === 'verde' ? 'verde' : 'cinza', texto: s.titulo },
    };
  }).sort((a, b) => nome(a.contrato).localeCompare(nome(b.contrato), 'pt-BR'));
}
export const FILTROS_DOS_RECORRENTES = Object.freeze([
  { id: 'todos', nome: 'Todos', cabe: () => true },
  { id: 'atencao', nome: 'Pedem atenção', cabe: (r) => r.atencao },
  { id: 'emdia', nome: 'Em dia', cabe: (r) => !r.atencao },
  { id: 'termina', nome: 'Não renovam', cabe: (r) => r.naoRenova },
]);
