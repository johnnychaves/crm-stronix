import { describe, it, expect } from 'vitest';
import {
  assuntoDoTom, fatosDoTreino, gruposDosTreinos, mensagemPronta, origemDaMensagem, preencher, quandoTexto, roteiroDaFalta, textoLiso,
} from '../metaTreinos.js';

const HOJE = '2026-12-31';

describe('a lista que vem do Coach', () => {
  it('separa por grupo, sem o que já saiu e sem grupo desconhecido', () => {
    const g = gruposDosTreinos([
      { id: 'a', grupo: 'mensagens' }, { id: 'b', grupo: 'vencidos' }, { id: 'c', grupo: 'vencidos' }, { id: 'd', grupo: 'novidade' },
    ], ['c']);
    expect(g.mensagens.map((t) => t.id)).toEqual(['a']);
    expect(g.vencidos.map((t) => t.id)).toEqual(['b']);
    expect(gruposDosTreinos(null)).toEqual({ mensagens: [], vencidos: [], vencer: [], avaliacoes: [] });
  });

  it('diz o dia em Brasília', () => {
    expect(quandoTexto('2026-12-31T10:42:00Z', HOJE)).toBe('hoje às 07:42');
    // 01h em UTC ainda é a noite da véspera.
    expect(quandoTexto('2026-12-31T01:10:00Z', HOJE)).toBe('ontem às 22:10');
    expect(quandoTexto('2026-12-28T11:00:00Z', HOJE)).toBe('28/12 às 08:00');
    expect(quandoTexto(null, HOJE)).toBe('');
  });

  it('os fatos do treino e as cores', () => {
    expect(fatosDoTreino({ fato: '**12** de 24 feitos', vence: '2026-12-20' }, HOJE)).toEqual([['Treinos', '12 de 24 feitos'], ['Venceu em', '20/12/2026']]);
    expect(fatosDoTreino({ vence: HOJE }, HOJE)).toEqual([['Vence em', '31/12/2026']]);
    expect(fatosDoTreino({}, HOJE)).toEqual([]);
    expect([assuntoDoTom('bad'), assuntoDoTom('warn'), assuntoDoTom('x')]).toEqual(['grave', 'atencao', 'neutro']);
    expect(origemDaMensagem({ tipo: 'checkin' })).toBe('Check-in da semana');
    expect(textoLiso(null)).toBe('');
  });
});

describe('a mensagem pronta', () => {
  it('preenche os nomes e nunca deixa chave nem vírgula solta', () => {
    const modelo = 'Oi, {nome}! Aqui é {eu}, da {academia}. Tudo bem?';
    expect(preencher(modelo, { nome: 'Bia', eu: 'Ana', academia: 'STRONIX' })).toBe('Oi, Bia! Aqui é Ana, da STRONIX. Tudo bem?');
    expect(preencher(modelo, { nome: 'Bia', eu: 'Ana' })).toBe('Oi, Bia! Aqui é Ana. Tudo bem?');
    expect(preencher(modelo, { nome: 'Bia', academia: 'STRONIX' })).not.toMatch(/[{}]/);
  });

  it('escolhe o roteiro pelo marco da falta e pelo tipo do risco', () => {
    expect(roteiroDaFalta({ urgente: true, tarefa: { marco: 7 } })).toBe('urgente');
    expect([7, 14, 21, 30].map((marco) => roteiroDaFalta({ tarefa: { marco } }))).toEqual(['falta7', 'falta14', 'falta14', 'falta30']);
    expect(roteiroDaFalta({ tarefa: { tipo: 'risco' } }, { risco: { tipo: 'novo' } })).toBe('novo');
    expect(roteiroDaFalta({ tarefa: { tipo: 'risco' } }, { risco: { tipo: 'queda' } })).toBe('risco');
    expect(roteiroDaFalta({})).toBeNull();
  });

  it('sem roteiro não há mensagem', () => {
    const roteiros = { roteiros: { falta7: { objetivo: 'Marcar o dia', mensagens: ['Oi, {nome}!'] } } };
    expect(mensagemPronta(roteiros, 'falta7', { nome: 'Bia' })).toEqual({ objetivo: 'Marcar o dia', mensagens: ['Oi, Bia!'], respostas: [] });
    expect(mensagemPronta(roteiros, 'outro', {})).toBeNull();
    expect(mensagemPronta(null, 'falta7', {})).toBeNull();
  });
});
