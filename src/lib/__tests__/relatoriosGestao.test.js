// As palavras dos Relatórios da Gestão: a comparação, os nomes e as datas. As
// contas são testadas nos relatorios*.test.js e a tela, no
// relatoriosGestao.behavior.test.js.
import { describe, expect, it } from 'vitest';
import { crmDelta } from '../crm/metrics.js';
import { periodFromParams, previousPeriod } from '../period.js';
import { RELATORIOS_RAIL_IDS } from '../relatoriosRail.js';
import {
  RELATORIOS_DA_GESTAO, comparacao, diasDoGrafico, nomeDoPeriodo, nomesCurtos, quandoDoPeriodo, tituloDaLista,
} from '../relatoriosGestao.js';
import { porDia } from '../relatorios/leads/porDia.js';

const AGORA = new Date(2026, 11, 27, 15, 0);
const em = (params) => { const period = periodFromParams(params, AGORA); return { period, cmp: previousPeriod(period, AGORA), ano: 2026 }; };
const DEZEMBRO = em({});

it('todo relatório da lista tem a definição dele', () => {
  expect(Object.keys(RELATORIOS_DA_GESTAO).sort()).toEqual([...RELATORIOS_RAIL_IDS].sort());
});

describe('comparacao', () => {
  it('diz quanto mudou e contra o quê, com o mês em andamento até o mesmo dia', () => {
    expect(comparacao({ delta: crmDelta(114, 100), ...DEZEMBRO })).toEqual({ sobe: true, bom: true, texto: '14% a mais', fim: 'que até 27 de novembro' });
    expect(comparacao({ delta: crmDelta(80, 100), menos: true, ...em({ monthKey: '2026-10' }) })).toEqual({ sobe: false, bom: true, texto: '20% a menos', fim: 'que setembro' });
    expect(comparacao({ delta: crmDelta(20, 17, { kind: 'pp' }), ...DEZEMBRO }).texto).toBe('3 pontos a mais');
    expect(comparacao({ delta: crmDelta(16, 17, { kind: 'pp' }), ...DEZEMBRO }).texto).toBe('1 ponto a menos');
    expect(comparacao({ delta: crmDelta(8, 5), menos: true, ...DEZEMBRO })).toMatchObject({ sobe: true, bom: false, texto: '3 a mais' });
  });

  it('igual não tem seta, e sem base não aparece', () => {
    expect(comparacao({ delta: crmDelta(5, 5), ...em({ monthKey: '2026-11' }) })).toEqual({ igual: true, texto: 'Igual a outubro', fim: '' });
    expect(comparacao({ delta: crmDelta(5, null), ...DEZEMBRO })).toBeNull();
    expect(comparacao({ delta: null, ...DEZEMBRO })).toBeNull();
  });

  it('a Base diz o saldo do período, e os atalhos têm o comparado deles', () => {
    expect(comparacao({ saldo: -4, ...DEZEMBRO })).toEqual({ sobe: false, bom: false, texto: '4 no período', fim: '' });
    expect(comparacao({ saldo: 0, ...DEZEMBRO })).toBeNull();
    expect(comparacao({ delta: crmDelta(9, 5), ...em({ periodo: 'ontem' }) }).fim).toBe('que anteontem');
    expect(comparacao({ delta: crmDelta(9, 5), ...em({ de: '2026-12-01', ate: '2026-12-10' }) }).fim).toBe('que os 10 dias anteriores');
  });
});

it('o período tem o ano só quando não é o de agora', () => {
  const texto = (p) => [nomeDoPeriodo(em(p).period, 2026), quandoDoPeriodo(em(p).period, 2026)];
  expect(texto({})).toEqual(['Dezembro', ' em dezembro']);
  expect(texto({ monthKey: '2027-01' })).toEqual(['Janeiro de 2027', ' em janeiro de 2027']);
  expect(texto({ periodo: 'semana' })).toEqual(['Esta semana', ', esta semana']);
});

it('o gráfico do mês vai até o último dia, com os que ainda vêm em branco', () => {
  const { period } = DEZEMBRO;
  const dias = diasDoGrafico(porDia([], period, () => null, AGORA), period);
  expect(dias).toHaveLength(31);
  expect(dias.filter((d) => d.today).map((d) => d.key)).toEqual(['2026-12-27']);
});

it('o nome curto separa quem tem o mesmo primeiro nome e deixa inteiro quem não é daqui', () => {
  const curto = nomesCurtos([{ id: '1', name: 'Ana Souza' }, { id: '2', name: 'Ana Lima' }, { id: '3', name: 'Bruno Dias' }]);
  expect(['Ana Souza', 'Bruno Dias', 'Sem responsável', 'Bruno Dias e Ana Lima'].map(curto)).toEqual(['Ana S.', 'Bruno', 'Sem responsável', 'Bruno e Ana L.']);
});

it('o título da lista é o nome do recorte, sem o tipo', () => {
  const conf = RELATORIOS_DA_GESTAO.entrada;
  expect(tituloDaLista(conf, 'Origem: Indicação: amigo')).toBe('Indicação: amigo');
  expect(tituloDaLista(conf, 'Matricularam')).toBe('Matricularam');
  expect(tituloDaLista(conf, null)).toBe('Todos os leads');
});
