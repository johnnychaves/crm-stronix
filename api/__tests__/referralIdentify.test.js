import { describe, it, expect } from 'vitest';
import {
  LINK_ELIGIBLE_STATUSES, birthIsoOf, parseIdentifyInput, isEligibleStudent, matchStudent, cpfRateKey,
} from '../_referralIdentify.js';

const DIA = 86400000;
const AGORA = new Date('2026-11-11T15:00:00Z');
const aluna = (over = {}) => ({
  id: 'aluna-1',
  name: 'Maria Souza',
  lifecycleBucket: 'cliente',
  cpfDigits: '52998224725',
  birthDate: new Date('1990-04-23T03:00:00Z'),
  currentContractStatus: 'ativo',
  currentContractStartsAt: new Date(AGORA.getTime() - 60 * DIA),
  currentContractEndsAt: new Date(AGORA.getTime() + 120 * DIA),
  ...over,
});

describe('birthIsoOf: o dia de calendário do nascimento gravado, lido em UTC', () => {
  it.each([
    ['meia-noite de Brasília (03:00 UTC)', new Date('1990-04-23T03:00:00Z'), '1990-04-23'],
    ['meia-noite de Brasília no horário de verão antigo (02:00 UTC)', new Date('1985-11-20T02:00:00Z'), '1985-11-20'],
    ['meia-noite UTC', new Date('1990-04-23T00:00:00Z'), '1990-04-23'],
    ['Timestamp do Firestore', { toDate: () => new Date('1990-04-23T03:00:00Z') }, '1990-04-23'],
    ['segundos de um Timestamp serializado', { seconds: Math.floor(Date.UTC(1990, 3, 23, 3) / 1000) }, '1990-04-23'],
  ])('%s', (_, valor, esperado) => {
    expect(birthIsoOf(valor)).toBe(esperado);
  });

  it('vazio ou inválido dá null', () => {
    for (const v of [null, undefined, '', 'não é data', new Date('x')]) expect(birthIsoOf(v), String(v)).toBeNull();
  });
});

describe('parseIdentifyInput', () => {
  const agora = AGORA.getTime();

  it('aceita o CPF com máscara e tira os dígitos', () => {
    expect(parseIdentifyInput({ cpf: '529.982.247-25', birthDate: '1990-04-23' }, agora))
      .toEqual({ cpfDigits: '52998224725', birthIso: '1990-04-23' });
  });

  it('CPF com dígito verificador errado vira erro do campo cpf', () => {
    expect(parseIdentifyInput({ cpf: '52998224726', birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
    expect(parseIdentifyInput({ cpf: '', birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
    expect(parseIdentifyInput({ cpf: '11111111111', birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
  });

  it('CPF que não é texto vira erro do campo cpf, mesmo que o texto dentro dele seja um CPF válido', () => {
    for (const cpf of [['529.982.247-25'], { toString: () => '52998224725' }, 52998224725, null, undefined, true]) {
      expect(parseIdentifyInput({ cpf, birthDate: '1990-04-23' }, agora).error?.field, JSON.stringify(cpf)).toBe('cpf');
    }
  });

  it('CPF em array aninhado gigante não estoura a pilha', () => {
    let fundo = ['x'];
    for (let i = 0; i < 100000; i += 1) fundo = [fundo];
    expect(parseIdentifyInput({ cpf: fundo, birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
  });

  it.each([
    ['31 de fevereiro', '1990-02-31'],
    ['formato brasileiro', '23/04/1990'],
    ['futuro', '2026-11-12'],
    ['antes de 1900', '1899-12-31'],
    ['vazio', ''],
    ['não é texto', 12345],
  ])('data inválida (%s) vira erro do campo birthDate', (_, birthDate) => {
    expect(parseIdentifyInput({ cpf: '52998224725', birthDate }, agora).error.field).toBe('birthDate');
  });

  it('hoje é uma data aceita', () => {
    expect(parseIdentifyInput({ cpf: '52998224725', birthDate: '2026-11-11' }, agora).birthIso).toBe('2026-11-11');
  });
});

describe('isEligibleStudent', () => {
  it('só entram os estados da constante', () => {
    expect([...LINK_ELIGIBLE_STATUSES].sort()).toEqual(['a_vencer', 'ativo']);
  });

  it('cliente com contrato ativo entra', () => {
    expect(isEligibleStudent(aluna(), AGORA)).toBe(true);
  });

  it('cliente com contrato a vencer entra', () => {
    expect(isEligibleStudent(aluna({ currentContractEndsAt: new Date(AGORA.getTime() + 5 * DIA) }), AGORA)).toBe(true);
  });

  it('quem renovou antes do vencimento (renovação ainda por começar, contrato em uso valendo) continua elegível', () => {
    const renovou = {
      inUseContractId: 'contrato-em-uso',
      inUseContractStatus: 'ativo',
      inUseContractEndsAt: new Date(AGORA.getTime() + 20 * DIA),
      currentContractStartsAt: new Date(AGORA.getTime() + 21 * DIA),
      currentContractEndsAt: new Date(AGORA.getTime() + 400 * DIA),
      currentContractStatus: 'ativo',
    };
    expect(isEligibleStudent(aluna(renovou), AGORA)).toBe(true);
    // Controle: sem o bloco do contrato em uso, o último contrato é só um agendado.
    expect(isEligibleStudent(aluna({ ...renovou, inUseContractId: null }), AGORA)).toBe(false);
  });

  it.each([
    ['trancado', { currentContractStatus: 'trancado' }],
    ['vencido', { currentContractEndsAt: new Date(AGORA.getTime() - DIA) }],
    ['cancelado', { currentContractStatus: 'cancelado' }],
    ['agendado (ainda não começou)', { currentContractStartsAt: new Date(AGORA.getTime() + 10 * DIA), currentContractEndsAt: new Date(AGORA.getTime() + 400 * DIA) }],
    ['sem contrato', { currentContractStatus: undefined, currentContractStartsAt: undefined, currentContractEndsAt: undefined }],
    ['lead que não virou cliente', { lifecycleBucket: 'ativo' }],
  ])('%s fica de fora', (_, over) => {
    expect(isEligibleStudent(aluna(over), AGORA)).toBe(false);
  });
});

describe('matchStudent', () => {
  const opcoes = { birthIso: '1990-04-23', now: AGORA };

  it('um elegível com o nascimento certo é reconhecido', () => {
    const r = matchStudent([aluna()], opcoes);
    expect(r.ok).toBe(true);
    expect(r.lead.id).toBe('aluna-1');
  });

  it('diz o motivo de cada recusa, para o log', () => {
    expect(matchStudent([], opcoes)).toEqual({ ok: false, reason: 'cpf_nao_achado' });
    expect(matchStudent([aluna()], { ...opcoes, birthIso: '1990-04-24' })).toEqual({ ok: false, reason: 'nascimento' });
    expect(matchStudent([aluna({ currentContractStatus: 'trancado' })], opcoes)).toEqual({ ok: false, reason: 'inelegivel' });
    expect(matchStudent([aluna(), aluna({ id: 'aluna-2' })], opcoes)).toEqual({ ok: false, reason: 'duplicado' });
  });

  it('dois elegíveis com o mesmo CPF e nascimentos diferentes: vale o que bate com o digitado', () => {
    const a = aluna({ id: 'aluna-a', birthDate: new Date('1990-04-23T03:00:00Z') });
    const b = aluna({ id: 'aluna-b', birthDate: new Date('1985-11-20T02:00:00Z') });
    expect(matchStudent([a, b], opcoes)).toMatchObject({ ok: true, lead: { id: 'aluna-a' } });
    expect(matchStudent([a, b], { ...opcoes, birthIso: '1985-11-20' })).toMatchObject({ ok: true, lead: { id: 'aluna-b' } });
  });

  it('um elegível e um vencido com o mesmo nascimento: vale o elegível', () => {
    const vencida = aluna({ id: 'aluna-vencida', currentContractEndsAt: new Date(AGORA.getTime() - 30 * DIA) });
    expect(matchStudent([vencida, aluna()], opcoes)).toMatchObject({ ok: true, lead: { id: 'aluna-1' } });
    expect(matchStudent([aluna(), vencida], opcoes)).toMatchObject({ ok: true, lead: { id: 'aluna-1' } });
  });

  it('CPF repetido com um cadastro que não é aluno ativo reconhece o ativo', () => {
    const antigo = aluna({ id: 'lead-antigo', lifecycleBucket: 'ativo', currentContractStatus: undefined });
    const r = matchStudent([antigo, aluna()], opcoes);
    expect(r.ok).toBe(true);
    expect(r.lead.id).toBe('aluna-1');
  });
});

describe('cpfRateKey', () => {
  it('é estável, não carrega o CPF e muda por academia e por CPF', () => {
    const a = cpfRateKey('segredo', 'academia-a', '52998224725');
    expect(a).toBe(cpfRateKey('segredo', 'academia-a', '52998224725'));
    expect(a.startsWith('referral-identify:cpf:')).toBe(true);
    expect(a).not.toContain('52998224725');
    expect(a).not.toBe(cpfRateKey('segredo', 'academia-b', '52998224725'));
    expect(a).not.toBe(cpfRateKey('segredo', 'academia-a', '11144477735'));
  });

  it('depende do segredo: sem ele, o CPF sairia de uma tabela de hashes', () => {
    expect(cpfRateKey('s1', 'academia-a', '52998224725')).not.toBe(cpfRateKey('s2', 'academia-a', '52998224725'));
  });

  it('sem segredo lança erro', () => {
    expect(() => cpfRateKey('', 'academia-a', '52998224725')).toThrow();
  });
});
