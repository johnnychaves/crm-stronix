// O contrato para assinar (stronix_assinaturas, Modelos de contrato, etapa 2)
// mora no firestore.rules, publicado à mão. Só o servidor grava (o envio e a
// assinatura passam pela api/, com o SDK de administrador); o navegador da
// equipe só lê, com o módulo, e o professor sem cópia de perfil não lê.
// O resumo no contrato vendido (`assinatura` em stronix_contratos) também é
// do servidor, e o navegador nunca grava nesta coleção.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = RULES.match(/match \/artifacts\/\{appId\}\/public\/data\/stronix_assinaturas\/\{id\} \{([\s\S]*?)\n {4}\}/)?.[1] ?? '';

describe('regra de stronix_assinaturas', () => {
  it('lê quem é da academia, com o módulo, menos o professor sem cópia', () => {
    const leitura = bloco.match(/allow read: if ([\s\S]*?);/)?.[1] ?? '';
    for (const trava of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')", '!professorDeFabrica(appId)']) {
      expect(leitura).toContain(trava);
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
      return t.includes('ASSINATURAS_PATH') && /\b(setDoc|updateDoc|addDoc|deleteDoc|writeBatch|runTransaction)\b/.test(t);
    });
    expect(gravam).toEqual([]);
  });
});
