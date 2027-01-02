// A gravação do fechamento das Comissões (spec 2026-11-29-comissoes, seção 4).
// Fechar e reabrir são transações que leem o mês de novo: o mês já fechado não
// fecha outra vez (mudar uma regra depois não muda o mês fechado), e só o mês
// fechado reabre. As chaves são as que as regras do Firestore aceitam
// (comissoesFechamentoRules.test.js): mudou aqui, muda a regra e publica no
// console antes do merge.
// Com `contas`, a comissão de cada pessoa vira uma conta a pagar na mesma
// transação (contasPagar/comissao.js): ou o mês fecha com as contas, ou não fecha.
import { collection, doc, getDocs, runTransaction, serverTimestamp } from 'firebase/firestore';
import { STATUS_CONTA, estaAberta } from '../contasPagar/contas.js';
import { contaDaComissao, idsDaPessoa, motivoDoReabrir, planoDasContas, problemaDoVencimento } from '../contasPagar/comissao.js';
import { appId, COMISSAO_FECHAMENTOS_PATH, CONTAS_PAGAR_PATH } from '../firebase.js';
import { STATUS_FECHAMENTO, chavesDoPremioQueFaltam, fechamentoParaGravar, pessoaFechada, pessoaParaGravar, pessoasDoFechamento } from './fechamento.js';

const mesRef = (db, mes) => doc(db, 'artifacts', appId, 'public', 'data', COMISSAO_FECHAMENTOS_PATH, mes);
const pessoasCol = (db, mes) => collection(db, 'artifacts', appId, 'public', 'data', COMISSAO_FECHAMENTOS_PATH, mes, 'pessoas');
const contaRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', CONTAS_PAGAR_PATH, id);
const erro = (code, message) => Object.assign(new Error(message), { code });

function conferirVencimento(vencimento, mes) {
  const problema = problemaDoVencimento(vencimento, mes);
  if (problema) throw erro('vencimento', problema);
}

// As contas de comissão que o mês já tem, de todos os fechamentos dele. Lidas pelo
// id dentro da transação, então dois cliques nunca lançam a mesma conta duas vezes.
async function lerContas(tx, db, { mes, userIds, volta }) {
  const ids = userIds.flatMap((userId) => idsDaPessoa(mes, userId, volta));
  const snaps = await Promise.all(ids.map((id) => tx.get(contaRef(db, id))));
  return snaps.flatMap((s, i) => (s.exists() ? [{ ...s.data(), id: ids[i] }] : []));
}

function gravarContas(tx, db, plano, { mes, vencimento, appUser, quando }) {
  for (const c of plano.criar) {
    tx.set(contaRef(db, c.id), {
      ...contaDaComissao(c, { mes, vencimento, tenantId: appId, porId: appUser?.id ?? null, porNome: appUser?.name ?? null }),
      criadoEm: quando,
    });
  }
}

// Congela o mês: as regras e a configuração do momento, e um documento por pessoa
// com as linhas da conta (`resultado`, do calcularComissoes). `contas` é
// `{ vencimento }` para lançar em Contas a pagar, ou null. Devolve o plano das
// contas (null sem elas).
// shortcut: a transação aceita até 500 gravações; com as contas são duas por pessoa; acima de 249, dividir em lotes.
export async function fecharMes({ db, mes, resultado, regras, config, vendedores, usersList, appUser, contas = null }) {
  if (contas) conferirVencimento(contas.vencimento, mes);
  const existentes = (await getDocs(pessoasCol(db, mes))).docs.map((d) => pessoaFechada(d.id, d.data()));
  const pessoas = pessoasDoFechamento({ resultado, vendedores, existentes, usersList });
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(mesRef(db, mes));
    const atual = snap.exists() ? snap.data() : null;
    if (atual?.status === STATUS_FECHAMENTO.FECHADO) throw erro('ja-fechado', 'Este mês já está fechado.');
    const volta = (atual?.reaberturas || []).length;
    const totais = pessoas.map((p) => ({ userId: p.pessoa.userId, nome: p.nome, total: p.pessoa.total }));
    const plano = contas && planoDasContas({
      mes, volta, pessoas: totais, contas: await lerContas(tx, db, { mes, volta, userIds: totais.map((p) => p.userId) }),
    });
    const quando = serverTimestamp();
    tx.set(mesRef(db, mes), {
      ...fechamentoParaGravar({ mes, regras, config, appUser, reaberturas: atual?.reaberturas || [] }),
      tenantId: appId,
      fechadoEm: quando,
    });
    for (const p of pessoas) {
      tx.set(doc(pessoasCol(db, mes), p.pessoa.userId), { ...pessoaParaGravar({ mes, ...p }), tenantId: appId, fechadoEm: quando });
    }
    if (plano) gravarContas(tx, db, plano, { mes, vencimento: contas.vencimento, appUser, quando });
    return plano;
  });
}

// Reabre o mês com o motivo, que entra na lista de reaberturas. Nada é apagado:
// a situação vira "reaberto" no mês e nos documentos das pessoas. Com
// `cancelarContas`, as contas de comissão que ninguém pagou são canceladas junto.
export async function reabrirMes({ db, mes, motivo, appUser, cancelarContas = false }) {
  const texto = String(motivo || '').trim();
  if (!texto) throw erro('sem-motivo', 'Escreva o motivo para reabrir o mês.');
  const existentes = (await getDocs(pessoasCol(db, mes))).docs.map((d) => ({ id: d.id, data: d.data() }));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(mesRef(db, mes));
    if (!snap.exists() || snap.data().status !== STATUS_FECHAMENTO.FECHADO) throw erro('nao-fechado', 'Este mês não está fechado.');
    const volta = (snap.data().reaberturas || []).length;
    const abertas = cancelarContas ? (await lerContas(tx, db, { mes, volta, userIds: existentes.map((p) => p.id) })).filter(estaAberta) : [];
    const reabertura = { motivo: texto, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: new Date().toISOString() };
    tx.update(mesRef(db, mes), { status: STATUS_FECHAMENTO.REABERTO, reaberturas: [...(snap.data().reaberturas || []), reabertura] });
    for (const p of existentes) tx.update(doc(pessoasCol(db, mes), p.id), { status: STATUS_FECHAMENTO.REABERTO, ...chavesDoPremioQueFaltam(p.data) });
    const cancelamento = { motivo: motivoDoReabrir(texto), porId: reabertura.porId, porNome: reabertura.porNome, em: serverTimestamp() };
    for (const c of abertas) tx.update(contaRef(db, c.id), { status: STATUS_CONTA.CANCELADO, cancelamento });
    return { canceladas: abertas.length };
  });
}

// As contas de um mês que já está fechado: o que fechou antes de existir a ligação
// com Contas a pagar, ou o que foi fechado sem lançar. O valor é o congelado.
export async function lancarContasDoMes({ db, mes, vencimento, appUser }) {
  conferirVencimento(vencimento, mes);
  const pessoas = (await getDocs(pessoasCol(db, mes))).docs.map((d) => ({ userId: d.id, nome: d.data().nome, total: d.data().total }));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(mesRef(db, mes));
    if (!snap.exists() || snap.data().status !== STATUS_FECHAMENTO.FECHADO) throw erro('nao-fechado', 'Este mês não está fechado.');
    const volta = (snap.data().reaberturas || []).length;
    const plano = planoDasContas({ mes, volta, pessoas, contas: await lerContas(tx, db, { mes, volta, userIds: pessoas.map((p) => p.userId) }) });
    gravarContas(tx, db, plano, { mes, vencimento, appUser, quando: serverTimestamp() });
    return plano;
  });
}
