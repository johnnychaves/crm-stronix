// src/lib/pay/recorrencia.js
// A cobrança todo mês no cartão do aluno (STRONIX Pay, plano com recorrência;
// Johnny, 24/12/2026). Quem manda é a parcela: a venda cria uma por mês, o
// servidor cobra a que venceu no cartão guardado e dá baixa sozinho. Assim a
// troca de vencimento, o trancamento e a parcela paga no balcão valem sem
// nenhuma regra a mais. Puro e sem pacote: a tela e o servidor leem daqui.
//
// No contrato:
//   recorrenciaRegra { renova, avisoDias }   a cópia do plano, gravada na venda
//   recorrencia { ... }                      só o servidor grava:
//     status, renova, avisoDias, ambiente, linkId, linkAte, cartaoId,
//     cartao { bandeira, final, venceEm, titular }, tentativa, bloqueadaEm,
//     saida { pedidaEm, ate, porNome }, avisoRenovacao { em, valorCentavos }
// O link, o aceite e os códigos do cartão na Stripe moram em
// stronix_pay_cartoes, que nem a equipe lê pelo navegador.
import { fmtBRL } from '../format.js';
import { isValidCpf } from '../brazilLookups.js';
import { somarMeses } from '../financeiro/titulos.js';

export const REC_STATUS = Object.freeze({
  AGUARDANDO: 'aguardando', // falta o aluno cadastrar o cartão
  ATIVA: 'ativa',
  RECUSADA: 'recusada', // o banco recusou, ainda há tentativa marcada
  BLOQUEADA: 'bloqueada', // acabaram as tentativas: entra em Clientes bloqueados
  ENCERRADA: 'encerrada',
});
export const TENTATIVAS_MAX = 3;
export const DIAS_ENTRE_TENTATIVAS = 3;
export const AVISO_PREVIO_DIAS = 30;
export const LINK_CARTAO_DIAS = 7;
export const ID_CARTAO_RE = /^[A-Za-z0-9]{24}$/;

const reais = (c) => fmtBRL((Number(c) || 0) / 100);
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
export const somarDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export const ehContratoRecorrente = (c) => !!(c?.recorrenciaRegra && typeof c.recorrenciaRegra === 'object');
export const renovaDoContrato = (c) => (c?.recorrencia?.renova ?? c?.recorrenciaRegra?.renova) === true;
export const avisoDoContrato = (c) => Number(c?.recorrencia?.avisoDias ?? c?.recorrenciaRegra?.avisoDias) || 30;

const doContrato = (contratoId, titulos) => (titulos || [])
  .filter((t) => t.contratoId === contratoId)
  .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : (a.ordem || 0) - (b.ordem || 0)));

// Parcela que o Pay já recebeu uma vez e a equipe desfez (devolução) não volta
// sozinha para o cartão: cobrar de novo é decisão de gente.
const cobravel = (t) => t.status === 'aberto' && t.valorCentavos > 0 && !t.pagamentoLink?.pedido;
export const abertasDoContrato = (contratoId, titulos) => doContrato(contratoId, titulos).filter(cobravel);

// A parcela que vai para o cartão hoje: a vencida mais antiga, uma por dia.
export const parcelaDaVez = (contratoId, titulos, hoje) => abertasDoContrato(contratoId, titulos).find((t) => t.vencimento <= hoje) || null;

// O que a página do cartão cobra na hora: a parcela que já venceu ou, no
// primeiro cadastro, a primeira do plano, mesmo que o dia dela não tenha
// chegado. null só guarda o cartão.
export function parcelaDoCadastro({ contratoId, titulos, hoje, temCartao }) {
  const vencida = parcelaDaVez(contratoId, titulos, hoje);
  if (vencida) return vencida;
  const todas = doContrato(contratoId, titulos);
  if (temCartao || todas.some((t) => t.status === 'pago')) return null;
  return todas.find(cobravel) || null;
}

// O servidor cobra o contrato hoje? Trancado espera a volta, e o que saiu ou
// acabou não cobra. `forcar` é o "Tentar agora" da equipe, que não espera o dia.
export function cobraHoje({ contrato, titulo, hoje, forcar = false }) {
  const rec = contrato?.recorrencia;
  if (!titulo || !rec?.cartaoId || contrato.status === 'cancelado' || contrato.status === 'trancado') return false;
  if (rec.status !== REC_STATUS.ATIVA && rec.status !== REC_STATUS.RECUSADA && !(forcar && rec.status === REC_STATUS.BLOQUEADA)) return false;
  const t = rec.tentativa;
  if (forcar) return true;
  // Uma cobrança por dia: quem tem duas vencidas paga a segunda no dia seguinte.
  if (rec.ultimaEm === hoje) return false;
  if (!t || t.tituloId !== titulo.id) return true;
  return t.processando === true || (!!t.proximaEm && t.proximaEm <= hoje);
}

// O número da tentativa que vai agora para esta parcela.
export function numeroDaTentativa(rec, tituloId) {
  const t = rec?.tentativa;
  if (!t || t.tituloId !== tituloId) return 1;
  return t.processando ? t.n : t.n + 1;
}

// Depois da recusa: a próxima tentativa em 3 dias e, na última, Clientes bloqueados.
export function depoisDaRecusa({ rec, tituloId, n, hoje, motivo }) {
  const acabou = n >= TENTATIVAS_MAX;
  return {
    ...rec,
    status: acabou ? REC_STATUS.BLOQUEADA : REC_STATUS.RECUSADA,
    tentativa: { tituloId, n, em: hoje, proximaEm: acabou ? null : somarDias(hoje, DIAS_ENTRE_TENTATIVAS), motivo: motivo || null },
    bloqueadaEm: acabou ? rec?.bloqueadaEm || hoje : null,
  };
}

// A parcela que segurava a cobrança foi resolvida (paga no cartão, por Pix, no
// balcão ou cancelada): o cartão volta a valer para as próximas.
export function depoisDeResolver(rec, hoje = null) {
  if (!rec) return rec;
  const parada = rec.status === REC_STATUS.RECUSADA || rec.status === REC_STATUS.BLOQUEADA;
  return { ...rec, status: parada ? REC_STATUS.ATIVA : rec.status, tentativa: null, bloqueadaEm: null, ...(hoje ? { ultimaEm: hoje } : {}) };
}

// Quem a recepção deve bloquear na catraca porque as tentativas acabaram
// (decisão 3B do Johnny, 24/12/2026). Sai sozinho quando a parcela é paga.
export const bloqueadosNoCartao = (contratos) => (contratos || [])
  .filter((c) => c?.recorrencia?.status === REC_STATUS.BLOQUEADA && c.recorrencia.bloqueadaEm && c.status !== 'cancelado')
  .map((c) => ({
    id: c.id, leadId: c.leadId, nome: c.leadName || '', plano: c.planName || '', desde: c.recorrencia.bloqueadaEm,
    motivo: c.recorrencia.tentativa?.motivo || 'O banco não aprovou',
  }))
  .sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : a.nome.localeCompare(b.nome, 'pt-BR')));

// Por que o banco recusou, em português. O código vem da Stripe.
const MOTIVOS = {
  insufficient_funds: 'Sem limite no cartão',
  expired_card: 'Cartão vencido',
  lost_card: 'Cartão bloqueado pelo banco',
  stolen_card: 'Cartão bloqueado pelo banco',
  pickup_card: 'Cartão bloqueado pelo banco',
  incorrect_cvc: 'Código de segurança errado',
  authentication_required: 'O banco pediu para o aluno confirmar',
  card_not_supported: 'O cartão não aceita este tipo de cobrança',
};
export const motivoDaRecusa = (codigo) => MOTIVOS[codigo] || 'O banco não aprovou';

export const cartaoTexto = (cartao) => (cartao?.final ? `${cartao.bandeira || 'Cartão'} final ${cartao.final}` : 'Cartão');

// `venceEm` é 'AAAA-MM'. O cartão vale até o fim do mês impresso nele.
export const cartaoVencido = (cartao, hoje) => /^\d{4}-\d{2}$/.test(cartao?.venceEm || '') && cartao.venceEm < hoje.slice(0, 7);
export function cartaoAVencer(cartao, hoje) {
  if (!/^\d{4}-\d{2}$/.test(cartao?.venceEm || '') || cartaoVencido(cartao, hoje)) return false;
  return cartao.venceEm <= somarMeses(`${hoje.slice(0, 7)}-01`, 1).slice(0, 7);
}

// A próxima cobrança do contrato: a tentativa marcada ou a próxima parcela.
export function proximaCobranca({ contrato, titulos, hoje }) {
  const rec = contrato?.recorrencia;
  if (!rec || rec.status === REC_STATUS.ENCERRADA) return null;
  const abertas = abertasDoContrato(contrato.id, titulos).filter((t) => !rec.saida?.ate || t.vencimento <= rec.saida.ate);
  const t = abertas[0];
  if (!t) return null;
  const marcada = rec.tentativa?.tituloId === t.id ? rec.tentativa.proximaEm : null;
  const dia = marcada || (t.vencimento < hoje ? hoje : t.vencimento);
  return { tituloId: t.id, rotulo: t.rotulo, valorCentavos: t.valorCentavos, dia, tentativa: marcada ? rec.tentativa.n + 1 : 1 };
}

// O dia em que o contrato novo começaria (ou acaba): o início mais a duração.
export const fimDaRecorrencia = (inicio, meses) => somarMeses(inicio, Number(meses) || 0);

// O que o aluno autoriza. Fica guardado palavra por palavra com a data e a
// hora do servidor: é a prova que a Stripe pede numa contestação.
export function textoDoAceite({ valorCentavos, vezes, renova, meses, avisoDias = 30 }) {
  const valor = reais(valorCentavos);
  if (!renova) {
    return `Autorizo ${vezes === 1 ? `1 cobrança de ${valor}` : `${vezes} cobranças de ${valor}, uma por mês,`} neste cartão. O plano não renova sozinho.`;
  }
  return `Autorizo a cobrança de ${valor} todo mês neste cartão. O plano renova por mais ${meses} meses. A academia me avisa do valor ${avisoDias} dias antes, e posso pedir na recepção para não renovar.`;
}
export const REGRAS_DE_CANCELAMENTO = Object.freeze([
  `Para sair antes do fim, avise a academia com ${AVISO_PREVIO_DIAS} dias de antecedência. As cobranças desses ${AVISO_PREVIO_DIAS} dias continuam.`,
  'Não há multa por sair antes.',
  `Se o banco recusar uma cobrança, tentamos de novo no mesmo cartão em ${DIAS_ENTRE_TENTATIVAS} e em ${DIAS_ENTRE_TENTATIVAS * 2} dias.`,
  'Você pode trocar o cartão quando quiser, por um link novo da academia.',
]);

// O que a página do aluno mostra. Só o primeiro nome, o plano e a cobrança.
export function paginaDoCartao({ contrato, titulos, cartaoDoc, hoje, primeiroNome }) {
  const rec = contrato.recorrencia || {};
  const temCartao = !!rec.cartaoId;
  const abertas = abertasDoContrato(contrato.id, titulos);
  const agora = parcelaDoCadastro({ contratoId: contrato.id, titulos, hoje, temCartao });
  const ultima = abertas[abertas.length - 1] || null;
  const depois = abertas.filter((t) => t.id !== agora?.id);
  const base = {
    primeiroNome: primeiroNome || '',
    plano: contrato.planName || 'Seu plano',
    cartao: temCartao ? { bandeira: rec.cartao?.bandeira || null, final: rec.cartao?.final || null } : null,
    proxima: depois[0]?.vencimento || null,
    ultima: ultima?.vencimento || null,
  };
  if (cartaoDoc?.status === 'cadastrado') return { ...base, situacao: 'pronto', cobradoCentavos: cartaoDoc.cobradoCentavos || 0 };
  if (contrato.status === 'cancelado' || rec.status === REC_STATUS.ENCERRADA || !abertas.length) return { ...base, situacao: 'encerrado' };
  if (cartaoDoc?.expiraEm && cartaoDoc.expiraEm < hoje) return { ...base, situacao: 'vencido' };
  if (rec.tentativa?.processando) return { ...base, situacao: 'processando' };
  const renova = renovaDoContrato(contrato);
  const valorCentavos = (agora || abertas[0]).valorCentavos;
  const meses = Number(contrato.durationMonths) || abertas.length;
  const recusada = rec.tentativa && agora && rec.tentativa.tituloId === agora.id
    ? { dia: agora.vencimento, motivo: rec.tentativa.motivo, proximaEm: rec.tentativa.proximaEm || null, rotulo: agora.rotulo }
    : null;
  return {
    ...base,
    situacao: recusada ? 'recusado' : temCartao ? 'trocar' : 'cadastrar',
    valorCentavos,
    agoraCentavos: agora?.valorCentavos || 0,
    vezes: abertas.length,
    meses,
    renova,
    renovaEm: renova && contrato.inicioDia ? fimDaRecorrencia(contrato.inicioDia, meses) : null,
    dia: Number((depois[0] || abertas[0]).vencimento.slice(8, 10)),
    recusada,
    aceite: textoDoAceite({ valorCentavos: abertas[abertas.length - 1].valorCentavos, vezes: abertas.length, renova, meses, avisoDias: avisoDoContrato(contrato) }),
    regras: REGRAS_DE_CANCELAMENTO,
  };
}

// A mensagem pronta com o link do cartão (nunca enviada sozinha).
export function mensagemDoCartao({ primeiroNome, plano, valorCentavos, url, ate, trocar = false }) {
  return [
    `${primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!'} ${trocar
      ? `Segue o link para trocar o cartão do seu ${plano}.`
      : `Falta só cadastrar o cartão do seu ${plano}, de ${reais(valorCentavos)} por mês.`}`,
    url,
    ate ? `O link vale até ${ddmm(ate)}.` : null,
  ].filter(Boolean).join('\n');
}

// A frase da situação, para a ficha e a aba Recorrentes.
export function situacaoDaRecorrencia({ contrato, titulos, hoje }) {
  const rec = contrato?.recorrencia;
  if (!rec || rec.status === REC_STATUS.AGUARDANDO) return { tom: 'ambar', titulo: 'Falta o cartão', texto: 'O aluno ainda não cadastrou o cartão. Nada é cobrado sozinho até lá.' };
  if (rec.status === REC_STATUS.ENCERRADA || contrato.status === 'cancelado') return { tom: 'cinza', titulo: 'Encerrada', texto: 'O cartão não é mais cobrado.' };
  if (rec.status === REC_STATUS.BLOQUEADA) return { tom: 'vermelho', titulo: 'Cartão recusado', texto: `${rec.tentativa?.motivo || 'O banco não aprovou'}. As ${TENTATIVAS_MAX} tentativas acabaram, e o aluno está em Clientes bloqueados.` };
  if (rec.status === REC_STATUS.RECUSADA) return { tom: 'vermelho', titulo: 'Cartão recusado', texto: `${rec.tentativa?.motivo || 'O banco não aprovou'}. Tenta de novo em ${ddmm(rec.tentativa.proximaEm)}.` };
  if (contrato.status === 'trancado') return { tom: 'cinza', titulo: 'Em pausa', texto: 'Contrato trancado: o cartão espera a volta.' };
  if (rec.saida?.ate) return { tom: 'ambar', titulo: 'De saída', texto: `Aviso prévio até ${data(rec.saida.ate)}. Depois disso, o contrato acaba e nada mais é cobrado.` };
  if (cartaoVencido(rec.cartao, hoje)) return { tom: 'vermelho', titulo: 'Cartão vencido', texto: 'Peça para o aluno trocar o cartão.' };
  const prox = proximaCobranca({ contrato, titulos, hoje });
  return { tom: 'verde', titulo: 'Em dia', texto: prox ? `Próxima cobrança em ${ddmm(prox.dia)}, ${reais(prox.valorCentavos)}.` : 'Todas as parcelas estão pagas.' };
}

// A linha do tempo da ficha quando o banco recusa.
export function textoDaRecusa({ titulo, rec }) {
  const t = rec.tentativa;
  const fim = t.proximaEm ? `Tenta de novo em ${ddmm(t.proximaEm)}.` : 'As tentativas acabaram, e o aluno entrou em Clientes bloqueados.';
  return `Cartão recusado na parcela ${titulo.rotulo}, de ${reais(titulo.valorCentavos)}. ${t.motivo || 'O banco não aprovou'}. ${fim}`;
}

// O dono do cartão, quando não é o aluno. null se o nome ou o CPF não servem.
// O CPF fica só no documento do aceite, que ninguém lê pelo navegador.
export function titularLimpo(v) {
  const nome = String(v?.nome || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const cpf = String(v?.cpf || '').replace(/\D/g, '');
  return nome.includes(' ') && isValidCpf(cpf) ? { nome, cpf } : null;
}

// O cartão guardado, lido da sessão da Stripe (cobrada ou só de cadastro).
const obj = (v) => (v && typeof v === 'object' ? v : null);
const idDe = (v) => (typeof v === 'string' ? v : String(obj(v)?.id || ''));
const MARCAS = { visa: 'Visa', mastercard: 'Mastercard', elo: 'Elo', amex: 'American Express', hipercard: 'Hipercard' };
export function cartaoDaStripe(sessao) {
  const pi = obj(sessao?.payment_intent);
  const si = obj(sessao?.setup_intent);
  const metodo = obj(si?.payment_method) || obj(pi?.payment_method);
  const card = obj(metodo?.card) || obj(obj(obj(pi?.latest_charge)?.payment_method_details)?.card);
  if (!card) return null;
  const mes = Number(card.exp_month);
  return {
    clienteId: idDe(sessao.customer),
    metodoId: idDe(metodo || si?.payment_method || pi?.payment_method),
    cartao: {
      bandeira: MARCAS[String(card.brand || '').toLowerCase()] || 'Cartão',
      final: /^\d{4}$/.test(String(card.last4 || '')) ? String(card.last4) : null,
      venceEm: mes >= 1 && mes <= 12 && card.exp_year ? `${card.exp_year}-${String(mes).padStart(2, '0')}` : null,
    },
  };
}
