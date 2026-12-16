// @vitest-environment jsdom
// Configurações → Financeiro → Nota fiscal de serviço (spec
// 2026-12-16-nota-fiscal-design, etapa 1): cada campo grava ao sair dele, o
// que não passa mostra o problema e não grava, e a emissão continua desligada
// até o emissor estar conectado. A gravação é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { configNotaFiscal } from '../notaFiscal/config.js';

vi.mock('../financeiro/configWrites.js', () => ({ gravarConfigFinanceiro: vi.fn(async () => {}) }));
vi.mock('../notaFiscalWrites.js', () => ({ gravarConfigNota: vi.fn(async () => {}) }));
const { gravarConfigNota } = await import('../notaFiscalWrites.js');
const { FinanceiroSection } = await import('../../views/settings/financeiro/FinanceiroSection.jsx');
import { exemploDoRepasse, exemploDoTexto } from '../notaFiscalTela.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'g1', name: 'Johnny', role: 'admin' };
const CNPJ_OK = '11222333000181';

let root = null;
async function montar(notaFiscal) {
  const financeiro = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { credito: {} }, notaFiscal: configNotaFiscal({ notaFiscal }), pronta: true, erro: false };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, h(FinanceiroSection, { db: {}, appUser }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : undefined;
};
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const sair = async (input) => { await act(async () => { input.focus(); input.blur(); }); };
const situacao = () => document.querySelector('[data-slot="situacao-nota"]').textContent;

describe('Configurações → Financeiro → Nota fiscal', () => {
  it('sem nada preenchido: desligada e diz o que falta', async () => {
    await montar(undefined);
    expect(situacao()).toBe('Desligada. Falta preencher: CNPJ da academia e código do serviço. A emissão liga quando o emissor de notas estiver conectado.');
    expect(campo('Município (IBGE)').value).toBe('4314902');
    expect(campo('Primeiro repasse').value).toBe('30');
  });

  it('com os dados prontos, mostra o CNPJ e o código com a pontuação', async () => {
    await montar({ cnpj: CNPJ_OK, codigoTributacao: '060401' });
    expect(situacao()).toBe('Desligada. Os dados estão prontos; a emissão liga quando o emissor de notas estiver conectado.');
    expect(campo('CNPJ').value).toBe('11.222.333/0001-81');
    expect(campo('Código do serviço').value).toBe('06.04.01');
  });

  it('grava o CNPJ só com os números, ao sair do campo', async () => {
    await montar(undefined);
    await digitar(campo('CNPJ'), '11.222.333/0001-81');
    await sair(campo('CNPJ'));
    expect(gravarConfigNota).toHaveBeenCalledWith(expect.objectContaining({ campo: 'cnpj', valor: CNPJ_OK, appUser }));
    expect(toast.success).toHaveBeenCalledWith('Salvo.');
  });

  it('não grava CNPJ que não existe, e diz o problema', async () => {
    await montar(undefined);
    await digitar(campo('CNPJ'), '11.222.333/0001-82');
    await sair(campo('CNPJ'));
    expect(gravarConfigNota).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Esse CNPJ não existe. Confira os números.');
  });

  it('sair sem mudar não grava', async () => {
    await montar({ cnpj: CNPJ_OK });
    await sair(campo('CNPJ'));
    await sair(campo('Descrição do serviço'));
    expect(gravarConfigNota).not.toHaveBeenCalled();
  });

  it('grava o repasse como número e recusa fora do limite', async () => {
    await montar(undefined);
    await digitar(campo('Primeiro repasse'), '2');
    await sair(campo('Primeiro repasse'));
    expect(gravarConfigNota).toHaveBeenCalledWith(expect.objectContaining({ campo: 'repasse.primeiroDias', valor: 2 }));
    await digitar(campo('Os outros, a cada'), '90');
    await sair(campo('Os outros, a cada'));
    expect(gravarConfigNota).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Use um número inteiro de 1 a 60 dias.');
  });

  it('a chave das avulsas grava na hora', async () => {
    await montar(undefined);
    const chave = document.querySelector('[role="switch"]');
    await act(async () => { chave.click(); });
    expect(gravarConfigNota).toHaveBeenCalledWith(expect.objectContaining({ campo: 'avulsas', valor: true }));
  });

  it('escolhe por forma de pagamento: automática, à mão ou não emitir', async () => {
    await montar({ formas: { Pix: 'manual' } });
    const linhas = [...document.querySelectorAll('[data-slot="formas-nota"] li')];
    const opcao = (forma, texto) => [...linhas.find((l) => l.textContent.startsWith(forma)).querySelectorAll('[role="radio"]')]
      .find((r) => r.closest('label').textContent === texto);
    expect(opcao('Pix', 'À mão').getAttribute('aria-checked')).toBe('true');
    expect(opcao('Dinheiro', 'Automática').getAttribute('aria-checked')).toBe('true');
    expect(document.querySelector('[data-slot="aviso-formas"]')).toBe(null);
    await act(async () => { opcao('Dinheiro', 'Não emitir').click(); });
    expect(gravarConfigNota).toHaveBeenCalledWith(expect.objectContaining({ campo: 'formas.Dinheiro', valor: 'nao' }));
  });

  it('com forma sem nota, lembra de confirmar com o contador', async () => {
    await montar({ formas: { Dinheiro: 'nao', Boleto: 'nao' } });
    expect(document.querySelector('[data-slot="aviso-formas"]').textContent)
      .toBe('Sem nota pelo sistema em: Dinheiro e Boleto. A nota de serviço é exigida em qualquer forma de pagamento; confirme com o contador como fica a emissão nessas formas.');
  });

  it('mostra os exemplos do texto e do repasse', async () => {
    await montar(undefined);
    expect(document.querySelector('[data-slot="exemplo-texto"]').textContent)
      .toBe('Exemplo: Mensalidade Plano Anual, parcela 4 de 10, repasse 2 de 10 do cartão.');
    expect(document.querySelector('[data-slot="exemplo-repasse"]').textContent).toMatch(/^Exemplo: um plano de R\$ 1\.200,00 em 10x no cartão, recebido hoje, vira 10 notas de R\$ 120,00\./);
  });
});

describe('os exemplos', () => {
  it('o repasse com a data de hoje', () => {
    expect(exemploDoRepasse({ primeiroDias: 30, intervaloDias: 30 }, '2026-12-16')).toBe(
      'Exemplo: um plano de R$ 1.200,00 em 10x no cartão, recebido hoje, vira 10 notas de R$ 120,00. A primeira sai em 15/01/2027 e a última em 12/10/2027. Sábado e domingo passam para a segunda.',
    );
  });
  it('o texto com outro modelo', () => {
    expect(exemploDoTexto('Aula de {plano} para {aluno}')).toBe('Aula de Plano Anual para Ana Souza');
  });
});
