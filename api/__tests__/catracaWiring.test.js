// A ligação do api/zap.js com as ações da catraca: o roteador entrega toda ação
// catraca-* ao handleCatraca antes do caminho do login, que é o do gestor do
// Stronizap. Se alguém apagar a linha, o programa da catraca recebe 401 do
// login em vez de ser atendido.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ZAP = readFileSync(fileURLToPath(new URL('../zap.js', import.meta.url)), 'utf8');

describe('api/zap.js e a catraca', () => {
  it('importa o roteador da catraca', () => {
    expect(ZAP).toContain("import { handleCatraca } from './_catraca.js';");
  });

  it('entrega as ações catraca-* antes do caminho do login', () => {
    const entrega = ZAP.indexOf("action.startsWith('catraca-')");
    const login = ZAP.indexOf('const auth = await verifyRequest(req);');
    expect(entrega).toBeGreaterThan(-1);
    expect(login).toBeGreaterThan(-1);
    expect(entrega).toBeLessThan(login);
    expect(ZAP).toContain("return handleCatraca(req, res);");
  });
});
