# Perfis de acesso, PR 4b: Configurações, Carreira e faltosos

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem tem uma permissão `cfg.*`, `carreira.equipe` ou `faltosos.importar` abre as seções de Configurações dessa permissão e grava o que elas gravam, sem ser gestor.

**Architecture:** cada item do trilho de Configurações ganha a permissão dele (`perm`), e a tela `settings` abre para quem tem alguma. O `firestore.rules` troca o `isAdmin` das coleções dessas seções pelo `pode` com a permissão. Equipe & acessos e Conexões dependem de ações do servidor (`admin-users`, `invite-create`, `zap`, catraca) e ficam para o PR 4c, ainda só do gestor.

**Tech Stack:** React 19, Firebase (Firestore), Vitest.

Spec: `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md`. Mapa das travas de hoje levantado em 02/12/2026 (Configurações, Carreira e faltosos).

---

## Decisões para o Johnny

1. **Divisão.** Este PR (4b) libera sete permissões: `cfg.contratos`, `cfg.crm`, `cfg.metas`, `cfg.diaadia`, `cfg.manutencao`, `carreira.equipe` e `faltosos.importar`. Já `cfg.equipe` (cadastro, convite, desligar e acesso) e `cfg.conexoes` (Stronizap e catraca) dependem de ações do servidor, que hoje conferem `isTenantAdmin`. Elas vão para um PR 4c, junto com a regra da spec de que o coordenador só cadastra no perfil Consultor e nunca troca o perfil de ninguém.
2. **Qual permissão abre cada seção.** Proposta:
   | Seção | Permissão |
   |---|---|
   | Contratos, Modalidades e unidades, Financeiro (multa e juros) | `cfg.contratos` |
   | Funis & etapas, Etiquetas, Origens, Motivos de perda, Dores (e Catálogos, no trilho antigo) | `cfg.crm` |
   | Metas da academia, Comissões | `cfg.metas` |
   | Metas & ritmo (e Agendamento, no trilho antigo) | `cfg.diaadia`; o bloco Faltosos abre também com `faltosos.importar` |
   | Plano de carreira | `carreira.equipe` |
   | Migrar leads, Indicações sem dono | `cfg.manutencao` |
   | Rotinas | `rotinas.montar` (já é assim) |
   | Equipe & acessos, Stronizap, Catraca | só o gestor até o PR 4c |
   | Perfis de acesso, Perfil da academia, Plano & faturas, Visão geral (trilho antigo) | sempre só do gestor |
   | Importar clientes | continua só na sessão assumida do super console |
3. **`stronix_config/general` é um documento só.** Contratos (freepass e adicionais), Agendamento e Metas & ritmo gravam campos diferentes nele. A regra não separa campos: quem tem `cfg.contratos`, `cfg.crm` ou `cfg.diaadia` grava o documento inteiro. Fica como `shortcut`, com comentário na regra.

---

## Arquivos

- Modify: `src/lib/settingsRail.js` (o `perm` de cada item, o filtro do trilho e a seção de entrada)
- Modify: `src/lib/routes.js` (`settings` deixa o `gestor` e passa a perguntar `podeConfigurar`)
- Modify: `src/views/settings/SettingsView.jsx` (passa o `appUser` ao trilho)
- Modify: `src/views/settings/PaceSection.jsx` (os blocos de Metas & ritmo seguem `cfg.diaadia`, e o Faltosos segue `faltosos.importar`)
- Modify: `src/App.jsx` (o menu Administração e o `SettingsView` deixam o `isGestor`)
- Modify: `firestore.rules`
- Modify: `src/lib/perfis.js` (`AINDA_SO_DO_GESTOR` fica com `cfg.equipe` e `cfg.conexoes`)
- Modify: `CLAUDE.md`
- Test: `src/lib/__tests__/settingsRail.test.js`, `routes.permissoes.test.js`, `routes.decision.test.js`, `routes.test.js`, `gestorSweep.test.js`, `perfisRegrasAcoes.test.js`, `perfis.test.js`, `faltososRules.test.js`, `metasRules.test.js`, `comissoesRules.test.js`, `comissoesFechamentoRules.test.js`, `npsRules.test.js` e `sidebarNav.test.js`

---

### Task 1: o trilho e a rota seguem a permissão

**Files:** `src/lib/settingsRail.js`, `src/lib/routes.js`, testes de trilho e de rota.

- [ ] **Passo 1: testes que falham.** Em `settingsRail.test.js`:

```js
import { ACTIONS } from '../acesso.js';
const comPerfil = (permissoes) => ({ role: 'consultant', acesso: { perfilId: 'x', permissoes, alcance: {}, versao: 1 } });
const MOD = ['faltosos'];

it('o trilho mostra só as seções da permissão de quem abre', () => {
  const ids = settingsRailGroups(false, MOD, comPerfil([ACTIONS.CFG_CRM])).flatMap((g) => g.items.map((i) => i.id));
  expect(ids).toEqual(['funnels', 'tags', 'sources', 'loss', 'dores']);
});
it('o gestor vê o trilho inteiro', () => {
  const ids = settingsRailGroups(false, MOD, { role: 'admin' }).flatMap((g) => g.items.map((i) => i.id));
  expect(ids).toContain('team');
  expect(ids).toContain('perfis');
});
it('a seção de entrada é a primeira que a pessoa pode abrir', () => {
  expect(settingsSection(undefined, false, MOD, comPerfil([ACTIONS.CFG_METAS]))).toBe('metas');
  expect(settingsSection('team', false, MOD, comPerfil([ACTIONS.CFG_METAS]))).toBe('metas');
});
it('Faltosos abre Metas & ritmo', () => {
  expect(settingsSection(undefined, false, MOD, comPerfil([ACTIONS.FALTOSOS_IMPORTAR]))).toBe('pace');
});
```

Em `routes.permissoes.test.js`, troque o caso "Configurações continuam só do gestor" por:

```js
it('Configurações abre com qualquer permissão de configuração', () => {
  expect(canAccess('settings', comPerfil([ACTIONS.CFG_CONTRATOS]))).toBe(true);
  expect(canAccess('settings', comPerfil([ACTIONS.CARREIRA_EQUIPE]))).toBe(true);
  expect(canAccess('settings', comPerfil([ACTIONS.TELA_LEADS]))).toBe(false);
  expect(canAccess('profile', comPerfil([ACTIONS.CFG_CONTRATOS]))).toBe(false);
  expect(canAccess('billing', comPerfil([ACTIONS.CFG_CONTRATOS]))).toBe(false);
});
```

Rode `npx vitest run settingsRail routes.permissoes`. O esperado é falhar.

- [ ] **Passo 2: o `perm` de cada item.** Em `settingsRail.js`, cada item dos dois trilhos ganha `perm` (uma permissão ou uma lista), conforme a tabela da decisão 2. Os itens do gestor ganham `perm: null`: `team`, `perfis`, `profile`, `overview`, `zap` e `catraca`. O `pace` recebe `[CFG_DIAADIA, FALTOSOS_IMPORTAR]`, e o `rotinas` recebe `ROTINAS_MONTAR`. Depois, acrescente as funções abaixo (o arquivo passa a importar `can`, `isGestor` e `ACTIONS` de `./acesso.js`):

```js
// Gestor vê tudo; os outros, o item cuja permissão têm. perm null = só o gestor.
export function itemPermitido(item, appUser) {
  if (isGestor(appUser)) return true;
  if (!item.perm) return false;
  return [].concat(item.perm).some((p) => can(appUser, p));
}
// As permissões que abrem alguma seção (a tela settings abre com qualquer uma).
export const PERMS_DE_CONFIG = Object.freeze([...new Set(
  [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2].flatMap((g) => g.items).flatMap((i) => [].concat(i.perm ?? []))
    .filter((p) => p !== ACTIONS.ROTINAS_MONTAR),
)]);
export const podeConfigurar = (appUser) => isGestor(appUser) || PERMS_DE_CONFIG.some((p) => can(appUser, p));
```

`settingsRailGroups(canImport, modules, appUser)` passa a filtrar também por `itemPermitido`. Grupo sem item some. Sem `appUser`, o trilho continua o do gestor, para os testes antigos não quebrarem. Item com `screen` (Rotinas) só aparece com a permissão dele. `settingsSection(raw, canImport, modules, appUser)` cai na primeira seção do trilho filtrado, e não mais em `'team'`, quando a seção pedida não está nele.

Atenção ao ciclo de import: `settingsRail.js` importa `acesso.js`, que não importa nada. Confira que `routes.js`, que vai importar `podeConfigurar` de `settingsRail.js`, não cria ciclo (`settingsRail.js` não importa `routes.js`).

- [ ] **Passo 3: a rota.** Em `routes.js`, `settings` troca `gestor: true` por `cfg: true`. No `canAccess`, logo antes do `if (def.gestor)`:

```js
if (def.cfg) return appUser ? podeConfigurar(appUser) : true;
```

O `blockedNotice` trata o `cfg` como o `perm`: com `acesso` gravado, `'nao-liberada'`; sem ele, `'so-gestor'`. O `profile` e o `billing` continuam com `gestor: true`.

- [ ] **Passo 4: ajustar os testes antigos.** Em `routes.test.js` (a lista dos que têm `gestor: true` fica `billing` e `profile`) e em `routes.decision.test.js` (o consultor sem cópia continua recebendo `'so-gestor'` em `/configuracoes`; acrescente um caso com cópia que tem `cfg.crm` e abre `/configuracoes/funis-e-etapas`). Rode `npx vitest run settingsRail routes`. O esperado é passar.

- [ ] **Passo 5: commit.** `feat: Configurações abre por permissão de seção`

### Task 2: a tela e o menu

**Files:** `src/App.jsx`, `src/views/settings/SettingsView.jsx`, `src/views/settings/PaceSection.jsx`, `gestorSweep.test.js`, `sidebarNav.test.js`.

- [ ] **Passo 1:** no `App.jsx`:
  - o `activeTab === 'settings' && isGestor(appUser) && <SettingsView …>` vira `canAccess('settings', appUser)`;
  - o item Configurações do menu passa a aparecer com `podeConfigurar(appUser)`;
  - o bloco Administração deixa de exigir `superAdmin || isGestor`: ele aparece quando algum dos três itens dele aparece (Carreira e Rotinas pelo `sidebarNav`, Configurações pelo `podeConfigurar`).

  Com isso, quem tem `carreira.equipe` ou `rotinas.montar` passa a ver o item no menu, o que hoje não acontece. O `isGestor` que resta no `App.jsx` (configuração inicial, bloqueio, Plano, Perfil, avisos da academia e o `usersList` ao vivo) continua no `gestorSweep`.
- [ ] **Passo 2:** no `SettingsView.jsx`, passe o `appUser` ao `settingsRailGroups` e ao `settingsSection`. Sem o `usersList` ao vivo, quem não é gestor recebe a leitura de uma vez que o App já faz. Para Migrar leads e Metas & ritmo, isso basta: a lista atualiza no próximo F5.
- [ ] **Passo 3:** no `PaceSection.jsx`, os blocos de Metas & ritmo (dias, alertas e prospecção por pessoa) só aparecem com `cfg.diaadia`. O bloco Faltosos e o de Risco aparecem com `cfg.diaadia` ou `faltosos.importar`: o botão Importar continua no `importaFaltosos`, e os campos de marcos, janela e risco pedem `cfg.diaadia`. O rótulo "(gestor)" continua.
- [ ] **Passo 4: teste de comportamento** em `src/lib/__tests__/settingsPermissoes.behavior.test.js` (jsdom, no molde do `settingsRailAberto.behavior.test.js`): uma cópia com só `cfg.crm` monta a `SettingsView` em `/configuracoes`. O teste confere que ela abre em Funis & etapas, que o trilho não mostra Equipe, Contratos nem Perfis, e que `/configuracoes/equipe` cai em Funis & etapas.
- [ ] **Passo 5:** rode `npx vitest run settingsPermissoes gestorSweep sidebarNav professorShell` e faça o commit `feat: o menu e a tela de Configurações seguem o perfil`.

### Task 3: as regras do Firestore

**Files:** `firestore.rules`, `perfisRegrasAcoes.test.js` e os `*Rules.test.js` que hoje procuram `isAdmin(appId)` nessas coleções.

- [ ] **Passo 1: testes que falham.** Acrescente ao `it.each` do `perfisRegrasAcoes.test.js`:

```js
['stronix_planos', ['cfg.contratos']],
['stronix_modalities', ['cfg.contratos', 'cfg.diaadia']],
['stronix_units', ['cfg.contratos', 'cfg.diaadia']],
['stronix_funnels', ['cfg.crm']],
['stronix_statuses', ['cfg.crm']],
['stronix_tags', ['cfg.crm']],
['stronix_sources', ['cfg.crm']],
['stronix_loss_reasons', ['cfg.crm']],
['stronix_dores', ['cfg.crm']],
['stronix_metas', ['cfg.metas']],
['stronix_comissao_regras', ['cfg.metas']],
['stronix_comissao_fechamentos', ['cfg.metas']],
['stronix_nps_pesquisas', ['carreira.equipe']],
['stronix_nps_respostas', ['carreira.equipe']],
['stronix_nps_totais', ['carreira.equipe']],
['stronix_professores', ['carreira.equipe']],
['stronix_faltosos', ['faltosos.importar']],
['stronix_importacoes_nextfit', ['faltosos.importar']],
['stronix_nextfit_alunos', ['faltosos.importar']],
['stronix_presencas', ['faltosos.importar']],
['stronix_config', ['cfg.contratos', 'cfg.crm', 'cfg.diaadia', 'cfg.metas', 'carreira.equipe', 'faltosos.importar']],
['stronix_users', ['cfg.diaadia', 'carreira.equipe']],
```

O `blocoDe` precisa aceitar `{id}` e o `stronix_comissao_fechamentos/{mes}`. Ele já aceita `\{\w+\}`. Rode e confira que falha.

- [ ] **Passo 2: as trocas.** Em cada `allow write` (e nas leituras restritas) dessas coleções, troque `isAdmin(appId)` pelo `pode(appId, [...])` da tabela acima, mantendo o `inTenant` e o `tenantActive`. Casos especiais:
  - **`stronix_config/{id}`:** crie a função abaixo e troque o `isAdmin(appId)` do `allow write` por `podeConfig(appId, id)`.

    ```
    // Qual permissão grava cada documento de configuração.
    // shortcut: 'general' é um documento só com campos de três seções e a regra
    // não separa campos; separar o documento se isso virar problema.
    function podeConfig(appId, id) {
      return isAdmin(appId)
        || (id == 'general' && pode(appId, ['cfg.contratos', 'cfg.crm', 'cfg.diaadia']))
        || (id == 'metas' && pode(appId, ['cfg.metas']))
        || (id == 'financeiro' && pode(appId, ['cfg.contratos']))
        || (id == 'carreira' && pode(appId, ['carreira.equipe']))
        || (id == 'faltosos' && pode(appId, ['cfg.diaadia', 'faltosos.importar']));
    }
    ```

    O documento `comissoes` tem regra própria: troque o `isAdmin` dele por `pode(appId, ['cfg.metas'])`.
  - **`stronix_comissao_fechamentos` e `/pessoas`:** a leitura do mês e a gravação passam a `pode(appId, ['cfg.metas'])`. A leitura da própria pessoa continua.
  - **`stronix_nps_totais`:** a leitura passa a ser `pode(appId, ['carreira.equipe'])` ou o próprio professor.
  - **`stronix_professores`:** `isAdmin(appId) || (pode(appId, ['carreira.equipe']) && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['trilhaId', 'nivel', 'nivelDesde', 'photoUrl', 'photoPath', 'photoUpdatedAt', 'npsCode']))`. O cadastro de professor continua do gestor até o PR 4c.
  - **`stronix_users` (update):** um ramo novo, depois do `isAdmin`. Ele vale para quem tem `cfg.diaadia` e muda só `dailyVolumeTarget`, ou tem `carreira.equipe` e muda só `trilhaId`, `nivel` e `nivelDesde`, sempre em outro cadastro da academia (`id != request.auth.uid`). O `carreiraKept()` do próprio cadastro continua.
  - **`stronix_faltosos`:** o create e o ramo de gestor do update passam a `pode(appId, ['faltosos.importar'])`. O `professorFaltosoOk` continua.
- [ ] **Passo 3:** ajuste os testes que procuravam o texto antigo (`faltososRules`, `metasRules`, `comissoesRules`, `comissoesFechamentoRules`, `npsRules`, `carreiraRules`) para o texto novo. Rode `npx vitest run Rules perfisRegrasAcoes`.
- [ ] **Passo 4:** valide a regra com o MCP `firebase_validate_security_rules`, usando o caminho absoluto do `firestore.rules` da worktree. O esperado é "No errors".
- [ ] **Passo 5: commit.** `feat: as regras conferem as permissões de configuração`

### Task 4: a tela dos perfis, a documentação e a conferência

- [ ] **Passo 1:** em `src/lib/perfis.js`, `AINDA_SO_DO_GESTOR` passa a ter só `'cfg.equipe'` e `'cfg.conexoes'`. Em `perfis.test.js` e `perfisSection.behavior.test.js`, troque a conferência do aviso: Configurações em "Pode" com o ajuste aberto mostra o aviso só nas linhas de Equipe e Conexões.
- [ ] **Passo 2:** no `CLAUDE.md`, na seção de Perfis de acesso, troque "As Configurações, a carreira da equipe e a importação de faltosos ficam para o PR 4b" por: "Desde o PR 4b, cada seção de Configurações abre pela permissão dela (`perm` dos itens de `settingsRail.js`, `podeConfigurar`), e as regras conferem as mesmas permissões (`podeConfig` no `stronix_config`). Equipe & acessos, Stronizap e Catraca seguem do gestor até o PR 4c, e Perfis de acesso, Perfil da academia e Plano & faturas são sempre do gestor." Ajuste também a linha "Configurações" da seção de Configurações.
- [ ] **Passo 3:** rode `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] **Passo 4:** faça o commit, o push da branch `claude/perfis-de-acesso-pr4b` e abra o PR "feat: Configurações, Carreira e faltosos seguem o perfil (PR 4b de 6)". O corpo diz que a regra precisa ser publicada antes do merge.
- [ ] **Passo 5:** publique a regra, com o OK do Johnny, pelo Admin SDK, como no PR 4: leia o ativo, confira que é igual à main, publique e anote os ids. Depois faça o merge, também com o OK dele.

---

## Limites conhecidos

- A regra de `stronix_config/general` não separa os campos de cada seção (decisão 3).
- Quem não é gestor recebe a equipe numa leitura de uma vez, e não ao vivo. Em Metas & ritmo e em Migrar leads, uma pessoa nova só aparece depois do F5.
- A foto do professor pelo perfil depende também das regras do Storage, que não estão no repositório e não leem o papel.
- Equipe & acessos e Conexões continuam do gestor até o PR 4c.
