import { describe, expect, it } from 'vitest';
import {
  CAMPOS_DO_CADASTRO, configDoCadastro, ENDERECO, faltaNoCadastro, idsPedidos, igualASugestao, listaDeCampos,
  marcaDoCampo, pede, perguntasDaMatricula, problemaDasPerguntas, problemaDoCampo, quantosPede, SUGESTAO, campoDoCadastro,
} from '../cadastroObrigatorio.js';
import { readClientRegistration } from '../clientRegistration.js';

const HOJE = '2026-12-27';
const LISTA = configDoCadastro(SUGESTAO);
const CPF = '529.982.247-25';
const COMPLETO = {
  name: 'Ana', whatsapp: '(51) 99999-0000', source: 'Google', dor: 'Emagrecer', modalidade: 'Musculação',
  cpf: CPF, birthDate: '1990-05-10', sexo: 'Feminino', email: 'ana@exemplo.com', cep: '90000-000', street: 'Rua A', number: 'S/N',
  complement: '', neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS', professorId: 'p1',
};
const ids = (l) => l.map((c) => c.id);

describe('a configuração', () => {
  it('sem documento pede só o que o cadastro sempre pediu, e nada na matrícula', () => {
    const c = configDoCadastro(null);
    expect(idsPedidos(c, 'lead')).toEqual(['nome', 'whatsapp', 'origem', 'objetivo']);
    expect(idsPedidos(c, 'cliente')).toEqual(['nome', 'whatsapp']);
    expect(igualASugestao(c)).toBe(false);
    expect(igualASugestao(LISTA)).toBe(true);
  });

  it('marcar um campo não puxa os outros; o que não é sim ou não vale o de sempre; id desconhecido sai', () => {
    const c = configDoCadastro({ lead: { cpf: true, origem: 'sim', outro: true }, cliente: { cpf: false } });
    expect(c.lead.cpf).toBe(true);
    expect(c.lead.origem).toBe(true);
    expect(c.lead).not.toHaveProperty('outro');
    expect(c.lead.modalidade).toBe(false);
    expect(c.cliente.cpf).toBe(false);
    expect(pede(null, 'cliente', 'cpf')).toBe(false);
  });

  it('professor não existe no lead, nem com a chave gravada', () => {
    const c = configDoCadastro({ lead: { professor: true }, cliente: { professor: true } });
    expect(pede(c, 'lead', 'professor')).toBe(false);
    expect(marcaDoCampo(c, 'lead', campoDoCadastro('professor'))).toBe(null);
    expect(pede(c, 'cliente', 'professor')).toBe(true);
  });

  it('melhor horário e dias por semana saíram: a marca antiga não pede nada (Johnny, 28/12/2026)', () => {
    const c = configDoCadastro({ lead: { horario: true }, cliente: { horario: true, dias: true } });
    expect(idsPedidos(c, 'lead')).toEqual(['nome', 'whatsapp', 'origem', 'objetivo']);
    expect(idsPedidos(c, 'cliente')).toEqual(['nome', 'whatsapp']);
  });

  it('o endereço é separado, com o complemento fora da sugestão', () => {
    expect(ENDERECO.every((id) => campoDoCadastro(id))).toBe(true);
    expect(ENDERECO.filter((id) => SUGESTAO.cliente[id])).toEqual(['cep', 'rua', 'numero', 'bairro']);
  });

  it('conta os campos, os de sempre incluídos', () => {
    expect(quantosPede(LISTA, 'lead')).toBe(5);
    expect(quantosPede(LISTA, 'cliente')).toBe(14);
  });

  it('toda chave existe no formulário do cadastro', () => {
    const form = readClientRegistration({});
    for (const c of CAMPOS_DO_CADASTRO) expect(form, c.id).toHaveProperty(c.chave);
  });
});

describe('o que falta', () => {
  it('nada no cadastro completo, e o "S/N" vale como número', () => {
    expect(faltaNoCadastro(LISTA, 'cliente', COMPLETO, { hoje: HOJE })).toEqual([]);
  });

  it('tudo no vazio, só o do lead no lead, e nada antes de a configuração chegar', () => {
    expect(ids(faltaNoCadastro(LISTA, 'lead', {}))).toEqual(['nome', 'whatsapp', 'origem', 'objetivo', 'modalidade']);
    expect(faltaNoCadastro(LISTA, 'cliente', {})).toHaveLength(14);
    expect(faltaNoCadastro({ ...LISTA, pronta: false }, 'cliente', {})).toEqual([]);
    expect(faltaNoCadastro(null, 'cliente', {})).toEqual([]);
  });

  it('o menor de idade usa o WhatsApp e o CPF do responsável', () => {
    const menor = { ...COMPLETO, whatsapp: '', cpf: '', isMinor: true, guardianPhone: '(51) 98888-0000', guardianCpf: CPF };
    expect(faltaNoCadastro(LISTA, 'cliente', menor, { hoje: HOJE })).toEqual([]);
    expect(ids(faltaNoCadastro(LISTA, 'cliente', { ...menor, isMinor: false }, { hoje: HOJE }))).toEqual(['whatsapp', 'cpf']);
  });

  it.each([
    ['cpf', '111.111.111-11'], ['nascimento', '2026-02-31'], ['nascimento', '2027-01-01'], ['nascimento', '0090-05-10'],
    ['email', 'ana@exemplo'], ['cep', '9000-000'],
  ])('%s errado (%s) não passa', (id, valor) => {
    expect(problemaDoCampo(id, { [campoDoCadastro(id).chave]: valor }, HOJE)).toMatch(/./);
  });

  it('catálogo vazio não trava', () => {
    const f = { ...COMPLETO, source: '', dor: '' };
    const catalogos = { origem: [], objetivo: ['Emagrecer'], modalidade: ['Musculação'], professor: ['p1'] };
    expect(ids(faltaNoCadastro(LISTA, 'cliente', f, { hoje: HOJE, catalogos }))).toEqual(['objetivo']);
  });

  it('a lista em texto', () => {
    expect(listaDeCampos([])).toBe('');
    expect(listaDeCampos(['cpf', 'rua', 'numero'].map(campoDoCadastro))).toBe('CPF, rua e número');
    expect(listaDeCampos(['rua', 'cep', 'cpf'].map(campoDoCadastro))).toBe('Rua, CEP e CPF');
  });
});

describe('as perguntas da matrícula', () => {
  it('só o que falta, sem nome nem WhatsApp', () => {
    expect(perguntasDaMatricula(LISTA, COMPLETO, { hoje: HOJE })).toEqual([]);
    expect(perguntasDaMatricula(LISTA, { ...COMPLETO, name: '', whatsapp: '', email: '', professorId: '' }, { hoje: HOJE })).toEqual(['email', 'professor']);
  });

  it('faltando um pedaço do endereço, vem o endereço inteiro', () => {
    expect(perguntasDaMatricula(LISTA, { ...COMPLETO, number: '' }, { hoje: HOJE })).toEqual(['cep', 'rua', 'numero', 'complemento', 'bairro']);
  });

  it('a modalidade do plano dispensa a pergunta', () => {
    const f = { ...COMPLETO, modalidade: '' };
    expect(perguntasDaMatricula(LISTA, f, { hoje: HOJE })).toEqual(['modalidade']);
    expect(perguntasDaMatricula(LISTA, f, { hoje: HOJE, modalidadeDoPlano: 'Pilates' })).toEqual([]);
  });

  it('o primeiro problema, e o complemento em branco passa', () => {
    const p = perguntasDaMatricula(LISTA, { ...COMPLETO, number: '', street: '' }, { hoje: HOJE });
    expect(problemaDasPerguntas(LISTA, 'cliente', p, { ...COMPLETO, street: '' }, HOJE)).toEqual({ id: 'rua', problema: 'Falta a rua.' });
    expect(problemaDasPerguntas(LISTA, 'cliente', p, COMPLETO, HOJE)).toBe(null);
  });

  it('o aviso segue a ordem da tela, e nenhum campo fica sem aviso', () => {
    const vazio = readClientRegistration({});
    const todas = CAMPOS_DO_CADASTRO.filter((c) => c.lead !== 'sempre').map((c) => c.id);
    expect(problemaDasPerguntas(LISTA, 'cliente', todas, vazio, HOJE).id).toBe('cpf');
    const obrigatorias = todas.filter((id) => pede(LISTA, 'cliente', id));
    for (const id of obrigatorias) expect(problemaDasPerguntas(LISTA, 'cliente', [id], vazio, HOJE)?.id).toBe(id);
  });
});
