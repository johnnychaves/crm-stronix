// O passo "Dados do aluno" de quem lança o contrato: o que se pergunta, o que
// vai para o lead e o que o contrato para assinar deixa de pedir.
import { describe, it, expect } from 'vitest';
import { avisoDaFicha, configDoCadastro, problemaDasPerguntas, SUGESTAO } from '../cadastroObrigatorio.js';
import { readClientRegistration } from '../clientRegistration.js';
import { passoDosDados, patchDosDados, previaComDados, professoresDoPlano } from '../dadosDaMatricula.js';
import { passosDe } from '../lancarContrato.js';
import { SEM_PROFESSOR } from '../professorHistory.js';

const HOJE = '2026-12-27';
const CPF = '529.982.247-25';
const config = configDoCadastro(SUGESTAO);
const modalities = [{ id: 'mu', name: 'Musculação' }, { id: 'pi', name: 'Pilates' }];
const professores = [
  { id: 'p1', nome: 'Bruno', modalidadeIds: ['mu'] },
  { id: 'p2', nome: 'Carla', modalidadeIds: ['pi'] },
  { id: 'p3', nome: 'Davi', modalidadeIds: ['mu'], ativo: false },
];
const base = { config, modalities, professores, sources: [{ id: 's1', name: 'Instagram' }], dores: [{ id: 'd1', name: 'Emagrecer' }], hoje: HOJE };
const completo = {
  id: 'l1', name: 'Ana', whatsapp: '51999990000', source: 'Instagram', dor: 'Emagrecer', modalidade: 'Musculação',
  cpf: CPF, birthDate: new Date(1990, 0, 10), sexo: 'Feminino', email: 'ana@exemplo.com', professorId: 'p1', professorName: 'Bruno',
  address: { cep: '90000-000', street: 'Rua A', number: '10', complement: '', neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS' },
};
const umaModalidade = { id: 'x', modalityIds: ['mu'] };

describe('o que o passo pergunta', () => {
  it('nada para o cadastro completo, e nada sem campo marcado', () => {
    expect(passoDosDados({ ...base, lead: completo, plano: umaModalidade }).ids).toEqual([]);
    expect(passoDosDados({ ...base, config: configDoCadastro(null), lead: { name: 'Ana' }, plano: umaModalidade }).ids).toEqual([]);
  });

  it('só o que falta, e responder não tira a pergunta da tela', () => {
    const lead = { ...completo, cpf: '', professorId: null };
    expect(passoDosDados({ ...base, lead, plano: umaModalidade }).ids).toEqual(['cpf', 'professor']);
    expect(passoDosDados({ ...base, lead, plano: umaModalidade, respostas: { cpf: CPF } }).ids).toEqual(['cpf', 'professor']);
  });

  it('plano de uma modalidade não pergunta a modalidade; com duas, oferece as do plano', () => {
    const lead = { ...completo, modalidade: '' };
    const uma = passoDosDados({ ...base, lead, plano: umaModalidade });
    expect(uma.ids).toEqual([]);
    expect(patchDosDados({ config, lead, ids: uma.ids, form: uma.form, professores, modalidadeDoPlano: uma.modalidadeDoPlano })).toEqual({ modalidade: 'Musculação' });
    const duas = passoDosDados({ ...base, lead, plano: { modalityIds: ['mu', 'pi'] } });
    expect(duas.ids).toEqual(['modalidade']);
    expect(duas.catalogos.modalidade).toEqual(['Musculação', 'Pilates']);
  });

  it('o professor é de quem dá a modalidade do plano, e o da aula experimental vem marcado', () => {
    expect(professoresDoPlano(professores, umaModalidade).map((p) => p.id)).toEqual(['p1']);
    expect(professoresDoPlano(professores, { modalityIds: [] }).map((p) => p.id)).toEqual(['p1', 'p2']);
    const lead = { ...completo, professorId: null, appointmentProfessorId: 'p1' };
    expect(passoDosDados({ ...base, lead, plano: umaModalidade }).form.professorId).toBe('p1');
    // Trocou para um plano que ele não dá: a escolha sai.
    expect(passoDosDados({ ...base, lead, plano: { modalityIds: ['pi'] }, respostas: { professorId: 'p1' } }).form.professorId).toBe('');
  });

  it('Sem professor é a primeira opção, vale em qualquer plano e não volta a ser perguntado', () => {
    const lead = { ...completo, professorId: null };
    const p = passoDosDados({ ...base, lead, plano: umaModalidade, respostas: { professorId: SEM_PROFESSOR } });
    expect(p.catalogos.professor.map((o) => o.nome)).toEqual(['Sem professor', 'Bruno']);
    expect(p.form.professorId).toBe(SEM_PROFESSOR);
    expect(problemaDasPerguntas(config, 'cliente', p.ids, p.form, HOJE)).toBeNull();
    const patch = patchDosDados({ config, lead, ids: p.ids, form: p.form, professores });
    expect(patch).toEqual({ professorId: null, professorName: null, semProfessor: true });
    expect(passoDosDados({ ...base, lead: { ...lead, ...patch }, plano: umaModalidade }).ids).toEqual([]);
    expect(avisoDaFicha(config, 'cliente', readClientRegistration({ ...lead, ...patch }), { hoje: HOJE })).toBeNull();
  });

  it('academia sem professor cadastrado não é perguntada', () => {
    expect(passoDosDados({ ...base, professores: [], lead: { ...completo, professorId: null }, plano: umaModalidade }).ids).toEqual([]);
  });

  it('o passo entra logo depois do plano', () => {
    expect(passosDe({ gestor: true, dados: true, assinatura: true })).toEqual(['plano', 'dados', 'inicio', 'valor', 'responsavel', 'parcelas', 'assinatura']);
  });
});

describe('o que vai para o lead', () => {
  it('só os campos perguntados, com os derivados', () => {
    const lead = { id: 'l1', name: 'Ana', whatsapp: '51999990000', source: 'Instagram' };
    const form = { cpf: CPF, birthDate: '1990-01-10', email: ' ana@exemplo.com ', professorId: 'p1', source: 'Outra', cep: '90000-000', street: 'Rua A', number: '10', neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS' };
    const patch = patchDosDados({ config, lead, ids: ['cpf', 'nascimento', 'email', 'cep', 'rua', 'professor'], form, professores });
    expect(patch).toMatchObject({
      cpf: CPF, cpfDigits: '52998224725', birthMonthDay: '01-10', email: 'ana@exemplo.com', professorId: 'p1', professorName: 'Bruno',
      address: { cep: '90000-000', street: 'Rua A', number: '10', complement: '', neighborhood: 'Centro', city: 'Porto Alegre', state: 'RS' },
    });
    for (const k of ['source', 'sexo', 'name', 'whatsapp', 'modalidade', 'guardianCpf', 'professorHistory']) expect(patch).not.toHaveProperty(k);
  });

  it('no menor, guarda o CPF do responsável', () => {
    const patch = patchDosDados({ config, lead: { id: 'l1' }, ids: ['cpf'], form: { isMinor: true, cpf: '', guardianCpf: CPF }, professores });
    expect(patch).toEqual({ guardianCpf: CPF });
  });
});

describe('o contrato para assinar', () => {
  const previa = { modelo: { id: 'm' }, faltam: { cadastro: ['aluno.cpf', 'aluno.rg', 'aluno.email', 'aluno.endereco'], academia: [] }, canais: { email: { pode: false, motivo: 'Sem e-mail no cadastro.' }, zap: { pode: true } } };
  it('não pede de novo o que o passo respondeu, e libera o e-mail', () => {
    const form = { cpf: CPF, email: 'ana@exemplo.com', street: 'Rua A', number: '10', city: 'Porto Alegre', state: 'RS' };
    const r = previaComDados(previa, ['cpf', 'email', 'rua'], form);
    expect(r.faltam.cadastro).toEqual(['aluno.rg']);
    expect(r.canais.email).toMatchObject({ pode: true, para: 'ana@exemplo.com' });
  });
  it('sem o passo, fica como veio; sem cidade, o endereço continua faltando', () => {
    expect(previaComDados(previa, [], {})).toBe(previa);
    expect(previaComDados(previa, ['rua'], { street: 'Rua A', number: '10' }).faltam.cadastro).toContain('aluno.endereco');
  });
});
