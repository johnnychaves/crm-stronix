// Perfis livres, PR 1 (plano
// docs/superpowers/plans/2026-12-07-perfis-livres-01-decisoes-pelo-perfil.md):
// as travas que eram do papel professor passam a ser do perfil. Como os
// outros *Rules.test.js, lê o texto da regra, que o Johnny publica à mão. A
// equivalência com as regras de antes foi conferida no emulador (descrição do
// PR).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function funcao(nome) {
  const inicio = RULES.indexOf(`function ${nome}(appId) {`);
  expect(inicio, nome).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

describe('as travas do professor saem do papel e vão para o perfil', () => {
  it('o papel professor só é lido para o professor sem cópia do perfil', () => {
    const usos = [...RULES.matchAll(/isProfessor\(appId\)/g)].map((m) => RULES.slice(RULES.lastIndexOf('\n', m.index) + 1, RULES.indexOf('\n', m.index)).trim());
    expect(usos.filter((linha) => !linha.startsWith('//'))).toEqual([
      'function isProfessor(appId) {',
      'return isProfessor(appId) && !temCopia(appId);',
    ]);
  });

  it('atende faz a conta do atendeLeads: o gestor, a conta antiga, a marca da cópia e, sem ela, o papel', () => {
    const f = funcao('atende');
    expect(f).toContain('!exists(');
    expect(f).toContain("userDoc(appId).data.get('role', null) == 'admin'");
    expect(f).toContain("userDoc(appId).data.get('acesso', null) == null");
    expect(f).toContain("userDoc(appId).data.acesso.get('atende', userDoc(appId).data.get('role', null) != 'professor')");
  });

  it('escreve no lead quem atende ou tem uma permissão que grava no lead; o Financeiro soma as dele', () => {
    expect(funcao('escreveNoLead')).toContain('atende(appId)');
    for (const p of ['ficha.mudarFase', 'cadastro.editar', 'contrato.editar', 'freepass.lancar']) expect(funcao('escreveNoLead')).toContain(`'${p}'`);
    expect(funcao('mexeNoFinanceiro')).toContain('escreveNoLead(appId)');
    for (const p of ['tela.financeiro', 'fin.receber', 'fin.cobranca']) expect(funcao('mexeNoFinanceiro')).toContain(`'${p}'`);
  });

  it('dá aula quem tem o professorId no cadastro, com qualquer perfil', () => {
    const f = funcao('daAula');
    expect(f).toContain("userDoc(appId).data.get('professorId', null) != null");
    expect(f).not.toContain('role');
  });
});
