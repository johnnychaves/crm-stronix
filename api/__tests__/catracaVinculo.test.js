import { describe, it, expect } from 'vitest';
import {
  cpfDigitos, embaralhar, hashDoCpf, hashDoNome, casarClientes, lerClientes, lerRotulos, HMAC_RE,
} from '../_catracaVinculo.js';
import { MOTIVO_CONFLITO } from '../../src/lib/catracaIntegration.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
const cliente = (idCliente, { cpf = null, nome = null, ativo = true } = {}) => ({
  idCliente, cpf: cpf && hashDoCpf(CHAVE, cpf), nome: nome && hashDoNome(CHAVE, nome), ativo,
});
const lead = (id, name, cpfDigits = '') => ({ id, name, cpfDigits });

describe('embaralhar', () => {
  it('é estável, depende da chave e do tipo, e sai em 64 hexadecimais', () => {
    const a = embaralhar(CHAVE, 'cpf', '52998224725');
    expect(a).toMatch(HMAC_RE);
    expect(embaralhar(CHAVE, 'cpf', '52998224725')).toBe(a);
    expect(embaralhar(`ctk_${'cd'.repeat(24)}`, 'cpf', '52998224725')).not.toBe(a);
    expect(embaralhar(CHAVE, 'nome', '52998224725')).not.toBe(a);
  });

  it('o CPF só vale com 11 dígitos, com ou sem pontuação', () => {
    expect(cpfDigitos('529.982.247-25')).toBe('52998224725');
    expect(cpfDigitos('5299822472')).toBeNull();
    expect(cpfDigitos('')).toBeNull();
    expect(hashDoCpf(CHAVE, '529.982.247-25')).toBe(hashDoCpf(CHAVE, '52998224725'));
  });

  it('o nome ignora acento, caixa e espaço a mais', () => {
    expect(hashDoNome(CHAVE, 'JOÃO  da Silva')).toBe(hashDoNome(CHAVE, 'joao da silva'));
    expect(hashDoNome(CHAVE, '')).toBeNull();
  });
});

describe('casarClientes', () => {
  it('liga pelo CPF quando é único dos dois lados', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' })],
      leads: [lead('l1', 'Ana', '52998224725'), lead('l2', 'Bia', '11144477735')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'cpf' }]);
    expect(r.conflitos).toEqual([]);
    expect(r.semVinculo).toEqual([]);
  });

  it('CPF repetido entre clientes é conflito, e ninguém é ligado', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' }), cliente(11, { cpf: '52998224725' })],
      leads: [lead('l1', 'Ana', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.conflitos.sort()).toEqual([10, 11]);
    expect(r.motivos).toEqual({ 10: MOTIVO_CONFLITO.CPF_NA_NEXTFIT, 11: MOTIVO_CONFLITO.CPF_NA_NEXTFIT });
  });

  // Caso do Adilio (11/12/2026): dois cadastros na Next Fit com o mesmo CPF, só
  // um com contrato. Era conflito, e as passagens dele eram descartadas.
  it('CPF repetido na Next Fit liga o único cadastro com contrato valendo', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' }), cliente(11, { cpf: '52998224725', ativo: false })],
      leads: [lead('l1', 'Ana', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'cpf' }]);
    expect(r.conflitos).toEqual([11]);
    expect(r.motivos).toEqual({ 11: MOTIVO_CONFLITO.CPF_NA_NEXTFIT });
    expect(r.semVinculo).toEqual([]);
  });

  it('CPF repetido na Next Fit sem nenhum cadastro com contrato continua conflito', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725', ativo: false }), cliente(11, { cpf: '52998224725', ativo: false })],
      leads: [lead('l1', 'Ana', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.conflitos.sort()).toEqual([10, 11]);
  });

  it('CPF repetido entre alunos do Stronilead é conflito', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' })],
      leads: [lead('l1', 'Ana', '52998224725'), lead('l2', 'Ana B', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.conflitos).toEqual([10]);
    expect(r.motivos).toEqual({ 10: MOTIVO_CONFLITO.CPF_NOS_ALUNOS });
  });

  it('CPF repetido dos dois lados não liga nem o cadastro com contrato', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' }), cliente(11, { cpf: '52998224725', ativo: false })],
      leads: [lead('l1', 'Ana', '52998224725'), lead('l2', 'Ana B', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.motivos).toEqual({ 10: MOTIVO_CONFLITO.CPF_NOS_ALUNOS, 11: MOTIVO_CONFLITO.CPF_NOS_ALUNOS });
  });

  it('liga pelo nome só quando o aluno não tem CPF', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725', nome: 'Ana Souza' })],
      leads: [lead('l1', 'ana souza')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'nome' }]);
  });

  it('não liga pelo nome quando os dois têm CPF e eles são diferentes', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725', nome: 'Ana Souza' })],
      leads: [lead('l1', 'Ana Souza', '11144477735')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.semVinculo).toEqual([10]);
  });

  it('cliente sem CPF casa com o aluno de mesmo nome, mesmo que o aluno tenha CPF', () => {
    const r = casarClientes({
      clientes: [cliente(10, { nome: 'Ana Souza' })],
      leads: [lead('l1', 'Ana Souza', '11144477735')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'nome' }]);
  });

  it('nome repetido de um dos lados é conflito', () => {
    const doisAlunos = casarClientes({
      clientes: [cliente(10, { nome: 'Ana Souza' })],
      leads: [lead('l1', 'Ana Souza'), lead('l2', 'Ana  Souza')],
      chave: CHAVE,
    });
    expect(doisAlunos.conflitos).toEqual([10]);
    expect(doisAlunos.motivos).toEqual({ 10: MOTIVO_CONFLITO.NOME });
    const doisClientes = casarClientes({
      clientes: [cliente(10, { nome: 'Ana Souza' }), cliente(11, { nome: 'ANA SOUZA' })],
      leads: [lead('l1', 'Ana Souza')],
      chave: CHAVE,
    });
    expect(doisClientes.conflitos.sort()).toEqual([10, 11]);
  });

  it('quem não casa e tem contrato valendo vai para a lista sem vínculo, e quem não tem contrato fica de fora', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' }), cliente(11, { cpf: '11144477735', ativo: false })],
      leads: [],
      chave: CHAVE,
    });
    expect(r.semVinculo).toEqual([10]);
    expect(r.vinculos).toEqual([]);
  });
});

describe('lerClientes e lerRotulos', () => {
  const ok = { idCliente: 1, cpf: embaralhar(CHAVE, 'cpf', '52998224725'), nome: null, ativo: true };

  it('aceita o formato certo', () => {
    expect(lerClientes([ok])).toEqual([ok]);
  });

  it('recusa lista vazia, grande demais, repetida e campo fora do formato', () => {
    expect(lerClientes([])).toBeNull();
    expect(lerClientes('x')).toBeNull();
    expect(lerClientes(Array.from({ length: 5001 }, (_, i) => ({ ...ok, idCliente: i + 1 })))).toBeNull();
    expect(lerClientes([ok, ok])).toBeNull();
    expect(lerClientes([{ ...ok, idCliente: 0 }])).toBeNull();
    expect(lerClientes([{ ...ok, cpf: '52998224725' }])).toBeNull();
    expect(lerClientes([{ ...ok, ativo: 'sim' }])).toBeNull();
  });

  it('o rótulo perde caracteres de controle e de direção, e passa de 100 caracteres cortado', () => {
    const [r] = lerRotulos([{ idCliente: 5, nome: `  Ana‮\n  Souza ${'x'.repeat(200)}` }]);
    expect(r.nome.startsWith('Ana Souza x')).toBe(true);
    expect(Array.from(r.nome)).toHaveLength(100);
    expect(lerRotulos([{ idCliente: 5, nome: '   ' }])).toBeNull();
    expect(lerRotulos([])).toBeNull();
  });
});
