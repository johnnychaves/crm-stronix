// @vitest-environment jsdom
// As réguas de leads na tela de verdade, em jsdom: a primeira vez com os preços e as réguas escolhidas, o editor com a etapa
// aberta, a prévia preenchida, a recusa de duas mensagens no mesmo dia e a
// gravação.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../mensagens/reguasWrites.js', () => ({
  comecarReguas: vi.fn(async () => 2),
  salvarRegua: vi.fn(async () => {}),
  salvarConfigDasReguas: vi.fn(async () => {}),
  trazerRegua: vi.fn(async () => {}),
  ligarRegua: vi.fn(async () => {}),
  tirarDaRegua: vi.fn(async () => ({ ok: true })),
}));
const estado = { reguas: [], config: { precos: {}, passesSemana: 10, passeEsgotado: 'pular', comecou: false, existe: false }, pronto: true, erro: false };
const tela = { dados: null, erro: null, carregando: false };
vi.mock('../../hooks/useMensagens.js', () => ({ useReguas: () => estado, useTelaDasReguas: () => tela }));
const CANAIS = [
  { id: '0f8e2c1a-1b2c-4d5e-8f90-123456789abc', nome: 'Pré-vendas', telefone: '5551999990000', status: 'CONNECTED', conectado: true },
  { id: '11111111-2222-4333-8444-555555555555', nome: 'Pós-vendas', telefone: '5551988880000', status: 'CONNECTED', conectado: true },
];
vi.mock('../mensagens/numeroZap.js', async (original) => ({ ...(await original()), pedirAoZap: vi.fn(async () => ({ canais: CANAIS })) }));
const { comecarReguas, salvarRegua, ligarRegua, tirarDaRegua, salvarConfigDasReguas } = await import('../mensagens/reguasWrites.js');
const { ReguasLeads } = await import('../../views/mensagens/ReguasLeads.jsx');
const { ReguaEditor } = await import('../../views/mensagens/ReguaEditor.jsx');
const { reguaDoModelo, camposParaGravar } = await import('../mensagens/reguas.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const ajustes = { horaInicio: '08:00', horaFim: '20:00', dias: [1, 2, 3, 4, 5, 6], maxPorAluno: 2 };
const modalities = [{ id: 'm-func', name: 'Funcional', order: 1 }, { id: 'm-pil', name: 'Pilates', order: 2 }];
const freepassTypes = [{ id: 'fp7', name: 'Freepass 7 dias', modalidadeId: 'm-func', kind: 'dias', quantity: 7, padrao: true, ativo: true }];
const config = { precos: { 'm-func': 10900 }, passesSemana: 10, passeEsgotado: 'pular', comecou: true, existe: true };

let root = null;
async function montar(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { modalities, freepassTypes } }, el)));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (el, valor) => {
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set;
  await act(async () => { set.call(el, valor); el.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('primeira vez', () => {
  it('lê o preço, deixa tirar uma régua e cria as marcadas', async () => {
    await montar(h(ReguasLeads, { db: {}, appUser: { id: 'g' }, ajustes, hoje: '2026-12-21' }));
    expect(document.body.textContent).toContain('Traga de volta o lead que esfriou');
    expect(document.body.textContent).toContain('Padrão: Freepass 7 dias, 7 dias');
    expect(document.body.textContent).toContain('Sem freepass nesta modalidade');

    await digitar(document.body.querySelector('input[aria-label="Preço a partir de, Funcional"]'), '109,90');
    const cadastro = [...document.body.querySelectorAll('[role="checkbox"]')].find((b) => b.textContent.includes('Cadastrou e não agendou'));
    await clicar(cadastro);
    await clicar(botao('Criar as réguas'));

    expect(comecarReguas).toHaveBeenCalledTimes(1);
    const arg = comecarReguas.mock.calls[0][0];
    expect(arg.reguaIds).toEqual(['faltou', 'veio']);
    expect(arg.config).toEqual({ precos: { 'm-func': 10990 }, passes: {}, passesSemana: 10, passeEsgotado: 'pular', zapCanalId: null, zapCanalNome: null });
  });

  it('não cria com preço que não fecha', async () => {
    await montar(h(ReguasLeads, { db: {}, appUser: { id: 'g' }, ajustes, hoje: '2026-12-21' }));
    await digitar(document.body.querySelector('input[aria-label="Preço a partir de, Pilates"]'), 'cento e nove');
    await clicar(botao('Criar as réguas'));
    expect(comecarReguas).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('O preço de Pilates não fecha');
  });
});

describe('o editor', () => {
  const regua = () => ({ id: 'veio', ligada: false, ...camposParaGravar(reguaDoModelo('veio')) });
  const abrirEditor = () => montar(h(ReguaEditor, {
    open: true, onClose: vi.fn(), db: {}, appUser: { id: 'g' }, regua: regua(), ajustes, config,
    funnels: [{ id: 'f1', name: 'Comercial' }, { id: 'f2', name: 'Renovações', systemKind: 'renewal' }],
    modalidades: modalities, freepassTypes, academia: 'STRONIX', hoje: '2026-12-21',
  }));

  it('mostra a primeira etapa aberta, a prévia preenchida e só os funis de leads', async () => {
    await abrirEditor();
    expect(document.body.querySelector('input[aria-label="Nome da etapa"]').value).toBe('Como foi a aula?');
    expect(document.body.textContent).toContain('Oi, Bruna! Que bom que você veio hoje. O que achou da aula de Funcional?');
    expect(botao('Comercial')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Renovações');

    const preco = [...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Preço e convite'));
    await clicar(preco);
    expect(document.body.textContent).toContain('os planos de Funcional começam em R$ 109 por mês');
  });

  it('recusa duas mensagens no mesmo dia e aponta a etapa', async () => {
    await abrirEditor();
    await clicar([...document.body.querySelectorAll('button')].find((b) => b.textContent.includes('Despedida')));
    await digitar(document.body.querySelector('input[aria-label="Dias"]'), '2');
    await clicar(botao('Salvar'));
    expect(salvarRegua).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Duas mensagens no dia 2');
  });

  it('grava a régua com a etapa mudada', async () => {
    await abrirEditor();
    await digitar(document.body.querySelector('input[aria-label="Nome da etapa"]'), 'Como foi?');
    await clicar(botao('Salvar'));
    expect(salvarRegua).toHaveBeenCalledTimes(1);
    const { rascunho } = salvarRegua.mock.calls[0][0];
    expect(rascunho.etapas[0].titulo).toBe('Como foi?');
    expect(toast.success).toHaveBeenCalledWith('Régua salva. Ela continua desligada.');
  });
});

describe('ligar e desligar (parte 2)', () => {
  const lista = (ligada) => {
    estado.reguas = [{ id: 'faltou', ligada, ...camposParaGravar(reguaDoModelo('faltou')) }];
    estado.config = config;
    return montar(h(ReguasLeads, { db: {}, appUser: { id: 'g' }, ajustes, funnels: [], academia: 'STRONIX', hoje: '2026-12-21' }));
  };
  afterEach(() => { estado.reguas = []; });

  it('ligar pergunta antes, diz o que acontece e grava com os Ajustes', async () => {
    await lista(false);
    await clicar(document.body.querySelector('[role="switch"]'));
    expect(ligarRegua).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Ligar “Faltou à aula experimental”?');
    expect(document.body.textContent).toContain('A ligação vira uma tarefa na Meta diária do consultor do lead');
    expect(document.body.textContent).toContain('Quem responde QUERO à oferta de passe');
    await clicar(botao('Ligar'));
    expect(ligarRegua).toHaveBeenCalledWith(expect.objectContaining({ id: 'faltou', ligada: true, ajustes }));
  });

  it('desligar não pergunta', async () => {
    await lista(true);
    expect(document.body.querySelector('[role="switch"]').getAttribute('aria-checked')).toBe('true');
    await clicar(document.body.querySelector('[role="switch"]'));
    expect(ligarRegua).toHaveBeenCalledWith(expect.objectContaining({ id: 'faltou', ligada: false }));
  });
});

describe('acompanhamento (parte 4)', () => {
  const linha = (leadId, nome) => ({
    leadId, nome, reguaId: 'faltou', reguaNome: 'Faltou à aula experimental', etapaN: 2, etapaTotal: 5,
    proxima: { em: 1, tipo: 'tarefa', nome: 'Ligação de Ana', quando: 'Hoje' }, situacao: null,
  });
  const montarLista = () => {
    estado.reguas = [{ id: 'faltou', ligada: true, ...camposParaGravar(reguaDoModelo('faltou')) }];
    estado.config = config;
    return montar(h(ReguasLeads, { db: {}, appUser: { id: 'g' }, ajustes, funnels: [], academia: 'STRONIX', hoje: '2026-12-21' }));
  };
  afterEach(() => { estado.reguas = []; tela.dados = null; tela.erro = null; });

  it('mostra os números de 30 dias com a porcentagem sobre quem entrou', async () => {
    tela.dados = { dias: 30, total: 0, linhas: [], resultados: { faltou: { entraram: 20, responderam: 9, marcaram: 5, matricularam: 2, quero: 3 } } };
    await montarLista();
    const faixa = document.body.textContent;
    expect(faixa).toContain('Últimos 30 dias');
    expect(faixa).toContain('Responderam945%');
    expect(faixa).toContain('Marcaram aula525%');
    expect(faixa).toContain('Pediram o passe315%');
    expect(faixa).toContain('Nenhum lead numa régua agora.');
  });

  it('lista quem está na régua e tira depois de confirmar', async () => {
    tela.dados = { dias: 30, total: 2, linhas: [linha('a1', 'Ana Lima'), linha('b2', 'Bruno Reis')], resultados: {} };
    await montarLista();
    expect(document.body.textContent).toContain('Ligação de Ana');
    await clicar(document.body.querySelector('button[aria-label="Tirar Ana Lima da régua"]'));
    expect(tirarDaRegua).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Tirar Ana Lima da régua?');
    await clicar([...document.body.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === 'Tirar da régua'));
    expect(tirarDaRegua).toHaveBeenCalledWith('a1');
    expect(toast.success).toHaveBeenCalledWith('Ana Lima saiu da régua.');
    expect(document.body.querySelector('button[aria-label="Tirar Ana Lima da régua"]')).toBeNull();
    expect(document.body.querySelector('button[aria-label="Tirar Bruno Reis da régua"]')).not.toBeNull();
  });

  it('o freepass escolhido em "Preços e passes" vai junto ao salvar', async () => {
    await montarLista();
    await clicar(botao('Preços e passes'));
    expect(document.body.textContent).toContain('Padrão: Freepass 7 dias, 7 dias');
    await clicar(botao('Salvar'));
    expect(salvarConfigDasReguas).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ passes: {} }) }));
  });

  it('sem número escolhido, as réguas saem pela conversa do lead', async () => {
    await montarLista();
    expect(document.body.textContent).toContain('A mensagem sai na conversa do lead no Stronizap');
    await clicar(botao('Preços e passes'));
    expect(document.body.textContent).toContain('WhatsApp das réguas');
    expect(document.body.textContent).toContain('em que o lead já conversa');
    await clicar(botao('Salvar'));
    expect(salvarConfigDasReguas).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ zapCanalId: null, zapCanalNome: null }) }));
  });

  it('com o Pré-vendas escolhido, a faixa diz o número e salvar mantém a escolha', async () => {
    estado.reguas = [{ id: 'faltou', ligada: true, ...camposParaGravar(reguaDoModelo('faltou')) }];
    estado.config = { ...config, zapCanalId: CANAIS[0].id, zapCanalNome: 'Pré-vendas' };
    await montar(h(ReguasLeads, { db: {}, appUser: { id: 'g' }, ajustes, funnels: [], academia: 'STRONIX', hoje: '2026-12-21' }));
    expect(document.body.textContent).toContain('A mensagem sai pelo número Pré-vendas do Stronizap');
    await clicar(botao('Preços e passes'));
    expect(document.body.textContent).toContain('Sai só pelo número Pré-vendas, (51) 99999-0000.');
    await clicar(botao('Salvar'));
    expect(salvarConfigDasReguas).toHaveBeenCalledWith(expect.objectContaining({
      config: expect.objectContaining({ zapCanalId: CANAIS[0].id, zapCanalNome: 'Pré-vendas' }),
    }));
  });
});
