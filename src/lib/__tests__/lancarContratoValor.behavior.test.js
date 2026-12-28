// @vitest-environment jsdom
// O desconto e o adicional na janela Lançar contrato da STRONIX Gestão: a conta ao vivo,
// os campos de dinheiro que nascem formatados, o motivo obrigatório e o desconto só no plano.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import {
  botao, campoAdicional, campoDesconto, chave, clicar, contaDoDesconto, digitar, escolherPlano, grupo, irAte, ligado, motivo, MOTIVO, opcao, passo, resumo, status, texto, tipos, total,
} from './fixtures/passosDoLancar.js';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

const { LancarContratoGaveta } = await import('../../modals/LancarContratoGaveta.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// O Switch do Radix mede o tamanho com ResizeObserver, que o jsdom não tem.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

const D = (y, m, d, hh = 0, mi = 0) => new Date(y, m - 1, d, hh, mi);
const appUser = { id: 'u1', name: 'Bruno', authUid: 'auth-1' };
const catalogo = [
  { id: 'ad-musc', name: 'Musculação', modalidadeId: 'm-musc', valorMensal: 9.9, ativo: true },
  { id: 'ad-off', name: 'Funcional', modalidadeId: 'm-func', valorMensal: 20, ativo: false },
];
const planos = [
  { id: 'flow', name: 'Flow', value: 2760, durationMonths: 12, active: true, order: 1, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc', 'ad-off'] },
  { id: 'flow2', name: 'Flow Plus', value: 2900, durationMonths: 12, active: true, order: 2, modalityIds: ['m-pil'], adicionaisAceitos: ['ad-musc'] },
  { id: 'start', name: 'Start', value: 1308, durationMonths: 12, active: true, order: 3, modalityIds: ['m-musc'], adicionaisAceitos: ['ad-musc'] },
  { id: 'move', name: 'Move', value: 2388, durationMonths: 12, active: true, order: 4, modalityIds: ['m-func'], adicionaisAceitos: [] },
];
const lead = { id: 'l1', name: 'Rafael Moreira', status: 'Negociação' };

let root = null;
async function montar(props = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(D(2026, 12, 10, 10, 20));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(GeneralConfigContext.Provider, { value: { planos, contratos: [], adicionais: catalogo, modalities: [] } },
      h(LancarContratoGaveta, { appUser, db: {}, onClose: () => {}, onDone: () => {}, lead, mode: 'matricula', ...props })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
});

const desconto = () => chave('Dar desconto');
const tipo = (nome) => clicar(opcao('Tipo de desconto', nome));
const marcada = (el) => el.getAttribute('aria-checked') === 'true';
const irAoValor = async (nome) => { await escolherPlano(nome); await irAte('valor'); };
const adicionais = () => document.body.querySelector('[data-slot="adicionais"]');
const naoContinua = async (porque) => {
  expect(status()).toBe(porque);
  expect(ligado(botao('Continuar'))).toBe(false);
  await clicar(botao('Continuar'));
  expect(passo().dataset.passo).toBe('valor');
};

describe('o desconto', () => {
  it('o resumo mostra o valor e o por mês, e a chave começa desligada sem mais nada', async () => {
    await montar();
    await irAoValor('Flow');
    expect(resumo()).toContain('R$ 2.760,00');
    expect(resumo()).toContain('R$ 230,00 por mês');
    expect(marcada(desconto())).toBe(false);
    expect(campoDesconto()).toBeNull();
    expect(tipos()).toEqual([]);
    expect(grupo(MOTIVO)).toBeNull();
    expect(ligado(botao('Continuar'))).toBe(true);
  });

  it('em reais o campo nasce formatado e a conta acompanha', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(desconto());
    expect(tipos().map((b) => b.textContent.trim())).toEqual(['Porcentagem', 'Em reais', 'Valor final']);
    await tipo('Em reais');
    await digitar(campoDesconto(), '27600');
    expect(campoDesconto().value).toBe('276,00');
    expect(texto(contaDoDesconto())).toBe('De R$ 2.760,00 por R$ 2.484,00, 10% de desconto');
    expect(total()).toBe('R$ 2.484,00');
    expect(resumo()).toContain('Desconto, 10%− R$ 276,00');
    // Só dígitos entram.
    await digitar(campoDesconto(), '27a6x00');
    expect(campoDesconto().value).toBe('276,00');
  });

  it('a porcentagem aceita até 100, com uma casa, e tem os atalhos', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(desconto());
    await digitar(campoDesconto(), '10');
    expect(texto(contaDoDesconto())).toBe('De R$ 2.760,00 por R$ 2.484,00, R$ 276,00 a menos');
    await digitar(campoDesconto(), '150');
    expect(campoDesconto().value).toBe('10'); // passou de 100: fica o valor de antes
    await digitar(campoDesconto(), '10.5');
    expect(campoDesconto().value).toBe('10,5');
    expect(texto(contaDoDesconto())).toBe('De R$ 2.760,00 por R$ 2.470,20, R$ 289,80 a menos');
    await digitar(campoDesconto(), '12,55');
    expect(campoDesconto().value).toBe('12,5');
    await clicar(opcao('Porcentagens mais usadas', '20%'));
    expect(campoDesconto().value).toBe('20');
    expect(total()).toBe('R$ 2.208,00');
  });

  it('trocar o tipo mantém o desconto já dado', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(desconto());
    await digitar(campoDesconto(), '10');
    await tipo('Em reais');
    expect(campoDesconto().value).toBe('276,00');
    await tipo('Valor final');
    expect(campoDesconto().value).toBe('2.484,00');
    expect(total()).toBe('R$ 2.484,00');
  });

  it('valor final acima da tabela avisa em vermelho, não dá desconto e não deixa seguir', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(desconto());
    await tipo('Valor final');
    await digitar(campoDesconto(), '300000');
    expect(campoDesconto().value).toBe('3.000,00');
    expect(texto(contaDoDesconto())).toBe('O valor final não pode passar de R$ 2.760,00, o contrato sem desconto.');
    expect(contaDoDesconto().querySelector('[data-assunto="grave"]')).not.toBeNull();
    expect(total()).toBe('R$ 2.760,00');
    expect(grupo(MOTIVO)).toBeNull();
    await naoContinua('O valor final não pode passar de R$ 2.760,00, o contrato sem desconto.');
  });

  it('desligar a chave apaga o valor digitado e o motivo', async () => {
    await montar();
    await irAoValor('Flow');
    await clicar(desconto());
    await digitar(campoDesconto(), '10');
    await clicar(motivo('Fidelidade'));
    expect(motivo('Fidelidade').getAttribute('aria-pressed')).toBe('true');
    await clicar(desconto());
    expect(campoDesconto()).toBeNull();
    expect(grupo(MOTIVO)).toBeNull();
    expect(total()).toBe('R$ 2.760,00');
    await clicar(desconto());
    expect(campoDesconto().value).toBe('');
    await digitar(campoDesconto(), '10');
    expect(motivo('Fidelidade').getAttribute('aria-pressed')).toBe('false');
  });

  it('o motivo só existe com desconto, e o Continuar espera por ele', async () => {
    await montar();
    await irAoValor('Flow');
    expect(grupo(MOTIVO)).toBeNull();
    await clicar(desconto());
    await naoContinua('Informe o desconto.');
    await digitar(campoDesconto(), '10');
    expect(passo().textContent).toContain('Por que o desconto?');
    await naoContinua('Escolha o motivo do desconto.');
    await clicar(motivo('Campanha'));
    expect(status()).toBe('');
    expect(ligado(botao('Continuar'))).toBe(true);
  });
});

describe('o adicional de modalidade', () => {
  it('só aparece em plano que aceita adicional ativo; o inativo não é oferecido', async () => {
    await montar();
    await escolherPlano('Flow');
    expect(chave('Incluir Musculação')).not.toBeNull();
    expect(texto(adicionais())).toContain('Mais R$ 9,90 por mês');
    expect(chave('Incluir Funcional')).toBeNull();
    await escolherPlano('Move');
    expect(adicionais()).toBeNull();
  });

  it('plano que já traz a modalidade diz que ela já está incluída', async () => {
    await montar();
    await escolherPlano('Start');
    expect(passo().textContent).toContain('Musculação já está incluída neste plano.');
    expect(chave('Incluir Musculação')).toBeNull();
  });

  it('incluir abre o preço já formatado, com a conta, e o total soma o adicional', async () => {
    await montar();
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    expect(campoAdicional().value).toBe('9,90');
    expect(texto(adicionais())).toContain('R$ 9,90 × 12 meses = R$ 118,80');
    expect(total()).toBe('R$ 2.878,80');
    expect(resumo()).toContain('MusculaçãoR$ 118,80');
    await digitar(campoAdicional(), '800');
    expect(campoAdicional().value).toBe('8,00');
    expect(texto(adicionais())).toContain('R$ 8,00 × 12 meses = R$ 96,00');
    expect(total()).toBe('R$ 2.856,00');
  });

  it('incluir e tirar mantêm a chave no lugar, e tirar devolve o total', async () => {
    await montar();
    await escolherPlano('Flow');
    const antes = chave('Incluir Musculação');
    await clicar(antes);
    await clicar(antes);
    expect(chave('Incluir Musculação')).toBe(antes);
    expect(campoAdicional()).toBeNull();
    expect(total()).toBe('R$ 2.760,00');
  });

  it('o desconto incide só no plano, e o valor final é o total do contrato, com o adicional', async () => {
    await montar();
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    await irAte('valor');
    expect(passo().textContent).toContain('Vale só no plano, não no adicional');
    await clicar(desconto());
    await digitar(campoDesconto(), '10');
    expect(total()).toBe('R$ 2.602,80');
    await tipo('Valor final');
    expect(campoDesconto().value).toBe('2.602,80');
    expect(total()).toBe('R$ 2.602,80');
    expect(passo().textContent).toContain('O valor final já inclui o adicional');
    await digitar(campoDesconto(), '280000');
    expect(total()).toBe('R$ 2.800,00');
    expect(texto(contaDoDesconto())).toBe('O plano sai de R$ 2.760,00 por R$ 2.681,20, 2,9% de desconto');
    await digitar(campoDesconto(), '10000');
    await naoContinua('O valor final não pode ser menor que R$ 118,80, só de adicional.');
  });

  it('isentar o adicional zera só ele, pede motivo e desfaz com o valor de antes', async () => {
    await montar();
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    await digitar(campoAdicional(), '800');
    await irAte('valor');
    expect(total()).toBe('R$ 2.856,00');
    await clicar(chave('Isentar Musculação'));
    expect(total()).toBe('R$ 2.760,00');
    expect(resumo()).toContain('MusculaçãoIsento');
    await naoContinua('Escolha o motivo do preço do adicional.');
    // Com o valor final, o contrato fica no digitado e o desconto é só do plano.
    await clicar(desconto());
    await tipo('Valor final');
    await digitar(campoDesconto(), '270000');
    expect(total()).toBe('R$ 2.700,00');
    expect(texto(contaDoDesconto())).toContain('De R$ 2.760,00 por R$ 2.700,00');
    await clicar(desconto());
    await clicar(chave('Isentar Musculação'));
    expect(total()).toBe('R$ 2.856,00'); // os 8,00 que estavam, e não a tabela
  });

  it('o preço do adicional fora da tabela pede o motivo; voltar à tabela o solta', async () => {
    await montar();
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    await digitar(campoAdicional(), '500');
    await irAte('valor');
    expect(passo().textContent).toContain('Por que o preço do adicional mudou?');
    await naoContinua('Escolha o motivo do preço do adicional.');
    await clicar(motivo('Outro'));
    expect(motivo('Outro').getAttribute('aria-pressed')).toBe('true');
    expect(ligado(botao('Continuar'))).toBe(true);
    await irAte('plano');
    await digitar(campoAdicional(), '990');
    await irAte('valor');
    expect(grupo(MOTIVO)).toBeNull();
  });

  it('trocar de plano desliga o adicional que o novo não aceita, mantém o que aceita e zera o desconto', async () => {
    await montar();
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    await irAte('valor');
    await clicar(desconto());
    await digitar(campoDesconto(), '10');
    await escolherPlano('Flow Plus');
    expect(campoAdicional().value).toBe('9,90');
    expect(total()).toBe('R$ 3.018,80');
    await escolherPlano('Move');
    expect(campoAdicional()).toBeNull();
    expect(total()).toBe('R$ 2.388,00');
    await irAte('valor');
    expect(marcada(desconto())).toBe(false);
  });
});

describe('a renovação e o adicional', () => {
  const inicio = D(2026, 1, 12);
  const fim = D(2027, 1, 12);
  const adicional = { id: 'ad-musc', nome: 'Musculação', modalidadeId: 'm-musc', valorMensalTabela: 9.9, valorMensal: 8, meses: 12, total: 96 };
  const atual = { id: 'c1', leadId: 'l2', planId: 'flow', planName: 'Flow', value: 2760, durationMonths: 12, status: 'ativo', startsAt: inicio, endsAt: fim, createdAt: inicio, adicionais: [adicional] };
  const leadCliente = {
    id: 'l2', name: 'Camila Rezende', lifecycleStage: 'cliente', currentContractId: 'c1', currentPlanName: 'Flow',
    currentContractValue: 2856, currentContractStartsAt: inicio, currentContractEndsAt: fim, currentContractStatus: 'ativo',
  };
  const props = { lead: leadCliente, mode: 'renovacao', currentContract: atual, renewedFromId: 'c1' };

  it('pré-marca os adicionais do contrato anterior, com o preço que tinham', async () => {
    await montar(props);
    await escolherPlano('Flow');
    expect(campoAdicional().value).toBe('8,00');
    expect(total()).toBe('R$ 2.856,00');
  });

  it('não repõe o adicional que a pessoa tirou ao trocar de plano', async () => {
    await montar(props);
    await escolherPlano('Flow');
    await clicar(chave('Incluir Musculação'));
    await escolherPlano('Flow Plus');
    expect(campoAdicional()).toBeNull();
    expect(marcada(chave('Incluir Musculação'))).toBe(false);
  });
});
