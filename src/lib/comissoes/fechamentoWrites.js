// A gravação do fechamento das Comissões (spec 2026-11-29-comissoes, seção 4).
// Fechar e reabrir são transações que leem o mês de novo: o mês já fechado não
// fecha outra vez (mudar uma regra depois não muda o mês fechado), e só o mês
// fechado reabre. As chaves são as que as regras do Firestore aceitam
// (comissoesFechamentoRules.test.js): mudou aqui, muda a regra e publica no
// console antes do merge.
import { collection, doc, getDocs, runTransaction, serverTimestamp } from 'firebase/firestore';
import { appId, COMISSAO_FECHAMENTOS_PATH } from '../firebase.js';
import { STATUS_FECHAMENTO, chavesDoPremioQueFaltam, fechamentoParaGravar, pessoaParaGravar, pessoasDoFechamento } from './fechamento.js';

const mesRef = (db, mes) => doc(db, 'artifacts', appId, 'public', 'data', COMISSAO_FECHAMENTOS_PATH, mes);
const pessoasCol = (db, mes) => collection(db, 'artifacts', appId, 'public', 'data', COMISSAO_FECHAMENTOS_PATH, mes, 'pessoas');
const erro = (code, message) => Object.assign(new Error(message), { code });

// Congela o mês: as regras e a configuração do momento, e um documento por pessoa
// com as linhas da conta (`resultado`, do calcularComissoes).
// shortcut: a transação aceita até 500 gravações; acima de 499 pessoas, dividir em lotes.
export async function fecharMes({ db, mes, resultado, regras, config, vendedores, usersList, appUser }) {
  const existentes = (await getDocs(pessoasCol(db, mes))).docs.map((d) => d.id);
  const pessoas = pessoasDoFechamento({ resultado, vendedores, existentes, usersList });
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mesRef(db, mes));
    const atual = snap.exists() ? snap.data() : null;
    if (atual?.status === STATUS_FECHAMENTO.FECHADO) throw erro('ja-fechado', 'Este mês já está fechado.');
    const quando = serverTimestamp();
    tx.set(mesRef(db, mes), {
      ...fechamentoParaGravar({ mes, regras, config, appUser, reaberturas: atual?.reaberturas || [] }),
      tenantId: appId,
      fechadoEm: quando,
    });
    for (const p of pessoas) {
      tx.set(doc(pessoasCol(db, mes), p.pessoa.userId), { ...pessoaParaGravar({ mes, ...p }), tenantId: appId, fechadoEm: quando });
    }
  });
}

// Reabre o mês com o motivo, que entra na lista de reaberturas. Nada é apagado:
// a situação vira "reaberto" no mês e nos documentos das pessoas.
export async function reabrirMes({ db, mes, motivo, appUser }) {
  const texto = String(motivo || '').trim();
  if (!texto) throw erro('sem-motivo', 'Escreva o motivo para reabrir o mês.');
  const existentes = (await getDocs(pessoasCol(db, mes))).docs.map((d) => ({ id: d.id, data: d.data() }));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(mesRef(db, mes));
    if (!snap.exists() || snap.data().status !== STATUS_FECHAMENTO.FECHADO) throw erro('nao-fechado', 'Este mês não está fechado.');
    const reabertura = { motivo: texto, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: new Date().toISOString() };
    tx.update(mesRef(db, mes), { status: STATUS_FECHAMENTO.REABERTO, reaberturas: [...(snap.data().reaberturas || []), reabertura] });
    for (const p of existentes) tx.update(doc(pessoasCol(db, mes), p.id), { status: STATUS_FECHAMENTO.REABERTO, ...chavesDoPremioQueFaltam(p.data) });
  });
}
