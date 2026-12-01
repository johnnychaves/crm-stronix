import { describe, it, expect } from 'vitest';
import { coverageOf } from '../_referralCoverage.js';

const DIA = 86400000;
const AGORA = new Date('2026-11-11T15:00:00Z');
const aluno = (id, over = {}) => ({
  id,
  lifecycleBucket: 'cliente',
  cpf: '529.982.247-25',
  cpfDigits: '52998224725',
  birthDate: new Date('1990-04-23T03:00:00Z'),
  currentContractStatus: 'ativo',
  currentContractStartsAt: new Date(AGORA.getTime() - 60 * DIA),
  currentContractEndsAt: new Date(AGORA.getTime() + 120 * DIA),
  ...over,
});

describe('coverageOf', () => {
  it('conta só clientes com contrato ativo ou a vencer', () => {
    const r = coverageOf([
      aluno('a'),
      aluno('b', { cpfDigits: '11144477735', cpf: '111.444.777-35', currentContractStatus: 'trancado' }),
      aluno('c', { cpfDigits: '39053344705', cpf: '390.533.447-05', lifecycleBucket: 'ativo' }),
    ], AGORA);
    expect(r.clientesAtivos).toBe(1);
    expect(r.prontos).toBe(1);
  });

  it('separa quem não tem CPF, quem tem CPF sem os dígitos derivados e quem não tem nascimento', () => {
    const r = coverageOf([
      aluno('sem-cpf', { cpf: '', cpfDigits: '' }),
      aluno('sem-digitos', { cpfDigits: '', cpf: '111.444.777-35' }),
      aluno('sem-nascimento', { cpfDigits: '11144477735', cpf: '111.444.777-35', birthDate: null }),
    ], AGORA);
    expect(r.semCpf).toEqual(['sem-cpf']);
    expect(r.cpfSemDigitos).toEqual(['sem-digitos']);
    expect(r.semNascimento).toEqual(['sem-nascimento']);
    expect(r.prontos).toBe(0);
  });

  it('aceita o nascimento à meia-noite de um fuso a oeste de Greenwich e UTC, e aponta os outros horários', () => {
    const r = coverageOf([
      aluno('brasilia', { cpfDigits: '52998224725', birthDate: new Date('1990-04-23T03:00:00Z') }),
      aluno('verao', { cpfDigits: '11144477735', birthDate: new Date('1985-11-20T02:00:00Z') }),
      aluno('manaus', { cpfDigits: '12345678909', birthDate: new Date('1990-04-23T04:00:00Z') }),
      aluno('utc', { cpfDigits: '39053344705', birthDate: new Date('1990-04-23T00:00:00Z') }),
      aluno('estranho', { cpfDigits: '71428793860', birthDate: new Date('1990-04-23T15:30:00Z') }),
      // meia-noite em UTC+1: o dia em UTC cairia na véspera
      aluno('leste', { cpfDigits: '98765432100', birthDate: new Date('1990-04-22T23:00:00Z') }),
    ], AGORA);
    expect(r.nascimentoEstranho.sort()).toEqual(['estranho', 'leste']);
  });

  it('CPF gravado com dígito verificador errado é apontado e não conta como pronto', () => {
    const r = coverageOf([aluno('x', { cpfDigits: '52998224726', cpf: '529.982.247-26' })], AGORA);
    expect(r.cpfInvalido).toEqual(['x']);
    expect(r.prontos).toBe(0);
  });

  it('CPF repetido entre clientes ativos sai da conta dos prontos', () => {
    const r = coverageOf([aluno('a'), aluno('b')], AGORA);
    expect(r.cpfRepetido.sort()).toEqual(['a', 'b']);
    expect(r.prontos).toBe(0);
  });

  it('o relatório só leva ids, nunca nome, CPF ou telefone', () => {
    const r = coverageOf([aluno('a', { name: 'Maria Souza', whatsapp: '51987654321' })], AGORA);
    expect(JSON.stringify(r)).not.toMatch(/Maria|52998224725|51987654321/);
  });
});
