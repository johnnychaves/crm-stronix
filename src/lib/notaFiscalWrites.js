// A gravação da configuração da nota fiscal (spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md): um campo por vez,
// com merge, no mapa `notaFiscal` de stronix_config/financeiro. A regra é a
// geral de stronix_config (o gestor ou quem tem cfg.contratos grava). Fica
// fora de src/lib/notaFiscal/ porque importa o Firebase, e a api/ lê aquela
// pasta. Quem confere o valor é o problemaDaNota, aqui e na tela.
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_FINANCEIRO_ID, CONFIG_PATH } from './firebase.js';
import { patchDaNota, problemaDaNota } from './notaFiscal/config.js';

export async function gravarConfigNota({ db, campo, valor, appUser }) {
  const problema = problemaDaNota(campo, valor);
  if (problema) throw Object.assign(new Error(problema), { code: 'invalido' });
  await setDoc(
    doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_FINANCEIRO_ID),
    { ...patchDaNota(campo, valor), atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() },
    { merge: true },
  );
}
