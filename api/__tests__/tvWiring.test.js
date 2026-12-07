// A ligação do api/zap.js com as ações da TV: o roteador entrega toda ação tv-*
// ao handleTv antes do caminho do login. Sem a linha, a TV recebe 401.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ZAP = readFileSync(fileURLToPath(new URL('../zap.js', import.meta.url)), 'utf8');

describe('api/zap.js e a STRONIX TV', () => {
  it('importa o roteador da TV e entrega as ações tv-* antes do login', () => {
    expect(ZAP).toContain("import { handleTv } from './_tv.js';");
    const entrega = ZAP.indexOf("action.startsWith('tv-')");
    const login = ZAP.indexOf('const auth = await verifyRequest(req);');
    expect(entrega).toBeGreaterThan(-1);
    expect(entrega).toBeLessThan(login);
    expect(ZAP).toContain('return handleTv(req, res);');
  });
});
