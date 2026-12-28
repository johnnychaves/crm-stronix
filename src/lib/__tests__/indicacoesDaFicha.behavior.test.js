// @vitest-environment jsdom
// A aba Indicações da ficha da Gestão e o aviso da aba Frequência.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { hrefFor } from '../routes.js';

vi.mock('../firebase.js', () => ({ appId: 'acad', db: {}, auth: {}, storage: {} }));
const { IndicacoesDaFicha } = await import('../../views/ficha/IndicacoesDaFicha.jsx');
const { avisoDaFrequencia } = await import('../fichaTopo.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const profile = { openProfile: () => {}, leadHref: (leadId) => hrefFor('acad', 'ficha', { leadId }), from: null };
const ALUNA = {
  id: 'a1', name: 'Bia', status: 'Venda', lifecycleStage: 'cliente', currentContractId: 'c1', currentContractStatus: 'ativo', currentPlanName: 'Move',
  currentContractStartsAt: new Date(2026, 0, 10), currentContractEndsAt: new Date(2099, 0, 10), referredAt: new Date(2026, 10, 3), convertedAt: new Date(2026, 10, 9),
};
let root = null;
async function montar(props) {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: profile }, h(GeneralConfigContext.Provider, { value: { contractThresholdDays: 30 } },
      h(IndicacoesDaFicha, { lead: {}, items: [], loading: false, ...props })))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; });

describe('Indicações na ficha da Gestão', () => {
  it('mostra quem indicou, a conta e cada pessoa com a situação de agora', async () => {
    await montar({
      lead: { referredById: 'r1', referredByName: 'Rui Prado' },
      items: [ALUNA, { id: 'p1', name: '', status: 'Perda', createdAt: new Date(2026, 9, 1) }, { id: 'n1', name: 'Caio', status: 'Novo' }],
    });
    const texto = document.body.textContent;
    expect(texto).toContain('3 pessoas indicadas');
    expect(texto).toContain('1 virou aluno, 1 em andamento, 1 perdida');
    expect(texto).toContain('Indicado em 03/11/2026 · Move desde 09/11/2026');
    expect(texto).toContain('Sem nome');
    expect([...document.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/acad/ficha/r1', '/acad/ficha/a1', '/acad/ficha/p1', '/acad/ficha/n1']);
    expect([...document.querySelectorAll('li [data-assunto]')].map((e) => e.textContent)).toEqual(['Ativo', 'Perdido', 'Lead']);
  });

  it('sem indicação, só convida quem pode indicar', async () => {
    const onAdd = vi.fn();
    await montar({ onAdd });
    expect(document.body.textContent).toContain('Mande o link');
    await act(async () => { document.querySelector('button').click(); });
    expect(onAdd).toHaveBeenCalled();
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ canRefer: false });
    expect(document.querySelector('button')).toBeNull();
    expect(document.body.textContent).not.toContain('Mande o link');
  });

  it('enquanto a lista não chegou, não diz que está vazia', async () => {
    await montar({ items: null, loading: true });
    expect(document.body.textContent).toBe('Carregando indicações…');
  });
});

describe('o aviso da aba Frequência', () => {
  it('a falta vem antes do risco, e só alto e médio avisam', () => {
    expect(avisoDaFrequencia({ dias: 1, urgente: true }, { nivel: 'alto' })).toEqual({ assunto: 'grave', texto: 'sem vir há 1 dia' });
    expect(avisoDaFrequencia({ dias: null, urgente: false }, null)).toEqual({ assunto: 'grave', texto: 'sem vir' });
    expect(avisoDaFrequencia(null, { nivel: 'medio' })).toEqual({ assunto: 'atencao', texto: 'risco médio de abandono' });
    expect(avisoDaFrequencia(null, { nivel: 'nenhum' })).toBeNull();
  });
});
