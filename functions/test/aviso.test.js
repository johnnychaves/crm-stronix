import { describe, it, expect } from 'vitest';
import { CAMPOS_DO_COACH, coachLigado, deveTentarDeNovo, iguais, mudouAAgenda, mudouParaOCoach } from '../aviso.js';

// Um carimbo como o do firebase-admin (Timestamp): seconds, nanoseconds e toMillis.
const carimbo = (ms) => ({ seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1e6, toMillis: () => ms });

const cliente = {
  lifecycleBucket: 'cliente', name: 'Ana', cpfDigits: '52998224725', whatsapp: '41999990000',
  currentContractId: 'c1', currentContractEndsAt: carimbo(1_800_000_000_000), professorId: 'p1',
  lastInteractionAt: carimbo(1_700_000_000_000), interactionsCount: 3, stage: 'Matrícula',
};

describe('mudouParaOCoach: só o que o Coach mostra dispara o aviso', () => {
  it('cliente novo (venda ou cadastro já cliente) avisa', () => {
    expect(mudouParaOCoach(null, cliente)).toBe(true);
    expect(mudouParaOCoach({ ...cliente, lifecycleBucket: 'lead' }, cliente)).toBe(true);
  });

  it('cliente excluído ou que deixou de ser cliente avisa', () => {
    expect(mudouParaOCoach(cliente, null)).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, lifecycleBucket: 'perdido' })).toBe(true);
  });

  it('nome, CPF, foto, professor e contrato avisam', () => {
    expect(mudouParaOCoach(cliente, { ...cliente, name: 'Ana Souza' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, cpfDigits: '11144477735' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, photoUrl: 'https://firebasestorage.googleapis.com/x' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, professorId: 'p2' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, currentContractEndsAt: carimbo(1_900_000_000_000) })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, currentContractStatus: 'trancado' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, inUseContractId: 'c0' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, currentPlanName: 'Start' })).toBe(true);
    expect(mudouParaOCoach(cliente, { ...cliente, guardian: { phone: '41988887777' } })).toBe(true);
  });

  it('anotação, Meta, fase e carimbo igual não avisam', () => {
    expect(mudouParaOCoach(cliente, { ...cliente, lastInteractionAt: carimbo(1_700_000_100_000), interactionsCount: 4 })).toBe(false);
    expect(mudouParaOCoach(cliente, { ...cliente, stage: 'Renovação' })).toBe(false);
    expect(mudouParaOCoach(cliente, { ...cliente, currentContractEndsAt: carimbo(1_800_000_000_000) })).toBe(false);
    expect(mudouParaOCoach(cliente, { ...cliente })).toBe(false);
  });

  it('lead que nunca foi cliente não avisa', () => {
    const lead = { lifecycleBucket: 'lead', name: 'Bia' };
    expect(mudouParaOCoach(null, lead)).toBe(false);
    expect(mudouParaOCoach(lead, { ...lead, name: 'Bia S.' })).toBe(false);
    expect(mudouParaOCoach(lead, null)).toBe(false);
  });

  it('a lista cobre os campos que o alunoDe lê', () => {
    for (const c of ['name', 'cpf', 'cpfDigits', 'email', 'whatsapp', 'isMinor', 'guardian', 'birthDate', 'sexo', 'photoUrl', 'professorId', 'lifecycleBucket']) {
      expect(CAMPOS_DO_COACH).toContain(c);
    }
  });
});

describe('iguais', () => {
  it('compara por dentro carimbo, data, lista e mapa', () => {
    expect(iguais(carimbo(5000), carimbo(5000))).toBe(true);
    expect(iguais(carimbo(5000), carimbo(6000))).toBe(false);
    expect(iguais(new Date(1), new Date(1))).toBe(true);
    expect(iguais(new Date(1), carimbo(1))).toBe(false);
    expect(iguais({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(iguais({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(iguais([1, 2], [2, 1])).toBe(false);
    expect(iguais(null, undefined)).toBe(false);
  });
});

describe('mudouAAgenda: a aula, o fixo, a grade ou a experimental que mudou', () => {
  const aula = { dia: '2026-12-28', reservas: [{ leadId: 'ana', status: 'marcada' }], atualizadoEm: carimbo(1), atualizadoPorId: 'u1' };

  it('criar, apagar e mudar uma reserva avisam', () => {
    expect(mudouAAgenda(null, aula)).toBe(true);
    expect(mudouAAgenda(aula, null)).toBe(true);
    expect(mudouAAgenda(aula, { ...aula, reservas: [{ leadId: 'ana', status: 'cancelada' }] })).toBe(true);
  });

  it('regravar igual, só com o carimbo novo, não avisa', () => {
    expect(mudouAAgenda(aula, { ...aula, atualizadoEm: carimbo(9), atualizadoPorId: 'u2' })).toBe(false);
    expect(mudouAAgenda(null, null)).toBe(false);
  });
});

describe('coachLigado e deveTentarDeNovo', () => {
  it('só com o Stronix 2.0 e a chave da ponte ativa', () => {
    const coach = { keyHash: 'h', revokedAt: null };
    expect(coachLigado({ modules: ['faltosos'], integrations: { coach } })).toBe(true);
    expect(coachLigado({ modules: [], integrations: { coach } })).toBe(false);
    expect(coachLigado({ modules: ['faltosos'], integrations: { coach: { ...coach, revokedAt: new Date() } } })).toBe(false);
    expect(coachLigado({ modules: ['faltosos'] })).toBe(false);
    expect(coachLigado(null)).toBe(false);
  });

  it('tenta de novo só com o Coach fora do ar', () => {
    expect(deveTentarDeNovo(0)).toBe(true);
    expect(deveTentarDeNovo(503)).toBe(true);
    expect(deveTentarDeNovo(500)).toBe(true);
    expect(deveTentarDeNovo(200)).toBe(false);
    expect(deveTentarDeNovo(401)).toBe(false);
    expect(deveTentarDeNovo(409)).toBe(false);
  });
});
