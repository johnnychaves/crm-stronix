import { describe, expect, it } from 'vitest';
import {
  CAMPOS_DO_CADASTRO, configDoCadastro, ENDERECO, faltaNoCadastro, idsPedidos, igualASugestao, listaDeCampos,
  marcaDoCampo, pede, perguntasDaMatricula, problemaDasPerguntas, problemaDoCampo, quantosPede, SUGESTAO, campoDoCadastro,
} from '../cadastroObrigatorio.js';
import { readClientRegistration } from '../clientRegistration.js';

const HOJE = '2026-12-27';
const LIGADA = configDoCadastro({ ligada: true });
const CPF = '529.982.247-25';
const COMPLETO = {
  name: 'Ana', whatsapp: '(51) 99999-0000', source: 'Google', dor: 'Emagrecer', modalidade: 'Musculação', melhorHorario: 'manha',
  cpf: CPF, birthDate: '1990-05-10', sexo: 'Feminino', email: 'ana@exemplo.com', cep: '90000-000', street: 'Rua A', number: 'S/N',
  complement: '', neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS', professorId: 'p1', diasSemana: 3,
};
const ids = (l) => l.map((c) => c.id);

describe('a configuração', () => {
  it('sem documento fica desligada, com a sugestão marcada', () => {
    const c = configDoCadastro(null);
    expect(c.ligada).toBe(false);
    expect(c.lead).toEqual(SUGESTAO.lead);
    expect(igualASugestao(c)).toBe(true);
  });

  it('campo gravado vence; o que não é sim ou não volta à sugestão; id desconhecido sai', () => {
    const c = configDoCadastro({ ligada: true, lead: { cpf: true, origem: 'sim', outro: true }, cliente: { cpf: false } });
    expect(c.lead.cpf).toBe(true);
    expect(c.lead.origem).toBe(true);
    expect(c.lead).not.toHaveProperty('outro');
    expect(c.cliente.cpf).toBe(false);
    expect(igualASugestao(c)).toBe(false);
  });

  it('desligada só pede nome e WhatsApp', () => {
    expect(idsPedidos(configDoCadastro(null), 'lead')).toEqual(['nome', 'whatsapp']);
    expect(idsPedidos(null, 'cliente')).toEqual(['nome', 'whatsapp']);
  });

  it('professor e dias não existem no lead, nem com a chave gravada', () => {
    const c = configDoCadastro({ ligada: true, lead: { professor: true, dias: true } });
    expect(pede(c, 'lead', 'professor')).toBe(false);
    expect(marcaDoCampo(c, 'lead', campoDoCadastro('dias'))).toBe(null);
    expect(pede(c, 'cliente', 'professor')).toBe(true);
  });

  it('o endereço é separado, com o complemento fora da sugestão', () => {
    expect(ENDERECO.every((id) => campoDoCadastro(id))).toBe(true);
    expect(ENDERECO.filter((id) => SUGESTAO.cliente[id])).toEqual(['cep', 'rua', 'numero', 'bairro']);
  });

  it('conta os campos, os de sempre incluídos', () => {
    expect(quantosPede(LIGADA, 'lead')).toBe(6);
    expect(quantosPede(LIGADA, 'cliente')).toBe(16);
  });

  it('toda chave existe no formulário do cadastro', () => {
    const form = readClientRegistration({});
    for (const c of CAMPOS_DO_CADASTRO) expect(form, c.id).toHaveProperty(c.chave);
  });
});

describe('o que falta', () => {
  it('nada no cadastro completo, e o "S/N" vale como número', () => {
    expect(faltaNoCadastro(LIGADA, 'cliente', COMPLETO, { hoje: HOJE })).toEqual([]);
  });

  it('tudo no vazio, só o do lead no lead, e nada desligado', () => {
    expect(ids(faltaNoCadastro(LIGADA, 'lead', {}))).toEqual(['nome', 'whatsapp', 'origem', 'objetivo', 'modalidade', 'horario']);
    expect(faltaNoCadastro(LIGADA, 'cliente', {})).toHaveLength(16);
    expect(faltaNoCadastro(configDoCadastro(null), 'cliente', {})).toEqual([]);
  });

  it('o menor de idade usa o WhatsApp e o CPF do responsável', () => {
    const menor = { ...COMPLETO, whatsapp: '', cpf: '', isMinor: true, guardianPhone: '(51) 98888-0000', guardianCpf: CPF };
    expect(faltaNoCadastro(LIGADA, 'cliente', menor, { hoje: HOJE })).toEqual([]);
    expect(ids(faltaNoCadastro(LIGADA, 'cliente', { ...menor, isMinor: false }, { hoje: HOJE }))).toEqual(['whatsapp', 'cpf']);
  });

  it.each([
    ['cpf', '111.111.111-11'], ['nascimento', '2026-02-31'], ['nascimento', '2027-01-01'], ['nascimento', '0090-05-10'],
    ['email', 'ana@exemplo'], ['cep', '9000-000'], ['dias', 7], ['dias', 2.5], ['horario', 'madrugada'],
  ])('%s errado (%s) não passa', (id, valor) => {
    expect(problemaDoCampo(id, { [campoDoCadastro(id).chave]: valor }, HOJE)).toMatch(/./);
  });

  it('catálogo vazio não trava', () => {
    const f = { ...COMPLETO, source: '', dor: '' };
    const catalogos = { origem: [], objetivo: ['Emagrecer'], modalidade: ['Musculação'], professor: ['p1'] };
    expect(ids(faltaNoCadastro(LIGADA, 'cliente', f, { hoje: HOJE, catalogos }))).toEqual(['objetivo']);
  });

  it('a lista em texto', () => {
    expect(listaDeCampos([])).toBe('');
    expect(listaDeCampos(['cpf', 'rua', 'numero'].map(campoDoCadastro))).toBe('CPF, rua e número');
    expect(listaDeCampos(['rua', 'cep', 'cpf'].map(campoDoCadastro))).toBe('Rua, CEP e CPF');
  });
});

describe('as perguntas da matrícula', () => {
  it('só o que falta, sem nome nem WhatsApp', () => {
    expect(perguntasDaMatricula(LIGADA, COMPLETO, { hoje: HOJE })).toEqual([]);
    expect(perguntasDaMatricula(LIGADA, { ...COMPLETO, name: '', whatsapp: '', email: '', diasSemana: '' }, { hoje: HOJE })).toEqual(['email', 'dias']);
  });

  it('faltando um pedaço do endereço, vem o endereço inteiro', () => {
    expect(perguntasDaMatricula(LIGADA, { ...COMPLETO, number: '' }, { hoje: HOJE })).toEqual(['cep', 'rua', 'numero', 'complemento', 'bairro']);
  });

  it('a modalidade do plano dispensa a pergunta', () => {
    const f = { ...COMPLETO, modalidade: '' };
    expect(perguntasDaMatricula(LIGADA, f, { hoje: HOJE })).toEqual(['modalidade']);
    expect(perguntasDaMatricula(LIGADA, f, { hoje: HOJE, modalidadeDoPlano: 'Pilates' })).toEqual([]);
  });

  it('o primeiro problema, e o complemento em branco passa', () => {
    const p = perguntasDaMatricula(LIGADA, { ...COMPLETO, number: '', street: '' }, { hoje: HOJE });
    expect(problemaDasPerguntas(LIGADA, 'cliente', p, { ...COMPLETO, street: '' }, HOJE)).toEqual({ id: 'rua', problema: 'Falta a rua.' });
    expect(problemaDasPerguntas(LIGADA, 'cliente', p, COMPLETO, HOJE)).toBe(null);
  });

  it('o aviso segue a ordem da tela, e nenhum campo fica sem aviso', () => {
    const vazio = readClientRegistration({});
    const todas = CAMPOS_DO_CADASTRO.filter((c) => c.lead !== 'sempre').map((c) => c.id);
    expect(problemaDasPerguntas(LIGADA, 'cliente', todas, vazio, HOJE).id).toBe('cpf');
    const obrigatorias = todas.filter((id) => pede(LIGADA, 'cliente', id));
    for (const id of obrigatorias) expect(problemaDasPerguntas(LIGADA, 'cliente', [id], vazio, HOJE)?.id).toBe(id);
  });
});
