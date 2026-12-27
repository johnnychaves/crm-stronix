// O Cadastro obrigatório no firestore.rules, publicado à mão: quem grava a
// configuração é quem tem `cfg.crm` (o gestor incluído), no mesmo documento em
// que o navegador grava.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const m = vi.hoisted(() => ({ writes: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONFIG_PATH: 'stronix_config' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  serverTimestamp: () => 'SERVIDOR',
  setDoc: async (ref, data, opcoes) => { m.writes.push({ path: ref.path, data, opcoes }); },
}));
const { ligarCadastro, marcarCampo, voltarParaSugestao } = await import('../cadastroObrigatorioWrites.js');
const { CONFIG_CADASTRO_ID, SUGESTAO } = await import('../cadastroObrigatorio.js');
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
const ctx = { db: {}, appUser: { id: 'g1' } };

beforeEach(() => { m.writes.length = 0; });

describe('a gravação', () => {
  it('cada chave vai sozinha, com merge, com quem gravou e a hora do servidor', async () => {
    await marcarCampo(ctx, { quem: 'lead', id: 'cpf', valor: true });
    expect(m.writes).toEqual([{
      path: `artifacts/acad/public/data/stronix_config/${CONFIG_CADASTRO_ID}`,
      data: { lead: { cpf: true }, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' },
      opcoes: { merge: true },
    }]);
  });

  it('ligar não mexe nos campos, e voltar para a sugestão não desliga', async () => {
    await ligarCadastro(ctx, true);
    expect(Object.keys(m.writes[0].data)).toEqual(['ligada', 'atualizadoPorId', 'atualizadoEm']);
    await voltarParaSugestao(ctx);
    expect(m.writes[1].data).toMatchObject({ lead: SUGESTAO.lead, cliente: SUGESTAO.cliente });
    expect(m.writes[1].data).not.toHaveProperty('ligada');
  });
});

it('a regra aceita quem tem cfg.crm no documento gravado', () => {
  const i = RULES.indexOf('function podeConfig(');
  expect(RULES.slice(i, RULES.indexOf('\n    }\n', i))).toContain(`(id == '${CONFIG_CADASTRO_ID}' && pode(appId, ['cfg.crm']))`);
});
