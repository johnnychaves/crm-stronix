// A gravação do contato de falta e do "Já voltou" relê o estado numa transação
// e para quando a tarefa mudou com a janela aberta (o gestor passa pela regra
// sem a trava da tarefa, então a conferência mora aqui).
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { servidor, gravados } = vi.hoisted(() => ({ servidor: { dados: null }, gravados: [] }));

vi.mock('../firebase.js', () => ({ appId: 'app', FALTOSOS_PATH: 'stronix_faltosos', INTERACTIONS_PATH: 'stronix_interactions' }));
vi.mock('firebase/firestore', () => ({
  collection: (db, ...path) => ({ path: path.join('/') }),
  doc: (col, id) => ({ path: `${col.path}/${id || 'novo'}`, id: id || 'novo' }),
  serverTimestamp: () => 'AGORA',
  runTransaction: async (db, fn) => {
    const tx = {
      get: async (ref) => ({ id: ref.id, exists: () => servidor.dados !== null, data: () => servidor.dados }),
      set: (ref, d) => { gravados.push(['set', ref.path, d]); },
      update: (ref, d) => { gravados.push(['update', ref.path, d]); },
    };
    const antes = gravados.length;
    try { return await fn(tx); } catch (e) { gravados.length = antes; throw e; }
  },
}));

const { registrarContatoDeFalta, marcarJaVoltou } = await import('../faltosos/contatoDeFaltaWrites.js');
const { TAREFA_MUDOU } = await import('../faltosos/contatoDeFalta.js');

const tarefa = { marco: 7, urgente: false, status: 'pendente', inicioFalta: '2026-11-20', criadaEm: '2026-11-27', importacaoId: 'c', feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null };
const estado = { id: 'l1', leadId: 'l1', status: 'faltando', professorId: 'p1', inicioFalta: '2026-11-20', urgente: false, tarefa };
const lead = { id: 'l1', name: 'Ana', consultantId: 'c1', consultantAuthUid: 'ac1' };
const quem = { id: 'u1', authUid: 'u1', name: 'Heloísa' };

beforeEach(() => { gravados.length = 0; servidor.dados = { ...estado }; });

describe('registrarContatoDeFalta', () => {
  it('grava a interação e a tarefa a partir do estado relido', async () => {
    await registrarContatoDeFalta({}, { lead, estado, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo' });
    expect(gravados.map(([op, path]) => [op, path])).toEqual([['set', 'artifacts/app/public/data/stronix_interactions/novo'], ['update', 'artifacts/app/public/data/stronix_faltosos/l1']]);
    expect(gravados[1][2].tarefa).toMatchObject({ marco: 7, status: 'feita', feitaEm: 'AGORA', feitaPor: 'u1' });
  });

  it('a conta trocou o marco com a janela aberta: para sem gravar nada', async () => {
    servidor.dados = { ...estado, tarefa: { ...tarefa, marco: 14 } };
    await expect(registrarContatoDeFalta({}, { lead, estado, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo' }))
      .rejects.toMatchObject({ code: TAREFA_MUDOU });
    expect(gravados).toEqual([]);
  });

  it('o risco virou falta com a janela aberta: não põe a tarefa de risco de volta', async () => {
    const vista = { ...estado, status: 'risco', tarefa: { ...tarefa, tipo: 'risco', marco: null } };
    await expect(registrarContatoDeFalta({}, { lead, estado: vista, quem, canal: 'whatsapp', resultado: 'vai_voltar', motivo: 'tempo' }))
      .rejects.toMatchObject({ code: TAREFA_MUDOU });
    expect(gravados).toEqual([]);
  });
});

describe('marcarJaVoltou', () => {
  it('fecha a tarefa relida; com a tarefa já fechada por outra pessoa, para', async () => {
    await marcarJaVoltou({}, { estado, quem });
    expect(gravados[0][2].tarefa).toMatchObject({ status: 'voltou', feitaPor: 'u1' });
    gravados.length = 0;
    servidor.dados = { ...estado, tarefa: { ...tarefa, status: 'feita' } };
    await expect(marcarJaVoltou({}, { estado, quem })).rejects.toMatchObject({ code: TAREFA_MUDOU });
    expect(gravados).toEqual([]);
  });
});
