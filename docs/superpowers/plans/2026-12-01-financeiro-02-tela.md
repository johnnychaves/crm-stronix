# Financeiro da academia, PR 2: a tela Financeiro

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, gestor e consultor ganham o menu **Financeiro** (`/<academia>/financeiro`), com o cabeçalho dos painéis (pílula Consultor e botão Nova cobrança), a faixa de três números (A receber, Vencido, Entrou hoje) e três abas: **Cobrar** (a fila no estilo do Foco agora da Meta), **A receber** (os títulos em aberto do período, por dia) e **Caixa do dia** (o que entrou num dia, por forma e por pessoa).

**Depende de:** o PR 1 do mesmo projeto ("Dados e janelas") na `main`. Ele entrega, com estes nomes exatos (não reimplemente nada deles):

| Arquivo do PR 1 | O que este plano usa |
|---|---|
| `src/lib/financeiro/cobranca.js` | `itensDaFila(titulos, { hoje, contratosById })` → `[{ chave, leadId, contratoId, titulos, totalCentavos, maisAntigo, diasAtraso }]`, já na ordem (vencimento mais antigo, depois maior valor); `fraseDoItem(item)` → texto ("A parcela venceu há 21 dias, R$ 273,90."); `mensagemDeCobranca(item, { primeiroNome, planoNome })` → texto; `agruparPorVencimento(titulos, hoje)` → `[{ dia, rotulo, totalCentavos, titulos }]` ("Hoje, 01/12", "Amanhã, 02/12", depois a data); `caixaDoDia(titulosPagos)` → `{ totalCentavos, porForma, porPessoa, recebimentos }` |
| `src/modals/TrocarVencimentoModal.jsx` | `export function TrocarVencimentoModal({ db, lead, appUser, titulo, onClose, onDone })` |
| `src/modals/RenegociarModal.jsx` | `export function RenegociarModal({ db, lead, appUser, contrato, titulos, marcados, onClose, onDone })` |
| `src/modals/NovaCobrancaModal.jsx` | `export function NovaCobrancaModal({ db, lead, appUser, contratos, onClose, onDone })`; com `lead` null o primeiro campo busca o cliente |

E o que já existe hoje: `hojeEmBrasilia` (`src/lib/financeiro/titulos.js`), `stronizapHref`, `whatsappHref`, `contactOf` e `firstName` (`src/lib/guardian.js`), `ConversarMenu` (`src/components/profile/ConversarMenu.jsx`), `ReceberTitulosModal` e `CancelarTituloModal` (`src/modals/`), `useLeadTitulos` (`src/hooks/`), `FilterBar` e `OptionList` (`src/views/dashboard/DashFilterBar.jsx`), `ConsultoresControl` e `FilterButton` (`src/views/relatorios/RelatoriosToolbar.jsx`).

**Formas assumidas de `caixaDoDia` (conferir na Tarefa 0):** `porForma` é `[{ forma, totalCentavos }]` da maior para a menor, `porPessoa` é `[{ porId, porNome, totalCentavos }]` da maior para a menor (formato do plano do PR 1), `recebimentos` são os próprios títulos pagos, na ordem em que a lista deve aparecer, e `totalCentavos` soma `recebimento.valorCentavos`.

**Arquitetura:**
- **Endereço:** tela `financeiro` em `SCREENS` (trava `modulo: 'faltosos'`, sem trava de gestor, `subs` `cobrar`, `a-receber` e `caixa`, padrão `cobrar`). O professor não abre porque `financeiro` não está em `PROFESSOR_SCREENS`. Filtros na tabela `financeiro` do `screenParams.js`: `resp`, `periodo`, `de`, `ate` e `dia`.
- **Contas da tela, puras:** `src/lib/financeiro/telaFinanceiro.js` (novo): o período da aba A receber, o recorte por consultor, a ordem da fila com o Pular, os textos de cada título e os três números da faixa.
- **Leitura:** `src/hooks/useTitulosFinanceiro.js` (novo, quatro hooks: vencidas, abertos entre duas datas, pagos num dia, e o total em aberto por `getAggregateFromServer`) e `src/hooks/useLeadsPorId.js` (novo, no molde do `useGerencialLeads`). Tudo preso ao `listenersActive`. Nenhuma consulta nova pede índice: (status, vencimento) já existe no `firestore.indexes.json`, e `recebimento.data ==` usa o índice automático.
- **Tela:** `src/views/financeiro/` (nova pasta): `FinanceiroView.jsx` (a casca, que lê e repassa), `FaixaFinanceiro.jsx`, `CobrarAba.jsx`, `AReceberAba.jsx`, `PeriodoAReceber.jsx`, `MenuDaParcela.jsx`, `CaixaAba.jsx` (com o `CaixaResumo`, que a aba Cobrar usa compacto), `AcoesFinanceiro.jsx` (abre a janela certa com as parcelas do cliente) e `estilos.js`.
- **Uma mudança pequena fora da pasta:** o `ReceberTitulosModal` ganha a prop opcional `marcados`, para abrir com todas as vencidas do item marcadas (a spec pede isso no Receber do Agora).
- **Nenhuma regra do Firestore muda neste PR.**

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md`, seções "Decisões", "A tela", "Leitura" e "Erros". **Mockup:** opção C de `docs/superpowers/specs/mockups/2026-12-01-financeiro-contas-a-receber.html`.

**Ordem das tarefas:** 0 (base) → 1 (rota e menu) → 2 (contas da tela) → 3 (filtros no endereço) → 4 e 5 (leitura) → 6 (Receber com marcados) → 7 (Caixa e faixa) → 8 (Cobrar) → 9 (A receber) → 10 (a casca) → 11 (App.jsx) → 12 (CLAUDE.md) → 13 (verificação) → 14 (navegador).

---

## Decisões deste plano

1. **A janela da aba A receber começa hoje.** Hoje é só hoje; Esta semana (padrão) vai de hoje até domingo; Este mês, de hoje até o último dia do mês; Período é de/até livre, com no máximo 92 dias (contando os dois dias), e pode começar antes de hoje. As vencidas moram na aba Cobrar.
2. **Fora da aba A receber, a lista do período é a desta semana.** Ela dá o "vence esta semana" da fila vazia e, com a pílula Consultor escolhida, o número A receber.
3. **Com Consultor escolhido, os três números somam as listas lidas no navegador** (spec, "Cabeçalho"): A receber vira a soma da lista do período, e a linha de baixo diz qual ("12 parcelas, esta semana"); Vencido soma as vencidas; Entrou hoje soma os pagos de hoje. Sem filtro, A receber vem do `getAggregateFromServer`.
4. **Vencido sai sempre da lista das vencidas**, que já está inteira na tela (é a mesma consulta que a spec agrega). Só o A receber da academia usa a soma do servidor. Uma leitura a menos e o número fica ao vivo.
5. **O Agora fica parado** como na Meta: a tela guarda a chave do item, e só a troca a escolha na fila, o Pular ou o item sumir. Pular vale só nesta aba e só hoje (o estado guarda o dia).
6. **Ações do Agora:** Receber abre o `ReceberTitulosModal` com a vencida mais antiga como título, todas as vencidas do item marcadas (`marcados`) e todas as em aberto do mesmo contrato na lista; Trocar vencimento age na vencida mais antiga; Renegociar abre com as vencidas do item marcadas e só existe para item de contrato (a avulsa não tem contrato). As parcelas do cliente vêm do `useLeadTitulos`, lido só com a janela aberta.
7. **Depois de gravar** (o `onDone` de qualquer janela), a soma do A receber relê (`versao` + 1). As listas são ao vivo e se acertam sozinhas.
8. **O foco volta** ao elemento que abriu a janela; se ele saiu da tela (o item saiu da fila), vai ao painel da aba (`data-financeiro-painel`, `tabIndex={-1}`).
9. **A aba Cobrar é o endereço curto** (`/<academia>/financeiro`): trocar para ela manda sub null, como as Rotinas. Trocar de aba leva a query (o Consultor continua escolhido).
10. **Falha de leitura:** soma do servidor que falha mostra "—" no A receber; lista que falha mostra um aviso `role="alert"` acima das abas, e a parte dela fica em "Carregando…".

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/routes.js` | `FINANCEIRO_SUBS` e a tela `financeiro` em `SCREENS` |
| `src/lib/tenantSlug.js` | `financeiro` em `RESERVED_TENANT_SLUGS` |
| `src/lib/sidebarNav.js` | item `financeiro` |
| `src/lib/financeiro/telaFinanceiro.js` (novo) | contas puras da tela |
| `src/lib/screenParams.js` | tabela `financeiro` e o ajuste do intervalo |
| `src/hooks/useTitulosFinanceiro.js` (novo) | `useTitulosVencidos`, `useTitulosAbertosEntre`, `useTitulosPagosNoDia`, `useTotaisAReceber` |
| `src/hooks/useLeadsPorId.js` (novo) | os leads dos títulos, por id, em lotes de 30 |
| `src/modals/ReceberTitulosModal.jsx` | prop opcional `marcados` |
| `src/views/financeiro/*` (novos) | a tela |
| `src/App.jsx` | import, item do menu, título do cabeçalho e a tela |
| `CLAUDE.md` | seção "Financeiro da academia (tela)" |
| testes | `routes.test.js`, `sidebarNav.test.js`, `screenParams.test.js`, `professorShell.test.js`, `receberTitulos.behavior.test.js` (mudam); `telaFinanceiro.test.js`, `useTitulosFinanceiro.test.js`, `useLeadsPorId.test.js`, `financeiroCaixa.behavior.test.js`, `financeiroCobrar.behavior.test.js`, `financeiroAReceber.behavior.test.js`, `financeiroTela.behavior.test.js` (novos) |

---

### Tarefa 0: base

**Files:** nenhum.

- [ ] **Passo 1: branch a partir da `main` com o PR 1**

```bash
git fetch origin
git switch -c feat/financeiro-tela origin/main
npm ci
git status --short   # o package-lock.json não pode ter mudado
```

- [ ] **Passo 2: conferir o que vem do PR 1**

```bash
grep -n "export function itensDaFila\|export function fraseDoItem\|export function mensagemDeCobranca\|export function agruparPorVencimento\|export function caixaDoDia" src/lib/financeiro/cobranca.js
grep -n "export function TrocarVencimentoModal\|export function RenegociarModal\|export function NovaCobrancaModal" src/modals/*.jsx
```

Esperado: as oito linhas. Abra `caixaDoDia` e confira as formas de `porForma`, `porPessoa` e `recebimentos` contra a seção "Formas assumidas" do topo. Se diferirem, ajuste só o `CaixaResumo` e a `CaixaAba` (Tarefa 7) e os testes dela; não mexa no PR 1. Confira também que a `chave` do item de avulsa não colide com a de contrato.

- [ ] **Passo 3: linha de base**

Run: `npm run lint && npm test`
Expected: tudo verde antes de começar.

---

### Tarefa 1: rota, slug e menu

**Files:**
- Modify: `src/lib/routes.js` (perto de `RELATORIOS_SUBS` e dentro de `SCREENS`)
- Modify: `src/lib/tenantSlug.js` (`RESERVED_TENANT_SLUGS`)
- Modify: `src/lib/sidebarNav.js`
- Test: `src/lib/__tests__/routes.test.js`, `src/lib/__tests__/sidebarNav.test.js`

- [ ] **Passo 1: testes que falham em `routes.test.js`**

Na lista `TELAS` (linha ~18), acrescente `'financeiro'`. Na lista de `FIRST_LEVEL_SEGMENTS` (teste "primeiro segmento de cada tela"), acrescente `'financeiro'` em ordem alfabética (entre `'ficha'` e `'inicio'`). No teste "a tabela de sub-telas é congelada", troque a lista por `['settings', 'ficha', 'rotinas', 'relatorios', 'financeiro']`. No teste "nenhuma outra tela tem sub-tela nesta entrega", a lista esperada passa a ser:

```js
expect(comSub.sort()).toEqual(['consultorPerfil', 'ficha', 'financeiro', 'professorPerfil', 'professores', 'relatorios', 'rotinas', 'settings']);
```

E acrescente no fim do arquivo:

```js
describe('Financeiro no endereço', () => {
  const COM_MODULO = ['faltosos'];
  const gestor = { id: 'g', role: 'admin', tenantId: T, tenantModules: COM_MODULO };
  const consultor = { id: 'c', role: 'consultant', tenantId: T, tenantModules: COM_MODULO };
  const professor = { id: 'p', role: 'professor', professorId: 'p1', tenantId: T, tenantModules: COM_MODULO };

  it('lê a tela e as três abas, e a aba desconhecida abre a tela-mãe', () => {
    expect(parseAppPath(`/${T}/financeiro`)).toMatchObject({ screen: 'financeiro', sub: null, subUnknown: false });
    expect(parseAppPath(`/${T}/financeiro/a-receber`)).toMatchObject({ screen: 'financeiro', sub: 'a-receber' });
    expect(parseAppPath(`/${T}/financeiro/caixa`)).toMatchObject({ screen: 'financeiro', sub: 'caixa' });
    expect(parseAppPath(`/${T}/financeiro/cobrar`)).toMatchObject({ screen: 'financeiro', sub: 'cobrar' });
    expect(parseAppPath(`/${T}/financeiro/xyz`)).toMatchObject({ screen: 'financeiro', subUnknown: true });
  });

  it('monta os endereços, e a aba Cobrar é o endereço curto', () => {
    expect(hrefFor(T, 'financeiro')).toBe(`/${T}/financeiro`);
    expect(hrefFor(T, 'financeiro', { sub: null })).toBe(`/${T}/financeiro`);
    expect(hrefFor(T, 'financeiro', { sub: 'caixa' })).toBe(`/${T}/financeiro/caixa`);
    expect(SCREENS.financeiro).toMatchObject({ title: 'Financeiro', subPadrao: 'cobrar', modulo: 'faltosos' });
    expect(SCREENS.financeiro.gestor).toBeUndefined();
  });

  it('gestor e consultor abrem com o módulo; sem ele, ninguém; o professor nunca', () => {
    expect(canAccess('financeiro', gestor)).toBe(true);
    expect(canAccess('financeiro', consultor)).toBe(true);
    expect(canAccess('financeiro', { ...gestor, tenantModules: [] })).toBe(false);
    expect(canAccess('financeiro', professor)).toBe(false);
  });

  it('o título da aba é Financeiro · academia · STRONILEAD', () => {
    expect(documentTitle({ screen: 'financeiro', tenantName: 'STRONIX' })).toBe('Financeiro · STRONIX · STRONILEAD');
  });
});
```

Confira no topo do arquivo que `canAccess` e `documentTitle` estão no import de `../routes.js`; se não estiverem, acrescente.

- [ ] **Passo 2: testes que falham em `sidebarNav.test.js`**

Troque as constantes e o mapa:

```js
const DO_GESTOR = { inicio: false, overview: true, kanban: true, clientes: true, financeiro: false, dailyGoal: true, rotinas: true, leads: true, relatorios: true, suporte: true, professores: false, meuPerfil: false };
const DO_CONSULTOR = { ...DO_GESTOR, rotinas: false };
const DO_PROFESSOR = { inicio: true, overview: false, kanban: false, clientes: true, financeiro: false, dailyGoal: true, rotinas: false, leads: false, relatorios: false, suporte: false, professores: false, meuPerfil: true };
```

No objeto `TELAS`, acrescente `financeiro: ['financeiro'],`. No teste "Carreira é do gestor com o módulo…", as duas primeiras expectativas ganham `financeiro: true`:

```js
expect(sidebarNav({ ...gestor, tenantModules: COM_MODULO })).toEqual({ ...DO_GESTOR, inicio: true, professores: true, financeiro: true });
expect(sidebarNav({ ...consultor, tenantModules: COM_MODULO })).toEqual({ ...DO_CONSULTOR, inicio: true, meuPerfil: true, financeiro: true });
```

- [ ] **Passo 3: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/routes.test.js src/lib/__tests__/sidebarNav.test.js src/lib/__tests__/tenantSlug.test.js`
Expected: FAIL (`financeiro` não existe em `SCREENS`).

- [ ] **Passo 4: implementar**

Em `src/lib/routes.js`, logo depois de `RELATORIOS_SUBS`:

```js
// Abas da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber): a
// fila de cobrança, o que vence no período e o caixa de um dia. A aba Cobrar é
// o endereço curto /<academia>/financeiro: a FinanceiroView manda sub null
// para ela, como as Rotinas.
export const FINANCEIRO_SUBS = Object.freeze({
  cobrar: 'cobrar',
  'a-receber': 'a-receber',
  caixa: 'caixa',
});
```

Em `SCREENS`, logo depois de `clientes`:

```js
  // O Financeiro da academia, só com o Stronix 2.0. Gestor e consultor veem a
  // academia inteira; o professor não abre (não está em PROFESSOR_SCREENS).
  financeiro: tela(['financeiro'], 'Financeiro', { modulo: MODULES.FALTOSOS, subs: FINANCEIRO_SUBS, subPadrao: 'cobrar' }),
```

Em `src/lib/tenantSlug.js`, na terceira linha de `RESERVED_TENANT_SLUGS`, acrescente `'financeiro'` depois de `'inicio'`. Antes de reservar, confira que nenhuma academia usa esse id (no super console, a lista de academias). A palavra `financeiro` já aparece como subaba do super-admin (`/super-admin/financeiro`), que é segundo segmento e não colide.

Em `src/lib/sidebarNav.js`, no objeto devolvido, depois de `clientes`:

```js
    // O Financeiro só existe com o Stronix 2.0 (trava modulo), para quem vende.
    financeiro: tela('financeiro'),
```

- [ ] **Passo 5: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/routes.test.js src/lib/__tests__/sidebarNav.test.js src/lib/__tests__/tenantSlug.test.js src/lib/__tests__/acesso.test.js`
Expected: PASS.

- [ ] **Passo 6: commit**

```bash
git add src/lib/routes.js src/lib/tenantSlug.js src/lib/sidebarNav.js src/lib/__tests__/routes.test.js src/lib/__tests__/sidebarNav.test.js
git commit -m "feat: rota e item de menu do Financeiro

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 2: contas da tela (`telaFinanceiro.js`)

**Files:**
- Create: `src/lib/financeiro/telaFinanceiro.js`
- Test: `src/lib/__tests__/telaFinanceiro.test.js`

- [ ] **Passo 1: teste que falha**

```js
// As contas puras da tela Financeiro (spec 2026-12-01-financeiro-contas-a-
// receber, "A tela"): o período da aba A receber, o recorte por consultor, a
// fila com o Pular e os três números da faixa.
import { describe, it, expect } from 'vitest';
import {
  acaoDoTitulo, agoraDe, comPulados, descricaoDoItem, descricaoDoTitulo, doRecorte, donoDoTitulo,
  janelaAReceber, numerosDaFaixa, recusaDoIntervalo, somarDias,
} from '../financeiro/telaFinanceiro.js';

const HOJE = '2026-12-01'; // terça-feira
const contratosById = new Map([
  ['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }],
  ['k2', { id: 'k2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' }],
]);
const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 27390, vencimento: '2026-11-10' };
const t2 = { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: '5 de 10', valorCentavos: 12088, vencimento: '2026-11-15' };
const av = { id: 't3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6900, vencimento: '2026-11-20' };

describe('janelaAReceber', () => {
  it('Esta semana é o padrão e vai de hoje até domingo', () => {
    expect(janelaAReceber({}, HOJE)).toEqual({ tipo: 'semana', de: '2026-12-01', ate: '2026-12-06', rotulo: 'Esta semana' });
  });
  it('no domingo, a semana é só o dia', () => {
    expect(janelaAReceber({ periodo: 'semana' }, '2026-12-06')).toMatchObject({ de: '2026-12-06', ate: '2026-12-06' });
  });
  it('Hoje e Este mês começam hoje', () => {
    expect(janelaAReceber({ periodo: 'hoje' }, HOJE)).toMatchObject({ tipo: 'hoje', de: HOJE, ate: HOJE, rotulo: 'Hoje' });
    expect(janelaAReceber({ periodo: 'mes' }, '2026-02-10')).toMatchObject({ tipo: 'mes', de: '2026-02-10', ate: '2026-02-28', rotulo: 'Este mês' });
  });
  it('o intervalo que vale ganha do atalho; o que não vale cai no atalho', () => {
    expect(janelaAReceber({ periodo: 'hoje', de: '2026-11-20', ate: '2026-12-31' }, HOJE)).toEqual({ tipo: 'intervalo', de: '2026-11-20', ate: '2026-12-31', rotulo: '20/11 a 31/12' });
    expect(janelaAReceber({ periodo: 'hoje', de: '2026-12-31', ate: '2026-12-01' }, HOJE)).toMatchObject({ tipo: 'hoje' });
  });
});

describe('recusaDoIntervalo', () => {
  it('pede as duas datas, recusa data que não existe, fim antes do início e mais de 92 dias', () => {
    expect(recusaDoIntervalo('2026-12-01', '')).toBe('Escolha as duas datas.');
    expect(recusaDoIntervalo('2026-02-30', '2026-03-01')).toBe('Essa data não existe.');
    expect(recusaDoIntervalo('2026-12-10', '2026-12-01')).toBe('A data final vem antes da inicial.');
    expect(recusaDoIntervalo('2026-12-01', '2027-03-02')).toBeNull(); // 92 dias contando os dois
    expect(recusaDoIntervalo('2026-12-01', '2027-03-03')).toBe('O período vai até 92 dias.');
  });
});

describe('somarDias', () => {
  it('atravessa mês e ano', () => {
    expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('dono, recorte e textos do título', () => {
  it('o dono é o consultor do contrato, e na avulsa quem a criou', () => {
    expect(donoDoTitulo(t1, contratosById)).toEqual({ id: 'u1', nome: 'Ana Souza' });
    expect(donoDoTitulo(av, contratosById)).toEqual({ id: 'u1', nome: 'Ana Souza' });
    expect(donoDoTitulo({ ...t1, contratoId: 'sumiu' }, contratosById)).toEqual({ id: null, nome: null });
  });
  it('o recorte sem pessoa devolve tudo, com pessoa só os dela, e null segue null', () => {
    expect(doRecorte([t1, t2, av], [], contratosById)).toEqual([t1, t2, av]);
    expect(doRecorte([t1, t2, av], ['u1'], contratosById)).toEqual([t1, av]);
    expect(doRecorte([t1, t2, av], ['u2'], contratosById)).toEqual([t2]);
    expect(doRecorte(null, ['u1'], contratosById)).toBeNull();
  });
  it('descreve o título e o item', () => {
    expect(descricaoDoTitulo(t1, contratosById)).toBe('Clube+ Flow · 3 de 10');
    expect(descricaoDoTitulo(av, contratosById)).toBe('Reavaliação física (avulsa)');
    expect(descricaoDoItem({ contratoId: 'k1', titulos: [t1] }, contratosById)).toBe('Clube+ Flow · 3 de 10');
    expect(descricaoDoItem({ contratoId: 'k1', titulos: [t1, { ...t1, id: 'x' }] }, contratosById)).toBe('Clube+ Flow · 2 parcelas');
    expect(descricaoDoItem({ contratoId: null, titulos: [av, { ...av, id: 'y', descricao: 'Camiseta' }] }, contratosById)).toBe('Reavaliação física, Camiseta (avulsa)');
  });
  it('a ação de uma linha leva o título e marca só ele', () => {
    expect(acaoDoTitulo('trocar', av)).toEqual({ tipo: 'trocar', leadId: 'l3', contratoId: null, tituloId: 't3', marcados: ['t3'] });
  });
});

describe('fila com Pular', () => {
  const fila = [{ chave: 'a' }, { chave: 'b' }, { chave: 'c' }];
  it('o pulado vai para o fim, na ordem em que foi pulado', () => {
    expect(comPulados(fila, ['a']).map((i) => i.chave)).toEqual(['b', 'c', 'a']);
    expect(comPulados(fila, ['b', 'a']).map((i) => i.chave)).toEqual(['c', 'b', 'a']);
    expect(comPulados(fila, ['sumiu']).map((i) => i.chave)).toEqual(['a', 'b', 'c']);
  });
  it('o Agora é o escolhido enquanto existe, senão o primeiro', () => {
    expect(agoraDe(fila, 'b').chave).toBe('b');
    expect(agoraDe(fila, 'sumiu').chave).toBe('a');
    expect(agoraDe([], 'a')).toBeNull();
  });
});

describe('numerosDaFaixa', () => {
  const base = { totais: { centavos: 489205, qtd: 412 }, vencidas: [t1, t2, av], periodo: [t1], pagosHoje: [{ recebimento: { valorCentavos: 27390 } }], filtrado: false, rotuloPeriodo: 'Esta semana' };
  it('sem filtro, A receber vem da soma do servidor', () => {
    const [receber, vencido, hoje] = numerosDaFaixa(base);
    expect(receber).toMatchObject({ key: 'receber', label: 'A receber', valor: 'R$ 4.892,05', sub: '412 parcelas' });
    expect(vencido).toMatchObject({ label: 'Vencido', valor: 'R$ 463,78', sub: '3 clientes', tom: 'ruim' });
    expect(hoje).toMatchObject({ label: 'Entrou hoje', valor: 'R$ 273,90', sub: '1 recebimento', tom: 'bom' });
  });
  it('com filtro, A receber soma a lista do período e diz qual', () => {
    expect(numerosDaFaixa({ ...base, filtrado: true })[0]).toMatchObject({ valor: 'R$ 273,90', sub: '1 parcela, esta semana' });
  });
  it('carregando mostra reticências; soma que falhou mostra traço', () => {
    expect(numerosDaFaixa({ ...base, totais: null })[0].valor).toBe('…');
    expect(numerosDaFaixa({ ...base, totais: { erro: true } })[0]).toMatchObject({ valor: '—', sub: 'Não deu para somar agora' });
    expect(numerosDaFaixa({ ...base, vencidas: null })[1].valor).toBe('…');
    expect(numerosDaFaixa({ ...base, vencidas: [] })[1]).toMatchObject({ valor: 'R$ 0,00', sub: 'Nada vencido', tom: null });
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/telaFinanceiro.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar**

```js
// src/lib/financeiro/telaFinanceiro.js
// As contas da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber,
// "A tela"): o período da aba A receber, o recorte por consultor, a ordem da
// fila com o Pular, os textos de cada título e os três números da faixa.
// Puro: só importa ../format.js, que não importa nada. As datas são texto
// AAAA-MM-DD do calendário de Brasília (hojeEmBrasilia), e a conta entre dias
// é feita em UTC sobre o texto, para o horário de verão não mexer nela.
import { fmtBRL } from '../format.js';

const DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const DIA_MS = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const utc = (dia) => {
  const [y, m, d] = dia.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  return new Date(t).getUTCDate() === d ? t : NaN;
};
const doUtc = (t) => {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

export const diaValido = (s) => typeof s === 'string' && DIA_RE.test(s) && Number.isFinite(utc(s));
export const somarDias = (dia, n) => doUtc(utc(dia) + n * DIA_MS);
export const ddmm = (dia) => (diaValido(dia) ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '');
export const ddmmaaaa = (dia) => (diaValido(dia) ? `${ddmm(dia)}/${dia.slice(0, 4)}` : '');
export const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// ---- O período da aba A receber ----

export const PERIODOS_A_RECEBER = Object.freeze(['hoje', 'semana', 'mes']);
export const PERIODO_PADRAO = 'semana';
export const MAX_DIAS_INTERVALO = 92;
const ROTULO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês' });

// Motivo da recusa do intervalo livre, ou null quando ele vale. O endereço
// (screenParams) e o balão do Período usam a mesma regra.
export function recusaDoIntervalo(de, ate) {
  if (!de || !ate) return 'Escolha as duas datas.';
  if (!diaValido(de) || !diaValido(ate)) return 'Essa data não existe.';
  if (ate < de) return 'A data final vem antes da inicial.';
  if ((utc(ate) - utc(de)) / DIA_MS + 1 > MAX_DIAS_INTERVALO) return `O período vai até ${MAX_DIAS_INTERVALO} dias.`;
  return null;
}

// A semana vai de segunda a domingo; o domingo dela.
const domingoDe = (dia) => somarDias(dia, (7 - new Date(utc(dia)).getUTCDay()) % 7);
const fimDoMes = (dia) => doUtc(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)), 0));

// A janela de vencimento da aba. Os atalhos começam hoje (as vencidas moram na
// aba Cobrar); o intervalo que vale ganha do atalho.
export function janelaAReceber({ periodo = null, de = null, ate = null } = {}, hoje) {
  if (recusaDoIntervalo(de, ate) === null) return { tipo: 'intervalo', de, ate, rotulo: `${ddmm(de)} a ${ddmm(ate)}` };
  const p = PERIODOS_A_RECEBER.includes(periodo) ? periodo : PERIODO_PADRAO;
  const fim = p === 'hoje' ? hoje : (p === 'semana' ? domingoDe(hoje) : fimDoMes(hoje));
  return { tipo: p, de: hoje, ate: fim, rotulo: ROTULO[p] };
}

// ---- Dono, recorte e textos ----

// Quem vendeu: o consultor do contrato e, na avulsa, quem a criou (spec, "Cabeçalho").
export function donoDoTitulo(titulo, contratosById) {
  if (!titulo?.contratoId) return { id: titulo?.criadoPorId ?? null, nome: titulo?.criadoPorNome ?? null };
  const c = contratosById?.get(titulo.contratoId);
  return { id: c?.consultantId ?? null, nome: c?.consultantName ?? null };
}

// Os títulos da pílula Consultor. Sem pessoa escolhida, todos; null (carregando) segue null.
export function doRecorte(titulos, resp, contratosById) {
  if (titulos == null) return null;
  if (!resp?.length) return titulos;
  return titulos.filter((t) => resp.includes(donoDoTitulo(t, contratosById).id));
}

export function descricaoDoTitulo(t, contratosById) {
  if (!t?.contratoId) return `${t?.descricao || 'Cobrança'} (avulsa)`;
  return `${contratosById?.get(t.contratoId)?.planName || 'Contrato'} · ${t.rotulo}`;
}

export function descricaoDoItem(item, contratosById) {
  const lista = item?.titulos || [];
  if (!item?.contratoId) return `${lista.map((t) => t.descricao).filter(Boolean).join(', ') || 'Cobrança'} (avulsa)`;
  const plano = contratosById?.get(item.contratoId)?.planName || 'Contrato';
  return `${plano} · ${lista.length === 1 ? lista[0].rotulo : plural(lista.length, 'parcela', 'parcelas')}`;
}

// A ação aberta a partir de uma linha de título (A receber e o menu ⋯).
export const acaoDoTitulo = (tipo, t) => ({ tipo, leadId: t.leadId, contratoId: t.contratoId ?? null, tituloId: t.id, marcados: [t.id] });

// A vencida mais antiga do item, que o Receber e o Trocar vencimento usam.
export const primeiroDoItem = (item) => [...(item?.titulos || [])]
  .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || (a.ordem ?? 0) - (b.ordem ?? 0))[0] || null;

// ---- A fila ----

// O item pulado vai para o fim, na ordem em que foi pulado.
export function comPulados(itens, pulados) {
  const pulou = new Set(pulados || []);
  const fim = [...pulou].map((c) => itens.find((i) => i.chave === c)).filter(Boolean);
  return [...itens.filter((i) => !pulou.has(i.chave)), ...fim];
}

// O Agora fica parado: é o escolhido enquanto ele existe; senão, o primeiro.
export const agoraDe = (itens, chave) => (itens.length ? itens.find((i) => i.chave === chave) || itens[0] : null);

// ---- A faixa ----

const soma = (lista, valor) => (lista || []).reduce((s, t) => s + (Number(valor(t)) || 0), 0);
const CARREGANDO = Object.freeze({ valor: '…', sub: '', tom: null });

// Os três números. `totais` é o do useTotaisAReceber (null carregando,
// { erro: true } na falha). Com o Consultor escolhido (`filtrado`), o A
// receber soma a lista do período, porque a soma do servidor não sabe o dono
// do contrato.
export function numerosDaFaixa({ totais, vencidas, periodo, pagosHoje, filtrado, rotuloPeriodo }) {
  let receber = CARREGANDO;
  if (filtrado) {
    if (periodo) receber = { valor: brl(soma(periodo, (t) => t.valorCentavos)), sub: `${plural(periodo.length, 'parcela', 'parcelas')}, ${String(rotuloPeriodo).toLowerCase()}`, tom: null };
  } else if (totais?.erro) {
    receber = { valor: '—', sub: 'Não deu para somar agora', tom: null };
  } else if (totais) {
    receber = { valor: brl(totais.centavos), sub: plural(totais.qtd, 'parcela', 'parcelas'), tom: null };
  }
  const clientes = new Set((vencidas || []).map((t) => t.leadId)).size;
  const vencido = vencidas
    ? { valor: brl(soma(vencidas, (t) => t.valorCentavos)), sub: vencidas.length ? plural(clientes, 'cliente', 'clientes') : 'Nada vencido', tom: vencidas.length ? 'ruim' : null }
    : CARREGANDO;
  const hoje = pagosHoje
    ? { valor: brl(soma(pagosHoje, (t) => t.recebimento?.valorCentavos)), sub: plural(pagosHoje.length, 'recebimento', 'recebimentos'), tom: pagosHoje.length ? 'bom' : null }
    : CARREGANDO;
  return [
    { key: 'receber', label: 'A receber', ...receber },
    { key: 'vencido', label: 'Vencido', ...vencido },
    { key: 'hoje', label: 'Entrou hoje', ...hoje },
  ];
}
```

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/telaFinanceiro.test.js`
Expected: PASS. Se o `fmtBRL` escrever "R$" com espaço inseparável, troque nos testes o espaço pelo mesmo caractere (o `financeiroAcoes.behavior.test.js` já compara `'R$ 150,00'` com espaço comum, então deve passar como está).

- [ ] **Passo 5: commit**

```bash
git add src/lib/financeiro/telaFinanceiro.js src/lib/__tests__/telaFinanceiro.test.js
git commit -m "feat: contas da tela Financeiro (período, recorte, fila e faixa)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 3: filtros no endereço (`screenParams.js`)

**Files:**
- Modify: `src/lib/screenParams.js` (imports, parâmetros novos perto de `abaComissoes`, `TABELA`, `AJUSTES`)
- Test: `src/lib/__tests__/screenParams.test.js`

- [ ] **Passo 1: teste que falha**

No teste dos nomes (linha ~27), acrescente:

```js
    expect(SCREEN_PARAM_NAMES.financeiro).toEqual(['resp', 'periodo', 'de', 'ate', 'dia']);
```

E no fim do arquivo:

```js
describe('Financeiro', () => {
  const ctx = { users, podeResp: true, respPadrao: [], hoje: '2026-12-01' };
  const ler = (q) => readScreenParams('financeiro', q, ctx);

  it('sem nada no endereço: equipe toda, esta semana e o caixa de hoje', () => {
    expect(ler('')).toEqual({ resp: [], periodoAReceber: 'semana', de: null, ate: null, diaCaixa: '2026-12-01' });
  });

  it('lê consultor, atalho e dia passado; ignora dia futuro e atalho desconhecido', () => {
    expect(ler('?resp=u2&periodo=mes&dia=2026-11-30')).toMatchObject({ resp: ['u2'], periodoAReceber: 'mes', diaCaixa: '2026-11-30' });
    expect(ler('?periodo=ontem&dia=2026-12-05')).toMatchObject({ periodoAReceber: 'semana', diaCaixa: '2026-12-01' });
    expect(ler('?dia=2026-02-30').diaCaixa).toBe('2026-12-01');
  });

  it('o intervalo que vale fica; o torto cai inteiro', () => {
    expect(ler('?de=2026-12-01&ate=2026-12-31')).toMatchObject({ de: '2026-12-01', ate: '2026-12-31' });
    expect(ler('?de=2026-12-01&ate=2027-04-01')).toMatchObject({ de: null, ate: null });
    expect(ler('?de=2026-12-10&ate=2026-12-01')).toMatchObject({ de: null, ate: null });
    expect(ler('?de=2026-12-10')).toMatchObject({ de: null, ate: null });
  });

  it('escreve só o que não é padrão, na ordem da tabela', () => {
    const q = (v) => screenParamsQuery('financeiro', { resp: [], periodoAReceber: 'semana', de: null, ate: null, diaCaixa: '2026-12-01', ...v }, ctx);
    expect(q({})).toBe('');
    expect(q({ resp: ['u1'], periodoAReceber: 'mes' })).toBe('?resp=u1&periodo=mes');
    expect(q({ periodoAReceber: 'hoje', de: '2026-12-01', ate: '2026-12-31' })).toBe('?de=2026-12-01&ate=2026-12-31');
    expect(q({ diaCaixa: '2026-11-30' })).toBe('?dia=2026-11-30');
    expect(q({ diaCaixa: '2026-12-02' })).toBe('');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/screenParams.test.js`
Expected: FAIL (`SCREEN_PARAM_NAMES.financeiro` é `undefined`).

- [ ] **Passo 3: implementar**

No topo de `src/lib/screenParams.js`, junto dos imports:

```js
import { PERIODOS_A_RECEBER, PERIODO_PADRAO, diaValido, recusaDoIntervalo } from './financeiro/telaFinanceiro.js';
```

Logo antes de `const TABELA = {`:

```js
// Financeiro (spec 2026-12-01-financeiro-contas-a-receber). O `resp` é o de
// sempre, com a equipe toda como padrão para todos os papéis (a tela manda
// podeResp e respPadrao vazio). O período da aba A receber é um atalho
// (`periodo`, Esta semana é o padrão e não se escreve) ou o intervalo livre
// (`de` e `ate`, até 92 dias), que ganha do atalho. O dia do Caixa (`dia`)
// nunca passa de hoje (ctx.hoje), e hoje é o padrão. As regras do período são
// as de telaFinanceiro.js, as mesmas do balão.
const intervaloFinanceiro = (ja) => recusaDoIntervalo(ja?.de, ja?.ate) === null;
const periodoAReceber = param(
  'periodoAReceber',
  (raw) => (PERIODOS_A_RECEBER.includes(raw) ? raw : PERIODO_PADRAO),
  (v, ctx, ja) => (PERIODOS_A_RECEBER.includes(v) && v !== PERIODO_PADRAO && !intervaloFinanceiro(ja) ? v : null),
);
// A leitura guarda o valor cru: quem decide se o par vale é o ajuste.
const dataDoFinanceiro = (campo) => param(campo, (raw) => raw, (v, ctx, ja) => (intervaloFinanceiro(ja) ? v : null));
const diaDoCaixa = param(
  'diaCaixa',
  (raw, ctx) => (diaValido(raw) && ctx.hoje && raw < ctx.hoje ? raw : (ctx.hoje || null)),
  (v, ctx) => (diaValido(v) && ctx.hoje && v < ctx.hoje ? v : null),
);
function ajustaFinanceiro(valores) {
  return intervaloFinanceiro(valores) ? valores : { ...valores, de: null, ate: null };
}
```

Na `TABELA`, depois de `relatorios`:

```js
  financeiro: {
    resp,
    periodo: periodoAReceber,
    de: dataDoFinanceiro('de'),
    ate: dataDoFinanceiro('ate'),
    dia: diaDoCaixa,
  },
```

E em `AJUSTES`:

```js
const AJUSTES = Object.freeze({ aulas: ajustaPeriodo, visitas: ajustaPeriodo, relatorios: ajustaPeriodoDoPainel, financeiro: ajustaFinanceiro });
```

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/screenParams.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js`
Expected: PASS.

- [ ] **Passo 5: commit**

```bash
git add src/lib/screenParams.js src/lib/__tests__/screenParams.test.js
git commit -m "feat: filtros do Financeiro no endereço

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 4: leitura dos títulos (`useTitulosFinanceiro.js`)

**Files:**
- Create: `src/hooks/useTitulosFinanceiro.js`
- Test: `src/lib/__tests__/useTitulosFinanceiro.test.js`

- [ ] **Passo 1: teste que falha**

```js
// @vitest-environment jsdom
// A leitura da tela Financeiro (spec 2026-12-01, "Leitura"): as vencidas, os
// abertos de uma janela e os pagos de um dia, ao vivo, e a soma do que está em
// aberto pelo getAggregateFromServer. Nada é lido com o portão fechado, a
// resposta de uma janela antiga não aparece na nova e a falha é dita.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const { listeners, agg } = vi.hoisted(() => ({ listeners: [], agg: { fn: null } }));
vi.mock('../firebase.js', () => ({ appId: 'acad', TITULOS_PATH: 'stronix_titulos' }));
vi.mock('firebase/firestore', () => ({
  collection: (db, ...path) => ({ path: path.join('/') }),
  where: (field, op, value) => ({ field, op, value }),
  query: (ref, ...wheres) => ({ ref, wheres }),
  onSnapshot: (q, next, err) => { const unsub = vi.fn(); listeners.push({ q, next, err, unsub }); return unsub; },
  sum: (campo) => ({ sum: campo }),
  count: () => ({ count: true }),
  getAggregateFromServer: (...args) => agg.fn(...args),
}));

const { useTitulosVencidos, useTitulosAbertosEntre, useTitulosPagosNoDia, useTotaisAReceber } = await import('../../hooks/useTitulosFinanceiro.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const db = {};
let root = null;
let result = null;
const Probe = ({ hook, props }) => { result = hook(props); return null; };
async function montar(hook, props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(Probe, { hook, props })); });
}
const renderizar = (hook, props) => act(async () => { root.render(h(Probe, { hook, props })); });
const snap = (docs) => ({ docs: docs.map((d) => ({ id: d.id, data: () => ({ ...d, id: undefined }) })) });
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; result = null; listeners.length = 0; agg.fn = null;
  document.body.innerHTML = '';
});

describe('listas ao vivo', () => {
  it('as vencidas são as em aberto com vencimento antes de hoje', async () => {
    await montar(useTitulosVencidos, { db, hoje: '2026-12-01', active: true });
    expect(listeners).toHaveLength(1);
    expect(listeners[0].q.ref.path).toBe('artifacts/acad/public/data/stronix_titulos');
    expect(listeners[0].q.wheres).toEqual([
      { field: 'status', op: '==', value: 'aberto' },
      { field: 'vencimento', op: '<', value: '2026-12-01' },
    ]);
    expect(result).toEqual({ titulos: null, erro: false });
    await act(async () => { listeners[0].next(snap([{ id: 't1', valorCentavos: 100 }])); });
    expect(result.titulos).toEqual([{ id: 't1', valorCentavos: 100 }]);
  });

  it('com o portão fechado não assina', async () => {
    await montar(useTitulosVencidos, { db, hoje: '2026-12-01', active: false });
    expect(listeners).toHaveLength(0);
    expect(result).toEqual({ titulos: null, erro: false });
  });

  it('a janela nova não mostra a resposta da antiga', async () => {
    await montar(useTitulosAbertosEntre, { db, de: '2026-12-01', ate: '2026-12-06', active: true });
    expect(listeners[0].q.wheres).toEqual([
      { field: 'status', op: '==', value: 'aberto' },
      { field: 'vencimento', op: '>=', value: '2026-12-01' },
      { field: 'vencimento', op: '<=', value: '2026-12-06' },
    ]);
    await act(async () => { listeners[0].next(snap([{ id: 'a' }])); });
    await renderizar(useTitulosAbertosEntre, { db, de: '2026-12-01', ate: '2026-12-31', active: true });
    expect(listeners[0].unsub).toHaveBeenCalled();
    expect(result.titulos).toBeNull();
  });

  it('os pagos do dia são lidos pela data do recebimento, e a falha é dita', async () => {
    await montar(useTitulosPagosNoDia, { db, dia: '2026-11-30', active: true });
    expect(listeners[0].q.wheres).toEqual([{ field: 'recebimento.data', op: '==', value: '2026-11-30' }]);
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => { listeners[0].err(new Error('negado')); });
    expect(result).toEqual({ titulos: null, erro: true });
    erro.mockRestore();
  });
});

describe('soma do que está em aberto', () => {
  it('pede soma e contagem das em aberto e relê a cada versão', async () => {
    agg.fn = vi.fn(async () => ({ data: () => ({ centavos: 489205, qtd: 412 }) }));
    await montar(useTotaisAReceber, { db, active: true, versao: 0 });
    expect(agg.fn).toHaveBeenCalledTimes(1);
    const [q, spec] = agg.fn.mock.calls[0];
    expect(q.wheres).toEqual([{ field: 'status', op: '==', value: 'aberto' }]);
    expect(spec).toEqual({ centavos: { sum: 'valorCentavos' }, qtd: { count: true } });
    expect(result).toEqual({ centavos: 489205, qtd: 412 });
    await renderizar(useTotaisAReceber, { db, active: true, versao: 1 });
    expect(agg.fn).toHaveBeenCalledTimes(2);
  });

  it('com o portão fechado não pede; a falha vira { erro: true }', async () => {
    agg.fn = vi.fn(async () => { throw new Error('fora'); });
    await montar(useTotaisAReceber, { db, active: false, versao: 0 });
    expect(agg.fn).not.toHaveBeenCalled();
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderizar(useTotaisAReceber, { db, active: true, versao: 0 });
    expect(result).toEqual({ erro: true });
    erro.mockRestore();
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/useTitulosFinanceiro.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar**

```js
// src/hooks/useTitulosFinanceiro.js
// A leitura da tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber,
// "Leitura"). Três listas ao vivo (as vencidas, as em aberto de uma janela e
// as pagas num dia) e a soma do que está em aberto, pelo
// getAggregateFromServer. As vencidas e a janela usam o índice (status,
// vencimento), que já existe; o dia usa o índice automático de campo único.
// `active` é o portão de ociosidade do App: com ele fechado, nada é lido.
import { useEffect, useState } from 'react';
import { collection, count, getAggregateFromServer, onSnapshot, query, sum, where } from 'firebase/firestore';
import { appId, TITULOS_PATH } from '../lib/firebase.js';

const col = (db) => collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH);

// Uma assinatura por consulta, descrita por [campo, operador, valor]. O estado
// guarda a chave da consulta, para a troca de janela não mostrar a lista de
// antes. Devolve { titulos, erro }: titulos é null enquanto carrega e na falha.
function useAoVivo(db, wheres, active) {
  const chave = wheres ? JSON.stringify(wheres) : null;
  const [estado, setEstado] = useState({ chave: null, titulos: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const q = query(col(db), ...JSON.parse(chave).map(([f, op, v]) => where(f, op, v)));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, titulos: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: false }),
      (e) => { console.error('financeiro: leitura dos títulos', e); setEstado({ chave, titulos: null, erro: true }); },
    );
  }, [db, chave, active]);
  return estado.chave === chave ? { titulos: estado.titulos, erro: estado.erro } : { titulos: null, erro: false };
}

export const useTitulosVencidos = ({ db, hoje, active = true }) =>
  useAoVivo(db, hoje ? [['status', '==', 'aberto'], ['vencimento', '<', hoje]] : null, active);

export const useTitulosAbertosEntre = ({ db, de, ate, active = true }) =>
  useAoVivo(db, de && ate ? [['status', '==', 'aberto'], ['vencimento', '>=', de], ['vencimento', '<=', ate]] : null, active);

// O título desfeito volta a aberto e perde o recebimento, então sai daqui sozinho.
export const useTitulosPagosNoDia = ({ db, dia, active = true }) =>
  useAoVivo(db, dia ? [['recebimento.data', '==', dia]] : null, active);

// A soma e a contagem de tudo o que está em aberto na academia. Relê a cada
// `versao` (a tela soma 1 a cada gravação) e a cada volta do portão. Devolve
// null enquanto a primeira resposta não chega, { erro: true } na falha e
// { centavos, qtd } no resto.
export function useTotaisAReceber({ db, active = true, versao = 0 }) {
  const [estado, setEstado] = useState(null);
  useEffect(() => {
    if (!db || !active) return undefined;
    let vivo = true;
    getAggregateFromServer(query(col(db), where('status', '==', 'aberto')), { centavos: sum('valorCentavos'), qtd: count() })
      .then((snap) => { if (vivo) setEstado(snap.data()); })
      .catch((e) => { console.error('financeiro: soma do que está em aberto', e); if (vivo) setEstado({ erro: true }); });
    return () => { vivo = false; };
  }, [db, active, versao]);
  return estado;
}
```

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/useTitulosFinanceiro.test.js && npx eslint src/hooks/useTitulosFinanceiro.js`
Expected: PASS e lint limpo.

- [ ] **Passo 5: commit**

```bash
git add src/hooks/useTitulosFinanceiro.js src/lib/__tests__/useTitulosFinanceiro.test.js
git commit -m "feat: leitura dos títulos e soma do que está em aberto

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 5: os leads dos títulos (`useLeadsPorId.js`)

**Files:**
- Create: `src/hooks/useLeadsPorId.js`
- Test: `src/lib/__tests__/useLeadsPorId.test.js`

- [ ] **Passo 1: teste que falha**

```js
// @vitest-environment jsdom
// Os leads dos títulos da tela Financeiro, por id, em lotes de 30 e uma vez
// por id na sessão (a mesma memória do Gerencial), no molde do
// useGerencialLeads. Lote que falha volta a ser pedido na próxima mudança.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';

const s = vi.hoisted(() => ({ serverDocs: null, sessao: new Map() }));
vi.mock('../firebase.js', () => ({ appId: 'acad', LEADS_PATH: 'stronix_leads' }));
vi.mock('../../hooks/monthSources.js', () => ({
  colRef: (db, path) => ({ path }),
  serverDocs: (...a) => s.serverDocs(...a),
  leadsPorIdDaSessao: s.sessao,
}));
vi.mock('firebase/firestore', () => ({
  query: (ref, ...wheres) => ({ ref, wheres }),
  where: (field, op, value) => ({ field, op, value }),
  documentId: () => '__id__',
}));
vi.mock('../leads.js', () => ({ normalizeLeadDoc: (d) => ({ id: d.id, ...d.data() }) }));

const { useLeadsPorId } = await import('../../hooks/useLeadsPorId.js');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;
let result = null;
const Probe = (props) => { result = useLeadsPorId(props); return null; };
const render = (props) => act(async () => { root.render(h(Probe, props)); });
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const resposta = (ids) => ids.map((id) => ({ id, data: () => ({ name: `Nome ${id}` }) }));
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; result = null; s.sessao.clear();
  document.body.innerHTML = '';
});

describe('useLeadsPorId', () => {
  it('pede em lotes de 30, guarda na sessão e não pede de novo', async () => {
    s.serverDocs = vi.fn(async (q) => resposta(q.wheres[0].value));
    root = createRoot(document.body.appendChild(document.createElement('div')));
    const ids = Array.from({ length: 35 }, (_, i) => `l${i}`);
    await render({ db: {}, ids, enabled: true });
    await esperar();
    expect(s.serverDocs).toHaveBeenCalledTimes(2);
    expect(s.serverDocs.mock.calls[0][0].wheres[0]).toMatchObject({ field: '__id__', op: 'in' });
    expect(result.get('l0')).toEqual({ id: 'l0', name: 'Nome l0' });
    expect(s.sessao.get('acad').size).toBe(35);
    await render({ db: {}, ids: [...ids].reverse(), enabled: true });
    await esperar();
    expect(s.serverDocs).toHaveBeenCalledTimes(2);
  });

  it('sem o portão aberto não pede nada', async () => {
    s.serverDocs = vi.fn(async () => []);
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await render({ db: {}, ids: ['l1'], enabled: false });
    expect(s.serverDocs).not.toHaveBeenCalled();
  });

  it('o lote que falhou volta a ser pedido', async () => {
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {});
    s.serverDocs = vi.fn(async () => { throw new Error('fora'); });
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await render({ db: {}, ids: ['l1'], enabled: true });
    await esperar();
    s.serverDocs = vi.fn(async (q) => resposta(q.wheres[0].value));
    await render({ db: {}, ids: ['l1', 'l2'], enabled: true });
    await esperar();
    expect(s.serverDocs.mock.calls[0][0].wheres[0].value).toEqual(['l1', 'l2']);
    expect(result.get('l1').name).toBe('Nome l1');
    erro.mockRestore();
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/useLeadsPorId.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar**

```js
// src/hooks/useLeadsPorId.js
// Os leads dos títulos da tela Financeiro (o nome e o telefone moram no lead,
// não no título), por id, em lotes de 30 e uma vez por id na sessão do
// navegador (leadsPorIdDaSessao, a mesma memória do Gerencial e do
// Operacional). Resposta que veio do cache do aparelho não entra na memória
// (serverDocs recusa), e o lote que falhou volta a ser pedido na próxima
// mudança da lista. Devolve um Map de id para lead.
import { useEffect, useRef, useState } from 'react';
import { documentId, query, where } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { normalizeLeadDoc } from '../lib/leads.js';
import { chunk } from '../lib/operacional/queries.js';
import { colRef, serverDocs, leadsPorIdDaSessao } from './monthSources.js';

export function useLeadsPorId({ db, ids, enabled = true }) {
  const [seed] = useState(() => new Map(leadsPorIdDaSessao.get(appId)));
  const [fetched, setFetched] = useState(seed);
  const askedRef = useRef(new Set());
  // Texto em ordem, para a lista nova a cada render não refazer o effect.
  const texto = [...new Set((ids || []).filter(Boolean))].sort().join(',');

  useEffect(() => {
    if (!db || !enabled || !texto) return undefined;
    const tenant = appId;
    const novos = texto.split(',').filter((id) => !seed.has(id) && !askedRef.current.has(id));
    if (!novos.length) return undefined;
    novos.forEach((id) => askedRef.current.add(id));
    chunk(novos).forEach((part) => {
      serverDocs(query(colRef(db, LEADS_PATH), where(documentId(), 'in', part)))
        .then((snapDocs) => {
          const docs = snapDocs.map(normalizeLeadDoc);
          if (!leadsPorIdDaSessao.has(tenant)) leadsPorIdDaSessao.set(tenant, new Map());
          docs.forEach((l) => leadsPorIdDaSessao.get(tenant).set(l.id, l));
          setFetched((prev) => {
            const next = new Map(prev);
            docs.forEach((l) => next.set(l.id, l));
            return next;
          });
        })
        .catch((e) => {
          part.forEach((id) => askedRef.current.delete(id));
          console.error('financeiro: leads dos títulos', e);
        });
    });
    return undefined;
  }, [db, enabled, texto, seed]);

  return fetched;
}
```

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/useLeadsPorId.test.js && npx eslint src/hooks/useLeadsPorId.js`
Expected: PASS e lint limpo.

- [ ] **Passo 5: commit**

```bash
git add src/hooks/useLeadsPorId.js src/lib/__tests__/useLeadsPorId.test.js
git commit -m "feat: leads dos títulos por id, com memória da sessão

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 6: Receber com mais de um título marcado

**Files:**
- Modify: `src/modals/ReceberTitulosModal.jsx` (assinatura, linha 67, e o `useState` de `sel`, linha 76)
- Test: `src/lib/__tests__/receberTitulos.behavior.test.js`

- [ ] **Passo 1: teste que falha**

No `montar` do teste, aceite `marcados`:

```js
async function montar({ titulo = T4, titulos = TODOS, contrato = { planName: 'Clube+ Flow', parcelasRegra: 10 }, marcados } = {}) {
```

e passe `marcados` nas props do `ReceberTitulosModal`. Depois, no `describe('Receber títulos: a lista', …)`:

```js
  it('abre com os títulos de `marcados` marcados, e o valor soma os dois', async () => {
    await montar({ titulo: T3, marcados: ['t3', 't4'] });
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 4 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Parcela 5 de 10').getAttribute('aria-checked')).toBe('false');
    expect(campo('Valor a receber').value).toBe('547,80');
  });

  it('id de `marcados` fora da lista é ignorado', async () => {
    await montar({ titulo: T3, marcados: ['t3', 'sumiu'] });
    expect(caixa('Parcela 3 de 10').getAttribute('aria-checked')).toBe('true');
    expect(campo('Valor a receber').value).toBe('273,90');
  });
```

O rótulo do campo de valor é "Valor a receber", o mesmo que os outros testes do arquivo usam.

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/receberTitulos.behavior.test.js`
Expected: FAIL (só o T3 marcado).

- [ ] **Passo 3: implementar**

Na assinatura:

```js
export function ReceberTitulosModal({ db, lead, appUser, titulo, titulos, contrato, marcados = null, onClose, onDone, agora = null }) {
```

E no estado da seleção:

```js
  // `marcados` abre com mais de um título marcado (as vencidas do item da fila
  // de cobrança); o id que não está na lista fica de fora.
  const [sel, setSel] = useState(() => {
    const ids = (marcados || []).filter((id) => lista.some((t) => t.id === id));
    return ids.length ? ids : [titulo.id];
  });
```

O `lista` é calculado antes do `useState`, no `useMemo` da linha 71, então o inicializador o enxerga.

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/receberTitulos.behavior.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js`
Expected: PASS.

- [ ] **Passo 5: commit**

```bash
git add src/modals/ReceberTitulosModal.jsx src/lib/__tests__/receberTitulos.behavior.test.js
git commit -m "feat: Receber abre com vários títulos marcados

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 7: estilos, faixa e Caixa do dia

**Files:**
- Create: `src/views/financeiro/estilos.js`, `src/views/financeiro/FaixaFinanceiro.jsx`, `src/views/financeiro/CaixaAba.jsx`
- Test: `src/lib/__tests__/financeiroCaixa.behavior.test.js`

- [ ] **Passo 1: teste que falha**

```js
// @vitest-environment jsdom
// A aba Caixa do dia (spec 2026-12-01, "Aba Caixa do dia"): a barra e as
// linhas por forma, o total, quanto cada pessoa recebeu e a lista dos
// recebimentos, com o dia nas setas, que nunca passam de hoje.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { caixaDoDia } from '../financeiro/cobranca.js';
import { CaixaAba } from '../../views/financeiro/CaixaAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const HOJE = '2026-12-01';
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const contratosById = new Map([['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }]]);
const leadsById = new Map([['l1', { id: 'l1', name: 'Carla Menezes' }], ['l2', { id: 'l2', name: 'Diego Ramos' }]]);
const p1 = { id: 'p1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', status: 'pago', valorCentavos: 27390, recebimento: { valorCentavos: 27390, forma: 'Pix', data: HOJE, porNome: 'Ana Souza', registradoEm: new Date(Date.UTC(2026, 11, 1, 13, 5)) } };
const p2 = { id: 'p2', leadId: 'l2', contratoId: null, descricao: 'Camiseta', rotulo: 'Avulsa', status: 'pago', valorCentavos: 6000, recebimento: { valorCentavos: 6000, forma: 'Cartão de crédito', data: HOJE, porNome: 'Bruno Lima', registradoEm: new Date(Date.UTC(2026, 11, 1, 14, 30)) } };

let root = null;
const onDia = vi.fn();
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: PERFIL },
      h(CaixaAba, { caixa: caixaDoDia([p1, p2]), dia: HOJE, hoje: HOJE, onDia, leadsById, contratosById, ...props }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });
const botao = (rotulo) => document.body.querySelector(`[aria-label="${rotulo}"]`);

describe('Caixa do dia', () => {
  it('mostra as formas, o total, as pessoas e os recebimentos', async () => {
    await montar();
    const t = document.body.textContent;
    expect(t).toContain('Pix');
    expect(t).toContain('Cartão de crédito');
    expect(t).toContain('R$ 273,90');
    expect(t).toContain('Total');
    expect(t).toContain('R$ 333,90');
    expect(t).toContain('Ana Souza');
    expect(t).toContain('Bruno Lima');
    expect(t).toContain('Clube+ Flow · 3 de 10');
    expect(t).toContain('Camiseta (avulsa)');
    expect(t).toContain('10:05');
    expect(document.body.querySelector('a[href="/acad/ficha/l1"]').textContent).toBe('Carla Menezes');
  });

  it('o próximo dia fica travado em hoje; o anterior volta um dia', async () => {
    await montar();
    expect(botao('Próximo dia').getAttribute('aria-disabled')).toBe('true');
    await act(async () => { botao('Próximo dia').click(); });
    expect(onDia).not.toHaveBeenCalled();
    await act(async () => { botao('Dia anterior').click(); });
    expect(onDia).toHaveBeenCalledWith('2026-11-30');
  });

  it('num dia passado, o próximo anda um dia', async () => {
    await montar({ dia: '2026-11-30' });
    await act(async () => { botao('Próximo dia').click(); });
    expect(onDia).toHaveBeenCalledWith('2026-12-01');
  });

  it('sem nada no dia diz isso, e carregando também', async () => {
    await montar({ caixa: caixaDoDia([]) });
    expect(document.body.textContent).toContain('Nenhum recebimento neste dia.');
    await act(async () => { root.unmount(); });
    await montar({ caixa: null });
    expect(document.body.textContent).toContain('Carregando o caixa…');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/financeiroCaixa.behavior.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar `estilos.js`**

```js
// src/views/financeiro/estilos.js
// As classes e as cores que as peças da tela Financeiro dividem. JS sem JSX.
// O botão de fundo sólido leva a folga no anel de foco (ver "Anel de foco" no
// CLAUDE.md), senão o anel tem a cor do próprio botão.
import { cn } from '../../lib/utils.js';

export const BOTAO = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:anel-foco';
export const BOTAO_CHEIO = cn(BOTAO, 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
export const BOTAO_CONTORNO = cn(BOTAO, 'border border-border bg-card text-foreground hover:border-brand-200 dark:hover:border-brand-500/45');
export const BOTAO_FANTASMA = cn(BOTAO, 'text-muted-foreground hover:bg-muted hover:text-foreground');
export const BOTAO_CONVERSAR = cn(BOTAO, 'bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
export const BOTAO_PEQUENO = 'inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors outline-none hover:border-brand-200 focus-visible:anel-foco dark:hover:border-brand-500/45';
export const SETA = 'grid size-[30px] flex-none place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:anel-foco aria-disabled:pointer-events-none aria-disabled:opacity-35';
export const CARTAO = 'rounded-2xl border border-border bg-card shadow-card';

// Uma cor por forma de pagamento (FORMAS, em titulos.js). O texto ao lado
// sempre diz a forma: a cor só reforça.
export const COR_DA_FORMA = Object.freeze({
  Pix: 'bg-brand-600',
  'Cartão de crédito': 'bg-violet-500',
  'Cartão de débito': 'bg-cyan-500',
  Dinheiro: 'bg-emerald-500',
  Boleto: 'bg-amber-500',
  'Transferência': 'bg-slate-500',
});
```

- [ ] **Passo 4: implementar `FaixaFinanceiro.jsx`**

```jsx
// src/views/financeiro/FaixaFinanceiro.jsx
// A faixa de três números, igual nas três abas (spec 2026-12-01, "Cabeçalho"):
// A receber, Vencido e Entrou hoje. As contas são as do numerosDaFaixa.
import { cn } from '../../lib/utils.js';
import { CARTAO } from './estilos.js';

export function FaixaFinanceiro({ numeros }) {
  return (
    <div className={cn(CARTAO, 'grid grid-cols-1 gap-y-5 px-5 py-4 sm:grid-cols-3')}>
      {numeros.map((n) => (
        <div key={n.key} className="min-w-0 sm:border-l sm:border-border sm:px-6 sm:first:border-l-0 sm:first:pl-1">
          <div className="text-[13px] font-medium text-muted-foreground">{n.label}</div>
          <div
            className={cn(
              'num mt-1 whitespace-nowrap font-display text-[26px] font-bold leading-[1.1] tracking-[-0.03em] sm:text-[30px]',
              n.tom === 'ruim' && 'text-rose-700 dark:text-rose-300',
              n.tom === 'bom' && 'text-emerald-700 dark:text-emerald-300',
            )}
          >
            {n.valor}
          </div>
          <div className="mt-1 min-h-[18px] text-[13px] text-muted-foreground">{n.sub}</div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Passo 5: implementar `CaixaAba.jsx`**

```jsx
// src/views/financeiro/CaixaAba.jsx
// O caixa de um dia (spec 2026-12-01, "Aba Caixa do dia"): a barra e as linhas
// por forma, o total, quanto cada pessoa recebeu e a lista dos recebimentos.
// O dia anda pelas setas e nunca passa de hoje. O CaixaResumo é o cartão que
// a aba Cobrar mostra ao lado da fila, compacto. Só relatório: não há
// fechamento nem trava do dia.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, ddmmaaaa, descricaoDoTitulo, plural, somarDias } from '../../lib/financeiro/telaFinanceiro.js';
import { CARTAO, COR_DA_FORMA, SETA } from './estilos.js';

const hora = (t) => getSafeDateOrNull(t.recebimento?.registradoEm)?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) || '';

export function CaixaResumo({ caixa, titulo = 'Caixa do dia', compacto = false, acoes = null }) {
  return (
    <section aria-label={titulo} className={cn(CARTAO, 'p-5')}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-[15px] font-bold">{titulo}</h3>
        {acoes}
      </div>
      {caixa == null && <p className="mt-3 text-[13px] text-muted-foreground">Carregando o caixa…</p>}
      {caixa && caixa.totalCentavos === 0 && <p className="mt-3 text-[13px] text-muted-foreground">Nenhum recebimento neste dia.</p>}
      {caixa && caixa.totalCentavos > 0 && (
        <>
          <div aria-hidden="true" className="mt-3 flex h-2 overflow-hidden rounded-full bg-muted">
            {caixa.porForma.map((f) => (
              <i key={f.forma} className={cn('block h-full', COR_DA_FORMA[f.forma] || 'bg-slate-400')} style={{ width: `${(f.totalCentavos / caixa.totalCentavos) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-col">
            {caixa.porForma.map((f) => (
              <li key={f.forma} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                <span className="flex items-center gap-2"><span aria-hidden="true" className={cn('size-2 flex-none rounded-full', COR_DA_FORMA[f.forma] || 'bg-slate-400')} />{f.forma}</span>
                <span className="num font-semibold">{brl(f.totalCentavos)}</span>
              </li>
            ))}
            <li className="mt-1 flex justify-between border-t border-border pt-2 text-[13.5px] font-semibold">
              <span>Total</span><span className="num">{brl(caixa.totalCentavos)}</span>
            </li>
          </ul>
          <p className={cn('mt-2 text-[12.5px] text-muted-foreground', compacto && 'line-clamp-2')}>
            {plural(caixa.recebimentos.length, 'recebimento', 'recebimentos')}
            {caixa.porPessoa.map((p) => ` · ${p.porNome || 'Sem nome'} ${brl(p.totalCentavos)}`).join('')}
          </p>
        </>
      )}
    </section>
  );
}

export function CaixaAba({ caixa, dia, hoje, onDia, leadsById, contratosById }) {
  const ehHoje = dia >= hoje;
  const setas = (
    <div className="flex h-[38px] items-center gap-0.5 rounded-xl border border-border bg-card p-[3px]">
      <button type="button" aria-label="Dia anterior" onClick={() => onDia(somarDias(dia, -1))} className={SETA}>
        <ChevronLeft size={15} aria-hidden="true" />
      </button>
      <span className="num px-2 text-[13px] font-semibold">{ddmmaaaa(dia)}{ehHoje ? ' · hoje' : ''}</span>
      {/* aria-disabled, e não disabled: o foco não cai no body quando a seta trava. */}
      <button type="button" aria-label="Próximo dia" aria-disabled={ehHoje} onClick={() => { if (!ehHoje) onDia(somarDias(dia, 1)); }} className={SETA}>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <CaixaResumo caixa={caixa} titulo="Caixa do dia" acoes={setas} />
      {caixa && caixa.recebimentos.length > 0 && (
        <section className={cn(CARTAO, 'overflow-hidden')}>
          <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
              <caption className="sr-only">Recebimentos de {ddmmaaaa(dia)}</caption>
              <thead>
                <tr className="text-left text-[12px] text-muted-foreground">
                  <th scope="col" className="border-b border-border px-5 py-2 font-semibold">Hora</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Cliente</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Parcela</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Forma</th>
                  <th scope="col" className="border-b border-border px-2.5 py-2 text-right font-semibold">Valor</th>
                  <th scope="col" className="border-b border-border px-5 py-2 font-semibold">Recebeu</th>
                </tr>
              </thead>
              <tbody>
                {caixa.recebimentos.map((t) => (
                  <tr key={t.id} className="border-b border-border last:border-b-0">
                    <td className="num px-5 py-2.5 text-muted-foreground">{hora(t)}</td>
                    <td className="px-2.5 py-2.5">
                      <LeadLink leadId={t.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{leadsById.get(t.leadId)?.name || 'Cliente'}</LeadLink>
                    </td>
                    <td className="px-2.5 py-2.5 text-muted-foreground">{descricaoDoTitulo(t, contratosById)}</td>
                    <td className="px-2.5 py-2.5">{t.recebimento?.forma}</td>
                    <td className="num px-2.5 py-2.5 text-right font-semibold">{brl(t.recebimento?.valorCentavos)}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">{t.recebimento?.porNome || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
```

- [ ] **Passo 6: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/financeiroCaixa.behavior.test.js src/lib/__tests__/overscrollGuard.test.js src/lib/__tests__/anelDeFoco.test.js`
Expected: PASS.

- [ ] **Passo 7: commit**

```bash
git add src/views/financeiro/estilos.js src/views/financeiro/FaixaFinanceiro.jsx src/views/financeiro/CaixaAba.jsx src/lib/__tests__/financeiroCaixa.behavior.test.js
git commit -m "feat: faixa de números e aba Caixa do dia

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 8: a aba Cobrar (a fila)

**Files:**
- Create: `src/views/financeiro/CobrarAba.jsx`
- Test: `src/lib/__tests__/financeiroCobrar.behavior.test.js`

- [ ] **Passo 1: teste que falha**

```js
// @vitest-environment jsdom
// A aba Cobrar (spec 2026-12-01, "Aba Cobrar"): o Agora com a frase, o
// contrato e quem vendeu; o Agora parado enquanto o item existe; a linha da
// fila que traz o item; o Pular; as ações; o Conversar com a mensagem pronta;
// a fila vazia.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { CobrarAba } from '../../views/financeiro/CobrarAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const HOJE = '2026-12-01';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const contratosById = new Map([
  ['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }],
  ['k2', { id: 'k2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' }],
]);
const leadsById = new Map([
  ['l1', { id: 'l1', name: 'Carla Menezes', whatsapp: '51999990001' }],
  ['l2', { id: 'l2', name: 'Diego Ramos', whatsapp: '51999990002' }],
  ['l3', { id: 'l3', name: 'Paula Teixeira', whatsapp: '' }],
  ['l4', { id: 'l4', name: 'Renato Alves', whatsapp: '51999990004' }],
]);
const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
const t2 = { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: '5 de 10', ordem: 5, valorCentavos: 12088, vencimento: '2026-11-15', status: 'aberto' };
const t3 = { id: 't3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', ordem: 1, descricao: 'Reavaliação física', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6900, vencimento: '2026-11-20', status: 'aberto' };
const t4 = { id: 't4', leadId: 'l4', contratoId: 'k2', rotulo: '2 de 10', ordem: 2, valorCentavos: 21890, vencimento: '2026-11-01', status: 'aberto' };
const item = (t, dias) => ({ chave: `${t.leadId}:${t.contratoId ?? 'avulsa'}`, leadId: t.leadId, contratoId: t.contratoId, titulos: [t], totalCentavos: t.valorCentavos, maisAntigo: t.vencimento, diasAtraso: dias });
const FILA = [item(t1, 21), item(t2, 16), item(t3, 11)];

let root = null;
const onAcao = vi.fn();
const arvore = (props) => h(MemoryRouter, null, h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL },
  h(CobrarAba, { fila: FILA, leadsById, contratosById, hoje: HOJE, appUser: { id: 'g', role: 'admin' }, caixaHoje: null, semana: { centavos: 39390, qtd: 2 }, onAcao, ...props }))));
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(arvore(props)); });
}
const renderizar = (props) => act(async () => { root.render(arvore(props)); });
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.restoreAllMocks(); vi.clearAllMocks(); });

const agora = () => document.body.querySelector('section[aria-label^="Agora"]');
const botao = (texto, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };

describe('aba Cobrar', () => {
  it('o Agora é o atraso mais antigo, com a frase, o contrato, o vencimento e quem vendeu', async () => {
    await montar();
    const t = agora().textContent;
    expect(t).toContain('Agora · 1 de 3');
    expect(t).toContain('Carla Menezes');
    expect(t).toContain('venceu há 21 dias');
    expect(t).toContain('Clube+ Flow · 3 de 10');
    expect(t).toContain('venceu 10/11');
    expect(t).toContain('vendida por Ana Souza');
    expect(agora().querySelector('a').getAttribute('href')).toBe('/acad/ficha/l1/financeiro');
  });

  it('a fila Depois traz os outros, e a linha leva o item ao Agora', async () => {
    await montar();
    const depois = document.body.querySelector('section[aria-labelledby]');
    expect(depois.textContent).toContain('Diego Ramos');
    expect(depois.textContent).toContain('há 16 dias');
    expect(depois.textContent).toContain('R$ 120,88');
    await clicar(botao('Diego Ramos', depois));
    expect(agora().textContent).toContain('Diego Ramos');
    expect(document.activeElement).toBe(agora());
  });

  it('o Agora fica parado quando chega um atraso mais antigo, e troca quando o item sai', async () => {
    await montar();
    await clicar(botao('Diego Ramos'));
    await renderizar({ fila: [item(t4, 30), ...FILA] });
    expect(agora().textContent).toContain('Diego Ramos');
    await renderizar({ fila: [item(t4, 30), item(t1, 21), item(t3, 11)] });
    expect(agora().textContent).toContain('Renato Alves');
  });

  it('Pular manda o item para o fim da fila', async () => {
    await montar();
    await clicar(botao('Pular', agora()));
    expect(agora().textContent).toContain('Diego Ramos');
    const nomes = [...document.body.querySelectorAll('section[aria-labelledby] li')].map((li) => li.textContent);
    expect(nomes.at(-1)).toContain('Carla Menezes');
  });

  it('as ações levam o item, com a vencida mais antiga e todas as vencidas marcadas', async () => {
    const t1b = { ...t1, id: 't1b', rotulo: '4 de 10', ordem: 4, vencimento: '2026-11-25' };
    await montar({ fila: [{ ...item(t1, 21), titulos: [t1b, t1], totalCentavos: 54780 }] });
    await clicar(botao('Receber', agora()));
    expect(onAcao).toHaveBeenLastCalledWith({ tipo: 'receber', leadId: 'l1', contratoId: 'k1', tituloId: 't1', marcados: ['t1b', 't1'] });
    await clicar(botao('Trocar vencimento', agora()));
    expect(onAcao.mock.lastCall[0]).toMatchObject({ tipo: 'trocar', tituloId: 't1' });
    await clicar(botao('Renegociar', agora()));
    expect(onAcao.mock.lastCall[0]).toMatchObject({ tipo: 'renegociar', marcados: ['t1b', 't1'] });
  });

  it('a avulsa não tem Renegociar e mostra a descrição', async () => {
    await montar({ fila: [item(t3, 11)] });
    expect(agora().textContent).toContain('Reavaliação física (avulsa)');
    expect(botao('Renegociar', agora())).toBeNull();
    expect(botao('Pular', agora())).toBeNull();
  });

  it('o Conversar abre o WhatsApp com a mensagem pronta; sem Stronizap a opção fica apagada', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar();
    const gatilho = botao('Conversar', agora());
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    const itens = [...document.body.querySelectorAll('[role="menuitem"]')];
    expect(itens.find((i) => i.textContent.includes('Stronizap')).getAttribute('aria-disabled')).toBe('true');
    await clicar(itens.find((i) => i.textContent.includes('WhatsApp')));
    const url = abrir.mock.calls[0][0];
    expect(url.startsWith('https://wa.me/5551999990001?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain('Oi, Carla!');
    expect(decodeURIComponent(url)).toContain('Clube+ Flow');
  });

  it('com o Stronizap conectado, ele abre o /chamar com a mensagem', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ appUser: { id: 'g', role: 'admin', tenantZap: true } });
    const gatilho = botao('Conversar', agora());
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await clicar([...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes('Stronizap')));
    expect(abrir.mock.calls[0][0].startsWith('https://stronizap.com.br/chamar/5551999990001?texto=')).toBe(true);
  });

  it('cliente sem WhatsApp avisa em vez de abrir', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ fila: [item(t3, 11)] });
    const gatilho = botao('Conversar', agora());
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await clicar([...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes('WhatsApp')));
    expect(abrir).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Cliente sem WhatsApp cadastrado.');
  });

  it('fila vazia diz que ninguém está em atraso e o que vence na semana; carregando também diz', async () => {
    await montar({ fila: [] });
    expect(document.body.textContent).toContain('Ninguém em atraso.');
    expect(document.body.textContent).toContain('Vence esta semana: R$ 393,90 em 2 parcelas.');
    await renderizar({ fila: null });
    expect(document.body.textContent).toContain('Carregando a fila…');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/financeiroCobrar.behavior.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar**

```jsx
// src/views/financeiro/CobrarAba.jsx
// A fila de cobrança (spec 2026-12-01, "Aba Cobrar"; mockup opção C), no
// desenho do Foco agora da Meta. Cada item é um cliente com um contrato (ou as
// avulsas dele), com todas as parcelas vencidas somadas, em ordem pelo
// atraso mais antigo (itensDaFila, do PR 1).
//
// O Agora fica parado: a tela guarda a chave do item, e só a troca a escolha
// na fila, o Pular ou o item sumir (nada dele vencido). Pular vale só nesta
// aba e só hoje, sem gravar nada. A troca anima com o meta-entra do
// index.css, que para com o movimento reduzido, e leva o foco ao Agora.
import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '../../lib/utils.js';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { fraseDoItem, mensagemDeCobranca } from '../../lib/financeiro/cobranca.js';
import { agoraDe, brl, comPulados, ddmm, descricaoDoItem, donoDoTitulo, plural, primeiroDoItem } from '../../lib/financeiro/telaFinanceiro.js';
import { CaixaResumo } from './CaixaAba.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_CONVERSAR, BOTAO_FANTASMA, CARTAO } from './estilos.js';

const GRADE = 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start';

export function CobrarAba({ fila, leadsById, contratosById, hoje, appUser, caixaHoje, semana, onAcao }) {
  const toast = useToast();
  const { leadHref, from } = useLeadProfile();
  const depoisId = useId();
  const [sel, setSel] = useState({ chave: null, dia: hoje, pulados: [] });
  const [troca, setTroca] = useState(0);
  const agoraRef = useRef(null);
  const focar = useRef(false);
  useEffect(() => {
    if (!focar.current || !agoraRef.current) return;
    focar.current = false;
    agoraRef.current.focus();
  });

  const lateral = <CaixaResumo caixa={caixaHoje} titulo="Caixa de hoje" compacto />;
  if (fila == null) {
    return <div className={GRADE}><p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando a fila…</p>{lateral}</div>;
  }

  const pulados = sel.dia === hoje ? sel.pulados : [];
  const ordem = comPulados(fila, pulados);
  const agora = agoraDe(ordem, sel.dia === hoje ? sel.chave : null);
  const chaveAgora = agora?.chave ?? null;
  if (sel.chave !== chaveAgora || sel.dia !== hoje) setSel({ chave: chaveAgora, dia: hoje, pulados });

  if (!agora) {
    return (
      <div className={GRADE}>
        <section className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center">
          <p className="font-display text-[18px] font-bold">Ninguém em atraso.</p>
          {semana && (
            <p className="mt-1 text-[13.5px] text-muted-foreground">
              {semana.qtd ? `Vence esta semana: ${brl(semana.centavos)} em ${plural(semana.qtd, 'parcela', 'parcelas')}.` : 'Nada vence esta semana.'}
            </p>
          )}
        </section>
        {lateral}
      </div>
    );
  }

  const trocar = (proximo) => {
    setSel(proximo);
    setTroca((n) => n + 1);
    focar.current = true;
  };
  const escolher = (chave) => trocar({ chave, dia: hoje, pulados });
  const pular = () => trocar({ chave: null, dia: hoje, pulados: [...pulados.filter((c) => c !== agora.chave), agora.chave] });

  const lead = leadsById.get(agora.leadId) || null;
  const nome = lead?.name || 'Cliente';
  const primeiro = primeiroDoItem(agora);
  const contrato = agora.contratoId ? contratosById.get(agora.contratoId) || null : null;
  const dono = donoDoTitulo(primeiro, contratosById);
  const contato = contactOf(lead);
  const mensagem = mensagemDeCobranca(agora, { primeiroNome: firstName(contato.name), planoNome: contrato?.planName ?? null });
  const abrir = (href) => {
    if (!href) { toast.warning('Cliente sem WhatsApp cadastrado.'); return; }
    window.open(href, '_blank', 'noopener,noreferrer');
  };
  const acao = (tipo) => onAcao({ tipo, leadId: agora.leadId, contratoId: agora.contratoId ?? null, tituloId: primeiro.id, marcados: agora.titulos.map((t) => t.id) });
  const ficha = leadHref?.(agora.leadId);
  const depois = ordem.filter((i) => i.chave !== agora.chave);

  return (
    <div className={GRADE}>
      <div className="flex min-w-0 flex-col gap-4">
        <section
          ref={agoraRef}
          key={troca}
          tabIndex={-1}
          aria-label={`Agora: ${nome}`}
          className={cn(CARTAO, 'border-l-4 border-l-rose-500 p-5 outline-none focus-visible:anel-foco', troca > 0 && 'meta-entra')}
        >
          <p className="text-[12px] font-semibold text-muted-foreground">Agora · {ordem.indexOf(agora) + 1} de {ordem.length}</p>
          <h3 className="mt-1 font-display text-[22px] font-bold leading-tight">
            {ficha
              ? <AppLink to={`${ficha}/financeiro`} state={{ from: from ?? null }} className="rounded-md outline-none hover:underline focus-visible:anel-foco">{nome}</AppLink>
              : nome}
          </h3>
          <p className="mt-2 text-[15px]">{fraseDoItem(agora)}</p>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {descricaoDoItem(agora, contratosById)} · venceu {ddmm(primeiro.vencimento)}{dono.nome ? ` · vendida por ${dono.nome}` : ''}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <ConversarMenu
              triggerClassName={BOTAO_CONVERSAR}
              chave={agora.chave}
              onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
              onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
            />
            <button type="button" onClick={() => acao('receber')} className={BOTAO_CHEIO}>Receber</button>
            <button type="button" onClick={() => acao('trocar')} className={BOTAO_CONTORNO}>Trocar vencimento</button>
            {agora.contratoId && <button type="button" onClick={() => acao('renegociar')} className={BOTAO_CONTORNO}>Renegociar</button>}
            {ordem.length > 1 && <button type="button" onClick={pular} className={BOTAO_FANTASMA}>Pular</button>}
          </div>
        </section>

        {depois.length > 0 && (
          <section aria-labelledby={depoisId} className={cn(CARTAO, 'overflow-hidden')}>
            <div className="flex items-baseline justify-between px-5 pb-2 pt-4">
              <h3 id={depoisId} className="text-[13px] font-semibold text-muted-foreground">Depois</h3>
              <span className="num text-[13px] font-semibold">{brl(depois.reduce((s, i) => s + i.totalCentavos, 0))}</span>
            </div>
            <ul>
              {depois.map((i) => (
                <li key={i.chave}>
                  <button
                    type="button"
                    onClick={() => escolher(i.chave)}
                    className="flex w-full items-center justify-between gap-3 border-t border-border px-5 py-2.5 text-left text-[13.5px] outline-none hover:bg-muted focus-visible:anel-foco focus-visible:ring-inset"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{leadsById.get(i.leadId)?.name || 'Cliente'}</span>
                      <span className="text-muted-foreground"> · há {plural(i.diasAtraso, 'dia', 'dias')}</span>
                    </span>
                    <span className="num font-semibold">{brl(i.totalCentavos)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {lateral}
    </div>
  );
}
```

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/financeiroCobrar.behavior.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js src/lib/__tests__/anelDeFoco.test.js && npx eslint src/views/financeiro`
Expected: PASS e lint limpo. Se o texto exato do `fraseDoItem` ou do `mensagemDeCobranca` do PR 1 for outro, ajuste só o trecho esperado no teste ao que a spec diz (decisão 8 e "Aba Cobrar"), nunca o PR 1 por aqui.

- [ ] **Passo 5: commit**

```bash
git add src/views/financeiro/CobrarAba.jsx src/lib/__tests__/financeiroCobrar.behavior.test.js
git commit -m "feat: aba Cobrar, a fila de cobrança com o Agora parado

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 9: a aba A receber

**Files:**
- Create: `src/views/financeiro/PeriodoAReceber.jsx`, `src/views/financeiro/MenuDaParcela.jsx`, `src/views/financeiro/AReceberAba.jsx`
- Test: `src/lib/__tests__/financeiroAReceber.behavior.test.js`

- [ ] **Passo 1: teste que falha**

```js
// @vitest-environment jsdom
// A aba A receber (spec 2026-12-01, "Aba A receber"): os títulos em aberto do
// período por dia, com o total do dia; a linha com cliente, contrato ou
// descrição, quem vendeu e valor; o Receber e o menu ⋯ (Cancelar só do
// gestor, Renegociar só em contrato); o período por atalho ou intervalo.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { janelaAReceber } from '../financeiro/telaFinanceiro.js';
import { AReceberAba } from '../../views/financeiro/AReceberAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const HOJE = '2026-12-01';
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const contratosById = new Map([
  ['k1', { id: 'k1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' }],
  ['k2', { id: 'k2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' }],
]);
const leadsById = new Map([['l1', { id: 'l1', name: 'Carla Menezes' }], ['l2', { id: 'l2', name: 'Diego Ramos' }], ['l3', { id: 'l3', name: 'Lara Souto' }]]);
const a1 = { id: 'a1', leadId: 'l1', contratoId: 'k1', rotulo: '4 de 10', valorCentavos: 27390, vencimento: '2026-12-01', status: 'aberto' };
const a2 = { id: 'a2', leadId: 'l2', contratoId: 'k2', rotulo: '6 de 10', valorCentavos: 12088, vencimento: '2026-12-02', status: 'aberto' };
const a3 = { id: 'a3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta STRONIX', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6000, vencimento: '2026-12-04', status: 'aberto' };

let root = null;
const onAcao = vi.fn();
const onPeriodo = vi.fn();
const onIntervalo = vi.fn();
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: PERFIL },
      h(AReceberAba, { titulos: [a1, a2, a3], hoje: HOJE, janela: janelaAReceber({}, HOJE), onPeriodo, onIntervalo, leadsById, contratosById, appUser: { id: 'c', role: 'consultant' }, onAcao, ...props }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const abrirMenu = async (rotulo) => {
  const g = document.body.querySelector(`[aria-label="${rotulo}"]`);
  await act(async () => { g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.includes(texto)) || null;
const setValor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const digitar = async (input, v) => { await act(async () => { setValor.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); }); };

describe('aba A receber', () => {
  it('agrupa por dia com o total, e cada linha diz cliente, contrato, quem vendeu e valor', async () => {
    await montar();
    const t = document.body.textContent;
    expect(t).toContain('Hoje, 01/12');
    expect(t).toContain('Amanhã, 02/12');
    expect(t).toContain('Carla Menezes');
    expect(t).toContain('Clube+ Flow · 4 de 10');
    expect(t).toContain('Bruno Lima');
    expect(t).toContain('Camiseta STRONIX (avulsa)');
    expect(t).toContain('R$ 273,90');
    expect(t).toContain('3 parcelas, R$ 454,78');
  });

  it('o Receber da linha leva o título', async () => {
    await montar();
    await clicar(botao('Receber'));
    expect(onAcao).toHaveBeenCalledWith({ tipo: 'receber', leadId: 'l1', contratoId: 'k1', tituloId: 'a1', marcados: ['a1'] });
  });

  it('o menu do consultor não tem Cancelar; a avulsa não tem Renegociar', async () => {
    await montar();
    await abrirMenu('Mais ações da parcela 4 de 10 de Carla Menezes');
    expect(itemDoMenu('Renegociar')).not.toBeNull();
    expect(itemDoMenu('Abrir ficha').getAttribute('href')).toBe('/acad/ficha/l1/financeiro');
    expect(itemDoMenu('Cancelar parcela')).toBeNull();
    await act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    await abrirMenu('Mais ações da parcela Camiseta STRONIX de Lara Souto');
    expect(itemDoMenu('Renegociar')).toBeNull();
  });

  it('o gestor cancela pelo menu, e a ação chega depois de o menu fechar', async () => {
    await montar({ appUser: { id: 'g', role: 'admin' } });
    await abrirMenu('Mais ações da parcela 4 de 10 de Carla Menezes');
    await clicar(itemDoMenu('Cancelar parcela'));
    await esperar();
    expect(onAcao).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'cancelar', tituloId: 'a1' }));
  });

  it('o período troca pelo atalho, e o intervalo só aplica quando vale', async () => {
    await montar();
    await clicar(document.body.querySelector('[aria-label="Vence"]'));
    await clicar([...document.body.querySelectorAll('[role="menuitemradio"]')].find((b) => b.textContent.includes('Este mês')));
    expect(onPeriodo).toHaveBeenCalledWith('mes');
    await clicar(document.body.querySelector('[aria-label="Vence"]'));
    const [de, ate] = document.body.querySelectorAll('input[type="date"]');
    await digitar(de, '2026-12-01');
    await digitar(ate, '2027-04-01');
    expect(document.body.textContent).toContain('O período vai até 92 dias.');
    await clicar(botao('Aplicar'));
    expect(onIntervalo).not.toHaveBeenCalled();
    await digitar(ate, '2026-12-31');
    await clicar(botao('Aplicar'));
    expect(onIntervalo).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
  });

  it('nada no período e carregando dizem isso', async () => {
    await montar({ titulos: [] });
    expect(document.body.textContent).toContain('Nada vence neste período.');
    await act(async () => { root.unmount(); });
    await montar({ titulos: null });
    expect(document.body.textContent).toContain('Carregando as parcelas…');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/financeiroAReceber.behavior.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar `PeriodoAReceber.jsx`**

```jsx
// src/views/financeiro/PeriodoAReceber.jsx
// A pílula do período da aba A receber: Hoje, Esta semana (padrão) e Este
// mês, que começam hoje, e o Período livre, de até 92 dias. A recusa do
// intervalo é a mesma do endereço (recusaDoIntervalo). O rascunho das datas é
// do balão, não da tela: só o Aplicar o leva ao endereço.
import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover.jsx';
import { OptionList } from '../dashboard/DashFilterBar.jsx';
import { FilterButton } from '../relatorios/RelatoriosToolbar.jsx';
import { MAX_DIAS_INTERVALO, ddmm, recusaDoIntervalo } from '../../lib/financeiro/telaFinanceiro.js';
import { BOTAO_CHEIO } from './estilos.js';

const ATALHOS = [{ key: 'hoje', label: 'Hoje' }, { key: 'semana', label: 'Esta semana' }, { key: 'mes', label: 'Este mês' }];
const CAMPO = 'mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-[13px] outline-none focus-visible:anel-foco';

export function PeriodoAReceber({ janela, onPeriodo, onIntervalo }) {
  const [aberto, setAberto] = useState(false);
  const [rascunho, setRascunho] = useState({ de: '', ate: '' });
  const recusa = rascunho.de || rascunho.ate ? recusaDoIntervalo(rascunho.de, rascunho.ate) : null;
  const abrir = (v) => {
    setAberto(v);
    if (v) setRascunho(janela.tipo === 'intervalo' ? { de: janela.de, ate: janela.ate } : { de: '', ate: '' });
  };
  const aplicar = (e) => {
    e.preventDefault();
    if (recusaDoIntervalo(rascunho.de, rascunho.ate)) return;
    setAberto(false);
    onIntervalo(rascunho.de, rascunho.ate);
  };
  const texto = janela.tipo === 'intervalo' ? janela.rotulo : `${janela.rotulo}, ${ddmm(janela.de)} a ${ddmm(janela.ate)}`;
  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverTrigger asChild>
        <FilterButton label="Vence" icon={CalendarRange} active={janela.tipo !== 'semana'} text={texto} />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-72 rounded-[14px] border-border p-1.5 shadow-card-lg">
        <OptionList radio label="Período" value={janela.tipo} options={ATALHOS} onPick={(k) => { setAberto(false); onPeriodo(k); }} />
        <form onSubmit={aplicar} noValidate className="mt-1 border-t border-border px-1.5 pb-1 pt-2.5">
          <p className="text-[12px] font-semibold text-muted-foreground">Período, até {MAX_DIAS_INTERVALO} dias</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-[12px] font-medium">De
              <input type="date" value={rascunho.de} onChange={(e) => setRascunho((r) => ({ ...r, de: e.target.value }))} className={CAMPO} />
            </label>
            <label className="text-[12px] font-medium">Até
              <input type="date" value={rascunho.ate} onChange={(e) => setRascunho((r) => ({ ...r, ate: e.target.value }))} className={CAMPO} />
            </label>
          </div>
          <p role="status" className="mt-2 min-h-[18px] text-[12px] text-rose-700 dark:text-rose-300">{recusa || ''}</p>
          <button type="submit" className={cn(BOTAO_CHEIO, 'mt-1 w-full justify-center')}>Aplicar</button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
```

- [ ] **Passo 4: implementar `MenuDaParcela.jsx`**

```jsx
// src/views/financeiro/MenuDaParcela.jsx
// O menu ⋯ de uma parcela em aberto (spec 2026-12-01, "Aba A receber"):
// Receber, Trocar vencimento, Renegociar (só em contrato), Abrir ficha e, só
// para o gestor, Cancelar parcela. A ação roda depois de o menu fechar e
// devolver o foco ao botão, como no menu da aba Financeiro da ficha: assim a
// janela que abre guarda o botão para devolver o foco.
import { useRef } from 'react';
import { MoreHorizontal } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';

export function MenuDaParcela({ titulo, nome, gestor, onAcao }) {
  const depois = useRef(null);
  const { leadHref, from } = useLeadProfile();
  const ficha = leadHref?.(titulo.leadId);
  const quando = (tipo) => () => { depois.current = () => onAcao(tipo); };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Mais ações da parcela ${titulo.contratoId ? titulo.rotulo : titulo.descricao} de ${nome}`}
        className="grid size-8 place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:anel-foco data-[state=open]:bg-muted"
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 rounded-xl"
        onCloseAutoFocus={() => {
          const run = depois.current;
          depois.current = null;
          if (run) setTimeout(run, 0);
        }}
      >
        <DropdownMenuItem onSelect={quando('receber')} className="cursor-pointer">Receber</DropdownMenuItem>
        <DropdownMenuItem onSelect={quando('trocar')} className="cursor-pointer">Trocar vencimento</DropdownMenuItem>
        {titulo.contratoId && <DropdownMenuItem onSelect={quando('renegociar')} className="cursor-pointer">Renegociar</DropdownMenuItem>}
        {ficha && (
          <DropdownMenuItem asChild className="cursor-pointer">
            <AppLink to={`${ficha}/financeiro`} state={{ from: from ?? null }}>Abrir ficha</AppLink>
          </DropdownMenuItem>
        )}
        {gestor && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={quando('cancelar')} className="cursor-pointer text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">
              Cancelar parcela
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
```

- [ ] **Passo 5: implementar `AReceberAba.jsx`**

```jsx
// src/views/financeiro/AReceberAba.jsx
// Os títulos em aberto do período, agrupados por dia de vencimento
// (agruparPorVencimento, do PR 1), com o total de cada dia (spec 2026-12-01,
// "Aba A receber"). Cada linha: cliente, contrato ou descrição, quem vendeu,
// valor, Receber e o menu ⋯.
import { cn } from '../../lib/utils.js';
import { isGestor } from '../../lib/acesso.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { agruparPorVencimento } from '../../lib/financeiro/cobranca.js';
import { acaoDoTitulo, brl, descricaoDoTitulo, donoDoTitulo, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { PeriodoAReceber } from './PeriodoAReceber.jsx';
import { MenuDaParcela } from './MenuDaParcela.jsx';
import { BOTAO_PEQUENO, CARTAO } from './estilos.js';

export function AReceberAba({ titulos, hoje, janela, onPeriodo, onIntervalo, leadsById, contratosById, appUser, onAcao }) {
  const grupos = titulos ? agruparPorVencimento(titulos, hoje) : null;
  const gestor = isGestor(appUser);
  const total = (titulos || []).reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PeriodoAReceber janela={janela} onPeriodo={onPeriodo} onIntervalo={onIntervalo} />
        {titulos && <p className="num text-[13px] text-muted-foreground">{plural(titulos.length, 'parcela', 'parcelas')}, {brl(total)}</p>}
      </div>
      {grupos == null && <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as parcelas…</p>}
      {grupos && grupos.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">Nada vence neste período.</div>
      )}
      {grupos && grupos.length > 0 && (
        <section className={cn(CARTAO, 'overflow-hidden')}>
          {grupos.map((g) => (
            <div key={g.dia}>
              <h3 className="flex items-baseline justify-between bg-muted/60 px-5 py-2 text-[12.5px] font-semibold text-muted-foreground">
                <span>{g.rotulo}</span><span className="num">{brl(g.totalCentavos)}</span>
              </h3>
              <div className="overflow-x-auto overscroll-x-contain">
                <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
                  <caption className="sr-only">Parcelas com vencimento em {g.rotulo}</caption>
                  <thead className="sr-only">
                    <tr><th scope="col">Cliente</th><th scope="col">Quem vendeu</th><th scope="col">Valor</th><th scope="col">Ações</th></tr>
                  </thead>
                  <tbody>
                    {g.titulos.map((t) => {
                      const nome = leadsById.get(t.leadId)?.name || 'Cliente';
                      return (
                        <tr key={t.id} className="border-t border-border">
                          <td className="px-5 py-2.5">
                            <LeadLink leadId={t.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
                            <div className="text-[12.5px] text-muted-foreground">{descricaoDoTitulo(t, contratosById)}</div>
                          </td>
                          <td className="px-2.5 py-2.5 text-muted-foreground">{donoDoTitulo(t, contratosById).nome || '—'}</td>
                          <td className="num px-2.5 py-2.5 text-right font-semibold">{brl(t.valorCentavos)}</td>
                          <td className="px-5 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button type="button" onClick={() => onAcao(acaoDoTitulo('receber', t))} className={BOTAO_PEQUENO}>
                                Receber<span className="sr-only"> {t.contratoId ? `a parcela ${t.rotulo}` : t.descricao} de {nome}</span>
                              </button>
                              <MenuDaParcela titulo={t} nome={nome} gestor={gestor} onAcao={(tipo) => onAcao(acaoDoTitulo(tipo, t))} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
```

- [ ] **Passo 6: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/financeiroAReceber.behavior.test.js src/lib/__tests__/overscrollGuard.test.js src/lib/__tests__/leadLinkSweep.test.js && npx eslint src/views/financeiro`
Expected: PASS e lint limpo.

- [ ] **Passo 7: commit**

```bash
git add src/views/financeiro/PeriodoAReceber.jsx src/views/financeiro/MenuDaParcela.jsx src/views/financeiro/AReceberAba.jsx src/lib/__tests__/financeiroAReceber.behavior.test.js
git commit -m "feat: aba A receber, por dia de vencimento, com o menu da parcela

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 10: a casca da tela e as janelas

**Files:**
- Create: `src/views/financeiro/AcoesFinanceiro.jsx`, `src/views/financeiro/FinanceiroView.jsx`
- Test: `src/lib/__tests__/financeiroTela.behavior.test.js`

- [ ] **Passo 1: teste que falha**

```js
// @vitest-environment jsdom
// A tela Financeiro montada (spec 2026-12-01, "A tela"): a faixa, a pílula
// Consultor recortando listas e números, as abas no endereço, as janelas
// abertas com as parcelas do cliente, a soma relida depois de gravar e o item
// que sai da fila. Os hooks de leitura e as janelas são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const s = vi.hoisted(() => ({ vencidas: [], periodo: [], pagos: {}, totais: null, leads: new Map(), titulosDoLead: null, erro: false, modal: null }));
vi.mock('../../hooks/useTitulosFinanceiro.js', () => ({
  useTitulosVencidos: vi.fn(() => ({ titulos: s.vencidas, erro: s.erro })),
  useTitulosAbertosEntre: vi.fn(() => ({ titulos: s.periodo, erro: false })),
  useTitulosPagosNoDia: vi.fn(({ dia }) => ({ titulos: s.pagos[dia] ?? [], erro: false })),
  useTotaisAReceber: vi.fn(() => s.totais),
}));
vi.mock('../../hooks/useLeadsPorId.js', () => ({ useLeadsPorId: () => s.leads }));
vi.mock('../../hooks/useLeadTitulos.js', () => ({ useLeadTitulos: () => s.titulosDoLead }));
vi.mock('../../hooks/useMinuteClock.js', () => ({ useMinuteClock: () => new Date(Date.UTC(2026, 11, 1, 15, 0)), useFrozenWhileIdle: (n) => n }));
// O dublê de cada janela, no vi.hoisted: o vi.mock sobe para o topo do arquivo
// e só enxerga o que também subiu.
const { janela } = vi.hoisted(() => ({
  janela: (nome) => async () => {
    const { createElement } = await import('react');
    return (p) => {
      s.modal = { nome, props: p };
      return createElement('div', { role: 'dialog', 'data-modal': nome },
        createElement('button', { type: 'button', onClick: p.onDone }, 'gravou'),
        createElement('button', { type: 'button', onClick: p.onClose }, 'fechar'));
    };
  },
}));
vi.mock('../../modals/ReceberTitulosModal.jsx', async () => ({ ReceberTitulosModal: await janela('receber')() }));
vi.mock('../../modals/CancelarTituloModal.jsx', async () => ({ CancelarTituloModal: await janela('cancelar')() }));
vi.mock('../../modals/TrocarVencimentoModal.jsx', async () => ({ TrocarVencimentoModal: await janela('trocar')() }));
vi.mock('../../modals/RenegociarModal.jsx', async () => ({ RenegociarModal: await janela('renegociar')() }));
vi.mock('../../modals/NovaCobrancaModal.jsx', async () => ({ NovaCobrancaModal: await janela('nova')() }));

const hooks = await import('../../hooks/useTitulosFinanceiro.js');
const { ToastContext } = await import('../../contexts/ToastContext.jsx');
const { LeadProfileContext } = await import('../../contexts/LeadProfileContext.jsx');
const { GeneralConfigContext } = await import('../../contexts/GeneralConfigContext.jsx');
const { FinanceiroView } = await import('../../views/financeiro/FinanceiroView.jsx');

const HOJE = '2026-12-01';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const CONTRATOS = [
  { id: 'k1', leadId: 'l1', planName: 'Clube+ Flow', consultantId: 'u1', consultantName: 'Ana Souza' },
  { id: 'k2', leadId: 'l2', planName: 'Clube+ Start', consultantId: 'u2', consultantName: 'Bruno Lima' },
];
const USERS = [{ id: 'u1', name: 'Ana Souza', role: 'consultant' }, { id: 'u2', name: 'Bruno Lima', role: 'consultant' }];
const GESTOR = { id: 'g', name: 'Johnny', role: 'admin', tenantId: 'acad', tenantModules: ['faltosos'] };
const t1 = { id: 't1', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
const t2 = { id: 't2', leadId: 'l2', contratoId: 'k2', rotulo: '5 de 10', ordem: 5, valorCentavos: 12088, vencimento: '2026-11-15', status: 'aberto' };
const t3 = { id: 't3', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', ordem: 1, descricao: 'Reavaliação física', criadoPorId: 'u1', criadoPorNome: 'Ana Souza', valorCentavos: 6900, vencimento: '2026-11-20', status: 'aberto' };
const a1 = { id: 'a1', leadId: 'l1', contratoId: 'k1', rotulo: '4 de 10', ordem: 4, valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' };
const a2 = { id: 'a2', leadId: 'l2', contratoId: 'k2', rotulo: '6 de 10', ordem: 6, valorCentavos: 12088, vencimento: '2026-12-03', status: 'aberto' };
const pago = { id: 'p1', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', status: 'pago', valorCentavos: 27390, recebimento: { valorCentavos: 27390, forma: 'Pix', data: HOJE, porNome: 'Ana Souza' } };

let root = null;
const onAba = vi.fn();
const arvore = (url, props) => h(MemoryRouter, { initialEntries: [url] },
  h(ToastContext.Provider, { value: toast }, h(LeadProfileContext.Provider, { value: PERFIL }, h(GeneralConfigContext.Provider, { value: { contratos: CONTRATOS } },
    h(FinanceiroView, { db: {}, appUser: GESTOR, usersList: USERS, listenersActive: true, aba: null, onAba, ...props })))));
async function montar(url = '/acad/financeiro', props = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(arvore(url, props)); });
  return (novas = {}) => act(async () => { root.render(arvore(url, { ...props, ...novas })); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null; document.body.innerHTML = ''; vi.clearAllMocks();
  Object.assign(s, { vencidas: [t1, t2, t3], periodo: [a1, a2], pagos: { [HOJE]: [pago] }, totais: { centavos: 489205, qtd: 412 }, titulosDoLead: null, erro: false, modal: null });
});
Object.assign(s, { vencidas: [t1, t2, t3], periodo: [a1, a2], pagos: { [HOJE]: [pago] }, totais: { centavos: 489205, qtd: 412 } });
s.leads = new Map([['l1', { id: 'l1', name: 'Carla Menezes', whatsapp: '51999990001' }], ['l2', { id: 'l2', name: 'Diego Ramos' }], ['l3', { id: 'l3', name: 'Paula Teixeira' }]]);

const texto = () => document.body.textContent;
const agora = () => document.body.querySelector('section[aria-label^="Agora"]');
const botao = (inicio, dentro = document.body) => [...dentro.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(inicio)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
const aba = (nome) => [...document.body.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith(nome));
const mousedown = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })); }); };

describe('tela Financeiro', () => {
  it('mostra o cabeçalho, a faixa da academia e a fila', async () => {
    await montar();
    expect(texto()).toContain('Quem deve, o que vence e o que entrou.');
    expect(texto()).toContain('R$ 4.892,05');
    expect(texto()).toContain('412 parcelas');
    expect(texto()).toContain('R$ 463,78');
    expect(texto()).toContain('3 clientes');
    expect(texto()).toContain('R$ 273,90');
    expect(agora().textContent).toContain('Carla Menezes');
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ active: true, versao: 0 });
  });

  it('a soma que falhou mostra traço, e a lista que falhou avisa', async () => {
    s.totais = { erro: true };
    s.erro = true;
    await montar();
    expect(texto()).toContain('—');
    expect(document.body.querySelector('[role="alert"]').textContent).toContain('Não deu para ler as parcelas.');
  });

  it('com o Consultor escolhido, fila e números são só dele, e a soma do servidor não é pedida', async () => {
    await montar('/acad/financeiro?resp=u2');
    expect(agora().textContent).toContain('Diego Ramos');
    expect(texto()).not.toContain('Carla Menezes');
    expect(texto()).toContain('R$ 120,88');
    expect(texto()).toContain('1 parcela, esta semana');
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ active: false });
  });

  it('a avulsa conta para quem a criou', async () => {
    await montar('/acad/financeiro?resp=u1');
    expect(texto()).toContain('Paula Teixeira');
    expect(texto()).not.toContain('Diego Ramos');
  });

  it('trocar de aba leva a query, e a Cobrar é o endereço curto', async () => {
    await montar('/acad/financeiro?resp=u2');
    await mousedown(aba('A receber'));
    expect(onAba).toHaveBeenLastCalledWith('a-receber', '?resp=u2');
    await act(async () => { root.unmount(); });
    await montar('/acad/financeiro/caixa', { aba: 'caixa' });
    await mousedown(aba('Cobrar'));
    expect(onAba).toHaveBeenLastCalledWith(null, '');
  });

  it('o Receber do Agora abre com as em aberto do contrato, e gravar relê a soma', async () => {
    const outra = { ...a1 };
    s.titulosDoLead = [t1, outra, pago, { ...t3, leadId: 'l1' }];
    await montar();
    await clicar(botao('Receber', agora()));
    expect(s.modal.nome).toBe('receber');
    expect(s.modal.props.titulo.id).toBe('t1');
    expect(s.modal.props.marcados).toEqual(['t1']);
    expect(s.modal.props.titulos.map((t) => t.id)).toEqual(['t1', 'a1']);
    expect(s.modal.props.contrato.id).toBe('k1');
    await clicar(botao('gravou'));
    expect(document.body.querySelector('[data-modal]')).toBeNull();
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ versao: 1 });
  });

  it('depois de recebido, o item sai da fila e o próximo vira o Agora', async () => {
    const rerender = await montar();
    s.vencidas = [t2, t3];
    await rerender();
    expect(agora().textContent).toContain('Diego Ramos');
  });

  it('Nova cobrança abre a janela sem cliente, com os contratos', async () => {
    await montar();
    // No jsdom o click não leva o foco ao botão; quem usa o mouse ou o teclado leva.
    botao('Nova cobrança').focus();
    await clicar(botao('Nova cobrança'));
    expect(s.modal.nome).toBe('nova');
    expect(s.modal.props.lead).toBeNull();
    expect(s.modal.props.contratos).toBe(CONTRATOS);
    await clicar(botao('fechar'));
    await esperar();
    expect(document.activeElement).toBe(botao('Nova cobrança'));
    expect(hooks.useTotaisAReceber.mock.lastCall[0]).toMatchObject({ versao: 0 });
  });

  it('o Caixa de outro dia lê aquele dia', async () => {
    s.pagos['2026-11-30'] = [{ ...pago, id: 'p9', recebimento: { ...pago.recebimento, data: '2026-11-30' } }];
    await montar('/acad/financeiro/caixa?dia=2026-11-30', { aba: 'caixa' });
    const chamadas = hooks.useTitulosPagosNoDia.mock.calls.map((c) => c[0]);
    expect(chamadas.some((c) => c.dia === '2026-11-30' && c.active === true)).toBe(true);
    expect(texto()).toContain('30/11/2026');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/financeiroTela.behavior.test.js`
Expected: FAIL ("Failed to resolve import").

- [ ] **Passo 3: implementar `AcoesFinanceiro.jsx`**

```jsx
// src/views/financeiro/AcoesFinanceiro.jsx
// Abre a janela da ação escolhida na tela Financeiro, com as parcelas do
// cliente lidas na hora (useLeadTitulos), porque as listas da tela só têm as
// vencidas e as do período. A tela monta este componente com uma key por
// abertura, então a leitura de um cliente nunca aparece na janela de outro.
// Enquanto as parcelas não chegam, nada abre.
import { useLeadTitulos } from '../../hooks/useLeadTitulos.js';
import { ReceberTitulosModal } from '../../modals/ReceberTitulosModal.jsx';
import { CancelarTituloModal } from '../../modals/CancelarTituloModal.jsx';
import { TrocarVencimentoModal } from '../../modals/TrocarVencimentoModal.jsx';
import { RenegociarModal } from '../../modals/RenegociarModal.jsx';
import { NovaCobrancaModal } from '../../modals/NovaCobrancaModal.jsx';

export function AcoesFinanceiro({ acao, db, appUser, leadsById, contratosById, contratos, onFechar }) {
  const titulosDoLead = useLeadTitulos({ db, leadId: acao.leadId || null, active: Boolean(acao.leadId) });
  const fechar = () => onFechar(false);
  const feito = () => onFechar(true);
  const lead = acao.leadId ? leadsById.get(acao.leadId) || { id: acao.leadId, name: '' } : null;
  if (acao.tipo === 'nova') return <NovaCobrancaModal db={db} lead={lead} appUser={appUser} contratos={contratos} onClose={fechar} onDone={feito} />;
  if (!titulosDoLead) return null;
  const titulo = titulosDoLead.find((t) => t.id === acao.tituloId) || null;
  if (!titulo) return null;
  const doMesmo = titulosDoLead.filter((t) => t.status === 'aberto' && (t.contratoId ?? null) === (acao.contratoId ?? null));
  const contrato = acao.contratoId ? contratosById.get(acao.contratoId) || null : null;
  const comum = { db, lead, appUser, onClose: fechar, onDone: feito };
  if (acao.tipo === 'receber') return <ReceberTitulosModal {...comum} titulo={titulo} titulos={doMesmo} contrato={contrato} marcados={acao.marcados} />;
  if (acao.tipo === 'trocar') return <TrocarVencimentoModal {...comum} titulo={titulo} contrato={contrato} />;
  if (acao.tipo === 'renegociar') return <RenegociarModal {...comum} contrato={contrato} titulos={doMesmo} marcados={acao.marcados} />;
  if (acao.tipo === 'cancelar') return <CancelarTituloModal {...comum} titulo={titulo} contrato={contrato} />;
  return null;
}
```

- [ ] **Passo 4: implementar `FinanceiroView.jsx`**

```jsx
// src/views/financeiro/FinanceiroView.jsx
// A tela Financeiro (spec 2026-12-01-financeiro-contas-a-receber; mockup opção
// C): o cabeçalho dos painéis com a pílula Consultor e o Nova cobrança, a
// faixa de três números e as abas Cobrar, A receber e Caixa do dia, no
// endereço (sub). Os filtros moram no endereço (useScreenParams, tabela
// financeiro). Esta casca lê e repassa; as contas são as de
// telaFinanceiro.js e de cobranca.js.
//
// Leitura, toda presa ao portão de ociosidade (listenersActive): as vencidas
// (a fila), os abertos da janela da aba A receber (fora dela, a desta semana),
// os pagos de hoje (Entrou hoje e o cartão ao lado da fila), os pagos do dia
// escolhido no Caixa (só quando ele não é hoje), a soma do que está em aberto
// (só sem Consultor escolhido) e os leads dos títulos. Os contratos vêm do
// useGeneralConfig, que o App já assina.
import { useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { FilterBar } from '../dashboard/DashFilterBar.jsx';
import { ConsultoresControl } from '../relatorios/RelatoriosToolbar.jsx';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useTitulosAbertosEntre, useTitulosPagosNoDia, useTitulosVencidos, useTotaisAReceber } from '../../hooks/useTitulosFinanceiro.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { isSeller } from '../../lib/acesso.js';
import { hojeEmBrasilia } from '../../lib/financeiro/titulos.js';
import { caixaDoDia, itensDaFila } from '../../lib/financeiro/cobranca.js';
import { PERIODO_PADRAO, doRecorte, janelaAReceber, numerosDaFaixa } from '../../lib/financeiro/telaFinanceiro.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { CobrarAba } from './CobrarAba.jsx';
import { AReceberAba } from './AReceberAba.jsx';
import { CaixaAba } from './CaixaAba.jsx';
import { AcoesFinanceiro } from './AcoesFinanceiro.jsx';
import { BOTAO_CHEIO } from './estilos.js';

const ABAS = ['cobrar', 'a-receber', 'caixa'];
const TAB_TRIGGER = 'h-10 flex-none rounded-t-lg px-3 text-[13.5px] font-medium text-muted-foreground hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground after:rounded-full after:bg-brand-600 group-data-[orientation=horizontal]/tabs:after:bottom-[-1px]';
const PAINEL = 'outline-none';

export function FinanceiroView({ db, appUser, usersList, listenersActive = true, aba = null, onAba }) {
  const relogio = useMinuteClock();
  const hoje = hojeEmBrasilia(relogio);
  const abaAtual = ABAS.includes(aba) ? aba : 'cobrar';
  const { contratos } = useGeneralConfig();
  const contratosById = useMemo(() => new Map((contratos || []).map((c) => [c.id, c])), [contratos]);
  const users = useMemo(() => (usersList || []).filter((u) => u?.id && isSeller(u)), [usersList]);
  const people = useMemo(() => users.map((u) => ({ id: u.id, name: u.name || 'Sem nome' })), [users]);
  const ctx = useMemo(() => ({ users, podeResp: true, respPadrao: [], hoje }), [users, hoje]);
  const [params, setParams] = useScreenParams('financeiro', ctx);
  const { resp, periodoAReceber, de, ate, diaCaixa } = params;
  const filtrado = resp.length > 0;

  // Fora da aba A receber, a janela é a desta semana: é ela que dá o "vence
  // esta semana" da fila vazia e o A receber com Consultor escolhido.
  const janela = janelaAReceber(abaAtual === 'a-receber' ? { periodo: periodoAReceber, de, ate } : {}, hoje);
  const outroDia = abaAtual === 'caixa' && diaCaixa !== hoje;
  const vencidasQ = useTitulosVencidos({ db, hoje, active: listenersActive });
  const periodoQ = useTitulosAbertosEntre({ db, de: janela.de, ate: janela.ate, active: listenersActive });
  const hojeQ = useTitulosPagosNoDia({ db, dia: hoje, active: listenersActive });
  const diaQ = useTitulosPagosNoDia({ db, dia: diaCaixa, active: listenersActive && outroDia });
  const [versao, setVersao] = useState(0);
  const totais = useTotaisAReceber({ db, active: listenersActive && !filtrado, versao });

  const vencidas = useMemo(() => doRecorte(vencidasQ.titulos, resp, contratosById), [vencidasQ.titulos, resp, contratosById]);
  const doPeriodo = useMemo(() => doRecorte(periodoQ.titulos, resp, contratosById), [periodoQ.titulos, resp, contratosById]);
  const pagosHoje = useMemo(() => doRecorte(hojeQ.titulos, resp, contratosById), [hojeQ.titulos, resp, contratosById]);
  const pagosDia = useMemo(() => (outroDia ? doRecorte(diaQ.titulos, resp, contratosById) : pagosHoje), [outroDia, diaQ.titulos, resp, contratosById, pagosHoje]);
  const fila = useMemo(() => (vencidas ? itensDaFila(vencidas, { hoje, contratosById }) : null), [vencidas, hoje, contratosById]);
  const caixaHoje = useMemo(() => (pagosHoje ? caixaDoDia(pagosHoje) : null), [pagosHoje]);
  const caixaDia = useMemo(() => (pagosDia ? caixaDoDia(pagosDia) : null), [pagosDia]);
  const semana = doPeriodo && abaAtual !== 'a-receber'
    ? { centavos: doPeriodo.reduce((s, t) => s + (Number(t.valorCentavos) || 0), 0), qtd: doPeriodo.length }
    : null;
  const leadsById = useLeadsPorId({
    db,
    enabled: listenersActive,
    ids: [...(vencidas || []), ...(doPeriodo || []), ...(pagosHoje || []), ...(outroDia ? pagosDia || [] : [])].map((t) => t.leadId),
  });
  const numeros = numerosDaFaixa({ totais, vencidas, periodo: doPeriodo, pagosHoje, filtrado, rotuloPeriodo: janela.rotulo });
  const erroLeitura = vencidasQ.erro || periodoQ.erro || hojeQ.erro || diaQ.erro;

  // A ação aberta. O `n` é a key do AcoesFinanceiro: cada abertura começa do zero.
  const [acao, setAcao] = useState(null);
  const contador = useRef(0);
  const voltarFoco = useRef(null);
  const painelRef = useRef(null);
  const abrirAcao = (a) => {
    voltarFoco.current = document.activeElement;
    contador.current += 1;
    setAcao({ ...a, n: contador.current });
  };
  const fecharAcao = (gravou) => {
    setAcao(null);
    if (gravou) setVersao((v) => v + 1);
    const alvo = voltarFoco.current;
    setTimeout(() => {
      if (alvo?.isConnected) alvo.focus();
      else painelRef.current?.focus();
    }, 0);
  };

  const trocarAba = (id) => onAba?.(id === 'cobrar' ? null : id, screenParamsQuery('financeiro', params, ctx));
  const filaQtd = fila?.length || 0;

  return (
    <div className="-m-4 font-sans md:-m-8">
      <FilterBar title="Financeiro" subline="Quem deve, o que vence e o que entrou.">
        <ConsultoresControl resp={resp} people={people} onResp={(ids) => setParams({ resp: ids })} />
        <button type="button" onClick={() => abrirAcao({ tipo: 'nova', leadId: null })} className={BOTAO_CHEIO}>
          <Plus size={15} aria-hidden="true" /> Nova cobrança
        </button>
      </FilterBar>

      <div className="flex flex-col gap-5 px-4 pb-10 md:px-8">
        <FaixaFinanceiro numeros={numeros} />
        {erroLeitura && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
            Não deu para ler as parcelas. Recarregue a página.
          </p>
        )}
        <Tabs value={abaAtual} onValueChange={trocarAba} className="gap-5">
          <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
            <TabsTrigger value="cobrar" className={TAB_TRIGGER}>
              Cobrar
              {filaQtd > 0 && (
                <span className="ml-1.5 rounded-full bg-rose-500/12 px-1.5 text-[11.5px] font-bold text-rose-700 dark:text-rose-300">
                  {filaQtd}<span className="sr-only"> {filaQtd === 1 ? 'cliente em atraso' : 'clientes em atraso'}</span>
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="a-receber" className={TAB_TRIGGER}>A receber</TabsTrigger>
            <TabsTrigger value="caixa" className={TAB_TRIGGER}>Caixa do dia</TabsTrigger>
          </TabsList>
          {/* O painel leva tabIndex -1 (o Radix o põe no Tab) e recebe o foco
              quando o botão que abriu a janela sumiu (o item saiu da fila). */}
          <TabsContent value="cobrar" ref={abaAtual === 'cobrar' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <CobrarAba fila={fila} leadsById={leadsById} contratosById={contratosById} hoje={hoje} appUser={appUser} caixaHoje={caixaHoje} semana={semana} onAcao={abrirAcao} />
          </TabsContent>
          <TabsContent value="a-receber" ref={abaAtual === 'a-receber' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <AReceberAba
              titulos={doPeriodo}
              hoje={hoje}
              janela={janela}
              onPeriodo={(p) => setParams({ periodoAReceber: p, de: null, ate: null })}
              onIntervalo={(d, a) => setParams({ de: d, ate: a, periodoAReceber: PERIODO_PADRAO })}
              leadsById={leadsById}
              contratosById={contratosById}
              appUser={appUser}
              onAcao={abrirAcao}
            />
          </TabsContent>
          <TabsContent value="caixa" ref={abaAtual === 'caixa' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <CaixaAba caixa={caixaDia} dia={diaCaixa} hoje={hoje} onDia={(d) => setParams({ diaCaixa: d })} leadsById={leadsById} contratosById={contratosById} />
          </TabsContent>
        </Tabs>
      </div>

      {acao && (
        <AcoesFinanceiro
          key={acao.n}
          acao={acao}
          db={db}
          appUser={appUser}
          leadsById={leadsById}
          contratosById={contratosById}
          contratos={contratos}
          onFechar={fecharAcao}
        />
      )}
    </div>
  );
}
```

Confira o caminho de import das `Tabs`: as Rotinas usam `@/components/ui/tabs`; use o mesmo alias se o relativo `../../components/ui/tabs.jsx` não resolver no Vitest.

- [ ] **Passo 5: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/financeiroTela.behavior.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js src/lib/__tests__/fundoDaPagina.test.js && npx eslint src/views/financeiro`
Expected: PASS e lint limpo. O `filtrosNoEndereco.sweep.test.js` reprova `key={...}` com `resp`, `periodo` ou `dias`: as keys desta tela são `troca`, `acao.n`, `g.dia`, `t.id` e `i.chave`, que não estão na lista.

- [ ] **Passo 6: commit**

```bash
git add src/views/financeiro/AcoesFinanceiro.jsx src/views/financeiro/FinanceiroView.jsx src/lib/__tests__/financeiroTela.behavior.test.js
git commit -m "feat: tela Financeiro com cabeçalho, faixa, abas e janelas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 11: ligar a tela no App

**Files:**
- Modify: `src/App.jsx` (import de lucide na linha 3, imports das views perto da linha 123, menu de trabalho perto da linha 1767, título do cabeçalho perto da linha 1864, conteúdo perto da linha 2062)
- Test: `src/lib/__tests__/professorShell.test.js`

- [ ] **Passo 1: teste que falha**

No teste "o menu de trabalho mostra cada item pelo sidebarNav", acrescente `['financeiro', 'Financeiro']` à lista `itens`, depois de `['clientes', 'Clientes']`. E acrescente:

```js
  // O Financeiro (spec 2026-12-01) fica logo depois de Clientes e antes da
  // Meta diária, acende pela tela aberta e manda a aba e a query pelo goToSub.
  it('Financeiro fica entre Clientes e Meta diária, e a tela recebe a aba do endereço', () => {
    const menu = app.slice(app.indexOf('>Workspace</div>'), app.indexOf('>Administração</div>'));
    const clientes = menu.indexOf('label="Clientes"');
    const financeiro = menu.indexOf('label="Financeiro"');
    const meta = menu.indexOf('label="Meta diária"');
    expect(financeiro).toBeGreaterThan(clientes);
    expect(financeiro).toBeLessThan(meta);
    const item = menu.slice(menu.lastIndexOf('{nav.financeiro && ', financeiro), menu.indexOf('/>', financeiro));
    expect(item).toContain("href={menuHref('financeiro')}");
    expect(item).toContain("active={activeTab === 'financeiro'}");
    expect(app).toContain("import { FinanceiroView } from './views/financeiro/FinanceiroView.jsx';");
    expect(app).toContain("{activeTab === 'financeiro' && 'Financeiro'}");
    expect(app).toMatch(/\{activeTab === 'financeiro' && <FinanceiroView [^>]*aba=\{sub\}[^>]*onAba=\{\(id, query\) => goToSub\('financeiro', id, undefined, query\)\}[^>]*\/>\}/);
    expect(app).toMatch(/<FinanceiroView [^>]*listenersActive=\{listenersActive\}/);
  });
```

- [ ] **Passo 2: rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/professorShell.test.js`
Expected: FAIL.

- [ ] **Passo 3: implementar**

Na linha 3 de `src/App.jsx`, acrescente `Wallet` à lista de ícones do `lucide-react`.

Junto do import da `RelatoriosView`:

```js
import { FinanceiroView } from './views/financeiro/FinanceiroView.jsx';
```

No menu de trabalho, logo depois da linha do item Clientes (`{nav.clientes && <SidebarItem … label="Clientes" … />}`):

```jsx
                {nav.financeiro && <SidebarItem icon={<Wallet className="w-[18px] h-[18px]" />} label="Financeiro" href={menuHref('financeiro')} onNavigate={closeDrawer} active={activeTab === 'financeiro'} />}
```

No título do cabeçalho, logo depois de `{activeTab === 'clientes' && 'Clientes'}`:

```jsx
              {activeTab === 'financeiro' && 'Financeiro'}
```

No conteúdo, logo depois da linha da `ClientsView`:

```jsx
              {/* Financeiro (spec 2026-12-01): a aba vem do endereço (sub), e
                  trocar de aba leva a query (o Consultor continua escolhido). */}
              {activeTab === 'financeiro' && <FinanceiroView db={db} appUser={appUser} usersList={usersList} listenersActive={listenersActive} aba={sub} onAba={(id, query) => goToSub('financeiro', id, undefined, query)} />}
```

O `GeneralConfigContext.Provider` do App envolve o conteúdo, então a tela lê os contratos sem prop nova. Confira com `grep -n "GeneralConfigContext.Provider" src/App.jsx` que a linha nova fica dentro dele.

- [ ] **Passo 4: rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/professorShell.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js src/lib/__tests__/protecaoDeErro.sweep.test.js src/lib/__tests__/leadLinkSweep.test.js && npm run lint`
Expected: PASS e lint limpo.

- [ ] **Passo 5: commit**

```bash
git add src/App.jsx src/lib/__tests__/professorShell.test.js
git commit -m "feat: menu e tela Financeiro no app

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 12: documentação

**Files:**
- Modify: `CLAUDE.md` (do Stronilead): uma seção nova depois de "Financeiro do cliente", e uma linha em "Endereço de cada tela"

- [ ] **Passo 1: seção nova**

Logo depois do último item da seção "## Financeiro do cliente" (o parágrafo de testes), acrescente:

```markdown
## Financeiro da academia (tela)

O menu Financeiro (`/<academia>/financeiro`), só com o Stronix 2.0, para gestor e consultor, que veem a academia inteira. O professor não abre (não está em `PROFESSOR_SCREENS`). Spec em `docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md`, mockup opção C em `docs/superpowers/specs/mockups/2026-12-01-financeiro-contas-a-receber.html` e plano em `docs/superpowers/plans/2026-12-01-financeiro-02-tela.md`. As janelas (Trocar vencimento, Renegociar e Nova cobrança), as gravações e as regras são do PR 1.

- **Endereço:** abas `cobrar` (o endereço curto), `a-receber` e `caixa` (`FINANCEIRO_SUBS`). Filtros na tabela `financeiro` do `screenParams.js`: `resp` (ausente é a equipe toda, para todos), `periodo` (`hoje`, `semana` padrão, `mes`), `de` e `ate` (intervalo livre de até 92 dias, que ganha do atalho) e `dia` (o dia do Caixa, nunca depois de hoje, padrão hoje). Trocar de aba leva a query. Nada de nome nem valor no endereço.
- **As contas da tela** moram em `src/lib/financeiro/telaFinanceiro.js`, puro: a janela da aba A receber (os atalhos começam hoje; Esta semana vai até domingo), o recorte por consultor (o `consultantId` do contrato; na avulsa, o `criadoPorId`), a fila com o Pular, os textos de cada título e os três números da faixa. A fila, a frase, a mensagem do Conversar, o agrupamento por dia e o caixa são do `cobranca.js` (PR 1).
- **Leitura** (`useTitulosFinanceiro.js`, toda presa ao `listenersActive`): as vencidas (`status == 'aberto'` e `vencimento < hoje`), os abertos da janela (fora da aba A receber, a desta semana), os pagos de hoje e, só no Caixa de outro dia, os pagos daquele dia (`recebimento.data ==`), todas ao vivo; e a soma do que está em aberto pelo `getAggregateFromServer` (`sum` e `count`), só sem Consultor escolhido, relida a cada gravação feita na tela (`versao`) e a cada volta do portão. Os leads vêm por id, em lotes de 30, com a memória da sessão (`useLeadsPorId`). Nenhum índice novo: (status, vencimento) já existia.
- **A faixa:** A receber é a soma do servidor; com Consultor escolhido, é a soma da lista do período, e a linha de baixo diz qual ("12 parcelas, esta semana"), porque a soma do servidor não sabe o dono do contrato. Vencido sai sempre da lista das vencidas, com o número de clientes. Entrou hoje soma `recebimento.valorCentavos` dos pagos de hoje. A soma que falha mostra "—", e a lista que falha mostra um aviso acima das abas.
- **A fila (aba Cobrar):** um item por cliente e contrato (as avulsas do cliente são um item à parte), do atraso mais antigo para o mais novo. O Agora fica parado como na Meta: a tela guarda a chave do item, e só a troca a linha da fila (que é botão), o Pular ou o item sumir. Pular vale só nesta aba e só hoje, sem gravar. A troca anima com o `meta-entra` e leva o foco ao Agora. Ações: Conversar (o `ConversarMenu`, com a mensagem pronta no WhatsApp ou no `/chamar` do Stronizap, nunca enviada sozinha), Receber (a vencida mais antiga como título, todas as vencidas do item marcadas pela prop `marcados` do `ReceberTitulosModal` e as em aberto do mesmo contrato na lista), Trocar vencimento (a vencida mais antiga) e Renegociar (só em item de contrato). As parcelas do cliente são lidas na hora pelo `useLeadTitulos` (`AcoesFinanceiro`, com uma key por abertura). Fila vazia: "Ninguém em atraso." com o que vence esta semana. Ao lado, o caixa de hoje (`CaixaResumo`).
- **A receber:** os títulos em aberto da janela, por dia de vencimento, com o total do dia. Cada linha tem Receber e o menu ⋯ (`MenuDaParcela`: Receber, Trocar vencimento, Renegociar só em contrato, Abrir ficha e, só para o gestor, Cancelar parcela), que roda a ação depois de o menu fechar.
- **Caixa do dia:** o dia pelas setas (a próxima trava em hoje, com `aria-disabled`), a barra e as linhas por forma, o total, quanto cada pessoa recebeu e a lista dos recebimentos. Só relatório: sem fechamento nem trava do dia.
- **Foco:** fechar uma janela devolve o foco a quem a abriu; se ele saiu da tela (o item saiu da fila), vai ao painel da aba (`tabIndex={-1}`).
- **Testes:** `telaFinanceiro.test.js`, `useTitulosFinanceiro.test.js`, `useLeadsPorId.test.js`, `financeiroCaixa.behavior.test.js`, `financeiroCobrar.behavior.test.js`, `financeiroAReceber.behavior.test.js` e `financeiroTela.behavior.test.js` (jsdom), mais as listas de `routes.test.js`, `sidebarNav.test.js`, `screenParams.test.js` e `professorShell.test.js`.
```

- [ ] **Passo 2: linha no endereço**

Na seção "## Endereço de cada tela", no item que lista as sub-telas no caminho ("**Sub-tela no caminho: …**"), acrescente ao fim da lista entre parênteses: `e /financeiro/<aba> (cobrar, a-receber e caixa, com Cobrar como o endereço curto)`.

- [ ] **Passo 3: humanizer e commit**

Releia os dois trechos com o humanizer (sem travessão no meio da frase, sem jargão de tela que o Johnny não use).

```bash
git add CLAUDE.md
git commit -m "docs: tela Financeiro no CLAUDE.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Tarefa 13: verificação final

**Files:** nenhum.

- [ ] **Passo 1: a verificação de base, igual ao CI**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde. O build não pode crescer o pedaço `vendor` com pacote novo (este PR não traz nenhum).

- [ ] **Passo 2: o lockfile não mudou**

Run: `git diff origin/main --stat -- package.json package-lock.json`
Expected: nenhuma linha.

---

### Tarefa 14: olhar no navegador

**Files:** nenhum (o harness local não entra no commit).

- [ ] **Passo 1:** subir o harness local do Vite com o Firebase falso (como em "Harness no navegador sem login", na memória do projeto), com um gestor e um consultor com `tenantModules: ['faltosos']`, uns 6 títulos vencidos de 3 contratos e 1 avulsa, 5 abertos nesta semana e 4 pagos hoje em formas diferentes. Nunca apontar para o Firestore de produção.
- [ ] **Passo 2:** conferir, nos temas claro e escuro, a 1280 px, a 768 px e a 375 px:
  - o item Financeiro no menu, entre Clientes e Meta diária, e ausente para o professor;
  - a faixa com os três números, sem rolagem de lado na página;
  - na Cobrar, o Agora com a frase, as ações quebrando linha no celular, a fila Depois e o caixa de hoje embaixo no celular e ao lado no computador;
  - escolher uma linha da fila, Pular, abrir e fechar o Conversar, o Receber com as vencidas marcadas, e o foco voltando ao lugar certo (Tab depois de fechar a janela);
  - na A receber, os grupos por dia, o menu ⋯ (gestor vê Cancelar, consultor não), o balão do período com a recusa de 93 dias;
  - no Caixa, as setas, a próxima travada em hoje, a tabela rolando de lado dentro do cartão no celular;
  - a pílula Consultor recortando fila, listas e números, e o F5 mantendo aba e filtros;
  - com o movimento reduzido ligado, a troca do Agora sem animação.
- [ ] **Passo 3:** anotar no PR o que foi visto e o que não deu para ver (o teste logado com dado real fica para o Johnny no preview).

---

## Pontos em aberto

- **A janela de Esta semana** começa hoje e vai até domingo (decisão 1). A spec só diz "Esta semana (padrão)". Se o Johnny quiser a semana de segunda a domingo, inclusive os dias já vencidos dela, a mudança é só no `janelaAReceber`.
- **O A receber com Consultor escolhido** soma a lista do período, não tudo o que a pessoa tem em aberto (decisão 3, leitura literal da spec). Somar tudo pediria ler todos os títulos em aberto da academia.
- **Formas do PR 1:** este plano assume os nomes e as formas da tabela do topo. A Tarefa 0 confere; se o PR 1 mudar, ajuste as peças deste PR.
- **Teste logado.** Nada disto foi visto com dado real. Vale abrir no preview com a STRONIX: a fila com uma cliente de verdade em atraso, um Receber pela fila, uma troca de vencimento e o caixa do dia batendo com o da Next Fit.
