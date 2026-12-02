# Perfis de acesso, PR 1: catálogo e `can` com perfil — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** colocar no `src/lib/acesso.js` o catálogo de permissões e os perfis de fábrica, fazer `can` ler a cópia do perfil (`user.acesso`) e trocar as decisões fixas por permissões com nome, sem mudar nada do que cada pessoa pode hoje.

**Architecture:** o `acesso.js` continua puro e sem import (a `api/` o lê). `can(user, p)` responde pelo Gestor (tudo do catálogo), pela cópia `user.acesso.permissoes` quando existe, e senão pelo perfil de fábrica do papel. Ninguém grava `acesso` neste PR, então o resultado é o de hoje, e um teste de equivalência garante isso. As telas do catálogo ganham a trava `perm` em `SCREENS`, que o `canAccess` confere.

**Tech Stack:** JavaScript (sem TypeScript), React 19, Vitest (jsdom nos testes que montam tela).

Spec: `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md`. Visão geral: `docs/superpowers/plans/2026-12-01-perfis-de-acesso-00-visao-geral.md`.

Antes de começar: `git rev-list --count HEAD..origin/main` deve dar 0 (senão, traga a main). Rode a linha de base, igual ao CI, e anote o que já falha:

```bash
npm ci && npm run lint && npm test && npm run verificar:sentry && npm run build
```

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/acesso.js` | `ACTIONS` ampliado, `AREAS`, `CATALOGO_IDS`, `PERFIS_FABRICA`, `permissoesDe`, `can`, `alcanceDe`, `problemaDoPerfil`. Saem `LEADS_VER`, `SINO_EQUIPE`, `SUPORTE_ABRIR` e a tabela `PERMISSOES`. |
| `src/lib/__tests__/acesso.test.js` | Tabelas novas, equivalência com o código de antes, `alcanceDe`, `problemaDoPerfil`. |
| `src/App.jsx` | Suporte e sino da equipe por `isSeller`; busca por `TELA_LEADS`; título da Carreira e tela Rotinas pela permissão. |
| `src/lib/sidebarNav.js`, `src/lib/notifications.js`, `src/components/layout/GlobalSearch.jsx` | Os três nomes que saem. |
| `src/lib/routes.js` | `perm` em `SCREENS` e no `canAccess`; perfis de professor e de consultor pela `CARREIRA_EQUIPE`. |
| `src/modals/ContractModal.jsx`, `src/modals/LancarContratoGaveta.jsx`, `src/modals/ContractOutcomeModal.jsx`, `src/modals/VerRecebimentoModal.jsx`, `src/views/MetaDiariaRoute.jsx`, `src/views/professores/ProfessorPerfilView.jsx`, `src/views/professores/ConsultorPerfilView.jsx`, `src/lib/faltosos/abaFaltosos.js` | `isGestor` vira a permissão. |
| `src/views/LeadProfileView.jsx`, `src/lib/contractsTab.js`, `src/components/profile/contracts/ContractsTab.jsx`, `src/components/profile/contracts/NextContractStrip.jsx`, `src/components/profile/ContextCard.jsx` | Excluir lead, freepass repetido, ações de contrato separadas, perda e troca de responsável. |
| `src/lib/financeiro/permissoes.js` (novo) | `acoesDoFinanceiro(user)`: um objeto com cada ação do Financeiro. |
| `src/components/profile/financeiro/FinanceiroTab.jsx`, `src/views/financeiro/CobrarAba.jsx`, `src/views/financeiro/AReceberAba.jsx`, `src/views/financeiro/FinanceiroView.jsx` | Botões do Financeiro pelas permissões. |
| `src/views/KanbanView.jsx` | Soltar em Perda pede `LEAD_PERDA`. |
| `src/lib/__tests__/gestorSweep.test.js` (novo) | `isGestor` só nos arquivos do que continua do Gestor. |
| `CLAUDE.md` | A regra dos perfis nas Convenções gerais e a trava `perm` em "Endereço de cada tela". |

---

### Task 1: o catálogo e o `can` novo

**Files:**
- Modify: `src/lib/acesso.js`
- Test: `src/lib/__tests__/acesso.test.js`

- [ ] **Step 1: escrever os testes que vão falhar**

Em `src/lib/__tests__/acesso.test.js`, troque o import do topo por:

```js
import {
  ROLES, roleOf, isGestor, isProfessor, isSeller, isMetaParticipant, ROLE_LABELS, roleLabel,
  ACTIONS, can, PROFESSOR_SCREENS, canOpenScreen,
  AREAS, CATALOGO_IDS, PERFIS_FABRICA, permissoesDe, alcanceDe, problemaDoPerfil,
} from '../acesso.js';
```

Troque o teste `'os nomes das ações não mudam'` por este (os nomes antigos continuam iguais; saem `LEADS_VER`, `SINO_EQUIPE` e `SUPORTE_ABRIR`):

```js
  it('os nomes das ações não mudam depois de publicados', () => {
    expect(ACTIONS).toEqual({
      TELA_OPERACIONAL: 'tela.operacional',
      TELA_CRM: 'tela.crm',
      TELA_GERENCIAL: 'tela.gerencial',
      TELA_LEADS: 'tela.leads',
      TELA_CLIENTES: 'tela.clientes',
      TELA_FINANCEIRO: 'tela.financeiro',
      TELA_RELATORIOS: 'tela.relatorios',
      LEAD_CRIAR: 'lead.criar',
      FICHA_MUDAR_FASE: 'ficha.mudarFase',
      LEAD_PERDA: 'lead.perda',
      LEAD_RESPONSAVEL: 'lead.responsavel',
      LEAD_EXCLUIR: 'lead.excluir',
      CADASTRO_EDITAR: 'cadastro.editar',
      INDICACAO_CADASTRAR: 'indicacao.cadastrar',
      CLIENTES_EXPORTAR: 'clientes.exportar',
      CONTRATO_EDITAR: 'contrato.editar',
      CONTRATO_CORRIGIR: 'contrato.corrigir',
      CONTRATO_TRANCAR: 'contrato.trancar',
      CONTRATO_TRANCAR_ACIMA: 'contrato.trancarAcima',
      CONTRATO_CANCELAR: 'contrato.cancelar',
      CONTRATO_RESPONSAVEL: 'contrato.responsavel',
      FREEPASS_LANCAR: 'freepass.lancar',
      FREEPASS_REPETIR: 'freepass.repetir',
      FIN_RECEBER: 'fin.receber',
      FIN_VENCIMENTO: 'fin.vencimento',
      FIN_RENEGOCIAR: 'fin.renegociar',
      FIN_COBRANCA: 'fin.cobranca',
      FIN_CANCELAR: 'fin.cancelar',
      FIN_DESFAZER: 'fin.desfazer',
      META_VER_OUTROS: 'meta.verOutros',
      ROTINAS_MONTAR: 'rotinas.montar',
      RELATORIOS_EXPORTAR: 'relatorios.exportar',
      CARREIRA_EQUIPE: 'carreira.equipe',
      FALTOSOS_IMPORTAR: 'faltosos.importar',
      CFG_CONTRATOS: 'cfg.contratos',
      CFG_CRM: 'cfg.crm',
      CFG_METAS: 'cfg.metas',
      CFG_EQUIPE: 'cfg.equipe',
      CFG_DIAADIA: 'cfg.diaadia',
      CFG_CONEXOES: 'cfg.conexoes',
      CFG_MANUTENCAO: 'cfg.manutencao',
    });
  });

  it('toda permissão está numa área só, e toda área é do catálogo', () => {
    const daArea = AREAS.flatMap((a) => [...a.telas, ...a.acoes]);
    expect(new Set(daArea).size).toBe(daArea.length);
    expect([...daArea].sort()).toEqual([...CATALOGO_IDS].sort());
    expect([...CATALOGO_IDS].sort()).toEqual(Object.values(ACTIONS).sort());
  });
```

Na lista do teste `'nada muda em tempo de execução'`, acrescente `AREAS`, `CATALOGO_IDS` e `PERFIS_FABRICA`.

Troque o `describe('can', ...)` inteiro por:

```js
// O que cada papel fazia antes dos perfis (a tabela PERMISSOES de 01/12/2026).
// Gestor e consultor faziam todas estas; o professor, nenhuma.
const ANTIGAS = ['lead.criar', 'cadastro.editar', 'ficha.mudarFase', 'contrato.editar',
  'freepass.lancar', 'indicacao.cadastrar', 'clientes.exportar', 'relatorios.exportar'];
// O que era isGestor e virou permissão: o consultor de fábrica não tem.
const SO_DO_GESTOR = ['lead.excluir', 'contrato.trancarAcima', 'contrato.responsavel', 'freepass.repetir',
  'fin.cancelar', 'fin.desfazer', 'meta.verOutros', 'rotinas.montar', 'carreira.equipe', 'faltosos.importar',
  'cfg.contratos', 'cfg.crm', 'cfg.metas', 'cfg.equipe', 'cfg.diaadia', 'cfg.conexoes', 'cfg.manutencao'];

describe('can, sem perfil gravado: igual ao código de antes', () => {
  it('gestor e consultor fazem tudo o que faziam', () => {
    for (const p of ANTIGAS) {
      expect(can(gestor, p), p).toBe(true);
      expect(can(consultor, p), p).toBe(true);
      expect(can(semPapel, p), p).toBe(true);
      expect(can(legado, p), p).toBe(true);
    }
  });

  it('o que era isGestor continua só do gestor', () => {
    for (const p of SO_DO_GESTOR) {
      expect(can(gestor, p), p).toBe(true);
      expect(can(consultor, p), p).toBe(false);
    }
  });

  it('as ações de quem vende, que ganharam nome agora, o consultor de fábrica tem', () => {
    const deQuemVende = ['lead.perda', 'lead.responsavel', 'contrato.corrigir', 'contrato.trancar',
      'contrato.cancelar', 'fin.receber', 'fin.vencimento', 'fin.renegociar', 'fin.cobranca'];
    for (const p of deQuemVende) expect(can(consultor, p), p).toBe(true);
  });

  it('o consultor entra em todas as telas do catálogo', () => {
    for (const p of CATALOGO_IDS.filter((x) => x.startsWith('tela.'))) expect(can(consultor, p), p).toBe(true);
  });

  it('o professor só tem a tela de Clientes, com ou sem professor ligado', () => {
    const solto = { id: 'u7', role: 'professor' };
    for (const p of CATALOGO_IDS) {
      expect(can(professor, p), p).toBe(p === 'tela.clientes');
      expect(can(solto, p), p).toBe(p === 'tela.clientes');
    }
  });

  it('sem usuário, nada', () => {
    for (const p of CATALOGO_IDS) {
      expect(can(null, p)).toBe(false);
      expect(can(undefined, p)).toBe(false);
    }
  });

  // Em produção a recusa é silenciosa. O nome errado em ACTIONS.NOME, que
  // chegaria aqui como undefined, é barrado antes pelo acessoActionsRef.test.js.
  it('permissão fora do catálogo é recusada para todos, gestor incluído', () => {
    expect(can(gestor, 'tela.pipeline')).toBe(false);
    expect(can(gestor, undefined)).toBe(false);
    expect(can(consultor, 'sino.equipe')).toBe(false);
  });
});

describe('can com o perfil gravado no cadastro (acesso)', () => {
  const estagiario = { id: 'u8', role: 'consultant', acesso: { perfilId: 'p1', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' } } };

  it('vale a cópia gravada, não o perfil de fábrica', () => {
    expect(can(estagiario, 'lead.criar')).toBe(true);
    expect(can(estagiario, 'tela.leads')).toBe(true);
    expect(can(estagiario, 'contrato.editar')).toBe(false);
    expect(can(estagiario, 'tela.financeiro')).toBe(false);
  });

  it('o gestor ignora a cópia: pode tudo do catálogo', () => {
    const g = { ...gestor, acesso: { permissoes: [] } };
    for (const p of CATALOGO_IDS) expect(can(g, p), p).toBe(true);
  });

  it('cópia sem lista de permissões vale o perfil de fábrica', () => {
    expect(can({ ...consultor, acesso: { perfilId: 'x' } }, 'lead.criar')).toBe(true);
  });

  it('permissoesDe devolve a lista que o can usa', () => {
    expect(permissoesDe(estagiario)).toEqual(['tela.leads', 'lead.criar']);
    expect(permissoesDe(professor)).toEqual(PERFIS_FABRICA.professor.permissoes);
    expect(permissoesDe(consultor)).toEqual(PERFIS_FABRICA.consultor.permissoes);
  });
});

describe('alcanceDe', () => {
  it('sem perfil gravado, toda a academia, como hoje', () => {
    expect(alcanceDe(consultor, 'leads')).toBe('tudo');
    expect(alcanceDe(professor, 'clientes')).toBe('tudo');
  });

  it('com a cópia, o alcance gravado; valor desconhecido vale tudo', () => {
    const u = { ...consultor, acesso: { permissoes: [], alcance: { leads: 'meu', clientes: 'outro' } } };
    expect(alcanceDe(u, 'leads')).toBe('meu');
    expect(alcanceDe(u, 'clientes')).toBe('tudo');
    expect(alcanceDe(u, 'financeiro')).toBe('tudo');
  });

  it('o gestor vê toda a academia, qualquer que seja a cópia', () => {
    expect(alcanceDe({ ...gestor, acesso: { alcance: { leads: 'meu' } } }, 'leads')).toBe('tudo');
  });

  it('sem usuário, só o dele', () => {
    expect(alcanceDe(null, 'leads')).toBe('meu');
  });
});

describe('problemaDoPerfil', () => {
  const ok = { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: { leads: 'meu' } };
  const ctx = { nomesUsados: ['Gestor', 'Consultor'], comModulo: true };

  it('perfil certo não tem problema', () => {
    expect(problemaDoPerfil(ok, ctx)).toBe('');
  });

  it('nome vazio, longo demais ou repetido (sem contar acento e caixa)', () => {
    expect(problemaDoPerfil({ ...ok, nome: '  ' }, ctx)).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    expect(problemaDoPerfil({ ...ok, nome: 'x'.repeat(41) }, ctx)).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    expect(problemaDoPerfil({ ...ok, nome: ' consultor ' }, ctx)).toBe('Já existe um perfil com esse nome.');
    expect(problemaDoPerfil({ ...ok, nome: 'GESTÓR' }, ctx)).toBe('Já existe um perfil com esse nome.');
  });

  it('tipo fora da lista, ou Dá aula sem o Stronix 2.0', () => {
    expect(problemaDoPerfil({ ...ok, tipo: 'gestao' }, ctx)).toBe('Escolha o que a pessoa faz.');
    expect(problemaDoPerfil({ ...ok, tipo: 'aula' }, { ...ctx, comModulo: false })).toBe('O perfil que dá aula só existe com o Stronix 2.0.');
    expect(problemaDoPerfil({ ...ok, tipo: 'aula' }, ctx)).toBe('');
  });

  it('permissão fora do catálogo ou lista que não é lista', () => {
    expect(problemaDoPerfil({ ...ok, permissoes: ['sino.equipe'] }, ctx)).toBe('Há uma permissão que não existe mais. Recarregue a página.');
    expect(problemaDoPerfil({ ...ok, permissoes: 'tela.leads' }, ctx)).toBe('Há uma permissão que não existe mais. Recarregue a página.');
  });

  it('alcance só nas áreas que têm, com tudo ou meu', () => {
    expect(problemaDoPerfil({ ...ok, alcance: { contratos: 'meu' } }, ctx)).toBe('Há um alcance que não existe. Recarregue a página.');
    expect(problemaDoPerfil({ ...ok, alcance: { leads: 'nenhum' } }, ctx)).toBe('Há um alcance que não existe. Recarregue a página.');
  });
});
```

Apague o teste `'as decisões do professor ditas com o nome: sem Suporte, sem leads na busca, sino sem carteira'`: as três ações saem do catálogo, e o Task 2 cobre a troca delas.

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/acesso.test.js`
Expected: FAIL (`AREAS`, `CATALOGO_IDS`, `PERFIS_FABRICA` e os outros não existem).

- [ ] **Step 3: implementar no `src/lib/acesso.js`**

Troque o bloco do comentário de `ACTIONS` até o fim do `can` (do `// Ações que dependem do papel.` até o `}` do `can`) por:

```js
// O catálogo de permissões dos perfis de acesso (spec
// docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md). O valor de
// cada uma fica gravado nos perfis e no cadastro das pessoas, então nunca muda
// depois de publicado; o nome da constante pode mudar.
export const ACTIONS = Object.freeze({
  TELA_OPERACIONAL: 'tela.operacional',
  TELA_CRM: 'tela.crm',
  TELA_GERENCIAL: 'tela.gerencial',
  TELA_LEADS: 'tela.leads',
  TELA_CLIENTES: 'tela.clientes',
  TELA_FINANCEIRO: 'tela.financeiro',
  TELA_RELATORIOS: 'tela.relatorios',
  LEAD_CRIAR: 'lead.criar',
  FICHA_MUDAR_FASE: 'ficha.mudarFase',
  LEAD_PERDA: 'lead.perda',
  LEAD_RESPONSAVEL: 'lead.responsavel',
  LEAD_EXCLUIR: 'lead.excluir',
  CADASTRO_EDITAR: 'cadastro.editar',
  INDICACAO_CADASTRAR: 'indicacao.cadastrar',
  CLIENTES_EXPORTAR: 'clientes.exportar',
  // Vender e renovar. O nome antigo ficou, porque já era o da venda.
  CONTRATO_EDITAR: 'contrato.editar',
  CONTRATO_CORRIGIR: 'contrato.corrigir',
  CONTRATO_TRANCAR: 'contrato.trancar',
  CONTRATO_TRANCAR_ACIMA: 'contrato.trancarAcima',
  CONTRATO_CANCELAR: 'contrato.cancelar',
  CONTRATO_RESPONSAVEL: 'contrato.responsavel',
  FREEPASS_LANCAR: 'freepass.lancar',
  FREEPASS_REPETIR: 'freepass.repetir',
  FIN_RECEBER: 'fin.receber',
  FIN_VENCIMENTO: 'fin.vencimento',
  FIN_RENEGOCIAR: 'fin.renegociar',
  FIN_COBRANCA: 'fin.cobranca',
  FIN_CANCELAR: 'fin.cancelar',
  FIN_DESFAZER: 'fin.desfazer',
  META_VER_OUTROS: 'meta.verOutros',
  ROTINAS_MONTAR: 'rotinas.montar',
  RELATORIOS_EXPORTAR: 'relatorios.exportar',
  CARREIRA_EQUIPE: 'carreira.equipe',
  FALTOSOS_IMPORTAR: 'faltosos.importar',
  CFG_CONTRATOS: 'cfg.contratos',
  CFG_CRM: 'cfg.crm',
  CFG_METAS: 'cfg.metas',
  CFG_EQUIPE: 'cfg.equipe',
  CFG_DIAADIA: 'cfg.diaadia',
  CFG_CONEXOES: 'cfg.conexoes',
  CFG_MANUTENCAO: 'cfg.manutencao',
});

const A = ACTIONS;

// As áreas da tela de perfis, na ordem da tela. `telas` são as permissões de
// entrar (a área sem nenhuma é a que não tem tela própria); `alcance` diz se a
// área tem "Toda a academia" ou "Só os dele".
const area = (id, nome, telas, acoes, alcance = false) => Object.freeze({
  id, nome, telas: Object.freeze(telas), acoes: Object.freeze(acoes), alcance,
});
export const AREAS = Object.freeze([
  area('visao', 'Visão geral', [A.TELA_OPERACIONAL, A.TELA_CRM, A.TELA_GERENCIAL], [], true),
  area('leads', 'Pipeline e leads', [A.TELA_LEADS], [A.LEAD_CRIAR, A.FICHA_MUDAR_FASE, A.LEAD_PERDA, A.LEAD_RESPONSAVEL, A.LEAD_EXCLUIR], true),
  area('clientes', 'Clientes e ficha', [A.TELA_CLIENTES], [A.CADASTRO_EDITAR, A.INDICACAO_CADASTRAR, A.CLIENTES_EXPORTAR], true),
  area('contratos', 'Contratos e freepass', [], [A.CONTRATO_EDITAR, A.CONTRATO_CORRIGIR, A.CONTRATO_TRANCAR, A.CONTRATO_TRANCAR_ACIMA, A.CONTRATO_CANCELAR, A.CONTRATO_RESPONSAVEL, A.FREEPASS_LANCAR, A.FREEPASS_REPETIR]),
  area('financeiro', 'Financeiro', [A.TELA_FINANCEIRO], [A.FIN_RECEBER, A.FIN_VENCIMENTO, A.FIN_RENEGOCIAR, A.FIN_COBRANCA, A.FIN_CANCELAR, A.FIN_DESFAZER], true),
  area('meta', 'Meta diária e rotinas', [], [A.META_VER_OUTROS, A.ROTINAS_MONTAR]),
  area('relatorios', 'Relatórios', [A.TELA_RELATORIOS], [A.RELATORIOS_EXPORTAR], true),
  area('carreira', 'Carreira', [], [A.CARREIRA_EQUIPE, A.FALTOSOS_IMPORTAR]),
  area('config', 'Configurações', [], [A.CFG_CONTRATOS, A.CFG_CRM, A.CFG_METAS, A.CFG_EQUIPE, A.CFG_DIAADIA, A.CFG_CONEXOES, A.CFG_MANUTENCAO]),
]);

export const CATALOGO_IDS = Object.freeze(AREAS.flatMap((a) => [...a.telas, ...a.acoes]));
const AREAS_COM_ALCANCE = Object.freeze(AREAS.filter((a) => a.alcance).map((a) => a.id));

// O que era só do gestor até 01/12/2026 (isGestor espalhado pelo app). O
// consultor de fábrica tem todo o resto, que é o que ele podia.
const SO_DO_GESTOR = Object.freeze([
  A.LEAD_EXCLUIR, A.CONTRATO_TRANCAR_ACIMA, A.CONTRATO_RESPONSAVEL, A.FREEPASS_REPETIR,
  A.FIN_CANCELAR, A.FIN_DESFAZER, A.META_VER_OUTROS, A.ROTINAS_MONTAR,
  A.CARREIRA_EQUIPE, A.FALTOSOS_IMPORTAR,
  A.CFG_CONTRATOS, A.CFG_CRM, A.CFG_METAS, A.CFG_EQUIPE, A.CFG_DIAADIA, A.CFG_CONEXOES, A.CFG_MANUTENCAO,
]);

const fabrica = (id, nome, tipo, permissoes) => Object.freeze({
  id, nome, tipo, permissoes: Object.freeze(permissoes), alcance: Object.freeze({}),
});
// Os perfis que já vêm prontos. O Gestor não está aqui: ele é o papel
// 'admin' e pode tudo (can). O professor fica com Clientes; na ficha ele
// registra anotação, WhatsApp, ligação e agendamento, que não passam pelo
// catálogo, e as travas dele moram em firestore.rules.
export const PERFIS_FABRICA = Object.freeze({
  consultor: fabrica('consultor', 'Consultor', 'vende', CATALOGO_IDS.filter((p) => !SO_DO_GESTOR.includes(p))),
  professor: fabrica('professor', 'Professor', 'aula', [A.TELA_CLIENTES]),
});

// As permissões de quem não é gestor: a cópia do perfil gravada no cadastro
// pelo servidor (acesso.permissoes) ou, sem ela, o perfil de fábrica do papel.
export function permissoesDe(user) {
  const salvas = user?.acesso?.permissoes;
  if (Array.isArray(salvas)) return salvas;
  return (isProfessor(user) ? PERFIS_FABRICA.professor : PERFIS_FABRICA.consultor).permissoes;
}

// Permissão que não está no catálogo é recusada em silêncio, para todos, para
// nada quebrar em produção. Por isso um nome errado (ACTIONS.LEAD_CRAIR vira
// undefined) esconderia o botão de todo mundo sem erro: o
// acessoActionsRef.test.js confere que todo ACTIONS.NOME de src/ e api/ existe.
//
// `can` olha só o perfil. Ter login (authUid, canEditLead em leads.js)
// continua sendo conferido à parte.
export function can(user, action) {
  if (!user || !CATALOGO_IDS.includes(action)) return false;
  if (isGestor(user)) return true;
  return permissoesDe(user).includes(action);
}

// "Toda a academia" ('tudo') ou "Só os dele" ('meu') numa área com alcance.
// Sem a cópia gravada, toda a academia, como sempre foi.
export function alcanceDe(user, areaId) {
  if (!user) return 'meu';
  if (isGestor(user)) return 'tudo';
  return user.acesso?.alcance?.[areaId] === 'meu' ? 'meu' : 'tudo';
}

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// O que impede salvar um perfil, ou '' quando nada impede. A tela e o
// servidor (api/admin-users.js, PR 2) usam a mesma conta. `nomesUsados` traz os
// nomes dos outros perfis da academia, com o Gestor.
export function problemaDoPerfil(perfil, { nomesUsados = [], comModulo = false } = {}) {
  const nome = String(perfil?.nome || '').trim();
  if (!nome || nome.length > 40) return 'Dê um nome ao perfil, com até 40 caracteres.';
  if (nomesUsados.some((n) => semAcento(n) === semAcento(nome))) return 'Já existe um perfil com esse nome.';
  if (perfil.tipo !== 'vende' && perfil.tipo !== 'aula') return 'Escolha o que a pessoa faz.';
  if (perfil.tipo === 'aula' && !comModulo) return 'O perfil que dá aula só existe com o Stronix 2.0.';
  if (!Array.isArray(perfil.permissoes) || perfil.permissoes.some((p) => !CATALOGO_IDS.includes(p))) {
    return 'Há uma permissão que não existe mais. Recarregue a página.';
  }
  const alcance = perfil.alcance || {};
  if (typeof alcance !== 'object' || Object.entries(alcance).some(([k, v]) => !AREAS_COM_ALCANCE.includes(k) || (v !== 'tudo' && v !== 'meu'))) {
    return 'Há um alcance que não existe. Recarregue a página.';
  }
  return '';
}
```

Apague a constante `TODAS` e a tabela `PERMISSOES`. No comentário do topo do arquivo, troque o parágrafo "Quando os perfis editáveis vierem..." por: `Os perfis de acesso (spec 2026-12-01) moram aqui: o catálogo, os perfis de fábrica e o can, que lê a cópia do perfil gravada no cadastro.`

- [ ] **Step 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/acesso.test.js src/lib/__tests__/acessoImports.test.js`
Expected: PASS. O `acessoActionsRef.test.js` ainda falha, porque `LEADS_VER`, `SINO_EQUIPE` e `SUPORTE_ABRIR` continuam citados: o Task 2 resolve.

- [ ] **Step 5: commit**

```bash
git add src/lib/acesso.js src/lib/__tests__/acesso.test.js
git commit -m "feat: catálogo de permissões e can com o perfil de acesso"
```

---

### Task 2: os três nomes que saem do catálogo

**Files:**
- Modify: `src/App.jsx:270-294`, `src/App.jsx:1891`, `src/lib/sidebarNav.js:11,31`, `src/lib/notifications.js:11,51,151`, `src/components/layout/GlobalSearch.jsx:93`
- Test: `src/lib/__tests__/acessoActionsRef.test.js` (já existe), e os testes que já citam os três nomes

- [ ] **Step 1: rodar a varredura e ver falhar**

Run: `npx vitest run src/lib/__tests__/acessoActionsRef.test.js`
Expected: FAIL citando `SUPORTE_ABRIR`, `SINO_EQUIPE` e `LEADS_VER`.

- [ ] **Step 2: trocar as chamadas**

- `src/App.jsx:273`: `can(appUser, ACTIONS.SUPORTE_ABRIR)` vira `isSeller(appUser)`. O comentário da linha 270 passa a dizer: `O Suporte é de quem vende (isSeller), gestor e consultor, como sempre. O professor não abre.`
- `src/App.jsx:294`: `can(appUser, ACTIONS.SINO_EQUIPE)` vira `isSeller(appUser)`; no comentário da 292, `(ACTIONS.SINO_EQUIPE)` vira `(isSeller)`.
- `src/App.jsx:1891`: `clientsOnly={!can(appUser, ACTIONS.LEADS_VER)}` vira `clientsOnly={!can(appUser, ACTIONS.TELA_LEADS)}`.
- `src/lib/sidebarNav.js:31`: `suporte: can(appUser, ACTIONS.SUPORTE_ABRIR),` vira `suporte: isSeller(appUser),`; importe `isSeller` de `./acesso.js` e tire `ACTIONS` e `can` do import se ficarem sem uso. No comentário da linha 11, troque `segue a lista de permissões (ACTIONS.SUPORTE_ABRIR)` por `é de quem vende (isSeller)`.
- `src/lib/notifications.js:51` e `:151`: `can(appUser, ACTIONS.SINO_EQUIPE)` vira `isSeller(appUser)`; acerte o import e o comentário da linha 11 (`tem ACTIONS.SINO_EQUIPE` vira `vende (isSeller)`).
- `src/components/layout/GlobalSearch.jsx:93`: no comentário, `ACTIONS.LEADS_VER` vira `ACTIONS.TELA_LEADS`.

Confira se ainda sobra alguma citação:

```bash
grep -rn "SUPORTE_ABRIR\|SINO_EQUIPE\|LEADS_VER" src api
```

Expected: só arquivos de `__tests__`. Em cada um, troque `ACTIONS.SUPORTE_ABRIR` e `ACTIONS.SINO_EQUIPE` pela expectativa equivalente com `isSeller` e `ACTIONS.LEADS_VER` por `ACTIONS.TELA_LEADS`, mantendo o que cada teste afirma (o professor sem Suporte, sem leads na busca e sem o grupo da equipe no sino; gestor e consultor com os três).

- [ ] **Step 3: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/acessoActionsRef.test.js src/lib/__tests__/sidebarNav.test.js src/lib/__tests__/professorShell.test.js src/lib/__tests__/acesso.test.js`
Expected: PASS. Rode também `npx vitest run src/lib/__tests__ -t "sino|Suporte|busca"` e confira que nada quebrou.

- [ ] **Step 4: commit**

```bash
git add -A src
git commit -m "refactor: Suporte e sino da equipe por isSeller, busca por tela.leads"
```

---

### Task 3: a trava `perm` em `SCREENS`

**Files:**
- Modify: `src/lib/routes.js` (a tabela `SCREENS`, por volta das linhas 140-180; `canAccess`, por volta da 489; o redirect do perfil do consultor, por volta da 585)
- Test: `src/lib/__tests__/routes.permissoes.test.js` (novo)

- [ ] **Step 1: escrever o teste que vai falhar**

Crie `src/lib/__tests__/routes.permissoes.test.js`:

```js
// A trava `perm` de SCREENS: a tela do catálogo de perfis abre para quem tem a
// permissão. Sem perfil gravado, o resultado é o de antes (spec 2026-12-01).
import { describe, it, expect } from 'vitest';
import { SCREENS, canAccess } from '../routes.js';

const mod = { tenantModules: ['faltosos'] };
const gestor = { id: 'g', role: 'admin', ...mod };
const consultor = { id: 'c', role: 'consultant', ...mod };
const professor = { id: 'p', role: 'professor', professorId: 'x', ...mod };
const comPerfil = (permissoes) => ({ id: 'e', role: 'consultant', ...mod, acesso: { permissoes } });

describe('perm em SCREENS', () => {
  it('as telas do catálogo têm a permissão de entrar', () => {
    expect(SCREENS.dashOperacional.perm).toBe('tela.operacional');
    expect(SCREENS.dashCrm.perm).toBe('tela.crm');
    expect(SCREENS.dashGerencial.perm).toBe('tela.gerencial');
    for (const id of ['kanban', 'leads', 'aulas', 'visitas']) expect(SCREENS[id].perm, id).toBe('tela.leads');
    expect(SCREENS.clientes.perm).toBe('tela.clientes');
    expect(SCREENS.financeiro.perm).toBe('tela.financeiro');
    expect(SCREENS.relatorios.perm).toBe('tela.relatorios');
    expect(SCREENS.rotinas.perm).toBe('rotinas.montar');
    expect(SCREENS.professores.perm).toBe('carreira.equipe');
  });

  it('sem perfil gravado, igual a antes', () => {
    for (const id of ['dashOperacional', 'dashCrm', 'dashGerencial', 'kanban', 'clientes', 'financeiro', 'relatorios']) {
      expect(canAccess(id, consultor), id).toBe(true);
      expect(canAccess(id, gestor), id).toBe(true);
    }
    expect(canAccess('rotinas', consultor)).toBe(false);
    expect(canAccess('rotinas', gestor)).toBe(true);
    expect(canAccess('professores', consultor)).toBe(false);
    expect(canAccess('professores', gestor)).toBe(true);
    expect(canAccess('clientes', professor)).toBe(true);
    expect(canAccess('kanban', professor)).toBe(false);
    expect(canAccess('settings', consultor)).toBe(false);
  });

  it('com perfil gravado, a permissão decide', () => {
    const estagiario = comPerfil(['tela.leads', 'tela.clientes']);
    expect(canAccess('kanban', estagiario)).toBe(true);
    expect(canAccess('financeiro', estagiario)).toBe(false);
    expect(canAccess('dashGerencial', estagiario)).toBe(false);
    const coordenador = comPerfil(['rotinas.montar', 'carreira.equipe']);
    expect(canAccess('rotinas', coordenador)).toBe(true);
    expect(canAccess('professores', coordenador)).toBe(true);
    expect(canAccess('professorPerfil', coordenador)).toBe(true);
    expect(canAccess('consultorPerfil', coordenador)).toBe(true);
  });

  it('Configurações, Perfil da academia e Plano continuam só do gestor', () => {
    const tudo = comPerfil(['cfg.contratos', 'cfg.equipe']);
    for (const id of ['settings', 'profile', 'billing']) {
      expect(canAccess(id, tudo), id).toBe(false);
      expect(canAccess(id, gestor), id).toBe(true);
    }
  });
});
```

(As seções de Configurações passam a seguir as `cfg.*` no PR 3, junto com a tela. Até lá, Configurações continua do Gestor.)

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/routes.permissoes.test.js`
Expected: FAIL (`perm` indefinido).

- [ ] **Step 3: implementar**

Em `src/lib/routes.js`, importe `ACTIONS` e `can` de `./acesso.js` (junto do import que já existe). Na tabela `SCREENS`, acrescente `perm` nas telas abaixo, mantendo o resto de cada entrada:

```js
  dashboard: tela([], 'Visão geral', { perm: ACTIONS.TELA_OPERACIONAL }),
  dashOperacional: tela(['visao-geral', 'operacional'], 'Operacional', { perm: ACTIONS.TELA_OPERACIONAL }),
  dashCrm: tela(['visao-geral', 'crm'], 'CRM', { perm: ACTIONS.TELA_CRM }),
  dashGerencial: tela(['visao-geral', 'gerencial'], 'Gerencial', { perm: ACTIONS.TELA_GERENCIAL }),
  kanban: tela(['pipeline'], 'Pipeline', { perm: ACTIONS.TELA_LEADS }),
  clientes: tela(['clientes'], 'Clientes', { perm: ACTIONS.TELA_CLIENTES }),
  financeiro: tela(['financeiro'], 'Financeiro', { modulo: MODULES.FALTOSOS, perm: ACTIONS.TELA_FINANCEIRO, subs: FINANCEIRO_SUBS, subPadrao: 'cobrar' }),
  rotinas: tela(['rotinas'], 'Rotinas', { perm: ACTIONS.ROTINAS_MONTAR, subs: ROTINAS_TABS, subPadrao: 'modelos' }),
  professores: tela(['carreira'], 'Carreira', { perm: ACTIONS.CARREIRA_EQUIPE, modulo: MODULES.FALTOSOS, subs: PROFESSORES_SUBS, subPadrao: 'lista' }),
  leads: tela(['leads'], 'Leads', { perm: ACTIONS.TELA_LEADS }),
  aulas: tela(['leads', 'aulas'], 'Aulas', { perm: ACTIONS.TELA_LEADS }),
  visitas: tela(['leads', 'visitas'], 'Visitas', { perm: ACTIONS.TELA_LEADS }),
  relatorios: tela(['relatorios'], 'Relatórios', { perm: ACTIONS.TELA_RELATORIOS, subs: RELATORIOS_SUBS, subPadrao: 'entrada' }),
```

`rotinas` e `professores` perdem o `gestor: true`. `settings`, `profile`, `billing` e `superadmin` ficam como estão. Confira se a função `tela(...)` repassa opções desconhecidas para o objeto da tela; se ela só copia chaves conhecidas, acrescente `perm` à lista dela.

No `canAccess`, troque as linhas da decisão por:

```js
  if (screen === 'professorPerfil' && !isProfessor(appUser)) return can(appUser, ACTIONS.CARREIRA_EQUIPE);
  // O consultor abre o próprio perfil (o accessRedirect leva ao dele); quem tem
  // a carreira da equipe abre qualquer um.
  if (screen === 'consultorPerfil') return can(appUser, ACTIONS.CARREIRA_EQUIPE) || isMetaParticipant(appUser);
  if (def.perm && !can(appUser, def.perm)) return false;
  if (def.gestor) return isGestor(appUser);
```

e atualize o comentário de cima do `canAccess`: `Primeiro a lista do papel (canOpenScreen), depois o módulo, a permissão da tela (perm, can em acesso.js) e as travas de gestor e de super-admin.`

No `accessRedirect` (por volta da linha 585), troque `!isGestor(appUser)` por `!can(appUser, ACTIONS.CARREIRA_EQUIPE)`.

- [ ] **Step 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/routes.permissoes.test.js src/lib/__tests__/routes.test.js src/lib/__tests__/routes.decision.test.js src/lib/__tests__/routes.inicio.test.js src/lib/__tests__/sidebarNav.test.js src/lib/__tests__/acesso.test.js`
Expected: PASS. Se algum teste antigo esperava `SCREENS.rotinas.gestor === true` ou `SCREENS.professores.gestor === true`, troque a expectativa pela do `perm`.

- [ ] **Step 5: commit**

```bash
git add src/lib/routes.js src/lib/__tests__
git commit -m "feat: trava perm nas telas do catálogo de perfis"
```

---

### Task 4: o que era "é gestor?" e virou permissão

**Files:**
- Modify: `src/modals/ContractModal.jsx`, `src/modals/LancarContratoGaveta.jsx`, `src/modals/ContractOutcomeModal.jsx`, `src/modals/VerRecebimentoModal.jsx`, `src/views/MetaDiariaRoute.jsx`, `src/views/professores/ProfessorPerfilView.jsx`, `src/views/professores/ConsultorPerfilView.jsx`, `src/lib/faltosos/abaFaltosos.js`, `src/views/LeadProfileView.jsx`, `src/App.jsx`

Cada linha troca `isGestor(appUser)` pela permissão. Importe `ACTIONS` e `can` do mesmo caminho de `acesso.js` que o arquivo já usa, e tire `isGestor` do import quando ele ficar sem uso.

- [ ] **Step 1: trocar**

Os números de linha são de `e68b1393`; confira com `grep -n "isGestor(" <arquivo>` antes de trocar.

| Arquivo:linha | Antes | Depois |
|---|---|---|
| `ContractModal.jsx:243` | `stronix2 && isGestor(appUser)` | `stronix2 && can(appUser, ACTIONS.CONTRATO_RESPONSAVEL)` |
| `LancarContratoGaveta.jsx:92` | `const gestor = isGestor(appUser);` | `const gestor = can(appUser, ACTIONS.CONTRATO_RESPONSAVEL); // quem escolhe o responsável pela venda` |
| `ContractOutcomeModal.jsx:158` | `... && isGestor(appUser)` | `... && can(appUser, ACTIONS.CONTRATO_TRANCAR_ACIMA)` |
| `VerRecebimentoModal.jsx:32` | `const gestor = isGestor(appUser);` | `const gestor = can(appUser, ACTIONS.FIN_DESFAZER); // quem desfaz o recebimento` |
| `MetaDiariaRoute.jsx:66` | `const gestor = isGestor(appUser);` | `const gestor = can(appUser, ACTIONS.META_VER_OUTROS); // quem vê a Meta de outra pessoa` |
| `ProfessorPerfilView.jsx:65` | `const pode = isGestor(appUser);` | `const pode = can(appUser, ACTIONS.CARREIRA_EQUIPE);` |
| `ConsultorPerfilView.jsx:56` | `const pode = isGestor(appUser);` | `const pode = can(appUser, ACTIONS.CARREIRA_EQUIPE);` |
| `abaFaltosos.js:18` | `comModulo(appUser) && isGestor(appUser)` | `comModulo(appUser) && can(appUser, ACTIONS.FALTOSOS_IMPORTAR)` |
| `LeadProfileView.jsx:318` | `if (!isGestor(appUser)) { negarAcesso(); return; }` | `if (!can(appUser, ACTIONS.LEAD_EXCLUIR)) { negarAcesso(); return; }` |
| `LeadProfileView.jsx:372` | `gestor: isGestor(appUser)` | `gestor: can(appUser, ACTIONS.FREEPASS_REPETIR)` |
| `LeadProfileView.jsx:1541` | `canDelete={isGestor(appUser)}` | `canDelete={can(appUser, ACTIONS.LEAD_EXCLUIR)}` |
| `LeadProfileView.jsx:2002` | `gestor={isGestor(appUser)}` | `gestor={can(appUser, ACTIONS.FREEPASS_REPETIR)}` |
| `App.jsx:1872` | `isGestor(appUser) ? 'Carreira' : 'Minha carreira'` | `can(appUser, ACTIONS.CARREIRA_EQUIPE) ? 'Carreira' : 'Minha carreira'` |
| `App.jsx:2075` | `activeTab === 'rotinas' && isGestor(appUser)` | `activeTab === 'rotinas' && canAccess('rotinas', appUser)` |

No `ContractOutcomeModal.jsx`, o motivo obrigatório para passar do limite continua igual: só a origem do booleano muda. No `MetaDiariaRoute.jsx`, a lista de consultores (`usersList`) só vem cheia para o Gestor (`App.jsx:954`); isso continua e é revisto no PR 3, então o comportamento é o de hoje. No `App.jsx`, confira que `canAccess` já está importado de `./lib/routes.js`.

- [ ] **Step 2: rodar os testes**

Run: `npx vitest run 2>&1 | tail -30`
Expected: PASS, menos o que já falhava na linha de base.

- [ ] **Step 3: commit**

```bash
git add -A src
git commit -m "refactor: decisões do gestor viram permissões do catálogo"
```

---

### Task 5: as ações de contrato separadas

**Files:**
- Modify: `src/lib/contractsTab.js` (`heroActionsOf`, por volta da linha 163), `src/views/LeadProfileView.jsx` (linha 150 e os handlers por volta das linhas 461-488), `src/components/profile/contracts/ContractsTab.jsx` (linha 168), `src/components/profile/contracts/NextContractStrip.jsx`
- Test: `src/lib/__tests__/contractsTab.test.js` (já existe)

- [ ] **Step 1: escrever o teste que vai falhar**

Em `src/lib/__tests__/contractsTab.test.js`, acrescente (use as constantes de `CONTRACT_STATUS`, de `src/lib/contracts.js`, se o arquivo de teste já as importa):

```js
describe('heroActionsOf com as permissões do perfil', () => {
  it('tira o botão de quem não tem a permissão dele', () => {
    expect(heroActionsOf({ status: CONTRACT_STATUS.ATIVO })).toEqual({ primary: 'renovar', actions: ['corrigir', 'trancar', 'cancelar'] });
    expect(heroActionsOf({ status: CONTRACT_STATUS.ATIVO, pode: { corrigir: false } }).actions).toEqual(['trancar', 'cancelar']);
    expect(heroActionsOf({ status: CONTRACT_STATUS.ATIVO, pode: { vender: false } }).primary).toBe(null);
    expect(heroActionsOf({ status: CONTRACT_STATUS.TRANCADO, pode: { trancar: false } }).primary).toBe(null);
    expect(heroActionsOf({ status: CONTRACT_STATUS.AGENDADO, pode: { corrigir: false } })).toEqual({ primary: null, actions: ['cancelar'] });
    expect(heroActionsOf({ status: CONTRACT_STATUS.VENCIDO, pode: { vender: false } })).toEqual({ primary: null, actions: [] });
  });

  it('a regra de trancamento do contrato continua tirando o Trancar', () => {
    expect(heroActionsOf({ status: CONTRACT_STATUS.ATIVO, podeTrancar: false }).actions).toEqual(['corrigir', 'cancelar']);
  });
});
```

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/contractsTab.test.js`
Expected: FAIL nas expectativas com `pode`.

- [ ] **Step 3: implementar**

Em `src/lib/contractsTab.js`, troque `heroActionsOf` por:

```js
// A permissão de cada botão do card (perfis de acesso, spec 2026-12-01): a
// matrícula e a renovação são vender; ativar agora é corrigir o início;
// reativar é do trancamento.
const PERMISSAO_DO_BOTAO = Object.freeze({
  renovar: 'vender', matricula: 'vender', ativar: 'corrigir', corrigir: 'corrigir',
  trancar: 'trancar', reativar: 'trancar', cancelar: 'cancelar',
});

export function heroActionsOf({ status, hasNext = false, podeTrancar = true, pode = {} } = {}) {
  const r = acoesDoCard({ status, hasNext });
  const deixa = (botao) => pode[PERMISSAO_DO_BOTAO[botao]] !== false;
  return {
    primary: r.primary && deixa(r.primary) ? r.primary : null,
    actions: r.actions.filter((a) => (podeTrancar || a !== 'trancar') && deixa(a)),
  };
}
```

Em `src/views/LeadProfileView.jsx`, logo depois da linha 150 (`const canContrato = ...`), acrescente:

```js
  // As ações de contrato, uma por permissão (perfis de acesso). Vender e
  // renovar continuam no canContrato.
  const podeContrato = {
    vender: canContrato,
    corrigir: can(appUser, ACTIONS.CONTRATO_CORRIGIR),
    trancar: can(appUser, ACTIONS.CONTRATO_TRANCAR),
    cancelar: can(appUser, ACTIONS.CONTRATO_CANCELAR),
  };
```

e troque as travas dos handlers:

- `openContractAction`: `if (!canContrato) { negarAcesso(); return; }` vira `if (!(action === 'cancelar' ? podeContrato.cancelar : podeContrato.trancar)) { negarAcesso(); return; }`. Confira os valores de `action` que chegam (`'cancelar'`, `'trancar'`, `'reativar'`) lendo onde `openContractAction` é chamada.
- `openContractEdit` e `openActivate`: `canContrato` vira `podeContrato.corrigir`.
- `handleRenew` continua com `canContrato`.

Passe `pode={podeContrato}` ao `<ContractsTab` (procure no arquivo). Em `ContractsTab.jsx:168`, repasse `pode` ao `heroActionsOf({ ..., pode })`. Em `NextContractStrip.jsx`, receba `pode` do `ContractsTab` e esconda Ativar agora e Corrigir quando `pode.corrigir === false`, e Cancelar (ou Cancelar renovação) quando `pode.cancelar === false`.

- [ ] **Step 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/contractsTab.test.js src/lib/__tests__/profileContractsTab.test.js src/lib/__tests__/contractOutcomeModal.test.js`
Expected: PASS.

- [ ] **Step 5: commit**

```bash
git add -A src
git commit -m "feat: ações de contrato com permissão própria"
```

---

### Task 6: as ações do Financeiro

**Files:**
- Create: `src/lib/financeiro/permissoes.js`
- Test: `src/lib/__tests__/financeiroPermissoes.test.js`
- Modify: `src/components/profile/financeiro/FinanceiroTab.jsx` (linhas 75-162, 194 e 214), `src/views/financeiro/CobrarAba.jsx` (linhas 125-127), `src/views/financeiro/AReceberAba.jsx` (linhas 16 e 54-57), `src/views/financeiro/FinanceiroView.jsx` (botão Nova cobrança)

- [ ] **Step 1: escrever o teste que vai falhar**

Crie `src/lib/__tests__/financeiroPermissoes.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { acoesDoFinanceiro } from '../financeiro/permissoes.js';

describe('acoesDoFinanceiro', () => {
  it('sem perfil gravado, como hoje: quem vende recebe, troca, renegocia e lança; só o gestor cancela e desfaz', () => {
    expect(acoesDoFinanceiro({ id: 'c', role: 'consultant' })).toEqual({
      receber: true, vencimento: true, renegociar: true, cobranca: true, cancelar: false, desfazer: false,
    });
    expect(acoesDoFinanceiro({ id: 'g', role: 'admin' })).toEqual({
      receber: true, vencimento: true, renegociar: true, cobranca: true, cancelar: true, desfazer: true,
    });
  });

  it('com perfil gravado, cada ação pela sua permissão', () => {
    const u = { id: 'e', role: 'consultant', acesso: { permissoes: ['fin.receber', 'fin.cancelar'] } };
    expect(acoesDoFinanceiro(u)).toEqual({
      receber: true, vencimento: false, renegociar: false, cobranca: false, cancelar: true, desfazer: false,
    });
  });
});
```

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/financeiroPermissoes.test.js`
Expected: FAIL (o arquivo não existe).

- [ ] **Step 3: implementar**

Crie `src/lib/financeiro/permissoes.js`:

```js
// O que a pessoa pode fazer nas parcelas, pelo perfil de acesso (spec
// 2026-12-01). A ficha e a tela Financeiro perguntam aqui, para os botões das
// duas nunca discordarem.
import { ACTIONS, can } from '../acesso.js';

export function acoesDoFinanceiro(user) {
  return {
    receber: can(user, ACTIONS.FIN_RECEBER),
    vencimento: can(user, ACTIONS.FIN_VENCIMENTO),
    renegociar: can(user, ACTIONS.FIN_RENEGOCIAR),
    cobranca: can(user, ACTIONS.FIN_COBRANCA),
    cancelar: can(user, ACTIONS.FIN_CANCELAR),
    desfazer: can(user, ACTIONS.FIN_DESFAZER),
  };
}
```

Ligue os botões:

- `FinanceiroTab.jsx:194`: `const gestor = isGestor(appUser);` vira `const pode = acoesDoFinanceiro(appUser);` e `const gestor = pode.cancelar;` (o `MenuDaParcela` usa `gestor` só para o Cancelar parcela). O botão "Nova cobrança" (~214) só aparece com `pode.cobranca`. O botão Receber da linha (~151) só com `pode.receber`. No `MenuDaParcela` (linha 75), acrescente a prop `podeTrocar`, passe `podeTrocar={pode.vencimento}` e `podeRenegociar={podeRenegociar && pode.renegociar}` (linha ~158) e esconda o "Trocar vencimento" sem `podeTrocar`. Se o menu ficar sem nenhum item, não desenhe o botão ⋯.
- `CobrarAba.jsx:125-127`: calcule `const pode = acoesDoFinanceiro(appUser);` (o componente já recebe `appUser`). Receber só com `pode.receber`, Trocar vencimento só com `pode.vencimento`, Renegociar com `agora.contratoId && pode.renegociar`.
- `AReceberAba.jsx:16`: `const gestor = isGestor(appUser);` vira `const pode = acoesDoFinanceiro(appUser);`. O botão Receber (~54) só com `pode.receber`; o `MenuDaParcela` do arquivo (~57) recebe `gestor={pode.cancelar}`; leia o `MenuDaParcela` usado ali e esconda Receber, Trocar vencimento e Renegociar pela permissão de cada um, do mesmo jeito do item anterior.
- `FinanceiroView.jsx`: o botão "Nova cobrança" do cabeçalho só aparece com `acoesDoFinanceiro(appUser).cobranca`.

As janelas (`ReceberTitulosModal`, `TrocarVencimentoModal`, `RenegociarModal`, `NovaCobrancaModal`, `CancelarTituloModal`) não mudam: quem as abre já passou pela permissão.

- [ ] **Step 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/financeiroPermissoes.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js src/lib/__tests__/financeiroCobrar.behavior.test.js src/lib/__tests__/financeiroAReceber.behavior.test.js src/lib/__tests__/financeiroTab.test.js src/lib/__tests__/financeiroTela.behavior.test.js`
Expected: PASS.

- [ ] **Step 5: commit**

```bash
git add -A src
git commit -m "feat: ações do Financeiro com permissão própria"
```

---

### Task 7: perda e troca de responsável

**Files:**
- Modify: `src/views/LeadProfileView.jsx` (linhas 149, ~497, ~1538, ~1665 e o `handleContextSave` em ~738), `src/components/profile/ContextCard.jsx` (assinatura na linha 65 e onde decide se a célula edita, ~138 e ~250), `src/views/KanbanView.jsx` (`onDropLead`, linha 1403, e o "Mover" do card)
- Test: `src/lib/__tests__/contextCard.behavior.test.js` (novo, jsdom)

- [ ] **Step 1: escrever o teste que vai falhar**

Crie `src/lib/__tests__/contextCard.behavior.test.js`. Siga o molde de montagem de `src/lib/__tests__/inicio.behavior.test.js` (jsdom e o jeito de renderizar que o projeto já usa) e afirme:

```js
// @vitest-environment jsdom
// O Consultor do Contexto comercial só é editável com a troca de responsável
// (lead.responsavel, perfis de acesso). Os outros campos seguem o canEdit.
import { describe, it, expect, afterEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { createElement } from 'react';
import { ContextCard } from '../../components/profile/ContextCard.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const lead = { id: 'l1', name: 'Ana', consultantId: 'u1', consultantName: 'Bruno', dor: 'Dor', source: 'Instagram' };
const users = [
  { id: 'u1', name: 'Bruno', role: 'consultant', authUid: 'a1', active: true },
  { id: 'u2', name: 'Carla', role: 'consultant', authUid: 'a2', active: true },
];

let root; let host;
function montar(props) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(createElement(ContextCard, { lead, usersList: users, canEdit: true, onSave: async () => true, ...props })));
}
afterEach(() => { act(() => root.unmount()); host.remove(); });

const celulaConsultor = () => [...host.querySelectorAll('[role="combobox"]')]
  .find((el) => /consultor/i.test(el.getAttribute('aria-labelledby') ? document.getElementById(el.getAttribute('aria-labelledby').split(' ')[1])?.textContent || '' : el.textContent));

describe('ContextCard e a troca de responsável', () => {
  it('sem a permissão, o consultor aparece só como texto', () => {
    montar({ canTrocarResponsavel: false });
    expect(host.textContent).toContain('Bruno');
    expect(celulaConsultor()).toBeUndefined();
  });

  it('com a permissão, o consultor é editável como antes', () => {
    montar({ canTrocarResponsavel: true });
    expect(celulaConsultor()).toBeDefined();
  });
});
```

Ajuste o `celulaConsultor` ao jeito como o `ContextCard` dá nome ao gatilho (o `CLAUDE.md` diz: "o nome lido é 'Editar', o rótulo e o valor, por `aria-labelledby`"). O que importa é afirmar que a célula do Consultor deixa de ser um combobox sem a permissão.

- [ ] **Step 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/contextCard.behavior.test.js`
Expected: FAIL no primeiro caso (o consultor ainda é editável).

- [ ] **Step 3: implementar**

- `ContextCard.jsx`: aceite a prop `canTrocarResponsavel = true` e, onde o card decide se a célula é editável (o mesmo lugar que olha `canEdit`), trate a célula `consultantId` como só leitura quando `canTrocarResponsavel` é falso.
- `LeadProfileView.jsx`: perto da linha 149, acrescente `const canPerda = canMudarFase && can(appUser, ACTIONS.LEAD_PERDA);` e `const canTrocarResponsavel = can(appUser, ACTIONS.LEAD_RESPONSAVEL);`. Passe `canTrocarResponsavel={canTrocarResponsavel}` ao `<ContextCard` (~1665). No `handleContextSave`, logo depois da trava `canEditCadastro`, acrescente `if (field === 'consultantId' && !canTrocarResponsavel) { negarAcesso(); return false; }` (confira no `ContextCard` o nome do campo que chega em `field`). No `confirmLoss` (~497), troque `!canMudarFase` por `!canPerda`; no `canLoss=` (~1538), troque `canMudarFase` por `canPerda`.
- `KanbanView.jsx`: no `onDropLead` (1403), quando o destino é a Perda (leia a função para achar o valor de `special` da Perda), recuse com o mesmo aviso de acesso negado que a tela já usa se `!can(appUser, ACTIONS.LEAD_PERDA)`. Faça o mesmo no "Mover" do card quando o destino é Perda (procure no arquivo onde o Mover chama a mesma gravação).

- [ ] **Step 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/contextCard.behavior.test.js src/lib/__tests__/profileOwnerChange.test.js src/lib/__tests__/kanban.test.js`
Expected: PASS.

- [ ] **Step 5: commit**

```bash
git add -A src
git commit -m "feat: marcar perda e trocar responsável com permissão própria"
```

---

### Task 8: a varredura do `isGestor`

**Files:**
- Create: `src/lib/__tests__/gestorSweep.test.js`

- [ ] **Step 1: escrever a varredura**

```js
// O que é do Gestor e o que é permissão do perfil de acesso (spec
// 2026-12-01-perfis-de-acesso). Decisão que o perfil pode dar a outra pessoa
// pergunta ao can, nunca ao isGestor. Os arquivos abaixo continuam com
// isGestor por um motivo escrito; arquivo novo com isGestor derruba o CI até
// alguém decidir se é permissão.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../..', import.meta.url));

const PERMITIDOS = {
  'lib/acesso.js': 'define o isGestor e o Gestor que pode tudo',
  'lib/routes.js': 'Configurações, Perfil da academia e Plano continuam do Gestor',
  'App.jsx': 'configuração inicial, bloqueio da academia, Plano, Perfil, Configurações e avisos da academia',
  'lib/kanban.js': 'o Pipeline do Gestor abre na academia; o dos outros, na carteira',
  'lib/notifications.js': 'o Gestor recebe as indicações da academia; os outros, as da carteira',
  'lib/announcements.js': 'novidades com público gestor',
  'components/WhatsNewModal.jsx': 'novidades com público gestor',
  'components/layout/NotificationBell.jsx': 'texto do sino da academia ou da carteira',
  'lib/inicio/avisosNovos.js': 'avisos da academia para o Gestor, da carteira para os outros',
  'hooks/useAvisosNovos.js': 'aviso da catraca e destino do aviso de meta',
  'lib/rotinas.js': 'o Gestor não segue modelo de rotina (é o tipo da pessoa)',
  'lib/carreiraConsultor.js': 'o Gestor não tem perfil de consultor (é o tipo da pessoa)',
  'views/settings/PaceSection.jsx': 'rótulo "(gestor)" ao lado do nome',
  'views/settings/TeamAccessSection.jsx': 'o Gestor não é excluído por aqui',
  'views/settings/equipe/EditarAcessoDialog.jsx': 'o papel do Gestor não se troca por aqui',
  'views/settings/equipe/FichaAcesso.jsx': 'o acesso do Gestor não se tira por aqui',
  'views/dashboard/DashboardGerencialView.jsx': 'rótulo "Gestor · também vende"',
  'views/inicio/InicioView.jsx': 'os números do Início do Gestor',
};

function arquivos(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const cheio = join(dir, nome);
    if (statSync(cheio).isDirectory()) { if (nome !== '__tests__') out.push(...arquivos(cheio)); }
    else if (/\.jsx?$/.test(nome)) out.push(cheio);
  }
  return out;
}
const rel = (f) => relative(SRC, f).split(sep).join('/');
const semComentario = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1');
const usam = () => arquivos(SRC).filter((f) => /\bisGestor\(/.test(semComentario(readFileSync(f, 'utf8')))).map(rel);

describe('isGestor só onde é do Gestor', () => {
  it('nenhum arquivo fora da lista decide por isGestor', () => {
    expect(usam().filter((r) => !Object.hasOwn(PERMITIDOS, r))).toEqual([]);
  });

  it('a lista não guarda arquivo que já não usa isGestor', () => {
    const atuais = new Set(usam());
    expect(Object.keys(PERMITIDOS).filter((r) => !atuais.has(r))).toEqual([]);
  });
});
```

- [ ] **Step 2: rodar**

Run: `npx vitest run src/lib/__tests__/gestorSweep.test.js`
Expected: PASS. Se o primeiro caso listar um arquivo, ele escapou do Task 4: decida pela spec se é permissão (troque pelo `can`) ou do Gestor (acrescente à lista com o motivo). Se o segundo listar um arquivo, tire-o da lista.

- [ ] **Step 3: commit**

```bash
git add src/lib/__tests__/gestorSweep.test.js
git commit -m "test: isGestor só nos arquivos do que continua do Gestor"
```

---

### Task 9: documentação e a conferência completa

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: documentar**

No `CLAUDE.md`, nas Convenções gerais, troque o item que começa com "Gestor e consultor fazem todas as ações de `ACTIONS`" por:

```md
- **Perfis de acesso** (spec `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md`, PR 1 de 6). O catálogo de permissões (`ACTIONS`, `AREAS`, `CATALOGO_IDS`) e os perfis de fábrica (`PERFIS_FABRICA`) moram em `src/lib/acesso.js`. `can(user, p)` dá ao Gestor tudo do catálogo, aos outros a cópia do perfil gravada pelo servidor em `stronix_users.acesso.permissoes` e, sem ela, o perfil de fábrica do papel: o Consultor tem tudo menos o que era só do Gestor, e o Professor tem só `tela.clientes`. `alcanceDe(user, area)` diz `'tudo'` ou `'meu'`. Permissão nova entra numa área de `AREAS`, e o valor dela nunca muda depois de publicado. Decisão que um perfil pode dar a outra pessoa pergunta ao `can`, nunca ao `isGestor`: o `gestorSweep.test.js` guarda a lista do que continua do Gestor, com o motivo de cada arquivo. As telas do catálogo têm a trava `perm` em `SCREENS`. O Suporte e o grupo da equipe no sino seguem `isSeller`. Ninguém grava `acesso` até o PR 2.
```

Na seção "Endereço de cada tela", no item "**A tabela mora em `src/lib/routes.js`**", depois da lista do que a tabela guarda, acrescente: `A trava `perm` é a permissão de entrar (perfis de acesso), conferida no canAccess depois do módulo.`

- [ ] **Step 2: rodar tudo, igual ao CI**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde, ou só o que já falhava na linha de base.

- [ ] **Step 3: commit e PR**

```bash
git add CLAUDE.md
git commit -m "docs: perfis de acesso, PR 1"
git push -u origin HEAD
gh pr create --title "feat: catálogo de permissões dos perfis de acesso (PR 1 de 6)" --body "Catálogo de permissões e can com o perfil de acesso, sem mudar o que cada pessoa pode hoje. Spec: docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md. Não muda regra do Firestore.

🤖 Generated with [Claude Code](https://claude.com/claude-code)"
```

O push e o PR só com o OK do Johnny.
