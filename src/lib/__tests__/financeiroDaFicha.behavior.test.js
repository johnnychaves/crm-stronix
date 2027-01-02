// @vitest-environment jsdom
// A aba Financeiro da ficha na STRONIX Gestão: recebido, em aberto e vencido
// em cor e texto (Johnny, 27/12/2026), as duas listas, as ações de cada
// parcela pelas permissões de sempre e o foco de volta à linha.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { linhaDaParcela, listasDaAba, totaisPorCor } from '../financeiro/abaDaFicha.js';

vi.mock('../financeiro/titulosWrites.js', () => ({
  receberTitulos: vi.fn(), desfazerRecebimento: vi.fn(), cancelarTitulo: vi.fn(), trocarVencimento: vi.fn(), renegociar: vi.fn(), lancarCobranca: vi.fn(), completarCartao: vi.fn(),
}));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn(async () => null) }));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
const { FinanceiroDaFicha } = await import('../../views/ficha/FinanceiroDaFicha.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const HOJE = '2026-11-29';
const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const base = { contratoId: 'k1', valorCentavos: 10000, status: 'aberto' };
const paga = { ...base, id: 'paga', ordem: 0, rotulo: '1 de 4', vencimento: '2026-10-10', status: 'pago', recebimento: { valorCentavos: 10000, forma: 'Pix', data: '2026-10-09', porNome: 'Bia' } };
const vencida = { ...base, id: 'vencida', ordem: 1, rotulo: '2 de 4', vencimento: '2026-11-10' };
const aberta = { ...base, id: 'aberta', ordem: 2, rotulo: '3 de 4', vencimento: '2026-12-10' };
const cancelada = { ...base, id: 'cancelada', ordem: 3, rotulo: '4 de 4', vencimento: '2027-01-10', status: 'cancelado', cancelamento: { motivo: 'Lançada por engano' } };
const avulsa = { ...base, id: 'avulsa', contratoId: null, ordem: 0, rotulo: 'Avulsa', descricao: 'Camiseta', vencimento: '2026-12-05' };
const todas = [aberta, paga, cancelada, vencida];

describe('contas da aba', () => {
  it('o em aberto não conta o vencido', () => {
    const t = totaisPorCor(todas, HOJE);
    expect([t.recebido, t.aberto, t.vencido].map((x) => [x.centavos, x.qtd])).toEqual([[10000, 1], [10000, 1], [10000, 1]]);
  });
  it('o que falta vem do vencimento mais antigo para o mais novo, e a cancelada fica à parte', () => {
    const l = listasDaAba(todas, HOJE);
    expect(l.falta.map((t) => t.id)).toEqual(['vencida', 'aberta']);
    expect(l.recebidas.map((t) => t.id)).toEqual(['paga']);
    expect(l.canceladas.map((t) => t.id)).toEqual(['cancelada']);
  });
  it('a linha diz o dia que interessa', () => {
    expect(linhaDaParcela(vencida, HOJE)).toEqual({ titulo: 'Venceu em 10/11/2026', nota: '2 de 4 · há 19 dias' });
    expect(linhaDaParcela({ ...aberta, vencimento: HOJE }, HOJE, { contrato: 'Flow' })).toEqual({ titulo: 'Vence hoje', nota: '3 de 4 · Flow' });
    expect(linhaDaParcela(paga, HOJE).titulo).toBe('Paga em 09/10/2026');
  });
});

let root = null;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const gestor = { id: 'g1', authUid: 'g1', name: 'Johnny', role: 'admin' };
const consultor = { id: 'c1', authUid: 'c1', name: 'Bia', role: 'consultant' };
async function montar(props = {}) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  root = createRoot(el);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(FinanceiroDaFicha, {
      titulos: todas, contratos: [{ id: 'k1', planName: 'Flow', value: 400 }], db: {}, lead: { id: 'l1', name: 'Mariana' }, firstName: 'Mariana', appUser: gestor, agora: AGORA, ...props,
    })));
  });
  return el;
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});
const linha = (id) => document.querySelector(`[data-acao-titulo="${id}"]`)?.closest('li');
const abrirMenu = async (gatilho) => {
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};
const itens = () => [...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent.trim());
const texto = (el) => el.textContent.replace(/\s+/g, ' ');

describe('a aba', () => {
  it('cada parcela tem a cor e o nome da situação', async () => {
    await montar();
    const cor = (id) => [linha(id).dataset.assunto, linha(id).querySelector('span.w-24').textContent];
    expect(cor('paga')).toEqual(['tranquilo', 'Recebida']);
    expect(cor('aberta')).toEqual(['atencao', 'Em aberto']);
    expect(cor('vencida')).toEqual(['grave', 'Vencida']);
    expect(cor('cancelada')).toEqual(['neutro', 'Cancelada']);
  });

  it('o gestor tem o Cancelar parcela, e o consultor não', async () => {
    await montar();
    await abrirMenu(linha('vencida').querySelector('[aria-haspopup="menu"]'));
    expect(itens()).toEqual(['Trocar vencimento', 'Renegociar', 'Cancelar parcela']);
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar({ appUser: consultor });
    await abrirMenu(linha('vencida').querySelector('[aria-haspopup="menu"]'));
    expect(itens()).toEqual(['Trocar vencimento', 'Renegociar']);
  });

  it('a avulsa não tem Renegociar, e o nome do plano aparece quando há duas origens', async () => {
    await montar({ titulos: [aberta, avulsa] });
    expect(texto(linha('aberta'))).toContain('3 de 4 · Flow');
    expect(texto(linha('avulsa'))).toContain('Camiseta · Sem contrato');
    await abrirMenu(linha('avulsa').querySelector('[aria-haspopup="menu"]'));
    expect(itens()).not.toContain('Renegociar');
  });

  it('o Receber abre a janela da parcela, e ao fechar o foco volta à linha', async () => {
    await montar();
    await act(async () => { [...linha('vencida').querySelectorAll('button')].find((b) => /^Receber/.test(b.textContent)).click(); });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(linha('vencida').contains(document.activeElement)).toBe(true);
  });

  it('as vencidas aparecem todas, e as em aberto passam de 3 só no Mostrar', async () => {
    const mais = Array.from({ length: 6 }, (_, i) => ({ ...aberta, id: `a${i}`, vencimento: `2027-0${i + 1}-10` }));
    const el = await montar({ titulos: [vencida, ...mais] });
    expect(el.querySelectorAll('#ficha-falta, [data-lista="ficha-falta"] li')).toHaveLength(5);
    await act(async () => { [...el.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Mostrar as 7').click(); });
    expect(el.querySelectorAll('[data-lista="ficha-falta"] li')).toHaveLength(7);
  });

  it('a leitura que falhou diz isso, e a que não chegou também', async () => {
    expect(texto(await montar({ erro: true, titulos: null }))).toContain('Não deu para ler as parcelas');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    expect(texto(await montar({ titulos: null }))).toContain('Carregando as parcelas');
  });
});
