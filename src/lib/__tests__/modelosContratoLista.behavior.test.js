// @vitest-environment jsdom
// Vendas → Contrato para assinar: a linha do modelo diz quantos planos à venda o
// usam. O plano desligado guarda `active: false` (e não `ativo`), e contava junto.
import { it, expect, vi, afterEach } from 'vitest';

vi.mock('firebase/firestore', () => ({}));
vi.mock('../firebase.js', () => ({ appId: 'app' }));
vi.mock('../contratoModelos/modelosWrites.js', () => ({ apagarModelo: vi.fn(), arquivarModelo: vi.fn(), criarModelo: vi.fn() }));
vi.mock('../../hooks/useModelosDeContrato.js', () => ({
  useModelosDeContrato: () => ({ modelos: [{ id: 'm1', nome: 'Padrão', versao: 1, blocos: [], alterado: false, arquivado: false }], erro: false }),
}));
vi.mock('../../views/settings/modelosContrato/EditorDoModelo.jsx', () => ({ EditorDoModelo: () => null }));
vi.mock('../../views/settings/modelosContrato/ImportarModelo.jsx', () => ({ ImportarModelo: () => null }));

const { ModelosContratoSection } = await import('../../views/settings/modelosContrato/ModelosContratoSection.jsx');
const { montar, desmontar, tela } = await import('./fixtures/paginaDasConfiguracoes.js');
afterEach(desmontar);

const plano = (id, active) => ({ id, name: id, active, assinatura: { modeloId: 'm1' } });

it('conta só os planos à venda', async () => {
  await montar(ModelosContratoSection, { appUser: { id: 'g', role: 'admin' }, tenantSlug: 'acad', planos: [plano('a', true), plano('b', false)] });
  expect(tela()).toContain('Usado em 1 plano');
  expect(tela()).not.toContain('Usado em 2 planos');
});
