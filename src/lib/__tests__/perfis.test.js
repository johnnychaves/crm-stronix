import { describe, it, expect } from 'vitest';
import { ROLES, ACTIONS, PERFIS_FABRICA, CATALOGO_IDS, AREAS } from '../acesso.js';
import {
  PERFIL_GESTOR, perfilCombina, papelNoPerfil, entradaDoPerfil, perfilPadraoDoPapel, perfilIdDe, perfilDe,
  copiaDoPerfil, copiaIgual, perfilParaGravar, mudaParaAPessoa, nomesUsadosPor,
  listaDePerfis, pessoasPorPerfil, nivelDaArea, aplicarNivel, rascunhoDe, perfilDoRascunho, mudouORascunho,
} from '../perfis.js';

describe('perfis: quem está em qual perfil', () => {
  it('o papel é da pessoa: quem atende é consultor; no perfil que não atende, professor é quem dá aula', () => {
    const atende = { atende: true };
    const naoAtende = { atende: false };
    expect(papelNoPerfil(atende, { roleAtual: ROLES.PROFESSOR, daAula: true })).toBe(ROLES.CONSULTOR);
    expect(papelNoPerfil(naoAtende, { daAula: true })).toBe(ROLES.PROFESSOR);
    expect(papelNoPerfil(naoAtende, { roleAtual: ROLES.PROFESSOR, daAula: false })).toBe(ROLES.CONSULTOR);
    // Sem a resposta, quem já era professor continua professor.
    expect(papelNoPerfil(naoAtende, { roleAtual: ROLES.PROFESSOR })).toBe(ROLES.PROFESSOR);
    expect(papelNoPerfil(naoAtende, { roleAtual: ROLES.CONSULTOR })).toBe(ROLES.CONSULTOR);
    expect(perfilCombina(atende, ROLES.PROFESSOR)).toBe(false);
    expect(perfilCombina(naoAtende, ROLES.PROFESSOR)).toBe(true);
    expect(perfilCombina(naoAtende, ROLES.CONSULTOR)).toBe(true);
    expect(perfilCombina(atende, ROLES.CONSULTOR)).toBe(true);
  });

  it('o pedido da aba antiga, com tipo, vira Atende leads; o Coach fica o que o perfil tinha', () => {
    expect(entradaDoPerfil({ nome: 'X', tipo: 'vende' })).toMatchObject({ atende: true, coach: 'off' });
    expect(entradaDoPerfil({ nome: 'X', tipo: 'aula' })).toMatchObject({ atende: false, coach: 'professor' });
    expect(entradaDoPerfil({ nome: 'X', tipo: 'aula' }, { atende: false, coach: 'coordenacao' })).toMatchObject({ coach: 'coordenacao' });
    const novo = { nome: 'X', atende: false, coach: 'off', meta: 'nenhuma' };
    expect(entradaDoPerfil(novo)).toBe(novo);
    // A aba aberta antes da Meta por perfil não a manda: fica a que o perfil tinha.
    const semMeta = { nome: 'X', atende: false, coach: 'off' };
    expect(entradaDoPerfil(semMeta, { ...semMeta, meta: 'coordenador' })).toMatchObject({ meta: 'coordenador' });
    expect(entradaDoPerfil(semMeta)).toMatchObject({ meta: 'nenhuma' });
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
    expect(p).toMatchObject({ id: 'consultor', nome: 'Consultor', atende: true, coach: 'off', fabrica: true, salvo: false, versao: 0 });
    expect(p.permissoes).toEqual(PERFIS_FABRICA.consultor.permissoes);
    expect(perfilDe('estagiario', null)).toBeNull();
  });

  it('limpa o que veio salvo: permissão fora do catálogo, alcance desconhecido e Atende leads do de fábrica', () => {
    const p = perfilDe('professor', { nome: 'Professor', atende: true, coach: 'chefe', permissoes: ['tela.clientes', 'nada.disso'], alcance: { clientes: 'meu', x: 'meu', leads: 'tudo' }, versao: 3 });
    expect(p.atende).toBe(false);
    expect(p.coach).toBe('professor');
    expect(p.permissoes).toEqual(['tela.clientes']);
    expect(p.alcance).toEqual({ clientes: 'meu' });
    expect(p.versao).toBe(3);
    expect(p.salvo).toBe(true);
  });

  it('o documento antigo só tem o tipo: vende atende leads; aula não atende e é professor no Coach', () => {
    expect(perfilDe('e', { nome: 'E', tipo: 'vende' })).toMatchObject({ atende: true, coach: 'off' });
    expect(perfilDe('m', { nome: 'M', tipo: 'aula' })).toMatchObject({ atende: false, coach: 'professor' });
    expect(perfilDe('c', { nome: 'C', tipo: 'aula', atende: false, coach: 'coordenacao' })).toMatchObject({ atende: false, coach: 'coordenacao' });
  });

  it('as permissões saem na ordem do catálogo, sem repetir', () => {
    const p = perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.LEAD_CRIAR, ACTIONS.TELA_LEADS, ACTIONS.LEAD_CRIAR] });
    expect(p.permissoes).toEqual(CATALOGO_IDS.filter((x) => [ACTIONS.LEAD_CRIAR, ACTIONS.TELA_LEADS].includes(x)));
  });
});

describe('perfis: a cópia', () => {
  const estagiario = perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, versao: 2 });

  it('leva o id, as permissões, o alcance, o Atende leads e a versão', () => {
    expect(copiaDoPerfil(estagiario)).toEqual({ perfilId: 'estagiario', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, atende: true, coach: 'off', meta: 'consultor', versao: 2 });
    expect(copiaDoPerfil(perfilDe('prof2', { nome: 'Prof 2', tipo: 'aula', permissoes: [], alcance: {}, versao: 1 })).atende).toBe(false);
  });

  it('compara cópias sem depender da ordem das chaves', () => {
    const a = copiaDoPerfil(estagiario);
    expect(copiaIgual(a, { versao: 2, meta: 'consultor', coach: 'off', atende: true, alcance: { leads: 'meu' }, permissoes: [ACTIONS.TELA_LEADS], perfilId: 'estagiario' })).toBe(true);
    // A cópia gravada antes do papel no Coach é regravada com ele.
    expect(copiaIgual(a, { versao: 2, atende: true, alcance: { leads: 'meu' }, permissoes: [ACTIONS.TELA_LEADS], perfilId: 'estagiario' })).toBe(false);
    // A cópia gravada antes do Atende leads é regravada com ele.
    expect(copiaIgual(a, { versao: 2, alcance: { leads: 'meu' }, permissoes: [ACTIONS.TELA_LEADS], perfilId: 'estagiario' })).toBe(false);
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
    expect(g).toEqual({ nome: 'Estagiário', atende: true, coach: 'off', meta: 'consultor', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, fabrica: false, versao: 5 });
    expect(perfilParaGravar({ nome: 'Coord', atende: false, coach: 'coordenacao', permissoes: [] }, { id: 'p2', anterior: null }))
      .toMatchObject({ atende: false, coach: 'coordenacao', tipo: 'aula', versao: 1 });
  });

  it('perfil de fábrica guarda o Atende leads de fábrica e começa na versão 1', () => {
    const g = perfilParaGravar({ nome: 'Consultor', atende: false, coach: 'off', permissoes: [] }, { id: 'consultor', anterior: null });
    expect(g).toMatchObject({ atende: true, tipo: 'vende', fabrica: true, versao: 1 });
  });

  it('os nomes usados contam os outros perfis e o Gestor', () => {
    const perfis = [perfilDe('consultor', null), perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [] })];
    expect(nomesUsadosPor(perfis, 'estagiario')).toEqual(['Consultor', 'Gestor']);
  });
});

describe('perfis: a lista e quem está em cada perfil', () => {
  it('junta os salvos com os fixos que faltam, os fixos primeiro', () => {
    const lista = listaDePerfis([{ id: 'estag', data: { nome: 'Estagiário', tipo: 'vende', permissoes: [] } }]);
    expect(lista.map((p) => p.id)).toEqual(['consultor', 'coordenador', 'professor', 'estag']);
  });

  it('conta as pessoas por perfil, com o gestor à parte', () => {
    const conta = pessoasPorPerfil([
      { id: 'g', role: 'admin' }, { id: 'a', role: 'consultant' },
      { id: 'b', role: 'consultant', acesso: { perfilId: 'estag' } }, { id: 'c', role: 'professor' },
    ]);
    expect(conta.gestor.map((u) => u.id)).toEqual(['g']);
    expect(conta.consultor.map((u) => u.id)).toEqual(['a']);
    expect(conta.estag.map((u) => u.id)).toEqual(['b']);
    expect(conta.professor.map((u) => u.id)).toEqual(['c']);
  });
});

describe('perfis: o nível de cada área', () => {
  const leads = AREAS.find((a) => a.id === 'leads');
  const contratos = AREAS.find((a) => a.id === 'contratos');

  it('sem a tela, não entra; com a tela e sem ação, só vê; com uma ação, vê e mexe', () => {
    expect(nivelDaArea([], leads)).toBe('off');
    expect(nivelDaArea([ACTIONS.TELA_LEADS], leads)).toBe('view');
    expect(nivelDaArea([ACTIONS.TELA_LEADS, ACTIONS.LEAD_CRIAR], leads)).toBe('edit');
  });

  it('área sem tela própria: não pode ou pode', () => {
    expect(nivelDaArea([], contratos)).toBe('off');
    expect(nivelDaArea([ACTIONS.CONTRATO_EDITAR], contratos)).toBe('edit');
  });

  it('"Vê e mexe" liga todas as ações; "Só vê" desliga todas; "Não entra" tira a tela e as ações', () => {
    const tudo = aplicarNivel([], leads, 'edit');
    expect(tudo).toEqual(expect.arrayContaining([...leads.telas, ...leads.acoes]));
    expect(aplicarNivel(tudo, leads, 'view')).toEqual([...leads.telas]);
    expect(aplicarNivel([...tudo, ACTIONS.TELA_CLIENTES], leads, 'off')).toEqual([ACTIONS.TELA_CLIENTES]);
  });

  it('a lista sai na ordem do catálogo', () => {
    const r = aplicarNivel([ACTIONS.TELA_CLIENTES], leads, 'view');
    expect(r).toEqual(CATALOGO_IDS.filter((p) => r.includes(p)));
  });
});

describe('perfis: o rascunho', () => {
  it('nasce do perfil e volta a ele para salvar', () => {
    const p = perfilDe('estag', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, versao: 2 });
    const r = rascunhoDe(p);
    expect(perfilDoRascunho(r)).toEqual({ id: 'estag', nome: 'Estagiário', atende: true, coach: 'off', meta: 'consultor', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' } });
    expect(mudouORascunho({ ...r, coach: 'professor' }, p)).toBe(true);
    expect(mudouORascunho({ ...r, atende: false }, p)).toBe(true);
    expect(mudouORascunho({ ...r, meta: 'professor' }, p)).toBe(true);
    expect(mudouORascunho(r, p)).toBe(false);
    expect(mudouORascunho({ ...r, nome: 'Estagiária' }, p)).toBe(true);
  });

  it('alcance "tudo" é o mesmo que nenhum alcance', () => {
    const p = perfilDe('estag', { nome: 'E', tipo: 'vende', permissoes: [], alcance: {} });
    expect(mudouORascunho({ ...rascunhoDe(p), alcance: { leads: 'tudo' } }, p)).toBe(false);
  });

});
