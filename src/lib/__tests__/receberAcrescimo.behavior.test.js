// @vitest-environment jsdom
// src/lib/__tests__/receberAcrescimo.behavior.test.js
// Multa e juros no Receber (spec 2026-12-01-financeiro-c, Parte 1; desenho 1 do
// mockup): a linha no bloco do valor, a chave que dispensa com motivo, o
// total com o acréscimo e o Ver recebimento. O receberTitulos é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { desligado } from './fixtures/desligado.js';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn(async () => ({})), desfazerRecebimento: vi.fn(async () => {}) }));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn(async () => null) }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');
const { VerRecebimentoModal } = await import('../../modals/VerRecebimentoModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 30/11/2026 às 15h de Brasília. A parcela 3 venceu em 05/11: 25 dias.
// Multa 2% de R$ 273,90 = R$ 5,48; juros 1% ao mês por 25 dias = R$ 2,28.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false };
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const T3 = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto', id: 't3', rotulo: '3 de 10', ordem: 3, vencimento: '2026-11-05' };

let root = null;
async function montar(el, financeiro = CFG) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  // financeiro null é a academia sem configuração (o mesmo que fora do Provider).
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, el))); });
}
const receber = (financeiro) => montar(h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo: T3, titulos: [T3], contrato: { planName: 'Clube+ Flow' }, agora: AGORA, onClose: vi.fn(), onDone: vi.fn() }), financeiro);
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const corpo = () => document.body.textContent;
const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : null;
};
const botaoReceber = () => document.body.querySelector('[data-slot="receber"]');
const motivo = () => document.body.querySelector('select[aria-label="Por que não cobrar?"]');
const escolher = async (select, valor) => { await act(async () => { select.value = valor; select.dispatchEvent(new Event('change', { bubbles: true })); }); };
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const forma = async (nome) => clicar([...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === nome));
const status = () => document.body.querySelector('[role="status"]').textContent;
const bloco = () => document.body.querySelector('[data-slot="acrescimo"]');

describe('Receber: multa e juros', () => {
  it('soma o acréscimo da parcela vencida, com a chave ligada, e o aviso antigo some', async () => {
    await receber();
    expect(bloco().textContent).toContain('Multa (2%)');
    expect(bloco().textContent).toContain('R$ 5,48');
    expect(bloco().textContent).toContain('Juros (1% ao mês, 25 dias)');
    expect(bloco().textContent).toContain('R$ 2,28');
    expect(campo('Cobrar multa e juros').getAttribute('aria-checked')).toBe('true');
    expect(campo('Valor recebido').value).toBe('281,66');
    expect(corpo()).not.toContain('sem juros nem multa');
  });

  it('recebe com o acréscimo', async () => {
    await receber();
    await forma('Pix ou depósito');
    await clicar(botaoReceber());
    const arg = receberTitulos.mock.calls[0][0];
    expect(arg.recebimento.valorCentavos).toBe(28166);
    expect(arg).toMatchObject({ cobrarAcrescimo: true, config: expect.objectContaining({ multaPercent: 2, jurosMesPercent: 1 }) });
    expect(corpo()).toContain('Multa e juros');
    expect(corpo()).toContain('R$ 7,76');
  });

  it('desligar a chave pede o motivo e tira o acréscimo do total', async () => {
    await receber();
    await clicar(campo('Cobrar multa e juros'));
    expect(campo('Valor recebido').value).toBe('273,90');
    await forma('Pix ou depósito');
    expect(status()).toBe('Escreva por que não cobrar a multa e os juros.');
    await escolher(motivo(), 'Primeira vez');
    expect(status()).toBe('');
    await clicar(botaoReceber());
    expect(receberTitulos.mock.calls[0][0]).toMatchObject({ cobrarAcrescimo: false, motivoDispensa: 'Primeira vez' });
    expect(receberTitulos.mock.calls[0][0].recebimento.valorCentavos).toBe(27390);
  });

  it('"Outro motivo" abre o campo livre, e é o texto dele que se grava', async () => {
    await receber();
    await clicar(campo('Cobrar multa e juros'));
    await forma('Dinheiro');
    await escolher(motivo(), 'Outro motivo');
    expect(status()).toBe('Escreva por que não cobrar a multa e os juros.');
    await digitar(document.body.querySelector('[aria-label="Escreva o motivo"]'), '  Sistema fora do ar ');
    await clicar(botaoReceber());
    expect(receberTitulos.mock.calls[0][0].motivoDispensa).toBe('Sistema fora do ar');
    expect(corpo()).toContain('Dispensados: Sistema fora do ar');
  });

  it('ligar a chave de novo esquece o motivo', async () => {
    await receber();
    await clicar(campo('Cobrar multa e juros'));
    await escolher(motivo(), 'Primeira vez');
    await clicar(campo('Cobrar multa e juros'));
    expect(motivo()).toBe(null);
    await forma('Dinheiro');
    await clicar(botaoReceber());
    expect(receberTitulos.mock.calls[0][0]).toMatchObject({ cobrarAcrescimo: true, motivoDispensa: '' });
  });

  it('o valor que não cobre o acréscimo é recusado', async () => {
    await receber();
    await digitar(campo('Valor recebido'), '5,00');
    expect(corpo()).toContain('O valor não cobre a multa e os juros.');
  });

  it('o acréscimo conta até a data do recebimento: pago dentro da tolerância, sem multa', async () => {
    await receber({ ...CFG, toleranciaDias: 3 });
    expect(campo('Valor recebido').value).toBe('281,66');
    await digitar(campo('Dia do pagamento'), '2026-11-07');
    expect(bloco()).toBe(null);
    expect(campo('Valor recebido').value).toBe('273,90');
    await forma('Pix ou depósito');
    await clicar(botaoReceber());
    expect(receberTitulos.mock.calls[0][0].recebimento).toMatchObject({ data: '2026-11-07', valorCentavos: 27390 });
  });

  it('a data do recebimento mais cedo diminui os juros e o valor acompanha', async () => {
    await receber();
    // Pago em 06/11: 1 dia. Juros 1% ao mês de R$ 273,90 por 1 dia = R$ 0,09.
    await digitar(campo('Dia do pagamento'), '2026-11-06');
    expect(bloco().textContent).toContain('R$ 0,09');
    expect(campo('Valor recebido').value).toBe('279,47');
  });

  it('sem multa e juros configurados, fica o aviso de hoje e não há bloco', async () => {
    await receber(null);
    expect(bloco()).toBe(null);
    expect(corpo()).toContain('sem juros nem multa por atraso');
    expect(campo('Valor recebido').value).toBe('273,90');
  });
});

describe('Receber: configuração do Financeiro ainda não lida', () => {
  const comModulo = (financeiro) => montar(h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia', tenantModules: ['faltosos'] }, titulo: T3, titulos: [T3], contrato: { planName: 'Clube+ Flow' }, agora: AGORA, onClose: vi.fn(), onDone: vi.fn() }), financeiro);

  it('carregando: o Receber fica desligado e o rodapé diz por quê', async () => {
    await comModulo({ multaPercent: 0, jurosMesPercent: 0, toleranciaDias: 0, pronta: false, erro: false });
    await forma('Pix ou depósito');
    expect(status()).toBe('Carregando multa e juros…');
    expect(desligado(botaoReceber())).toBe(true);
    await clicar(botaoReceber());
    expect(receberTitulos).not.toHaveBeenCalled();
  });

  it('com erro de leitura: desligado e pede para recarregar', async () => {
    await comModulo({ multaPercent: 0, jurosMesPercent: 0, toleranciaDias: 0, pronta: true, erro: true });
    await forma('Pix ou depósito');
    expect(status()).toBe('Não deu para ler multa e juros. Recarregue a página.');
    expect(desligado(botaoReceber())).toBe(true);
  });

  it('sem o módulo, a configuração não lida não trava o Receber', async () => {
    await receber({ multaPercent: 0, jurosMesPercent: 0, toleranciaDias: 0, pronta: false, erro: false });
    await forma('Pix ou depósito');
    expect(status()).toBe('');
  });

  it('com o módulo e fora do Provider (financeiro null), recebe como hoje', async () => {
    await comModulo(null);
    await forma('Pix ou depósito');
    expect(status()).toBe('');
  });
});

describe('Ver recebimento: multa, juros e dispensa', () => {
  const pago = (recebimento) => ({ ...T3, status: 'pago', recebimento: { forma: 'Pix', data: '2026-11-30', porNome: 'Bia', valorCentavos: 27390, ...recebimento } });
  const ver = (titulo) => montar(h(VerRecebimentoModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo, titulos: [titulo], contrato: { planName: 'Clube+ Flow' }, onClose: vi.fn(), onDone: vi.fn() }));

  it('mostra a multa, os juros e o total recebido', async () => {
    await ver(pago({ multaCentavos: 548, jurosCentavos: 228, acrescimoDispensado: null }));
    expect(corpo()).toContain('Multa');
    expect(corpo()).toContain('R$ 5,48');
    expect(corpo()).toContain('Total recebido');
    expect(corpo()).toContain('R$ 281,66');
  });

  it('mostra a dispensa com o motivo e o valor', async () => {
    await ver(pago({ multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: { motivo: 'Primeira vez', multaCentavos: 548, jurosCentavos: 228 } }));
    expect(corpo()).toContain('Dispensados: Primeira vez (R$ 7,76)');
    expect(corpo()).not.toContain('Total recebido');
  });
});
