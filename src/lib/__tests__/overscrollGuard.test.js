// Gesto de voltar do trackpad. Com endereço por tela sempre existe uma tela
// anterior dentro do app, e rolar um quadro para o lado até a borda e
// insistir fazia o navegador voltar de tela no meio do trabalho. Todo
// rolador horizontal leva overscroll-x-contain, que segura o gesto dentro
// dele. Esta varredura cobra isso de todo overflow-x-auto de src/, inclusive
// dos que forem criados depois.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../..', import.meta.url));

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== '__tests__') out.push(...sourceFiles(full));
    } else if (/\.jsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

// Cada texto entre aspas, apóstrofos ou crases que liga a rolagem lateral.
const SCROLL_X_RE = /(['"`])([^'"`]*?\boverflow-x-(?:auto|scroll)\b[^'"`]*?)\1/g;
const CONTAINED_RE = /\boverscroll-x-(?:contain|none)\b/;

describe('rolagem lateral segura o gesto de voltar do navegador', () => {
  it('todo overflow-x-auto vem com overscroll-x-contain na mesma lista de classes', () => {
    const faltando = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(SCROLL_X_RE)) {
        if (!CONTAINED_RE.test(m[2])) {
          const line = text.slice(0, m.index).split('\n').length;
          faltando.push(`${relative(SRC, file)}:${line}`);
        }
      }
    }
    expect(faltando).toEqual([]);
  });

  it('a varredura enxerga o board do Pipeline (não está cega)', () => {
    for (const tela of ['views/KanbanView.jsx', 'views/pipeline/PipelineGestao.jsx']) {
      const text = readFileSync(join(SRC, tela), 'utf8');
      expect([...text.matchAll(SCROLL_X_RE)].length, tela).toBeGreaterThan(0);
    }
  });
});

// Bug de 24/12/2026: nas abas do Clube de recompensas aparecia, no Windows, uma
// barrinha de rolagem em pé no canto direito. O traço da aba ativa desce 1 px
// além da lista, e a lista que rola para o lado passa a rolar também para baixo.
// Por isso a lista de abas que rola leva overflow-y-hidden.
describe('lista de abas não ganha barra de rolagem em pé', () => {
  const TABS_LIST_RE = /<TabsList\b[^>]*?className="([^"]*)"/g;
  const listas = sourceFiles(SRC).flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    return [...text.matchAll(TABS_LIST_RE)]
      .filter((m) => /\boverflow-x-(?:auto|scroll)\b/.test(m[1]))
      .map((m) => ({ onde: `${relative(SRC, file)}:${text.slice(0, m.index).split('\n').length}`, classes: m[1] }));
  });

  it('toda TabsList que rola para o lado leva overflow-y-hidden', () => {
    expect(listas.length).toBeGreaterThan(0);
    expect(listas.filter((l) => !/\boverflow-y-hidden\b/.test(l.classes)).map((l) => l.onde)).toEqual([]);
  });
});
