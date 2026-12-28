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
//     saida { pedidaEm, ate, motivo, frase, porNome },
//     avisoRenovacao { em, fimDia, meses, valorCentavos, totalCentavos, planoCentavos, adicionais },
//     semRenovacao ('plano': o plano saiu de venda ou deixou de ser recorrente),
//     avisoCobranca (a parcela avisada), avisoCartao (a validade avisada)
// O link, o aceite e os códigos do cartão na Stripe moram em
// stronix_pay_cartoes, que nem a equipe lê pelo navegador.
import { fmtBRL } from '../format.js';
import { isValidCpf } from '../brazilLookups.js';
import { somarMeses } from '../financeiro/titulos.js';
import { adicionaisDoContrato, adicionaisOferecidos, adicionalLinha, somaAdicionais } from '../adicionais.js';
import { ehRecorrente } from '../contratosRegras.js';
import { diaValido } from '../faltosos/dias.js';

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
// O link novo apaga o pedido do antigo, e por isso o estorno também conta.
const jaPassouPeloPay = (t) => Boolean(t.pagamentoLink?.pedido) || (t.estornos || []).some((e) => e?.recebimento?.porId === 'stripe');
const cobravel = (t) => t.status === 'aberto' && t.valorCentavos > 0 && !jaPassouPeloPay(t);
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
  // No aviso prévio, só o que vence até o último dia.
  if (rec.saida?.ate && titulo.vencimento > rec.saida.ate) return false;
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

// O STRONIX Pay como forma de pagamento no Receber: só no plano com recorrência
// que ainda cobra, porque a autorização do aluno vale para aquele plano.
export const recebeNoPay = (contrato) => ehContratoRecorrente(contrato) && contrato.status !== 'cancelado'
  && contrato.status !== 'trancado' && contrato.recorrencia?.status !== REC_STATUS.ENCERRADA;
// O cartão cadastrado do plano, que a equipe pode cobrar agora. null sem cartão.
export const cartaoParaCobrar = (contrato) => (recebeNoPay(contrato) && contrato.recorrencia?.cartaoId && contrato.recorrencia.cartao?.final
  ? contrato.recorrencia.cartao : null);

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

// --- O fim do plano ------------------------------------------------------------

export const DIAS_PARA_RENOVAR = 10; // depois do fim, com parcela por resolver
export const DIAS_DO_AVISO_DE_COBRANCA = 3;
export const diasAte = (hoje, dia) => Math.round((Date.parse(`${dia}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86400000);

// O que falta fazer hoje com um contrato que renova sozinho: 'avisar',
// 'renovar' ou null. Com parcela vencida em aberto ou cartão recusado, a
// renovação espera até 10 dias; depois disso o contrato vence como qualquer
// outro e vai para a equipe.
export function passoDaRenovacao({ contrato, titulos, hoje, fimDia }) {
  const rec = contrato?.recorrencia;
  if (!fimDia || !rec?.cartaoId || !renovaDoContrato(contrato) || rec.saida || contrato.status !== 'ativo') return null;
  if (rec.status === REC_STATUS.ENCERRADA || rec.status === REC_STATUS.AGUARDANDO) return null;
  const faltam = diasAte(hoje, fimDia);
  if (faltam < -DIAS_PARA_RENOVAR) return null;
  // O fim que andou (dias de bônus, trancamento) pede outro aviso, com a data certa.
  const avisado = rec.avisoRenovacao && (rec.avisoRenovacao.fimDia === fimDia || faltam <= 0);
  if (!avisado) return faltam <= avisoDoContrato(contrato) ? 'avisar' : null;
  if (faltam > 0 || rec.avisoRenovacao.em >= hoje || rec.status !== REC_STATUS.ATIVA || cartaoVencido(rec.cartao, hoje)) return null;
  return abertasDoContrato(contrato.id, titulos).some((t) => t.vencimento <= hoje) ? null : 'renovar';
}

// O preço da renovação: o do plano hoje (decisão 2A), sem o desconto da venda,
// com os adicionais do contrato que o plano ainda aceita. null quando o plano
// saiu de venda ou deixou de ser recorrente.
export function precoDaRenovacao({ plano, contrato, catalogo }) {
  if (!plano || plano.active === false || !ehRecorrente(plano)) return null;
  const meses = Number(plano.durationMonths) || 0;
  const planoCentavos = Math.round((Number(plano.value) || 0) * 100);
  if (meses < 1 || planoCentavos <= 0) return null;
  const tinha = new Set(adicionaisDoContrato(contrato).map((l) => l.id));
  const adicionais = adicionaisOferecidos({ plano, catalogo }).filter((a) => tinha.has(a.id)).map((adicional) => adicionalLinha({ adicional, meses }));
  const totalCentavos = planoCentavos + Math.round(somaAdicionais(adicionais).total * 100);
  return { meses, planoCentavos, totalCentavos, valorCentavos: Math.floor(totalCentavos / meses), adicionais };
}

// O encerramento programado, pela janela de cancelar o contrato: `ate` é o
// último dia. Sem data, vale o do aviso prévio, que é também o mais cedo que
// se pode escolher. O problema é a frase para quem pediu, ou ''.
export function saidaNova({ contrato, fimDia, hoje, ate: escolhido, motivo, frase = '', porNome }) {
  const minimo = somarDias(hoje, AVISO_PREVIO_DIAS);
  const ate = escolhido ?? minimo;
  const rec = contrato?.recorrencia;
  if (contrato?.status === 'cancelado' || rec?.status === REC_STATUS.ENCERRADA) return { problema: 'Esse contrato já acabou.' };
  if (rec?.saida) return { problema: `O encerramento já está programado para ${data(rec.saida.ate)}.` };
  if (fimDia && fimDia <= minimo) return { problema: `O contrato já termina em ${data(fimDia)}, antes dos ${AVISO_PREVIO_DIAS} dias. É só desligar a renovação automática.` };
  if (!diaValido(ate)) return { problema: 'Escolha o último dia do contrato.' };
  if (ate < minimo) return { problema: `Com o aviso prévio de ${AVISO_PREVIO_DIAS} dias, o último dia é a partir de ${data(minimo)}.` };
  if (fimDia && ate >= fimDia) return { problema: `O contrato já termina em ${data(fimDia)}. Escolha um dia antes ou só desligue a renovação automática.` };
  return { problema: '', saida: { pedidaEm: hoje, ate, motivo, ...(frase ? { frase } : {}), porNome: porNome || null } };
}

// As parcelas que deixam de ser cobradas quando o contrato encerra.
export const parcelasDepoisDaSaida = (contratoId, titulos, ate) => doContrato(contratoId, titulos).filter((t) => t.status === 'aberto' && t.vencimento > ate);

// O contrato de recorrência que não tem mais nada a cobrar nem a renovar.
export function acabou({ contrato, titulos, hoje, fimDia }) {
  if (contrato.status === 'cancelado') return true;
  if (!fimDia || diasAte(hoje, fimDia) >= 0 || abertasDoContrato(contrato.id, titulos).length) return false;
  return !renovaDoContrato(contrato) || diasAte(hoje, fimDia) < -DIAS_PARA_RENOVAR;
}

// O que o aluno recebe por e-mail e WhatsApp. Só o primeiro nome e o final do cartão.
const ola = (nome) => (nome ? `Olá, ${nome}!` : 'Olá!');
// O plano no meio da frase ("o seu plano No Limit"). Quase todo nome já começa
// com "Plano", e o aviso dizia "seu plano Plano No Limit" (24/12/2026).
export function nomeNoAviso(planName) {
  const nome = String(planName || '').trim().replace(/^plano(\s+|$)/i, '');
  return nome ? `plano ${nome}` : 'plano';
}

export const avisosDoAluno = Object.freeze({
  renovacao: ({ nome, plano, fimDia, meses, valorCentavos, cartao }) => ({
    assunto: `Seu ${plano} renova em ${ddmm(fimDia)}`,
    texto: `${ola(nome)} Seu ${plano} renova em ${data(fimDia)} por mais ${meses} meses, com ${reais(valorCentavos)} por mês no ${cartaoTexto(cartao)}.\nVocê não precisa fazer nada. Se não quiser renovar, avise a recepção antes desse dia.`,
  }),
  renovou: ({ nome, plano, meses, valorCentavos, cartao }) => ({
    assunto: `Seu ${plano} foi renovado`,
    texto: `${ola(nome)} Seu ${plano} foi renovado por mais ${meses} meses. São ${reais(valorCentavos)} por mês no ${cartaoTexto(cartao)}.`,
  }),
  cobranca: ({ nome, plano, dia, valorCentavos, cartao }) => ({
    assunto: `Cobrança do seu ${plano} em ${ddmm(dia)}`,
    texto: `${ola(nome)} Em ${ddmm(dia)} vamos cobrar ${reais(valorCentavos)} do seu ${plano} no ${cartaoTexto(cartao)}.\nVocê não precisa fazer nada.`,
  }),
  recusa: ({ nome, plano, valorCentavos, cartao, proximaEm, url }) => ({
    assunto: `Não deu para cobrar o seu ${plano}`,
    texto: [
      `${ola(nome)} O banco não aprovou a cobrança de ${reais(valorCentavos)} do seu ${plano} no ${cartaoTexto(cartao)}.`,
      proximaEm ? `Vamos tentar de novo em ${ddmm(proximaEm)}. Se preferir, troque o cartão ou pague por Pix agora:` : 'Para continuar treinando, troque o cartão ou pague por Pix:',
      url,
    ].join('\n'),
  }),
  cartaoAVencer: ({ nome, plano, cartao, url }) => ({
    assunto: 'Seu cartão está para vencer',
    texto: [`${ola(nome)} O ${cartaoTexto(cartao)}, usado no seu ${plano}, vence em ${cartao.venceEm.slice(5)}/${cartao.venceEm.slice(0, 4)}. Cadastre o novo por aqui:`, url].join('\n'),
  }),
  saida: ({ nome, plano, ate }) => ({
    assunto: `Encerramento do seu ${plano}`,
    texto: `${ola(nome)} Recebemos o seu pedido para encerrar o ${plano}. Você treina normalmente até ${data(ate)}, as cobranças até esse dia continuam, e depois disso nada mais é cobrado.`,
  }),
});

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
  if (rec.status === REC_STATUS.RECUSADA) return { tom: 'ambar', titulo: 'Cartão recusado', texto: `${rec.tentativa?.motivo || 'O banco não aprovou'}. Tenta de novo em ${ddmm(rec.tentativa.proximaEm)}.` };
  if (contrato.status === 'trancado') return { tom: 'cinza', titulo: 'Em pausa', texto: 'Contrato trancado: o cartão espera a volta.' };
  if (rec.saida?.ate) return { tom: 'ambar', titulo: 'De saída', texto: `Encerra em ${data(rec.saida.ate)}. Depois disso, nada mais é cobrado.` };
  if (cartaoVencido(rec.cartao, hoje)) return { tom: 'vermelho', titulo: 'Cartão vencido', texto: 'Peça para o aluno trocar o cartão.' };
  const prox = proximaCobranca({ contrato, titulos, hoje });
  return { tom: 'verde', titulo: 'Em dia', texto: prox ? `Próxima cobrança em ${ddmm(prox.dia)}, ${reais(prox.valorCentavos)}.` : 'Todas as parcelas estão pagas.' };
}

// A situação do cartão em uma palavra, para o "Mais ações" da ficha e a janela
// do cartão.
export function seloDoCartao(contrato, hoje) {
  const rec = contrato?.recorrencia;
  if (rec?.status === REC_STATUS.RECUSADA || rec?.status === REC_STATUS.BLOQUEADA) return { tom: 'vermelho', texto: 'Recusado' };
  if (!rec?.cartaoId) return { tom: 'cinza', texto: 'Sem cartão' };
  if (cartaoVencido(rec.cartao, hoje)) return { tom: 'vermelho', texto: 'Vencido' };
  if (cartaoAVencer(rec.cartao, hoje)) return { tom: 'ambar', texto: 'A vencer' };
  return { tom: 'verde', texto: 'Ativo' };
}

// As três últimas cobranças no cartão deste contrato, da mais nova: as que
// passaram e a recusa que ainda não foi resolvida. O que entrou por fora
// (dinheiro, Pix, link) não aparece.
export function ultimasCobrancas({ contrato, titulos, quantas = 3 }) {
  const t = contrato?.recorrencia?.tentativa;
  const recusada = t?.motivo ? doContrato(contrato.id, titulos).find((x) => x.id === t.tituloId && x.status === 'aberto') : null;
  const pagas = doContrato(contrato?.id, titulos)
    .filter((x) => x.status === 'pago' && x.recebimento?.porId === 'stripe' && x.pagamentoLink?.via === 'cartao')
    .map((x) => ({ id: x.id, dia: x.recebimento.data, ok: true, texto: 'Aprovada', valorCentavos: x.recebimento.valorCentavos }))
    .sort((a, b) => (a.dia < b.dia ? 1 : -1));
  return [
    ...(recusada ? [{ id: `${recusada.id}-recusa`, dia: t.em, ok: false, texto: t.motivo, valorCentavos: recusada.valorCentavos }] : []),
    ...pagas,
  ].slice(0, quantas);
}

// A faixa do encerramento programado no card do contrato, ou null.
export const faixaDoEncerramento = (contrato) => (contrato?.recorrencia?.saida?.ate && contrato.status !== 'cancelado'
  ? `Encerra em ${data(contrato.recorrencia.saida.ate)}. Até lá, tudo segue como está, com as cobranças no cartão.` : null);

// Quantas parcelas do contrato já foram pagas. O restante de um recebimento em
// parte não é outra parcela.
export function andamento(contratoId, titulos) {
  const minhas = doContrato(contratoId, titulos).filter((t) => t.status !== 'cancelado' && !t.restanteDe);
  return { pagas: minhas.filter((t) => t.status === 'pago').length, total: minhas.length };
}

// O que acontece no fim do plano, para a ficha.
export function fimDoPlanoTexto(contrato, fimDia) {
  const rec = contrato?.recorrencia;
  if (rec?.saida?.ate) return `Encerra em ${data(rec.saida.ate)}`;
  const quando = fimDia ? ` em ${data(fimDia)}` : '';
  if (renovaDoContrato(contrato) && !rec?.semRenovacao) return `Renova${quando}`;
  return fimDia ? `Termina${quando}` : 'Não renova';
}

// O cartão cadastrado vai pagar esta parcela em aberto sozinho: o plano é cobrado
// no cartão, tem cartão e a parcela vence até a saída marcada. A que não vai no
// cartão o aluno paga pelo app.
export function vaiNoCartao(titulo, contrato) {
  const rec = contrato?.recorrencia;
  if (!titulo?.contratoId || titulo.contratoId !== contrato?.id || !rec?.cartaoId) return false;
  // A devolvida não volta para o cartão: o aluno pode pagar pelo app.
  if (jaPassouPeloPay(titulo)) return false;
  if (!ehContratoRecorrente(contrato) || contrato.status === 'cancelado' || rec.status === REC_STATUS.ENCERRADA) return false;
  return !rec.saida?.ate || titulo.vencimento <= rec.saida.ate;
}

// O que o app do aluno mostra da cobrança no cartão (ação coach-financeiro).
// Lista fechada: sem o motivo da recusa, quem pediu a saída nem código da
// Stripe. null quando o contrato não é cobrado no cartão ou já acabou.
export function cobrancaParaOApp({ contrato, titulos, hoje, fimDia }) {
  const rec = contrato?.recorrencia;
  if (!ehContratoRecorrente(contrato) || contrato.status === 'cancelado' || rec?.status === REC_STATUS.ENCERRADA) return null;
  const abertas = abertasDoContrato(contrato.id, titulos);
  const temCartao = !!rec?.cartaoId;
  const parada = temCartao && (rec.status === REC_STATUS.RECUSADA || rec.status === REC_STATUS.BLOQUEADA);
  const daRecusa = parada ? abertas.find((t) => t.id === rec.tentativa?.tituloId) : null;
  const pausa = contrato.status === 'trancado';
  const prox = temCartao && !pausa && !daRecusa ? proximaCobranca({ contrato, titulos, hoje }) : null;
  const renova = renovaDoContrato(contrato) && !rec?.saida && !rec?.semRenovacao;
  return {
    situacao: !temCartao ? 'falta_cartao' : daRecusa ? 'recusado' : pausa ? 'pausa' : 'em_dia',
    cartao: temCartao ? { bandeira: rec.cartao?.bandeira || 'Cartão', final: rec.cartao?.final || null } : null,
    // vencido ou no último mês de validade: o app pede o cartão novo.
    cartaoAcaba: temCartao && (cartaoVencido(rec.cartao, hoje) || cartaoAVencer(rec.cartao, hoje)) ? rec.cartao.venceEm : null,
    dia: abertas.length ? Number(abertas[abertas.length - 1].vencimento.slice(8, 10)) : null,
    proxima: prox ? { tituloId: prox.tituloId, dia: prox.dia, valorCentavos: prox.valorCentavos } : null,
    recusada: daRecusa ? { tituloId: daRecusa.id, em: rec.tentativa.em, proximaEm: rec.tentativa.proximaEm || null, acabou: rec.status === REC_STATUS.BLOQUEADA, valorCentavos: daRecusa.valorCentavos } : null,
    fim: rec?.saida?.ate ? { tipo: 'sai', dia: rec.saida.ate } : { tipo: renova ? 'renova' : 'termina', dia: fimDia || null },
    avisoDias: renova ? avisoDoContrato(contrato) : null,
    // As parcelas que o cartão ainda vai pagar sozinho.
    noCartao: abertas.filter((t) => vaiNoCartao(t, contrato)).map((t) => t.id),
  };
}

// O caminho da recusa, da última tentativa até Clientes bloqueados.
export function passosDaRecusa(rec) {
  const t = rec?.tentativa;
  if (rec?.status !== REC_STATUS.RECUSADA || !t?.proximaEm) return [];
  const passos = [{ dia: ddmm(t.em), texto: `Recusada (${t.n} de ${TENTATIVAS_MAX})`, estado: 'feito' }];
  for (let n = t.n + 1, dia = t.proximaEm; n <= TENTATIVAS_MAX; n += 1, dia = somarDias(dia, DIAS_ENTRE_TENTATIVAS)) {
    passos.push({ dia: ddmm(dia), texto: n === TENTATIVAS_MAX ? 'Última tentativa' : 'Tenta de novo', estado: n === t.n + 1 ? 'proximo' : '' });
  }
  return [...passos, { dia: 'Se não passar', texto: 'Entra em Clientes bloqueados', estado: '' }];
}

// A linha do tempo da ficha quando o banco recusa.
export function textoDaRecusa({ titulo, rec }) {
  const t = rec.tentativa;
  const fim = t.proximaEm ? `Tenta de novo em ${ddmm(t.proximaEm)}.` : 'As tentativas acabaram, e o aluno entrou em Clientes bloqueados.';
  return `Cartão recusado na parcela ${titulo.rotulo}, de ${reais(titulo.valorCentavos)}. ${t.motivo || 'O banco não aprovou'}. ${fim}`;
}

// A cobrança que a equipe pediu no Receber e o banco recusou.
export const textoDaRecusaNaMao = ({ titulo, motivo, porNome }) => `Cartão recusado na parcela ${titulo.rotulo}, de ${reais(titulo.valorCentavos)}${porNome ? `, cobrada por ${porNome}` : ''}. ${motivo}. Nada foi cobrado.`;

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
