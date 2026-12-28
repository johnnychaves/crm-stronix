// @vitest-environment jsdom
// As janelas da ficha da Gestão que mexem na pessoa (src/views/ficha/): reativar,
// quem indicou, excluir, cadastrar indicação e a foto. As regras são as dos hooks
// que o Stronilead também usa; aqui se confere o que cada janela pede e grava.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

const banco = vi.hoisted(() => ({ criados: [], vinculos: [], duplicado: null, falhar: false }));
vi.mock('firebase/firestore', async (original) => ({
  ...(await original()),
  collection: (_db, ...p) => p.join('/'),
  serverTimestamp: () => 'agora',
  addDoc: async (_c, d) => { if (banco.falhar) throw new Error('fora do ar'); banco.criados.push(d); return { id: `n${banco.criados.length}` }; },
}));
vi.mock('../../hooks/useDuplicateLead.js', () => ({ useDuplicateLead: () => ({ duplicate: null }), findDuplicateLeadRemote: async () => banco.duplicado }));
vi.mock('../referralsWrites.js', () => ({ commitReferralLink: async (a) => { banco.vinculos.push(a); } }));
vi.mock('../../hooks/useLeadSearch.js', () => ({ useLeadSearch: () => ({ results: [], loading: false }) }));
const { ReativarLead, QuemIndicou, NaoDaParaExcluir, ExcluirCadastro } = await import('../../views/ficha/JanelasDaPessoa.jsx');
const { IndicacaoDaFicha } = await import('../../views/ficha/IndicacaoDaFicha.jsx');
const { FotoDaFicha } = await import('../../views/ficha/FotoDaFicha.jsx');
const { ToastProvider } = await import('../../contexts/ToastContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const config = { modalities: [{ id: 'm1', name: 'Pilates' }, { id: 'm2', name: 'Funcional' }], dores: [{ id: 'd1', name: 'Emagrecer' }] };
let root = null;
async function montar(Tela, props) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  const perfil = { openProfile() {}, leadHref: (id) => `/t/ficha/${id}`, from: 'ficha' };
  await act(async () => {
    root.render(h(MemoryRouter, null, h(ToastProvider, null, h(GeneralConfigContext.Provider, { value: config },
      h(LeadProfileContext.Provider, { value: perfil }, h(Tela, props))))));
  });
}
beforeEach(() => { banco.criados = []; banco.vinculos = []; banco.duplicado = null; banco.falhar = false; });
afterEach(async () => { await act(async () => { root?.unmount(); }); document.body.innerHTML = ''; root = null; });

const texto = () => document.body.textContent;
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const clicar = async (el) => { await act(async () => { el.click(); }); };
const status = () => document.querySelector('footer [role="status"]')?.textContent;
const bloqueado = (rotulo) => botao(rotulo).getAttribute('aria-disabled') === 'true';
const campo = (nome) => [...document.querySelectorAll('label')].find((l) => l.textContent.startsWith(nome))?.control;
const escrever = async (el, valor) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('Reativar', () => {
  const funnels = [{ id: 'f1', name: 'Comercial' }, { id: 'f2', name: 'Pilates' }];
  const statuses = [
    { id: 's1', funnelId: 'f1', name: 'Novo', order: 0 }, { id: 's2', funnelId: 'f1', name: 'Contato', order: 1 },
    { id: 's3', funnelId: 'f1', name: 'Venda', order: 2 }, { id: 's4', funnelId: 'f1', name: 'Perda', order: 3 },
    { id: 's5', funnelId: 'f2', name: 'Experimental', order: 0 },
  ];
  const lead = { id: 'l9', name: 'Pedro Prado', status: 'Perda', funnelId: 'f1', lossReason: 'Preço', lostAt: new Date(2026, 8, 20) };

  it('pede a fase, sem oferecer Venda nem Perda, e devolve o funil e a fase', async () => {
    const onConfirm = vi.fn(async () => true); const onClose = vi.fn();
    await montar(ReativarLead, { lead, funnels, statuses, onConfirm, onClose });
    expect(texto()).toContain('perdido em 20/09/2026 · motivo: Preço');
    expect(botao('Venda')).toBeUndefined();
    expect(botao('Perda')).toBeUndefined();
    expect(bloqueado('Reativar')).toBe(true);
    expect(status()).toBe('Escolha a fase.');
    await clicar(botao('Contato'));
    expect(status()).toBe('Volta para Contato.');
    await clicar(botao('Reativar'));
    expect(onConfirm).toHaveBeenCalledWith({ funnelId: 'f1', targetStatus: 'Contato' });
    expect(onClose).toHaveBeenCalled();
  });

  it('trocar de funil pede a fase de novo, e a gravação que falhou deixa a janela aberta', async () => {
    const onConfirm = vi.fn(async () => false); const onClose = vi.fn();
    await montar(ReativarLead, { lead, funnels, statuses, onConfirm, onClose });
    await clicar(botao('Contato'));
    await clicar(botao('Pilates'));
    expect(bloqueado('Reativar')).toBe(true);
    await clicar(botao('Experimental'));
    await clicar(botao('Reativar'));
    expect(onConfirm).toHaveBeenCalledWith({ funnelId: 'f2', targetStatus: 'Experimental' });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Quem indicou', () => {
  const props = { db: {}, pessoa: null, onEscolher() {}, salvando: false, onFechar() {} };
  it('sem escolher ninguém não salva, e dá para tirar a indicação de hoje', async () => {
    const onSalvar = vi.fn(); const onTirar = vi.fn();
    await montar(QuemIndicou, { ...props, onSalvar, onTirar, lead: { id: 'l1', name: 'Rafael', referredById: 'c1', referredByName: 'Mariana Couto' } });
    expect(texto()).toContain('Mariana Couto');
    await clicar(botao('Salvar'));
    expect(onSalvar).not.toHaveBeenCalled();
    await clicar(botao('Tirar a indicação'));
    expect(onTirar).toHaveBeenCalledTimes(1);
  });

  it('com a pessoa escolhida, salva; sem indicação antes, não há o que tirar', async () => {
    const onSalvar = vi.fn();
    await montar(QuemIndicou, { ...props, onSalvar, onTirar() {}, pessoa: { id: 'c2', name: 'Ana Souza' }, lead: { id: 'l1', name: 'Rafael' } });
    expect(botao('Tirar a indicação')).toBeUndefined();
    await clicar(botao('Salvar'));
    expect(onSalvar).toHaveBeenCalledTimes(1);
  });
});

describe('Excluir', () => {
  it('com algo em aberto só lista o que resolver', async () => {
    const onFechar = vi.fn();
    await montar(NaoDaParaExcluir, { nome: 'Mariana', pendencias: ['2 parcelas em aberto', '1 contrato que ainda vale'], onFechar });
    expect(texto()).toContain('2 parcelas em aberto');
    expect(texto()).toContain('1 contrato que ainda vale');
    expect(botao('Excluir')).toBeUndefined();
    await clicar(botao('Entendi'));
    expect(onFechar).toHaveBeenCalled();
  });

  it('sem nada em aberto pergunta antes, e o Voltar não exclui', async () => {
    const onConfirmar = vi.fn(); const onFechar = vi.fn();
    await montar(ExcluirCadastro, { nome: 'Rafael', cliente: false, salvando: false, onConfirmar, onFechar });
    expect(texto()).toContain('Isso não tem volta.');
    expect(texto()).toContain('marcar perda');
    await clicar(botao('Voltar'));
    expect(onConfirmar).not.toHaveBeenCalled();
    await clicar(botao('Excluir'));
    expect(onConfirmar).toHaveBeenCalledTimes(1);
  });
});

describe('Cadastrar indicação', () => {
  const props = { db: {}, appUser: { id: 'u1', authUid: 'a1', name: 'Ana' }, referrer: { id: 'c1', name: 'Mariana Couto' }, referralFunnelId: 'fi', entryStageName: 'Indicado', onClose() {} };
  const preencher = async () => { await escrever(campo('Nome'), 'Juliana Prado'); await escrever(campo('WhatsApp'), '51998124410'); };

  it('diz o que falta, cadastra no funil Indicações e fica pronta para a próxima', async () => {
    const onCreated = vi.fn();
    await montar(IndicacaoDaFicha, { ...props, onCreated });
    expect(status()).toBe('Digite o nome.');
    await escrever(campo('Nome'), 'Juliana Prado');
    expect(status()).toBe('Digite o WhatsApp.');
    await escrever(campo('WhatsApp'), '51998124410');
    await clicar(botao('Pilates'));
    await clicar(botao('Cadastrar'));
    expect(banco.criados).toHaveLength(1);
    expect(banco.criados[0]).toMatchObject({ name: 'Juliana Prado', funnelId: 'fi', status: 'Indicado', consultantId: 'u1' });
    expect(banco.vinculos[0].referrer.id).toBe('c1');
    expect(onCreated).toHaveBeenCalled();
    expect(campo('Nome').value).toBe('');
    expect(document.querySelector('a[href="/t/ficha/n1"]').textContent).toContain('Ver ficha');
    expect(botao('Concluir')).toBeTruthy();
  });

  it('tocar de novo no interesse desmarca', async () => {
    await montar(IndicacaoDaFicha, props);
    await clicar(botao('Pilates'));
    expect(botao('Pilates').getAttribute('aria-pressed')).toBe('true');
    await clicar(botao('Pilates'));
    expect(botao('Pilates').getAttribute('aria-pressed')).toBe('false');
  });

  it('o número que já tem cadastro não vira lead novo', async () => {
    banco.duplicado = { id: 'x', name: 'Juliana P.' };
    await montar(IndicacaoDaFicha, props);
    await preencher();
    await clicar(botao('Cadastrar'));
    expect(banco.criados).toHaveLength(0);
    expect(campo('Nome').value).toBe('Juliana Prado');
  });

  it('a falha ao gravar guarda o que foi digitado', async () => {
    const calado = vi.spyOn(console, 'error').mockImplementation(() => {});
    banco.falhar = true;
    await montar(IndicacaoDaFicha, props);
    await preencher();
    await clicar(botao('Cadastrar'));
    expect(campo('Nome').value).toBe('Juliana Prado');
    expect(botao('Concluir')).toBeUndefined();
    calado.mockRestore();
  });
});

describe('Foto', () => {
  it('sem foto não oferece tirar, e fechada não desenha nada', async () => {
    await montar(FotoDaFicha, { open: true, onClose() {}, onPicked() {}, onRemove: null });
    expect(texto()).toContain('Escolher foto');
    expect(texto()).not.toContain('Tirar a foto');
    await act(async () => { root.unmount(); });
    await montar(FotoDaFicha, { open: false, onClose() {}, onPicked() {} });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('tirar a foto chama a remoção e fecha', async () => {
    const onRemove = vi.fn(); const onClose = vi.fn();
    await montar(FotoDaFicha, { open: true, onClose, onPicked() {}, onRemove });
    await clicar([...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tirar a foto')));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
