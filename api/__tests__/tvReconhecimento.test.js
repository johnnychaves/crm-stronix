import { describe, it, expect } from 'vitest';
import {
  mesesDaJanela, idDoContratoEmUso, alunosDosLeads, montarAcessos, montarAniversariantes, sinalDaCatraca,
} from '../_tvReconhecimento.js';

const AGORA = new Date('2026-12-03T15:00:00Z'); // 12:00 em Brasília
const D = (iso) => new Date(iso);
const ativo = (extra = {}) => ({
  currentPlanName: 'Clube + Start', currentContractStatus: 'ativo',
  currentContractStartsAt: D('2026-01-10T03:00:00Z'), currentContractEndsAt: D('2027-01-10T03:00:00Z'), ...extra,
});

describe('mesesDaJanela', () => {
  it('vai do mês de 4 meses atrás até o mês de hoje', () => {
    expect(mesesDaJanela('2026-12-03')).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  });
  it('vira o ano', () => {
    expect(mesesDaJanela('2027-02-10')).toEqual(['2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });
});

describe('contrato de cada aluno', () => {
  it('renovação que ainda não começou: o plano é o do contrato em uso', () => {
    const lead = ativo({ id: 'l1', name: 'Ana Souza', currentPlanName: 'Clube + Flow', currentContractStartsAt: D('2027-01-11T03:00:00Z'), inUseContractId: 'k0' });
    expect(idDoContratoEmUso(lead, AGORA)).toBe('k0');
    const alunos = alunosDosLeads([lead], new Map([['k0', 'Clube + Start']]), AGORA);
    expect(alunos.get('l1')).toEqual({ nome: 'Ana Souza', contrato: 'Clube + Start' });
  });

  it('sem renovação marcada, o plano é o do último contrato, mesmo vencido', () => {
    const lead = ativo({ id: 'l2', name: 'Bia Lima', currentContractEndsAt: D('2026-06-01T03:00:00Z') });
    expect(idDoContratoEmUso(lead, AGORA)).toBeNull();
    expect(alunosDosLeads([lead], new Map(), AGORA).get('l2')).toEqual({ nome: 'Bia Lima', contrato: 'Clube + Start' });
  });

  it('lead sem contrato fica com contrato null, e lead sem nome fica de fora', () => {
    const alunos = alunosDosLeads([{ id: 'l3', name: ' Caio Reis ' }, { id: 'l4', name: '' }], new Map(), AGORA);
    expect(alunos.get('l3')).toEqual({ nome: 'Caio Reis', contrato: null });
    expect(alunos.has('l4')).toBe(false);
  });
});

describe('montarAcessos', () => {
  const alunos = new Map([['l1', { nome: 'Ana Souza', contrato: 'Clube + Start' }]]);

  it('uma linha por aluno e dia com hora, em ordem', () => {
    const docs = [
      { leadId: 'l1', mes: '2026-12', dias: { '2026-12-02': { hora: '07:10', origens: ['catraca'] }, '2026-12-01': { hora: '18:30', origens: ['catraca'] } } },
    ];
    expect(montarAcessos(docs, alunos)).toEqual([
      { cliente: 'Ana Souza', contrato: 'Clube + Start', quando: '2026-12-01 18:30' },
      { cliente: 'Ana Souza', contrato: 'Clube + Start', quando: '2026-12-02 07:10' },
    ]);
  });

  it('dia sem hora (só pela agenda) e aluno que não existe mais ficam de fora', () => {
    const docs = [
      { leadId: 'l1', mes: '2026-11', dias: { '2026-11-30': { hora: null, origens: ['agenda'] }, '2026-11-29': { origens: ['agenda'] } } },
      { leadId: 'apagado', mes: '2026-11', dias: { '2026-11-30': { hora: '08:00' } } },
    ];
    expect(montarAcessos(docs, alunos)).toEqual([]);
  });

  it('mês de virada: dias de dois documentos do mesmo aluno entram juntos', () => {
    const docs = [
      { leadId: 'l1', mes: '2026-12', dias: { '2026-12-01': { hora: '06:05' } } },
      { leadId: 'l1', mes: '2026-11', dias: { '2026-11-30': { hora: '06:10' } } },
    ];
    expect(montarAcessos(docs, alunos).map((a) => a.quando)).toEqual(['2026-11-30 06:10', '2026-12-01 06:05']);
  });
});

describe('montarAniversariantes', () => {
  it('só quem tem contrato ativo, a vencer ou trancado hoje, com o dia em DD/MM', () => {
    const leads = [
      ativo({ name: 'Ana Souza', birthMonthDay: '12-05' }),
      ativo({ name: 'Bia Lima', birthMonthDay: '12-04', currentContractStatus: 'trancado' }),
      ativo({ name: 'Caio Reis', birthMonthDay: '12-06', currentContractEndsAt: D('2026-11-01T03:00:00Z') }),
      ativo({ name: 'Davi Melo', birthMonthDay: '12-07', currentContractStatus: 'cancelado' }),
      ativo({ name: 'Eva Dias', birthMonthDay: '1207' }),
      { name: 'Fabi Lopes', birthMonthDay: '12-08' },
    ];
    expect(montarAniversariantes(leads, AGORA)).toEqual([
      { nome: 'Bia Lima', dia: '04/12' },
      { nome: 'Ana Souza', dia: '05/12' },
    ]);
  });

  it('deixa o cliente de teste de fora', () => {
    expect(montarAniversariantes([ativo({ name: 'Teste', birthMonthDay: '12-05', teste: true })], AGORA)).toEqual([]);
  });
});

describe('sinalDaCatraca', () => {
  it('devolve os instantes em ISO, aceitando Date e Timestamp', () => {
    const ts = { toDate: () => D('2026-12-03T14:40:00Z') };
    expect(sinalDaCatraca({ lastSeenAt: D('2026-12-03T14:50:00Z'), lastPassAt: ts })).toEqual({
      ultimoSinal: '2026-12-03T14:50:00.000Z', ultimaPassagem: '2026-12-03T14:40:00.000Z',
    });
  });
  it('sem catraca, os dois são null', () => {
    expect(sinalDaCatraca(undefined)).toEqual({ ultimoSinal: null, ultimaPassagem: null });
  });
});
