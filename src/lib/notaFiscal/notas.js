// src/lib/notaFiscal/notas.js
// As contas da nota fiscal de serviço (spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md): de um recebimento
// (o comprovante gravado pelo Receber), quantas notas saem, de quanto e em que
// dia; quem é o tomador; o texto; o que fazer com a nota quando o recebimento
// é desfeito; e os textos da tela.
//
// A regra principal (Johnny, 16/12/2026): a nota acompanha o que entra.
// - Pix, dinheiro, débito, boleto e transferência: uma nota, no dia do
//   recebimento, com o valor recebido.
// - Cartão de crédito: o dinheiro chega por repasse da maquininha. Uma nota por
//   vez do cartão, cada uma no dia do repasse dela, nunca a nota cheia na venda.
//
// As datas são texto AAAA-MM-DD do calendário de Brasília e os valores,
// centavos inteiros. Puro: só importa ../guardian.js (que só importa
// ../dates.js) e ../financeiro/recebimento.js (sem import), porque a api/ lê
// este arquivo.
import { contactOf, isMinorNow } from '../guardian.js';
import { cpfValido } from '../financeiro/recebimento.js';
import { CAMPOS_DA_DESCRICAO, DESCRICAO_PADRAO, listaTexto, modoDaForma, REPASSE_PADRAO } from './config.js';

// A vida de uma nota em stronix_notas:
// - aguardando: a forma de pagamento está como "Eu emito à mão" e a nota
//   espera alguém clicar em Emitir;
// - agendada: parte do cartão que ainda não chegou ao dia do repasse;
// - pendente: pronta para ir ao emissor (o dia chegou);
// - processando: o emissor recebeu e ainda não respondeu;
// - autorizada: a nota existe na prefeitura;
// - erro: o emissor recusou ou não deu para mandar ("Não saiu");
// - cancelando: o pedido de cancelamento foi ao emissor;
// - cancelada: a nota foi cancelada na prefeitura;
// - dispensada: nunca vai sair (o recebimento foi desfeito antes).
export const STATUS_NOTA = Object.freeze({
  AGUARDANDO: 'aguardando',
  AGENDADA: 'agendada',
  PENDENTE: 'pendente',
  PROCESSANDO: 'processando',
  AUTORIZADA: 'autorizada',
  ERRO: 'erro',
  CANCELANDO: 'cancelando',
  CANCELADA: 'cancelada',
  DISPENSADA: 'dispensada',
});
const S = STATUS_NOTA;

// Para onde cada situação pode ir. O "Tentar de novo" é erro → pendente; o
// cancelamento recusado pelo emissor volta de cancelando para autorizada; e a
// nota que o emissor não chegou a receber volta de processando para pendente.
const CAMINHOS = Object.freeze({
  [S.AGUARDANDO]: [S.PENDENTE, S.DISPENSADA],
  [S.AGENDADA]: [S.PENDENTE, S.DISPENSADA],
  [S.PENDENTE]: [S.PROCESSANDO, S.ERRO, S.DISPENSADA],
  [S.PROCESSANDO]: [S.AUTORIZADA, S.ERRO, S.PENDENTE],
  [S.ERRO]: [S.PENDENTE, S.DISPENSADA],
  [S.AUTORIZADA]: [S.CANCELANDO],
  [S.CANCELANDO]: [S.CANCELADA, S.AUTORIZADA],
  [S.CANCELADA]: [],
  [S.DISPENSADA]: [],
});
export const podeMudar = (de, para) => Boolean(CAMINHOS[de]?.includes(para));

// As chaves do documento de stronix_notas, na ordem da spec. Só o servidor
// grava (a regra recusa o navegador), em api/_notaFiscal.js. `nome`, `plano` e
// `parcela` são a cópia do comprovante para a lista da tela.
export const CHAVES_DA_NOTA = Object.freeze([
  'tenantId', 'leadId', 'nome', 'contratoId', 'plano', 'parcela', 'comprovanteId', 'tituloIds', 'parte', 'partes', 'valorCentavos', 'emitirEm',
  'forma', 'descricao', 'status', 'tomador', 'emissor', 'erro', 'cancelamento', 'tentativas', 'donoAuthUid',
  'criadoEm', 'atualizadoEm',
]);

// Por que um recebimento não leva nota. A tela mostra o texto.
export const SEM_NOTA = Object.freeze({
  desligada: 'A emissão de nota fiscal está desligada.',
  antes: 'O recebimento é de antes de a emissão ser ligada.',
  teste: 'Cliente de teste não leva nota.',
  ensaio: 'O emissor está em teste: só o cliente de teste gera nota.',
  avulsa: 'Cobrança avulsa sem contrato não leva nota de serviço.',
  cancelado: 'O recebimento foi desfeito.',
  zero: 'Recebimento sem valor.',
  produto: 'Produto não leva nota de serviço.',
  nextfit: 'A parcela veio da Next Fit, que já emitiu a nota do plano inteiro.',
  forma: 'A academia escolheu não emitir nota pelo sistema nesta forma de pagamento.',
});

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function utcDe(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}
function isoDe(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export const somarDias = (iso, n) => isoDe(utcDe(iso) + n * 86400000);

// Sábado e domingo passam para a segunda: o repasse cai em dia útil. Feriado
// não entra na conta (limite aceito na spec: a nota sai um dia antes do
// dinheiro, no mesmo mês na quase totalidade dos casos).
export function diaUtil(iso) {
  const dow = new Date(utcDe(iso)).getUTCDay();
  if (dow === 6) return somarDias(iso, 2);
  if (dow === 0) return somarDias(iso, 1);
  return iso;
}

// O dia do repasse k (de 1 a N) de uma venda no cartão de crédito.
export function diaDoRepasse(dataVenda, k, repasse = REPASSE_PADRAO) {
  const dias = repasse.primeiroDias + (k - 1) * repasse.intervaloDias;
  return diaUtil(somarDias(dataVenda, dias));
}

// Só serviço leva nota de serviço. O item com `tipo: 'produto'` (bebida,
// suplemento, quando o estoque existir) fica fora da conta: produto leva a
// nota de mercadoria, que é outro documento. Item sem tipo é serviço (toda
// parcela de contrato e a avulsa de hoje).
export const ehServico = (item) => item?.tipo !== 'produto';

// A parcela importada da Next Fit já teve a nota do plano inteiro emitida lá, na
// venda. O restante, a renegociação e a transferência guardam a mesma origem.
export const veioDaNextFit = (titulo) => titulo?.origem === 'nextfit';

// O recebimento sem as parcelas que vieram da Next Fit. Os itens do comprovante
// não dizem a origem: quem diz são os títulos.
function semNextFit(comprovante, titulos) {
  const fora = new Set((titulos || []).filter(veioDaNextFit).map((t) => t.id));
  if (!fora.size) return comprovante;
  return {
    ...comprovante,
    itens: (comprovante.itens || []).filter((i) => !fora.has(i.tituloId)),
    tituloIds: (comprovante.tituloIds || []).filter((id) => !fora.has(id)),
  };
}

// O valor que a nota leva: o que entrou pelos serviços. Sem o acréscimo, só a
// parcela.
export function valorDoRecebimento(comprovante, comAcrescimo = false) {
  return (comprovante?.itens || []).filter(ehServico).reduce(
    (s, i) => s + num(i.valorCentavos) + (comAcrescimo ? num(i.multaCentavos) + num(i.jurosCentavos) : 0),
    0,
  );
}

// O valor em `n` partes iguais, com o resto dos centavos na primeira, como as
// parcelas da venda (gerarParcelas em financeiro/titulos.js).
export function dividir(totalCentavos, n) {
  const vezes = Math.max(1, Math.floor(n));
  const base = Math.floor(totalCentavos / vezes);
  const resto = totalCentavos - base * vezes;
  return Array.from({ length: vezes }, (_, i) => base + (i === 0 ? resto : 0));
}

// As partes de um recebimento: [{ parte, partes, valorCentavos, emitirEm }].
// No crédito, uma por vez do cartão (1x também espera o repasse); nas outras
// formas, uma só, no dia do recebimento.
export function partesDoRecebimento({ valorCentavos, forma, vezesCartao, data, repasse = REPASSE_PADRAO }) {
  if (!ISO_RE.test(String(data || '')) || !(valorCentavos > 0)) return [];
  if (forma !== 'Cartão de crédito') return [{ parte: 1, partes: 1, valorCentavos, emitirEm: data }];
  const n = Number.isInteger(vezesCartao) && vezesCartao > 0 ? vezesCartao : 1;
  // Parte de menos de um centavo não existe: com R$ 0,05 em 10x saem 5 notas.
  const partes = Math.min(n, valorCentavos);
  return dividir(valorCentavos, partes).map((v, i) => ({
    parte: i + 1,
    partes,
    valorCentavos: v,
    emitirEm: diaDoRepasse(data, i + 1, repasse),
  }));
}

export const idDaNota = (comprovanteId, parte) => `${comprovanteId}_${parte}`;

// Quem recebe a nota: o aluno, ou o responsável quando o aluno é menor agora
// (o mesmo isMinorNow do contato). Devolve { nome, cpf, papel, aluno, endereco,
// telefone } ou { problema } com o texto da tela. O contador pediu o endereço
// completo na nota (23/12/2026): sem ele a nota espera, como na falta do CPF. O
// telefone vai quando existe. O endereço é o do cadastro do aluno também quando
// a nota é do responsável. Tudo isso vai só ao emissor; o documento da nota
// guarda o nome e o final do CPF (tomadorParaGravar).
export function tomadorDaNota(lead, agora = new Date()) {
  const menor = isMinorNow(lead, agora);
  const nome = String((menor ? lead?.guardian?.name : lead?.name) ?? '').trim();
  const cpf = String((menor ? lead?.guardianCpf : lead?.cpf) ?? '').replace(/\D/g, '');
  const papel = menor ? 'responsavel' : 'aluno';
  const quem = menor ? 'do responsável' : 'do aluno';
  if (!nome) return { papel, problema: `Falta o nome ${quem}.` };
  if (!cpf) return { papel, problema: `Falta o CPF ${quem}.` };
  if (!cpfValido(cpf)) return { papel, problema: `O CPF ${quem} está errado.` };
  const { endereco, falta } = enderecoDoTomador(lead?.address);
  if (falta.length) return { papel, problema: `Falta no endereço do aluno: ${listaTexto(falta)}.` };
  return { nome, cpf, papel, aluno: String(lead?.name ?? '').trim(), endereco, telefone: telefoneDoTomador(lead, agora) };
}

function enderecoDoTomador(address) {
  const a = address && typeof address === 'object' ? address : {};
  const t = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  const cep = t(a.cep).replace(/\D/g, '');
  const endereco = { cep, rua: t(a.street), numero: t(a.number), complemento: t(a.complement), bairro: t(a.neighborhood) };
  const falta = [
    cep.length === 8 ? '' : 'CEP',
    endereco.rua ? '' : 'rua',
    endereco.numero ? '' : 'número',
    endereco.bairro ? '' : 'bairro',
  ].filter(Boolean);
  return { endereco, falta };
}

// O telefone de quem se chama (o do responsável, no menor), só com o DDD e o
// número. Fora do formato, a nota vai sem ele.
function telefoneDoTomador(lead, agora) {
  const d = String(contactOf(lead, agora).phone ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return /^\d{10,11}$/.test(d) ? d : null;
}

export const tomadorParaGravar = (t) => (t?.cpf ? { nome: t.nome, papel: t.papel, cpfFinal: t.cpf.slice(-4) } : null);

const ddmmaaaa = (iso) => (ISO_RE.test(String(iso || '')) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const minuscula = (t) => (t ? `${t.charAt(0).toLowerCase()}${t.slice(1)}` : t);

// "parcela 3 de 10", "Restante", "2 parcelas" ou a descrição da avulsa.
function parcelaTexto(itens) {
  if (itens.length > 1) return `${itens.length} parcelas`;
  const i = itens[0] || {};
  if (i.rotulo && /^\d+\/\d+$/.test(i.rotulo)) {
    const [a, b] = i.rotulo.split('/');
    return `parcela ${a} de ${b}`;
  }
  return minuscula(i.rotulo || i.descricao || 'parcela');
}

// Os valores de cada {campo} do texto da nota.
export function camposDaDescricao({ comprovante, parte = 1, partes = 1 }) {
  const itens = (comprovante?.itens || []).filter(ehServico);
  const vencimentos = itens.map((i) => i.vencimento).filter(Boolean).sort();
  return {
    plano: comprovante?.plano || 'plano',
    parcela: parcelaTexto(itens),
    vencimento: ddmmaaaa(vencimentos[0]),
    aluno: comprovante?.aluno || '',
    // Só aparece no crédito dividido: ", repasse 3 de 10 do cartão".
    repasse: partes > 1 ? `, repasse ${parte} de ${partes} do cartão` : '',
  };
}

// O texto da nota a partir do modelo da configuração. Campo desconhecido fica
// como está, e espaços repetidos viram um.
export function descricaoDaNota(modelo, valores) {
  const m = String(modelo || DESCRICAO_PADRAO);
  return m
    .replace(/\{(\w+)\}/g, (todo, k) => (CAMPOS_DA_DESCRICAO.includes(k) ? String(valores?.[k] ?? '') : todo))
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.])/g, '$1')
    .trim();
}

// As notas de um comprovante novo, sem as horas do servidor (quem grava põe).
// Devolve { notas } ou { notas: [], motivo } com a chave de SEM_NOTA. No
// `ensaio` (o emissor no ambiente de teste) a conta se inverte: só o cliente de
// teste gera nota, para o ensaio nunca encostar no recebimento de um aluno.
// `titulos` são as parcelas do recebimento, que dizem o que veio da Next Fit.
export function notasDoComprovante({ comprovanteId, comprovante: recebido, titulos = [], lead = null, contrato = null, config, hoje, ensaio = false }) {
  if (!config?.ligada) return { notas: [], motivo: 'desligada' };
  if (recebido?.status !== 'valido') return { notas: [], motivo: 'cancelado' };
  const comprovante = semNextFit(recebido, titulos);
  if (!config.desde || !(String(comprovante.data) >= config.desde)) return { notas: [], motivo: 'antes' };
  const deTeste = lead?.teste === true || contrato?.teste === true;
  if (deTeste !== ensaio) return { notas: [], motivo: ensaio ? 'ensaio' : 'teste' };
  if (modoDaForma(config, comprovante.forma) === 'nao') return { notas: [], motivo: 'forma' };
  if (!comprovante.contratoId && !config.avulsas) return { notas: [], motivo: 'avulsa' };
  const itens = comprovante.itens || [];
  if (!itens.length && recebido.itens?.length) return { notas: [], motivo: 'nextfit' };
  if (itens.length && !itens.some(ehServico)) return { notas: [], motivo: 'produto' };
  const manual = modoDaForma(config, comprovante.forma) === 'manual';
  const valorCentavos = valorDoRecebimento(comprovante, config.comAcrescimo);
  const partes = partesDoRecebimento({
    valorCentavos,
    forma: comprovante.forma,
    vezesCartao: comprovante.vezesCartao,
    data: comprovante.data,
    repasse: config.repasse,
  });
  if (!partes.length) return { notas: [], motivo: 'zero' };
  const notas = partes.map((p) => ({
    id: idDaNota(comprovanteId, p.parte),
    doc: {
      tenantId: comprovante.tenantId,
      leadId: comprovante.leadId,
      nome: comprovante.aluno || null,
      contratoId: comprovante.contratoId ?? null,
      plano: comprovante.plano || null,
      parcela: camposDaDescricao({ comprovante }).parcela,
      comprovanteId,
      tituloIds: comprovante.tituloIds || [],
      parte: p.parte,
      partes: p.partes,
      valorCentavos: p.valorCentavos,
      emitirEm: p.emitirEm,
      forma: comprovante.forma,
      descricao: descricaoDaNota(config.descricao, camposDaDescricao({ comprovante, parte: p.parte, partes: p.partes })),
      // Na forma "à mão", espera alguém emitir. Nas outras, a parte de hoje ou
      // de antes (recebimento lançado com data passada) já está pronta para o
      // emissor.
      status: manual ? S.AGUARDANDO : (p.emitirEm <= hoje ? S.PENDENTE : S.AGENDADA),
      tomador: null,
      emissor: null,
      erro: null,
      cancelamento: null,
      tentativas: 0,
      donoAuthUid: comprovante.donoAuthUid ?? null,
    },
  }));
  return { notas };
}

// As agendadas cujo dia chegou: a tarefa da manhã passa para pendente.
export const notasQueChegaram = (notas, hoje) => (notas || []).filter((n) => n?.status === S.AGENDADA && n.emitirEm <= hoje);

// O que fazer com cada nota quando o recebimento é desfeito:
// - dispensar: ainda não existe na prefeitura (agendada, pendente, erro);
// - cancelar: existe (autorizada), pede o cancelamento ao emissor;
// - esperar: está no emissor (processando); a conferência resolve depois;
// - nada: já cancelada, dispensada ou cancelando.
export function oQueFazerAoDesfazer(nota) {
  switch (nota?.status) {
    case S.AGUARDANDO:
    case S.AGENDADA:
    case S.PENDENTE:
    case S.ERRO:
      return 'dispensar';
    case S.AUTORIZADA:
      return 'cancelar';
    case S.PROCESSANDO:
      return 'esperar';
    default:
      return 'nada';
  }
}

// As notas que o cancelamento do contrato pode parar: as do cartão marcadas
// para depois do último dia do contrato, quando a academia devolve o que falta.
// Nunca a de um repasse que já chegou, nem com o cancelamento lançado com data
// passada: esse dinheiro entrou.
export function notasFuturasDoContrato(notas, { contratoId, hoje, ultimoDia = null }) {
  if (!contratoId || !ISO_RE.test(String(hoje || ''))) return [];
  const corte = ISO_RE.test(String(ultimoDia || '')) && ultimoDia > hoje ? ultimoDia : hoje;
  return (notas || [])
    .filter((n) => n?.contratoId === contratoId && [S.AGENDADA, S.AGUARDANDO].includes(n.status) && n.emitirEm > corte)
    .sort((a, b) => (a.emitirEm < b.emitirEm ? -1 : 1));
}

// A frase da nota na tela (ficha, Ver recebimento, tela Notas fiscais).
export function situacaoTexto(nota) {
  const n = nota || {};
  switch (n.status) {
    case S.AGUARDANDO: return 'Esperando você emitir';
    case S.AGENDADA: return `Agendada para ${ddmmaaaa(n.emitirEm)}`;
    case S.PENDENTE: return 'Na fila para sair';
    case S.PROCESSANDO: return 'Em andamento';
    case S.AUTORIZADA: return n.emissor?.numero ? `Nota nº ${n.emissor.numero}` : 'Nota emitida';
    case S.ERRO: return n.erro?.mensagem ? `Não saiu: ${n.erro.mensagem}` : 'Não saiu';
    case S.CANCELANDO: return 'Cancelando';
    case S.CANCELADA: return 'Cancelada';
    case S.DISPENSADA: return 'Não vai sair';
    default: return '';
  }
}

// "3 de 10 notas emitidas" para as partes de um recebimento no cartão.
export function resumoDasPartes(notas) {
  const lista = (notas || []).filter((n) => n && n.status !== S.DISPENSADA);
  if (!lista.length) return '';
  const total = Math.max(...lista.map((n) => num(n.partes) || 1));
  const emitidas = lista.filter((n) => n.status === S.AUTORIZADA).length;
  if (total <= 1) return emitidas ? 'Nota emitida' : situacaoTexto(lista[0]);
  return `${emitidas} de ${total} notas emitidas`;
}
