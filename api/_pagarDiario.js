// As contas que se repetem no Contas a pagar (spec 2026-12-03). Roda na mesma
// tarefa da manhã dos faltosos (api/zap.js, acao=faltosos-diario, 5h de
// Brasília): cada modelo ligado lança a conta do mês que falta, sempre o mês
// atual e o seguinte. A conta de cada mês é a da tela (contaDoModelo), com o id
// fixo do modelo e do mês, então rodar de novo não lança duas vezes, e a conta
// que alguém já pagou ou cancelou nunca é regravada.
import { admin, adminDb } from './_firebaseAdmin.js';
import { colecaoDaAcademia } from './_catracaBase.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
import { contaDoModelo, idDaRecorrente, mesesParaCriar } from '../src/lib/contasPagar/recorrentes.js';

// Os mesmos nomes de src/lib/firebase.js, que a api não importa. O teste compara.
export const COLECOES_DO_PAGAR = Object.freeze({
  contas: 'stronix_contas_pagar',
  recorrentes: 'stronix_pagar_recorrentes',
});

// Uma transação por modelo, que o relê: quem o desligou ou mudou no meio vence.
const lancarUm = (tenantId, modeloId, hoje) => adminDb.runTransaction(async (tx) => {
  const ref = colecaoDaAcademia(tenantId, COLECOES_DO_PAGAR.recorrentes).doc(modeloId);
  const snap = await tx.get(ref);
  if (!snap.exists) return 0;
  const modelo = snap.data();
  const meses = mesesParaCriar(modelo, hoje);
  if (!meses.length) return 0;
  const contas = meses.map((mes) => ({ mes, ref: colecaoDaAcademia(tenantId, COLECOES_DO_PAGAR.contas).doc(idDaRecorrente(modeloId, mes)) }));
  const jaExiste = [];
  for (const c of contas) jaExiste.push((await tx.get(c.ref)).exists);
  const novas = contas.filter((_, i) => !jaExiste[i]);
  for (const c of novas) {
    tx.set(c.ref, {
      ...contaDoModelo(modelo, modeloId, c.mes, { tenantId, porNome: 'Sistema' }),
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
  tx.update(ref, { geradoAte: meses[meses.length - 1] });
  return novas.length;
});

// O modelo que dá erro é avisado (`aoFalhar`), e os outros seguem.
export async function pagarDoDia(tenantId, agora, aoFalhar = async () => {}) {
  const hoje = hojeEmBrasilia(agora);
  const { docs } = await colecaoDaAcademia(tenantId, COLECOES_DO_PAGAR.recorrentes).where('ativo', '==', true).get();
  let lancadas = 0;
  for (const d of docs.filter((x) => mesesParaCriar(x.data(), hoje).length)) {
    try {
      lancadas += await lancarUm(tenantId, d.id, hoje);
    } catch (err) {
      await aoFalhar(err);
    }
  }
  return { lancadas };
}
