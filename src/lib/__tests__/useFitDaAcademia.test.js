// @vitest-environment jsdom
// Quem assina o STRONIX Fit: a resposta serve para as fichas abertas em seguida,
// e a falha não fica guardada, senão o Tentar de novo repetiria o erro.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

vi.mock('../firebase.js', () => ({ appId: 'acad', auth: { currentUser: { getIdToken: async () => 'tok' } } }));
const { useFitDaAcademia } = await import('../../hooks/useFitDaAcademia.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root = null;
let valor;
const Probe = ({ active = true }) => { valor = useFitDaAcademia({ active }); return null; };
const montar = async (props) => { root = createRoot(document.createElement('div')); await act(async () => { root.render(h(Probe, props)); }); };
const sair = async () => { await act(async () => { root?.unmount(); }); root = null; };
afterEach(async () => { await sair(); vi.unstubAllGlobals(); });
const responde = (ok, corpo) => ({ ok, json: async () => corpo });
const LISTA = { ligada: true, casa: true, assinantes: [] };

describe('useFitDaAcademia', () => {
  it('desligado não pergunta; a falha mostra a frase, tenta de novo, e a resposta vale para a próxima tela', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(responde(false, { message: 'O STRONIX Coach não respondeu.' })).mockResolvedValue(responde(true, LISTA));
    vi.stubGlobal('fetch', fetch);
    await montar({ active: false });
    expect(fetch).not.toHaveBeenCalled();
    await sair();

    await montar();
    expect(valor).toMatchObject({ fit: null, erro: 'O STRONIX Coach não respondeu.' });
    expect(fetch.mock.calls[0]).toEqual(['/api/zap', expect.objectContaining({ body: JSON.stringify({ action: 'fit-situacao' }), headers: expect.objectContaining({ authorization: 'Bearer tok' }) })]);
    await act(async () => { valor.tentar(); });
    expect(valor).toMatchObject({ fit: LISTA, erro: '' });
    await sair();

    await montar();
    expect(valor.fit).toEqual(LISTA);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
