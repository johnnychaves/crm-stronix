// Lista ao lado dos Relatórios: o contrato com a tabela de endereços, como o
// settingsRail.test.js faz com as Configurações.
import { describe, it, expect } from 'vitest';
import {
  RELATORIOS_RAIL_GROUPS, RELATORIOS_RAIL_IDS, RELATORIOS_DEFAULT_SECTION, relatoriosGroup, relatoriosGroups, relatoriosLugar, relatoriosSection,
} from '../relatoriosRail.js';
import { RELATORIOS_SUBS } from '../routes.js';

describe('lista ao lado dos Relatórios', () => {
  it('cada item e cada grupo é um submenu do endereço, e todo submenu do endereço está na lista', () => {
    expect([...RELATORIOS_RAIL_IDS, ...RELATORIOS_RAIL_GROUPS.map((g) => g.id)].sort()).toEqual(Object.keys(RELATORIOS_SUBS).sort());
  });

  it('o grupo Leads, com os cinco submenus na ordem da spec e os nomes do handoff, e depois Clientes e Financeiro', () => {
    expect(RELATORIOS_RAIL_GROUPS.map((g) => g.label)).toEqual(['Leads', 'Clientes', 'Financeiro']);
    expect(RELATORIOS_RAIL_GROUPS[2].items.map((i) => i.label)).toEqual(['Recebimentos', 'Inadimplência', 'A receber']);
    expect(RELATORIOS_RAIL_GROUPS[1].items.map((i) => i.label)).toEqual(['Base de clientes', 'Renovações', 'Saídas', 'Sem vir', 'Clientes bloqueados']);
    expect(RELATORIOS_RAIL_GROUPS[0].items.map((i) => i.label)).toEqual([
      'Entrada de leads', 'Conversão', 'Visitas e aulas', 'Perdas', 'Leads parados',
    ]);
  });

  it('o padrão é a Entrada, e submenu desconhecido cai nele', () => {
    expect(RELATORIOS_DEFAULT_SECTION).toBe('entrada');
    expect(relatoriosSection('conversao')).toBe('conversao');
    expect(relatoriosSection(null)).toBe('entrada');
    expect(relatoriosSection('perdas')).toBe('perdas');
    expect(relatoriosSection('clientes')).toBe('entrada');
    // Os da catraca só existem na Gestão: no Stronilead o endereço abre o padrão.
    expect(relatoriosSection('bloqueados')).toBe('entrada');
    expect(relatoriosSection('sem-vir', true)).toBe('sem-vir');
    expect(relatoriosGroups(false)[1].items.map((i) => i.id)).toEqual(['base', 'renovacoes', 'saidas']);
  });

  it('o Financeiro só existe na Gestão, para quem abre a tela Financeiro', () => {
    expect(relatoriosGroups(true, true)).toEqual(RELATORIOS_RAIL_GROUPS);
    [[true, false], [false, true], [false, false]].forEach(([gestao, financeiro]) => {
      expect(relatoriosGroups(gestao, financeiro).map((g) => g.id)).toEqual(['leads', 'clientes']);
      expect(relatoriosSection('recebimentos', gestao, financeiro)).toBe('entrada');
    });
    expect(relatoriosSection('a-receber', true, true)).toBe('a-receber');
    expect(relatoriosGroup('inadimplencia')).toBe('financeiro');
  });

  it('na Gestão, o grupo é uma tela, e o que a pessoa não vê abre o grupo Leads', () => {
    expect(relatoriosLugar('leads')).toMatchObject({ grupo: 'leads', secao: null });
    expect(relatoriosLugar('clientes').secoes).toEqual(['base', 'renovacoes', 'saidas', 'sem-vir', 'bloqueados']);
    expect(relatoriosLugar('bloqueados')).toMatchObject({ grupo: 'clientes', secao: 'bloqueados' });
    expect(relatoriosLugar('financeiro', true)).toMatchObject({ grupo: 'financeiro', secao: null });
    for (const sub of ['financeiro', 'recebimentos', null, 'nada']) expect(relatoriosLugar(sub)).toMatchObject({ grupo: 'leads', secao: null });
  });

  it('cada relatório sabe o grupo dele', () => {
    expect(relatoriosGroup('perdas')).toBe('leads');
    expect(['base', 'renovacoes', 'saidas'].map(relatoriosGroup)).toEqual(['clientes', 'clientes', 'clientes']);
  });

  it('nada muda em tempo de execução', () => {
    expect(Object.isFrozen(RELATORIOS_RAIL_GROUPS)).toBe(true);
    expect(Object.isFrozen(RELATORIOS_RAIL_GROUPS[0].items)).toBe(true);
  });
});
