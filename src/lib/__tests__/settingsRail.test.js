// O trilho das Configurações e a tabela de endereços são dois lugares que
// precisam concordar: o id do item do trilho vira o segmento da seção. Se o id
// não estiver em SETTINGS_SECTIONS, o hrefFor tira a seção do endereço calado,
// o endereço vira /<academia>/configuracoes e a tela abre na seção padrão. O
// clique parece funcionar e leva ao lugar errado, sem erro, sem lint e sem
// teste vermelho. Este arquivo é quem cobra.
//
// A mesma dupla existe na ficha (FICHA_TABS e o `value` de cada aba), e lá o
// contrato é cobrado renderizando a ficha, em profileLinks.test.js.
import { describe, it, expect } from 'vitest';
import { SETTINGS_SECTIONS, SCREENS, hrefFor } from '../routes.js';
import {
  SETTINGS_RAIL_GROUPS, SETTINGS_RAIL_GROUPS_2, SETTINGS_RAIL_IDS, SETTINGS_DEFAULT_SECTION,
  settingsRailGroups, settingsSection, buscarConfiguracao, grupoDaSecao, itemDaSecao, secoesDoItem,
} from '../settingsRail.js';
import { SETTINGS_GROUP_ICONS, SETTINGS_ITEM_ICONS, EXTERNAL_ICON } from '../../views/settings/settingsRailIcons.js';
import { ACTIONS, PERMS_DE_CONFIG, podeConfigurar } from '../acesso.js';

const T = 'academia-alpha';
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const MOD = ['faltosos'];
const idsDo = (canImport, modulos = MOD) => settingsRailGroups(canImport, modulos).flatMap((g) => g.items.map((i) => i.id));
const todosOsItens = SETTINGS_RAIL_GROUPS.flatMap((g) => g.items);

describe('trilho das Configurações', () => {
  it('todo destino do trilho é uma seção da tabela de endereços', () => {
    expect(SETTINGS_RAIL_IDS.length).toBeGreaterThan(0);
    for (const id of SETTINGS_RAIL_IDS) expect(own(SETTINGS_SECTIONS, id), id).toBe(true);
  });

  it('todo destino do trilho monta endereço com a seção dentro', () => {
    for (const id of SETTINGS_RAIL_IDS) {
      expect(hrefFor(T, 'settings', { sub: id }), id).toBe(`/${T}/configuracoes/${SETTINGS_SECTIONS[id]}`);
    }
  });

  it('nenhum destino repetido', () => {
    expect(new Set(SETTINGS_RAIL_IDS).size).toBe(SETTINGS_RAIL_IDS.length);
    expect(new Set(todosOsItens.map((i) => i.id)).size).toBe(todosOsItens.length);
  });

  it('sete blocos, na ordem do mockup A, com id próprio', () => {
    expect(SETTINGS_RAIL_GROUPS.map((g) => g.id)).toEqual(['overview', 'academia', 'equipe', 'dia', 'funil', 'conexoes', 'base']);
    expect(SETTINGS_RAIL_GROUPS.map((g) => g.label)).toEqual([null, 'Academia', 'Equipe', 'Dia a dia', 'Funil', 'Conexões', 'Manutenção da base']);
    expect(new Set(SETTINGS_RAIL_GROUPS.map((g) => g.id)).size).toBe(7);
  });

  it('Perfil da academia e Plano & faturas são seções, com endereço próprio', () => {
    expect(SETTINGS_RAIL_IDS).toContain('profile');
    expect(SETTINGS_RAIL_IDS).toContain('billing');
    expect(hrefFor(T, 'settings', { sub: 'profile' })).toBe(`/${T}/configuracoes/perfil-da-academia`);
    expect(hrefFor(T, 'settings', { sub: 'billing' })).toBe(`/${T}/configuracoes/plano-e-faturas`);
  });

  // Rotinas é uma tela do menu, não uma seção: sem esta saída o contrato acima
  // (todo destino é uma seção) reprovaria o item.
  it('Rotinas leva à outra tela e fica fora do contrato de seção', () => {
    const rotinas = todosOsItens.find((i) => i.id === 'rotinas');
    expect(rotinas.screen).toBe('rotinas');
    expect(SCREENS[rotinas.screen]).toBeTruthy();
    expect(SETTINGS_RAIL_IDS).not.toContain('rotinas');
    expect(own(SETTINGS_SECTIONS, 'rotinas')).toBe(false);
    expect(hrefFor(T, rotinas.screen)).toBe(`/${T}/rotinas`);
  });

  it('a seção padrão sai da tabela de endereços e está no trilho', () => {
    expect(SETTINGS_DEFAULT_SECTION).toBe(SCREENS.settings.subPadrao);
    expect(SETTINGS_RAIL_IDS).toContain(SETTINGS_DEFAULT_SECTION);
  });

  it('Importar clientes só aparece na sessão assumida', () => {
    expect(idsDo(true)).toContain('import');
    expect(idsDo(false)).not.toContain('import');
    expect(idsDo(false, [])).not.toContain('import');
    // Sem o módulo, a sessão assumida tem a tabela de antes inteira.
    expect(settingsRailGroups(true, [])).toBe(SETTINGS_RAIL_GROUPS);
    // O trilho da sessão comum continua com todos os outros destinos.
    expect(idsDo(false, [])).toEqual(todosOsItens.map((i) => i.id).filter((id) => id !== 'import'));
    // Importar clientes é o único item que some, e o grupo dele continua com os outros dois.
    for (const modulos of [MOD, []]) {
      const grupo = settingsRailGroups(false, modulos).find((g) => g.items.some((i) => i.id === 'transfer'));
      expect(grupo.items.map((i) => i.id)).not.toContain('import');
    }
  });

  it('o item de Transferir carteira mantém o rótulo que a recusa de carteira do professor cita', () => {
    expect(todosOsItens.find((i) => i.id === 'transfer').label).toBe('Transferir carteira');
  });

  // O ícone de cada destino é a TERCEIRA tabela ligada pelo mesmo id (a segunda
  // é o resumo do grupo). Destino novo sem ícone cai em ICONS[id] === undefined:
  // o trilho quebra ao desenhar o item. Lido do módulo, e não do texto da view.
  it('todo destino e todo grupo do trilho têm ícone, e nenhum ícone sobra', () => {
    const tabelas = [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2];
    const itens = [...new Set(tabelas.flatMap((g) => g.items.map((i) => i.id)))];
    for (const id of itens) expect(SETTINGS_ITEM_ICONS[id], id).toBeTruthy();
    for (const id of Object.keys(SETTINGS_ITEM_ICONS)) expect(itens, id).toContain(id);
    const grupos = [...new Set(tabelas.map((g) => g.id))];
    for (const id of grupos) expect(SETTINGS_GROUP_ICONS[id], id).toBeTruthy();
    for (const id of Object.keys(SETTINGS_GROUP_ICONS)) expect(grupos, id).toContain(id);
    expect(EXTERNAL_ICON).toBeTruthy();
  });

  // O plano de carreira mora atrás do módulo da STRONIX (Stronix 2.0, chave
  // faltosos), como as telas de professores.
  it('Plano de carreira só aparece com o módulo, no grupo Equipe', () => {
    const equipe = (modulos) => settingsRailGroups(false, modulos).find((g) => g.id === 'equipe').items.map((i) => i.label);
    expect(equipe(MOD)).toEqual(['Pessoas', 'Perfis de acesso', 'Plano de carreira', 'Rotinas', 'Transferir carteira']);
    expect(equipe([])).toEqual(['Equipe & acessos']);
    expect(equipe(undefined)).toEqual(['Equipe & acessos']);
    expect(idsDo(true, [])).not.toContain('carreira');
    expect(hrefFor(T, 'settings', { sub: 'carreira' })).toBe(`/${T}/configuracoes/carreira`);
  });

  it('sem o módulo, /configuracoes/carreira desenha a seção padrão', () => {
    expect(settingsSection('carreira', false, [])).toBe(SETTINGS_DEFAULT_SECTION);
    expect(settingsSection('carreira', true)).toBe(SETTINGS_DEFAULT_SECTION);
    expect(settingsSection('carreira', false, MOD)).toBe('carreira');
  });

  it('sem a sessão assumida, /configuracoes/importacao desenha a seção padrão', () => {
    expect(settingsSection('import', false)).toBe(SETTINGS_DEFAULT_SECTION);
    expect(settingsSection('import', true)).toBe('import');
    expect(settingsSection('catalogs', false)).toBe('catalogs');
    expect(settingsSection('zap', true)).toBe('zap');
  });

  it('as seções novas do Stronix 2.0 têm endereço próprio', () => {
    const novas = { contratos: 'contratos', modelosContrato: 'modelos-de-contrato', modalidades: 'modalidades', tags: 'etiquetas', sources: 'origens', loss: 'perdas', dores: 'dores' };
    for (const [id, seg] of Object.entries(novas)) {
      expect(SETTINGS_SECTIONS[id], id).toBe(seg);
      expect(hrefFor(T, 'settings', { sub: id })).toBe(`/${T}/configuracoes/${seg}`);
    }
  });
});

describe('trilho do Stronix 2.0', () => {
  it('cada grupo tem a cor dele, sem repetir', () => {
    const cores = SETTINGS_RAIL_GROUPS_2.map((g) => g.assunto);
    expect(cores.every(Boolean)).toBe(true);
    expect(new Set(cores).size).toBe(cores.length);
  });

  const grupos2 = (canImport = false) => settingsRailGroups(canImport, MOD);
  const ids2 = (canImport = false) => grupos2(canImport).flatMap((g) => g.items.map((i) => i.id));

  it('com o módulo, os cinco grupos aprovados em 27/12/2026, sem a Visão geral nem o plano', () => {
    expect(grupos2().map((g) => g.label)).toEqual(['Academia', 'Equipe', 'Vendas', 'Leads e alunos', 'Conexões']);
    expect(ids2()).toEqual([
      'profile', 'logo', 'modalidades', 'financeiro',
      'team', 'perfis', 'carreira', 'rotinas', 'transfer',
      'contratos', 'modelosContrato', 'metas', 'comissoes',
      'funnels', 'cadastro', 'sources', 'pace', 'renovacao', 'faltas',
      'zap', 'catraca', 'coach', 'tv', 'pay',
    ]);
    expect(ids2(true)).toContain('import');
    expect(settingsRailGroups(true, MOD)).toBe(SETTINGS_RAIL_GROUPS_2);
  });

  it('todo destino do trilho do Stronix 2.0 é seção da tabela de endereços', () => {
    for (const it of SETTINGS_RAIL_GROUPS_2.flatMap((g) => g.items).filter((i) => !i.screen)) {
      expect(own(SETTINGS_SECTIONS, it.id), it.id).toBe(true);
      expect(SETTINGS_RAIL_IDS, it.id).toContain(it.id);
    }
    const itens2 = SETTINGS_RAIL_GROUPS_2.flatMap((g) => g.items.map((i) => i.id));
    expect(new Set(itens2).size).toBe(itens2.length);
  });

  it('sem o módulo, o trilho é o de antes, sem o Plano de carreira', () => {
    const ids = settingsRailGroups(false, []).flatMap((g) => g.items.map((i) => i.id));
    expect(ids).toContain('overview');
    expect(ids).toContain('catalogs');
    expect(ids).not.toContain('contratos');
    expect(ids).not.toContain('carreira');
  });

  it('os endereços antigos abrem a seção nova com o módulo', () => {
    expect(settingsSection('catalogs', false, MOD)).toBe('tags');
    expect(settingsSection('sched', false, MOD)).toBe('modalidades');
    expect(settingsSection('overview', false, MOD)).toBe('team');
    expect(settingsSection('billing', false, MOD)).toBe('billing');
    expect(settingsSection('import', false, MOD)).toBe(SETTINGS_DEFAULT_SECTION);
    expect(settingsSection('import', true, MOD)).toBe('import');
  });

  it('sem o módulo, as seções novas caem na seção padrão', () => {
    for (const id of ['contratos', 'modalidades', 'metas', 'comissoes', 'financeiro', 'tags', 'sources', 'loss', 'dores', 'carreira']) {
      expect(settingsSection(id, false, []), id).toBe(SETTINGS_DEFAULT_SECTION);
    }
    expect(settingsSection('catalogs', false, [])).toBe('catalogs');
    expect(settingsSection('billing', false, [])).toBe('billing');
  });

  it('a busca acha pelo nome, pela frase, pelo grupo e pelas outras palavras, sem acento e sem caixa', () => {
    const acha = (texto) => buscarConfiguracao(grupos2(), texto).map((x) => x.item.id);
    expect(acha('')).toEqual([]);
    expect(acha('  ')).toEqual([]);
    expect(acha('etiqueta')).toEqual(['sources']);
    expect(acha('MULTA')).toEqual(['financeiro']);
    expect(acha('conexoes')).toEqual(expect.arrayContaining(['zap', 'catraca', 'coach', 'tv', 'pay']));
    expect(acha('xyz')).toEqual([]);
  });

  it('as Listas do cadastro são uma página com quatro endereços', () => {
    const listas = itemDaSecao(grupos2(), 'sources');
    expect(secoesDoItem(listas)).toEqual(['sources', 'dores', 'tags', 'loss']);
    for (const id of secoesDoItem(listas)) {
      expect(settingsSection(id, false, MOD)).toBe(id);
      expect(itemDaSecao(grupos2(), id)).toBe(listas);
      expect(grupoDaSecao(grupos2(), id).id).toBe('crm');
    }
  });
});

describe('Perfis de acesso no trilho', () => {
  it('fica no grupo Equipe da Gestão, depois de Pessoas', () => {
    const equipe = SETTINGS_RAIL_GROUPS_2.find((g) => g.id === 'equipe');
    expect(equipe.items.map((i) => i.id)).toEqual(['team', 'perfis', 'carreira', 'rotinas', 'transfer']);
    expect(equipe.items.find((i) => i.id === 'perfis').novoAte).toBe('2027-01-01');
    expect(SETTINGS_RAIL_GROUPS.flatMap((g) => g.items).some((i) => i.id === 'perfis')).toBe(false);
  });
});

describe('o trilho segue a permissão (perfis de acesso, PR 4b)', () => {
  const comPerfil = (permissoes) => ({ id: 'e', role: 'consultant', acesso: { perfilId: 'x', permissoes, alcance: {}, versao: 1 } });
  const MOD = ['faltosos'];
  const ids = (u) => settingsRailGroups(false, MOD, u).flatMap((g) => g.items.map((i) => i.id));

  it('mostra só as seções da permissão de quem abre', () => {
    expect(ids(comPerfil([ACTIONS.CFG_CRM]))).toEqual(['funnels', 'sources']);
    expect(ids(comPerfil([ACTIONS.CFG_METAS]))).toEqual(['metas', 'comissoes']);
  });
  it('o gestor e quem não passa usuário veem o trilho inteiro', () => {
    for (const u of [{ role: 'admin' }, null]) {
      expect(ids(u)).toContain('team');
      expect(ids(u)).toContain('perfis');
    }
  });
  it('a seção de entrada é a primeira que a pessoa pode abrir', () => {
    const metas = comPerfil([ACTIONS.CFG_METAS]);
    expect(settingsSection(undefined, false, MOD, metas)).toBe('metas');
    expect(settingsSection('team', false, MOD, metas)).toBe('metas');
    expect(settingsSection('billing', false, MOD, metas)).toBe('metas');
    expect(settingsSection('comissoes', false, MOD, metas)).toBe('comissoes');
    expect(settingsSection(undefined, false, MOD, comPerfil([ACTIONS.FALTOSOS_IMPORTAR]))).toBe('faltas');
  });
  it('Indicações sem dono saiu do sistema: o endereço antigo cai na seção padrão, sem tela vazia', () => {
    for (const mods of [[], MOD]) {
      expect(settingsSection('referral-owners', true, mods)).toBe('team');
      expect(settingsRailGroups(true, mods).flatMap((g) => g.items).map((i) => i.label)).not.toContain('Indicações sem dono');
    }
    // Só importava para essa página: sem ela, a permissão sozinha não abre Configurações.
    expect(podeConfigurar(comPerfil([ACTIONS.CFG_MANUTENCAO]))).toBe(false);
  });
  it('todo perm do trilho abre a tela de Configurações', () => {
    const perms = [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2].flatMap((g) => g.items)
      .flatMap((i) => [].concat(i.perm ?? [])).filter((p) => p !== ACTIONS.ROTINAS_MONTAR && p !== ACTIONS.CFG_MANUTENCAO);
    expect(perms.filter((p) => !PERMS_DE_CONFIG.includes(p))).toEqual([]);
    for (const g of [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2]) {
      for (const i of g.items) expect('perm' in i, i.id).toBe(true);
    }
  });
});
