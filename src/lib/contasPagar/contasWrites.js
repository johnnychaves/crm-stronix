// As gravações das contas a pagar (stronix_contas_pagar, só na Gestão): lançar
// uma conta ou as parcelas, editar, pagar, desfazer o pagamento e cancelar. As
// que mexem numa conta que já existe são uma transação que relê a conta e
// recusa quando ela mudou em outra aba. As chaves são as que a regra aceita
// (contasPagarRules.test.js): mudou aqui, muda a regra e publica no console.
// Nenhum erro leva descrição, fornecedor nem valor, porque ele pode ir ao Sentry.
import { collection, deleteField, doc, runTransaction, serverTimestamp, writeBatch } from 'firebase/firestore';
import { appId, CONTAS_PAGAR_PATH, FORNECEDORES_PATH, PAGAR_RECORRENTES_PATH } from '../firebase.js';
import {
  camposDaConta, estaAberta, estaPaga, LIMITES_DA_CONTA, mesDoDia, pagamentoDoValor, parcelasDaConta, problemaDaConta,
  problemaDoPagamento, STATUS_CONTA,
} from './contas.js';
import { ehDaComissao } from './comissao.js';
import { acharFornecedor, camposDoFornecedor } from './fornecedores.js';
import { camposDoModelo, contaDoModelo, idDaRecorrente, mesesParaCriar } from './recorrentes.js';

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

// O fornecedor do rascunho. O nome que ainda não está na lista vira um
// fornecedor novo na mesma gravação; com a lista por ler (null), a conta fica só
// com o nome, para não cadastrar duas vezes. `gravar(ref, dados)` é a do lote ou
// a da transação de quem chama.
function comFornecedor({ db, appUser, rascunho, fornecedores, gravar }) {
  if (!fornecedores || !rascunho.fornecedorNome.trim()) return { ...rascunho, fornecedorId: null };
  const achado = acharFornecedor(fornecedores, rascunho);
  if (achado) return { ...rascunho, fornecedorId: achado.id, fornecedorNome: achado.nome };
  const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', FORNECEDORES_PATH));
  const novo = camposDoFornecedor({ nome: rascunho.fornecedorNome, pix: rascunho.pix, categoriaId: rascunho.categoriaId });
  gravar(ref, { tenantId: appId, ...novo, ativo: true, criadoPorId: appUser?.id ?? null, criadoEm: serverTimestamp() });
  return { ...rascunho, fornecedorId: ref.id, fornecedorNome: novo.nome };
}

// Lança uma conta, uma por parcela ou a que se repete todo mês, tudo num lote
// só. Devolve as contas gravadas, para o "Lançar e pagar" abrir o pagamento da
// primeira.
export async function lancarConta({ db, appUser, rascunho: escrito, fornecedores = null, hoje = null }) {
  const problema = problemaDaConta(escrito);
  if (problema) throw recusa('invalido', problema.texto);
  const lote = writeBatch(db);
  const rascunho = comFornecedor({ db, appUser, rascunho: escrito, fornecedores, gravar: (ref, dados) => lote.set(ref, dados) });
  if (rascunho.repete === 'mensal') return lancarTodoMes({ db, appUser, rascunho, hoje, lote });
  const parcelas = parcelasDaConta(rascunho);
  const varias = parcelas.length > 1;
  const refs = parcelas.map(() => doc(colecao(db)));
  const contas = parcelas.map((p, i) => ({
    tenantId: appId,
    // Na parcelada, cada parcela é do mês em que vence.
    ...camposDaConta(rascunho, { valorCentavos: p.valorCentavos, vencimento: p.vencimento, competencia: varias ? '' : rascunho.competencia }),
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

// O modelo e as contas dos meses que já podem nascer, no mesmo lote.
async function lancarTodoMes({ db, appUser, rascunho, hoje, lote }) {
  const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', PAGAR_RECORRENTES_PATH));
  const modelo = { ...camposDoModelo(rascunho), inicio: mesDoDia(rascunho.vencimento), ativo: true, geradoAte: null };
  const meses = mesesParaCriar(modelo, hoje);
  const autor = { criadoPorId: appUser?.id ?? null, criadoPorNome: appUser?.name ?? null, criadoEm: serverTimestamp() };
  lote.set(ref, { tenantId: appId, ...modelo, geradoAte: meses[meses.length - 1], ...autor });
  const contas = meses.map((mes) => ({ ...contaDoModelo(modelo, ref.id, mes, { tenantId: appId }), ...autor }));
  contas.forEach((c, i) => lote.set(contaRef(db, idDaRecorrente(ref.id, meses[i])), c));
  await lote.commit();
  return contas.map((c, i) => ({ ...c, id: idDaRecorrente(ref.id, meses[i]) }));
}

// Edita uma conta em aberto (o Trocar vencimento é esta mesma gravação). A de
// valor estimado deixa de ser quando o rascunho vem com estimado false.
export async function editarConta({ db, appUser, conta, rascunho: escrito, fornecedores = null }) {
  const problema = problemaDaConta({ ...escrito, repete: 'uma' });
  if (problema) throw recusa('invalido', problema.texto);
  await runTransaction(db, async (tx) => {
    const [{ ref, agora }] = await relerContas(tx, db, [conta], estaAberta);
    // Com a lista por ler, o fornecedor só continua ligado se o nome é o mesmo.
    // Mudar o dia de uma comissão não faz da pessoa da equipe um fornecedor.
    const mesmaPessoa = ehDaComissao(agora) && escrito.fornecedorNome === (agora.fornecedorNome || '');
    const rascunho = fornecedores && !mesmaPessoa
      ? comFornecedor({ db, appUser, rascunho: escrito, fornecedores, gravar: (r, dados) => tx.set(r, dados) })
      : { ...escrito, fornecedorId: escrito.fornecedorNome === (agora.fornecedorNome || '') ? agora.fornecedorId || null : null };
    tx.update(ref, { ...camposDaConta(rascunho), valorEstimado: agora.valorEstimado === true && escrito.estimado === true, atualizadoEm: serverTimestamp(), atualizadoPorId: appUser?.id ?? null });
  });
}

// Paga uma ou várias contas. Com uma só, o valor pago pode ser outro e a
// diferença vira juros ou desconto; com várias, cada uma pelo valor dela. Na de
// valor estimado, o que foi pago passa a ser o valor da conta.
export async function pagarContas({ db, appUser, contas, pagoCentavos, forma, data, hoje }) {
  const problema = problemaDoPagamento({ contas, pagoCentavos, forma, data, hoje });
  if (problema) throw recusa('invalido', problema);
  await runTransaction(db, async (tx) => {
    const lidas = await relerContas(tx, db, contas, estaAberta);
    // A estimativa que alguém confirmou no meio já não aceita outro valor.
    if (lidas.some(({ agora }, i) => (agora.valorEstimado === true) !== (contas[i].valorEstimado === true))) throw recusa('mudou', CONTA_MUDOU);
    for (const { ref, agora } of lidas) {
      const pago = contas.length === 1 ? pagoCentavos : agora.valorCentavos;
      tx.update(ref, {
        status: STATUS_CONTA.PAGO,
        ...(agora.valorEstimado ? { valorCentavos: pago, valorEstimado: false } : {}),
        pagamento: {
          ...pagamentoDoValor(agora.valorCentavos, pago, agora.valorEstimado),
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
