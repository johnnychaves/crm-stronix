// @vitest-environment jsdom
// Configurações → Academia → Cobrança e taxas: cada campo grava ao sair dele,
// com o problema embaixo e sem gravar o que não passa. A gravação é um dublê.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { clicar, desmontar, digitar, janela, montar as montarPagina, naJanela, rotulado, sair, tela, toast } from './fixtures/paginaDasConfiguracoes.js';

vi.mock('../financeiro/configWrites.js', () => ({ gravarConfigFinanceiro: vi.fn(async () => {}) }));
const lidos = vi.hoisted(() => ({ titulos: [] }));
vi.mock('../../hooks/useTitulosFinanceiro.js', async (original) => ({ ...(await original()), useTitulosVencidos: () => ({ titulos: lidos.titulos, erro: false }) }));
const { gravarConfigFinanceiro } = await import('../financeiro/configWrites.js');
const { CobrancaPagina } = await import('../../views/configuracoes/paginas/CobrancaPagina.jsx');

const appUser = { id: 'g1', name: 'Johnny', role: 'admin' };
const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false };
const montar = (financeiro, props = {}) => montarPagina(CobrancaPagina, { appUser, ...props }, { financeiro });
const trocar = async (campo, texto) => { await digitar(rotulado(campo), texto); await sair(rotulado(campo)); };
const gravou = (campo, valor) => expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo, valor }));
const MULTA = 'Multa, em %';

beforeEach(() => { lidos.titulos = []; });
afterEach(async () => { await desmontar(); vi.clearAllMocks(); });

describe('parcela atrasada', () => {
  it('mostra os valores de agora e o exemplo', async () => {
    await montar(CFG);
    expect(rotulado(MULTA).value).toBe('2');
    expect(rotulado('Juros ao mês, em %').value).toBe('1');
    expect(document.querySelector('[data-slot="exemplo"]').textContent).toBe('R$ 100,00 com 10 dias de atraso viram R$ 102,33.');
  });

  it('a nota fiscal mora na Loja: aqui fica só o caminho até ela', async () => {
    await montar(CFG, { notaFiscalHref: '/acad/loja/nota-fiscal' });
    expect(document.querySelector('a[href="/acad/loja/nota-fiscal"]')).toBeTruthy();
  });

  it('grava ao sair do campo, com o número lido', async () => {
    await montar(CFG);
    await trocar(MULTA, '2,5');
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'multaPercent', valor: 2.5, appUser }));
    expect(toast.success).toHaveBeenCalledWith('Salvo.');
  });

  it('não grava o valor que não passa, e diz o problema', async () => {
    await montar(CFG);
    await trocar(MULTA, '25');
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]').textContent).toBe('Use um número de 0 a 20.');
    expect(rotulado(MULTA).value).toBe('2');
  });

  it('sem mudança não grava; vazio grava null', async () => {
    await montar(CFG);
    await sair(rotulado(MULTA));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    await trocar('Juros ao mês, em %', '');
    gravou('jurosMesPercent', null);
  });

  it('sem configuração, diz que o cliente paga só a parcela', async () => {
    await montar({ ...CFG, multaPercent: null, jurosMesPercent: null });
    expect(document.querySelector('[data-slot="exemplo"]').textContent).toBe('Sem multa e sem juros, o cliente paga só o valor da parcela.');
  });

  it('a leitura que falhou não mostra os campos', async () => {
    await montar({ ...CFG, erro: true });
    expect(tela()).toContain('Não deu para ler a configuração. Recarregue a página.');
    expect(document.querySelector('input')).toBe(null);
  });
});

describe('taxa da maquininha', () => {
  const TAXAS = { ...CFG, taxas: { Pix: 0.99, credito: { 1: 3.2 } } };

  it('mostra a taxa de cada forma, e a vez em branco mostra a que vale', async () => {
    await montar(TAXAS);
    expect(rotulado('Pix, em %').value).toBe('0,99');
    expect(rotulado('Dinheiro, em %').value).toBe('');
    expect(rotulado('Crédito em 1x, em %').value).toBe('3,2');
    expect(rotulado('Crédito em 12x, em %').value).toBe('');
    expect(rotulado('Crédito em 12x, em %').placeholder).toBe('3,2');
    expect(rotulado('Crédito em 13x, em %')).toBe(null);
  });

  it('grava a taxa da forma e a da vez', async () => {
    await montar(TAXAS);
    await trocar('Cartão de débito, em %', '1,2');
    gravou('taxas.Cartão de débito', 1.2);
    await trocar('Crédito em 3x, em %', '4,1');
    gravou('taxas.credito.3', 4.1);
  });

  it('não grava taxa acima de 30, e diz o problema', async () => {
    await montar(TAXAS);
    await trocar('Pix, em %', '31');
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alert"]').textContent).toBe('Use um número de 0 a 30.');
  });
});

describe('bloqueio por inadimplência', () => {
  const bloqueio = { ligado: false, dias: 5, recepcao: true, app: true, equipe: true };
  const CHAVE = 'Bloquear quem está devendo';

  it('nasce desligado, e ligar confirma dizendo quantos ficam bloqueados', async () => {
    lidos.titulos = ['2020-01-10', '2020-02-10'].map((vencimento) => ({ leadId: 'a', status: 'aberto', vencimento, valorCentavos: 1 }));
    await montar({ ...CFG, bloqueio });
    expect(rotulado(CHAVE).getAttribute('aria-checked')).toBe('false');
    await clicar(rotulado(CHAVE));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(janela().textContent).toContain('Agora mesmo 1 cliente fica bloqueado.');
    await naJanela('Ligar bloqueio');
    gravou('bloqueio.ligado', true);
  });

  it('desligar também confirma, e cada lugar tem a própria chave', async () => {
    await montar({ ...CFG, bloqueio: { ...bloqueio, ligado: true } });
    await clicar(rotulado('Barrar aula no app'));
    gravou('bloqueio.app', false);
    await clicar(rotulado(CHAVE));
    await naJanela('Voltar');
    expect(gravarConfigFinanceiro).toHaveBeenCalledTimes(1);
  });

  it('os dias vão de 0 a 90', async () => {
    await montar({ ...CFG, bloqueio });
    await trocar('Bloquear depois de, em dias', '91');
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    await trocar('Bloquear depois de, em dias', '0');
    gravou('bloqueio.dias', 0);
  });
});
