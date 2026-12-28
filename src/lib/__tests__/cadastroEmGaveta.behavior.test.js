// @vitest-environment jsdom
// O Editar cadastro da STRONIX Gestão: um Salvar para tudo, que grava só as
// seções em que a pessoa mexeu, e nunca joga fora o que foi digitado sem perguntar.
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ repetido: null, warning: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('../firebase.js', () => ({}));
vi.mock('../../contexts/ToastContext.jsx', () => ({ useToast: () => ({ warning: m.warning, success: m.success, error: m.error }) }));
vi.mock('../../hooks/useDuplicateLead.js', () => ({
  useDuplicateLead: () => ({ duplicate: null }),
  findDuplicateLeadRemote: vi.fn(async () => m.repetido),
}));
vi.mock('../../hooks/useGuardianMatches.js', () => ({ useGuardianMatches: () => ({ owner: null, wards: [] }) }));
vi.mock('../../components/profile/GuardianLink.jsx', () => ({
  GuardianNameField: ({ name, onName, renderInput }) => renderInput({ value: name, onChange: (e) => onName(e.target.value) }),
}));

import { configDoCadastro, SUGESTAO } from '../cadastroObrigatorio.js';
import { buildSectionPatch } from '../cadastroSections.js';
import { CadastroEmGaveta } from '../../views/ficha/CadastroEmGaveta.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const lead = { id: 'l1', name: 'Marina Alves', whatsapp: '51999990001', profession: 'Dentista', address: { city: 'Porto Alegre' } };
let root; let caixa; let onSave; let onFechar;

const campo = (nome) => document.querySelector(`[name="${nome}"]`);
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const digitar = (nome, valor) => act(async () => {
  const el = campo(nome);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, valor);
  el.dispatchEvent(new Event('input', { bubbles: true }));
});
const clicar = (texto) => act(async () => { botao(texto).click(); });
const abrir = (props = {}) => act(async () => {
  root.render(React.createElement(MemoryRouter, null, React.createElement(CadastroEmGaveta, { aberta: true, onFechar, lead, db: {}, request: null, onSave, ...props })));
});

beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  m.repetido = null;
  [m.warning, m.success, m.error].forEach((f) => f.mockClear());
  onSave = vi.fn(async () => true);
  onFechar = vi.fn();
  caixa = document.body.appendChild(document.createElement('div'));
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

describe('Editar cadastro em gaveta', () => {
  it('grava só a seção mexida, só com as chaves dela, e avisa uma vez', async () => {
    await abrir();
    await digitar('city', 'Canoas');
    await clicar('Salvar');
    expect(onSave).toHaveBeenCalledTimes(1);
    const [secao, valores, opcoes] = onSave.mock.calls[0];
    expect(secao).toBe('endereco');
    expect(valores.city).toBe('Canoas');
    expect(valores).not.toHaveProperty('name');
    expect(valores).not.toHaveProperty('profession');
    expect(opcoes).toEqual({ avisa: false });
    expect(m.success).toHaveBeenCalledTimes(1);
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  it('duas seções mexidas são duas gravações e um aviso só', async () => {
    await abrir();
    await digitar('city', 'Canoas');
    await digitar('profession', 'Médica');
    await clicar('Salvar');
    expect(onSave.mock.calls.map((c) => c[0]).sort()).toEqual(['endereco', 'pessoais']);
    expect(m.success).toHaveBeenCalledTimes(1);
  });

  it('a seção que falha não regrava a que já entrou', async () => {
    onSave = vi.fn().mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('sem rede')).mockResolvedValue(true);
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    await abrir();
    await digitar('city', 'Canoas');
    await digitar('profession', 'Médica');
    await clicar('Salvar');
    expect(m.error).toHaveBeenCalled();
    expect(onFechar).not.toHaveBeenCalled();
    await clicar('Salvar');
    expect(onSave).toHaveBeenCalledTimes(3);
    expect(onSave.mock.calls[2][0]).toBe(onSave.mock.calls[1][0]);
    expect(onFechar).toHaveBeenCalledTimes(1);
  });

  it('o WhatsApp de outro lead não grava nada e leva o cursor ao número', async () => {
    m.repetido = { name: 'Outro Lead', consultantName: 'Bia' };
    await abrir();
    await digitar('whatsapp', '51988887777');
    await digitar('city', 'Canoas');
    await clicar('Salvar');
    expect(onSave).not.toHaveBeenCalled();
    expect(m.warning.mock.calls[0][0]).toContain('Outro Lead');
    expect(document.activeElement).toBe(campo('whatsapp'));
    expect(campo('city').value).toBe('Canoas');
  });

  it('nome vazio não grava', async () => {
    await abrir();
    await digitar('name', '');
    await clicar('Salvar');
    expect(onSave).not.toHaveBeenCalled();
    expect(m.warning).toHaveBeenCalled();
  });

  it('fechar com algo digitado pergunta antes; sem nada, fecha direto', async () => {
    await abrir();
    await clicar('Cancelar');
    expect(onFechar).toHaveBeenCalledTimes(1);
    onFechar.mockClear();
    await digitar('city', 'Canoas');
    await act(async () => { document.querySelector('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(onFechar).not.toHaveBeenCalled();
    await clicar('Continuar editando');
    expect(campo('city').value).toBe('Canoas');
    await clicar('Cancelar');
    await clicar('Descartar');
    expect(onFechar).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('abre com o cursor no campo pedido', async () => {
    await abrir({ request: { sectionId: 'identidade', field: 'birthDate', at: 1 } });
    expect(document.activeElement).toBe(campo('birthDate'));
  });

  it('ligar Menor de idade mostra o responsável', async () => {
    await abrir();
    expect(campo('guardianPhone')).toBeNull();
    await act(async () => { document.querySelector('[role="switch"]').click(); });
    expect(campo('guardianPhone')).not.toBeNull();
  });
});

// O Cadastro obrigatório das Configurações: a ficha só diz o que falta, nunca trava.
describe('rotina de treino e o que falta do obrigatório', () => {
  const aviso = () => document.querySelector('[data-slot="obrigatorios-que-faltam"]');
  const catalogos = { origem: ['Instagram'], objetivo: ['Emagrecer'], modalidade: ['Pilates'], professor: [{ id: 'p1' }] };
  const obrigatorio = { config: configDoCadastro(SUGESTAO), quem: 'cliente', hoje: '2026-12-27', catalogos };
  const escolher = (nome, valor) => act(async () => {
    const el = campo(nome);
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, valor);
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });

  it('a rotina se edita e grava só os campos dela', async () => {
    await abrir();
    await escolher('melhorHorario', 'noite');
    await escolher('diasSemana', '3');
    await clicar('Salvar');
    expect(onSave).toHaveBeenCalledTimes(1);
    const [secao, valores] = onSave.mock.calls[0];
    expect([secao, valores]).toEqual(['rotina', { melhorHorario: 'noite', diasSemana: '3' }]);
    expect(buildSectionPatch('rotina', valores, lead)).toEqual({ melhorHorario: 'noite', diasSemana: 3 });
  });

  it('diz o que falta e onde se preenche, e o aviso anda com o que se escolhe', async () => {
    const quase = { ...lead, email: 'marina@exemplo.com', birthDate: new Date('1995-05-10T00:00:00'), cpf: '529.982.247-25', sexo: 'Feminino', dor: 'Emagrecer', modalidade: 'Pilates', professorId: 'p1', melhorHorario: 'noite',
      address: { cep: '90000-000', street: 'Rua A', number: '10', neighborhood: 'Centro', city: 'Porto Alegre' }, emergencyContact: { name: 'Ana', phone: '51988880000', relationship: 'Mãe' } };
    await abrir({ lead: quase, obrigatorio });
    expect(aviso().textContent).toBe('Faltam os obrigatórios: Origem e dias por semana. Origem se preenche no Contexto comercial, na Linha do tempo.');
    await escolher('diasSemana', '3');
    expect(aviso().textContent).toContain('Falta o obrigatório: Origem.');
  });

  it('sem campo marcado, ou sem a configuração, não avisa', async () => {
    await abrir({ obrigatorio: { ...obrigatorio, config: configDoCadastro(null) } });
    expect(aviso()).toBeNull();
    await abrir({ obrigatorio: null });
    expect(aviso()).toBeNull();
  });
});
