// src/lib/__tests__/equipeCadastro.test.js
import { describe, it, expect } from 'vitest';
import { formVazio, passosDe, modosDeAcesso, faltaNoPasso, fichaNova } from '../equipe/cadastro.js';

const AGORA = new Date(2026, 10, 26, 10, 0);
const ctx = { professorEnabled: true, agora: AGORA };
const professor = { ...formVazio(AGORA), funcao: 'professor', perfilId: 'professor', nome: 'Paula Martins', celular: '(51) 99510-6624', email: 'paula@gmail.com', modalidadeIds: ['m-func'], vinculo: 'estagio', acesso: 'sem' };

describe('passos', () => {
  it('modalidades só para professor', () => {
    expect(passosDe({ funcao: 'professor' })).toEqual(['funcao', 'quem', 'modalidades', 'vinculo', 'acesso']);
    expect(passosDe({ funcao: 'consultor' })).toEqual(['funcao', 'quem', 'vinculo', 'acesso']);
  });
  it('a admissão já vem com hoje', () => {
    expect(formVazio(AGORA).admissao).toBe('2026-11-26');
  });
});

describe('acesso', () => {
  it('gestor só por convite, consultor convite ou senha, professor sem acesso sem o módulo', () => {
    expect(modosDeAcesso('gestor', true)).toEqual(['convite']);
    expect(modosDeAcesso('consultor', true)).toEqual(['convite', 'senha']);
    expect(modosDeAcesso('professor', true)).toEqual(['convite', 'senha', 'sem']);
    expect(modosDeAcesso('professor', false)).toEqual(['sem']);
  });
});

describe('o que falta', () => {
  it('cada passo diz o que falta', () => {
    expect(faltaNoPasso('funcao', formVazio(AGORA), ctx)).toBe('Escolha o perfil.');
    expect(faltaNoPasso('funcao', formVazio(AGORA), { ...ctx, professorEnabled: false })).toBe('Escolha a função.');
    expect(faltaNoPasso('funcao', { ...formVazio(AGORA), funcao: 'consultor' }, ctx)).toBe('Escolha o perfil.');
    expect(faltaNoPasso('quem', { ...professor, nome: ' ' }, ctx)).toBe('Escreva o nome completo.');
    expect(faltaNoPasso('quem', { ...professor, celular: '999' }, ctx)).toBe('Celular com DDD, 10 ou 11 números.');
    expect(faltaNoPasso('quem', { ...professor, funcao: 'consultor', email: '' }, ctx)).toBe('Escreva o e-mail, que vira o login.');
    expect(faltaNoPasso('quem', { ...professor, email: '' }, ctx)).toBeNull();
    expect(faltaNoPasso('modalidades', { ...professor, modalidadeIds: [] }, ctx)).toBe('Escolha pelo menos uma modalidade.');
    expect(faltaNoPasso('vinculo', { ...professor, vinculo: '' }, ctx)).toBe('Escolha o vínculo.');
    expect(faltaNoPasso('vinculo', { ...professor, admissao: '' }, ctx)).toBe('Escolha a data da admissão.');
    expect(faltaNoPasso('vinculo', { ...professor, admissao: '2026-12-01' }, ctx)).toBe('A admissão precisa ser hoje ou antes.');
    expect(faltaNoPasso('acesso', { ...professor, acesso: '' }, ctx)).toBe('Escolha como a pessoa entra.');
    expect(faltaNoPasso('acesso', { ...professor, acesso: 'convite', email: '' }, ctx)).toBe('Para o acesso, volte ao passo Quem é e escreva o e-mail.');
    expect(faltaNoPasso('acesso', { ...professor, acesso: 'sem' }, { ...ctx, professorEnabled: false })).toBeNull();
  });

  it('o professor completo passa em todos os passos', () => {
    for (const passo of passosDe(professor)) expect(faltaNoPasso(passo, professor, ctx)).toBeNull();
    expect(faltaNoPasso('vinculo', { ...professor, admissao: '2026-11-26' }, ctx)).toBeNull();
  });

  it('o acesso só aceita o modo que a função permite', () => {
    expect(faltaNoPasso('acesso', { ...professor, funcao: 'gestor', acesso: 'senha' }, ctx)).toBe('Escolha como a pessoa entra.');
    expect(faltaNoPasso('acesso', { ...professor, acesso: 'convite' }, { ...ctx, professorEnabled: false })).toBe('Escolha como a pessoa entra.');
  });

  // As mesmas travas do bloco Dados da ficha (patchDoBloco), para a gaveta não
  // criar o que a ficha depois recusa.
  it('o nome segue as regras do bloco Dados da ficha', () => {
    expect(faltaNoPasso('quem', { ...professor, nome: 'a'.repeat(121) }, ctx)).toBe('O nome passa de 120 letras.');
    expect(faltaNoPasso('quem', { ...professor, email: 'paula@' }, ctx)).toBe('E-mail inválido.');
    const professores = [{ id: 'p1', nome: 'Paula  Martins' }];
    expect(faltaNoPasso('quem', { ...professor, nome: 'paula martins' }, { ...ctx, professores: [{ id: 'p1', nome: 'Paula Martins' }] }))
      .toBe('Já existe um professor com o nome "paula martins".');
    expect(faltaNoPasso('quem', professor, { ...ctx, professores })).toBe('Já existe um professor com o nome "Paula Martins".');
    expect(faltaNoPasso('quem', { ...professor, funcao: 'consultor' }, { ...ctx, professores })).toBeNull();
  });

  it('o e-mail que já é login de alguém da equipe não passa, sem caixa e sem espaços', () => {
    const logins = [' Paula@Gmail.com ', null];
    expect(faltaNoPasso('quem', { ...professor, email: 'paula@gmail.com ' }, { ...ctx, logins })).toBe('Esse e-mail já é login de alguém da equipe.');
    expect(faltaNoPasso('quem', { ...professor, funcao: 'consultor', email: 'PAULA@gmail.com' }, { ...ctx, logins })).toBe('Esse e-mail já é login de alguém da equipe.');
    expect(faltaNoPasso('quem', { ...professor, email: 'outra@gmail.com' }, { ...ctx, logins })).toBeNull();
    expect(faltaNoPasso('quem', { ...professor, email: '' }, { ...ctx, logins })).toBeNull();
  });
});

describe('a ficha nova', () => {
  it('nasce com a admissão, o vínculo e o professor', () => {
    const f = fichaNova(professor, { autor: { id: 'g1', nome: 'Johnny' }, agora: AGORA, professorId: 'p-novo' });
    expect(f).toEqual({
      nome: 'Paula Martins', celular: '51995106624', emailPessoal: 'paula@gmail.com', funcao: 'professor',
      vinculo: 'estagio', cref: null, status: 'ativo', userId: null, professorId: 'p-novo',
      movimentacoes: [{ tipo: 'admissao', data: '2026-11-26', vinculo: 'estagio', tipoDesligamento: null, motivo: '', registradoPor: { id: 'g1', nome: 'Johnny' }, registradoEm: AGORA.toISOString() }],
    });
  });
});

describe('a função que o perfil dá', () => {
  it('Gestor, quem atende leads e, no perfil que não atende, quem dá aula ou não', async () => {
    const { funcaoDoPerfil, perguntaDaAula } = await import('../equipe/cadastro.js');
    const perfis = [{ id: 'consultor', atende: true }, { id: 'professor', atende: false }, { id: 'coord', atende: false }];
    expect(funcaoDoPerfil('gestor', perfis)).toBe('gestor');
    expect(funcaoDoPerfil('consultor', perfis)).toBe('consultor');
    expect(funcaoDoPerfil('consultor', perfis, true)).toBe('consultor');
    expect(funcaoDoPerfil('professor', perfis)).toBe('professor');
    expect(funcaoDoPerfil('coord', perfis)).toBe('');
    expect(funcaoDoPerfil('coord', perfis, true)).toBe('professor');
    expect(funcaoDoPerfil('coord', perfis, false)).toBe('consultor');
    expect(funcaoDoPerfil('sumiu', perfis)).toBe('');
    expect(perguntaDaAula('coord', perfis)).toBe(true);
    expect(perguntaDaAula('professor', perfis)).toBe(false);
    expect(perguntaDaAula('consultor', perfis)).toBe(false);
  });

  it('o passo da função espera a resposta do "dá aula"', async () => {
    const { faltaNoPasso, formVazio } = await import('../equipe/cadastro.js');
    const f = formVazio();
    expect(faltaNoPasso('funcao', f, { professorEnabled: true })).toBe('Escolha o perfil.');
    expect(faltaNoPasso('funcao', { ...f, perfilId: 'coord', funcao: '' }, { professorEnabled: true })).toBe('Diga se a pessoa dá aula.');
    expect(faltaNoPasso('funcao', { ...f, perfilId: 'coord', funcao: 'consultor' }, { professorEnabled: true })).toBe(null);
  });
});

describe('professor sem o Stronix 2.0 (só o cadastro)', () => {
  const simples = { ...formVazio(AGORA), funcao: 'professor', nome: 'Rafael Souza', modalidadeIds: ['m-func'], acesso: 'sem' };
  it('pede só a função, o nome e as modalidades', () => {
    expect(passosDe(simples, false)).toEqual(['funcao', 'quem', 'modalidades']);
    expect(passosDe({ funcao: 'consultor' }, false)).toEqual(['funcao', 'quem', 'vinculo', 'acesso']);
    expect(passosDe(simples, true)).toEqual(['funcao', 'quem', 'modalidades', 'vinculo', 'acesso']);
  });
  it('o e-mail escondido não trava o nome', () => {
    expect(faltaNoPasso('quem', { ...simples, email: 'ruim' }, { professorEnabled: false, agora: AGORA })).toBeNull();
    expect(faltaNoPasso('quem', { ...simples, nome: '' }, { professorEnabled: false, agora: AGORA })).toBe('Escreva o nome completo.');
  });
  it('a ficha nasce sem vínculo e sem admissão', () => {
    const f = fichaNova(simples, { agora: AGORA, professorId: 'p-novo' });
    expect(f).toMatchObject({ nome: 'Rafael Souza', funcao: 'professor', vinculo: null, professorId: 'p-novo', movimentacoes: [] });
  });
});
