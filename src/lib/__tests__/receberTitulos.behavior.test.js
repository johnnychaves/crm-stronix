// @vitest-environment jsdom
// A janela Receber em passos (Johnny, 27/12/2026), em jsdom: várias parcelas
// marcadas de uma vez, a forma, a bandeira, as vezes e os códigos, o cartão de
// outra pessoa, o valor que acompanha a seleção, o que cada parcela recebe e o
// que falta. O receberTitulos é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { desligado } from './fixtures/desligado.js';
import { botaoDoReceber as receber, campo, clicar, confirmar, digitar, digitarValor, escolherBandeira, escolherForma, escolherVezes, irPara, opcao, passoAtual } from './fixtures/passosDoReceber.js';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn(async () => {}) }));
vi.mock('../pay/chamarPay.js', () => ({ chamarPay: vi.fn(), cancelarLinksDasParcelas: vi.fn() }));
const { chamarPay } = await import('../pay/chamarPay.js');
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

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
async function montar({ titulo = T4, titulos = TODOS, contrato = { planName: 'Clube+ Flow', parcelasRegra: 10 }, marcados, pay } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia', ...(pay ? { tenantPay: { ligado: true }, tenantModules: ['faltosos'] } : {}) }, titulo, titulos, contrato, marcados, agora: AGORA, onClose, onDone })));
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
const rotuloDaCaixa = (rotulo) => [...document.body.querySelectorAll('label[for^="tit-"]')].find((l) => l.textContent.trim().startsWith(rotulo));
// A caixa é nomeada pelo <label>, com o atraso, o vencimento e o valor junto.
const caixa = (rotulo) => document.getElementById(rotuloDaCaixa(rotulo)?.htmlFor);
const marcar = async (rotulo) => { await irPara('valor'); await clicar(caixa(rotulo)); };
const terceiro = async () => { await irPara('codigos'); await clicar(document.body.querySelector('[role="switch"]')); };
const titular = async (nome, cpf) => {
  await digitar(campo('Nome do titular'), nome);
  if (cpf) await digitar(campo('CPF do titular'), cpf);
};
const dia = async (nome) => { await irPara('valor'); await clicar(opcao(nome)); };
const status = () => document.body.querySelector('[role="status"]').textContent;
const destino = (rotulo) => rotuloDaCaixa(rotulo).querySelector('[data-slot="destino"]')?.textContent ?? '';
const vencimentoDoResto = () => campo('Vencimento do restante');
const faltam = () => [...document.body.querySelectorAll('span')].find((s) => s.textContent.startsWith('Faltam R$'));
const recebimento = () => receberTitulos.mock.calls[0][0].recebimento;

describe('Receber títulos: a lista', () => {
  it('abre com a parcela clicada marcada, o total no valor e no botão, e o foco na janela', async () => {
    await montar();
    expect(corpo()).toContain('Mariana Souza');
    expect(corpo()).toContain('Clube+ Flow');
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('false');
    expect(caixa('Parcela 4 de 10').getAttribute('aria-checked')).toBe('true');
    expect(receber().textContent).toBe('Continuar');
    expect(campo('Valor recebido').value).toBe('273,90');
    // Numa opção, o anel de foco pareceria uma escolha já feita.
    expect(document.activeElement).toBe(document.body.querySelector('[role="dialog"]'));
    await escolherForma('Dinheiro');
    expect(receber().textContent).toBe('Receber R$ 273,90');
  });

  it('mudar de passo leva o foco à pergunta do passo', async () => {
    await montar();
    await clicar(receber());
    expect(passoAtual()).toBe('forma');
    expect(document.activeElement.textContent).toBe('Como foi pago?');
  });

  it('a caixa tem o nome do título e também o vencimento e o valor', async () => {
    await montar();
    const nome = caixa('Parcela 3 de 10').labels[0].textContent;
    expect(nome).toContain('Venceu em 05/11/2026, há 25 dias');
    expect(nome).toContain('R$ 273,90');
    expect(caixa('Parcela 3 de 10').hasAttribute('aria-label')).toBe(false);
  });

  it('abre com os títulos de `marcados` marcados, e o valor soma os dois', async () => {
    await montar({ titulo: T3, marcados: ['t3', 't4'] });
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 4 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 5 de 10').getAttribute('aria-checked')).toBe('false');
    expect(campo('Valor recebido').value).toBe('547,80');
  });

  it('id de `marcados` fora da lista é ignorado', async () => {
    await montar({ titulo: T3, marcados: ['t3', 'sumiu'] });
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('true');
    expect(campo('Valor recebido').value).toBe('273,90');
  });

  it('uma parcela só aparece sem caixa de marcar', async () => {
    await montar({ titulos: null });
    expect(document.body.querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    expect(corpo()).toContain('Parcela 4 de 10');
    await escolherForma('Dinheiro');
    await confirmar();
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t4']);
  });

  it('marcar títulos soma o valor, enquanto ninguém digitou nele', async () => {
    await montar();
    await marcar('Parcela 5 de 10');
    expect(campo('Valor recebido').value).toBe('547,80');
    await escolherForma('Dinheiro');
    expect(receber().textContent).toBe('Receber R$ 547,80');
  });

  it('o valor digitado vale, mesmo mudando a seleção', async () => {
    await montar();
    await digitarValor('100,00');
    await marcar('Parcela 5 de 10');
    expect(campo('Valor recebido').value).toBe('100,00');
  });

  it('sem nenhum título marcado, o rodapé pede um', async () => {
    await montar();
    await marcar('Parcela 4 de 10');
    expect(status()).toBe('Marque ao menos uma parcela.');
    expect(desligado(receber())).toBe(true);
  });

  it('título vencido mostra os dias de atraso e o aviso de que não há juros', async () => {
    await montar();
    expect(corpo()).toContain('Venceu em 05/11/2026, há 25 dias');
    expect(corpo()).not.toContain('sem juros');
    await marcar('Parcela 3 de 10');
    expect(corpo()).toContain('sem juros nem multa por atraso');
  });
});

describe('Receber títulos: as formas de pagamento', () => {
  it('cada forma e cada bandeira tem o desenho escondido, e o nome é só o texto', async () => {
    await montar();
    await irPara('forma');
    for (const nome of ['Crédito', 'Débito', 'Pix ou depósito', 'Dinheiro', 'Boleto', 'Transferência']) {
      expect(opcao(nome), nome).toBeTruthy();
      expect(opcao(nome).querySelector('[data-slot="forma-icone"]').getAttribute('aria-hidden')).toBe('true');
    }
    await escolherForma('Crédito');
    for (const nome of ['Visa', 'Mastercard', 'Elo', 'Hipercard', 'Amex', 'Outra']) {
      expect(opcao(nome), nome).toBeTruthy();
      const marca = opcao(nome).querySelector('[data-slot="bandeira-marca"]');
      expect(marca.getAttribute('aria-hidden')).toBe('true');
      expect(marca.dataset.bandeira).toBe(nome === 'Amex' ? 'American Express' : nome);
      expect(marca.textContent).toBe('');
    }
  });

  it('sem forma, o rodapé pede a forma e o botão fica desligado', async () => {
    await montar();
    await irPara('forma');
    expect(status()).toBe('Escolha a forma de pagamento.');
    expect(desligado(receber())).toBe(true);
    expect(document.body.querySelectorAll('[data-passo] [aria-pressed="true"]')).toHaveLength(0);
  });

  it('crédito pede a bandeira, as vezes com o valor da parcela e os códigos do papel', async () => {
    await montar();
    await escolherForma('Crédito');
    expect(passoAtual()).toBe('bandeira');
    expect(status()).toBe('Escolha a bandeira do cartão.');
    await escolherBandeira('Mastercard');
    expect(passoAtual()).toBe('vezes');
    const vezes = [...document.body.querySelectorAll('[data-passo] button')];
    expect(vezes).toHaveLength(10);
    expect(vezes[0].getAttribute('aria-label')).toBe('À vista, R$ 273,90');
    expect(vezes[2].getAttribute('aria-label')).toBe('3 vezes de R$ 91,30');
    expect(vezes[2].textContent).toBe('3xR$ 91,30');
    await escolherVezes(3);
    expect(passoAtual()).toBe('codigos');
    // Autorização e NSU são opcionais; o código aceita letras.
    expect(status()).toBe('Sem o papel agora? Dá para continuar e completar depois.');
    expect(desligado(receber())).toBe(false);
    await digitar(campo('Autorização'), 'ab-12 c');
    expect(campo('Autorização').value).toBe('AB12C');
    await digitar(campo('NSU'), '77');
    expect(status()).toBe('');
  });

  it('sem regra no contrato, o crédito vai a 12x', async () => {
    await montar({ contrato: { planName: 'Clube+ Flow' } });
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    expect(document.body.querySelectorAll('[data-passo] button')).toHaveLength(12);
  });

  it('débito é só à vista', async () => {
    await montar();
    await escolherForma('Débito');
    await escolherBandeira('Visa');
    expect(passoAtual()).toBe('codigos');
    await confirmar();
    expect(recebimento().forma).toBe('Cartão de débito');
    expect(recebimento().vezesCartao).toBeNull();
  });

  it('o Pix pede o ID da transação na conferência, e ele vai em detalhe', async () => {
    await montar();
    await escolherForma('Pix ou depósito');
    expect(passoAtual()).toBe('conferir');
    expect(status()).toBe('');
    expect(campo('Autorização')).toBeNull();
    await digitar(campo('ID da transação'), 'E123');
    await confirmar();
    expect(recebimento().forma).toBe('Pix');
    expect(recebimento().detalhe).toBe('E123');
  });

  it('Boleto e Transferência têm cada um o seu campo, e trocar de forma apaga o da anterior', async () => {
    await montar();
    await escolherForma('Boleto');
    await digitar(campo('Nº do documento'), '99');
    await escolherForma('Transferência');
    expect(campo('Nº do documento')).toBeNull();
    expect(campo('Banco de origem').value).toBe('');
    await confirmar();
    expect(recebimento().forma).toBe('Transferência');
    expect(recebimento().detalhe).toBe('');
  });

  it('o dinheiro não tem detalhe nem passo do cartão', async () => {
    await montar();
    await escolherForma('Boleto');
    await escolherForma('Dinheiro');
    expect(passoAtual()).toBe('conferir');
    for (const nome of ['ID da transação', 'Nº do documento', 'Banco de origem']) expect(campo(nome), nome).toBeNull();
    expect(document.body.querySelector('nav[aria-label="Passos"]').textContent).not.toContain('Bandeira');
  });

  it('do crédito para o débito, a bandeira fica e as vezes voltam a 1', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await escolherVezes(3);
    await escolherForma('Débito');
    expect(opcao('Visa').getAttribute('aria-pressed')).toBe('true');
    await escolherForma('Crédito');
    await irPara('vezes');
    expect(opcao('À vista, R$ 273,90').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('Receber títulos: o cartão de outra pessoa', () => {
  it('só aparece no cartão e traz a nota do contrato', async () => {
    await montar();
    await escolherForma('Pix ou depósito');
    expect(document.body.querySelector('[role="switch"]')).toBeNull();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await terceiro();
    expect(corpo()).toContain('O contrato trata de cartão de terceiro. Confira a cláusula antes de aceitar');
  });

  it('aberto, pede nome e CPF do titular, e o CPF inválido avisa ligado ao campo', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await terceiro();
    expect(status()).toBe('Informe o nome do titular do cartão.');
    await digitar(campo('Nome do titular'), 'João Souza');
    expect(status()).toBe('Informe um CPF válido do titular do cartão.');
    await digitar(campo('CPF do titular'), '11111111111');
    expect(campo('CPF do titular').value).toBe('111.111.111-11');
    const aviso = document.getElementById(campo('CPF do titular').getAttribute('aria-describedby'));
    expect(aviso.textContent).toContain('CPF inválido');
    expect(desligado(receber())).toBe(true);
    await digitar(campo('CPF do titular'), CPF_OK);
    expect(desligado(receber())).toBe(false);
  });

  it('grava o titular, e tirar o cartão de outra pessoa apaga nome e CPF', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await terceiro();
    await titular('João Souza', CPF_OK);
    await terceiro();
    await terceiro();
    expect(campo('Nome do titular').value).toBe('');
    expect(campo('CPF do titular').value).toBe('');
    await titular('João Souza', CPF_OK);
    await confirmar();
    expect(recebimento().titularNome).toBe('João Souza');
    expect(recebimento().titularCpf).toBe(CPF_OK);
  });

  it('trocar para uma forma sem cartão apaga o titular', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await terceiro();
    await digitar(campo('Nome do titular'), 'João Souza');
    await escolherForma('Dinheiro');
    await confirmar();
    expect(recebimento().titularNome).toBeNull();
    expect(recebimento().titularCpf).toBeNull();
    expect(recebimento().bandeira).toBeNull();
  });

  it('o CPF só aparece no valor do próprio campo, nunca em atributo', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await terceiro();
    await titular('João Souza', CPF_OK);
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
  it('o dia começa em hoje, não passa de hoje e se lê como texto', async () => {
    await montar();
    expect(opcao('Hoje').getAttribute('aria-pressed')).toBe('true');
    expect(campo('Data do recebimento')).toBeNull();
    await dia('Outro dia');
    const data = () => campo('Data do recebimento');
    const texto = () => data().parentElement.textContent;
    expect(data().value).toBe('2026-11-30');
    expect(data().max).toBe('2026-11-30');
    expect(texto()).toBe('Hoje');
    await digitar(data(), '2026-11-20');
    expect(texto()).toBe('20/11/2026');
    await digitar(data(), '');
    expect(texto()).toBe('Escolher');
    expect(status()).toBe('Informe a data do recebimento.');
    await digitar(data(), '2026-12-01');
    expect(status()).toBe('A data do recebimento não pode ser futura.');
    expect(desligado(receber())).toBe(true);
    await dia('Ontem');
    await escolherForma('Dinheiro');
    await confirmar();
    expect(recebimento().data).toBe('2026-11-29');
  });

  it('valor menor mostra o destino de cada título e pede o vencimento do restante', async () => {
    await montar();
    await marcar('Parcela 5 de 10');
    await escolherForma('Pix ou depósito');
    await digitarValor('400,00');
    expect(campo('Valor recebido').value).toBe('400,00');
    expect(destino('Parcela 4 de 10')).toBe('');
    expect(destino('Parcela 5 de 10')).toBe('paga R$ 126,10');
    expect(faltam().textContent).toBe('Faltam R$ 147,80');
    expect(corpo()).toContain('da Parcela 5 de 10, vencem em');
    expect(vencimentoDoResto().value).toBe('2027-01-05');
    await digitar(vencimentoDoResto(), '2026-12-20');
    await confirmar();
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t4', 't5']);
    expect(recebimento().valorCentavos).toBe(40000);
    expect(recebimento().vencimentoRestante).toBe('2026-12-20');
  });

  it('o vencimento padrão do restante nunca é antes de hoje', async () => {
    await montar({ titulo: T3 });
    await escolherForma('Pix ou depósito');
    await digitarValor('100,00');
    expect(vencimentoDoResto().value).toBe('2026-11-30');
  });

  it('um título em ordem fica "em aberto" quando o valor não alcança', async () => {
    await montar();
    await marcar('Parcela 5 de 10');
    await marcar('Parcela 6 de 10');
    await escolherForma('Dinheiro');
    await digitarValor('200,00');
    expect(destino('Parcela 4 de 10')).toBe('paga R$ 200,00');
    expect(destino('Parcela 5 de 10')).toBe('fica em aberto');
    expect(destino('Parcela 6 de 10')).toBe('fica em aberto');
  });

  it('valor acima do total marcado é recusado', async () => {
    await montar();
    await escolherForma('Pix ou depósito');
    await digitarValor('300,00');
    const valor = campo('Valor recebido');
    expect(valor.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(valor.getAttribute('aria-describedby')).textContent).toBe('O valor passa do total das parcelas marcadas.');
    expect(status()).toBe('O valor passa do total das parcelas marcadas.');
    expect(desligado(receber())).toBe(true);
  });

  it('valor igual ao total não pede vencimento nem gera restante', async () => {
    await montar();
    expect(vencimentoDoResto()).toBeNull();
    await escolherForma('Pix ou depósito');
    await confirmar();
    expect(recebimento().vencimentoRestante).toBeNull();
  });

  it('o valor apagado não vira o total sozinho, e o link volta para ele', async () => {
    await montar();
    await escolherForma('Dinheiro');
    await digitarValor('');
    expect(status()).toBe('Informe o valor recebido.');
    expect(desligado(receber())).toBe(true);
    await confirmar();
    expect(passoAtual()).toBe('valor');
    expect(receberTitulos).not.toHaveBeenCalled();
    await clicar(botao('Voltar para R$ 273,90'));
    expect(campo('Valor recebido').value).toBe('273,90');
    expect(document.activeElement).toBe(campo('Valor recebido'));
    expect(status()).toBe('');
  });

  it('digitar o próprio total volta a acompanhar a seleção', async () => {
    await montar();
    await digitarValor('100,00');
    await digitarValor('273,90');
    await marcar('Parcela 5 de 10');
    expect(campo('Valor recebido').value).toBe('547,80');
  });
});

describe('Receber títulos: gravar', () => {
  it('manda os dados certos e mostra o resumo, e só o Fechar chama onDone', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Mastercard');
    await escolherVezes(3);
    await digitar(campo('Autorização'), '048213');
    await digitar(campo('NSU'), '7721045');
    await irPara('conferir');
    await digitar(campo('Observação'), 'Cliente pagou na recepção');
    await confirmar();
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
    expect(corpo()).toContain('Recebido');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(document.body.querySelector('[data-slot="recibo-fechar"]'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('o resumo do pagamento em parte diz o restante e o vencimento', async () => {
    await montar();
    await escolherForma('Pix ou depósito');
    await digitarValor('200,00');
    await digitar(vencimentoDoResto(), '2026-12-20');
    await confirmar();
    expect(corpo()).toContain('Recebido em parte');
    expect(corpo()).toContain('Restante, vence em 20/12/2026R$ 73,90');
  });

  it('o X fecha sem gravar', async () => {
    await montar();
    await clicar(document.body.querySelector('[data-slot="dialog-close"]'));
    expect(receberTitulos).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a falha da gravação aparece em alerta e o botão volta a ligar', async () => {
    receberTitulos.mockRejectedValueOnce(Object.assign(new Error('Essa parcela não está mais em aberto.'), { code: 'nao-aberto' }));
    await montar();
    await escolherForma('Pix ou depósito');
    await confirmar();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Essa parcela não está mais em aberto.');
    expect(desligado(receber())).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('erro sem código mostra a frase genérica', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    receberTitulos.mockRejectedValueOnce(new Error('boom'));
    await montar();
    await escolherForma('Pix ou depósito');
    await confirmar();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Não foi possível salvar. Tente de novo.');
    log.mockRestore();
  });
});

describe('Receber títulos: ordem, clique duplo e resumo', () => {
  it('abrir num título e marcar um anterior paga o anterior primeiro, e a parte cai no clicado', async () => {
    await montar();
    await marcar('Parcela 3 de 10');
    await escolherForma('Pix ou depósito');
    await digitarValor('400,00');
    expect(destino('Parcela 3 de 10')).toBe('');
    expect(destino('Parcela 4 de 10')).toBe('paga R$ 126,10');
    await confirmar();
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t3', 't4']);
  });

  it('a lista fora de ordem é ordenada por ordem e vencimento', async () => {
    await montar({ titulo: T5, titulos: [T6, T5, T3, T4] });
    const nomes = [...document.body.querySelectorAll('label[for^="tit-"]')].map((l) => l.textContent.slice(0, 15));
    expect(nomes).toEqual(['Parcela 3 de 10', 'Parcela 4 de 10', 'Parcela 5 de 10', 'Parcela 6 de 10']);
    for (const n of [6, 4, 3]) await marcar(`Parcela ${n} de 10`);
    await escolherForma('Dinheiro');
    await confirmar();
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['t3', 't4', 't5', 't6']);
  });

  it('a mesma ordem sem empate usa o vencimento', async () => {
    const a = { ...T4, id: 'a', ordem: 1, vencimento: '2026-12-20' };
    const b = { ...T4, id: 'b', ordem: 1, vencimento: '2026-12-05' };
    await montar({ titulo: a, titulos: [a, b] });
    await clicar(document.getElementById('tit-b'));
    await escolherForma('Dinheiro');
    await confirmar();
    expect(receberTitulos.mock.calls[0][0].titulos.map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('dois cliques rápidos em "Receber" gravam uma vez só', async () => {
    let solta;
    receberTitulos.mockImplementationOnce(() => new Promise((r) => { solta = r; }));
    await montar();
    await escolherForma('Pix ou depósito');
    const b = receber();
    await act(async () => { b.click(); b.click(); });
    expect(receberTitulos).toHaveBeenCalledTimes(1);
    await act(async () => { solta(); });
    expect(corpo()).toContain('Recebido');
  });

  it('o resumo mostra só o final do CPF do titular', async () => {
    await montar();
    await escolherForma('Crédito');
    await escolherBandeira('Visa');
    await terceiro();
    await titular('João Souza', CPF_OK);
    await confirmar();
    expect(corpo()).toContain('***.***.***-25');
    expect(corpo()).not.toContain(CPF_OK);
    expect(corpo()).not.toContain(CPF_OK.replace(/\D/g, ''));
  });

  it('os blocos que surgem entram com movimento: aviso de vencida e o que falta', async () => {
    await montar();
    await marcar('Parcela 3 de 10');
    await digitarValor('400,00');
    const aviso = [...document.body.querySelectorAll('p')].find((d) => d.textContent.startsWith('Há parcela vencida'));
    expect(aviso.className).toContain('animate-in');
    expect(faltam().closest('section').className).toContain('animate-in');
  });

  it('o Continuar com algo faltando leva ao que falta', async () => {
    await montar();
    await irPara('forma');
    await clicar(receber());
    expect(passoAtual()).toBe('forma');
    expect(document.activeElement).toBe(opcao('Crédito'));
    await escolherForma('Crédito');
    await clicar(receber());
    expect(document.activeElement).toBe(opcao('Visa'));
    await escolherBandeira('Visa');
    await terceiro();
    await clicar(receber());
    expect(document.activeElement).toBe(campo('Nome do titular'));
    await titular('João Souza');
    await clicar(receber());
    expect(document.activeElement).toBe(campo('CPF do titular'));
    await digitarValor('');
    await clicar(receber());
    expect(document.activeElement).toBe(campo('Valor recebido'));
    expect(receberTitulos).not.toHaveBeenCalled();
  });
});

describe('Receber títulos: muitas parcelas', () => {
  const DEZ = Array.from({ length: 10 }, (_, i) => ({ ...base, id: `p${i + 1}`, rotulo: `${i + 1} de 10`, ordem: i + 1, vencimento: `2027-${String(i + 1).padStart(2, '0')}-05` }));
  const caixas = () => document.body.querySelectorAll('[role="checkbox"]').length;

  it('mostra cinco e a que abriu marcada, que não some ao ser desmarcada', async () => {
    await montar({ titulo: DEZ[7], titulos: DEZ });
    expect(caixas()).toBe(6);
    expect(caixa('Parcela 8 de 10').getAttribute('aria-checked')).toBe('true');
    await marcar('Parcela 8 de 10');
    expect(caixa('Parcela 8 de 10').getAttribute('aria-checked')).toBe('false');
    await clicar(botao('Mostrar mais 4'));
    expect(caixas()).toBe(10);
    expect(botao('Mostrar mais')).toBeNull();
    expect(document.activeElement).toBe(caixa('Parcela 6 de 10'));
  });

  it('"Marcar todas" mostra a lista inteira e "Desmarcar todas" limpa', async () => {
    await montar({ titulo: DEZ[0], titulos: DEZ });
    await clicar(botao('Marcar todas'));
    expect(caixas()).toBe(10);
    expect(campo('Valor recebido').value).toBe('2.739,00');
    await clicar(botao('Desmarcar todas'));
    expect(status()).toBe('Marque ao menos uma parcela.');
  });

  it('até cinco parcelas, a lista aparece inteira', async () => {
    await montar();
    expect(caixas()).toBe(4);
    expect(botao('Mostrar mais')).toBeNull();
  });
});

describe('Receber títulos: a parcela marcada que muda com o pop-up aberto', () => {
  it('troca o total pelo aviso e trava o Receber, em vez de tirar da seleção em silêncio', async () => {
    await montar({ marcados: ['t3', 't4'] });
    await escolherForma('Pix ou depósito');
    expect(desligado(receber())).toBe(false);
    // O t3 foi pago em outra aba: a lista ao vivo chega sem ele.
    await act(async () => {
      root.render(h(ToastContext.Provider, { value: toast },
        h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo: T4, titulos: [T4, T5, T6], contrato: { planName: 'Clube+ Flow', parcelasRegra: 10 }, marcados: ['t3', 't4'], agora: AGORA, onClose, onDone })));
    });
    expect(corpo()).toContain('Uma parcela marcada mudou. Feche e abra de novo.');
    // Nenhum valor no botão: a soma já não é a que a pessoa conferiu.
    expect(receber().textContent).toBe('Receber');
    expect(status()).toBe('Uma parcela marcada mudou. Feche e abra de novo.');
    expect(desligado(receber())).toBe(true);
    await confirmar();
    expect(receberTitulos).not.toHaveBeenCalled();
  });
});

// Johnny, 24/12/2026: na forma de pagamento escolhe o STRONIX Pay, e aí
// aparecem os cartões cadastrados.
describe('STRONIX Pay no Receber', () => {
  const cartao = { bandeira: 'Visa', final: '4242', venceEm: '2030-12' };
  const RECORRENTE = { id: 'k1', planName: 'No Limit', status: 'ativo', recorrenciaRegra: { renova: false }, recorrencia: { status: 'ativa', cartaoId: 'c', cartao } };
  const cobrar = () => clicar(document.body.querySelector('[data-slot="receber"]'));

  it('só aparece com o Pay ligado e no plano com recorrência', async () => {
    await montar({ contrato: RECORRENTE });
    await irPara('forma');
    expect(opcao('STRONIX Pay')).toBeNull();
    await act(async () => { root.unmount(); });
    await montar({ pay: true });
    await irPara('forma');
    expect(opcao('STRONIX Pay')).toBeNull();
    await act(async () => { root.unmount(); });
    await montar({ pay: true, contrato: { ...RECORRENTE, status: 'trancado' } });
    await irPara('forma');
    expect(opcao('STRONIX Pay')).toBeNull();
  });
  it('abre os cartões e cobra a parcela escolhida, uma por vez', async () => {
    chamarPay.mockResolvedValue({ resultado: 'pago', comprovante: null });
    await montar({ pay: true, contrato: RECORRENTE, titulo: T5, marcados: ['t5', 't6'] });
    await escolherForma('STRONIX Pay');
    expect(passoAtual()).toBe('conferir');
    expect(corpo()).toContain('Visa final 4242');
    expect(corpo()).toContain('Vale até 12/2030');
    expect(document.body.querySelector('[data-slot="receber"]').textContent).toBe('Cobrar R$ 273,90 no cartão');
    await cobrar();
    expect(chamarPay).toHaveBeenCalledExactlyOnceWith('pay-rec-cobrar', { contratoId: 'k1', tituloId: 't5' });
    expect(receberTitulos).not.toHaveBeenCalled();
    expect(corpo()).toContain('Visa final 4242');
    expect(document.body.querySelector('[data-slot="receber"]')).toBeNull();
  });
  it('a recusa fica na janela, e dá para receber de outra forma', async () => {
    chamarPay.mockResolvedValue({ resultado: 'recusado', motivo: 'Sem limite no cartão' });
    await montar({ pay: true, contrato: RECORRENTE });
    await escolherForma('STRONIX Pay');
    await cobrar();
    expect(corpo()).toContain('Cartão recusado. Sem limite no cartão. Nada foi cobrado.');
    await escolherForma('Dinheiro');
    expect(corpo()).not.toContain('Cartão recusado');
    await cobrar();
    expect(receberTitulos.mock.calls[0][0].recebimento.forma).toBe('Dinheiro');
  });
  it('sem cartão cadastrado, diz onde mandar o link e não cobra', async () => {
    await montar({ pay: true, contrato: { ...RECORRENTE, recorrencia: { status: 'aguardando' } } });
    await escolherForma('STRONIX Pay');
    expect(corpo()).toContain('Nenhum cartão cadastrado');
    await cobrar();
    expect(chamarPay).not.toHaveBeenCalled();
  });
});
