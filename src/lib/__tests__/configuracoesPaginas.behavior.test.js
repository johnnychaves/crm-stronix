// @vitest-environment jsdom
// As páginas das Configurações da Gestão que gravam sozinhas (Dados da
// academia, Ritmo do atendimento e Renovação) e a pergunta antes do que não tem
// volta. Seguram: a falha devolve o campo ao que era, os pedidos saem um por
// vez e trocar um dia de renovação é uma gravação só.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';

const fire = vi.hoisted(() => ({ setDoc: vi.fn(async () => {}), updateDoc: vi.fn(async () => {}) }));
const aviso = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  doc: (...p) => p.slice(1).join('/'), setDoc: fire.setDoc, updateDoc: fire.updateDoc,
  deleteField: () => 'apaga', serverTimestamp: () => 'agora',
}));
vi.mock('../firebase.js', () => ({
  appId: 'app', CONFIG_PATH: 'config', CONFIG_GENERAL_ID: 'general', USERS_PATH: 'users',
  auth: { currentUser: { getIdToken: async () => 'token' } },
}));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => aviso }));
vi.mock('../../contexts/GeneralConfigContext.jsx', () => ({
  useGeneralConfig: () => ({ slaOverdueDays: 3, renewalCheckpoints: [90, 60, 30], renewalGraceDays: 15 }),
}));

const { DadosPagina } = await import('../../views/configuracoes/paginas/DadosPagina.jsx');
const { RitmoPagina } = await import('../../views/configuracoes/paginas/RitmoPagina.jsx');
const { RenovacaoPagina } = await import('../../views/configuracoes/paginas/RenovacaoPagina.jsx');
vi.mock('../../views/settings/GymBrandingCard.jsx', () => ({ GymBrandingCard: () => null }));
const { GymProfileTab } = await import('../../views/settings/GymProfileTab.jsx');
const { useConfirmar } = await import('../../views/configuracoes/confirmar.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

let root = null;
const montar = async (el) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(el); });
};
beforeEach(() => { vi.clearAllMocks(); });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const campo = (nome) => document.querySelector(`input[aria-label="${nome}"]`);
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent === texto || b.getAttribute('aria-label') === texto);
const clicar = (el) => act(async () => { el.click(); });
const escrever = async (el, texto) => {
  await act(async () => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, texto);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => { el.blur(); });
};

describe('Dados da academia', () => {
  const PERFIL = { profile: { tradeName: 'Academia Exemplo', email: 'a@exemplo.com' }, settings: {}, responsiblePhone: '' };
  const servidor = (gravou) => {
    const pedidos = [];
    vi.stubGlobal('fetch', vi.fn(async (_url, op) => {
      if (!op.method) return { ok: true, json: async () => PERFIL };
      pedidos.push(JSON.parse(op.body));
      return { ok: gravou, json: async () => (gravou ? {} : { error: 'Não gravou.' }) };
    }));
    return pedidos;
  };

  it('grava ao sair do campo, com o perfil inteiro', async () => {
    const pedidos = servidor(true);
    await montar(h(DadosPagina));
    await escrever(campo('Nome fantasia'), 'Academia Nova');
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].action).toBe('updateProfile');
    expect(pedidos[0].profile.tradeName).toBe('Academia Nova');
    expect(pedidos[0].profile.email).toBe('a@exemplo.com');
  });

  it('a falha avisa e devolve o campo ao que era', async () => {
    servidor(false);
    await montar(h(DadosPagina));
    await escrever(campo('Nome fantasia'), 'Academia Nova');
    expect(aviso.error).toHaveBeenCalledWith('Não gravou.');
    expect(campo('Nome fantasia').value).toBe('Academia Exemplo');
  });

  it('CPF errado do responsável não é gravado', async () => {
    const pedidos = servidor(true);
    await montar(h(DadosPagina));
    await escrever(campo('CPF'), '11111111111');
    expect(pedidos).toHaveLength(0);
    expect(aviso.warning).toHaveBeenCalled();
  });
});

describe('Perfil da academia, no Stronilead', () => {
  it('sem a leitura não mostra o formulário em branco, que apagaria os dados ao salvar', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({ error: 'Fora do ar.' }) })));
    await montar(h(GymProfileTab));
    expect(document.querySelector('[role="alert"]').textContent).toContain('Não deu para ler o perfil');
    expect(document.querySelector('input')).toBeNull();
    expect(botao('Salvar perfil')).toBeUndefined();
  });
});

describe('Ritmo do atendimento', () => {
  const equipe = [
    { id: 'c', name: 'Ana', role: 'consultant', dailyVolumeTarget: 25 },
    { id: 'p', name: 'Diego', role: 'professor' },
  ];
  it('desligar o último dia de meta não grava', async () => {
    await montar(h(RitmoPagina, { db: {}, usersList: equipe, metaWeekdays: [1] }));
    await clicar([...document.querySelectorAll('button[aria-pressed="true"]')][0]);
    expect(fire.setDoc).not.toHaveBeenCalled();
    expect(aviso.warning).toHaveBeenCalled();
  });
  it('o professor não entra na lista de prospecção', async () => {
    await montar(h(RitmoPagina, { db: {}, usersList: equipe, metaWeekdays: [1, 2] }));
    expect(document.body.textContent).toContain('Ana');
    expect(document.body.textContent).not.toContain('Diego');
  });
});

describe('Lead parado', () => {
  it('fora de 1 a 30 dias não grava e diz por quê', async () => {
    await montar(h(RitmoPagina, { db: {}, usersList: [], metaWeekdays: [1] }));
    await escrever(campo('Avisar depois de, em dias'), '45');
    expect(fire.setDoc).not.toHaveBeenCalled();
    expect(aviso.warning).toHaveBeenCalledWith('Informe um número de dias entre 1 e 30.');
    expect(campo('Avisar depois de, em dias').value).toBe('3');
  });
});

describe('Renovação', () => {
  const abrir = () => montar(h(RenovacaoPagina, { db: {}, usersList: [], metaWeekdays: [1] }));
  const dias = () => [...document.querySelectorAll('input')].map((i) => i.value);

  it('trocar um dia grava a lista nova de uma vez', async () => {
    await abrir();
    expect(dias()).toEqual(['90', '60', '30']);
    await escrever(document.querySelectorAll('input')[1], '45');
    expect(fire.setDoc).toHaveBeenCalledTimes(1);
    expect([...fire.setDoc.mock.calls[0][1].renewalCheckpoints].sort((a, b) => b - a)).toEqual([90, 45, 30]);
  });
  it('dia repetido não grava e o campo volta', async () => {
    await abrir();
    await escrever(document.querySelectorAll('input')[1], '30');
    expect(fire.setDoc).not.toHaveBeenCalled();
    expect(dias()).toEqual(['90', '60', '30']);
  });
});

describe('a pergunta antes do que não tem volta', () => {
  let resposta;
  function Tela() {
    const { confirmar, pergunta } = useConfirmar();
    return h('div', null, h('button', { onClick: async () => { resposta = await confirmar({ titulo: 'Excluir?', frase: 'Some de vez.', botao: 'Excluir agora', grave: true }); } }, 'Abrir'), pergunta);
  }
  it('o botão diz sim, e Voltar e Esc dizem não', async () => {
    await montar(h(Tela));
    await clicar(botao('Abrir'));
    await clicar(botao('Excluir agora'));
    expect(resposta).toBe(true);
    await clicar(botao('Abrir'));
    await clicar(botao('Voltar'));
    expect(resposta).toBe(false);
    resposta = null;
    await clicar(botao('Abrir'));
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(resposta).toBe(false);
  });
});
