// As gravações do Financeiro depois da venda (spec
// 2026-11-29-financeiro-do-cliente, seções 3 a 5, e spec
// 2026-12-01-financeiro-contas-a-receber): receber, desfazer o recebimento,
// cancelar a parcela, trocar o vencimento, renegociar e lançar uma cobrança à
// mão. As que mexem em título existente são uma transação que relê o título e
// recusa quando ele mudou de situação (um recebimento em outra aba, por
// exemplo). As chaves gravadas são as que a regra de stronix_titulos aceita
// (titulosRules.test.js): mudou aqui, muda a regra e publica no console.
import { collection, deleteField, doc, getDocs, query, runTransaction, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { appId, COMPROVANTES_PATH, INTERACTIONS_PATH, TITULOS_PATH } from '../firebase.js';
import { idDoComprovanteGerado, itemDoComprovante, montarComprovante } from './comprovante.js';
import { FINANCEIRO_TYPE, getInteractionSecurityFields } from '../leads.js';
import { ACTIONS, can, donoFiltro } from '../acesso.js';
import { JUROS_TETO_VEZES, LIMITES } from './config.js';
import { BANDEIRAS, codigoCartao, ehCartao, PASSA_DO_TOTAL } from './recebimento.js';
import { taxaDaLinha, taxaDoRecebimento } from './taxa.js';
import { acrescimosDosTitulos, distribuirComAcrescimo, FALTA_MOTIVO, MOTIVO_DISPENSA_MAX } from './acrescimo.js';
import { ehFit, FIT_NAO_MEXE } from './fit.js';
import { atualizacoesDeDono } from './donoDasParcelas.js';
import { hojeEmBrasilia, STATUS_TITULO, textoDoEstorno, textoDoRecebimento, totalRecebidoCentavos } from './titulos.js';
import {
  DESCONTO_SO_GESTOR, ORIGENS_MISTURADAS, origensMisturadas, parcelasDaRenegociacao, problemaNovaCobranca, problemaRenegociacao, problemaTrocaVencimento,
  textoDaCobranca, textoDaRenegociacao, textoDaTrocaDeVencimento,
} from './cobranca.js';
import { centavosTexto, dataTexto, mudanca, nomeDaParcela, registroDaParcela, registroDoRecebimento } from '../registro.js';
import { gravarRegistro } from '../registroWrites.js';

export const MOTIVO_CONTRATO_CANCELADO = 'Contrato cancelado';
export const MOTIVO_RECEBIMENTO_DESFEITO = 'Recebimento desfeito';
export const MOTIVO_CONTRATO_CORRIGIDO = 'Contrato corrigido';

const colecao = (db, path) => collection(db, 'artifacts', appId, 'public', 'data', path);
const tituloRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, id);
export { DESCONTO_SO_GESTOR };
const recusa = (code, message) => Object.assign(new Error(message), { code });

// A recusa do título que mudou com a janela aberta (spec, "Erros").
export const MUDOU = 'Essa parcela mudou. Feche e abra de novo.';
export const ACRESCIMO_PASSOU = 'Multa e juros passaram do limite. Fale com o gestor.';
export const RESTANTE_RENEGOCIADO = 'O restante já foi renegociado. Cancele antes as parcelas da renegociação.';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
// Os tetos da regra de stronix_titulos (titulosRules.test.js): passar deles dá
// permission-denied, então a gravação recusa antes com uma frase clara.
const acrescimoNoTeto = (valorCentavos, { multaCentavos, jurosCentavos }) =>
  multaCentavos * 100 <= valorCentavos * LIMITES.multaPercent && jurosCentavos <= valorCentavos * JUROS_TETO_VEZES;

// O que o cancelamento grava no título, pelo gestor ou junto com o contrato.
export const cancelamentoDoTitulo = ({ motivo, appUser }) => ({
  status: STATUS_TITULO.CANCELADO,
  cancelamento: { motivo, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: serverTimestamp() },
});

// O cancelamento do comprovante (Financeiro C, PR 2), junto com o Desfazer
// recebimento, que é só do gestor. A regra de stronix_comprovantes aceita só
// estas duas chaves, de valido para cancelado.
const comprovanteRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', COMPROVANTES_PATH, id);
const cancelamentoDoComprovante = ({ motivo, appUser }) => ({
  status: 'cancelado',
  cancelamento: { motivo: String(motivo ?? '').trim().slice(0, 200), porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: serverTimestamp() },
});

// A linha do tempo do recebimento e do recebimento desfeito. Não mexe no lead:
// pagar não é contato com a pessoa.
const interacao = ({ lead, appUser, text, tituloId }) => ({
  leadId: lead.id,
  consultantName: appUser?.name || null,
  ...getInteractionSecurityFields(lead, appUser),
  actorId: appUser?.id || null,
  actorAuthUid: appUser?.authUid || null,
  text,
  type: FINANCEIRO_TYPE,
  tituloId,
  createdAt: serverTimestamp(),
});

// Os tamanhos são os da regra de stronix_titulos: passar deles dá permission-denied.
const texto = (v, max = 40) => String(v ?? '').trim().slice(0, max) || null;
const CARTOES = ['Cartão de crédito', 'Cartão de débito'];

// Recebe um ou mais títulos de uma vez, na ordem em que o dinheiro os paga. A
// distribuição roda sobre os valores lidos aqui dentro, não sobre os da tela: o
// título pode ter mudado em outra aba. Só o último que recebe algo fica em
// parte e gera o restante; o título aponta para ele (restanteId), para o
// Desfazer achar o restante dentro da própria transação.
// Multa e juros (Financeiro C): `config` é a configuração do Financeiro, e a
// conta do acréscimo é refeita aqui com os títulos lidos e a data do recebimento. O
// acréscimo é pago primeiro e por inteiro. Com `cobrarAcrescimo` desligado, cada
// parcela com acréscimo grava zero e a dispensa, com `motivoDispensa`.
// Taxa da maquininha (Financeiro C, PR 3): a % sai da mesma `config`, pela
// forma e pelas vezes, e cada título grava `taxaCentavos` sobre o próprio total
// recebido (parcela, multa e juros). Sempre gravada: 0 sem taxa. O comprovante
// fica no bruto: a taxa é da academia, não do aluno.
// O comprovante (Financeiro C, PR 2) nasce no fim da mesma transação, com uma
// linha por título pago, e volta em `{ comprovante }`, com o id junto. `plano`
// é o nome do plano do contrato, que quem chama já tem.
export async function receberTitulos({ db, lead, appUser, titulos, recebimento, config = null, cobrarAcrescimo = true, motivoDispensa = '', agora = new Date(), plano = null }) {
  const ids = titulos.map((t) => t.id);
  // O mesmo título duas vezes faria o segundo update apagar o primeiro recebimento.
  if (new Set(ids).size !== ids.length) throw recusa('repetido', 'Um título foi marcado duas vezes.');
  const motivo = String(motivoDispensa ?? '').trim();
  if (motivo.length > MOTIVO_DISPENSA_MAX) throw recusa('invalido', `O motivo vai até ${MOTIVO_DISPENSA_MAX} caracteres.`);
  const hoje = hojeEmBrasilia(agora);
  if (!ISO_RE.test(recebimento.data || '')) throw recusa('invalido', 'Escolha a data do recebimento.');
  if (recebimento.data > hoje) throw recusa('invalido', 'A data do recebimento não pode ser depois de hoje.');
  const vencRestante = recebimento.vencimentoRestante ?? null;
  if (vencRestante != null && !ISO_RE.test(vencRestante)) throw recusa('invalido', 'Escolha o vencimento do restante.');
  if (vencRestante != null && vencRestante < hoje) throw recusa('invalido', 'O vencimento do restante é hoje ou depois.');
  // Fora da transação, porque o dublê de runTransaction dos testes não devolve o retorno.
  let comprovante = null;
  await runTransaction(db, async (tx) => {
    const lidos = [];
    for (const { id } of titulos) {
      const snap = await tx.get(tituloRef(db, id));
      const atual = snap.exists() ? snap.data() : null;
      if (!atual || atual.status !== STATUS_TITULO.ABERTO) throw recusa('nao-aberto', 'Essa parcela não está mais em aberto.');
      if (lead?.id && atual.leadId && atual.leadId !== lead.id) throw recusa('outro-lead', 'Essa parcela é de outro cliente.');
      lidos.push({ id, ...atual });
    }
    // O atraso conta até o dia em que o aluno pagou (a data do recebimento, que
    // nunca é futura), e não até o dia do lançamento.
    const acr = acrescimosDosTitulos(lidos, { hoje: recebimento.data, config });
    if (!cobrarAcrescimo && acr.totalCentavos > 0 && !motivo) throw recusa('invalido', FALTA_MOTIVO);
    if (cobrarAcrescimo && lidos.some((t) => !acrescimoNoTeto(t.valorCentavos, acr.porId[t.id]))) throw recusa('acrescimo-limite', ACRESCIMO_PASSOU);
    const { linhas, problema } = distribuirComAcrescimo(lidos, recebimento.valorCentavos, cobrarAcrescimo ? acr.porId : {});
    if (problema) {
      const unico = lidos.length === 1 && problema === PASSA_DO_TOTAL;
      throw recusa('valor', unico ? 'O valor recebido passa do valor da parcela.' : problema);
    }
    if (linhas.some((l) => l.pagoCentavos > 0 && l.ficaCentavos > 0) && vencRestante == null) {
      throw recusa('invalido', 'Escolha o vencimento do restante.');
    }
    const cpf = String(recebimento.titularCpf ?? '').replace(/\D/g, '');
    const titularNome = texto(recebimento.titularNome, 80);
    const comum = {
      forma: recebimento.forma,
      // O débito é sempre uma vez, e a regra exige.
      vezesCartao: recebimento.forma === 'Cartão de débito' ? 1 : recebimento.vezesCartao ?? null,
      data: recebimento.data,
      porId: appUser?.id ?? null,
      porNome: appUser?.name ?? null,
      bandeira: CARTOES.includes(recebimento.forma) && BANDEIRAS.includes(recebimento.bandeira) ? recebimento.bandeira : null,
      // Só no cartão, só letras e números (recebimento.js).
      autorizacao: ehCartao(recebimento.forma) ? codigoCartao(recebimento.autorizacao) : null,
      nsu: ehCartao(recebimento.forma) ? codigoCartao(recebimento.nsu) : null,
      detalhe: texto(recebimento.detalhe),
      obs: texto(recebimento.obs, 300),
      titularNome,
      titularCpf: titularNome && cpf.length === 11 ? cpf : null,
    };
    const pctTaxa = taxaDoRecebimento({ forma: comum.forma, vezesCartao: comum.vezesCartao, config });
    const itens = [];
    const registrados = [];
    let dispensou = false;
    let primeiro = null;
    for (const linha of linhas) {
      if (linha.pagoCentavos <= 0) continue;
      const atual = lidos.find((l) => l.id === linha.id);
      const restanteRef = linha.ficaCentavos > 0 ? doc(colecao(db, TITULOS_PATH)) : null;
      const seria = acr.porId[linha.id] || { multaCentavos: 0, jurosCentavos: 0 };
      const dispensado = !cobrarAcrescimo && seria.multaCentavos + seria.jurosCentavos > 0
        ? { motivo, multaCentavos: seria.multaCentavos, jurosCentavos: seria.jurosCentavos }
        : null;
      if (dispensado) dispensou = true;
      if (!primeiro) primeiro = atual;
      tx.update(tituloRef(db, linha.id), {
        status: STATUS_TITULO.PAGO,
        recebimento: {
          ...comum,
          valorCentavos: linha.pagoCentavos,
          multaCentavos: linha.multaCentavos,
          jurosCentavos: linha.jurosCentavos,
          acrescimoDispensado: dispensado,
          taxaCentavos: taxaDaLinha(linha, pctTaxa),
          registradoEm: serverTimestamp(),
          restanteId: restanteRef ? restanteRef.id : null,
        },
      });
      if (restanteRef) {
        tx.set(restanteRef, {
          tenantId: appId,
          leadId: atual.leadId,
          contratoId: atual.contratoId,
          rotulo: 'Restante',
          ordem: atual.ordem,
          valorCentavos: linha.ficaCentavos,
          vencimento: vencRestante,
          status: STATUS_TITULO.ABERTO,
          restanteDe: linha.id,
          donoAuthUid: lead?.consultantAuthUid ?? null,
          // A avulsa vencida avisa quem a criou (criadoPorId), então o restante
          // dela continua com essa pessoa; o do contrato fica com quem recebeu.
          criadoPorId: (atual.contratoId ? appUser?.id : atual.criadoPorId ?? appUser?.id) ?? null,
          criadoPorNome: (atual.contratoId ? appUser?.name : atual.criadoPorNome ?? appUser?.name) ?? null,
          criadoEm: serverTimestamp(),
          // A avulsa não tem contrato, e a regra exige a descrição sem contrato.
          ...(atual.descricao ? { descricao: atual.descricao } : {}),
          // O restante de um importado da Next Fit continua fora da comissão.
          ...(atual.origem ? { origem: atual.origem } : {}),
        });
      }
      tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
        lead,
        appUser,
        tituloId: linha.id,
        text: textoDoRecebimento({
          rotulo: atual.contratoId ? atual.rotulo : atual.descricao || atual.rotulo,
          valorCentavos: linha.pagoCentavos,
          forma: recebimento.forma,
          vezesCartao: recebimento.vezesCartao,
          bandeira: comum.bandeira,
          restanteCentavos: linha.ficaCentavos,
          vencimentoRestante: recebimento.vencimentoRestante,
          acrescimoCentavos: linha.multaCentavos + linha.jurosCentavos,
          dispensa: dispensado ? motivo : null,
        }),
      }));
      itens.push(itemDoComprovante(atual, linha));
      registrados.push({ titulo: atual, pagoCentavos: linha.pagoCentavos, acrescimoCentavos: linha.multaCentavos + linha.jurosCentavos, restanteCentavos: linha.ficaCentavos });
    }
    // O comprovante é o último documento criado, para não mudar os ids do
    // restante e das interações. O id é a chave do link público.
    const ref = doc(colecao(db, COMPROVANTES_PATH));
    const dados = montarComprovante({
      id: ref.id,
      tenantId: appId,
      leadId: primeiro.leadId,
      contratoId: primeiro.contratoId ?? null,
      aluno: lead?.name,
      plano,
      itens,
      forma: comum.forma,
      vezesCartao: comum.vezesCartao,
      bandeira: comum.bandeira,
      autorizacao: comum.autorizacao,
      nsu: comum.nsu,
      data: comum.data,
      recebidoPorId: comum.porId,
      recebidoPorNome: comum.porNome,
      dispensaMotivo: dispensou ? motivo : null,
      donoAuthUid: primeiro.donoAuthUid ?? null,
    });
    tx.set(ref, { ...dados, criadoEm: serverTimestamp() });
    comprovante = { id: ref.id, ...dados };
    // Registro geral (Stronix 2.0), depois do comprovante para não mudar os ids.
    gravarRegistro(tx, db, appUser, registroDoRecebimento({
      lead, appUser, itens: registrados, forma: comum.forma, vezesCartao: comum.vezesCartao, data: comum.data,
      bandeira: comum.bandeira, autorizacao: comum.autorizacao, nsu: comum.nsu,
      vencimentoRestante: vencRestante, dispensa: dispensou ? motivo : null, comprovante: dados.codigo || null,
    }));
  });
  return { comprovante };
}

// Um título só é o caso de uma lista de um.
export const receberTitulo = ({ titulo, ...resto }) => receberTitulos({ ...resto, titulos: [titulo] });

// Desfaz o recebimento (só o gestor): o título volta a aberto com o valor de
// antes, e o recebimento desfeito vai para `estornos`, com a hora em texto ISO,
// porque o Firestore não aceita a hora do servidor dentro de lista. O restante
// ainda em aberto é cancelado junto; o restante já pago recusa o desfazer.
export async function desfazerRecebimento({ db, lead, appUser, titulo, motivo }) {
  const ref = tituloRef(db, titulo.id);
  // O comprovante do recebimento vira cancelado no mesmo lote. A busca fica
  // fora, porque transação no navegador não faz consulta; lá dentro ele é
  // relido e só muda se ainda for válido. O de vários títulos é cancelado e
  // refeito, com código novo, só com os títulos que continuam pagos: o
  // pagamento deles não deixou de valer.
  // Com "Só os dele" no Financeiro, a regra só deixa ler os comprovantes da pessoa.
  const dono = donoFiltro(appUser, 'financeiro');
  const achados = await getDocs(query(colecao(db, COMPROVANTES_PATH), ...(dono ? [where('donoAuthUid', '==', dono)] : []), where('tituloIds', 'array-contains', titulo.id)));
  const comprovanteRefs = achados.docs.map((d) => comprovanteRef(db, d.id));
  // O "Gerar comprovante" de outra aba entre a busca e a transação cai sempre
  // no id fixo do título: ele é relido lá dentro e cancelado se for válido,
  // para não sobrar um comprovante válido de uma parcela que voltou a aberto.
  const fixo = idDoComprovanteGerado(titulo.id);
  if (!comprovanteRefs.some((r) => r.id === fixo)) comprovanteRefs.push(comprovanteRef(db, fixo));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.PAGO) throw recusa('nao-pago', 'Essa parcela não está mais paga.');
    if (ehFit(atual)) throw recusa('fit', FIT_NAO_MEXE);
    const restanteId = atual.recebimento?.restanteId || null;
    const restanteRef = restanteId ? tituloRef(db, restanteId) : null;
    const restanteSnap = restanteRef ? await tx.get(restanteRef) : null;
    const restante = restanteSnap?.exists() ? restanteSnap.data() : null;
    if (restante?.status === STATUS_TITULO.PAGO) throw recusa('restante-pago', 'Desfaça antes o recebimento do restante.');
    // Reabrir a parcela pelo valor cheio com o restante já virado em parcelas
    // novas faria o aluno dever duas vezes.
    if (restante?.renegociacaoId || restante?.renegociadoPara) throw recusa('restante-renegociado', RESTANTE_RENEGOCIADO);
    const validos = [];
    for (const cref of comprovanteRefs) {
      const s = await tx.get(cref);
      if (s.exists() && s.data().status === 'valido') validos.push({ ref: cref, antigo: s.data() });
    }
    const refeitos = [];
    for (const { antigo } of validos) {
      const pagos = [];
      for (const item of antigo.itens || []) {
        if (item.tituloId === titulo.id) continue;
        const s = await tx.get(tituloRef(db, item.tituloId));
        const t = s.exists() ? s.data() : null;
        if (t?.status === STATUS_TITULO.PAGO) pagos.push({ item, t });
      }
      if (pagos.length) refeitos.push({ antigo, pagos });
    }
    // O mês do Desfazer (Brasília) entra em `estornadoMeses`, o índice que a
    // comissão no recebimento consulta para descontar o recebimento de um mês já
    // fechado (calcular.js). A verdade continua nos `estornos`.
    const mesDoEstorno = hojeEmBrasilia().slice(0, 7);
    const estornadoMeses = atual.estornadoMeses || [];
    tx.update(ref, {
      status: STATUS_TITULO.ABERTO,
      recebimento: deleteField(),
      ...(estornadoMeses.includes(mesDoEstorno) ? {} : { estornadoMeses: [...estornadoMeses, mesDoEstorno] }),
      estornos: [
        ...(atual.estornos || []),
        { motivo, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: new Date().toISOString(), recebimento: atual.recebimento },
      ],
    });
    if (restante?.status === STATUS_TITULO.ABERTO) {
      tx.update(restanteRef, cancelamentoDoTitulo({ motivo: MOTIVO_RECEBIMENTO_DESFEITO, appUser }));
    }
    for (const { ref: cref } of validos) tx.update(cref, cancelamentoDoComprovante({ motivo, appUser }));
    for (const { antigo, pagos } of refeitos) {
      const novoRef = doc(colecao(db, COMPROVANTES_PATH));
      const primeiro = pagos[0].t;
      const contratoId = primeiro.contratoId ?? null;
      const dados = montarComprovante({
        id: novoRef.id,
        tenantId: appId,
        leadId: primeiro.leadId,
        contratoId,
        aluno: antigo.aluno,
        plano: contratoId === (antigo.contratoId ?? null) ? antigo.plano : null,
        itens: pagos.map((p) => p.item),
        forma: antigo.forma,
        vezesCartao: antigo.vezesCartao,
        bandeira: antigo.bandeira,
        autorizacao: antigo.autorizacao ?? null,
        nsu: antigo.nsu ?? null,
        data: antigo.data,
        recebidoPorId: antigo.recebidoPorId,
        recebidoPorNome: antigo.recebidoPorNome,
        dispensaMotivo: pagos.some((p) => p.t.recebimento?.acrescimoDispensado) ? antigo.acrescimoDispensado?.motivo : null,
        donoAuthUid: primeiro.donoAuthUid ?? null,
      });
      tx.set(novoRef, { ...dados, criadoEm: serverTimestamp() });
    }
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead,
      appUser,
      tituloId: titulo.id,
      text: textoDoEstorno({ rotulo: atual.contratoId ? atual.rotulo : atual.descricao || atual.rotulo, valorCentavos: atual.recebimento ? totalRecebidoCentavos(atual.recebimento) : atual.valorCentavos, motivo }),
    }));
    gravarRegistro(tx, db, appUser, registroDaParcela({
      tipo: 'recebimento_desfeito', lead, appUser, titulo: { id: titulo.id, ...atual },
      mudancas: [mudanca('Situação', 'Paga', 'Em aberto')],
      linhas: [
        { rotulo: 'Valor desfeito', valor: centavosTexto(atual.recebimento ? totalRecebidoCentavos(atual.recebimento) : atual.valorCentavos) },
        { rotulo: 'Pago em', valor: dataTexto(atual.recebimento?.data) },
        { rotulo: 'Restante cancelado', valor: restante?.status === STATUS_TITULO.ABERTO ? centavosTexto(restante.valorCentavos) : null },
      ],
      motivo,
      tituloIds: [titulo.id, ...(restante?.status === STATUS_TITULO.ABERTO ? [restanteId] : [])],
    }));
  });
}

// O código de autorização e o NSU do cartão completados ou corrigidos depois
// do Receber. Vale para todos os títulos pagos no mesmo recebimento (os do
// comprovante válido, `tituloIds`) e para o comprovante. Quem recebe só
// preenche o que está vazio; o gestor (fin.desfazer) também corrige. A regra
// de stronix_titulos (cartaoCompletado) confere o mesmo.
export const CARTAO_SO_GESTOR = 'Só o gestor corrige o que já foi preenchido.';
export async function completarCartao({ db, lead, appUser, titulo, tituloIds = null, comprovanteId = null, autorizacao, nsu }) {
  const corrige = can(appUser, ACTIONS.FIN_DESFAZER);
  const aut = codigoCartao(autorizacao);
  const n = codigoCartao(nsu);
  const ids = [titulo.id, ...(tituloIds || []).filter((id) => id !== titulo.id)];
  let mudou = false;
  await runTransaction(db, async (tx) => {
    const lidos = [];
    for (const id of ids) {
      const snap = await tx.get(tituloRef(db, id));
      lidos.push({ id, atual: snap.exists() ? snap.data() : null });
    }
    const comp = comprovanteId ? await tx.get(comprovanteRef(db, comprovanteId)) : null;
    const base = lidos[0].atual;
    if (!base || base.status !== STATUS_TITULO.PAGO || !base.recebimento) throw recusa('nao-pago', 'Essa parcela não está mais paga.');
    if (lead?.id && base.leadId !== lead.id) throw recusa('outro-lead', 'Essa parcela é de outro cliente.');
    if (ehFit(base)) throw recusa('fit', FIT_NAO_MEXE);
    if (!ehCartao(base.recebimento.forma)) throw recusa('invalido', 'Esse recebimento não foi no cartão.');
    const antes = { aut: base.recebimento.autorizacao ?? null, nsu: base.recebimento.nsu ?? null };
    if (!corrige && ((antes.aut && antes.aut !== aut) || (antes.nsu && antes.nsu !== n))) throw recusa('so-gestor', CARTAO_SO_GESTOR);
    if (antes.aut === aut && antes.nsu === n) return;
    // Os outros títulos do mesmo recebimento: pagos, do mesmo cliente, na
    // mesma forma, data e pessoa. Os que não batem ficam como estão.
    const r0 = base.recebimento;
    const mesmos = lidos.filter(({ atual }) => atual?.status === STATUS_TITULO.PAGO && atual.leadId === base.leadId
      && atual.recebimento?.forma === r0.forma && atual.recebimento?.data === r0.data && (atual.recebimento?.porId ?? null) === (r0.porId ?? null));
    // Quem não é gestor pula a parcela que já tem outro código.
    const gravados = mesmos.filter(({ atual }) => corrige
      || !((atual.recebimento.autorizacao && atual.recebimento.autorizacao !== aut) || (atual.recebimento.nsu && atual.recebimento.nsu !== n)));
    for (const { id } of gravados) {
      tx.update(tituloRef(db, id), { 'recebimento.autorizacao': aut, 'recebimento.nsu': n });
    }
    // O comprovante só acompanha se o primeiro título dele foi gravado junto,
    // que é o que a regra confere.
    const c = comp?.exists() ? comp.data() : null;
    if (c && c.status === 'valido' && gravados.some(({ id }) => id === c.tituloIds?.[0])) {
      tx.update(comprovanteRef(db, comprovanteId), { autorizacao: aut, nsu: n });
    }
    gravarRegistro(tx, db, appUser, registroDaParcela({
      tipo: 'cartao_completado', lead, appUser, titulo: { id: titulo.id, ...base },
      alvo: gravados.map(({ atual }) => nomeDaParcela(atual)).join(', '),
      mudancas: [mudanca('Autorização', antes.aut, aut), mudanca('NSU', antes.nsu, n)],
      tituloIds: gravados.map(({ id }) => id),
    }));
    mudou = true;
  });
  return { mudou };
}

// Cancela uma parcela em aberto (só o gestor), com o motivo.
export async function cancelarTitulo({ db, lead = null, appUser, titulo, motivo }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().status !== STATUS_TITULO.ABERTO) throw recusa('nao-aberto', 'Essa parcela não está mais em aberto.');
    tx.update(ref, cancelamentoDoTitulo({ motivo, appUser }));
    const atual = snap.data();
    gravarRegistro(tx, db, appUser, registroDaParcela({
      tipo: 'parcela_cancelada', lead, appUser, titulo: { id: titulo.id, ...atual },
      mudancas: [mudanca('Situação', 'Em aberto', 'Cancelada')],
      linhas: [
        { rotulo: 'Valor', valor: centavosTexto(atual.valorCentavos) },
        { rotulo: 'Vencimento', valor: dataTexto(atual.vencimento) },
      ],
      motivo,
    }));
  });
}

// Troca o vencimento de um título em aberto. Recusa quando o título não está
// mais em aberto ou quando o vencimento mudou depois de a janela abrir. A troca
// vai para o fim de `trocasVencimento`, com a hora em texto ISO, porque o
// Firestore não aceita a hora do servidor dentro de lista.
export async function trocarVencimento({ db, lead, appUser, titulo, para, motivo, agora = new Date() }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.ABERTO || atual.vencimento !== titulo.vencimento) throw recusa('nao-aberto', MUDOU);
    const problema = problemaTrocaVencimento({ titulo: atual, para, motivo, hoje: hojeEmBrasilia(agora) });
    if (problema) throw recusa('invalido', problema);
    const m = String(motivo).trim();
    tx.update(ref, {
      vencimento: para,
      trocasVencimento: [
        ...(atual.trocasVencimento || []),
        { de: atual.vencimento, para, motivo: m, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: new Date().toISOString() },
      ],
    });
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead, appUser, tituloId: titulo.id, text: textoDaTrocaDeVencimento({ titulo: atual, de: atual.vencimento, para, motivo: m }),
    }));
    gravarRegistro(tx, db, appUser, registroDaParcela({
      tipo: 'vencimento_trocado', lead, appUser, titulo: { id: titulo.id, ...atual },
      mudancas: [mudanca('Vencimento', dataTexto(atual.vencimento), dataTexto(para))],
      linhas: [{ rotulo: 'Valor', valor: centavosTexto(atual.valorCentavos) }],
      motivo: m,
    }));
  });
}

// Os comprovantes de um lead que precisam trocar de dono junto com as parcelas,
// no mesmo lote (a regra confere o dono novo pelo getAfter do lead). Devolve []
// se a leitura for recusada, como as parcelas: o script de acerto cobre.
export async function comprovantesParaTrocarDono(db, leadId, novoUid) {
  try {
    const snap = await getDocs(query(colecao(db, COMPROVANTES_PATH), where('leadId', '==', leadId)));
    return atualizacoesDeDono(snap.docs.map((d) => ({ id: d.id, ...d.data() })), novoUid).map((id) => comprovanteRef(db, id));
  } catch (err) {
    console.warn('comprovantes-do-lead', err?.code || err);
    return [];
  }
}

// A ordem do próximo título do contrato: a maior ordem mais um. Sai de uma
// consulta fora da transação (transação no navegador não faz consulta); duas
// gravações no mesmo instante podem repetir a ordem, que só organiza a tabela.
// As parcelas de um lead que precisam trocar de dono para `novoUid` (perfis de
// acesso, PR 5), para entrar no lote da troca de dono do lead. Devolve [] se a
// leitura for recusada (sem o Stronix 2.0, ou quem troca tem "Só os dele" no
// Financeiro): a troca do lead segue, e as parcelas ficam com o dono antigo até
// o script de acerto ou a próxima troca.
export async function parcelasParaTrocarDono(db, leadId, novoUid) {
  try {
    const snap = await getDocs(query(colecao(db, TITULOS_PATH), where('leadId', '==', leadId)));
    return atualizacoesDeDono(snap.docs.map((d) => ({ id: d.id, ...d.data() })), novoUid).map((id) => tituloRef(db, id));
  } catch (err) {
    console.warn('parcelas-do-lead', err?.code || err);
    return [];
  }
}

// Com "Só os dele" no Financeiro, a consulta pede só as parcelas da pessoa,
// que é o que a regra deixa ler; as de um contrato são todas do mesmo lead.
async function proximaOrdem(db, contratoId, dono = null) {
  const snap = await getDocs(query(colecao(db, TITULOS_PATH), where('contratoId', '==', contratoId), ...(dono ? [where('donoAuthUid', '==', dono)] : [])));
  return snap.docs.reduce((max, d) => Math.max(max, Number(d.data().ordem) || 0), -1) + 1;
}

// Renegocia parcelas em aberto de um mesmo contrato: cancela as escolhidas
// ("Renegociada: <motivo>") e cria as novas no mesmo contrato, ligadas pelo
// renegociacaoId. A regra confere o par pelo getAfter: a nova aponta para a
// primeira cancelada (renegociadoDe[0]) e a cancelada, para a primeira nova
// (renegociadoPara). Tudo numa transação que relê as escolhidas.
export async function renegociar({ db, lead, appUser, titulos, totalCentavos, vezes, primeiroVencimento, motivo, agora = new Date() }) {
  // Desconto é cancelar parte da dívida: a mesma permissão do Cancelar parcela,
  // que é só do gestor no perfil de fábrica.
  const podeDesconto = can(appUser, ACTIONS.FIN_CANCELAR);
  const problema = problemaRenegociacao({ titulos, totalCentavos, vezes, primeiroVencimento, motivo, hoje: hojeEmBrasilia(agora), podeDesconto });
  if (problema) throw recusa(problema === DESCONTO_SO_GESTOR ? 'desconto' : 'invalido', problema);
  const contratoId = titulos[0].contratoId;
  const ids = titulos.map((t) => t.id);
  // A regra confere o motivo com matches('Renegociada: .+'), e o "." não pega quebra de linha.
  const m = String(motivo).trim().replace(/\s+/g, ' ');
  const ordem0 = await proximaOrdem(db, contratoId, donoFiltro(appUser, 'financeiro'));
  const renegociacaoId = doc(colecao(db, TITULOS_PATH)).id;
  const parcelas = parcelasDaRenegociacao({ totalCentavos, vezes, primeiroVencimento });
  const novos = parcelas.map(() => doc(colecao(db, TITULOS_PATH)));
  await runTransaction(db, async (tx) => {
    const lidos = [];
    for (const id of ids) {
      const snap = await tx.get(tituloRef(db, id));
      const atual = snap.exists() ? snap.data() : null;
      if (!atual || atual.status !== STATUS_TITULO.ABERTO || atual.contratoId !== contratoId || (lead?.id && atual.leadId !== lead.id)) {
        throw recusa('nao-aberto', MUDOU);
      }
      lidos.push({ id, ...atual });
    }
    // Com os valores lidos aqui: a parcela pode ter mudado de valor em outra aba.
    if (!podeDesconto && totalCentavos < lidos.reduce((s, l) => s + (Number(l.valorCentavos) || 0), 0)) throw recusa('desconto', DESCONTO_SO_GESTOR);
    // Com a origem lida aqui: a tela pode ter lido antes de outra aba mudar.
    if (origensMisturadas(lidos)) throw recusa('invalido', ORIGENS_MISTURADAS);
    // Renegociar um importado da Next Fit ou uma cobrança lançada à mão não os
    // traz de volta à comissão por recebimento.
    const origemLida = ['nextfit', 'cobranca'].find((o) => lidos.some((l) => l.origem === o));
    const origem = origemLida ? { origem: origemLida } : {};
    parcelas.forEach((p, i) => {
      tx.set(novos[i], {
        tenantId: appId,
        leadId: lead.id,
        contratoId,
        rotulo: p.rotulo,
        ordem: ordem0 + i,
        valorCentavos: p.valorCentavos,
        vencimento: p.vencimento,
        status: STATUS_TITULO.ABERTO,
        renegociacaoId,
        renegociadoDe: ids,
        donoAuthUid: lead?.consultantAuthUid ?? null,
        criadoPorId: appUser?.id ?? null,
        criadoPorNome: appUser?.name ?? null,
        criadoEm: serverTimestamp(),
        ...origem,
      });
    });
    for (const id of ids) {
      tx.update(tituloRef(db, id), {
        ...cancelamentoDoTitulo({ motivo: `Renegociada: ${m}`, appUser }),
        renegociacaoId,
        renegociadoPara: novos[0].id,
      });
    }
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead, appUser, tituloId: novos[0].id,
      text: textoDaRenegociacao({ titulos: lidos, totalCentavos, vezes, primeiroVencimento, motivo: m }),
    }));
    const antes = lidos.reduce((t, l) => t + (Number(l.valorCentavos) || 0), 0);
    gravarRegistro(tx, db, appUser, registroDaParcela({
      tipo: 'parcelas_renegociadas', lead, appUser, titulo: lidos[0],
      alvo: lidos.map(nomeDaParcela).join(', '),
      mudancas: [
        mudanca('Total', centavosTexto(antes), centavosTexto(totalCentavos)),
        mudanca('Parcelas', `${lidos.length} em aberto`, `${vezes} novas`),
      ],
      linhas: parcelas.map((p) => ({ rotulo: p.rotulo, valor: `${centavosTexto(p.valorCentavos)}, vence ${dataTexto(p.vencimento)}` })),
      motivo: m,
      tituloIds: [...ids, ...novos.map((r) => r.id)],
    }));
  });
  return { renegociacaoId, ids: novos.map((r) => r.id) };
}

// Lança uma cobrança à mão: avulsa (contratoId null, rótulo "Avulsa", ordem 1 e
// a descrição obrigatória) ou num contrato do cliente (o rótulo digitado, a
// ordem depois da maior do contrato e a descrição opcional). Devolve o título,
// para o "Lançar e receber" abrir o Receber com ele.
export async function lancarCobranca({ db, lead, appUser, contratoId, descricao, rotulo, valorCentavos, vencimento }) {
  const problema = problemaNovaCobranca({ leadId: lead?.id, contratoId, descricao, rotulo, valorCentavos, vencimento });
  if (problema) throw recusa('invalido', problema);
  const ordem = contratoId ? await proximaOrdem(db, contratoId, donoFiltro(appUser, 'financeiro')) : 1;
  const ref = doc(colecao(db, TITULOS_PATH));
  const desc = String(descricao || '').trim();
  const titulo = {
    tenantId: appId,
    leadId: lead.id,
    contratoId: contratoId || null,
    rotulo: contratoId ? String(rotulo).trim() : 'Avulsa',
    ordem,
    valorCentavos,
    vencimento,
    status: STATUS_TITULO.ABERTO,
    donoAuthUid: lead?.consultantAuthUid ?? null,
    criadoPorId: appUser?.id ?? null,
    criadoPorNome: appUser?.name ?? null,
    criadoEm: serverTimestamp(),
    ...(desc ? { descricao: desc } : {}),
    // Fora da comissão por recebimento: não é parcela da venda.
    origem: 'cobranca',
  };
  const lote = writeBatch(db);
  lote.set(ref, titulo);
  lote.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({ lead, appUser, tituloId: ref.id, text: textoDaCobranca(titulo) }));
  gravarRegistro(lote, db, appUser, registroDaParcela({
    tipo: 'cobranca_lancada', lead, appUser, titulo: { id: ref.id, ...titulo },
    linhas: [
      { rotulo: 'Valor', valor: centavosTexto(valorCentavos) },
      { rotulo: 'Vencimento', valor: dataTexto(vencimento) },
    ],
  }));
  await lote.commit();
  return { id: ref.id, titulo: { id: ref.id, ...titulo } };
}
