// A trava catraca.lock: só um programa por pasta, para dois não lerem o mesmo log
// nem brigarem pelo estado.json. Guarda o pid; se o pid ainda vive, recusa; se
// morreu (queda de energia, kill), troca a trava.
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs';

export function pidVivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM'; // existe, mas é de outro usuário
  }
}

function criar(caminho, pid) {
  const fd = openSync(caminho, 'wx');
  try {
    writeSync(fd, String(pid));
  } finally {
    closeSync(fd);
  }
}

// { ok: true, soltar } ou { ok: false }.
export function pegarTrava(caminho, { pid = process.pid, vivo = pidVivo } = {}) {
  for (let t = 0; t < 2; t += 1) {
    try {
      criar(caminho, pid);
      let solta = false;
      return {
        ok: true,
        soltar() {
          if (solta) return;
          solta = true;
          try { unlinkSync(caminho); } catch { /* já não existe */ }
        },
      };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let dono = NaN;
    try { dono = Number.parseInt(readFileSync(caminho, 'utf8'), 10); } catch { /* sumiu: tenta criar de novo */ }
    if (Number.isInteger(dono) && dono > 0 && vivo(dono)) return { ok: false };
    try { unlinkSync(caminho); } catch { /* outro programa trocou antes */ }
  }
  return { ok: false };
}
