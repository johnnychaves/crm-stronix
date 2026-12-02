# Perfis de acesso, PR 3: a tela

> **Para quem executa:** use superpowers:executing-plans e siga as tarefas na ordem. Antes de escrever tela, invoque a skill `frontend-design` (regra do projeto) e a `shadcn` para os primitivos. Os passos usam `- [ ]`.

**Objetivo:** o gestor cria, edita, duplica e apaga perfis de acesso e troca o perfil de cada pessoa, em Configurações → Equipe → Perfis de acesso, no desenho C já aprovado. O Editar acesso e a gaveta Cadastrar pessoa passam a escolher o perfil no lugar do papel.

**Spec:** `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md` ("Os níveis da tela" e "As telas"). **Mockup aprovado:** proposta C de `docs/superpowers/specs/mockups/2026-12-01-perfis-de-acesso.html` (`#c`). **Servidor:** PR 2 (`perfil-salvar`, `perfil-apagar`, `perfil-atribuir`, `create` e `invite-create` com `perfilId`), já na main.

**Arquitetura:** as contas da tela (nível de cada área, aplicar um nível, rascunho, quem está em cada perfil, lista dos perfis) ficam em `src/lib/perfis.js`, que já existe e só importa `acesso.js`. As chamadas ao servidor ficam em `src/lib/perfisApi.js`. A leitura ao vivo de `stronix_perfis` fica em `src/hooks/usePerfis.js`. A tela mora em `src/views/settings/perfis/`.

**Stack:** React 19, Tailwind v4, shadcn (RadioGroup, Select, Switch), Vitest com jsdom.

---

## Decisões deste plano (para o Johnny conferir)

1. **Configurações continua só do gestor neste PR.** As permissões `cfg.*` aparecem no editor, na área Configurações, mas só passam a abrir as seções no PR 4. Hoje as regras do Firestore só deixam o gestor gravar nas Configurações, e liberar a tela antes da regra daria um coordenador que abre a seção e não consegue salvar nada. O coordenador cadastrando gente pela Equipe (`cfg.equipe`) também vai para o PR 4.
2. **Tirar permissão já vale por inteiro depois deste PR. Dar a um perfil algo que hoje é só do gestor aparece na tela, mas as regras recusam a gravação até o PR 4.** São estes: excluir lead, registrar a venda para outra pessoa, cancelar parcela, desfazer recebimento, montar rotinas, a carreira da equipe, importar faltosos e as Configurações. A tela avisa embaixo dessas ações: "Só passa a valer por completo numa próxima atualização." Por isso o PR 4 deve entrar logo depois deste.
3. **A escolha do perfil é obrigatória no cadastro com o Stronix 2.0** (decisão 4 do PR 2). A gaveta Cadastrar pessoa troca o passo Função pelo passo Perfil, com o Gestor e os perfis da academia. O "Dar acesso" da ficha também pergunta o perfil. Sem o módulo, tudo fica como hoje.
4. **Na lista "Pessoas com este perfil", a troca só oferece perfis do mesmo tipo.** Passar alguém de um perfil que vende para um que dá aula pede o professor do cadastro e a carteira vazia, e isso continua pelo Editar acesso da ficha, que já tem o campo do professor.
5. **"+ Novo perfil" começa sem nenhuma permissão**, com o tipo "Vende". Quem quer partir de um perfil existente usa Duplicar.
6. **O perfil escolhido fica no endereço** (`?perfil=<id>`, só o id, que não é dado pessoal), como a meta escolhida nas Metas. Sem ele, abre o primeiro da lista.
7. **O "Só os dele" aparece no editor, com o aviso de que passa a valer numa próxima atualização.** O alcance já fica gravado, mas as telas só filtram pelo dono nos PRs 5 e 6.
8. **O selo "Novo" fica até 01/01/2027**, no item do trilho.

A lista inteira da equipe já chega a todo mundo (`usersList`, no `App.jsx`: ao vivo para o gestor e uma leitura por sessão para os outros), então o item "conferir quem precisa da lista" da visão geral não pede mudança.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/perfis.js` | Contas da tela: `listaDePerfis`, `nivelDaArea`, `aplicarNivel`, `rascunhoDe`, `pessoasPorPerfil`, `perfilDoRascunho`, `mudouORascunho`, `AINDA_SO_DO_GESTOR`, `PERFIS_NOVO_ATE` |
| `api/_perfis.js` | `perfisDaAcademia` passa a usar o `listaDePerfis` |
| `src/lib/perfisApi.js` (novo) | `salvarPerfil`, `apagarPerfil`, `atribuirPerfil` |
| `src/hooks/usePerfis.js` (novo) | Assina `stronix_perfis` |
| `src/lib/settingsRail.js` | Item `perfis` no grupo Equipe do trilho do Stronix 2.0 |
| `src/lib/routes.js` | `SETTINGS_SECTIONS.perfis = 'perfis-de-acesso'` |
| `src/lib/screenParams.js` | `perfil` na tabela `settings` |
| `src/views/settings/perfis/PerfisSection.jsx` (novo) | Lista à esquerda, editor à direita |
| `src/views/settings/perfis/PerfilEditor.jsx` (novo) | Nome, tipo, áreas, pessoas, barra de salvar |
| `src/views/settings/perfis/AreaNivel.jsx` (novo) | Uma linha de área: os níveis, o alcance e o ajuste fino |
| `src/views/settings/perfis/PerfilPicker.jsx` (novo) | A escolha do perfil, dividida pela gaveta, pelo Dar acesso e pelo Editar acesso |
| `src/views/settings/SettingsView.jsx` | Monta a seção |
| `src/views/settings/equipe/EditarAcessoDialog.jsx` | "Papel" vira "Perfil de acesso" com o módulo |
| `src/views/settings/equipe/CadastrarPessoa.jsx` e `src/lib/equipe/cadastro.js` | Passo Perfil com o módulo |
| `src/views/settings/equipe/DarAcessoDialog.jsx` e `src/lib/equipe/acessoApi.js` | O perfil no Dar acesso e no envio |
| Testes | `perfis.test.js` (contas novas), `perfisApi.test.js`, `perfisSection.behavior.test.js`, `perfisEquipe.behavior.test.js`, `settingsRail.test.js`, `screenParams.test.js` |
| `CLAUDE.md` | A seção dos perfis |

---

### Tarefa 1: as contas da tela (`src/lib/perfis.js`)

**Arquivos:** modificar `src/lib/perfis.js`, `src/lib/__tests__/perfis.test.js` e `api/_perfis.js`.

- [ ] **Passo 1: escrever os testes que falham**

Acrescentar ao `src/lib/__tests__/perfis.test.js` (e juntar os nomes novos ao import de `../perfis.js` e `AREAS` ao de `../acesso.js`):

```js
describe('perfis: a lista e quem está em cada perfil', () => {
  it('junta os salvos com os de fábrica que faltam, Consultor e Professor primeiro', () => {
    const lista = listaDePerfis([{ id: 'estag', data: { nome: 'Estagiário', tipo: 'vende', permissoes: [] } }]);
    expect(lista.map((p) => p.id)).toEqual(['consultor', 'professor', 'estag']);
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
    expect(perfilDoRascunho(r)).toEqual({ id: 'estag', nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' } });
    expect(mudouORascunho(r, p)).toBe(false);
    expect(mudouORascunho({ ...r, nome: 'Estagiária' }, p)).toBe(true);
  });

  it('alcance "tudo" é o mesmo que nenhum alcance', () => {
    const p = perfilDe('estag', { nome: 'E', tipo: 'vende', permissoes: [], alcance: {} });
    expect(mudouORascunho({ ...rascunhoDe(p), alcance: { leads: 'tudo' } }, p)).toBe(false);
  });

  it('as ações que as regras ainda reservam ao gestor', () => {
    expect(AINDA_SO_DO_GESTOR).toEqual(expect.arrayContaining([ACTIONS.LEAD_EXCLUIR, ACTIONS.FIN_CANCELAR, ACTIONS.FIN_DESFAZER]));
    expect(AINDA_SO_DO_GESTOR.every((p) => CATALOGO_IDS.includes(p))).toBe(true);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run src/lib/__tests__/perfis.test.js`
Esperado: FAIL nos blocos novos.

- [ ] **Passo 3: escrever as contas**

No fim de `src/lib/perfis.js`:

```js
// O selo Novo do item do trilho (isNewFeatureOn).
export const PERFIS_NOVO_ATE = '2027-01-01';

// Ações que um perfil pode receber, mas que as regras do Firestore ainda só
// deixam o gestor gravar até o PR 4 (decisão 2 do plano do PR 3). A tela avisa
// embaixo delas.
export const AINDA_SO_DO_GESTOR = Object.freeze([
  'lead.excluir', 'contrato.responsavel', 'fin.cancelar', 'fin.desfazer',
  'rotinas.montar', 'carreira.equipe', 'faltosos.importar',
  'cfg.contratos', 'cfg.crm', 'cfg.metas', 'cfg.equipe', 'cfg.diaadia', 'cfg.conexoes', 'cfg.manutencao',
]);

// Os perfis da academia na ordem da tela: Consultor e Professor primeiro (o de
// fábrica quando não foi salvo), depois os outros em ordem de nome. `salvos` é
// [{ id, data }], o que o servidor e a tela leem de stronix_perfis.
export function listaDePerfis(salvos) {
  const porId = new Map((salvos || []).map((s) => [s.id, s.data]));
  const fab = ['consultor', 'professor'].map((id) => perfilDe(id, porId.get(id) ?? null));
  const outros = [...porId.keys()].filter((id) => !PERFIS_FABRICA[id])
    .map((id) => perfilDe(id, porId.get(id)))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return [...fab, ...outros];
}

// Quem está em cada perfil, pelo perfilIdDe. O gestor fica em 'gestor'.
export function pessoasPorPerfil(usuarios) {
  const out = {};
  for (const u of usuarios || []) {
    const id = perfilIdDe(u);
    (out[id] ||= []).push(u);
  }
  return out;
}

// O nível de uma área (spec "Os níveis da tela"): 'off' sem a tela (ou, na
// área sem tela própria, sem nenhuma ação), 'view' com a tela e sem ação,
// 'edit' com pelo menos uma ação.
export function nivelDaArea(permissoes, area) {
  const tem = (p) => permissoes.includes(p);
  const acoes = area.acoes.filter(tem).length;
  if (area.telas.length === 0) return acoes > 0 ? 'edit' : 'off';
  if (!area.telas.some(tem)) return 'off';
  return acoes > 0 ? 'edit' : 'view';
}

// Aplica um nível à área: 'off' tira a tela e as ações, 'view' deixa as telas
// e tira as ações, 'edit' liga as telas e todas as ações. A Visão geral, que
// tem três telas, liga as três.
export function aplicarNivel(permissoes, area, nivel) {
  const daArea = new Set([...area.telas, ...area.acoes]);
  const fora = permissoes.filter((p) => !daArea.has(p));
  const novas = nivel === 'off' ? [] : nivel === 'view' ? [...area.telas] : [...area.telas, ...area.acoes];
  return permissoesLimpas([...fora, ...novas]);
}

// O rascunho do editor e o que vai para o perfil-salvar.
export const rascunhoDe = (perfil) => ({
  id: perfil.salvo || perfil.fabrica ? perfil.id : null,
  nome: perfil.nome,
  tipo: perfil.tipo,
  permissoes: [...perfil.permissoes],
  alcance: { ...perfil.alcance },
});
export const perfilDoRascunho = (r) => ({
  id: r.id, nome: r.nome, tipo: r.tipo, permissoes: permissoesLimpas(r.permissoes), alcance: alcanceLimpo(r.alcance),
});
export function mudouORascunho(r, perfil) {
  const a = perfilDoRascunho(r);
  const b = perfilDoRascunho(rascunhoDe(perfil));
  return JSON.stringify([a.nome.trim(), a.tipo, a.permissoes, a.alcance]) !== JSON.stringify([b.nome.trim(), b.tipo, b.permissoes, b.alcance]);
}
```

No `api/_perfis.js`, trocar o corpo de `perfisDaAcademia` por:

```js
export async function perfisDaAcademia(tenantId) {
  const snap = await perfisCol(tenantId).get();
  return listaDePerfis(snap.docs.map((d) => ({ id: d.id, data: d.data() })));
}
```

e o import de `../src/lib/perfis.js` ganha `listaDePerfis`.

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run src/lib/__tests__/perfis.test.js src/lib/__tests__/perfisImports.test.js api/__tests__/perfisDeAcesso.test.js`
Esperado: PASS.

- [ ] **Passo 5: commit**

```bash
git add src/lib/perfis.js src/lib/__tests__/perfis.test.js api/_perfis.js
git commit -m "feat: contas da tela dos perfis de acesso"
```

---

### Tarefa 2: as chamadas e a leitura

**Arquivos:** criar `src/lib/perfisApi.js`, `src/hooks/usePerfis.js` e `src/lib/__tests__/perfisApi.test.js`.

- [ ] **Passo 1: escrever o teste que falha**

```js
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../firebase.js', () => ({ auth: { currentUser: { getIdToken: async () => 'tk' } } }));
import { salvarPerfil, apagarPerfil, atribuirPerfil } from '../perfisApi.js';

describe('perfisApi', () => {
  beforeEach(() => { globalThis.fetch = vi.fn(); });

  it('salvar manda a ação e devolve os dados', async () => {
    fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true, perfilId: 'p1', pessoas: 2 }) });
    const r = await salvarPerfil({ nome: 'E', tipo: 'vende', permissoes: [], alcance: {} });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ action: 'perfil-salvar', perfil: { nome: 'E' } });
    expect(r).toEqual({ ok: true, perfilId: 'p1', pessoas: 2 });
  });

  it('a recusa volta como erro com o texto do servidor', async () => {
    fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ error: 'Esse perfil tem 1 pessoa.' }) });
    expect(await apagarPerfil('p1')).toEqual({ erro: 'Esse perfil tem 1 pessoa.' });
  });

  it('a falha de rede vira erro e não lança', async () => {
    fetch.mockRejectedValue(new Error('rede'));
    expect((await atribuirPerfil({ userDocId: 'u', perfilId: 'p' })).erro).toBe('Não deu para falar com o servidor. Tente de novo.');
  });

  it('o consultor extra pede confirmação', async () => {
    fetch.mockResolvedValue({ ok: false, status: 409, json: async () => ({ requiresExtraConfirmation: true, extraUserPrice: 49 }) });
    expect(await atribuirPerfil({ userDocId: 'u', perfilId: 'consultor' })).toEqual({ extra: 49 });
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run src/lib/__tests__/perfisApi.test.js`
Esperado: FAIL (`perfisApi.js` não existe).

- [ ] **Passo 3: escrever `src/lib/perfisApi.js` e `src/hooks/usePerfis.js`**

`src/lib/perfisApi.js`:

```js
// As ações dos perfis de acesso no /api/admin-users (PR 2). Nunca lançam:
// devolvem os dados, { extra } quando a vaga de consultor pede a confirmação
// do extra pago, ou { erro } com o texto do servidor.
import { auth } from './firebase.js';
import { PERFIL_SALVAR_ACTION, PERFIL_APAGAR_ACTION, PERFIL_ATRIBUIR_ACTION } from './perfis.js';

async function chamar(body) {
  try {
    const res = await fetch('/api/admin-users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data?.requiresExtraConfirmation) return { extra: data.extraUserPrice };
    if (!res.ok) return { erro: data?.error || 'Não deu para salvar. Tente de novo.' };
    return data;
  } catch (e) {
    console.error('perfis', e?.code || e?.name);
    return { erro: 'Não deu para falar com o servidor. Tente de novo.' };
  }
}

export const salvarPerfil = (perfil) => chamar({ action: PERFIL_SALVAR_ACTION, perfil });
export const apagarPerfil = (perfilId) => chamar({ action: PERFIL_APAGAR_ACTION, perfilId });
export const atribuirPerfil = ({ userDocId, perfilId, professorId, allowExtra = false }) =>
  chamar({ action: PERFIL_ATRIBUIR_ACTION, userDocId, perfilId, ...(professorId ? { professorId } : {}), allowExtra });
```

`src/hooks/usePerfis.js`:

```js
// Os perfis da academia, ao vivo, presos ao portão de ociosidade. Devolve
// { perfis, erro }, com `perfis` null enquanto carrega. Sem o módulo, nada é
// lido (a regra de stronix_perfis recusaria).
import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { appId } from '../lib/firebase.js';
import { PERFIS_PATH, listaDePerfis } from '../lib/perfis.js';

export function usePerfis({ db, enabled, listenersActive = true }) {
  const [lido, setLido] = useState({ chave: null, perfis: null, erro: false });
  const chave = enabled ? appId : null;
  useEffect(() => {
    if (!db || !enabled || !listenersActive) return undefined;
    return onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', PERFIS_PATH),
      (snap) => setLido({ chave: appId, perfis: listaDePerfis(snap.docs.map((d) => ({ id: d.id, data: d.data() }))), erro: false }),
      (err) => { console.error('usePerfis', err?.code); setLido({ chave: appId, perfis: null, erro: true }); },
    );
  }, [db, enabled, listenersActive]);
  if (!enabled) return { perfis: null, erro: false };
  return lido.chave === chave ? { perfis: lido.perfis, erro: lido.erro } : { perfis: null, erro: false };
}
```

Antes de escrever o hook, conferir como o `appId` vivo é lido nos hooks parecidos (por exemplo `src/hooks/useMetasDoMes.js`) e seguir o mesmo jeito, para o "Acessar como" não mostrar os perfis da academia anterior.

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run src/lib/__tests__/perfisApi.test.js`
Esperado: PASS.

- [ ] **Passo 5: commit**

```bash
git add src/lib/perfisApi.js src/hooks/usePerfis.js src/lib/__tests__/perfisApi.test.js
git commit -m "feat: chamadas e leitura dos perfis de acesso"
```

---

### Tarefa 3: o item do trilho, o endereço e o perfil escolhido

**Arquivos:** `src/lib/settingsRail.js`, `src/lib/routes.js`, `src/lib/screenParams.js` e os testes `settingsRail.test.js` e `screenParams.test.js`.

- [ ] **Passo 1: escrever os testes que falham**

No `src/lib/__tests__/settingsRail.test.js`:

```js
it('Perfis de acesso fica no grupo Equipe do trilho do Stronix 2.0, depois do Plano de carreira', () => {
  const equipe = SETTINGS_RAIL_GROUPS_2.find((g) => g.id === 'equipe');
  expect(equipe.items.map((i) => i.id)).toEqual(['team', 'carreira', 'perfis']);
  expect(equipe.items.find((i) => i.id === 'perfis').novoAte).toBe('2027-01-01');
  expect(SETTINGS_RAIL_GROUPS.flatMap((g) => g.items).some((i) => i.id === 'perfis')).toBe(false);
});
```

No `src/lib/__tests__/screenParams.test.js`, no molde do teste do `meta` das Metas:

```js
it('settings: o perfil escolhido só vale entre os perfis lidos', () => {
  const ctx = { perfilIds: ['consultor', 'estag'] };
  expect(readParams('settings', new URLSearchParams('perfil=estag'), ctx).perfilEscolhido).toBe('estag');
  expect(readParams('settings', new URLSearchParams('perfil=sumiu'), ctx).perfilEscolhido).toBeNull();
});
```

Antes, conferir no `screenParams.test.js` o nome da função de leitura e o formato do `ctx`, e usar o do arquivo.

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run src/lib/__tests__/settingsRail.test.js src/lib/__tests__/screenParams.test.js`
Esperado: FAIL nos dois casos novos.

- [ ] **Passo 3: mudar as tabelas**

1. `src/lib/settingsRail.js`, no grupo `equipe` do `SETTINGS_RAIL_GROUPS_2`: `{ id: 'perfis', label: 'Perfis de acesso', novoAte: '2027-01-01' }`, depois de `carreira`.
2. `src/lib/routes.js`, no `SETTINGS_SECTIONS`: `perfis: 'perfis-de-acesso',`, com um comentário de uma linha ("Perfis de acesso, spec 2026-12-01, só com o Stronix 2.0").
3. `src/lib/screenParams.js`, junto do `metaEscolhida`:
   ```js
   // O perfil escolhido em Perfis de acesso: só um id dos perfis lidos
   // (ctx.perfilIds). Sem ele, a tela mostra o primeiro.
   const perfilEscolhido = param(
     'perfilEscolhido',
     (raw, ctx) => ((ctx.perfilIds || []).includes(raw) ? raw : null),
     (v, ctx) => ((ctx.perfilIds || []).includes(v) ? v : null),
   );
   ```
   e, na tabela `settings`, `perfil: perfilEscolhido,`.

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run src/lib/__tests__/settingsRail.test.js src/lib/__tests__/screenParams.test.js src/lib/__tests__/routes.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js`
Esperado: PASS. Se o `settingsRail.test.js` cobrar que a seção nova é desenhada pela `SettingsView`, esse caso passa na Tarefa 4.

- [ ] **Passo 5: commit**

```bash
git add src/lib/settingsRail.js src/lib/routes.js src/lib/screenParams.js src/lib/__tests__/settingsRail.test.js src/lib/__tests__/screenParams.test.js
git commit -m "feat: item e endereço dos perfis de acesso nas Configurações"
```

---

### Tarefa 4: a seção Perfis de acesso

**Arquivos:** criar `src/views/settings/perfis/PerfisSection.jsx`, `PerfilEditor.jsx` e `AreaNivel.jsx`; modificar `src/views/settings/SettingsView.jsx`; criar o teste `perfisSection.behavior.test.js` na pasta onde estão o `contratosSection.behavior.test.js` e o `metasSection.behavior.test.js`.

Antes de escrever: invocar `frontend-design` e abrir o mockup (`docs/superpowers/specs/mockups/2026-12-01-perfis-de-acesso.html#c`). O desenho segue o mockup C com os componentes do app: `SettingsSectionHeader` no topo, o cartão de duas colunas da tela de Metas, os tokens semânticos, `focus-visible:anel-foco` e `border-border` nos primitivos.

- [ ] **Passo 1: escrever o teste de comportamento que falha**

No molde do `metasSection.behavior.test.js` (jsdom, Firestore falso, `MemoryRouter`), com `usePerfis` e `perfisApi` trocados por dublês (`vi.mock`), um `it` para cada caso:

1. Abre com Consultor, Professor e os perfis salvos na lista, e o Gestor fixo no fim. Escolher o Gestor mostra "O Gestor sempre pode tudo…" no lugar do editor.
2. Cada área mostra os níveis. Escolher "Só vê" em Pipeline e leads tira as ações e mostra a barra de salvar com "Vale para 2 pessoas. Elas vão precisar entrar de novo."
3. "Ajustar ações" abre as chaves da área. Desligar uma muda o resumo para "4 de 5 ações".
4. O alcance ("Toda a academia" e "Só os dele") só aparece nas áreas com alcance e com nível diferente de "Não entra", e vem com o aviso "Só os dele passa a valer numa próxima atualização."
5. Salvar chama `salvarPerfil` com o `perfilDoRascunho` e mostra o toast "Perfil salvo.". A recusa mostra o texto do servidor num `role="alert"`.
6. Apagar fica desligado (`aria-disabled`) com o motivo quando há pessoas. Sem pessoas, pede confirmação e chama `apagarPerfil`.
7. Duplicar abre um rascunho novo "Cópia de Consultor", com as mesmas permissões.
8. "+ Novo perfil" abre um rascunho sem permissão e sem nome. O Salvar fica desligado com "Dê um nome ao perfil, com até 40 caracteres." no rodapé.
9. Nos perfis de fábrica, "Voltar ao padrão" traz as permissões de fábrica, e "O que a pessoa faz" fica só leitura.
10. Na lista de pessoas, a troca oferece só perfis do mesmo tipo e chama `atribuirPerfil`. A confirmação do extra pago usa o `window.confirm`, como no Editar acesso.
11. Uma ação de `AINDA_SO_DO_GESTOR` ligada mostra "Só passa a valer por completo numa próxima atualização." embaixo dela.
12. O mapa de nomes das ações (`NOMES`, em `AreaNivel.jsx`) cobre todo o `CATALOGO_IDS`.

Dados de teste: `usersList` com um gestor, dois consultores e um professor; perfil salvo `estag`, sem ninguém.

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run <arquivo do teste>`
Esperado: FAIL (componente não existe).

- [ ] **Passo 3: escrever os componentes**

**`PerfisSection.jsx`** (`{ db, appUser, usersList, listenersActive }`):
- `usePerfis({ db, enabled: true, listenersActive })` e `pessoasPorPerfil(usersList)`.
- O perfil escolhido sai do endereço (`useScreenParams('settings', { perfilIds })`, campo `perfilEscolhido`), e trocar é a navegação com replace do jeito das Metas. Rascunhos novos (Novo e Duplicar) ficam no estado, com id `null`, e não vão ao endereço.
- Layout: `SettingsSectionHeader` com o título "Perfis de acesso" e o texto do mockup ("Cada pessoa da equipe tem um perfil. O perfil decide quais telas ela abre, o que pode fazer e se vê a academia toda ou só o que é dela."). Embaixo, o cartão com a lista (botões com `aria-current`, nome, etiqueta do tipo e "N pessoas"), "+ Novo perfil" e o Gestor no fim; à direita, o `PerfilEditor` com `key` pelo id escolhido (ou `novo-<n>`), para o rascunho recomeçar a cada perfil.
- Carregando: "Carregando os perfis…". Erro de leitura: "Não deu para ler os perfis. Recarregue a página." num `role="alert"`.

**`PerfilEditor.jsx`** (`{ perfil, pessoas, perfis, onSalvo, onApagado, onDuplicar }`):
- Estado `rascunho` (`rascunhoDe(perfil)`), `salvando` e `erro`.
- Cabeçalho: nome, "Perfil de fábrica" ou "Criado pela academia", "N pessoas", e os botões Duplicar e Apagar (desligado com `aria-disabled` e o motivo "Passe as pessoas para outro perfil antes de apagar." quando há pessoas). Perfil de fábrica não tem Apagar, tem "Voltar ao padrão".
- Campos: Nome (até 40) e "O que a pessoa faz" (RadioGroup com "Vende" e "Dá aula"). Nos de fábrica e nos que têm pessoas, fica só leitura, com a frase do motivo.
- Uma `AreaNivel` por área de `AREAS`.
- "Pessoas com este perfil": cada pessoa com o `Select` de perfil, só com os perfis do mesmo tipo, chamando `atribuirPerfil`, antes com `window.confirm` ("Fulano vai precisar entrar de novo. Trocar o perfil?").
- Barra de salvar, no pé do cartão, só quando `mudouORascunho`: "Vale para N pessoas. Elas vão precisar entrar de novo." (sem pessoas, "Ninguém está neste perfil ainda."), Descartar e Salvar. O problema do `problemaDoPerfil(perfilDoRascunho(rascunho), { nomesUsados: nomesUsadosPor(perfis, rascunho.id), comModulo: true })` aparece no rodapé, num `role="status"`, e desliga o Salvar (`aria-disabled`).
- Salvar: `salvarPerfil(perfilDoRascunho(rascunho))`. Se der certo, toast "Perfil salvo." (com "N pessoas vão precisar entrar de novo." quando `sessoesEncerradas > 0`) e `onSalvo(perfilId)`, que leva o endereço ao perfil salvo. Se der errado, o texto num `role="alert"`, e o editor continua aberto.

**`AreaNivel.jsx`** (`{ area, rascunho, onChange }`):
- Linha: o nome da área e o resumo ("Não aparece no menu", "Abre a tela, sem botões de ação", "Pode tudo nesta área", "N de M ações"). Os níveis num `RadioGroup` de pílulas (`aria-label="Nível em <área>"`): "Não entra", "Só vê" e "Vê e mexe" nas áreas com tela; "Não pode" e "Pode" nas sem tela; "Não entra" e "Entra" na Visão geral, com o ajuste escolhendo os painéis (as três telas viram chaves no ajuste).
- O alcance ("Toda a academia" e "Só os dele") num `RadioGroup` pequeno, só quando `area.alcance` e o nível não é "off", com a frase "Só os dele passa a valer numa próxima atualização." embaixo (decisão 7).
- "Ajustar ações" (`aria-expanded`) abre um `Switch` do shadcn por ação, com o nome do mapa `NOMES` (uma linha por permissão do catálogo, por exemplo `'fin.vencimento': 'Trocar vencimento de parcela'`).
- Ação ligada que está em `AINDA_SO_DO_GESTOR`: a frase "Só passa a valer por completo numa próxima atualização." embaixo dela.

**`SettingsView.jsx`:** `{secao === 'perfis' && <PerfisSection db={db} appUser={appUser} usersList={usersList} listenersActive={listenersActive} />}` e o import.

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run <arquivo do teste> src/lib/__tests__/settingsRail.test.js src/lib/__tests__/focusRing.test.js src/lib/__tests__/bordaDosPrimitivos.test.js`
Esperado: PASS.

- [ ] **Passo 5: ver no navegador**

Com o harness local (memória "Harness no navegador sem login": Vite com dublês do Firebase), abrir `/<academia>/configuracoes/perfis-de-acesso` como gestor, no claro e no escuro, a 1280 e a 375 px. Conferir a lista, os níveis, o ajuste, o alcance, a barra de salvar e o foco pelo teclado. Tirar print para o PR.

- [ ] **Passo 6: commit**

```bash
git add src/views/settings/perfis src/views/settings/SettingsView.jsx <arquivo do teste>
git commit -m "feat: tela Perfis de acesso nas Configurações"
```

---

### Tarefa 5: o perfil na Equipe

**Arquivos:** criar `src/views/settings/perfis/PerfilPicker.jsx`; modificar `src/views/settings/equipe/EditarAcessoDialog.jsx`, `CadastrarPessoa.jsx`, `DarAcessoDialog.jsx`, `src/lib/equipe/cadastro.js` e `src/lib/equipe/acessoApi.js`; criar o teste `perfisEquipe.behavior.test.js`.

- [ ] **Passo 1: escrever os testes que falham**

Um `it` para cada caso, todos com o módulo ligado, menos o 4:

1. Cadastrar pessoa: o primeiro passo se chama "Perfil" e lista Gestor, Consultor, Professor e Estagiário. Escolher Estagiário dá a função consultor e manda `perfilId: 'estag'` no `darAcesso` (create ou convite).
2. Escolher Gestor dá a função gestor e não manda `perfilId`.
3. Escolher um perfil de aula mostra o passo Modalidades, como o Professor.
4. Sem o módulo, o passo continua "Função", com as três funções de hoje.
5. Editar acesso: o campo "Perfil de acesso" mostra o perfil da pessoa. Trocar para outro do mesmo tipo chama `atribuirPerfil`. Trocar para um de aula mostra o `ProfessorPicker` e manda o `professorId`.
6. Dar acesso: pergunta o perfil e manda o `perfilId`.

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run <arquivo do teste>`
Esperado: FAIL.

- [ ] **Passo 3: escrever**

**`PerfilPicker.jsx`** (`{ perfis, value, onChange, comGestor = false, tipo = null }`): um `RadioGroup` de cartões (o `CARTAO` da gaveta), com o Gestor primeiro quando `comGestor` e os perfis (filtrados por `tipo` quando vier). Cada cartão diz o nome e "Vende" ou "Dá aula". O valor é o id do perfil, e `'gestor'` para o Gestor.

**`src/lib/equipe/cadastro.js`:** o form ganha `perfilId: ''`. Com o módulo (o `faltaNoPasso` já recebe `professorEnabled`), o passo `funcao` confere o `form.perfilId` ("Escolha o perfil.") no lugar da função. Uma função nova, `funcaoDoPerfil(perfilId, perfis)`: `'gestor'` para o Gestor, `'professor'` para perfil de tipo aula e `'consultor'` para o resto.

**`CadastrarPessoa.jsx`:** com o módulo, o título do passo é "Perfil" e o corpo é o `PerfilPicker` com `comGestor`. Escolher grava o `perfilId` e a `funcao` derivada (`funcaoDoPerfil`), mantendo a regra do `acessoDe`. O resumo do passo mostra o nome do perfil. A gaveta lê os perfis pelo `usePerfis`. Sem o módulo, o passo é o de hoje.

**`acessoApi.js`:** o `darAcesso` recebe `perfilId` e o manda no `create` e no `invite-create`, quando não é o Gestor. Com `perfilId`, o `role` passa a ir sempre no `create` (hoje só vai para o professor), porque o servidor confere que o perfil combina com o papel.

**`DarAcessoDialog.jsx`:** com o módulo, um passo "Perfil" antes do acesso, com o `PerfilPicker` filtrado pelo tipo da função da ficha, e o `perfilId` no `darAcesso`.

**`EditarAcessoDialog.jsx`:** com o módulo, o campo "Papel" vira "Perfil de acesso" (o `PerfilPicker` sem o Gestor), começando no `perfilIdDe(user)`. Salvar: se o perfil mudou, chama `atribuirPerfil` (com o `professorId` do `ProfessorPicker` quando o perfil novo é de aula e a pessoa não era professora), com a mesma confirmação do extra pago e o toast "O perfil de Fulano agora é X. O acesso novo vale quando a pessoa entrar de novo.". O `changeRole` de hoje fica para quando o módulo está desligado.

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run <arquivo do teste>` e os testes de hoje da gaveta, do Dar acesso e do Editar acesso (achar com `ls src/lib/__tests__ | grep -i -E "cadastr|acesso|teamAccess"`).
Esperado: PASS.

- [ ] **Passo 5: ver no navegador**

No harness, abrir a gaveta Cadastrar pessoa e o Editar acesso, com e sem o módulo.

- [ ] **Passo 6: commit**

```bash
git add src/views/settings/perfis/PerfilPicker.jsx src/views/settings/equipe src/lib/equipe <arquivo do teste>
git commit -m "feat: perfil de acesso no cadastro e no editar acesso da equipe"
```

---

### Tarefa 6: documentação, conferência e PR

- [ ] **Passo 1: `CLAUDE.md`**

No item "Perfis de acesso" das Convenções gerais, acrescentar:

> A tela (PR 3) mora em Configurações → Equipe → Perfis de acesso (`/configuracoes/perfis-de-acesso`, só com o Stronix 2.0 e só para o gestor, selo Novo até 01/01/2027), no desenho C do mockup `docs/superpowers/specs/mockups/2026-12-01-perfis-de-acesso.html`. O nível de cada área sai das permissões (`nivelDaArea` e `aplicarNivel`, em `src/lib/perfis.js`), e o perfil escolhido fica no endereço (`?perfil=<id>`). A gaveta Cadastrar pessoa, o Dar acesso e o Editar acesso escolhem o perfil com o módulo (`PerfilPicker`). Até o PR 4, Configurações continua só do gestor, e as ações de `AINDA_SO_DO_GESTOR` dadas a outro perfil aparecem na tela, mas as regras recusam a gravação.

- [ ] **Passo 2: conferência igual à do CI**

Rodar: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Esperado: tudo verde (o lint só com o aviso antigo do `SuperAdminView`).

- [ ] **Passo 3: commit, push e PR**

```bash
git add CLAUDE.md
git commit -m "docs: perfis de acesso, PR 3"
git push -u origin claude/perfis-de-acesso-pr3
```

PR "feat: tela dos perfis de acesso (PR 3 de 6)", com os prints do harness. Nenhuma regra do Firestore muda neste PR.

---

## Conferência do plano contra a spec

- Seção `perfis` em Configurações → Equipe, desenho C, só gestor, Stronix 2.0, selo Novo até 01/01/2027: Tarefas 3 e 4.
- O nível por área tirado das permissões, "Vê e mexe" liga todas, ajuste fino desliga uma a uma: Tarefas 1 e 4.
- Lista à esquerda, Gestor fixo com a explicação, Duplicar, Apagar desligado com o motivo, Voltar ao padrão, barra de salvar com quantas pessoas: Tarefa 4.
- Pessoas do perfil com a troca: Tarefa 4 (só do mesmo tipo, decisão 4).
- Equipe & acessos: "Papel" vira "Perfil de acesso", e o passo Função vira "Perfil": Tarefa 5.
- As seções de Configurações seguindo as `cfg.*`: fica para o PR 4 (decisão 1).
- Quem precisa da lista inteira da equipe: já chega a todos, nada a mudar.
