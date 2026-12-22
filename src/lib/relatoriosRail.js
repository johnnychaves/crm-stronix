// Lista ao lado dos Relatórios (spec 2026-10-09, "A lista ao lado", e o
// handoff de docs/superpowers/specs/handoff-relatorios/): os grupos e os
// submenus, na ordem da tela. Cada item mostra só o nome, sem número (decisão
// do Johnny, 15/10/2026). Puro (sem React): o id de cada
// item é a chave dele em RELATORIOS_SUBS (src/lib/routes.js), e o
// relatoriosRail.test.js cobra isso. Os de Clientes chegaram em dezembro de
// 2026 (proposta https://claude.ai/artifact/Synhs14JC5FX776qEDB1uk).

import { SCREENS } from './routes.js';

export const RELATORIOS_RAIL_GROUPS = Object.freeze([
  Object.freeze({
    id: 'leads',
    label: 'Leads',
    items: Object.freeze([
      Object.freeze({ id: 'entrada', label: 'Entrada de leads' }),
      Object.freeze({ id: 'conversao', label: 'Conversão' }),
      Object.freeze({ id: 'visitas-e-aulas', label: 'Visitas e aulas' }),
      Object.freeze({ id: 'perdas', label: 'Perdas' }),
      Object.freeze({ id: 'parados', label: 'Leads parados' }),
    ]),
  }),
  Object.freeze({
    id: 'clientes',
    label: 'Clientes',
    items: Object.freeze([
      Object.freeze({ id: 'base', label: 'Base de clientes' }),
      Object.freeze({ id: 'renovacoes', label: 'Renovações' }),
      Object.freeze({ id: 'saidas', label: 'Saídas' }),
    ]),
  }),
]);

export const RELATORIOS_RAIL_IDS = Object.freeze(
  RELATORIOS_RAIL_GROUPS.flatMap((g) => g.items.map((i) => i.id)),
);

// O submenu de quem abre /relatorios sem submenu sai da tabela de endereços,
// para não existirem duas verdades.
export const RELATORIOS_DEFAULT_SECTION = SCREENS.relatorios.subPadrao;

// Submenu que a tela desenha: o do endereço, ou o padrão.
export const relatoriosSection = (sub) => (RELATORIOS_RAIL_IDS.includes(sub) ? sub : RELATORIOS_DEFAULT_SECTION);

// O grupo de cada submenu: é ele que diz de onde vêm os dados e quais filtros a
// barra mostra.
export const relatoriosGroup = (section) => RELATORIOS_RAIL_GROUPS.find((g) => g.items.some((i) => i.id === section))?.id ?? null;
