# Contratos, PR 1: trilho aberto e grupos Administrativo e CRM

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, as Configurações têm o trilho aberto do mockup A, com busca e sem a Visão geral, e os grupos Administrativo (Contratos, Modalidades e unidades) e CRM (Funis & etapas e um item por catálogo). A seção Contratos nasce mostrando as telas de hoje: o catálogo de Planos e os Tipos de freepass. Sem o módulo, nada muda.

**Arquitetura:** o trilho é a tabela pura `src/lib/settingsRail.js`. Ela ganha a tabela do Stronix 2.0 (`SETTINGS_RAIL_GROUPS_2`), escolhida pelo módulo em `settingsRailGroups`. O `settingsSection` mapeia os endereços antigos para os novos sem reescrever o endereço, que é a regra das Configurações. O componente `SettingsRail` ganha o modo `aberto`. As seções reaproveitam a `CatalogsSection` (prop nova `only`) e a `SchedulingSection` (prop nova `semFreepass`).

**Stack:** React 19, Vite, Tailwind v4, Vitest (jsdom nos testes de tela), lucide-react.

**Spec:** `docs/superpowers/specs/2026-11-28-contratos-e-configuracoes-design.md`, seção 1. Mockup: `docs/superpowers/specs/mockups/2026-11-28-configuracoes-administrativo.html`, proposta A.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/routes.js` | `SETTINGS_SECTIONS` ganha `contratos`, `modalidades`, `tags`, `sources`, `loss` e `dores` |
| `src/lib/settingsRail.js` | `SETTINGS_RAIL_GROUPS_2`, a escolha pelo módulo, os endereços antigos, `filtrarTrilho` e o Plano de carreira saindo da tabela de antes |
| `src/lib/settingsSetup.js` | `railCounts` aceita o terceiro argumento `dois` e leva cada pendência ao item novo |
| `src/views/settings/settingsRailIcons.js` | ícones dos itens e dos grupos novos |
| `src/views/settings/SettingsRail.jsx` | o modo `aberto`, com a busca, os grupos como títulos e o selo Novo |
| `src/views/settings/CatalogsSection.jsx` | a prop `only`, que mostra um catálogo só, sem as abas |
| `src/views/settings/SchedulingSection.jsx` | as props `title`, `hint` e `semFreepass` |
| `src/views/settings/SettingsView.jsx` | liga tudo pelo módulo |
| `src/lib/__tests__/settingsRail.test.js` | testes das duas tabelas, dos endereços antigos e da busca |
| teste de `railCounts` (`grep -rln railCounts src/lib/__tests__`) | contagem por item novo |
| `src/lib/__tests__/settingsRailAberto.behavior.test.js` (novo) | o trilho aberto renderizado: busca, títulos e selo |
| `CLAUDE.md` | as regras novas, na parte de Configurações |

---

### Tarefa 1: as seções novas na tabela de endereços

**Arquivos:** `src/lib/routes.js:38-52` e `src/lib/__tests__/settingsRail.test.js`.

- [ ] **Passo 1: escrever o teste que falha**, no fim do `describe` de `settingsRail.test.js`:

```js
  it('as seções novas do Stronix 2.0 têm endereço próprio', () => {
    const novas = { contratos: 'contratos', modalidades: 'modalidades', tags: 'etiquetas', sources: 'origens', loss: 'perdas', dores: 'dores' };
    for (const [id, seg] of Object.entries(novas)) {
      expect(SETTINGS_SECTIONS[id], id).toBe(seg);
      expect(hrefFor(T, 'settings', { sub: id })).toBe(`/${T}/configuracoes/${seg}`);
    }
  });
```

- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/settingsRail.test.js`. O teste deve falhar com `expected undefined to be 'contratos'`.
- [ ] **Passo 3: acrescentar ao `SETTINGS_SECTIONS`**, antes de `profile`:

```js
  contratos: 'contratos',
  modalidades: 'modalidades',
  tags: 'etiquetas',
  sources: 'origens',
  loss: 'perdas',
  dores: 'dores',
```

  Os ids `tags`, `sources`, `loss` e `dores` são as chaves de `CATALOGS` na `CatalogsSection`: o id do item é a própria chave do catálogo.

- [ ] **Passo 4:** rodar de novo e conferir que passa. Rodar também `npx vitest run src/lib/__tests__/tenantSlug.test.js src/lib/__tests__/routes.test.js`. Os segmentos são sub-telas, não telas, então não entram em `RESERVED_TENANT_SLUGS`.

### Tarefa 2: a tabela do Stronix 2.0 e a escolha pelo módulo

**Arquivos:** `src/lib/settingsRail.js` e `src/lib/__tests__/settingsRail.test.js`.

- [ ] **Passo 1: testes que falham.** Acrescente ao import `SETTINGS_RAIL_GROUPS_2` e `filtrarTrilho`, e depois:

```js
describe('trilho do Stronix 2.0', () => {
  const grupos2 = (canImport = false) => settingsRailGroups(canImport, MOD);
  const ids2 = (canImport = false) => grupos2(canImport).flatMap((g) => g.items.map((i) => i.id));

  it('com o módulo, os grupos do mockup A, sem a Visão geral nem o Plano & faturas', () => {
    expect(grupos2().map((g) => g.label)).toEqual(['Academia', 'Equipe', 'Administrativo', 'CRM', 'Dia a dia', 'Conexões', 'Manutenção da base']);
    expect(ids2()).toEqual(['profile', 'team', 'carreira', 'contratos', 'modalidades', 'funnels', 'tags', 'sources', 'loss', 'dores', 'pace', 'rotinas', 'zap', 'transfer', 'referral-owners']);
    expect(ids2(true)).toContain('import');
  });

  it('todo destino do trilho do Stronix 2.0 é seção da tabela de endereços', () => {
    for (const it of SETTINGS_RAIL_GROUPS_2.flatMap((g) => g.items).filter((i) => !i.screen)) {
      expect(own(SETTINGS_SECTIONS, it.id), it.id).toBe(true);
    }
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
  });

  it('sem o módulo, as seções novas caem na seção padrão', () => {
    for (const id of ['contratos', 'modalidades', 'tags', 'sources', 'loss', 'dores', 'carreira']) {
      expect(settingsSection(id, false, []), id).toBe(SETTINGS_DEFAULT_SECTION);
    }
    expect(settingsSection('catalogs', false, [])).toBe('catalogs');
  });

  it('a busca acha pelo nome do item ou do grupo, sem acento e sem caixa', () => {
    const g = grupos2();
    expect(filtrarTrilho(g, '').length).toBe(g.length);
    expect(filtrarTrilho(g, 'origem').flatMap((x) => x.items.map((i) => i.id))).toEqual(['sources']);
    expect(filtrarTrilho(g, 'ADMINISTRATIVO').flatMap((x) => x.items.map((i) => i.id))).toEqual(['contratos', 'modalidades']);
    expect(filtrarTrilho(g, 'xyz')).toEqual([]);
  });
});
```

  Os testes antigos que contam com o Plano de carreira na tabela de antes ("Plano de carreira só aparece com o módulo…" e "sem o módulo, /configuracoes/carreira…") passam a descrever o trilho do Stronix 2.0. Ajuste os dois para ler `settingsRailGroups(false, MOD)`, com o Plano de carreira logo depois de Equipe & acessos, e mantenha a conferência de que sem o módulo a carreira cai na seção padrão. O teste "sete blocos, na ordem do mockup A" continua valendo para a tabela de antes. O teste dos ícones passa a percorrer as duas tabelas (Tarefa 3).

- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3: implementar em `settingsRail.js`.**
  - Tire o item `carreira` de `SETTINGS_RAIL_GROUPS`: sem o módulo ele nunca aparecia, e com o módulo o trilho é o novo.
  - Depois da tabela, acrescente:

```js
// O trilho do Stronix 2.0 (spec 2026-11-28-contratos-e-configuracoes): aberto,
// sem a Visão geral e sem o Plano & faturas (que continua no menu da conta), com
// o Administrativo e o CRM. Os ids dos catálogos são as chaves de CATALOGS da
// CatalogsSection.
export const SETTINGS_RAIL_GROUPS_2 = Object.freeze([
  { id: 'academia', label: 'Academia', items: [{ id: 'profile', label: 'Perfil da academia' }] },
  {
    id: 'equipe',
    label: 'Equipe',
    items: [
      { id: 'team', label: 'Equipe & acessos' },
      { id: 'carreira', label: 'Plano de carreira' },
    ],
  },
  {
    id: 'adm',
    label: 'Administrativo',
    items: [
      { id: 'contratos', label: 'Contratos', novoAte: '2026-12-28' },
      { id: 'modalidades', label: 'Modalidades e unidades' },
    ],
  },
  {
    id: 'crm',
    label: 'CRM',
    items: [
      { id: 'funnels', label: 'Funis & etapas' },
      { id: 'tags', label: 'Etiquetas' },
      { id: 'sources', label: 'Origens' },
      { id: 'loss', label: 'Motivos de perda' },
      { id: 'dores', label: 'Dores' },
    ],
  },
  {
    id: 'dia',
    label: 'Dia a dia',
    items: [
      { id: 'pace', label: 'Metas & ritmo' },
      { id: 'rotinas', label: 'Rotinas', screen: 'rotinas' },
    ],
  },
  { id: 'conexoes', label: 'Conexões', items: [{ id: 'zap', label: 'Stronizap' }] },
  {
    id: 'base',
    label: 'Manutenção da base',
    items: [
      { id: 'transfer', label: 'Migrar leads' },
      { id: 'referral-owners', label: 'Indicações sem dono' },
      { id: 'import', label: 'Importar clientes', soAssumida: true },
    ],
  },
]);

// Endereços antigos com o módulo: abrem a seção nova sem reescrever o
// endereço, que se acerta no primeiro clique do trilho.
const LEGADO_2 = Object.freeze({ overview: 'team', catalogs: 'tags', sched: 'modalidades' });
// Seção que continua abrindo com o módulo, mas fora do trilho.
const FORA_DO_TRILHO_2 = Object.freeze(['billing']);

export const temStronix2 = (modules) => hasModule(modules, MODULES.FALTOSOS);
```

  - Troque `settingsRailGroups` e `settingsSection` por:

```js
export function settingsRailGroups(canImport, modules = []) {
  const base = temStronix2(modules) ? SETTINGS_RAIL_GROUPS_2 : SETTINGS_RAIL_GROUPS;
  if (base.every((g) => g.items.every((it) => itemVale(it, canImport, modules)))) return base;
  return base
    .map((g) => ({ ...g, items: g.items.filter((it) => itemVale(it, canImport, modules)) }))
    .filter((g) => g.items.length > 0);
}

export function settingsSection(section, canImport, modules = []) {
  const dois = temStronix2(modules);
  const pedida = dois ? (LEGADO_2[section] || section) : section;
  if (dois && FORA_DO_TRILHO_2.includes(pedida)) return pedida;
  const ok = settingsRailGroups(canImport, modules).some((g) => g.items.some((it) => !it.screen && it.id === pedida));
  return ok ? pedida : SETTINGS_DEFAULT_SECTION;
}

// Busca do trilho aberto: pelo nome do item ou do grupo (o grupo achado traz
// todos os itens), sem acento e sem caixa. Grupo sem item achado some.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
export function filtrarTrilho(groups, termo) {
  const t = semAcento(termo);
  if (!t) return groups;
  return groups
    .map((g) => (semAcento(g.label).includes(t) ? g : { ...g, items: g.items.filter((it) => semAcento(it.label).includes(t)) }))
    .filter((g) => g.items.length > 0);
}
```

  - Com a mudança, o `settingsSection` deixa de devolver uma seção que não está no trilho. Antes, uma seção válida de `SETTINGS_SECTIONS` fora do trilho passava. Confira que o único caso assim era o `carreira` sem o módulo, que já caía na seção padrão.
  - `SETTINGS_RAIL_IDS` passa a juntar as duas tabelas, sem repetir:

```js
export const SETTINGS_RAIL_IDS = Object.freeze([...new Set(
  [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2].flatMap((g) => g.items.filter((i) => !i.screen).map((i) => i.id)),
)]);
```

- [ ] **Passo 4:** `npx vitest run src/lib/__tests__/settingsRail.test.js` deve passar.

### Tarefa 3: ícones dos itens e dos grupos novos

**Arquivos:** `src/views/settings/settingsRailIcons.js` e o teste dos ícones em `settingsRail.test.js`.

- [ ] **Passo 1:** no teste "todo destino e todo grupo do trilho têm ícone…", troque `todosOsItens` e `SETTINGS_RAIL_GROUPS` pela união das duas tabelas:

```js
    const tabelas = [...SETTINGS_RAIL_GROUPS, ...SETTINGS_RAIL_GROUPS_2];
    const itens = [...new Set(tabelas.flatMap((g) => g.items.map((i) => i.id)))];
    const grupos = [...new Set(tabelas.map((g) => g.id))];
```

  O resto do teste continua igual. Rode e confira que ele falha, porque faltam os ícones de `contratos` e das outras seções novas.
- [ ] **Passo 2:** no import de lucide de `settingsRailIcons.js`, acrescente `Briefcase, Dumbbell, FileText, Frown, Megaphone, Tag, XCircle`. No `SETTINGS_ITEM_ICONS`, acrescente:

```js
  contratos: FileText,
  modalidades: Dumbbell,
  tags: Tag,
  sources: Megaphone,
  loss: XCircle,
  dores: Frown,
```

  No `SETTINGS_GROUP_ICONS`, acrescente `adm: Briefcase` e `crm: Kanban`.
- [ ] **Passo 3:** o teste deve passar.

### Tarefa 4: o número de cada item no trilho do Stronix 2.0

**Arquivos:** `src/lib/settingsSetup.js:297` e o teste de `railCounts`.

Hoje as pendências contam por `section`. Por exemplo, origem vazia conta em `catalogs`, com `focusId: 'sources'`, e modalidade vazia conta em `sched`. No trilho novo, cada pendência vai para o item dela.

- [ ] **Passo 1: teste que falha.** Use o `buildSetupState` com origens e modalidades vazias, no mesmo contexto que os testes de catálogo vazio que já existem usam:

```js
it('com o Stronix 2.0, cada pendência conta no item novo', () => {
  const setup = buildSetupState(ctxComOrigensEModalidadesVazias);
  const c = railCounts(setup, 2, true);
  expect(c.sources).toBeGreaterThan(0);
  expect(c.modalidades).toBeGreaterThan(0);
  expect(c.catalogs).toBeUndefined();
  expect(c.sched).toBeUndefined();
  expect(c['referral-owners']).toBe(2);
});
```

  O `ctxComOrigensEModalidadesVazias` é o objeto que os testes vizinhos passam ao `buildSetupState`, com `sources: []` e `modalities: []`.

- [ ] **Passo 2: implementar.**

```js
// No trilho do Stronix 2.0 os catálogos e o Agendamento viraram itens próprios:
// a pendência de catálogo conta no catálogo dela (focusId), a de Planos em
// Contratos e a de Agendamento em Modalidades e unidades.
const ITEM_2 = { plans: 'contratos' };
function sectionDois(p) {
  if (p.section === 'catalogs') return ITEM_2[p.focusId] || p.focusId;
  if (p.section === 'sched') return 'modalidades';
  return p.section;
}

function railCounts(setup, pendingOwners = 0, dois = false) {
  const base = dois
    ? setup.pendings.reduce((acc, p) => { const k = sectionDois(p); acc[k] = (acc[k] || 0) + p.count; return acc; }, {})
    : setup.counts;
  return pendingOwners > 0 ? { ...base, 'referral-owners': pendingOwners } : base;
}
```

  Confira no arquivo que cada `pending` tem `count` e `section`, como a linha 57 usa.
- [ ] **Passo 3:** rodar o teste de `settingsSetup` e conferir que passa.

### Tarefa 5: o trilho aberto no componente

**Arquivos:** `src/views/settings/SettingsRail.jsx` e `src/lib/__tests__/settingsRailAberto.behavior.test.js` (novo).

- [ ] **Passo 1: teste de comportamento (jsdom).** Ele renderiza o `SettingsRail` com `aberto`, `groups={settingsRailGroups(false, ['faltosos'])}`, `section="contratos"`, `counts={{ sources: 1 }}`, `hrefOf={() => '/x'}` e `onSection={vi.fn()}`, dentro de um `MemoryRouter`, e confere que:
  - não há botão de abrir ou fechar grupo (`aria-expanded` ausente) e os títulos dos grupos estão à vista;
  - o item Contratos tem `aria-current="page"` e mostra "Novo";
  - Origens mostra o número 1 com o rótulo "1 pede ação";
  - digitar "orig" na busca (`input[type=search]`, nome "Buscar configuração") deixa só o item Origens;
  - digitar "zzz" mostra "Nenhuma configuração com esse nome.".

  Para o selo, passe `vi.setSystemTime(new Date('2026-12-01T12:00:00'))`. Use o mesmo cabeçalho dos outros testes jsdom (`// @vitest-environment jsdom`), e siga o `settingsRail.behavior.test.js` que já existe para montar e digitar.
- [ ] **Passo 2:** rodar e conferir que falha.
- [ ] **Passo 3: implementar.** Em `SettingsRail.jsx`:
  - importe `Search` de lucide, `isNewFeatureOn` de `../../lib/newFeature.js` e `filtrarTrilho` de `../../lib/settingsRail.js`;
  - no `RailItem`, depois do contador, mostre o selo quando não há contagem:

```jsx
      {!(count > 0) && item.novoAte && isNewFeatureOn(item.novoAte) && (
        <span className="shrink-0 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">Novo</span>
      )}
```

  - crie o trilho aberto:

```jsx
function RailAberto({ groups, section, counts, hrefOf, onSection }) {
  const [termo, setTermo] = useState('');
  const visiveis = filtrarTrilho(groups, termo);
  return (
    <nav aria-label="Seções das Configurações" className="hidden flex-col lg:flex">
      <label className="relative mb-2 block">
        <span className="sr-only">Buscar configuração</span>
        <Search aria-hidden="true" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar configuração"
          className="h-9 w-full rounded-[10px] border border-border bg-card pl-9 pr-3 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:anel-foco"
        />
      </label>
      {visiveis.length === 0 && <p className="px-3 py-2 text-[13px] text-muted-foreground">Nenhuma configuração com esse nome.</p>}
      {visiveis.map((g) => {
        const Icon = SETTINGS_GROUP_ICONS[g.id];
        return (
          <div key={g.id} className="flex flex-col gap-0.5 border-t border-border py-2.5 first-of-type:border-t-0 first-of-type:pt-0">
            <h3 className="flex items-center gap-2 px-3 pb-1 text-[12.5px] font-semibold text-muted-foreground">
              {Icon && <Icon size={14} strokeWidth={2} aria-hidden="true" />}
              {g.label}
            </h3>
            {g.items.map((it) => (
              <RailItem key={it.id} item={it} active={it.id === section} href={hrefOf(it)} count={counts[it.id] || 0} onSection={onSection} />
            ))}
          </div>
        );
      })}
    </nav>
  );
}
```

  - no `SettingsRail`, receba `aberto` e troque o `<nav>` do computador por `aberto ? <RailAberto … /> : <nav …>…</nav>`. O `Select` do celular continua igual para os dois modos, porque ele já lista os grupos que recebe. O estado `closed` e o acerto no render só valem no modo de antes, e podem ficar como estão.
- [ ] **Passo 4:** o teste novo e o `settingsRail.behavior.test.js` devem passar.

### Tarefa 6: um catálogo só e Modalidades e unidades sem o freepass

**Arquivos:** `src/views/settings/CatalogsSection.jsx` e `src/views/settings/SchedulingSection.jsx`.

- [ ] **Passo 1: `CatalogsSection`.**
  - Receba `only` (uma chave de `CATALOGS`) e `title`/`hint` opcionais.
  - O estado inicial vira `useState(only || 'tags')`. Com `only`, o efeito do `focusId` não troca de aba.
  - O cabeçalho usa `title ?? (only ? CATALOGS[only].title : 'Catálogos')` e `hint ?? (only ? CATALOGS[only].description : <o texto de hoje>)`.
  - Com `only`, a lista de abas (`role="tablist"`) não é desenhada.
  - Com `only`, a chave ativa é sempre `only`: use `const activeKey = only || active` no lugar de `active` em todo o componente.
- [ ] **Passo 2: `SchedulingSection`.**
  - Receba `title = 'Agendamento'`, `hint` (com o texto de hoje como padrão) e `semFreepass = false`.
  - O `SettingsSectionHeader` usa `title` e `hint`.
  - A linha `{freepassOn && <FreepassTypesPanel …/>}` vira `{freepassOn && !semFreepass && <FreepassTypesPanel …/>}`.
- [ ] **Passo 3:** rodar os testes que montam essas seções (`grep -rln "SchedulingSection\|CatalogsSection" src/lib/__tests__`) e conferir que passam sem mudança.

### Tarefa 7: ligar tudo na SettingsView

**Arquivo:** `src/views/settings/SettingsView.jsx`.

- [ ] **Passo 1:**
  - Importe `temStronix2` de `../../lib/settingsRail.js` e `FreepassTypesPanel` de `./FreepassTypesPanel.jsx`. Calcule `const dois = temStronix2(appUser?.tenantModules);`.
  - Troque `railCounts(setup, pendingOwnersCount)` por `railCounts(setup, pendingOwnersCount, dois)`.
  - Passe `aberto={dois}` ao `<SettingsRail>`.
- [ ] **Passo 2: seções novas**, ao lado das de hoje:

```jsx
        {secao === 'contratos' && (
          <div className="flex flex-col gap-5">
            <CatalogsSection
              only="plans" title="Contratos"
              hint="O que a academia vende: os contratos e os freepass. Mudar um valor aqui não muda os contratos já vendidos."
              db={db} tags={tags} sources={sources} planos={planos}
              lossReasons={lossReasons} dores={dores} modalities={modalities} leads={leads}
              onLeadsChanged={reloadLeads}
            />
            <FreepassTypesPanel db={db} modalities={modalities} freepassTypes={freepassTypes} />
          </div>
        )}
        {secao === 'modalidades' && (
          <SchedulingSection
            title="Modalidades e unidades" hint="As modalidades que a academia oferece e onde ela funciona."
            semFreepass
            db={db} modalities={modalities} units={units}
            trialClassOptions={trialClassOptions} freepassTypes={freepassTypes} freepassOn leads={leads} onLeadsChanged={reloadLeads}
          />
        )}
        {['tags', 'sources', 'loss', 'dores'].includes(secao) && (
          <CatalogsSection
            key={secao} only={secao}
            db={db} tags={tags} sources={sources} planos={planos}
            lossReasons={lossReasons} dores={dores} modalities={modalities} leads={leads}
            onLeadsChanged={reloadLeads}
          />
        )}
```

  O `key={secao}` faz cada catálogo começar sem a linha de criação de outro.
- [ ] **Passo 3:** `npm run lint` e `npx vitest run src/lib/__tests__` devem passar. Corrija as varreduras que citarem a SettingsView, como o `focusRing.test.js` e o `fundoDaPagina.test.js`.

### Tarefa 8: conferir na tela

- [ ] **Passo 1:** abrir o harness local (configuração `harness-agora` do `.claude/launch.json`) ou o `npm run dev` com dados falsos.
  - **Com o módulo:** o trilho aberto, os sete grupos e a busca. Contratos mostra o catálogo de Planos e os Tipos de freepass. Modalidades e unidades não mostra o freepass. Cada catálogo abre sozinho, e `/configuracoes/catalogos` abre Etiquetas.
  - **Sem o módulo:** a tela tem de ficar igual à de hoje.
  - Conferir no claro e no escuro, e a 1280 e a 900 px.
- [ ] **Passo 2:** anotar no relato o que não deu para ver.

### Tarefa 9: documentação, verificação e commit

- [ ] **Passo 1:** no `CLAUDE.md` do Stronilead, no item **Configurações** de "Endereço de cada tela", acrescente um parágrafo "**Com o Stronix 2.0 (desde o PR 1 de Contratos)**". Ele deve dizer:
  - que o trilho aberto vem de `SETTINGS_RAIL_GROUPS_2`, com a busca;
  - os grupos Administrativo e CRM;
  - o mapa dos endereços antigos (`LEGADO_2`), sem reescrever o endereço;
  - o Plano & faturas fora do trilho, mas abrindo;
  - a contagem por item (`railCounts` com `dois`);
  - as props `only` e `semFreepass`.

  Corrija também a contagem "treze seções em sete blocos" para dizer que vale sem o módulo.
- [ ] **Passo 2:** `npm run lint && npm test && npm run verificar:sentry && npm run build`, tudo verde.
- [ ] **Passo 3:** commit na branch `claude/contratos-pr1-trilho`, a partir da `main`. Adicione só os arquivos do mapa acima, pelo nome, e faça o commit com a mensagem `feat: trilho aberto das Configurações com Administrativo e CRM (Stronix 2.0)`.

## Autorrevisão

- **Cobertura da spec, seção 1:** trilho aberto e busca (Tarefas 2 e 5), grupos e itens (Tarefa 2), saída da Visão geral, do Plano & faturas, de Catálogos e de Agendamento (Tarefa 2), selo Novo até 28/12/2026 (Tarefas 2 e 5), endereços novos (Tarefa 1), endereços antigos (Tarefa 2), contagem (Tarefa 4), sem o módulo nada muda (Tarefas 2 e 8). A seção Contratos mostra as telas de hoje (Tarefa 7). A tabela e a gaveta são do PR 2.
- **Nomes que se repetem entre as tarefas:** `SETTINGS_RAIL_GROUPS_2`, `temStronix2`, `filtrarTrilho`, `railCounts(setup, owners, dois)`, `aberto`, `only` e `semFreepass`.
