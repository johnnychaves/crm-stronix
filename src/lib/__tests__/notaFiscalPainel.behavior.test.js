// @vitest-environment jsdom
// A Loja da STRONIX Gestão: a vitrine e a página da nota fiscal de serviço (spec
// 2026-12-16-nota-fiscal-design): cada campo grava ao sair dele, o
// que não passa mostra o problema e não grava, e a emissão continua desligada
// até o emissor estar conectado. A chave que liga é só do gestor e pede
// confirmação. A gravação e o servidor são dublês.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';
import { configNotaFiscal } from '../notaFiscal/config.js';

vi.mock('../../hooks/useComunidade.js', () => ({ useConfigDaComunidade: () => ({ ligada: false, metas: {}, pronta: false, erro: false }), useResumoDaComunidade: () => ({ dados: null, erro: false, reler: () => {} }) }));
vi.mock('../firebase.js', () => ({ auth: { currentUser: null } }));
vi.mock('../notaFiscalWrites.js', () => ({ gravarConfigNota: vi.fn(async () => {}) }));
const servidor = vi.hoisted(() => ({ situacao: null, ligar: null }));
vi.mock('../notaFiscalApi.js', () => ({ pedirNota: vi.fn(async (acao) => (acao === 'nota-situacao' ? servidor.situacao() : servidor.ligar())) }));
const { pedirNota } = await import('../notaFiscalApi.js');
const { gravarConfigNota } = await import('../notaFiscalWrites.js');
const { LojaView } = await import('../../views/loja/LojaView.jsx');
import { exemploDoRepasse, exemploDoTexto } from '../notaFiscalTela.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const ACAD = 'academia-stronix-teste';
const appUser = { id: 'g1', name: 'Johnny', role: 'admin', tenantId: ACAD, tenantModules: ['faltosos'] };
const CNPJ_OK = '11222333000181';

let root = null;
async function montar(notaFiscal, { sub = 'notaFiscal', lido = {}, busca = '', ...props } = {}) {
  const financeiro = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { credito: {} }, notaFiscal: configNotaFiscal({ notaFiscal }), pronta: true, erro: false, ...lido };
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: [`/${ACAD}/loja/nota-fiscal${busca}`] }, h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, h(LojaView, { db: {}, appUser, tenantId: ACAD, sub, ...props })))));
  });
}
beforeEach(() => {
  servidor.situacao = () => ({ conectado: false, ambiente: null });
  servidor.ligar = () => ({ ligada: true });
});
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

const CHAVE = 'Emitir nota fiscal ao receber';
const chaveDaEmissao = () => document.querySelector(`[role="switch"][aria-label="${CHAVE}"]`);
const janela = () => document.querySelector('[role="dialog"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button, a')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const PRONTA = { cnpj: CNPJ_OK, inscricaoMunicipal: '27614921', codigoTributacao: '060401', codigoNbs: '126023000' };

describe('a chave que liga a emissão', () => {
  it('sem o emissor conectado, não liga', async () => {
    await montar(PRONTA);
    expect(chaveDaEmissao().disabled).toBe(true);
  });

  it('com os dados faltando, não liga nem com o emissor conectado', async () => {
    servidor.situacao = () => ({ conectado: true, ambiente: 'producao' });
    await montar({ cnpj: CNPJ_OK });
    expect(chaveDaEmissao().disabled).toBe(true);
    expect(situacao()).toContain('Falta preencher: inscrição municipal, código do serviço e código NBS.');
  });

  it('pronta e conectada: pede confirmação e só depois liga', async () => {
    servidor.situacao = () => ({ conectado: true, ambiente: 'producao' });
    await montar(PRONTA);
    expect(situacao()).toBe('Desligada. Os dados estão prontos: é só ligar.');
    await clicar(chaveDaEmissao());
    expect(janela().textContent).toContain('uma nota de verdade na prefeitura');
    expect(pedirNota).not.toHaveBeenCalledWith('nota-ligar', expect.anything());
    await clicar(botao('Ligar', janela()));
    expect(pedirNota).toHaveBeenCalledWith('nota-ligar', { ligar: true });
    expect(toast.success).toHaveBeenCalledWith('Emissão de notas ligada.');
    expect(janela()).toBe(null);
  });

  it('a recusa do servidor aparece na janela, que fica aberta', async () => {
    servidor.situacao = () => ({ conectado: true, ambiente: 'homologacao' });
    servidor.ligar = () => { throw new Error('O emissor não aceitou a chave.'); };
    await montar(PRONTA);
    await clicar(chaveDaEmissao());
    expect(janela().textContent).toContain('não vale para o fisco');
    await clicar(botao('Ligar', janela()));
    expect(janela().querySelector('[role="alert"]').textContent).toBe('O emissor não aceitou a chave.');
  });

  it('ligada: diz desde quando, leva às notas e desliga com confirmação', async () => {
    servidor.situacao = () => ({ conectado: true, ambiente: 'producao' });
    await montar({ ...PRONTA, ligada: true, desde: '2026-12-22' });
    expect(situacao()).toBe('Ligada desde 22/12/2026. A nota sai sozinha a cada recebimento.');
    expect(botao('Ver as notas').getAttribute('href')).toBe(`/${ACAD}/financeiro/notas-fiscais`);
    await clicar(chaveDaEmissao());
    expect(janela().textContent).toContain('fica sem nota');
    await clicar(botao('Desligar', janela()));
    expect(pedirNota).toHaveBeenCalledWith('nota-ligar', { ligar: false });
  });

  it('quem não é gestor não tem a chave', async () => {
    const bia = { ...appUser, id: 'c1', name: 'Bia', role: 'consultant', acesso: { atende: true, permissoes: ['cfg.contratos'] } };
    await montar(PRONTA, { appUser: bia });
    expect(chaveDaEmissao()).toBe(null);
    expect(campo('CNPJ')).toBeTruthy();
  });
});

describe('a vitrine da Loja da Gestão', () => {
  it('mostra só a nota fiscal, com a chave no cartão, e não pergunta nada ao Stronizap', async () => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    servidor.situacao = () => ({ conectado: true, ambiente: 'producao' });
    await montar(PRONTA, { sub: null });
    expect(document.body.textContent).toContain('Ligue, desligue e configure');
    expect(document.body.textContent).not.toContain('Stronizap');
    expect(botao('Configurar').getAttribute('href')).toBe(`/${ACAD}/loja/nota-fiscal`);
    expect(botao('Ver as notas')).toBe(null);
    await clicar(chaveDaEmissao());
    await clicar(botao('Ligar', janela()));
    expect(pedirNota).toHaveBeenCalledWith('nota-ligar', { ligar: true });
    expect(rede).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('o endereço do Stronizap cai na vitrine', async () => {
    await montar(PRONTA, { sub: 'stronizap' });
    expect(botao('Configurar')).toBeTruthy();
  });

  it('sem a configuração lida, só o cartão da nota espera; com erro, avisa. Nunca mostra "Desligada" por engano', async () => {
    await montar(PRONTA, { sub: null, lido: { pronta: false } });
    expect(document.body.textContent).toContain('Carregando a nota fiscal…');
    expect(chaveDaEmissao()).toBe(null);
    expect(document.body.textContent).toContain('Pesquisas');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar(PRONTA, { lido: { erro: true } });
    expect(document.querySelector('[role="alert"]').textContent).toContain('Recarregue a página.');
    expect(chaveDaEmissao()).toBe(null);
  });
});

describe('a configuração na página da nota fiscal', () => {
  it('grava o imposto no Simples com vírgula e recusa zero', async () => {
    await montar(undefined);
    await digitar(campo('Imposto no Simples'), '6,54');
    await sair(campo('Imposto no Simples'));
    expect(gravarConfigNota).toHaveBeenCalledWith(expect.objectContaining({ campo: 'percentualSimples', valor: 6.54 }));
    await digitar(campo('Imposto no Simples'), '0');
    await sair(campo('Imposto no Simples'));
    expect(gravarConfigNota).toHaveBeenCalledTimes(1);
  });

  it('sem nada preenchido: desligada e diz o que falta', async () => {
    await montar(undefined);
    expect(situacao()).toBe('Desligada. Falta preencher: CNPJ da academia, inscrição municipal, código do serviço e código NBS. A emissão liga quando o emissor de notas estiver conectado.');
    expect(campo('Município (IBGE)').value).toBe('4314902');
    expect(campo('Primeiro repasse').value).toBe('30');
  });

  it('com os dados prontos, mostra o CNPJ e o código com a pontuação', async () => {
    await montar(PRONTA);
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
    const chave = [...document.querySelectorAll('[role="switch"]')].find((x) => x.getAttribute('aria-label') !== CHAVE);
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
      .toBe('Exemplo: Serviços de condicionamento físico na academia. Plano Anual, parcela 4 de 10, repasse 2 de 10 do cartão.');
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

describe('as abas da configuração', () => {
  const aba = (nome) => [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith(nome));
  const aberta = () => document.querySelector('[role="tab"][aria-selected="true"]').textContent;
  const visivel = (el) => !el.closest('[hidden]');
  const trocar = async (nome) => { await act(async () => { aba(nome).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); }); };

  it('abre em Empresa e mostra só os campos da aba', async () => {
    await montar(undefined);
    expect([...document.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Empresa', 'Serviço', 'Texto e valor', 'Formas de pagamento', 'Repasse do cartão']);
    expect(aberta()).toBe('Empresa');
    expect(visivel(campo('CNPJ'))).toBe(true);
    expect(visivel(campo('Código do serviço'))).toBe(false);
    await trocar('Serviço');
    expect(visivel(campo('CNPJ'))).toBe(false);
    expect(visivel(campo('Código do serviço'))).toBe(true);
  });

  it('o endereço escolhe a aba, e a desconhecida abre Empresa', async () => {
    await montar(undefined, { busca: '?aba=cartao' });
    expect(aberta()).toBe('Repasse do cartão');
    await act(async () => { root.unmount(); });
    document.body.innerHTML = '';
    await montar(undefined, { busca: '?aba=outra' });
    expect(aberta()).toBe('Empresa');
  });

  it('o campo que não salvou continua marcado na aba depois da troca', async () => {
    await montar(undefined);
    await digitar(campo('CNPJ'), '123');
    await sair(campo('CNPJ'));
    await trocar('Serviço');
    expect(aba('Empresa').textContent).toBe('Empresa, com um campo não salvo');
    expect(campo('CNPJ').value).toBe('123');
    await digitar(campo('CNPJ'), CNPJ_OK);
    await sair(campo('CNPJ'));
    expect(aba('Empresa').textContent).toBe('Empresa');
  });
});
