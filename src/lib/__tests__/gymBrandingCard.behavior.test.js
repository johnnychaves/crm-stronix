// @vitest-environment jsdom
// "Identidade visual" do Perfil da academia (jsdom): o envio do logo com prévia, trocar
// e remover, a cor de destaque, o aviso de formato e de tamanho, e o que o Salvar manda
// ao servidor e apaga no Storage.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const T = 'stronix';
const urlDe = (path) => `https://firebasestorage.googleapis.com/v0/b/b/o/${encodeURIComponent(path)}?alt=media&token=t`;
const LOGO_ANTIGO = urlDe(`tenants/${T}/logo/escuro-antigo.png`);
const LOGO_NOVO = urlDe(`tenants/${T}/logo/escuro-novo.png`);

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => toast }));
vi.mock('../firebase.js', () => ({
  auth: { currentUser: { getIdToken: async () => 'tok' } },
  appId: 'stronix',
  storage: {},
}));
const logo = vi.hoisted(() => ({ process: vi.fn(), upload: vi.fn(), remove: vi.fn() }));
vi.mock('../gymLogo.js', async (importOriginal) => ({
  ...(await importOriginal()),
  processLogoBlob: logo.process,
  uploadGymLogo: logo.upload,
  deleteGymLogo: logo.remove,
}));

const { GymBrandingCard } = await import('../../views/settings/GymBrandingCard.jsx');

let root = null;
let fetchMock;
async function montar(props = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(GymBrandingCard, { name: 'Vila Fit', ...props })); });
}
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:previa');
  URL.revokeObjectURL = vi.fn();
  logo.process.mockReset().mockResolvedValue({ size: 10, type: 'image/png' });
  logo.upload.mockReset().mockResolvedValue({ url: LOGO_NOVO, path: `tenants/${T}/logo/escuro-novo.png` });
  logo.remove.mockReset().mockResolvedValue(undefined);
  toast.success.mockReset(); toast.error.mockReset();
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
  globalThis.fetch = fetchMock;
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  document.body.innerHTML = '';
  root = null;
});

const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const salvar = () => botao('Salvar identidade visual');
const arquivos = () => [...document.querySelectorAll('input[type="file"]')];
const clicar = async (el) => { await act(async () => { el.click(); }); };
const escolher = async (input, file) => {
  await act(async () => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
};
const digitar = async (el, valor) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const png = (extra = {}) => ({ type: 'image/png', size: 2000, name: 'logo.png', ...extra });
const corpoEnviado = () => JSON.parse(fetchMock.mock.calls[0][1].body);
const mensagens = () => [...document.querySelectorAll('[role="status"]')].map((p) => p.textContent.trim()).filter(Boolean);

describe('Identidade visual', () => {
  it('abre com o logo e a cor que a academia já tem, e o Salvar desligado', async () => {
    await montar({ initial: { logoFundoEscuroUrl: LOGO_ANTIGO, accentColor: '#EA5636' } });
    expect(document.querySelector(`img[src="${LOGO_ANTIGO}"]`).alt).toBe('Logo para fundo escuro');
    expect(document.querySelector('input[aria-label="Cor em hexadecimal"]').value).toBe('#EA5636');
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
    expect(botao('Trocar logo')).toBeTruthy();
    expect(botao('Enviar logo')).toBeTruthy();   // o espaço claro está vazio
  });

  it('só o texto do botão avisa o formato e o tamanho, antes do envio', async () => {
    await montar();
    expect(document.body.textContent).toContain('PNG ou WebP, até 5 MB.');
  });

  it('recusa SVG e arquivo grande com o motivo, sem mexer na prévia', async () => {
    await montar();
    await escolher(arquivos()[0], png({ type: 'image/svg+xml' }));
    expect(mensagens()).toContain('Use um arquivo PNG ou WebP.');
    await escolher(arquivos()[0], png({ size: 6 * 1024 * 1024 }));
    expect(mensagens()).toContain('O arquivo passa de 5 MB. Use um logo menor.');
    expect(logo.process).not.toHaveBeenCalled();
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
  });

  it('um logo pesado demais mostra o aviso do envio e não liga o Salvar', async () => {
    logo.process.mockRejectedValue(new Error('O logo ficou pesado demais. Use um arquivo mais simples.'));
    await montar();
    await escolher(arquivos()[0], png());
    expect(mensagens()).toContain('O logo ficou pesado demais. Use um arquivo mais simples.');
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
  });

  it('o logo escolhido aparece no espaço e na prévia, e liga o Salvar', async () => {
    await montar();
    await escolher(arquivos()[0], png());
    expect(document.querySelector('img[alt="Logo para fundo escuro"]').getAttribute('src')).toBe('blob:previa');
    expect(document.querySelector('[aria-hidden="true"] img').getAttribute('src')).toBe('blob:previa');
    expect(salvar().getAttribute('aria-disabled')).toBeNull();
    expect(botao('Descartar o novo')).toBeTruthy();
  });

  it('sem logo, a prévia mostra o nome da academia', async () => {
    await montar();
    expect(document.querySelector('[aria-hidden="true"] b').textContent).toBe('Vila Fit');
  });

  it('salvar sobe o arquivo, manda só o que mudou, apaga o antigo e avisa', async () => {
    await montar({ initial: { logoFundoEscuroUrl: LOGO_ANTIGO } });
    await escolher(arquivos()[0], png());
    await clicar(salvar());
    expect(logo.upload).toHaveBeenCalledWith({}, T, 'dark', expect.anything());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/asaas');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    expect(corpoEnviado()).toEqual({ action: 'updateBranding', logoFundoEscuroUrl: LOGO_NOVO });
    expect(logo.remove).toHaveBeenCalledWith({}, LOGO_ANTIGO, T);
    expect(mensagens()).toContain('Identidade visual salva.');
    expect(toast.success).toHaveBeenCalled();
    expect(document.querySelector(`img[src="${LOGO_NOVO}"]`)).toBeTruthy();
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
  });

  it('se o servidor recusar, mostra o motivo e apaga o arquivo que acabou de subir', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: 'O logo precisa ser enviado pela tela do Perfil da academia.' }) });
    await montar();
    await escolher(arquivos()[0], png());
    await clicar(salvar());
    expect(mensagens()).toContain('O logo precisa ser enviado pela tela do Perfil da academia.');
    expect(logo.remove).toHaveBeenCalledWith({}, LOGO_NOVO, T);
    expect(logo.remove).not.toHaveBeenCalledWith({}, LOGO_ANTIGO, T);
    expect(toast.error).toHaveBeenCalled();
    expect(salvar().getAttribute('aria-disabled')).toBeNull();   // ainda dá para tentar de novo
  });

  it('sem permissão no Storage, diz que não deu para enviar e não grava no servidor', async () => {
    logo.upload.mockRejectedValue(Object.assign(new Error('x'), { code: 'storage/unauthorized' }));
    await montar();
    await escolher(arquivos()[0], png());
    await clicar(salvar());
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mensagens()).toContain('Não foi possível enviar o logo agora. Se continuar, fale com o suporte.');
  });

  it('remover o logo salvo manda vazio, e o espaço vazio não tem o que remover', async () => {
    await montar({ initial: { logoFundoEscuroUrl: LOGO_ANTIGO } });
    const removers = [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Remover');
    expect(removers[0].disabled).toBe(false);
    expect(removers[1].disabled).toBe(true);      // o logo claro está vazio
    await clicar(removers[0]);
    expect(document.querySelector('[aria-hidden="true"] b')).toBeTruthy();   // a prévia volta ao nome
    await clicar(salvar());
    expect(corpoEnviado()).toEqual({ action: 'updateBranding', logoFundoEscuroUrl: '' });
    expect(logo.remove).toHaveBeenCalledWith({}, LOGO_ANTIGO, T);
  });

  it('descartar o logo novo volta ao salvo e não deixa nada para salvar', async () => {
    await montar({ initial: { logoFundoEscuroUrl: LOGO_ANTIGO } });
    await escolher(arquivos()[0], png());
    await clicar(botao('Descartar o novo'));
    expect(document.querySelector(`img[src="${LOGO_ANTIGO}"]`)).toBeTruthy();
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:previa');
  });

  it('o logo claro vai no campo próprio', async () => {
    await montar();
    await escolher(arquivos()[1], png());
    logo.upload.mockResolvedValue({ url: urlDe(`tenants/${T}/logo/claro-novo.png`), path: 'x' });
    await clicar(salvar());
    expect(logo.upload).toHaveBeenCalledWith({}, T, 'light', expect.anything());
    expect(corpoEnviado()).toEqual({ action: 'updateBranding', logoUrl: urlDe(`tenants/${T}/logo/claro-novo.png`) });
  });
});

describe('Cor de destaque', () => {
  const campoHex = () => document.querySelector('input[aria-label="Cor em hexadecimal"]');

  it('uma cor pronta liga o Salvar, mostra o texto do botão e vai no pedido', async () => {
    await montar();
    await clicar(document.querySelector('button[aria-label="Laranja"]'));
    expect(campoHex().value).toBe('#EA5636');
    expect(document.querySelector('button[aria-label="Laranja"]').getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).toContain('Texto do botão: branco');
    await clicar(salvar());
    expect(corpoEnviado()).toEqual({ action: 'updateBranding', accentColor: '#EA5636' });
    expect(logo.upload).not.toHaveBeenCalled();
  });

  it('uma cor clara pede texto escuro no botão', async () => {
    await montar();
    await clicar(document.querySelector('button[aria-label="Amarelo"]'));
    expect(document.body.textContent).toContain('Texto do botão: escuro');
  });

  it('cor digitada fora do formato mostra o aviso e segura o Salvar', async () => {
    await montar();
    await digitar(campoHex(), '#12');
    expect(campoHex().getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById('gym-branding-hex').textContent).toBe('Use o formato #RRGGBB, como #EA5636.');
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
    await clicar(salvar());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('digitar sem o # também vale, e vira maiúscula', async () => {
    await montar();
    await digitar(campoHex(), 'ea5636');
    expect(campoHex().value).toBe('EA5636');
    expect(salvar().getAttribute('aria-disabled')).toBeNull();
    await clicar(salvar());
    expect(corpoEnviado().accentColor).toBe('#EA5636');
  });

  it('"Voltar ao padrão" limpa a cor salva e manda vazio', async () => {
    await montar({ initial: { accentColor: '#7C3AED' } });
    expect(document.body.textContent).toContain('Texto do botão: branco');
    await clicar(botao('Voltar ao padrão'));
    expect(campoHex().value).toBe('');
    expect(document.body.textContent).toContain('Sem cor, vale o azul do Stronilead.');
    await clicar(salvar());
    expect(corpoEnviado()).toEqual({ action: 'updateBranding', accentColor: '' });
  });

  it('o Salvar não usa o atributo disabled, para o foco não se perder', async () => {
    await montar();
    expect(salvar().disabled).toBe(false);
    expect(salvar().getAttribute('aria-disabled')).toBe('true');
  });
});
