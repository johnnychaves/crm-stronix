// @vitest-environment jsdom
// A tela de recebimento por assunto (spec 2026-11-30-adicional-de-modalidade,
// "Tela de recebimento"; mockup 2026-11-30-adicional-receber.html), em jsdom:
// vários títulos marcados de uma vez, a forma e a bandeira, os campos de cada
// forma, o cartão de outra pessoa, o valor que acompanha a seleção, o que cada
// título recebe e o restante. O receberTitulos é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { desligado } from './fixtures/desligado.js';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn(async () => {}) }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 30/11/2026 às 15h de Brasília.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const base = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto' };
const T3 = { ...base, id: 't3', rotulo: '3 de 10', ordem: 3, vencimento: '2026-11-05' };
const T4 = { ...base, id: 't4', rotulo: '4 de 10', ordem: 4, vencimento: '2026-12-05' };
const T5 = { ...base, id: 't5', rotulo: '5 de 10', ordem: 5, vencimento: '2027-01-05' };
const T6 = { ...base, id: 't6', rotulo: '6 de 10', ordem: 6, vencimento: '2027-02-05' };
const TODOS = [T3, T4, T5, T6];
const CPF_OK = '529.982.247-25';

let root = null;
const onDone = vi.fn();
const onClose = vi.fn();
async function montar({ titulo = T4, titulos = TODOS, contrato = { planName: 'Clube+ Flow', parcelasRegra: 10 }, marcados } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo, titulos, contrato, marcados, agora: AGORA, onClose, onDone })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (inicio) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(inicio)) || null;
const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : null;
};
const setters = {
  INPUT: Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set,
  TEXTAREA: Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set,
};
const digitar = async (input, texto) => {
  await act(async () => { setters[input.tagName].call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const clicar = async (el) => { await act(async () => { el.click(); }); };
const radio = (nome) => [...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === nome);
const forma = async (nome) => clicar(radio(nome));
// A caixa é nomeada pelo <label>, com o atraso, o vencimento e o valor junto.
const caixa = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith(rotulo));
  return label ? document.getElementById(label.htmlFor) : null;
};
const status = () => document.body.querySelector('[role="status"]').textContent;
const receber = () => botao('Receber agora');
const recebimento = () => receberTitulos.mock.calls[0][0].recebimento;

describe('Receber títulos: a lista', () => {
  it('abre com o título clicado marcado, o cabeçalho e o foco no valor', async () => {
    await montar();
    expect(corpo()).toContain('Mariana Souza');
    expect(corpo()).toContain('Clube+ Flow');
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('false');
    expect(caixa('Parcela 4 de 10').getAttribute('aria-checked')).toBe('true');
    expect(corpo()).toContain('1 título marcado');
    expect(campo('Valor a receber').value).toBe('273,90');
    expect(document.activeElement).toBe(campo('Valor a receber'));
  });

  it('a caixa tem o nome do título e também o vencimento e o valor', async () => {
    await montar();
    const nome = caixa('Parcela 3 de 10').labels[0].textContent;
    expect(nome).toContain('vencido há 25 dias');
    expect(nome).toContain('R$ 273,90');
    expect(caixa('Parcela 3 de 10').hasAttribute('aria-label')).toBe(false);
  });

  it('abre com os títulos de `marcados` marcados, e o valor soma os dois', async () => {
    await montar({ titulo: T3, marcados: ['t3', 't4'] });
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 4 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 5 de 10').getAttribute('aria-checked')).toBe('false');
    expect(campo('Valor a receber').value).toBe('547,80');
  });

  it('id de `marcados` fora da lista é ignorado', async () => {
    await montar({ titulo: T3, marcados: ['t3', 'sumiu'] });
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('true');
    expect(campo('Valor a receber').value).toBe('273,90');
  });

  it('sem a lista, vale só o título clicado', async () => {
    await montar({ titulos: null });
    expect(document.body.querySelectorAll('[role="checkbox"]')).toHaveLength(1);
  });

  it('marcar títulos soma o valor, enquanto ninguém digitou nele', async () => {
    await montar();
    await clicar(caixa('Parcela 5 de 10'));
    expect(corpo()).toContain('2 títulos marcados');
    expect(campo('Valor a receber').value).toBe('547,80');
    await clicar(botao('Selecionar todos'));
    expect(campo('Valor a receber').value).toBe('1.095,60');
    expect(botao('Limpar')).not.toBeNull();
  });

  it('o valor digitado vale, mesmo mudando a seleção', async () => {
    await montar();
    await digitar(campo('Valor a receber'), '100,00');
    await clicar(caixa('Parcela 5 de 10'));
    expect(campo('Valor a receber').value).toBe('100,00');
  });

  it('sem nenhum título marcado, o rodapé pede um', async () => {
    await montar();
    await clicar(caixa('Parcela 4 de 10'));
    expect(status()).toBe('Marque ao menos um título.');
    expect(desligado(receber())).toBe(true);
  });

  it('título vencido mostra os dias de atraso e o aviso de que não há juros', async () => {
    await montar();
    expect(corpo()).toContain('vencido há 25 dias');
    expect(corpo()).not.toContain('sem juros');
    await clicar(caixa('Parcela 3 de 10'));
    expect(corpo()).toContain('sem juros nem multa por atraso');
  });
});

describe('Receber títulos: as formas de pagamento', () => {
  it('cada forma e cada bandeira tem o desenho escondido, e o nome é só o texto', async () => {
    await montar();
    for (const nome of ['Cartão de crédito', 'Cartão de débito', 'Dinheiro', 'Pix ou depósito', 'Boleto', 'Transferência']) {
      const opcao = radio(nome);
      expect(opcao, nome).toBeTruthy();
      expect(opcao.querySelector('[data-slot="forma-icone"]').getAttribute('aria-hidden')).toBe('true');
    }
    await forma('Cartão de crédito');
    for (const nome of ['Visa', 'Mastercard', 'Elo', 'Hipercard', 'American Express', 'Outra']) {
      const opcao = radio(nome);
      expect(opcao, nome).toBeTruthy();
      const marca = opcao.querySelector('[data-slot="bandeira-marca"]');
      expect(marca.getAttribute('aria-hidden')).toBe('true');
      expect(marca.dataset.bandeira).toBe(nome);
      expect(marca.textContent).toBe('');
    }
  });

  it('sem forma, o rodapé pede a forma e o botão fica desligado', async () => {
    await montar();
    expect(status()).toBe('Escolha a forma de pagamento.');
    expect(desligado(receber())).toBe(true);
    expect(document.body.querySelectorAll('[role="radio"]').length).toBe(6);
  });

  it('crédito pede a bandeira e mostra os campos do cartão e as cobranças com o valor da parcela', async () => {
    await montar();
    await forma('Cartão de crédito');
    expect(status()).toBe('Escolha a bandeira do cartão.');
    expect(radio('Mastercard')).toBeTruthy();
    expect(campo('Código de autorização')).not.toBeNull();
    expect(campo('NSU')).not.toBeNull();
    const vezes = campo('Nº de cobranças');
    expect([...vezes.options].map((o) => o.textContent)).toHaveLength(10);
    expect(vezes.options[0].textContent).toBe('1x de R$ 273,90');
    expect(vezes.options[2].textContent).toBe('3x de R$ 91,30');
    await clicar(radio('Mastercard'));
    // Autorização e NSU são opcionais, com o aviso; o código aceita letras.
    expect(status()).toBe('Pronto para receber.');
    expect(document.body.textContent).toContain('dá para completar depois na ficha');
    await digitar(campo('Código de autorização'), 'ab-12 c');
    expect(campo('Código de autorização').value).toBe('AB12C');
  });

  it('sem regra no contrato, o crédito vai a 12x', async () => {
    await montar({ contrato: { planName: 'Clube+ Flow' } });
    await forma('Cartão de crédito');
    expect(campo('Nº de cobranças').options).toHaveLength(12);
  });

  it('débito é só à vista', async () => {
    await montar();
    await forma('Cartão de débito');
    const vezes = campo('Nº de cobranças');
    expect(vezes.disabled).toBe(true);
    expect(vezes.value).toContain('À vista');
    await clicar(radio('Visa'));
    await clicar(receber());
    expect(recebimento().forma).toBe('Cartão de débito');
    expect(recebimento().vezesCartao).toBeNull();
  });

  it('Pix, boleto e transferência têm um campo opcional que vai em detalhe', async () => {
    await montar();
    await forma('Pix ou depósito');
    expect(status()).toBe('Pronto para receber.');
    await digitar(campo('ID da transação (opcional)'), 'E123');
    expect(campo('Código de autorização')).toBeNull();
    await clicar(receber());
    expect(recebimento().forma).toBe('Pix');
    expect(recebimento().detalhe).toBe('E123');
  });

  it('cada forma tem o rótulo do seu campo, e o dinheiro não tem campo', async () => {
    await montar();
    await forma('Boleto');
    expect(campo('Nº do documento (opcional)')).not.toBeNull();
    await forma('Transferência');
    expect(campo('Banco de origem (opcional)')).not.toBeNull();
    await forma('Dinheiro');
    expect(campo('Nº do documento (opcional)')).toBeNull();
    expect(campo('Banco de origem (opcional)')).toBeNull();
    expect(campo('ID da transação (opcional)')).toBeNull();
    expect(campo('Código de autorização')).toBeNull();
  });

  it('trocar o detalhe de forma apaga o que estava digitado', async () => {
    await montar();
    await forma('Pix ou depósito');
    await digitar(campo('ID da transação (opcional)'), 'E123');
    await forma('Boleto');
    expect(campo('Nº do documento (opcional)').value).toBe('');
  });
});

describe('Receber títulos: o cartão de outra pessoa', () => {
  const chave = () => document.body.querySelector('[role="switch"]');

  it('só aparece no cartão e traz a nota do contrato', async () => {
    await montar();
    await forma('Pix ou depósito');
    expect(chave()).toBeNull();
    await forma('Cartão de crédito');
    expect(chave()).not.toBeNull();
    expect(corpo()).toContain('O contrato trata de cartão de terceiro. Confira a cláusula antes de aceitar');
  });

  it('ligada, pede nome e CPF do titular, e o CPF inválido avisa ligado ao campo', async () => {
    await montar();
    await forma('Cartão de crédito');
    await clicar(radio('Visa'));
    await clicar(chave());
    expect(status()).toBe('Informe o nome do titular do cartão.');
    await digitar(campo('Nome do titular do cartão'), 'João Souza');
    expect(status()).toBe('Informe um CPF válido do titular do cartão.');
    await digitar(campo('CPF do titular'), '11111111111');
    expect(campo('CPF do titular').value).toBe('111.111.111-11');
    const aviso = document.getElementById(campo('CPF do titular').getAttribute('aria-describedby'));
    expect(aviso.textContent).toContain('CPF inválido');
    expect(desligado(receber())).toBe(true);
    await digitar(campo('CPF do titular'), CPF_OK);
    expect(status()).toBe('Pronto para receber.');
  });

  it('grava o titular, e desligar a chave apaga nome e CPF', async () => {
    await montar();
    await forma('Cartão de crédito');
    await clicar(radio('Visa'));
    await clicar(chave());
    await digitar(campo('Nome do titular do cartão'), 'João Souza');
    await digitar(campo('CPF do titular'), CPF_OK);
    await clicar(chave());
    await clicar(chave());
    expect(campo('Nome do titular do cartão').value).toBe('');
    expect(campo('CPF do titular').value).toBe('');
    await digitar(campo('Nome do titular do cartão'), 'João Souza');
    await digitar(campo('CPF do titular'), CPF_OK);
    await clicar(receber());
    expect(recebimento().titularNome).toBe('João Souza');
    expect(recebimento().titularCpf).toBe(CPF_OK);
  });

  it('trocar para uma forma sem cartão apaga o titular', async () => {
    await montar();
    await forma('Cartão de crédito');
    await clicar(radio('Visa'));
    await clicar(chave());
    await digitar(campo('Nome do titular do cartão'), 'João Souza');
    await forma('Dinheiro');
    await clicar(receber());
    expect(recebimento().titularNome).toBeNull();
    expect(recebimento().titularCpf).toBeNull();
    expect(recebimento().bandeira).toBeNull();
  });

  it('o CPF só aparece no valor do próprio campo, nunca em atributo', async () => {
    await montar();
    await forma('Cartão de crédito');
    await clicar(radio('Visa'));
    await clicar(chave());
    await digitar(campo('Nome do titular do cartão'), 'João Souza');
    await digitar(campo('CPF do titular'), CPF_OK);
    const cpf = campo('CPF do titular');
    const digitos = CPF_OK.replace(/\D/g, '');
    for (const el of document.body.querySelectorAll('*')) {
      for (const a of el.attributes) {
        if (el === cpf && a.name === 'value') continue;
        expect(a.value.includes(CPF_OK) || a.value.includes(digitos), `${el.tagName} ${a.name}`).toBe(false);
      }
    }
    expect(corpo()).not.toContain(CPF_OK);
  });
});

describe('Receber títulos: data, valor e restante', () => {
  it('a data começa em hoje, não passa de hoje e tem os atalhos Hoje e Ontem', async () => {
    await montar();
    await forma('Pix ou depósito');
    const data = campo('Data do recebimento');
    expect(data.value).toBe('2026-11-30');
    expect(data.max).toBe('2026-11-30');
    await clicar(botao('Ontem'));
    expect(campo('Data do recebimento').value).toBe('2026-11-29');
    await clicar(botao('Hoje'));
    expect(campo('Data do recebimento').value).toBe('2026-11-30');
    await digitar(campo('Data do recebimento'), '2026-12-01');
    expect(status()).toBe('A data do recebimento não pode ser futura.');
    expect(desligado(receber())).toBe(true);
  });

  it('valor menor mostra o destino de cada título e pede o vencimento do restante', async () => {
    await montar();
    await clicar(caixa('Parcela 5 de 10'));
    await forma('Pix ou depósito');
    await digitar(campo('Valor a receber'), '400,00');
    expect(campo('Valor a receber').value).toBe('400,00');
    const dist = document.body.querySelector('[aria-label="Como o valor será usado"]');
    expect(dist.textContent).toContain('Paga R$ 273,90');
    expect(dist.textContent).toContain('Paga R$ 126,10, fica R$ 147,80');
    expect(campo('Vencimento do restante').value).toBe('2027-01-05');
    await digitar(campo('Vencimento do restante'), '2026-12-20');
    await clicar(receber());
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t4', 't5']);
    expect(recebimento().valorCentavos).toBe(40000);
    expect(recebimento().vencimentoRestante).toBe('2026-12-20');
  });

  it('o vencimento padrão do restante nunca é antes de hoje', async () => {
    await montar({ titulo: T3 });
    await forma('Pix ou depósito');
    await digitar(campo('Valor a receber'), '100,00');
    expect(campo('Vencimento do restante').value).toBe('2026-11-30');
  });

  it('um título em ordem fica "em aberto" quando o valor não alcança', async () => {
    await montar();
    await clicar(caixa('Parcela 5 de 10'));
    await clicar(caixa('Parcela 6 de 10'));
    await forma('Dinheiro');
    await digitar(campo('Valor a receber'), '200,00');
    const dist = document.body.querySelector('[aria-label="Como o valor será usado"]');
    expect(dist.textContent).toContain('Paga R$ 200,00, fica R$ 73,90');
    expect(dist.textContent).toContain('Fica em aberto');
  });

  it('valor acima do total marcado é recusado', async () => {
    await montar();
    await forma('Pix ou depósito');
    await digitar(campo('Valor a receber'), '300,00');
    const valor = campo('Valor a receber');
    expect(valor.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(valor.getAttribute('aria-describedby')).textContent).toBe('O valor recebido passa do total dos títulos marcados.');
    expect(status()).toBe('O valor recebido passa do total dos títulos marcados.');
    expect(desligado(receber())).toBe(true);
  });

  it('valor igual ao total não pede vencimento nem gera restante', async () => {
    await montar();
    await forma('Pix ou depósito');
    expect(campo('Vencimento do restante')).toBeNull();
    await clicar(receber());
    expect(recebimento().vencimentoRestante).toBeNull();
  });
});

describe('Receber títulos: gravar', () => {
  it('manda os dados certos e mostra o resumo, e só o Fechar chama onDone', async () => {
    await montar();
    await forma('Cartão de crédito');
    await clicar(radio('Mastercard'));
    await digitar(campo('Código de autorização'), '048213');
    await digitar(campo('NSU'), '7721045');
    await digitar(campo('Observação (opcional)'), 'Cliente pagou na recepção');
    await act(async () => { campo('Nº de cobranças').value = '3'; campo('Nº de cobranças').dispatchEvent(new Event('change', { bubbles: true })); });
    await clicar(receber());
    expect(receberTitulos).toHaveBeenCalledTimes(1);
    const arg = receberTitulos.mock.calls[0][0];
    expect(arg.titulos.map((t) => t.id)).toEqual(['t4']);
    expect(arg.recebimento).toEqual({
      valorCentavos: 27390,
      forma: 'Cartão de crédito',
      vezesCartao: 3,
      bandeira: 'Mastercard',
      autorizacao: '048213',
      nsu: '7721045',
      detalhe: null,
      obs: 'Cliente pagou na recepção',
      titularNome: null,
      titularCpf: null,
      data: '2026-11-30',
      vencimentoRestante: null,
    });
    expect(toast.success).toHaveBeenCalled();
    expect(corpo()).toContain('Título pago');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(document.body.querySelector('[data-slot="recibo-fechar"]'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('o resumo do pagamento em parte diz o restante e o vencimento', async () => {
    await montar();
    await forma('Pix ou depósito');
    await digitar(campo('Valor a receber'), '200,00');
    await digitar(campo('Vencimento do restante'), '2026-12-20');
    await clicar(receber());
    expect(corpo()).toContain('Pago em parte, restante de R$ 73,90 em 20/12');
  });

  it('"Receber depois" fecha sem gravar', async () => {
    await montar();
    await clicar(botao('Receber depois'));
    expect(receberTitulos).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a falha da gravação aparece em alerta e o botão volta a ligar', async () => {
    receberTitulos.mockRejectedValueOnce(Object.assign(new Error('Essa parcela não está mais em aberto.'), { code: 'nao-aberto' }));
    await montar();
    await forma('Pix ou depósito');
    await clicar(receber());
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Essa parcela não está mais em aberto.');
    expect(desligado(receber())).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('erro sem código mostra a frase genérica', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    receberTitulos.mockRejectedValueOnce(new Error('boom'));
    await montar();
    await forma('Pix ou depósito');
    await clicar(receber());
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Não foi possível salvar. Tente de novo.');
    log.mockRestore();
  });
});

describe('Receber títulos: ordem, clique duplo e resumo', () => {
  it('abrir num título e marcar um anterior paga o anterior primeiro, e a parte cai no clicado', async () => {
    await montar();
    await clicar(caixa('Parcela 3 de 10'));
    await forma('Pix ou depósito');
    await digitar(campo('Valor a receber'), '400,00');
    const dist = document.body.querySelector('[aria-label="Como o valor será usado"]');
    expect(dist.textContent).toContain('Paga R$ 273,90');
    expect(dist.textContent).toContain('Paga R$ 126,10, fica R$ 147,80');
    await clicar(receber());
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t3', 't4']);
    expect(dist.textContent.indexOf('Parcela 3')).toBeLessThan(dist.textContent.indexOf('Parcela 4'));
  });

  it('a lista fora de ordem é ordenada por ordem e vencimento', async () => {
    await montar({ titulo: T5, titulos: [T6, T5, T3, T4] });
    const nomes = [...document.body.querySelectorAll('label[for^="tit-"]')].map((l) => l.textContent.slice(0, 15));
    expect(nomes).toEqual(['Parcela 3 de 10', 'Parcela 4 de 10', 'Parcela 5 de 10', 'Parcela 6 de 10']);
    await clicar(botao('Selecionar todos'));
    await forma('Dinheiro');
    await clicar(receber());
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t3', 't4', 't5', 't6']);
  });

  it('a mesma ordem sem empate usa o vencimento', async () => {
    const a = { ...T4, id: 'a', ordem: 1, vencimento: '2026-12-20' };
    const b = { ...T4, id: 'b', ordem: 1, vencimento: '2026-12-05' };
    await montar({ titulo: a, titulos: [a, b] });
    await clicar(botao('Selecionar todos'));
    await forma('Dinheiro');
    await clicar(receber());
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('dois cliques rápidos em "Receber agora" gravam uma vez só', async () => {
    let solta;
    receberTitulos.mockImplementationOnce(() => new Promise((r) => { solta = r; }));
    await montar();
    await forma('Pix ou depósito');
    const b = receber();
    await act(async () => { b.click(); b.click(); });
    expect(receberTitulos).toHaveBeenCalledTimes(1);
    await act(async () => { solta(); });
    expect(corpo()).toContain('Título pago');
  });

  it('o resumo mostra só o final do CPF do titular', async () => {
    await montar();
    await forma('Cartão de crédito');
    await clicar(radio('Visa'));
    await clicar(document.body.querySelector('[role="switch"]'));
    await digitar(campo('Nome do titular do cartão'), 'João Souza');
    await digitar(campo('CPF do titular'), CPF_OK);
    await clicar(receber());
    expect(corpo()).toContain('***.***.***-25');
    expect(corpo()).not.toContain(CPF_OK);
    expect(corpo()).not.toContain(CPF_OK.replace(/\D/g, ''));
  });

  it('os blocos que surgem entram com movimento: aviso de vencido, distribuição e restante', async () => {
    await montar();
    await clicar(caixa('Parcela 3 de 10'));
    await forma('Pix ou depósito');
    await digitar(campo('Valor a receber'), '400,00');
    const aviso = [...document.body.querySelectorAll('div')].find((d) => d.textContent.startsWith('Há título vencido'));
    expect(aviso.className).toContain('recebe-entra');
    expect(document.body.querySelector('[aria-label="Como o valor será usado"]').className).toContain('recebe-entra');
    expect(campo('Vencimento do restante').closest('.recebe-entra')).not.toBeNull();
  });

  it('os títulos das seções são títulos de verdade', async () => {
    await montar();
    const hs = [...document.body.querySelectorAll('h3')].map((h3) => h3.textContent);
    expect(hs.some((t) => t.startsWith('Títulos a receber'))).toBe(true);
    expect(hs.some((t) => t.startsWith('Como o cliente pagou?'))).toBe(true);
    expect(hs.some((t) => t.startsWith('Dados do pagamento'))).toBe(true);
  });
});

describe('Receber títulos: a parcela marcada que muda com o pop-up aberto', () => {
  it('troca o total pelo aviso e trava o Receber, em vez de tirar da seleção em silêncio', async () => {
    await montar({ marcados: ['t3', 't4'] });
    await forma('Pix ou depósito');
    expect(desligado(receber())).toBe(false);
    // O t3 foi pago em outra aba: a lista ao vivo chega sem ele.
    await act(async () => {
      root.render(h(ToastContext.Provider, { value: toast },
        h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo: T4, titulos: [T4, T5, T6], contrato: { planName: 'Clube+ Flow', parcelasRegra: 10 }, marcados: ['t3', 't4'], agora: AGORA, onClose, onDone })));
    });
    expect(corpo()).toContain('Uma parcela marcada mudou. Feche e abra de novo.');
    expect(corpo()).not.toContain('2 títulos marcados');
    expect(status()).toBe('Uma parcela marcada mudou. Feche e abra de novo.');
    expect(desligado(receber())).toBe(true);
    await clicar(receber());
    expect(receberTitulos).not.toHaveBeenCalled();
  });
});
