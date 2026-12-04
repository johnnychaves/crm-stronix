// A cópia completa da noite, em fatias. Cada chamada anda o que couber no
// tempo e salva onde parou em espelho.copias.cursor; a seguinte continua.
// Fases do cursor: 'copia' → 'conferencia' → passada fechada (fim preenchido).

import { colecoesDaPassada } from './regras.js';
import { linhaDoDocumento } from './valores.js';
import { conferir, diaDeBrasilia } from './conferencia.js';

export const LIMITES = { tamanho: 500, paginas: 12, segundos: 100, trava: 170, horasMax: 20, errosMax: 3 };

async function descobrir(fs, db) {
  const academias = await db.academias();
  const listas = [await db.colecoesConhecidas(), await fs.colecoesDe('')];
  for (const t of academias) {
    listas.push(await fs.colecoesDe(`artifacts/${t}/public/data`));
    listas.push(await fs.colecoesDe(`tenants/${t}`));
  }
  return colecoesDaPassada(...listas);
}

// Decide se esta chamada continua uma passada, abre outra ou não faz nada.
async function passadaDaVez({ fs, db, agora, lim }) {
  const p = await db.ultimaPassada();
  const hoje = diaDeBrasilia(agora());
  if (p && !p.fim && !p.erro) {
    const horas = (agora() - new Date(p.inicio)) / 3600_000;
    if (horas < lim.horasMax) return p;
    await db.fechar(p.id, p.cursor, `não terminou em ${lim.horasMax} horas`);
  } else if (p && diaDeBrasilia(new Date(p.inicio)) === hoje) {
    return null; // a de hoje já terminou (com ou sem erro)
  }
  const colecoes = await descobrir(fs, db);
  return db.abrirPassada({ fase: 'copia', colecoes, i: 0, depois: null, avisos: [], erros: 0 });
}

async function andarCopia({ fs, db, p, cur, lim, acabou }) {
  for (let pag = 0; pag < lim.paginas && cur.fase === 'copia' && !acabou(); pag++) {
    const colecao = cur.colecoes[cur.i];
    const docs = await fs.pagina(colecao, cur.depois, lim.tamanho);
    const linhas = [];
    let ruins = 0;
    for (const d of docs) {
      const r = linhaDoDocumento(d);
      if (r.linha) linhas.push(r.linha);
      else if (r.erro) ruins++;
    }
    const gravados = await db.gravarLinhas(linhas);
    let apagados = 0;
    if (docs.length < lim.tamanho) {
      const a = await db.marcarApagados(colecao, p.inicio);
      if (a.recusado) cur.avisos.push({ colecao, apagariam: a.n });
      else apagados = a.n;
      cur.i += 1;
      cur.depois = null;
      if (cur.i >= cur.colecoes.length) cur.fase = 'conferencia';
    } else {
      cur.depois = docs[docs.length - 1].name.replace(/^projects\/[^/]+\/databases\/[^/]+\/documents\//, '');
    }
    if (ruins) cur.ruins = (cur.ruins || 0) + ruins;
    cur.erros = 0; // conta só erros seguidos
    await db.salvar(p.id, cur, { lidos: docs.length, gravados, apagados });
  }
}

export async function rodar({ fs, db, agora = () => new Date(), limites = {} }) {
  const lim = { ...LIMITES, ...limites };
  const t0 = agora().getTime();
  const acabou = () => agora().getTime() - t0 > lim.segundos * 1000;
  const p = await passadaDaVez({ fs, db, agora, lim });
  if (!p) return { feito: 'nada', motivo: 'a passada de hoje já terminou' };
  const travaAte = new Date(t0 + lim.trava * 1000).toISOString();
  if (!(await db.travar(p.id, travaAte))) return { feito: 'nada', motivo: 'outra chamada está rodando' };
  const cur = { ...p.cursor, trava_ate: travaAte };
  try {
    await andarCopia({ fs, db, p, cur, lim, acabou });
    if (cur.fase === 'conferencia' && !acabou()) {
      cur.conferencia = await conferir({ fs, db, agora });
      cur.fase = 'feita';
      delete cur.trava_ate;
      await db.fechar(p.id, cur);
    } else {
      delete cur.trava_ate; // solta para a próxima chamada
      await db.salvar(p.id, cur);
    }
    return { feito: cur.fase, passada: p.id, colecao: cur.colecoes[cur.i] ?? null };
  } catch (e) {
    delete cur.trava_ate;
    cur.erros = (cur.erros || 0) + 1;
    cur.ultimoErro = String(e?.message || e).slice(0, 200);
    if (cur.erros >= lim.errosMax) await db.fechar(p.id, cur, cur.ultimoErro);
    else await db.salvar(p.id, cur); // solta a trava; a próxima chamada tenta de novo
    return { feito: 'erro', passada: p.id, erro: cur.ultimoErro };
  }
}
