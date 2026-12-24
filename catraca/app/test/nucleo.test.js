import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { criarNucleo } from '../main/nucleo.js';
import { criarOperadores } from '../main/operadores.js';
import { gravarJson } from '../../src/estado.js';
import { gravarFila } from '../../src/fila.js';

const ALUNOS = {
  ok: true, geradoEm: '2026-12-14T10:00:00.000Z', hoje: '2026-12-14', avisos: {},
  alunos: [
    { leadId: 'L1', nome: 'Mariana Souza', foto: null, idsCliente: [101], avisos: [] },
    { leadId: 'L2', nome: 'Pedro Henrique Lima', foto: null, idsCliente: [202], avisos: [{ tipo: 'parcela', texto: 'Parcela vencida há 9 dias' }] },
  ],
};

function montar({ api, modo = 'recepcao', leitor = null } = {}) {
  const pasta = mkdtempSync(join(tmpdir(), 'nucleo-'));
  mkdirSync(join(pasta, 'agente'));
  const operadores = criarOperadores(join(pasta, 'operadores.json'));
  const { id } = operadores.salvar({ nome: 'Ana Ribeiro', pin: '4821' });
  const agora = () => new Date('2026-12-14T10:42:00Z'); // 07:42 em Brasília
  const nucleo = criarNucleo({ pasta, config: { modo, nome: 'Recepção', leitor: {} }, api, operadores, leitor, agora });
  return { pasta, nucleo, operadorId: id };
}

describe('núcleo do STRONIX Catraca', () => {
  it('guarda a lista de alunos e busca sem acento', async () => {
    const api = vi.fn().mockResolvedValue({ ok: true, corpo: ALUNOS });
    const { nucleo } = montar({ api });
    expect(await nucleo.sincronizarAlunos()).toBe(true);
    expect(nucleo.buscarAlunos('pedro lima').map((a) => a.leadId)).toEqual(['L2']);
    expect(nucleo.buscarAlunos('mariána').map((a) => a.leadId)).toEqual(['L1']);
    expect(nucleo.retrato().conexao.online).toBe(true);
  });

  it('pergunta só o que mudou, junta na lista guardada e pede tudo no botão', async () => {
    const respostas = [
      { ...ALUNOS, versao: 'v1' },
      {
        ok: true, parcial: true, geradoEm: '2026-12-14T10:10:00.000Z', hoje: '2026-12-14', versao: 'v1', avisos: {},
        alunos: [{ leadId: 'L3', nome: 'Ana Dias', foto: null, idsCliente: [101], avisos: [] }], removidos: ['L2'],
        vinculosMudados: [101], presencas: [{ leadId: 'L1', dia: '2026-12-14', hora: '07:10' }],
      },
      { ...ALUNOS, versao: 'v1' },
    ];
    const api = vi.fn(async () => ({ ok: true, corpo: respostas.shift() }));
    const { nucleo, pasta } = montar({ api });
    await Promise.all([nucleo.sincronizarAlunos(), nucleo.sincronizarAlunos()]);
    expect(api.mock.calls.map((c) => c[1])).toEqual([{}, { desde: ALUNOS.geradoEm, versao: 'v1', rever: [] }]);
    const guardada = JSON.parse(readFileSync(join(pasta, 'alunos.json'), 'utf8'));
    expect(guardada.geradoEm).toBe('2026-12-14T10:10:00.000Z');
    expect(guardada.alunos.map((a) => [a.nome, a.idsCliente])).toEqual([['Ana Dias', [101]], ['Mariana Souza', []]]);
    expect(nucleo.aluno('L1').ultimaPresenca).toEqual({ dia: '2026-12-14', hora: '07:10' });
    await nucleo.sincronizarAlunos({ completa: true });
    expect(api.mock.calls.at(-1)[1]).toEqual({});
    expect(nucleo.aluno('L2')).not.toBeNull();
  });

  it('a lista guardada pelo programa antigo, sem a versão, é baixada inteira', async () => {
    const api = vi.fn().mockResolvedValue({ ok: true, corpo: ALUNOS });
    const { nucleo } = montar({ api });
    await nucleo.sincronizarAlunos();
    await nucleo.sincronizarAlunos();
    expect(api.mock.calls.map((c) => c[1])).toEqual([{}, {}]);
  });

  it('as chegadas novas se juntam às de antes, sem repetir ninguém', async () => {
    const c = (leadId, nome, hora) => ({ leadId, nome, foto: null, hora });
    const respostas = [
      { hoje: '2026-12-14', geradoEm: 'g1', chegadas: [c('L1', 'Mariana Souza', '07:20')] },
      { hoje: '2026-12-14', geradoEm: 'g2', parcial: true, chegadas: [c('L1', 'Mariana Souza', '07:20'), c('L2', 'Pedro Henrique Lima', '07:41')] },
    ];
    const api = vi.fn(async () => ({ ok: true, corpo: respostas.shift() }));
    const { nucleo } = montar({ api, modo: 'impressao' });
    await nucleo.buscarChegadas();
    await nucleo.buscarChegadas();
    expect(api.mock.calls.map((x) => x[1])).toEqual([{}, { desde: 'g1' }]);
    expect(nucleo.retrato().passagens.map((p) => p.nome)).toEqual(['Pedro Henrique Lima', 'Mariana Souza']);
  });

  it('mostra quem passou hoje pelo que o agente leu, com as que ainda não subiram', async () => {
    const api = vi.fn().mockResolvedValue({ ok: true, corpo: ALUNOS });
    const { nucleo, pasta } = montar({ api });
    await nucleo.sincronizarAlunos();
    gravarJson(join(pasta, 'agente', 'estado.json'), { vistos: { '2026-12-14': { 101: '07:40', 202: '07:38', 999: '07:10' }, '2026-12-13': { 101: '18:00' } } });
    gravarFila(join(pasta, 'agente', 'fila.jsonl'), [{ idCliente: 202, dia: '2026-12-14', hora: '07:38' }]);
    const r = nucleo.retrato();
    expect(r.passagens.map((p) => [p.hora, p.nome, p.guardada])).toEqual([['07:40', 'Mariana Souza', false], ['07:38', 'Pedro Henrique Lima', true], ['07:10', null, false]]);
    expect(r.contadores).toEqual({ entradas: 3, comAviso: 1, aMao: 0, semCadastro: 1 });
    expect(r.pendentes.passagens).toBe(1);
  });

  it('libera à mão com PIN, tenta abrir pelo leitor e guarda sem internet', async () => {
    const api = vi.fn(async (acao) => (acao === 'catraca-alunos' ? { ok: true, corpo: ALUNOS } : { ok: false, tipo: 'rede', status: 0 }));
    const leitor = { abrir: vi.fn().mockResolvedValue({ ok: true }) };
    const { nucleo, operadorId } = montar({ api, leitor });
    await nucleo.sincronizarAlunos();
    expect((await nucleo.liberar({ leadId: 'L2', motivo: 'O leitor não reconheceu o rosto', operadorId, pin: '0000' })).erro).toBe('PIN errado.');
    expect(leitor.abrir).not.toHaveBeenCalled();
    const r = await nucleo.liberar({ leadId: 'L2', motivo: 'O leitor não reconheceu o rosto', operadorId, pin: '4821' });
    expect(r).toEqual({ ok: true, abriu: true, avisoDoLeitor: null });
    await vi.waitFor(() => expect(api).toHaveBeenCalledWith('catraca-liberacoes', expect.anything()));
    const ret = nucleo.retrato();
    expect(ret.pendentes.liberacoes).toBe(1);
    expect(ret.conexao.online).toBe(false);
    expect(ret.passagens[0]).toMatchObject({ meio: 'mao', nome: 'Pedro Henrique Lima', porNome: 'Ana Ribeiro', guardada: true, hora: '07:42' });
  });

  it('sobe as liberações guardadas quando a internet volta, sem repetir', async () => {
    let online = false;
    const api = vi.fn(async (acao) => {
      if (acao === 'catraca-alunos') return { ok: true, corpo: ALUNOS };
      return online ? { ok: true, corpo: { ok: true, gravadas: 1 } } : { ok: false, tipo: 'rede', status: 0 };
    });
    const { nucleo, operadorId } = montar({ api });
    await nucleo.sincronizarAlunos();
    const r = await nucleo.liberar({ nome: 'Entregador', motivo: 'Entrega ou prestador de serviço', operadorId, pin: '4821' });
    expect(r).toMatchObject({ ok: true, abriu: false, avisoDoLeitor: 'sem_leitor' });
    online = true;
    await nucleo.enviarLiberacoes();
    await nucleo.enviarLiberacoes();
    const envios = api.mock.calls.filter(([a]) => a === 'catraca-liberacoes');
    expect(envios).toHaveLength(2); // a que falhou sem internet e a que subiu; a segunda rodada não tinha nada
    const enviadas = envios.at(-1)[1].liberacoes;
    expect(enviadas[0]).toMatchObject({ leadId: null, nome: 'Entregador', porNome: 'Ana Ribeiro', abriu: false });
    expect(nucleo.retrato().pendentes.liberacoes).toBe(0);
  });

  it('a ficha sem internet sai da guardada', async () => {
    const ficha = { aluno: 'Mariana Souza', proximo: 'a', treinos: [{ id: 'a', nome: 'Treino A', exercicios: [{ nome: 'Supino', series: '3', reps: '10' }] }] };
    let online = true;
    const api = vi.fn(async () => (online ? { ok: true, corpo: { ok: true, ficha } } : { ok: false, tipo: 'rede', status: 0 }));
    const { nucleo } = montar({ api, modo: 'impressao' });
    expect((await nucleo.buscarFicha('L1')).daInternet).toBe(true);
    online = false;
    const r = await nucleo.buscarFicha('L1');
    expect(r.daInternet).toBe(false);
    expect(r.ficha.treinos[0].nome).toBe('Treino A');
    expect((await nucleo.buscarFicha('L9')).erro).toMatch(/sem ficha guardada/);
  });

  it('no modo só impressão, mostra quem chegou pelo Gestão', async () => {
    const api = vi.fn(async (acao) => (acao === 'catraca-chegadas'
      ? { ok: true, corpo: { ok: true, hoje: '2026-12-14', chegadas: [{ leadId: 'L1', nome: 'Mariana Souza', foto: null, hora: '07:40' }] } }
      : { ok: true, corpo: ALUNOS }));
    const { nucleo } = montar({ api, modo: 'impressao' });
    await nucleo.buscarChegadas();
    expect(nucleo.retrato().passagens.map((p) => p.nome)).toEqual(['Mariana Souza']);
  });

  it('guarda o treino impresso, sobe ao Gestão e não reenvia o que já foi', async () => {
    const PROG = '3f2c8d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
    let online = false;
    const api = vi.fn(async (acao, corpo) => {
      if (acao !== 'catraca-treinos-impressos') return { ok: true, corpo: ALUNOS };
      if (!online) return { ok: false, tipo: 'rede', status: 0 };
      return { ok: true, corpo: { ok: true, resultados: corpo.itens.map((i) => ({ id: i.id, resultado: 'gravado' })) } };
    });
    const { nucleo } = montar({ api, modo: 'impressao' });
    nucleo.registrarImpressao({ leadId: 'L1', nome: 'Mariana Souza', programaId: PROG, semana: 3, dia: 2 });
    await vi.waitFor(() => expect(api).toHaveBeenCalledWith('catraca-treinos-impressos', expect.anything()));
    expect(nucleo.retrato().pendentes.impressoes).toBe(1);
    const [, corpo] = api.mock.calls.at(-1);
    expect(corpo.itens).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), leadId: 'L1', programaId: PROG, semana: 3, dia: 2, em: '2026-12-14T10:42:00.000Z' }]);
    online = true;
    await nucleo.enviarImpressoes();
    // O mesmo id volta: o Coach usa como id da sessão e não conta duas vezes.
    expect(api.mock.calls.at(-1)[1].itens[0].id).toBe(corpo.itens[0].id);
    const r = nucleo.retrato();
    expect(r.pendentes.impressoes).toBe(0);
    expect(r.acontecimentos[0].texto).toBe('Treino de Mariana Souza marcado como feito no STRONIX Coach.');
    const chamadas = api.mock.calls.length;
    await nucleo.enviarImpressoes();
    expect(api.mock.calls.length).toBe(chamadas);
  });

  it('o Coach fora do ar segura os treinos impressos sem dizer que caiu a internet', async () => {
    const api = vi.fn(async () => ({ ok: false, tipo: 'servidor', status: 502, erro: 'coach_fora' }));
    const { nucleo } = montar({ api, modo: 'impressao' });
    nucleo.registrarImpressao({ leadId: 'L1', nome: 'Mariana Souza', programaId: '3f2c8d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', semana: 1, dia: 1 });
    await vi.waitFor(() => expect(api).toHaveBeenCalled());
    await nucleo.enviarImpressoes();
    const r = nucleo.retrato();
    expect(r.pendentes.impressoes).toBe(1);
    expect(r.conexao.online).toBeNull();
  });
});
