// @vitest-environment jsdom
// A gaveta de lançar contrato (Stronix 2.0), passos Plano e Início: abre sem plano à
// vista, o campo de busca é um combobox, o passo feito vira linha com Editar, o
// Início tem as mesmas opções e recusas do ContractModal, e fechar com plano escolhido
// pede confirmação. A gaveta é montada de verdade em jsdom (o Sheet vai para um portal).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const planos = [
  { id: 'p1', name: 'Musculação Trimestral', value: 510, durationMonths: 3, active: true, order: 1 },
  { id: 'p2', name: 'Musculação Semestral', value: 960, durationMonths: 6, active: true, order: 2 },
  { id: 'p3', name: 'Pilates Trimestral', value: 990, durationMonths: 3, active: true, order: 3 },
  { id: 'p4', name: 'Pilates Mensal', value: 349, durationMonths: 1, active: true, order: 4 },
  { id: 'p5', name: 'Plano Antigo', value: 100, durationMonths: 1, active: false, order: 5 },
];
// p2 vendeu 3, p1 vendeu 2, p3 vendeu 1: os mais vendidos são p2, p1 e p3.
const vendas = [{ planId: 'p2' }, { planId: 'p2' }, { planId: 'p2' }, { planId: 'p1' }, { planId: 'p1' }, { planId: 'p3' }];
const leadNovo = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

let root = null;
async function montar(props, contratos = vendas, agora = D(2026, 10, 16, 10, 20), falsos = ['Date']) {
  vi.useFakeTimers({ toFake: falsos });
  vi.setSystemTime(agora);
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { planos, contratos, modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, onClose: () => {}, onDone: () => {}, ...props })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.clearAllMocks();
});

const campo = () => document.body.querySelector('[role="combobox"]');
const opcoes = () => [...document.body.querySelectorAll('[role="option"]')];
const nomes = () => opcoes().map((o) => o.querySelector('[title]')?.getAttribute('title'));
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const rodape = () => document.body.querySelector('[data-slot="lancar-rodape"]');
const statusDoRodape = () => rodape().querySelector('[data-slot="lancar-status"]').textContent;
const total = () => document.body.querySelector('[data-slot="lancar-total"]').textContent;
const clicar = async (el) => { await act(async () => { el.click(); }); };
async function digitar(el, valor) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
}
const tecla = async (el, key) => {
  const evento = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  await act(async () => { el.dispatchEvent(evento); });
  return evento;
};
const escolherPlano = async (nome) => {
  await clicar(campo());
  await clicar(opcoes().find((o) => o.textContent.includes(nome)));
};
const faixa = () => document.body.querySelector('[data-slot="start-status"]');
const cabecalhoAberto = () => document.body.querySelector('[data-passo-cabecalho]');
const linhaFeita = (titulo) => document.body.querySelector(`[data-passo="${titulo}"][data-estado="feito"]`);

describe('LancarContratoGaveta, passo Plano', () => {
  it('abre com o campo de busca focado, sem nenhum plano à vista e com o total zerado', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    expect(campo()).toBeTruthy();
    expect(document.activeElement).toBe(campo());
    expect(campo().getAttribute('aria-expanded')).toBe('false');
    expect(opcoes()).toHaveLength(0);
    expect(document.body.querySelector('[data-slot="plano-cartao"]')).toBeNull();
    expect(document.body.textContent).not.toContain('Musculação Semestral');
    expect(total()).toContain('0,00');
    expect(statusDoRodape()).toBe('Escolha um plano para continuar.');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('clicar no campo abre os 3 mais vendidos, sem o plano inativo nem o menos vendido', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await clicar(campo());
    expect(campo().getAttribute('aria-expanded')).toBe('true');
    expect(nomes()).toEqual(['Musculação Semestral', 'Musculação Trimestral', 'Pilates Trimestral']);
    expect(document.body.textContent).toContain('Mais vendido');
    expect(document.body.querySelector('[role="listbox"]').id).toBe(campo().getAttribute('aria-controls'));
  });

  it('digitar filtra o catálogo ativo inteiro', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await digitar(campo(), 'pilates');
    expect(nomes()).toEqual(['Pilates Trimestral', 'Pilates Mensal']);
    expect(document.body.textContent).toContain('2 planos no catálogo ativo');
    await digitar(campo(), 'antigo');
    expect(document.body.textContent).toContain('Nenhum plano ativo com esse nome.');
  });

  it('setas e Enter escolhem: a opção da vez vai no aria-activedescendant e a lista fecha com o cartão do plano', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await clicar(campo());
    await tecla(campo(), 'ArrowDown');
    await tecla(campo(), 'ArrowDown');
    expect(campo().getAttribute('aria-activedescendant')).toBe(opcoes()[1].id);
    await tecla(campo(), 'Enter');
    expect(opcoes()).toHaveLength(0);
    const cartao = document.body.querySelector('[data-slot="plano-cartao"]');
    expect(cartao.textContent).toContain('Musculação Trimestral');
    expect(total()).toContain('510,00');
    expect(statusDoRodape()).toBe('Continue para o próximo passo.');
    // O foco não cai no body: vai ao "Trocar plano".
    expect(document.activeElement).toBe(botao('Trocar plano'));
  });

  it('Esc fecha a lista sem escolher e sem fechar a gaveta', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await clicar(campo());
    expect(opcoes().length).toBeGreaterThan(0);
    await tecla(campo(), 'Escape');
    expect(opcoes()).toHaveLength(0);
    expect(document.body.querySelector('[data-slot="plano-cartao"]')).toBeNull();
    expect(campo()).toBeTruthy();
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('clicar fora da lista a fecha sem escolher', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await clicar(campo());
    const titulo = document.body.querySelector('[role="dialog"] h2');
    await act(async () => { titulo.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(opcoes()).toHaveLength(0);
    expect(document.body.querySelector('[data-slot="plano-cartao"]')).toBeNull();
  });

  it('clicar no fundo da gaveta com a lista aberta fecha só a lista', async () => {
    const onClose = vi.fn();
    await montar({ lead: leadNovo, mode: 'matricula', onClose });
    await clicar(campo());
    await new Promise((r) => setTimeout(r, 5)); // o Radix liga o clique fora um instante depois de montar
    const fundo = document.body.querySelector('[data-slot="sheet-overlay"]');
    await act(async () => { fundo.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(opcoes()).toHaveLength(0);
    expect(campo()).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('o cabeçalho "N planos no catálogo ativo" é região viva educada', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await digitar(campo(), 'pilates');
    const cab = [...document.body.querySelectorAll('[aria-live="polite"]')].find((el) => el.textContent.includes('planos no catálogo ativo'));
    expect(cab).toBeTruthy();
  });

  it('"Trocar plano" reabre a busca, e escolher outro troca o cartão', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await clicar(botao('Trocar plano'));
    expect(campo()).toBeTruthy();
    expect(opcoes().length).toBeGreaterThan(0);
    await clicar(opcoes().find((o) => o.textContent.includes('Pilates Trimestral')));
    expect(document.body.querySelector('[data-slot="plano-cartao"]').textContent).toContain('Pilates Trimestral');
    expect(total()).toContain('990,00');
  });
});

describe('LancarContratoGaveta, passo Início e o passo feito', () => {
  it('Continuar leva ao Início, o plano vira uma linha com Editar e o foco vai ao cabeçalho do passo', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await clicar(botao('Continuar'));
    expect(linhaFeita('Plano').textContent).toContain('Musculação Semestral');
    expect(linhaFeita('Plano').textContent).toContain('Editar');
    expect(cabecalhoAberto().textContent).toBe('Início');
    expect(document.activeElement).toBe(cabecalhoAberto());
    // Matrícula: hoje ou outra data.
    const radios = [...document.body.querySelectorAll('[role="radiogroup"][aria-label="Início da vigência"] [role="radio"]')];
    expect(radios).toHaveLength(2);
    expect(radios[0].textContent).toContain('Hoje');
    expect(radios[1].textContent).toContain('Outra data');
    // Sem problema, o Continuar do Início fica desligado até o passo Valor existir.
    expect(botao('Continuar').disabled).toBe(true);
    expect(statusDoRodape()).toBe('Configure o valor na próxima etapa.');
    expect(document.body.textContent).toContain('Termina em 16/04/2027');
  });

  it('digitar a data não faz o rodapé virar região viva: só o anunciador fala, e a frase longa sai uma vez só', async () => {
    const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p3', planName: 'Pilates Trimestral', value: 897, durationMonths: 3, status: 'trancado', startsAt: D(2026, 9, 12), endsAt: D(2026, 12, 12), createdAt: D(2026, 9, 12) };
    const lead = { id: 'l2', name: 'Camila', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Pilates Trimestral', currentContractValue: 897, currentContractStartsAt: atual.startsAt, currentContractEndsAt: atual.endsAt, currentContractStatus: 'trancado' };
    await montar({ lead, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' }, [atual], D(2026, 10, 16, 10, 20), ['Date', 'setTimeout', 'clearTimeout']);
    await escolherPlano('Pilates Trimestral');
    await clicar(botao('Continuar'));
    await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes('Outra data')));
    await digitar(document.body.querySelector('input[type="date"]'), '2026-11-02');
    const vivas = () => [...document.body.querySelectorAll('[role="dialog"] [aria-live], [role="dialog"] [role="status"], [role="dialog"] [role="alert"]')];
    expect(rodape().querySelector('[aria-live], [role="status"], [role="alert"]')).toBeNull();
    const visivel = rodape().querySelector('[data-slot="lancar-status"]');
    expect(visivel.getAttribute('aria-hidden')).toBe('true');
    expect(visivel.textContent).not.toContain('trancado');
    expect(vivas()).toHaveLength(1);
    expect(vivas()[0].getAttribute('data-slot')).toBe('contract-announcer');
    await act(async () => { vi.advanceTimersByTime(800); });
    const falado = vivas()[0].textContent;
    expect(falado.split('Este contrato está trancado').length - 1).toBe(1);
    expect(falado).toContain('Veja o aviso da vigência.');
  });

  it('a faixa de vigência reserva a altura do ContractModal e fica escondida do leitor de tela', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await clicar(botao('Continuar'));
    expect(faixa().getAttribute('aria-hidden')).toBe('true');
    expect(faixa().className).toContain('min-h-[79px]');
    expect(faixa().className).toContain('@max-md:min-h-[98px]');
    expect(faixa().textContent).toContain('Vigência de 16/10/2026 a 16/04/2027, 6 meses.');
    // Trocar de opção não troca a caixa da faixa.
    const antes = faixa().className;
    await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes('Outra data')));
    expect(faixa().className).toBe(antes);
    expect(document.body.querySelector('[data-slot="contract-announcer"]').getAttribute('role')).toBe('status');
  });

  it('Editar reabre o plano sem apagar o início escolhido, e Continuar volta ao Início como estava', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await clicar(botao('Continuar'));
    await clicar([...document.body.querySelectorAll('[role="radio"]')].find((r) => r.textContent.includes('Outra data')));
    await digitar(document.body.querySelector('input[type="date"]'), '2026-11-20');
    await clicar(linhaFeita('Plano').querySelector('button'));
    expect(cabecalhoAberto().textContent).toBe('Plano');
    expect(document.activeElement).toBe(cabecalhoAberto());
    expect(document.body.querySelector('[data-slot="plano-cartao"]').textContent).toContain('Musculação Semestral');
    await clicar(botao('Continuar'));
    expect(document.body.querySelector('input[type="date"]').value).toBe('2026-11-20');
    expect(faixa().textContent).toContain('A vigência só começa em 20/11/2026');
    expect(document.body.textContent).toContain('Termina em 20/05/2027');
  });
});

describe('LancarContratoGaveta, renovação', () => {
  const inicio = D(2026, 9, 12);
  const fim = D(2026, 12, 12);
  const atual = { id: 'c1abcdef', leadId: 'l2', planId: 'p3', planName: 'Pilates Trimestral', value: 897, durationMonths: 3, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio };
  const leadCliente = {
    id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1abcdef', currentPlanName: 'Pilates Trimestral',
    currentContractValue: 897, currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo',
  };
  const props = { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1abcdef' };
  const irAoInicio = async () => { await escolherPlano('Pilates Trimestral'); await clicar(botao('Continuar')); };
  const radios = () => [...document.body.querySelectorAll('[role="radiogroup"][aria-label="Início da vigência"] [role="radio"]')];

  it('mostra o contrato anterior no cabeçalho, sem plano marcado, e o Início abre emendando', async () => {
    await montar(props, [atual]);
    expect(document.body.querySelector('[role="dialog"]').textContent).toContain('Renovação');
    expect(document.body.querySelector('[role="dialog"]').textContent).toContain('Contrato atual: Pilates Trimestral, vence em 12/12/2026');
    expect(opcoes()).toHaveLength(0);
    await irAoInicio();
    expect(radios()).toHaveLength(3);
    expect(radios().map((r) => ['Emendar', 'Hoje', 'Outra data'].find((n) => r.textContent.startsWith(n)))).toEqual(['Emendar', 'Hoje', 'Outra data']);
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    expect(faixa().textContent).toContain('Emenda perfeita, nenhum dia sem contrato.');
  });

  it('contrato atual trancado: a faixa mostra a trava e o Continuar fica desligado com a mesma frase', async () => {
    const trancado = { ...atual, status: 'trancado' };
    await montar({ ...props, lead: { ...leadCliente, currentContractStatus: 'trancado' }, currentContract: trancado }, [trancado]);
    await irAoInicio();
    expect(faixa().textContent).toContain('Este contrato está trancado');
    expect(faixa().dataset.tone).toBe('bad');
    expect(botao('Continuar').disabled).toBe(true);
    expect(statusDoRodape()).toBe('Veja o aviso da vigência.');
  });

  it('contrato cancelado e contrato que ainda não começou também são recusados', async () => {
    const cancelado = { ...atual, status: 'cancelado' };
    await montar({ ...props, lead: { ...leadCliente, currentContractStatus: 'cancelado' }, currentContract: cancelado }, [cancelado]);
    await irAoInicio();
    expect(faixa().textContent).toContain('Este contrato foi cancelado');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('contrato que ainda não começou é recusado', async () => {
    const futuro = { ...atual, startsAt: D(2026, 11, 1), endsAt: D(2027, 2, 1) };
    await montar({ ...props, lead: { ...leadCliente, currentContractStartsAt: futuro.startsAt, currentContractEndsAt: futuro.endsAt }, currentContract: futuro }, [futuro]);
    await irAoInicio();
    expect(faixa().textContent).toContain('ainda não começou');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('contrato que já tem renovação de pé é recusado', async () => {
    const renovacao = { id: 'c2xyz', leadId: 'l2', renewedFromId: 'c1abcdef', planName: 'Pilates Semestral', status: 'ativo', startsAt: D(2026, 12, 13), endsAt: D(2027, 6, 13) };
    await montar(props, [atual, renovacao]);
    await irAoInicio();
    expect(faixa().textContent).toContain('Este contrato já foi renovado');
    expect(faixa().dataset.tone).toBe('bad');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('início a menos de dois dias do início do contrato renovado é recusado', async () => {
    await montar(props, [atual]);
    await irAoInicio();
    await clicar(radios()[2]);
    await digitar(document.body.querySelector('input[type="date"]'), '2026-09-13');
    expect(faixa().textContent).toContain('A renovação precisa começar a partir de 14/09/2026');
    expect(botao('Continuar').disabled).toBe(true);
  });

  it('começar hoje, com o atual vigente, avisa que o atual passa a terminar antes', async () => {
    await montar(props, [atual]);
    await irAoInicio();
    await clicar(radios()[1]);
    expect(faixa().textContent).toContain('antes do previsto');
    expect(faixa().dataset.tone).toBe('bad');
  });
});

describe('LancarContratoGaveta, fechar', () => {
  it('sem nada escolhido, fechar não pergunta', async () => {
    const onClose = vi.fn();
    await montar({ lead: leadNovo, mode: 'matricula', onClose });
    await clicar(document.body.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it('com plano escolhido, pede confirmação: continuar lançando mantém, Descartar fecha', async () => {
    const onClose = vi.fn();
    await montar({ lead: leadNovo, mode: 'matricula', onClose });
    await escolherPlano('Musculação Semestral');
    await clicar(document.body.querySelector('button[aria-label="Fechar"]'));
    expect(onClose).not.toHaveBeenCalled();
    // O resto da gaveta fica inerte enquanto o aviso está aberto.
    expect(document.body.querySelector('[inert]')).not.toBeNull();
    const aviso = document.body.querySelector('[role="alertdialog"]');
    expect(aviso.textContent).toContain('Descartar este lançamento?');
    await clicar(botao('Continuar lançando'));
    expect(document.body.querySelector('[role="alertdialog"]')).toBeNull();
    expect(document.body.querySelector('[inert]')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await clicar(document.body.querySelector('button[aria-label="Fechar"]'));
    await clicar(botao('Descartar'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('o foco nunca cai no body ao trocar de passo', async () => {
    await montar({ lead: leadNovo, mode: 'matricula' });
    await escolherPlano('Musculação Semestral');
    await clicar(botao('Continuar'));
    expect(document.activeElement).not.toBe(document.body);
    await clicar(linhaFeita('Plano').querySelector('button'));
    expect(document.activeElement).not.toBe(document.body);
  });
});
