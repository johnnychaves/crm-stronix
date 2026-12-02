import { describe, expect, it } from 'vitest';
import {
  celulasDoMes, costumaVir, detalheDoDia, estadoDaAba, faixaDe, idDoMes, juntarDias, mesAntes, mesesAte, presencasEm30, rotuloDoDia, ultimaPresenca,
} from '../faltosos/fichaPresencas.js';

const HOJE = '2026-11-30';
const faltando = (extra = {}) => ({
  status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: false,
  contratoTerminaEm: '2027-03-14', professorId: 'p1',
  tarefa: { status: 'pendente', inicioFalta: '2026-11-14', marco: 14 },
  ...extra,
});

describe('faixaDe', () => {
  it('só existe com o aluno faltando', () => {
    expect(faixaDe(null, HOJE, 'Heloísa')).toBeNull();
    expect(faixaDe(faltando({ status: 'voltou' }), HOJE, 'Heloísa')).toBeNull();
    expect(faixaDe(faltando({ ultimaPresenca: null }), HOJE, 'Heloísa')).toBeNull();
  });

  it('diz os dias, desde quando e quem cuida da tarefa pendente', () => {
    expect(faixaDe(faltando(), HOJE, 'Heloísa')).toEqual({
      dias: 17,
      urgente: false,
      titulo: 'Sem vir há 17 dias, desde 13/11.',
      detalhe: 'O contato está na Meta de Heloísa.',
    });
  });

  it('a tarefa feita no período diz quem fez e quando', () => {
    const f = faixaDe(faltando({ tarefa: { status: 'feita', inicioFalta: '2026-11-14', feitaEm: new Date('2026-11-24T15:00:00Z') } }), HOJE, 'Heloísa');
    expect(f.detalhe).toBe('Heloísa já fez o contato em 24/11.');
  });

  it('a tarefa de outro período não conta, e sem professor diz isso', () => {
    expect(faixaDe(faltando({ tarefa: { status: 'pendente', inicioFalta: '2026-09-01' } }), HOJE, 'Heloísa').detalhe).toBe('');
    expect(faixaDe(faltando({ professorId: null }), HOJE, '').detalhe).toBe('Sem professor ligado.');
    // Professor fora da lista (inativo ou ainda carregando): sem o nome.
    expect(faixaDe(faltando(), HOJE, null).detalhe).toBe('O contato está na Meta do professor.');
  });

  it('no urgente diz quando o contrato termina', () => {
    const f = faixaDe(faltando({ urgente: true, contratoTerminaEm: '2026-12-12' }), HOJE, 'Heloísa');
    expect(f.urgente).toBe(true);
    expect(f.detalhe).toBe('O contrato termina em 12/12, daqui a 12 dias. O contato está na Meta de Heloísa.');
    expect(faixaDe(faltando({ urgente: true, contratoTerminaEm: '2026-11-30' }), HOJE, 'H').detalhe).toMatch(/^O contrato termina hoje\./);
    expect(faixaDe(faltando({ urgente: true, contratoTerminaEm: '2026-12-01' }), HOJE, 'H').detalhe).toMatch(/^O contrato termina amanhã\./);
  });

  it('um dia sem vir fica no singular, e o ano aparece quando é outro', () => {
    expect(faixaDe(faltando({ ultimaPresenca: '2026-11-29' }), HOJE, 'H').titulo).toBe('Sem vir há 1 dia, desde 29/11.');
    expect(faixaDe(faltando({ ultimaPresenca: '2025-12-20' }), '2026-01-05', 'H').titulo).toBe('Sem vir há 16 dias, desde 20/12/2025.');
  });
});

describe('meses e documentos', () => {
  it('lê do mês de hoje até o pedido, no mínimo quatro meses (cobre os 90 dias)', () => {
    expect(mesesAte(HOJE, '2026-11')).toEqual(['2026-11', '2026-10', '2026-09', '2026-08']);
    expect(mesesAte('2026-02-10', '2025-09')).toEqual(['2026-02', '2026-01', '2025-12', '2025-11', '2025-10', '2025-09']);
    expect(mesesAte(HOJE, 'lixo')).toHaveLength(4);
    expect(mesAntes('2026-01', 1)).toBe('2025-12');
    expect(mesAntes('2026-01', -1)).toBe('2026-02');
    expect(idDoMes('L1', '2026-11')).toBe('L1_2026-11');
  });

  it('juntarDias ignora documento sem mês (os semanais antigos) e dia inválido', () => {
    const dias = juntarDias([
      { mes: '2026-11', dias: { '2026-11-13': { hora: '07:04', origens: ['catraca'], modalidades: [] }, lixo: {} } },
      { dias: { '2026-11-02': { hora: '08:00', origens: ['catraca'] } } },
      null,
    ]);
    expect([...dias.keys()]).toEqual(['2026-11-13']);
  });

  it('últimos 30 dias contam hoje e os 29 anteriores', () => {
    const dias = juntarDias([{ mes: '2026-11', dias: { '2026-11-30': {}, '2026-11-01': {} } }, { mes: '2026-10', dias: { '2026-10-31': {} } }]);
    expect(presencasEm30(dias, HOJE)).toBe(2);
  });

  it('a última presença é a maior entre os meses lidos e o estado', () => {
    const dias = juntarDias([{ mes: '2026-11', dias: { '2026-11-10': {} } }]);
    expect(ultimaPresenca(dias, { ultimaPresenca: '2026-11-13' })).toBe('2026-11-13');
    expect(ultimaPresenca(dias, null)).toBe('2026-11-10');
    expect(ultimaPresenca(new Map(), null)).toBeNull();
  });
});

describe('celulasDoMes', () => {
  const dias = juntarDias([{ mes: '2026-11', dias: {
    '2026-11-13': { hora: '07:04', origens: ['catraca'], modalidades: [] },
    '2026-11-11': { hora: '07:00', origens: ['agenda', 'catraca'], modalidades: ['Funcional'] },
    '2026-11-07': { hora: '09:15', origens: ['agenda'], modalidades: ['Funcional'] },
  } }]);

  it('começa na segunda, com o vazio antes do dia 1', () => {
    const { vazios, celulas, presencas } = celulasDoMes('2026-11', dias, { hojeDia: HOJE });
    expect(vazios).toBe(6); // 01/11/2026 é domingo
    expect(celulas).toHaveLength(30);
    expect(presencas).toBe(3);
    expect(celulasDoMes('2026-09', dias, { hojeDia: HOJE }).vazios).toBe(1); // terça
  });

  it('marca o tipo, hoje, o futuro e o trecho sem vir', () => {
    const { celulas } = celulasDoMes('2026-11', dias, { hojeDia: '2026-11-20', semVirDesde: '2026-11-13' });
    const c = (n) => celulas[n - 1];
    expect(c(13).tipo).toBe('catraca');
    expect(c(11).tipo).toBe('ambos');
    expect(c(7).tipo).toBe('agenda');
    expect(c(13).semVir).toBe(false);
    expect(c(14).semVir).toBe(true);
    expect(c(20)).toMatchObject({ hoje: true, semVir: true });
    expect(c(21)).toMatchObject({ futuro: true, semVir: false });
    expect(c(12).semVir).toBe(false);
  });
});

describe('textos do dia', () => {
  const info = { hora: '07:00', origens: ['catraca', 'agenda'], modalidades: ['Funcional'] };
  it('rótulo para o leitor de tela', () => {
    expect(rotuloDoDia('2026-11-11', info, HOJE)).toBe('11/11: catraca às 07h00 e Funcional pela agenda');
    expect(rotuloDoDia('2026-11-07', { hora: '09:15', origens: ['agenda'], modalidades: [] }, HOJE)).toBe('07/11: aula pela agenda às 09h15');
    expect(rotuloDoDia('2026-11-12', null, HOJE)).toBe('12/11: sem presença');
  });
  it('detalhe do dia escolhido', () => {
    expect(detalheDoDia('2026-11-11', info, HOJE)).toBe('11/11, qua. Passou na catraca às 07h00. Aula de Funcional pela agenda.');
    expect(detalheDoDia('2026-11-12', null, HOJE)).toBe('12/11, qui. Sem presença neste dia.');
  });
});

describe('costumaVir', () => {
  // Segunda, quarta e sexta nas 13 semanas antes de hoje (30/11/2026, segunda),
  // e a quinta só uma vez.
  const dias = new Map();
  for (let i = 0; i < 90; i += 1) {
    const d = new Date(Date.UTC(2026, 10, 30 - i)).toISOString().slice(0, 10);
    const w = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (w === 1 || w === 3 || w === 5) dias.set(d, {});
  }
  dias.set('2026-11-26', {});

  it('são os dias da semana com presença em 40% das semanas dos últimos 90 dias', () => {
    expect(costumaVir(dias, HOJE)).toEqual(['seg', 'qua', 'sex']);
    expect(costumaVir(new Map(), HOJE)).toEqual([]);
  });

  it('presença fora dos 90 dias não conta', () => {
    expect(costumaVir(new Map([['2026-08-01', {}]]), HOJE)).toEqual([]);
  });
});

describe('estadoDaAba', () => {
  const RISCO = {
    nivel: 'alto', tipo: 'queda', motivo: 'Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2.',
    antes: 6, agora: 2, queda: 66, semanas: [3, 3, 2, 4, 2, 0], desde: '2026-11-28',
  };
  const dias = juntarDias([{ mes: '2026-11', dias: { '2026-11-28': {}, '2026-11-20': {} } }]);

  it('o faltoso diz há quantos dias não vem', () => {
    const e = estadoDaAba({ estado: faltando(), risco: RISCO, dias, hojeDia: HOJE });
    expect(e).toMatchObject({ tipo: 'falta', titulo: 'Sem vir há 17 dias', semVirDesde: '2026-11-28' });
  });

  it('o risco traz o motivo, desde quando e os três números', () => {
    const e = estadoDaAba({ estado: null, risco: RISCO, dias, hojeDia: HOJE });
    expect(e).toMatchObject({ tipo: 'risco', nivel: 'alto', titulo: 'Risco alto de abandono', semVirDesde: '2026-11-28' });
    expect(e.texto).toBe('Vinha 6 vezes a cada 2 semanas, veio 2 nas últimas 2. Em risco desde 28/11.');
    expect(e.numeros).toEqual([['Antes', '6'], ['Agora', '2'], ['Queda', '66%']]);
  });

  it('diz quando o risco foi medido, e o aluno novo conta os dias da matrícula até hoje', () => {
    expect(estadoDaAba({ estado: null, risco: { ...RISCO, calculadoEm: HOJE }, dias, hojeDia: HOJE }).medido).toBe('Medido hoje de manhã');
    expect(estadoDaAba({ estado: null, risco: { ...RISCO, calculadoEm: '2026-11-27' }, dias, hojeDia: HOJE }).medido).toBe('Medido em 27/11');
    expect(estadoDaAba({ estado: null, risco: RISCO, dias, hojeDia: HOJE }).medido).toBe('');
    const novo = { ...RISCO, tipo: 'novo', motivo: 'Matriculou há 20 dias e não veio nas últimas 2 semanas.', desde: null };
    const e = estadoDaAba({ estado: null, risco: novo, dias, hojeDia: HOJE, clienteSince: new Date('2026-10-26T15:00:00Z') });
    expect(e.texto).toBe('Matriculou há 35 dias e não veio nas últimas 2 semanas.');
  });

  it('o aluno novo em risco não tem os números da queda', () => {
    const e = estadoDaAba({ estado: null, risco: { ...RISCO, nivel: 'medio', tipo: 'novo', antes: null, queda: null, desde: null }, dias, hojeDia: HOJE });
    expect(e.titulo).toBe('Risco médio de abandono');
    expect(e.texto).toBe(RISCO.motivo);
    expect(e.numeros).toBeNull();
  });

  it('sem risco e com presença é "Em dia", com as vezes em 30 dias', () => {
    const e = estadoDaAba({ estado: { status: 'ok' }, risco: null, dias, hojeDia: HOJE });
    expect(e).toMatchObject({ tipo: 'ok', titulo: 'Em dia', texto: 'Veio 2 vezes nos últimos 30 dias.', semVirDesde: null });
  });

  it('sem risco e sem presença no mês não diz "Em dia"', () => {
    const e = estadoDaAba({ estado: null, risco: null, dias: new Map(), hojeDia: HOJE });
    expect(e).toMatchObject({ tipo: 'neutro', titulo: 'Sem presença nos últimos 30 dias' });
  });
});
