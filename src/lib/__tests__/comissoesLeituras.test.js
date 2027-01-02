// @vitest-environment jsdom
// Bugs do code review das Comissões (26/12/2026): a leitura que falhava virava
// lista vazia, e o mês fechava com a conta errada. Aqui, cada leitura diz que
// falhou, e a pessoa que saiu da equipe não perde o nome nem o login.
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const m = vi.hoisted(() => ({ ouvintes: [] }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ caminho: p.join('/') }),
  doc: (_db, ...p) => ({ caminho: p.join('/') }),
  onSnapshot: (alvo, ok, falhou) => { m.ouvintes.push({ caminho: alvo.caminho, ok, falhou }); return () => {}; },
}));
vi.mock('../firebase.js', () => ({ appId: 'app', COMISSAO_FECHAMENTOS_PATH: 'stronix_comissao_fechamentos' }));
const { usePessoasFechadas } = await import('../../hooks/usePessoasFechadas.js');
const { useFechamentoDoMes } = await import('../../hooks/useFechamentoDoMes.js');
const { equipeComQuemSaiu, pessoasDoFechamento, pessoaFechada, fichaDoExtrato } = await import('../comissoes/fechamento.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const db = {};
let root = null;
let valor;
async function ler(usar) {
  m.ouvintes = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Probe = () => { valor = usar(); return null; };
  root = createRoot(document.createElement('div'));
  await act(async () => { root.render(h(Probe)); });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; vi.restoreAllMocks(); });
const lista = (...docs) => ({ docs: docs.map((d) => ({ id: d.userId, data: () => d })) });

describe('usePessoasFechadas', () => {
  const MESES = ['2026-09', '2026-10'];

  it('junta os meses, e um mês que falhou deixa a leitura inteira sem valor', async () => {
    await ler(() => usePessoasFechadas({ db, meses: MESES }));
    expect(valor).toBeNull();
    await act(async () => { m.ouvintes[0].ok(lista({ userId: 'ana', mes: '2026-09', status: 'fechado' })); });
    expect(valor).toBeNull();
    await act(async () => { m.ouvintes[1].ok(lista({ userId: 'ana', mes: '2026-10', status: 'fechado' })); });
    expect(valor.map((p) => p.mes)).toEqual(MESES);
    await act(async () => { m.ouvintes[1].falhou(new Error('permission-denied')); });
    expect(valor).toBeUndefined();
  });
});

describe('useFechamentoDoMes', () => {
  it('a falha não diz que o mês está aberto', async () => {
    await ler(() => useFechamentoDoMes({ db, mes: '2026-11' }));
    await act(async () => { m.ouvintes.forEach((o) => o.falhou(new Error('unavailable'))); });
    expect(valor).toMatchObject({ carregado: false, erro: true });
  });

  it('o mês que nunca fechou está aberto, sem erro', async () => {
    await ler(() => useFechamentoDoMes({ db, mes: '2026-11' }));
    await act(async () => { m.ouvintes[0].ok({ exists: () => false }); m.ouvintes[1].ok(lista()); });
    expect(valor).toMatchObject({ fechamento: null, pessoas: [], carregado: true, erro: false });
  });
});

describe('quem saiu da equipe', () => {
  it('fecha de novo com o nome e o login do fechamento anterior', () => {
    const existentes = [pessoaFechada('zeca', { userId: 'zeca', nome: 'Zeca Dias', authUid: 'uid-zeca', status: 'reaberto' })];
    expect(pessoasDoFechamento({ resultado: { pessoas: [] }, existentes, usersList: [] })).toMatchObject([{ nome: 'Zeca Dias', authUid: 'uid-zeca', pessoa: { userId: 'zeca', total: 0 } }]);
  });

  it('o contrato só completa quem não tem cadastro', () => {
    const equipe = equipeComQuemSaiu([{ id: 'ana', name: 'Ana Souza', authUid: 'uid-ana' }], [
      { consultantId: 'ana', consultantName: 'Ana antiga' },
      { consultantId: 'zeca', consultantName: 'Zeca Dias', consultantAuthUid: 'uid-zeca' },
      { consultantId: null, consultantName: null },
    ]);
    expect(equipe).toEqual([{ id: 'ana', name: 'Ana Souza', authUid: 'uid-ana' }, { id: 'zeca', name: 'Zeca Dias', authUid: 'uid-zeca' }]);
  });
});

it('o extrato sai no nome da STRONIX Gestão', () => {
  const ficha = fichaDoExtrato({ pessoa: pessoaFechada('ana', { nome: 'Ana' }), mes: '2026-11', fechamento: null, academy: 'STRONIX', author: 'Johnny', at: new Date(2026, 11, 2) });
  expect(JSON.stringify(ficha)).toContain('STRONIX Gestão');
});

it('o App diz às Configurações se os contratos chegaram, e elas passam às Metas e às Comissões', () => {
  const fonte = (arquivo) => readFileSync(`${process.cwd()}/src/${arquivo}`, 'utf8');
  const trecho = (texto, tag) => texto.slice(texto.indexOf(`<${tag}`)).split('/>')[0];
  expect(trecho(fonte('App.jsx'), 'Configuracoes')).toContain('contratosEstado={contratosEstado}');
  const config = fonte('views/configuracoes/ConteudoDaPagina.jsx');
  ['MetasSection', 'ComissoesSection'].forEach((tag) => expect(trecho(config, tag)).toContain('contratosEstado={contratosEstado}'));
});
