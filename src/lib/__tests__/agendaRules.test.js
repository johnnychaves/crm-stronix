// src/lib/__tests__/agendaRules.test.js
// As regras de stronix_agenda_fixos e stronix_agenda_aulas (spec 2026-12-03-agendas,
// PR 2). Como o gradesRules.test.js, lê o texto do firestore.rules, que o Johnny
// publica à mão no console: o projeto não roda o emulador, então cada caso cobra
// a condição que, na regra, faz o pedido passar ou ser recusado.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHAVES_AULA, CHAVES_AULA_OBRIGATORIAS, CHAVES_FIXOS } from '../agenda/chavesDaAgenda.js';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const i = RULES.indexOf(`match /artifacts/{appId}/public/data/${colecao}/{id}`);
  expect(i, colecao).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
}
const FIXOS = blocoDe('stronix_agenda_fixos');
const AULAS = blocoDe('stronix_agenda_aulas');

const lista = (bloco, nome) => {
  const achado = bloco.match(new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`));
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, '')).sort();
};
const regraDe = (bloco, acao) => bloco.match(new RegExp(`allow ${acao}: if ([\\s\\S]*?);(?:\\n|$)`))?.[1] ?? '';
const ordenada = (l) => [...l].sort();

describe('as chaves da regra são as de chavesDaAgenda.js', () => {
  it('fixos: hasOnly e hasAll iguais a CHAVES_FIXOS', () => {
    expect(lista(FIXOS, 'hasOnly')).toEqual(ordenada(CHAVES_FIXOS));
    expect(lista(FIXOS, 'hasAll')).toEqual(ordenada(CHAVES_FIXOS));
  });

  it('aulas: hasOnly é CHAVES_AULA e hasAll é CHAVES_AULA_OBRIGATORIAS (sem as de cancelar, concluir e a lista de exceções)', () => {
    expect(lista(AULAS, 'hasOnly')).toEqual(ordenada(CHAVES_AULA));
    expect(lista(AULAS, 'hasAll')).toEqual(ordenada(CHAVES_AULA_OBRIGATORIAS));
    expect(ordenada(CHAVES_AULA.filter((k) => !CHAVES_AULA_OBRIGATORIAS.includes(k))))
      .toEqual(['canceladaMotivo', 'canceladaPor', 'concluidaEm', 'concluidaPor', 'excecoes']);
  });
});

describe.each([['fixos', FIXOS], ['aulas', AULAS]])('stronix_agenda_%s', (_nome, bloco) => {
  it('membro da academia lê; de outra academia não (inTenant); sem o módulo ninguém lê nem grava', () => {
    for (const a of ['read', 'create, update']) {
      const r = regraDe(bloco, a);
      expect(r, a).toContain('inTenant(appId) && tenantActive(appId)');
      expect(r, a).toContain("hasModule(appId, 'faltosos')");
    }
    // Na gravação das aulas há alternativas (cancelar e exceção), sempre entre parênteses.
    expect(regraDe(bloco, 'read')).not.toContain('||');
    expect(regraDe(bloco, 'read')).not.toContain('isProfessor');
  });

  it('ninguém apaga, o gestor também não', () => {
    expect(regraDe(bloco, 'delete').trim()).toBe('false');
    expect(bloco.match(/allow [^:]*delete/g)).toHaveLength(1);
    expect(bloco).not.toMatch(/allow write/);
  });

  it('a academia, quem gravou e a hora do servidor', () => {
    const r = regraDe(bloco, 'create, update');
    for (const t of [
      'request.resource.data.tenantId == appId',
      'request.resource.data.atualizadoPorId == request.auth.uid',
      'request.resource.data.atualizadoEm == request.time',
    ]) expect(r).toContain(t);
  });

  it('chave a mais e chave faltando são recusadas (hasOnly e hasAll)', () => {
    const r = regraDe(bloco, 'create, update');
    expect(r).toContain('request.resource.data.keys().hasOnly([');
    expect(r).toContain('request.resource.data.keys().hasAll([');
  });
});

describe('stronix_agenda_fixos: quem grava e o formato', () => {
  const r = regraDe(FIXOS, 'create, update');

  it('sem alternativas na gravação', () => {
    expect(r).not.toContain('||');
  });

  it('consultor sem cópia grava (podePadrao); com cópia sem agenda.fixo não; professor não', () => {
    expect(r).toContain("podePadrao(appId, ['agenda.fixo'])");
    expect(r).not.toMatch(/\bpode\(appId/);
    expect(r).toContain('!professorDeFabrica(appId)');
  });

  it('alunos até 50 e alunoIds do mesmo tamanho', () => {
    for (const t of [
      'request.resource.data.gradeId is string',
      'request.resource.data.horarioId is string',
      'request.resource.data.alunos is list',
      'request.resource.data.alunos.size() <= 50',
      'request.resource.data.alunoIds is list',
      'request.resource.data.alunoIds.size() == request.resource.data.alunos.size()',
    ]) expect(r).toContain(t);
  });
});

describe('stronix_agenda_aulas: quem grava e o formato', () => {
  const r = regraDe(AULAS, 'create, update');

  it('consultor sem cópia grava; com cópia sem agenda.marcar não; o professor grava (sem trava de professor)', () => {
    expect(r).toMatch(/^podePadrao\(appId, \['agenda\.marcar'\]\) && /);
    expect(r).not.toContain('isProfessor');
  });

  it('as alternativas ficam entre parênteses, nunca soltas na regra', () => {
    // Cada || precisa estar dentro de um parêntese aberto, senão ele anularia o resto da regra.
    let fundo = 0;
    for (let i = 0; i < r.length; i++) {
      if (r[i] === '(') fundo++;
      else if (r[i] === ')') fundo--;
      else if (r.startsWith('||', i)) expect(fundo, `|| na posição ${i}`).toBeGreaterThan(0);
    }
  });

  it('as permissões só pelo pode e pelo podePadrao: cancelarAula e excecao pedem a cópia ou o gestor', () => {
    expect(r.match(/\bpode\(appId, \[[^\]]*\]\)/g)).toEqual([
      "pode(appId, ['agenda.cancelarAula'])",
      "pode(appId, ['agenda.excecao'])",
    ]);
  });

  it('vagas e ocupadas inteiras, com ocupadas entre 0 e vagas', () => {
    for (const t of [
      'request.resource.data.vagas is int',
      'request.resource.data.vagas >= 1 && request.resource.data.vagas <= 50',
      'request.resource.data.ocupadas is int',
      'request.resource.data.ocupadas >= 0 && request.resource.data.ocupadas <= request.resource.data.vagas',
    ]) expect(r).toContain(t);
  });

  it("status 'aberta' ou 'cancelada', nunca 'concluida'; cancelada pede agenda.cancelarAula", () => {
    expect(r).toContain("request.resource.data.status in ['aberta', 'cancelada']");
    expect(r).not.toContain("'concluida'");
    expect(r).toContain("(request.resource.data.status == 'aberta' || pode(appId, ['agenda.cancelarAula']))");
  });

  it('a aula cancelada não volta a aberta', () => {
    expect(r).toContain("(resource == null || resource.data.status == 'aberta' || request.resource.data.status == resource.data.status)");
  });

  it('a lista de exceções só muda com agenda.excecao; criar sem a permissão pede a lista vazia', () => {
    expect(r).toContain("request.resource.data.get('excecoes', []) is list");
    expect(r).toContain(
      "((resource == null && request.resource.data.get('excecoes', []).size() == 0)"
      + "\n          || (resource != null && request.resource.data.get('excecoes', []) == resource.data.get('excecoes', []))"
      + "\n          || pode(appId, ['agenda.excecao']))",
    );
  });

  it('a fila tem no máximo 50', () => {
    expect(r).toContain('request.resource.data.fila.size() <= 50');
  });

  it('dia e início no formato, e as listas', () => {
    for (const t of [
      "request.resource.data.dia.matches('^[0-9]{4}-[0-9]{2}-[0-9]{2}$')",
      "request.resource.data.inicio.matches('^[0-9]{2}:[0-9]{2}$')",
      'request.resource.data.reservas is list',
      'request.resource.data.reservas.size() <= 100',
      'request.resource.data.fila is list',
      'request.resource.data.alunoIds is list',
    ]) expect(r).toContain(t);
    const re = (s) => new RegExp(s);
    expect(re('^[0-9]{4}-[0-9]{2}-[0-9]{2}$').test('2026-12-03')).toBe(true);
    expect(re('^[0-9]{4}-[0-9]{2}-[0-9]{2}$').test('03/12/2026')).toBe(false);
    expect(re('^[0-9]{2}:[0-9]{2}$').test('07:30')).toBe(true);
  });
});
