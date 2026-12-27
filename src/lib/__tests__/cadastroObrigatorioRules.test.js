// A gravação do Cadastro obrigatório e quem pode gravar: só o gestor, pela regra
// geral de `stronix_config`, então nada se publica no firestore.rules.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const m = vi.hoisted(() => ({ writes: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONFIG_PATH: 'stronix_config' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  serverTimestamp: () => 'SERVIDOR',
  setDoc: async (ref, data, opcoes) => { m.writes.push({ path: ref.path, data, opcoes }); },
}));
const { gravarLista, marcarCampo } = await import('../cadastroObrigatorioWrites.js');
const { CONFIG_CADASTRO_ID, configDoCadastro, SUGESTAO } = await import('../cadastroObrigatorio.js');
const { SETTINGS_RAIL_GROUPS_2 } = await import('../settingsRail.js');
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

  it('a lista sugerida vai inteira, e o Desfazer grava a de antes', async () => {
    await gravarLista(ctx);
    expect(m.writes[0].data).toMatchObject({ lead: SUGESTAO.lead, cliente: SUGESTAO.cliente });
    const antes = configDoCadastro(null);
    await gravarLista(ctx, antes);
    expect(m.writes[1].data).toMatchObject({ lead: antes.lead, cliente: antes.cliente });
  });
});

it('só o gestor grava, pela regra geral, e a página só aparece para ele', () => {
  const i = RULES.indexOf('function podeConfig(');
  const regra = RULES.slice(i, RULES.indexOf('\n    }\n', i));
  expect(regra).toContain('return isAdmin(appId)');
  expect(regra).not.toContain(`id == '${CONFIG_CADASTRO_ID}'`);
  const item = SETTINGS_RAIL_GROUPS_2.flatMap((g) => g.items).find((x) => x.id === 'cadastro');
  expect(item.perm).toBe(null);
});
