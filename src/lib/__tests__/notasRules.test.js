// As notas fiscais de serviço (stronix_notas) moram no firestore.rules, que o
// Johnny publica à mão antes do merge. Só o servidor grava (a emissão e a
// conferência com o emissor passam pela api/); o navegador lê com as mesmas
// travas dos comprovantes, inclusive o "Só os dele" do Financeiro.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const blocoDe = (colecao) => RULES.match(new RegExp(`match \\/artifacts\\/\\{appId\\}\\/public\\/data\\/${colecao}\\/\\{id\\} \\{([\\s\\S]*?)\\n {4}\\}`))?.[1] ?? '';
const leituraDe = (bloco) => bloco.match(/allow read: if ([\s\S]*?);/)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';

describe('regra de stronix_notas', () => {
  const bloco = blocoDe('stronix_notas');
  it('existe', () => {
    expect(bloco).not.toBe('');
  });
  it('lê quem lê os comprovantes, com o mesmo "Só os dele"', () => {
    expect(leituraDe(bloco)).toBe(leituraDe(blocoDe('stronix_comprovantes')));
    for (const trava of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')", 'mexeNoFinanceiro(appId)',
      "alcanceTudo(appId, 'financeiro')", "resource.data.get('donoAuthUid', null) == request.auth.uid"]) {
      expect(leituraDe(bloco)).toContain(trava);
    }
  });
  it('ninguém grava pelo navegador', () => {
    expect(bloco).toMatch(/allow write: if false;/);
    expect(bloco).not.toMatch(/allow (create|update|delete)/);
  });
  it('nenhum arquivo de src/ grava na coleção', () => {
    const raiz = fileURLToPath(new URL('../../', import.meta.url));
    const arquivos = [];
    const andar = (dir) => {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (n === '__tests__' || n === 'node_modules') continue;
        if (statSync(p).isDirectory()) andar(p);
        else if (/\.(js|jsx)$/.test(n)) arquivos.push(p);
      }
    };
    andar(raiz);
    const gravam = arquivos.filter((p) => {
      const t = readFileSync(p, 'utf8');
      return t.includes('NOTAS_PATH') && /\b(setDoc|updateDoc|addDoc|deleteDoc|writeBatch|runTransaction)\b/.test(t);
    });
    expect(gravam).toEqual([]);
  });
});
