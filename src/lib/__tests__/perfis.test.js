import { describe, it, expect } from 'vitest';
import { ROLES, ACTIONS, PERFIS_FABRICA, CATALOGO_IDS } from '../acesso.js';
import {
  PERFIL_GESTOR, roleDoTipo, perfilPadraoDoPapel, perfilIdDe, perfilDe,
  copiaDoPerfil, copiaIgual, perfilParaGravar, mudaParaAPessoa, nomesUsadosPor,
} from '../perfis.js';

describe('perfis: quem está em qual perfil', () => {
  it('o tipo dá o papel', () => {
    expect(roleDoTipo('vende')).toBe(ROLES.CONSULTOR);
    expect(roleDoTipo('aula')).toBe(ROLES.PROFESSOR);
  });

  it('o perfil padrão de cada papel', () => {
    expect(perfilPadraoDoPapel(ROLES.CONSULTOR)).toBe('consultor');
    expect(perfilPadraoDoPapel(ROLES.PROFESSOR)).toBe('professor');
    expect(perfilPadraoDoPapel(ROLES.GESTOR)).toBeNull();
    expect(perfilPadraoDoPapel(undefined)).toBe('consultor');
  });

  it('o perfil da pessoa é o da cópia; sem cópia, o padrão do papel; o gestor é sempre Gestor', () => {
    expect(perfilIdDe({ role: 'consultant', acesso: { perfilId: 'estagiario' } })).toBe('estagiario');
    expect(perfilIdDe({ role: 'consultant' })).toBe('consultor');
    expect(perfilIdDe({ role: 'professor' })).toBe('professor');
    expect(perfilIdDe({ role: 'admin', acesso: { perfilId: 'estagiario' } })).toBe(PERFIL_GESTOR);
  });
});

describe('perfis: o perfil salvo', () => {
  it('sem documento, o de fábrica vale; outro id sem documento não existe', () => {
    const p = perfilDe('consultor', null);
    expect(p).toMatchObject({ id: 'consultor', nome: 'Consultor', tipo: 'vende', fabrica: true, salvo: false, versao: 0 });
    expect(p.permissoes).toEqual(PERFIS_FABRICA.consultor.permissoes);
    expect(perfilDe('estagiario', null)).toBeNull();
  });

  it('limpa o que veio salvo: permissão fora do catálogo, alcance desconhecido e tipo do de fábrica', () => {
    const p = perfilDe('professor', { nome: 'Professor', tipo: 'vende', permissoes: ['tela.clientes', 'nada.disso'], alcance: { clientes: 'meu', x: 'meu', leads: 'tudo' }, versao: 3 });
    expect(p.tipo).toBe('aula');
    expect(p.permissoes).toEqual(['tela.clientes']);
    expect(p.alcance).toEqual({ clientes: 'meu' });
    expect(p.versao).toBe(3);
    expect(p.salvo).toBe(true);
  });

  it('as permissões saem na ordem do catálogo, sem repetir', () => {
    const p = perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.LEAD_CRIAR, ACTIONS.TELA_LEADS, ACTIONS.LEAD_CRIAR] });
    expect(p.permissoes).toEqual(CATALOGO_IDS.filter((x) => [ACTIONS.LEAD_CRIAR, ACTIONS.TELA_LEADS].includes(x)));
  });
});

describe('perfis: a cópia', () => {
  const estagiario = perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, versao: 2 });

  it('leva o id, as permissões, o alcance e a versão', () => {
    expect(copiaDoPerfil(estagiario)).toEqual({ perfilId: 'estagiario', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, versao: 2 });
  });

  it('compara cópias sem depender da ordem das chaves', () => {
    const a = copiaDoPerfil(estagiario);
    expect(copiaIgual(a, { versao: 2, alcance: { leads: 'meu' }, permissoes: [ACTIONS.TELA_LEADS], perfilId: 'estagiario' })).toBe(true);
    expect(copiaIgual(a, { ...a, versao: 3 })).toBe(false);
    expect(copiaIgual(a, undefined)).toBe(false);
    expect(copiaIgual(undefined, null)).toBe(true);
  });

  it('a mudança atinge a pessoa só quando muda o que ela pode ou vê', () => {
    const fabrica = copiaDoPerfil(perfilDe('consultor', null));
    expect(mudaParaAPessoa({ role: 'consultant' }, fabrica)).toBe(false);
    expect(mudaParaAPessoa({ role: 'consultant' }, copiaDoPerfil(estagiario))).toBe(true);
    expect(mudaParaAPessoa({ role: 'consultant', acesso: copiaDoPerfil(estagiario) }, null)).toBe(true);
    expect(mudaParaAPessoa({ role: 'consultant', acesso: fabrica }, { ...fabrica, versao: 9 })).toBe(false);
  });
});

describe('perfis: o que se grava', () => {
  it('nome sem espaço nas pontas, versão seguinte e marca de fábrica', () => {
    const g = perfilParaGravar({ nome: '  Estagiário ', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS, 'x'], alcance: { leads: 'meu' } }, { id: 'p1', anterior: { versao: 4 } });
    expect(g).toEqual({ nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, fabrica: false, versao: 5 });
  });

  it('perfil de fábrica guarda o tipo de fábrica e começa na versão 1', () => {
    const g = perfilParaGravar({ nome: 'Consultor', tipo: 'aula', permissoes: [] }, { id: 'consultor', anterior: null });
    expect(g).toMatchObject({ tipo: 'vende', fabrica: true, versao: 1 });
  });

  it('os nomes usados contam os outros perfis e o Gestor', () => {
    const perfis = [perfilDe('consultor', null), perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [] })];
    expect(nomesUsadosPor(perfis, 'estagiario')).toEqual(['Consultor', 'Gestor']);
  });
});
