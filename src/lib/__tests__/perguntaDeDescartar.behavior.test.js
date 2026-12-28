// @vitest-environment jsdom
// "Descartar?" na ficha da Gestão: a janela dela no lugar da caixinha do
// navegador, sem perder o que foi escrito nem o foco.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { SobreDaFicha } from '../../views/ficha/SobreDaFicha.jsx';
import { RegistrarDaFicha } from '../../views/ficha/RegistrarDaFicha.jsx';
import { EMPTY_DRAFTS } from '../quickTexts.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const LEAD = { id: 'l1', name: 'Rafael Moreira', tags: ['Quer treinar à noite'], observation: 'Casamento em dezembro.' };

function Sobre({ onSave }) {
  const [edit, setEdit] = useState(null);
  return h(GeneralConfigContext.Provider, { value: { dores: [], modalities: [], professores: [] } },
    h(SobreDaFicha, { lead: LEAD, nome: 'Rafael', sources: [], usersList: [], canEdit: true, onSave, edit, setEdit }));
}
function Registrar() {
  const [mode, setMode] = useState('call');
  const [drafts, setDrafts] = useState(EMPTY_DRAFTS);
  return h(RegistrarDaFicha, {
    mode, onOpen: setMode, onClose: () => setMode('note'), drafts, onDrafts: setDrafts, firstName: 'Rafael', onSubmitText: async () => true,
  });
}

let root;
const montar = async (elemento) => {
  const caixa = document.body.appendChild(document.createElement('div'));
  root = createRoot(caixa);
  await act(async () => { root.render(elemento); });
};
// A janela só fecha no fim do primeiro act, e o Radix devolve o foco num
// setTimeout depois disso: por isso a espera vem num act à parte.
const agir = async (fn) => {
  await act(async () => { fn(); });
  await act(() => new Promise((ok) => setTimeout(ok, 20)));
};
beforeEach(() => { vi.spyOn(window, 'confirm'); });
afterEach(async () => {
  expect(window.confirm).not.toHaveBeenCalled();
  await act(async () => { root.unmount(); });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const janela = () => document.querySelector('[role="dialog"]');
const botao = (texto, onde = document.body) => [...onde.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto));
const campo = (rotulo) => [...document.querySelectorAll('section button')].find((b) => b.textContent.includes(rotulo));
const caixa = () => document.querySelector('textarea');
const digitar = (valor) => agir(() => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(caixa(), valor);
  caixa().dispatchEvent(new Event('input', { bubbles: true }));
});
const esc = (el) => agir(() => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));

describe('Sobre a pessoa', () => {
  const abrirObservacao = async () => {
    await montar(h(Sobre, { onSave: vi.fn() }));
    await agir(() => campo('Observação').click());
    await digitar('Alergia a amendoim');
  };

  it('o Esc pergunta; continuar mantém o texto e devolve o foco à caixa', async () => {
    await abrirObservacao();
    await esc(caixa());
    expect(janela().textContent).toContain('Descartar a alteração em observação?');
    await agir(() => botao('Continuar escrevendo', janela()).click());
    expect(janela()).toBeNull();
    expect(caixa().value).toBe('Alergia a amendoim');
    expect(document.activeElement).toBe(caixa());
  });

  it('o Esc na pergunta fecha só a pergunta', async () => {
    await abrirObservacao();
    await esc(caixa());
    await esc(document.activeElement);
    expect(janela()).toBeNull();
    expect(caixa().value).toBe('Alergia a amendoim');
  });

  it('Descartar fecha o editor e o foco volta ao campo', async () => {
    await abrirObservacao();
    await agir(() => botao('Cancelar').click());
    await agir(() => botao('Descartar', janela()).click());
    expect(caixa()).toBeNull();
    expect(document.activeElement).toBe(campo('Observação'));
  });

  it('trocar de campo e descartar abre o outro campo, com o foco nele', async () => {
    await abrirObservacao();
    await agir(() => campo('Etiquetas').click());
    await agir(() => botao('Descartar', janela()).click());
    expect(caixa()).toBeNull();
    expect(document.activeElement.tagName).toBe('INPUT');
  });

  it('sem mudança, não pergunta', async () => {
    await montar(h(Sobre, { onSave: vi.fn() }));
    await agir(() => campo('Observação').click());
    await agir(() => botao('Cancelar').click());
    expect(janela()).toBeNull();
    expect(caixa()).toBeNull();
  });
});

describe('Registrar', () => {
  it('Descartar pergunta; continuar mantém o texto, descartar limpa, e o foco fica na caixa', async () => {
    await montar(h(Registrar));
    await digitar('Combinou de vir na quinta');
    await agir(() => botao('Descartar').click());
    expect(janela().textContent).toContain('Descartar o texto digitado?');
    await agir(() => botao('Continuar escrevendo', janela()).click());
    expect(caixa().value).toBe('Combinou de vir na quinta');
    expect(document.activeElement).toBe(caixa());

    await agir(() => botao('Descartar').click());
    await agir(() => botao('Descartar', janela()).click());
    expect(caixa().value).toBe('');
    expect(document.activeElement).toBe(caixa());
  });
});
