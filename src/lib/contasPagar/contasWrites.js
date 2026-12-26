// As gravações das contas a pagar (stronix_contas_pagar, só na Gestão): lançar
// uma conta ou as parcelas, editar, pagar, desfazer o pagamento e cancelar. As
// que mexem numa conta que já existe são uma transação que relê a conta e
// recusa quando ela mudou em outra aba. As chaves são as que a regra aceita
// (contasPagarRules.test.js): mudou aqui, muda a regra e publica no console.
// Nenhum erro leva descrição, fornecedor nem valor, porque ele pode ir ao Sentry.
import { collection, deleteField, doc, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { appId, CONTAS_PAGAR_PATH } from '../firebase.js';
import {
  camposDaConta, estaAberta, estaPaga, LIMITES_DA_CONTA, pagamentoDoValor, parcelasDaConta, problemaDaConta,
  problemaDoPagamento, STATUS_CONTA,
} from './contas.js';

const colecao = (db) => collection(db, 'artifacts', appId, 'public', 'data', CONTAS_PAGAR_PATH);
const contaRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', CONTAS_PAGAR_PATH, id);
const recusa = (code, message) => Object.assign(new Error(message), { code });

export const CONTA_MUDOU = 'Essa conta mudou. Feche e abra de novo.';
const quem = (appUser) => ({ porId: appUser?.id ?? null, porNome: appUser?.name ?? null });
const lerMotivo = (motivo) => {
  const m = String(motivo ?? '').trim().slice(0, LIMITES_DA_CONTA.motivo);
  if (!m) throw recusa('invalido', 'Diga o motivo.');
  return m;
};

// A conta relida dentro da transação, ou a recusa quando já não é a que a
// pessoa estava vendo.
async function relerContas(tx, db, contas, serve) {
  const refs = contas.map((c) => contaRef(db, c.id));
  const snaps = await Promise.all(refs.map((r) => tx.get(r)));
  return snaps.map((s, i) => {
    const agora = s.exists() ? s.data() : null;
    if (!agora || !serve(agora) || agora.valorCentavos !== contas[i].valorCentavos || agora.vencimento !== contas[i].vencimento) {
      throw recusa('mudou', CONTA_MUDOU);
    }
    return { ref: refs[i], agora };
  });
}

// Lança uma conta, ou uma por parcela, tudo num lote só. Devolve as contas
// gravadas, para o "Lançar e pagar" abrir o pagamento da primeira.
export async function lancarConta({ db, appUser, rascunho }) {
  const problema = problemaDaConta(rascunho);
  if (problema) throw recusa('invalido', problema.texto);
  const parcelas = parcelasDaConta(rascunho);
  const varias = parcelas.length > 1;
  const lote = writeBatch(db);
  const refs = parcelas.map(() => doc(colecao(db)));
  const contas = parcelas.map((p, i) => ({
    tenantId: appId,
    // Na parcelada, cada parcela é do mês em que vence.
    ...camposDaConta(rascunho, { valorCentavos: p.valorCentavos, vencimento: p.vencimento, competencia: varias ? '' : rascunho.competencia }),
    fornecedorId: null,
    valorEstimado: false,
    status: STATUS_CONTA.ABERTO,
    parcela: varias ? { n: i + 1, de: parcelas.length } : null,
    grupoId: varias ? refs[0].id : null,
    recorrenciaId: null,
    anexos: [],
    origem: 'manual',
    criadoPorId: appUser?.id ?? null,
    criadoPorNome: appUser?.name ?? null,
    criadoEm: serverTimestamp(),
  }));
  contas.forEach((c, i) => lote.set(refs[i], c));
  await lote.commit();
  return contas.map((c, i) => ({ ...c, id: refs[i].id }));
}

// Edita uma conta em aberto (o Trocar vencimento é esta mesma gravação).
export async function editarConta({ db, appUser, conta, rascunho }) {
  const problema = problemaDaConta({ ...rascunho, repete: 'uma' });
  if (problema) throw recusa('invalido', problema.texto);
  await runTransaction(db, async (tx) => {
    const [{ ref }] = await relerContas(tx, db, [conta], estaAberta);
    tx.update(ref, { ...camposDaConta(rascunho), atualizadoEm: serverTimestamp(), atualizadoPorId: appUser?.id ?? null });
  });
}

// Paga uma ou várias contas. Com uma só, o valor pago pode ser outro e a
// diferença vira juros ou desconto; com várias, cada uma pelo valor dela.
export async function pagarContas({ db, appUser, contas, pagoCentavos, forma, data, hoje }) {
  const problema = problemaDoPagamento({ contas, pagoCentavos, forma, data, hoje });
  if (problema) throw recusa('invalido', problema);
  await runTransaction(db, async (tx) => {
    const lidas = await relerContas(tx, db, contas, estaAberta);
    for (const { ref, agora } of lidas) {
      tx.update(ref, {
        status: STATUS_CONTA.PAGO,
        pagamento: {
          ...pagamentoDoValor(agora.valorCentavos, contas.length === 1 ? pagoCentavos : agora.valorCentavos),
          forma, data, ...quem(appUser), registradoEm: serverTimestamp(),
        },
      });
    }
  });
}

// O pagamento desfeito vai para `estornos`, com quem, quando e por quê, e a
// conta volta para em aberto.
export async function desfazerPagamento({ db, appUser, conta, motivo, agora = new Date() }) {
  const porque = lerMotivo(motivo);
  await runTransaction(db, async (tx) => {
    const [{ ref, agora: atual }] = await relerContas(tx, db, [conta], estaPaga);
    tx.update(ref, {
      status: STATUS_CONTA.ABERTO,
      pagamento: deleteField(),
      estornos: [...(atual.estornos || []), { motivo: porque, ...quem(appUser), em: agora.toISOString(), pagamento: atual.pagamento }],
    });
  });
}

// Cancela a conta e, quando a pessoa pede, as próximas parcelas dela. A próxima
// que mudou no meio (alguém pagou) fica como está. Devolve quantas cancelou.
export async function cancelarContas({ db, appUser, conta, proximas = [], motivo }) {
  const porque = lerMotivo(motivo);
  return runTransaction(db, async (tx) => {
    const [{ ref }] = await relerContas(tx, db, [conta], estaAberta);
    const outras = await Promise.all(proximas.map((c) => tx.get(contaRef(db, c.id))));
    const refs = [ref, ...proximas.filter((_, i) => outras[i].exists() && estaAberta(outras[i].data())).map((c) => contaRef(db, c.id))];
    for (const r of refs) {
      tx.update(r, { status: STATUS_CONTA.CANCELADO, cancelamento: { motivo: porque, ...quem(appUser), em: serverTimestamp() } });
    }
    return refs.length;
  });
}
