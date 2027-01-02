// @vitest-environment jsdom
// Leads e alunos → Faltas e risco (specs 2026-10-02-professor-e-faltosos e
// 2026-12-01-risco-de-abandono): só para o gestor, com o módulo e a
// configuração já lida. Sem catraca, as faltas vêm das planilhas da Next Fit;
// com ela, a importação some e o risco aparece. Grava stronix_config/faltosos
// com merge, um campo por vez. Sem Firebase, e a janela de importação vira um
// marcador.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { setDoc } from 'firebase/firestore';
import { validarCampoDoRisco } from '../faltosos/configuracoes.js';
import { RISCO_PADRAO } from '../faltosos/risco.js';
import { botao, clicar, desmontar, digitar, montar as montarPagina, rotulado, sair, tela, toast } from './fixtures/paginaDasConfiguracoes.js';

// O que as leituras da página devolvem: estados sem professor, leads por id e o
// registro da última importação.
const lido = vi.hoisted(() => ({ faltosos: [], leads: [], registro: null }));
const docsDe = (lista) => ({ docs: lista.map((d) => ({ id: d.id, data: () => d })) });

vi.mock('../firebase.js', () => ({
  appId: 'academia-teste', CONFIG_PATH: 'stronix_config', CONFIG_FALTOSOS_ID: 'faltosos',
  FALTOSOS_PATH: 'stronix_faltosos', LEADS_PATH: 'stronix_leads', IMPORTACOES_NEXTFIT_PATH: 'stronix_importacoes_nextfit',
}));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...caminho) => ({ caminho: caminho.join('/') }),
  collection: (_db, ...caminho) => ({ caminho: caminho.join('/') }),
  query: (ref) => ref,
  where: () => ({}),
  documentId: () => 'id',
  getDocs: vi.fn(async (ref) => docsDe(ref.caminho.endsWith('stronix_faltosos') ? lido.faltosos : lido.leads)),
  getDoc: vi.fn(async () => ({ exists: () => Boolean(lido.registro), data: () => lido.registro })),
  setDoc: vi.fn(async () => {}),
  serverTimestamp: () => 'agora',
}));
vi.mock('../../views/faltosos/importacao/ImportarPlanilhasDialog.jsx', async () => {
  const { createElement } = await import('react');
  return {
    ImportarPlanilhasDialog: ({ onClose }) => createElement('div', { 'data-janela-importacao': '' },
      createElement('button', { type: 'button', onClick: onClose }, 'Fechar a janela')),
  };
});

const { FaltasPagina } = await import('../../views/configuracoes/paginas/FaltasPagina.jsx');

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= function scrollIntoView() {};
Element.prototype.hasPointerCapture ??= () => false;

const PROFESSORES = [
  { id: 'prof-rafa', nome: 'Rafael Menezes', ativo: true },
  { id: 'prof-lu', nome: 'Luana Prado' },
  { id: 'prof-velho', nome: 'Carlos Antigo', ativo: false },
];
const PLANILHA = {
  marcos: [7, 14, 30, 60],
  janelaUrgenteDias: 90,
  professorLinks: [
    { nome: 'RAFAEL MENEZES', professorId: 'prof-rafa' },
    { nome: 'CONTROLE (NÃO ALTERAR)', professorId: null },
    { nome: 'CARLOS ANTIGO', professorId: 'prof-velho' },
  ],
  ultimaImportacao: null,
  pronta: true,
};
const CATRACA = { ...PLANILHA, ultimaContaCatraca: '2026-10-06', risco: RISCO_PADRAO };
const CAMINHO = 'artifacts/academia-teste/public/data/stronix_config/faltosos';
const GESTOR = { id: 'g1', name: 'Bruno', role: 'admin', tenantId: 'academia-teste', tenantModules: ['faltosos'] };

const montar = (faltosos = PLANILHA, appUser = GESTOR) => montarPagina(FaltasPagina, { appUser }, { professores: PROFESSORES, faltosos });
const gravado = () => setDoc.mock.calls.map(([ref, dados, opcoes]) => [ref.caminho, dados, opcoes]);
const gravouSo = (campos) => expect(gravado()).toEqual([[CAMINHO, { ...campos, updatedAt: 'agora' }, { merge: true }]]);
const trocar = async (el, texto) => { await digitar(el, texto); await sair(el); };
const marcos = () => [...document.querySelectorAll('input[aria-label$="chamada, em dias"]')].map((i) => i.value);

beforeEach(() => {
  // 06/10/2026, meio-dia em Brasília: o lembrete de exportação conta até hoje.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-06T15:00:00Z'));
  setDoc.mockClear();
  lido.faltosos = []; lido.leads = []; lido.registro = null;
});
afterEach(async () => {
  await desmontar();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('quem vê', () => {
  it('sem o módulo, e para quem não pode importar faltosos, a página fica vazia', async () => {
    for (const quem of [{ ...GESTOR, tenantModules: [] }, { ...GESTOR, role: 'consultant' }, { ...GESTOR, role: 'professor', professorId: 'prof-rafa' }]) {
      await montar(PLANILHA, quem);
      expect(tela(), quem.role).toBe('');
      await desmontar();
    }
  });
  it('antes de a configuração ser lida, e na falha, nenhum campo aparece', async () => {
    await montar({ ...PLANILHA, pronta: false });
    expect(tela()).toBe('Lendo as regras de falta…');
    await desmontar();
    await montar({ ...PLANILHA, erro: true });
    expect(document.querySelector('[role="alert"]').textContent).toBe('Não deu para ler a configuração dos faltosos. Recarregue a página.');
    expect(document.querySelector('input')).toBeNull();
    expect(botao('Importar planilhas')).toBeUndefined();
  });
});

describe('as chamadas de quem sumiu', () => {
  it('mostra as chamadas e a janela do urgente', async () => {
    await montar();
    expect(marcos()).toEqual(['7', '14', '30', '60']);
    expect(rotulado('Urgente se o contrato vence em, em dias').value).toBe('90');
  });
  it('a chamada nova entra na ordem e grava só os marcos', async () => {
    await montar();
    await clicar(botao('Nova chamada'));
    await trocar(rotulado('Nova chamada, em dias'), '21');
    gravouSo({ marcos: [7, 14, 21, 30, 60] });
    expect(rotulado('Nova chamada, em dias')).toBeNull();
  });
  it('repetida ou fora de 1 a 365 não grava, avisa e deixa o campo aberto', async () => {
    await montar();
    await clicar(botao('Nova chamada'));
    for (const valor of ['14', '400', '0', '7,5']) await trocar(rotulado('Nova chamada, em dias'), valor);
    expect(setDoc).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledTimes(4);
    expect(toast.warning.mock.calls[0][0]).toBe('O marco de 14 dias já existe.');
    expect(rotulado('Nova chamada, em dias')).not.toBeNull();
  });
  it('trocar o dia de uma chamada mantém as outras', async () => {
    await montar();
    await trocar(document.querySelectorAll('input[aria-label$="chamada, em dias"]')[1], '20');
    gravouSo({ marcos: [7, 20, 30, 60] });
  });
  it('com seis chamadas, não cabe outra', async () => {
    await montar({ ...PLANILHA, marcos: [7, 14, 21, 30, 45, 60] });
    expect(botao('Nova chamada')).toBeUndefined();
  });
  it('tirar grava o resto, e a última fica', async () => {
    await montar();
    await clicar(rotulado('Tirar 14 dias'));
    gravouSo({ marcos: [7, 30, 60] });
    await desmontar();
    await montar({ ...PLANILHA, marcos: [7] });
    expect(rotulado('Tirar 7 dias').disabled).toBe(true);
  });
  it('a falha ao gravar avisa e deixa o campo aberto', async () => {
    setDoc.mockRejectedValueOnce(new Error('permission-denied'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await montar();
    await clicar(botao('Nova chamada'));
    await trocar(rotulado('Nova chamada, em dias'), '21');
    expect(toast.error).toHaveBeenCalledWith('Não foi possível salvar os marcos de falta.');
    expect(rotulado('Nova chamada, em dias')).not.toBeNull();
  });
});

describe('a janela do urgente', () => {
  const campo = () => rotulado('Urgente se o contrato vence em, em dias');
  it('salva ao sair do campo e diz quando vale', async () => {
    await montar();
    await trocar(campo(), '120');
    gravouSo({ janelaUrgenteDias: 120 });
    expect(toast.success).toHaveBeenCalledWith('Salvo. Vale a partir da próxima importação.');
  });
  it('o mesmo valor não grava, e o inválido volta para o salvo', async () => {
    await montar();
    await sair(campo());
    await trocar(campo(), '0');
    expect(setDoc).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Informe um número inteiro de dias entre 1 e 365.');
    expect(campo().value).toBe('90');
  });
});

describe('sem catraca: a importação da Next Fit', () => {
  const ULTIMA = {
    id: 'f2026-10-06_p2026-09-29_2026-10-05', dataFaltantes: '2026-10-06', dataFaltantesAnterior: '2026-09-29',
    periodoPresencas: { de: '2026-09-29', ate: '2026-10-05' }, ultimoDiaPresencas: '2026-10-05',
    importadoEm: new Date('2026-10-06T12:12:00Z'), importadoPorNome: 'Johnny',
  };
  it('mostra a última importação e como exportar a próxima', async () => {
    await montar({ ...PLANILHA, ultimaImportacao: ULTIMA });
    expect(tela()).toContain('Última importação: 06/10 às 09:12, por Johnny');
    expect(tela()).toContain('Faltantes de 06/10/2026 · Presenças de 29/09 a 05/10');
    expect(tela()).toContain('Como exportar da Next Fit. Faltantes: exporte com o filtro de 7 dias sem vir. Presenças: exporte de 06/10 até hoje.');
  });
  it('antes da primeira, diz que não há nenhuma e que os nomes vêm dela', async () => {
    await montar({ ...PLANILHA, professorLinks: [] });
    expect(tela()).toContain('Nenhuma importação ainda');
    expect(tela()).toContain('Presenças: exporte a última semana, até hoje.');
    expect(tela()).toContain('Os nomes aparecem depois da primeira importação.');
  });
  it('o botão abre a janela, que só carrega nessa hora, e fechar a tira da tela', async () => {
    await montar();
    expect(document.querySelector('[data-janela-importacao]')).toBeNull();
    await clicar(botao('Importar planilhas'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(document.querySelector('[data-janela-importacao]')).toBeTruthy();
    await clicar(botao('Fechar a janela'));
    expect(document.querySelector('[data-janela-importacao]')).toBeNull();
  });
  it('trocar o professor de um nome grava a lista inteira com só ele mudado', async () => {
    await montar();
    const escolha = (nome) => rotulado(`Professor ligado a ${nome}`);
    expect(escolha('RAFAEL MENEZES').textContent).toBe('Rafael Menezes');
    expect(escolha('CONTROLE (NÃO ALTERAR)').textContent).toBe('Sem professor');
    // O inativo continua na linha que já está ligada a ele.
    expect(escolha('CARLOS ANTIGO').textContent).toBe('Carlos Antigo (inativo)');
    await act(async () => {
      escolha('RAFAEL MENEZES').focus();
      escolha('RAFAEL MENEZES').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    const opcoes = [...document.querySelectorAll('[role="option"]')];
    expect(opcoes.map((o) => o.textContent)).toEqual(['Sem professor', 'Luana Prado', 'Rafael Menezes']);
    await act(async () => { opcoes[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    gravouSo({ professorLinks: [{ nome: 'RAFAEL MENEZES', professorId: 'prof-lu' }, ...PLANILHA.professorLinks.slice(1)] });
  });
  it('lista quem ficou sem professor e o que a importação não achou', async () => {
    lido.faltosos = [{ id: 'l1', status: 'faltando', professorId: null }, { id: 'l2', status: 'voltou', professorId: null }];
    lido.leads = [{ id: 'l1', name: 'Jéssica Lemos' }];
    lido.registro = { naoLigados: [{ nome: 'JOAO PEDRO S. LIMA', telefone: '51996345519', relatorio: 'faltantes' }] };
    await montar({ ...PLANILHA, ultimaImportacao: ULTIMA });
    expect(tela()).toContain('Sem professor (1)');
    expect(tela()).toContain('Jéssica Lemos');
    expect(tela()).toContain('Não achados (1)');
    expect(tela()).toContain('JOAO PEDRO S. LIMA');
  });
});

describe('com a catraca', () => {
  it('troca a importação pela conta da manhã e mostra o risco', async () => {
    lido.faltosos = [{ id: 'l1', status: 'faltando', professorId: null }];
    lido.leads = [{ id: 'l1', name: 'Jéssica Lemos' }];
    lido.registro = { naoLigados: [{ nome: 'JOAO PEDRO S. LIMA', relatorio: 'faltantes' }] };
    await montar({ ...CATRACA, ultimaImportacao: { id: 'f2026-10-01', importadoEm: new Date('2026-10-01T12:00:00Z') } });
    for (const fora of ['Importar planilhas', 'Next Fit', 'JOAO PEDRO']) expect(tela()).not.toContain(fora);
    expect(marcos()).toEqual(['7', '14', '30', '60']);
    expect(tela()).toContain('Jéssica Lemos');
    expect(tela()).toContain('O que mudar aqui vale a partir da conta da manhã seguinte.');
    expect(tela()).not.toMatch(/[—–“”‘’]/);
  });
  it('sem risco gravado, mostra os padrões', async () => {
    await montar({ ...CATRACA, risco: undefined });
    expect(rotulado('Vinha pelo menos, em por semana').value).toBe(String(RISCO_PADRAO.vinhaSemana));
    expect(rotulado('É aluno novo até, em dias').value).toBe(String(RISCO_PADRAO.diasNovo));
  });
  it('grava um campo do risco por vez, e o recusado volta para o salvo', async () => {
    await montar(CATRACA);
    await trocar(rotulado('É aluno novo até, em dias'), '45');
    gravouSo({ risco: { diasNovo: 45 } });
    setDoc.mockClear();
    const vinha = rotulado('Vinha pelo menos, em por semana');
    await trocar(vinha, '99');
    expect(setDoc).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(vinha.value).toBe(String(RISCO_PADRAO.vinhaSemana));
  });
  it('a chave do risco médio grava na hora', async () => {
    await montar(CATRACA);
    await clicar(rotulado('Chamar também no risco médio'));
    gravouSo({ risco: { tarefaMedio: true } });
  });
});

describe('validarCampoDoRisco', () => {
  it('aceita o valor no limite e na ordem', () => {
    expect(validarCampoDoRisco(RISCO_PADRAO, 'vinhaSemana', '4')).toEqual({ valor: 4 });
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoMedio', 3)).toEqual({ valor: 3 });
  });
  it('diz o limite do campo', () => {
    expect(validarCampoDoRisco(RISCO_PADRAO, 'vinhaSemana', '0').erro).toBe('Use um número inteiro de 1 a 7.');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'diasNovo', '200').erro).toBe('Use um número inteiro de 14 a 180.');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'caiuSemana', '').erro).toBe('Use um número inteiro de 0 a 6.');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoAlto', '1,5').erro).toBe('Use um número inteiro de 0 a 10.');
  });
  it('diz a ordem que quebrou', () => {
    expect(validarCampoDoRisco(RISCO_PADRAO, 'caiuSemana', '3').erro).toBe('Precisa ser menos que o que vinha (3 por semana).');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'vinhaSemana', '2').erro).toBe('Precisa ser mais que o que caiu (2 por semana).');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoAlto', '1').erro).toBe('O risco alto do aluno novo precisa ter menos vezes que o médio (1).');
    expect(validarCampoDoRisco(RISCO_PADRAO, 'novoMedio', '0').erro).toBe('O risco médio do aluno novo precisa ter mais vezes que o alto (0).');
  });
});
