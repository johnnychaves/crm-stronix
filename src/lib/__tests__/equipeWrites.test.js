// src/lib/__tests__/equipeWrites.test.js
import { describe, it, expect, vi, beforeEach } from 'vitest';

const chamadas = vi.hoisted(() => ({ set: [], update: [], lotes: [], ordem: [], existe: false, dados: {}, batch: [], commits: 0 }));
vi.mock('firebase/firestore', () => ({
  // doc(colecao) sem id é o id novo: p-novo no professor, f-nova na ficha.
  doc: (a, ...partes) => {
    if (partes.length) return { caminho: partes.join('/') };
    const id = a.caminho.endsWith('stronix_professores') ? 'p-novo' : 'f-nova';
    return { caminho: `${a.caminho}/${id}`, id };
  },
  writeBatch: () => ({
    set: (ref, dados) => { chamadas.batch.push({ caminho: ref.caminho, dados }); },
    commit: async () => { chamadas.commits += 1; },
  }),
  setDoc: async (ref, dados, opcoes) => { chamadas.ordem.push(`set:${ref.caminho}`); chamadas.set.push({ caminho: ref.caminho, dados, opcoes }); },
  updateDoc: async (ref, dados) => { chamadas.ordem.push(`update:${ref.caminho}`); chamadas.update.push({ caminho: ref.caminho, dados }); },
  runTransaction: async (_db, fn) => fn({
    get: async () => ({ exists: () => chamadas.existe, data: () => chamadas.dados }),
    set: (ref, dados, opcoes) => { chamadas.set.push({ caminho: ref.caminho, dados, opcoes }); },
  }),
  serverTimestamp: () => 'agora',
  arrayUnion: (...v) => ({ uniao: v }),
  collection: (_db, ...partes) => ({ caminho: partes.join('/') }),
  query: (c, f) => ({ ...c, f }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDocs: async () => ({ empty: false, docs: [{ id: 'lead-1' }] }),
}));
vi.mock('firebase/storage', () => ({ ref: () => ({}), uploadBytes: async () => {}, getDownloadURL: async () => 'u', deleteObject: async () => {} }));
vi.mock('../firebase.js', () => ({
  appId: 'acad', EQUIPE_PATH: 'stronix_equipe', USERS_PATH: 'stronix_users',
  PROFESSORS_PATH: 'stronix_professores', LEADS_PATH: 'stronix_leads', storage: {},
}));
vi.mock('../funnels.js', () => ({ commitOpsInChunks: async (_db, ops) => { chamadas.ordem.push(`lote:${Object.keys(ops[0].data)[0]}`); chamadas.lotes.push(ops); } }));
vi.mock('../settingsLeads.js', () => ({ leadsWhere: async () => [{ id: 'lead-2' }] }));

const { gravarBloco, renomearPessoa, criarPessoa, readmitir } = await import('../equipe/equipeWrites.js');

beforeEach(() => { chamadas.set = []; chamadas.update = []; chamadas.lotes = []; chamadas.ordem = []; chamadas.existe = false; chamadas.dados = {}; chamadas.batch = []; chamadas.commits = 0; });

describe('gravarBloco', () => {
  it('a primeira gravação cria a ficha com os vínculos, a função e o nome', async () => {
    const pessoa = { id: 'p-marina', ficha: null, user: null, professor: { id: 'p-marina' }, funcao: 'professor', nome: 'Marina' };
    await gravarBloco({}, pessoa, { celular: '51999990000' }, { id: 'g1' });
    expect(chamadas.set).toEqual([{
      caminho: 'artifacts/acad/public/data/stronix_equipe/p-marina',
      dados: {
        celular: '51999990000', userId: null, professorId: 'p-marina', funcao: 'professor', nome: 'Marina',
        status: 'ativo', createdAt: 'agora', updatedAt: 'agora', updatedBy: 'g1',
      },
      opcoes: { merge: true },
    }]);
  });
  it('professor inativo sem ficha: a ficha nasce desligada, sem reativar a pessoa', async () => {
    const pessoa = { id: 'p-velho', ficha: null, user: null, professor: { id: 'p-velho', ativo: false }, funcao: 'professor', nome: 'Velho', desligada: true };
    await gravarBloco({}, pessoa, { rg: '1' }, { id: 'g1' });
    expect(chamadas.set[0].dados.status).toBe('desligado');
  });
  it('depois, grava só o bloco', async () => {
    chamadas.existe = true;
    const pessoa = { id: 'f1', ficha: { id: 'f1' }, user: null, professor: null, funcao: 'consultor', nome: 'Ana' };
    await gravarBloco({}, pessoa, { rg: '1' }, { id: 'g1' });
    expect(chamadas.set[0].dados).toEqual({ rg: '1', updatedAt: 'agora', updatedBy: 'g1' });
  });
  it('a ficha já existe no banco, mas a tela ainda não a viu: não troca o status nem os vínculos', async () => {
    chamadas.existe = true;
    const pessoa = { id: 'p1', ficha: null, user: null, professor: { id: 'p1' }, funcao: 'professor', nome: 'Marina' };
    await gravarBloco({}, pessoa, { rg: '1' }, { id: 'g1' });
    expect(chamadas.set[0].dados).toEqual({ rg: '1', updatedAt: 'agora', updatedBy: 'g1' });
  });
});

describe('renomearPessoa', () => {
  it('leva o nome ao login e ao professor, com as cópias dos leads', async () => {
    const pessoa = { id: 'u1', user: { id: 'u1', name: 'Di' }, professor: { id: 'p1', nome: 'Di' } };
    const mudou = await renomearPessoa({}, pessoa, 'Diego Viana');
    expect(mudou).toBe(true);
    expect(chamadas.update).toEqual([{ caminho: 'artifacts/acad/public/data/stronix_users/u1', dados: { name: 'Diego Viana' } }]);
    expect(chamadas.set[0]).toMatchObject({ caminho: 'artifacts/acad/public/data/stronix_professores/p1', dados: { nome: 'Diego Viana', updatedAt: 'agora' } });
    expect(chamadas.lotes.map((ops) => ops.map((o) => o.data))).toEqual([
      [{ consultantName: 'Diego Viana' }],
      [{ appointmentProfessorName: 'Diego Viana' }],
    ]);
  });
  it('copia o nome nos leads antes de gravar o login e o professor', async () => {
    const pessoa = { id: 'u1', user: { id: 'u1', name: 'Di' }, professor: { id: 'p1', nome: 'Di' } };
    await renomearPessoa({}, pessoa, 'Diego Viana');
    expect(chamadas.ordem).toEqual([
      'lote:consultantName', 'update:artifacts/acad/public/data/stronix_users/u1',
      'lote:appointmentProfessorName', 'set:artifacts/acad/public/data/stronix_professores/p1',
    ]);
  });
  it('nome igual não grava nada', async () => {
    expect(await renomearPessoa({}, { id: 'u1', user: { id: 'u1', name: 'Ana' }, professor: null }, 'Ana')).toBe(false);
    expect(chamadas.update).toEqual([]);
  });
});

describe('criarPessoa', () => {
  const AGORA = new Date(2026, 10, 26, 10, 0);
  it('professor: o professor e a ficha ligada a ele, num lote só', async () => {
    const form = { funcao: 'professor', nome: '  Paula   Martins ', celular: '51995106624', email: 'p@x.com', modalidadeIds: ['m'], vinculo: 'estagio', admissao: '2026-11-26', acesso: 'sem' };
    const r = await criarPessoa({}, form, { id: 'g1', nome: 'Johnny' }, AGORA, 3);
    expect(r).toEqual({ fichaId: 'f-nova', professorId: 'p-novo' });
    expect(chamadas.commits).toBe(1);
    expect(chamadas.batch).toHaveLength(2);
    expect(chamadas.batch[0]).toEqual({
      caminho: 'artifacts/acad/public/data/stronix_professores/p-novo',
      dados: { nome: 'Paula Martins', modalidadeIds: ['m'], ativo: true, order: 3, createdAt: 'agora', updatedAt: 'agora' },
    });
    expect(chamadas.batch[1]).toMatchObject({
      caminho: 'artifacts/acad/public/data/stronix_equipe/f-nova',
      dados: { nome: 'Paula Martins', professorId: 'p-novo', funcao: 'professor', status: 'ativo', userId: null, createdAt: 'agora', updatedAt: 'agora', updatedBy: 'g1' },
    });
    expect(chamadas.batch[1].dados.movimentacoes).toHaveLength(1);
  });
  it('professora: o tratamento escolhido vai no cadastro do professor', async () => {
    await criarPessoa({}, { funcao: 'professor', nome: 'Paula', modalidadeIds: ['m'], tratamento: 'professora', vinculo: 'clt', admissao: '2026-11-26' }, { id: 'g1' }, AGORA, 0);
    expect(chamadas.batch[0].dados.tratamento).toBe('professora');
  });
  it('consultor: só a ficha', async () => {
    const form = { funcao: 'consultor', nome: 'Bruna', celular: '', email: 'b@x.com', modalidadeIds: [], vinculo: 'pj', admissao: '2026-11-24', acesso: 'convite' };
    expect(await criarPessoa({}, form, { id: 'g1' }, AGORA, 0)).toEqual({ fichaId: 'f-nova', professorId: null });
    expect(chamadas.batch.map((b) => b.caminho)).toEqual(['artifacts/acad/public/data/stronix_equipe/f-nova']);
    expect(chamadas.batch[0].dados).toMatchObject({ funcao: 'consultor', professorId: null, emailPessoal: 'b@x.com' });
  });
});

describe('readmitir', () => {
  const pessoa = { id: 'p1', ficha: { id: 'p1', status: 'desligado' }, professor: { id: 'p1' }, funcao: 'professor', nome: 'M', desligada: true };
  it('grava a readmissão e reativa o professor na mesma transação', async () => {
    Object.assign(chamadas, { existe: true, dados: { status: 'desligado' } });
    await readmitir({}, pessoa, { data: '2024-03-12', vinculo: 'clt' }, { id: 'g1', nome: 'J' }, new Date(2026, 10, 26));
    expect(chamadas.set[0].dados).toMatchObject({ status: 'ativo', vinculo: 'clt', updatedBy: 'g1' });
    // arrayUnion: a lista do banco não é reescrita com a que a tela viu.
    expect(chamadas.set[0].dados.movimentacoes.uniao).toHaveLength(1);
    expect(chamadas.set[0].dados.movimentacoes.uniao[0]).toMatchObject({ tipo: 'readmissao', data: '2024-03-12', vinculo: 'clt', registradoPor: { id: 'g1', nome: 'J' } });
    expect(chamadas.set[0].dados.createdAt).toBeUndefined();
    expect(chamadas.set[1]).toMatchObject({ caminho: 'artifacts/acad/public/data/stronix_professores/p1', dados: { ativo: true } });
    expect(chamadas.ordem).toEqual([]); // nada fora da transação
  });
  it('a segunda readmissão é recusada e não grava nada', async () => {
    Object.assign(chamadas, { existe: true, dados: { status: 'ativo' } });
    await expect(readmitir({}, pessoa, { data: '2024-03-12', vinculo: 'clt' }, { id: 'g1' })).rejects.toMatchObject({
      code: 'equipe/ja-voltou', message: 'Essa pessoa já voltou para a equipe.',
    });
    expect(chamadas.set).toEqual([]);
  });
  it('professor inativo sem ficha: a ficha nasce ativa, e não desligada', async () => {
    const semFicha = { id: 'p2', ficha: null, professor: { id: 'p2', ativo: false }, user: null, funcao: 'professor', nome: 'V', desligada: true };
    await readmitir({}, semFicha, { data: '2026-11-26', vinculo: 'pj' }, { id: 'g1' }, new Date(2026, 10, 26));
    expect(chamadas.set[0].dados).toMatchObject({ status: 'ativo', professorId: 'p2', funcao: 'professor', nome: 'V', createdAt: 'agora' });
  });
});
