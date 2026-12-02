# Perfis de acesso, PR 2: perfis no servidor

> **Para quem executa:** use superpowers:executing-plans (ou subagent-driven-development) e siga as tarefas na ordem. Os passos usam `- [ ]`.

**Objetivo:** o servidor passa a gravar os perfis de acesso e a copiar cada perfil para o cadastro das pessoas dele (`stronix_users.acesso`). O navegador não grava nada disso. Ainda não há tela: ela é o PR 3.

**Spec:** `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md` ("Onde fica e quem grava" e "As ações do servidor"). **Visão geral:** `2026-12-01-perfis-de-acesso-00-visao-geral.md`.

**Arquitetura:** as contas puras ficam num arquivo novo, `src/lib/perfis.js`, que só importa `acesso.js`. As leituras do servidor ficam em `api/_perfis.js`. As três ações novas (`perfil-salvar`, `perfil-apagar` e `perfil-atribuir`) moram no `api/admin-users.js`, ao lado do `set-role`, sem criar função nova: continuam 11 de 12. A troca de papel do `set-role` vira uma função interna (`aplicarPapel`), que o `perfil-atribuir` também usa quando o perfil muda o tipo.

**Stack:** Node na Vercel, firebase-admin, Vitest com o banco falso da `api/`.

---

## Decisões deste plano (para o Johnny conferir)

1. **O Gestor não entra nem sai por perfil.** O `perfil-atribuir` recusa dar o perfil Gestor e recusa mexer em quem é gestor, como o `set-role` faz hoje. O gestor continua entrando por convite.
2. **O "O que a pessoa faz" dos perfis Consultor e Professor não muda.** Eles são o padrão de cada papel, e o `set-role` depende disso.
3. **O `set-role` passa a gravar a cópia do perfil padrão do papel novo.** Hoje, quem vira professor pelo `set-role` ficaria com a cópia do perfil de consultor, e o `can` daria a ele as permissões de consultor. Agora, quem vira professor recebe a cópia do perfil Professor: a salva pela academia ou, sem ela, a de fábrica.
4. **Quem entra na equipe já entra com um perfil** (pedido do Johnny, 02/12/2026). O `create` e o aceite do convite sempre gravam o `acesso`: a cópia do perfil escolhido ou, se ninguém escolheu, a do perfil padrão do papel, salvo pela academia ou de fábrica. Nenhum cadastro novo fica sem perfil. O pedido sem perfil continua aceito neste PR, porque a tela de hoje não manda o perfil e cadastrar gente na STRONIX não pode parar até o PR 3. No PR 3, a gaveta Cadastrar pessoa e o convite tornam a escolha do perfil obrigatória. O gestor fica no perfil Gestor, que é fixo e não tem cópia.
5. **`create` e `invite-create` aceitam `perfilId` junto com o `role` de hoje** e recusam a combinação que não bate ("O perfil escolhido não combina com o papel."). Assim a ordem das conferências de hoje fica igual. A tela do PR 3 manda os dois.
6. **O convite guarda só o `perfilId`.** A cópia é feita no aceite, com o perfil daquele momento. Se o perfil sumiu ou mudou de tipo, o aceite recusa: "Este convite não vale mais. Peça um convite novo ao gestor."
7. **A sessão só é encerrada para quem teve as permissões ou o alcance mudados de fato.** Salvar o perfil Consultor igual ao de fábrica não derruba ninguém.
8. **O `cfg.equipe` ainda não cadastra pessoas pelo servidor.** Neste PR, `create` e `invite-create` continuam só do gestor. O coordenador com `cfg.equipe` fica para o PR 3, junto com a tela.
9. **Apagar perfil com convite pendente não é barrado.** Quem barra é o aceite (decisão 6).

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/perfis.js` (novo) | Contas puras: id do perfil de cada pessoa, normalizar o perfil salvo, a cópia, o que se grava, comparar cópias, se a mudança atinge a pessoa, e os textos |
| `src/lib/__tests__/perfis.test.js` (novo) | Testes das contas |
| `src/lib/__tests__/perfisImports.test.js` (novo) | Trava: `perfis.js` só importa `acesso.js` |
| `api/_perfis.js` (novo) | Leituras do servidor: perfil, perfis da academia, equipe, cópia padrão do papel, recusa e sessões |
| `api/admin-users.js` | `aplicarPapel` tirado do `set-role`, as três ações, `perfilId` no `create` |
| `api/invite-create.js` | `perfilId` no convite |
| `api/invite-accept.js` | A cópia no cadastro novo |
| `api/__tests__/perfisDeAcesso.test.js` (novo) | As três ações e o `set-role` com perfis |
| `api/__tests__/equipeConvite.test.js` | Convite e `create` com perfil |
| `firestore.rules` | `acessoKept()` e a coleção `stronix_perfis` |
| `src/lib/__tests__/perfisRules.test.js` (novo) | Texto da regra |
| `CLAUDE.md` | A seção dos perfis |

---

### Tarefa 1: as contas puras (`src/lib/perfis.js`)

**Arquivos:** criar `src/lib/perfis.js`, `src/lib/__tests__/perfis.test.js` e `src/lib/__tests__/perfisImports.test.js`.

- [ ] **Passo 1: escrever o teste que falha**

`src/lib/__tests__/perfis.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { ROLES, ACTIONS, PERFIS_FABRICA, CATALOGO_IDS } from '../acesso.js';
import {
  PERFIL_GESTOR, roleDoTipo, perfilPadraoDoPapel, perfilIdDe, perfilDe,
  copiaDoPerfil, copiaIgual, perfilParaGravar, mudaParaAPessoa, nomesUsadosPor,
} from '../perfis.js';

describe('perfis: quem está em qual perfil', () => {
  it('o tipo dá o papel', () => {
    expect(roleDoTipo('vende')).toBe(ROLES.CONSULTOR);
    expect(roleDoTipo('aula')).toBe(ROLES.PROFESSOR);
  });

  it('o perfil padrão de cada papel', () => {
    expect(perfilPadraoDoPapel(ROLES.CONSULTOR)).toBe('consultor');
    expect(perfilPadraoDoPapel(ROLES.PROFESSOR)).toBe('professor');
    expect(perfilPadraoDoPapel(ROLES.GESTOR)).toBeNull();
    expect(perfilPadraoDoPapel(undefined)).toBe('consultor');
  });

  it('o perfil da pessoa é o da cópia; sem cópia, o padrão do papel; o gestor é sempre Gestor', () => {
    expect(perfilIdDe({ role: 'consultant', acesso: { perfilId: 'estagiario' } })).toBe('estagiario');
    expect(perfilIdDe({ role: 'consultant' })).toBe('consultor');
    expect(perfilIdDe({ role: 'professor' })).toBe('professor');
    expect(perfilIdDe({ role: 'admin', acesso: { perfilId: 'estagiario' } })).toBe(PERFIL_GESTOR);
  });
});

describe('perfis: o perfil salvo', () => {
  it('sem documento, o de fábrica vale; outro id sem documento não existe', () => {
    const p = perfilDe('consultor', null);
    expect(p).toMatchObject({ id: 'consultor', nome: 'Consultor', tipo: 'vende', fabrica: true, salvo: false, versao: 0 });
    expect(p.permissoes).toEqual(PERFIS_FABRICA.consultor.permissoes);
    expect(perfilDe('estagiario', null)).toBeNull();
  });

  it('limpa o que veio salvo: permissão fora do catálogo, alcance desconhecido e tipo do de fábrica', () => {
    const p = perfilDe('professor', { nome: 'Professor', tipo: 'vende', permissoes: ['tela.clientes', 'nada.disso'], alcance: { clientes: 'meu', x: 'meu', leads: 'tudo' }, versao: 3 });
    expect(p.tipo).toBe('aula');
    expect(p.permissoes).toEqual(['tela.clientes']);
    expect(p.alcance).toEqual({ clientes: 'meu' });
    expect(p.versao).toBe(3);
    expect(p.salvo).toBe(true);
  });

  it('as permissões saem na ordem do catálogo, sem repetir', () => {
    const p = perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.LEAD_CRIAR, ACTIONS.TELA_LEADS, ACTIONS.LEAD_CRIAR] });
    expect(p.permissoes).toEqual(CATALOGO_IDS.filter((x) => [ACTIONS.LEAD_CRIAR, ACTIONS.TELA_LEADS].includes(x)));
  });
});

describe('perfis: a cópia', () => {
  const estagiario = perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, versao: 2 });

  it('leva o id, as permissões, o alcance e a versão', () => {
    expect(copiaDoPerfil(estagiario)).toEqual({ perfilId: 'estagiario', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, versao: 2 });
  });

  it('compara cópias sem depender da ordem das chaves', () => {
    const a = copiaDoPerfil(estagiario);
    expect(copiaIgual(a, { versao: 2, alcance: { leads: 'meu' }, permissoes: [ACTIONS.TELA_LEADS], perfilId: 'estagiario' })).toBe(true);
    expect(copiaIgual(a, { ...a, versao: 3 })).toBe(false);
    expect(copiaIgual(a, undefined)).toBe(false);
    expect(copiaIgual(undefined, null)).toBe(true);
  });

  it('a mudança atinge a pessoa só quando muda o que ela pode ou vê', () => {
    const fabrica = copiaDoPerfil(perfilDe('consultor', null));
    expect(mudaParaAPessoa({ role: 'consultant' }, fabrica)).toBe(false);
    expect(mudaParaAPessoa({ role: 'consultant' }, copiaDoPerfil(estagiario))).toBe(true);
    expect(mudaParaAPessoa({ role: 'consultant', acesso: copiaDoPerfil(estagiario) }, null)).toBe(true);
    expect(mudaParaAPessoa({ role: 'consultant', acesso: fabrica }, { ...fabrica, versao: 9 })).toBe(false);
  });
});

describe('perfis: o que se grava', () => {
  it('nome sem espaço nas pontas, versão seguinte e marca de fábrica', () => {
    const g = perfilParaGravar({ nome: '  Estagiário ', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS, 'x'], alcance: { leads: 'meu' } }, { id: 'p1', anterior: { versao: 4 } });
    expect(g).toEqual({ nome: 'Estagiário', tipo: 'vende', permissoes: [ACTIONS.TELA_LEADS], alcance: { leads: 'meu' }, fabrica: false, versao: 5 });
  });

  it('perfil de fábrica guarda o tipo de fábrica e começa na versão 1', () => {
    const g = perfilParaGravar({ nome: 'Consultor', tipo: 'aula', permissoes: [] }, { id: 'consultor', anterior: null });
    expect(g).toMatchObject({ tipo: 'vende', fabrica: true, versao: 1 });
  });

  it('os nomes usados contam os outros perfis e o Gestor', () => {
    const perfis = [perfilDe('consultor', null), perfilDe('estagiario', { nome: 'Estagiário', tipo: 'vende', permissoes: [] })];
    expect(nomesUsadosPor(perfis, 'estagiario')).toEqual(['Consultor', 'Gestor']);
  });
});
```

`src/lib/__tests__/perfisImports.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// A api/ lê src/lib/perfis.js direto. Um import que chegue a pacote derruba o
// admin-users.js na Vercel, como no rotinasImports.test.js.
describe('perfis.js não importa pacote', () => {
  it('só importa acesso.js', () => {
    const texto = readFileSync(fileURLToPath(new URL('../perfis.js', import.meta.url)), 'utf8');
    const imports = [...texto.matchAll(/^import [\s\S]*? from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports).toEqual(['./acesso.js']);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run src/lib/__tests__/perfis.test.js src/lib/__tests__/perfisImports.test.js`
Esperado: FAIL, porque `../perfis.js` não existe.

- [ ] **Passo 3: escrever `src/lib/perfis.js`**

```js
// Contas dos perfis de acesso que a tela e o servidor dividem (spec
// docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md). O catálogo e
// o `can` moram em acesso.js; aqui fica o que liga o perfil ao cadastro da
// pessoa. Só importa acesso.js, porque a api/ lê este arquivo
// (perfisImports.test.js).
import {
  ROLES, roleOf, AREAS, CATALOGO_IDS, PERFIS_FABRICA, permissoesDe, alcanceDe,
} from './acesso.js';

export const PERFIS_PATH = 'stronix_perfis';
export const PERFIL_GESTOR = 'gestor';
export const PERFIL_SALVAR_ACTION = 'perfil-salvar';
export const PERFIL_APAGAR_ACTION = 'perfil-apagar';
export const PERFIL_ATRIBUIR_ACTION = 'perfil-atribuir';

const AREAS_COM_ALCANCE = AREAS.filter((a) => a.alcance).map((a) => a.id);

export const PERFIL_MESSAGES = Object.freeze({
  moduloDesligado: 'Os perfis de acesso só existem com o Stronix 2.0.',
  soGestor: 'Só o gestor mexe nos perfis de acesso.',
  naoExiste: 'Esse perfil não existe mais. Atualize a tela.',
  invalido: 'Perfil inválido.',
  tipoFabrica: 'O que a pessoa faz não muda nos perfis Consultor e Professor.',
  tipoComGente: (n) => `Esse perfil tem ${n} ${n === 1 ? 'pessoa' : 'pessoas'}. Passe todas para outro perfil antes de mudar o que ele faz.`,
  apagarFabrica: 'Os perfis Consultor e Professor não se apagam. Dá para voltar ao padrão.',
  apagarComGente: (n) => `Esse perfil tem ${n} ${n === 1 ? 'pessoa' : 'pessoas'}. Passe todas para outro perfil antes de apagar.`,
  gestorFixo: 'O perfil Gestor não se dá por aqui. O gestor entra por convite.',
  gestorNaoMuda: 'O perfil do gestor não muda por aqui.',
  proprio: 'Você não pode trocar o seu próprio perfil.',
  naoCombina: 'O perfil escolhido não combina com o papel.',
  conviteVencido: 'Este convite não vale mais. Peça um convite novo ao gestor.',
});

export const roleDoTipo = (tipo) => (tipo === 'aula' ? ROLES.PROFESSOR : ROLES.CONSULTOR);

// O perfil que vale para quem está no papel e não tem cópia. O gestor não tem.
export function perfilPadraoDoPapel(role) {
  const r = roleOf({ role });
  if (r === ROLES.GESTOR) return null;
  return r === ROLES.PROFESSOR ? 'professor' : 'consultor';
}

// Em qual perfil a pessoa está: o da cópia gravada ou o padrão do papel.
export function perfilIdDe(user) {
  if (roleOf(user) === ROLES.GESTOR) return PERFIL_GESTOR;
  const id = user?.acesso?.perfilId;
  return typeof id === 'string' && id ? id : perfilPadraoDoPapel(user?.role);
}

function alcanceLimpo(alcance) {
  const out = {};
  for (const k of AREAS_COM_ALCANCE) if (alcance?.[k] === 'meu') out[k] = 'meu';
  return out;
}
const permissoesLimpas = (lista) => CATALOGO_IDS.filter((p) => Array.isArray(lista) && lista.includes(p));

// O perfil como as contas usam. `dados` é o documento de stronix_perfis, ou
// null. Sem documento, os de fábrica valem como estão no código; outro id sem
// documento não existe (null). O tipo dos de fábrica nunca muda.
export function perfilDe(id, dados) {
  const fab = PERFIS_FABRICA[id] || null;
  if (!dados) {
    return fab ? { id, nome: fab.nome, tipo: fab.tipo, permissoes: [...fab.permissoes], alcance: {}, fabrica: true, versao: 0, salvo: false } : null;
  }
  return {
    id,
    nome: String(dados.nome || fab?.nome || ''),
    tipo: fab ? fab.tipo : (dados.tipo === 'aula' ? 'aula' : 'vende'),
    permissoes: permissoesLimpas(dados.permissoes),
    alcance: alcanceLimpo(dados.alcance),
    fabrica: !!fab,
    versao: Number.isInteger(dados.versao) ? dados.versao : 0,
    salvo: true,
  };
}

// O que vai para stronix_users.acesso.
export const copiaDoPerfil = (perfil) => ({
  perfilId: perfil.id,
  permissoes: [...perfil.permissoes],
  alcance: { ...perfil.alcance },
  versao: perfil.versao,
});

const chaveDaCopia = (c) => (c
  ? JSON.stringify([c.perfilId ?? null, [...(c.permissoes || [])].sort(), Object.entries(c.alcance || {}).sort(), c.versao ?? null])
  : null);
export const copiaIgual = (a, b) => chaveDaCopia(a) === chaveDaCopia(b);

// O documento de stronix_perfis, sem quem gravou nem quando (quem grava junta).
export function perfilParaGravar(entrada, { id, anterior }) {
  const fab = PERFIS_FABRICA[id] || null;
  return {
    nome: String(entrada?.nome || '').trim(),
    tipo: fab ? fab.tipo : (entrada?.tipo === 'aula' ? 'aula' : 'vende'),
    permissoes: permissoesLimpas(entrada?.permissoes),
    alcance: alcanceLimpo(entrada?.alcance),
    fabrica: !!fab,
    versao: (Number.isInteger(anterior?.versao) ? anterior.versao : 0) + 1,
  };
}

// A cópia nova muda o que a pessoa pode ou vê? A versão sozinha não conta. É o
// que decide se a sessão dela é encerrada. `copia` null quer dizer sem cópia.
export function mudaParaAPessoa(user, copia) {
  const depois = { ...user, acesso: copia ?? undefined };
  const efeito = (u) => JSON.stringify([[...permissoesDe(u)].sort(), AREAS_COM_ALCANCE.map((k) => alcanceDe(u, k))]);
  return efeito(user) !== efeito(depois);
}

// Os nomes que o perfil `exceptoId` não pode repetir, com o Gestor.
export const nomesUsadosPor = (perfis, exceptoId) => [
  ...perfis.filter((p) => p.id !== exceptoId).map((p) => p.nome),
  'Gestor',
];
```

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run src/lib/__tests__/perfis.test.js src/lib/__tests__/perfisImports.test.js`
Esperado: PASS.

- [ ] **Passo 5: commit**

```bash
git add src/lib/perfis.js src/lib/__tests__/perfis.test.js src/lib/__tests__/perfisImports.test.js
git commit -m "feat: contas dos perfis de acesso"
```

---

### Tarefa 2: as leituras do servidor (`api/_perfis.js`)

**Arquivos:** criar `api/_perfis.js`. Os testes vêm nas Tarefas 3 a 7, pelas ações.

- [ ] **Passo 1: escrever `api/_perfis.js`**

```js
// Leituras dos perfis de acesso no servidor (spec 2026-12-01). As contas
// moram em src/lib/perfis.js; aqui só o que lê o Firestore.
import { adminDb, adminAuth } from './_firebaseAdmin.js';
import { dataCollection, usersCollection, resolveTargetVerdict, TARGET_OK, isTenantAdmin } from './_auth.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { PERFIS_PATH, PERFIL_MESSAGES, perfilDe, perfilPadraoDoPapel, copiaDoPerfil } from '../src/lib/perfis.js';

export const perfisCol = (tenantId) => dataCollection(tenantId, PERFIS_PATH);

// O perfil salvo ou, se ainda não foi salvo, o de fábrica. null quando não existe.
export async function lerPerfil(tenantId, perfilId) {
  const snap = await perfisCol(tenantId).doc(perfilId).get();
  return perfilDe(perfilId, snap.exists ? snap.data() : null);
}

// Os perfis salvos mais os de fábrica que ainda não foram salvos.
export async function perfisDaAcademia(tenantId) {
  const snap = await perfisCol(tenantId).get();
  const salvos = new Map(snap.docs.map((d) => [d.id, d.data()]));
  const ids = new Set([...salvos.keys(), 'consultor', 'professor']);
  return [...ids].map((id) => perfilDe(id, salvos.get(id) ?? null)).filter(Boolean);
}

// A equipe inteira da academia, com a ref de cada cadastro.
export async function equipeDaAcademia(tenantId) {
  const snap = await usersCollection(tenantId).get();
  return snap.docs.map((d) => ({ ...d.data(), id: d.id, ref: d.ref }));
}

// A cópia de quem entra no papel sem perfil escolhido: a do perfil padrão,
// salvo pela academia ou de fábrica. Ninguém entra sem perfil (decisão 4). Só
// o gestor fica sem cópia (null): o perfil dele é fixo.
export async function copiaPadraoDoPapel(tenantId, role) {
  const id = perfilPadraoDoPapel(role);
  return id ? copiaDoPerfil(await lerPerfil(tenantId, id)) : null;
}

// Gestor da academia com o Stronix 2.0, ou a recusa pronta.
export async function recusaDosPerfis(auth) {
  if (!(await isTenantAdmin(auth.tenantId, auth.uid))) return { status: 403, error: PERFIL_MESSAGES.soGestor };
  const t = await adminDb.collection('tenants').doc(auth.tenantId).get();
  if (!hasModule(t.exists ? t.data() : null, MODULES.FALTOSOS)) return { status: 403, error: PERFIL_MESSAGES.moduloDesligado };
  return null;
}

// Encerra as sessões, uma conta por vez, só das contas desta academia. A falha
// de uma não para as outras. Devolve quantas foram encerradas.
export async function encerrarSessoes(tenantId, authUids) {
  let feitas = 0;
  for (const uid of new Set(authUids)) {
    try {
      if ((await resolveTargetVerdict(uid, tenantId)) !== TARGET_OK) continue;
      await adminAuth.revokeRefreshTokens(uid);
      feitas += 1;
    } catch (err) {
      console.error('perfis: a sessão não foi encerrada.', { academia: tenantId, conta: uid, codigo: err?.code || null });
    }
  }
  return feitas;
}
```

Conferir antes que `dataCollection`, `TARGET_OK` e `resolveTargetVerdict` são exportados por `api/_auth.js` (o `admin-users.js` já os importa de lá).

- [ ] **Passo 2: commit**

```bash
git add api/_perfis.js
git commit -m "feat: leituras dos perfis de acesso no servidor"
```

---

### Tarefa 3: `aplicarPapel` e a cópia padrão no `set-role`

**Arquivos:** modificar `api/admin-users.js` (o `handleSetRole`, hoje nas linhas 377 a 527). Teste em `api/__tests__/perfisDeAcesso.test.js` (novo).

- [ ] **Passo 1: criar o arquivo de teste com o banco falso**

Criar `api/__tests__/perfisDeAcesso.test.js`. O cabeçalho é cópia literal das linhas 1 a 192 do `api/__tests__/equipeDesligar.test.js` (imports, `banco`, `contas`, `cobranca`, os quatro `vi.mock`, `EQUIPE`, `CATALOGO`, `cadastro`, `professorDe`, `semear`, `resposta`, `chamar` e o `beforeEach`/`afterEach`), com três mudanças:

1. Dos imports de cima ficam só o do `vitest` e `import adminUsers from '../admin-users.js';`. Saem os de `teamRoles`, `_horarioDeBrasilia` e `professorHistory`.
2. O `tx` do `runTransaction` do mock ganha o `delete`:
   ```js
   delete: (alvo) => { gravacoes.push([alvo, null, 'delete']); return tx; },
   ```
   e o laço do fim passa a ser:
   ```js
   for (const [alvo, dados, tipo] of gravacoes) await (tipo === 'set' ? alvo.set(dados) : tipo === 'delete' ? alvo.delete() : alvo.update(dados));
   ```
3. Depois do `afterEach`, acrescentar:

```js
const PERFIS = `artifacts/${T}/public/data/stronix_perfis`;
const LEADS = `artifacts/${T}/public/data/stronix_leads`;
const perfil = (id) => banco.docs.get(`${PERFIS}/${id}`);
const salvar = (p) => chamar(adminUsers, { action: 'perfil-salvar', perfil: p });
const apagar = (perfilId) => chamar(adminUsers, { action: 'perfil-apagar', perfilId });
const atribuir = (extra) => chamar(adminUsers, { action: 'perfil-atribuir', ...extra });
const estagiario = { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' } };
```

E o primeiro bloco de testes, do `set-role`:

```js
describe('set-role com perfis', () => {
  it('quem vira professor recebe a cópia do perfil Professor salvo', async () => {
    banco.docs.set(`${PERFIS}/professor`, { nome: 'Professor', tipo: 'aula', permissoes: ['tela.clientes', 'cadastro.editar'], alcance: {}, fabrica: true, versao: 2 });
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'professor', permissoes: ['tela.clientes', 'cadastro.editar'], alcance: {}, versao: 2 });
  });

  it('sem perfil salvo, recebe a cópia do Professor de fábrica', async () => {
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await chamar(adminUsers, { action: 'set-role', userDocId: 'uid-ana', role: 'professor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'professor', permissoes: ['tela.clientes'], alcance: {}, versao: 0 });
    expect(cadastro('uid-ana').role).toBe('professor');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js`
Esperado: FAIL nos dois testes (o `acesso` continua o de antes).

- [ ] **Passo 3: tirar o miolo do `handleSetRole` para `aplicarPapel`**

No `api/admin-users.js`:

1. Nos imports, acrescentar:
   ```js
   import { copiaPadraoDoPapel } from './_perfis.js';
   import { mudaParaAPessoa } from '../src/lib/perfis.js';
   ```
2. No `handleSetRole`, trocar tudo da linha `const change = planRoleChange(member, { role, professorId });` até o `return res.status(200).json({ ok: true, changed: true, role: change.role, isExtra: decision.isExtra === true });` (inclusive) por:
   ```js
   const r = await aplicarPapel({ auth, ref, snap, member, from, verdict, role, professorId, allowExtra });
   return res.status(r.status).json(r.body);
   ```
3. Criar, logo depois do `handleSetRole`, a função com o trecho tirado. Cada `return res.status(X).json(Y)` vira `return { status: X, body: Y }`. O começo dela:

```js
// A troca de papel, com as recusas e os passos de sempre (vaga, professor
// ligado, carteira, tarefas delegadas, rotinas). O set-role e o perfil-atribuir
// chamam. `acesso` é a cópia do perfil que a pessoa passa a ter; sem ela
// (set-role), vale a cópia do perfil padrão do papel novo, ou nenhuma.
async function aplicarPapel({ auth, ref, snap, member, from, verdict, role, professorId, allowExtra, acesso }) {
  if (role === ROLES.PROFESSOR) {
    const bad = professorIdProblem(professorId);
    if (bad) return { status: bad.status, body: { error: bad.error } };
  }
  const change = planRoleChange(member, { role, professorId });
  if (!change) return { status: 200, body: { ok: true, changed: false } };
```

   Em seguida vem o resto do trecho tirado, igual, com três mudanças:

   (a) Antes do `await ref.update(...)`, calcular a cópia (o papel novo nunca é gestor, então ela sempre existe):
   ```js
   const acessoNovo = acesso !== undefined ? acesso : await copiaPadraoDoPapel(auth.tenantId, change.role);
   ```
   (b) As duas formas do `ref.update` ganham `acesso: acessoNovo`:
   ```js
   await ref.update(change.role === ROLES.PROFESSOR
     ? { role: ROLES.PROFESSOR, professorId: change.professorId, dailyVolumeTarget: admin.firestore.FieldValue.delete(), acesso: acessoNovo }
     : { role: ROLES.CONSULTOR, professorId: admin.firestore.FieldValue.delete(), acesso: acessoNovo });
   ```
   (c) A condição de encerrar a sessão passa a ser `verdict === TARGET_OK && (from !== change.role || mudaParaAPessoa(member, acessoNovo))`.

   O fim devolve `{ status: 200, body: { ok: true, changed: true, role: change.role, isExtra: decision.isExtra === true } }`.

- [ ] **Passo 4: rodar os testes da troca de papel**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js api/__tests__/professorAccess.test.js api/__tests__/equipeDesligar.test.js`
Esperado: PASS. Se algum teste do `professorAccess.test.js` comparar o `update` inteiro do cadastro, a única diferença aceita é o `acesso` apagado. Nesse caso, acertar o teste e anotar no commit.

- [ ] **Passo 5: commit**

```bash
git add api/admin-users.js api/__tests__/perfisDeAcesso.test.js
git commit -m "feat: troca de papel grava a cópia do perfil padrão"
```

---

### Tarefa 4: `perfil-salvar`

**Arquivos:** modificar `api/admin-users.js` e `api/__tests__/perfisDeAcesso.test.js`.

- [ ] **Passo 1: escrever os testes que falham**

Acrescentar ao `perfisDeAcesso.test.js`:

```js
describe('perfil-salvar', () => {
  it('só o gestor salva', async () => {
    banco.sessao = { uid: 'uid-ana', tenantId: T, superAdmin: false };
    const res = await salvar(estagiario);
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe('Só o gestor mexe nos perfis de acesso.');
  });

  it('sem o Stronix 2.0, recusa', async () => {
    semear({ modules: [] });
    const res = await salvar(estagiario);
    expect(res.statusCode).toBe(403);
    expect(res.body.error).toBe('Os perfis de acesso só existem com o Stronix 2.0.');
  });

  it('perfil novo nasce com a versão 1 e ninguém dentro', async () => {
    const res = await salvar(estagiario);
    expect(res.statusCode).toBe(200);
    expect(perfil(res.body.perfilId)).toMatchObject({ nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' }, fabrica: false, versao: 1, atualizadoPorId: 'gestor-1' });
    expect(res.body.pessoas).toBe(0);
  });

  it('nome repetido, sem contar acento e caixa, e o nome Gestor são recusados', async () => {
    expect((await salvar({ ...estagiario, nome: 'consultor' })).statusCode).toBe(400);
    const r = await salvar({ ...estagiario, nome: 'GESTOR' });
    expect(r.statusCode).toBe(400);
    expect(r.body.error).toBe('Já existe um perfil com esse nome.');
  });

  it('permissão fora do catálogo é recusada', async () => {
    expect((await salvar({ ...estagiario, permissoes: ['tela.leads', 'apagar.tudo'] })).statusCode).toBe(400);
  });

  it('salvar o Consultor copia para quem está nele e encerra só a sessão de quem mudou', async () => {
    const res = await salvar({ id: 'consultor', nome: 'Consultor', tipo: 'vende', permissoes: ['tela.leads'], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'consultor', permissoes: ['tela.leads'], alcance: {}, versao: 1 });
    expect(cadastro('uid-bia').acesso.perfilId).toBe('consultor');
    expect(cadastro('gestor-1').acesso).toBeUndefined();
    expect(contas.revokeRefreshTokens.mock.calls.map((c) => c[0]).sort()).toEqual(['uid-ana', 'uid-bia']);
  });

  it('salvar o Consultor igual ao de fábrica não encerra sessão', async () => {
    const { PERFIS_FABRICA } = await import('../../src/lib/acesso.js');
    const res = await salvar({ id: 'consultor', nome: 'Consultor', tipo: 'vende', permissoes: [...PERFIS_FABRICA.consultor.permissoes], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso.versao).toBe(1);
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('o tipo dos perfis de fábrica não muda', async () => {
    const res = await salvar({ id: 'consultor', nome: 'Consultor', tipo: 'aula', permissoes: [] });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('O que a pessoa faz não muda nos perfis Consultor e Professor.');
  });

  it('mudar o tipo de um perfil com gente dentro é recusado', async () => {
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: {}, fabrica: false, versao: 1 });
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'estag', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await salvar({ id: 'estag', ...estagiario, tipo: 'aula' });
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esse perfil tem 1 pessoa. Passe todas para outro perfil antes de mudar o que ele faz.');
  });

  it('id que não existe dá 404, e o id gestor é inválido', async () => {
    expect((await salvar({ id: 'sumiu', ...estagiario })).statusCode).toBe(404);
    expect((await salvar({ id: 'gestor', ...estagiario })).statusCode).toBe(400);
  });

  it('copia em grupos de até 400 pessoas', async () => {
    for (let i = 0; i < 401; i += 1) banco.docs.set(`${EQUIPE}/c-${i}`, { name: `C${i}`, role: 'consultant' });
    const res = await salvar({ id: 'consultor', nome: 'Consultor', tipo: 'vende', permissoes: ['tela.leads'], alcance: {} });
    expect(res.statusCode).toBe(200);
    expect(res.body.pessoas).toBe(403);
    expect(cadastro('c-400').acesso.perfilId).toBe('consultor');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js -t perfil-salvar`
Esperado: FAIL com "Ação inválida" (400).

- [ ] **Passo 3: escrever a ação**

No `api/admin-users.js`:

1. Imports, somando aos da Tarefa 3 (juntar com os imports que já existem dos mesmos arquivos):
   ```js
   import { perfisCol, lerPerfil, perfisDaAcademia, equipeDaAcademia, recusaDosPerfis, encerrarSessoes } from './_perfis.js';
   import {
     PERFIL_SALVAR_ACTION, PERFIL_APAGAR_ACTION, PERFIL_ATRIBUIR_ACTION, PERFIL_GESTOR, PERFIL_MESSAGES,
     perfilDe, perfilIdDe, copiaDoPerfil, copiaIgual, perfilParaGravar, nomesUsadosPor, roleDoTipo,
   } from '../src/lib/perfis.js';
   import { ROLES, roleOf, problemaDoPerfil, PERFIS_FABRICA } from '../src/lib/acesso.js';
   ```
2. No `switch` do handler: `case PERFIL_SALVAR_ACTION: return handlePerfilSalvar(req, res);`
3. Perto das constantes do topo: `const LOTE_PERFIS = 400;`
4. No fim do arquivo:

```js
// ---- perfis de acesso (spec 2026-12-01) ----

// Grava a cópia nas pessoas do perfil, em grupos de LOTE_PERFIS, cada grupo
// numa transação que relê o cadastro: quem saiu do perfil no meio do caminho
// não recebe a cópia. Encerra a sessão só de quem teve a permissão ou o
// alcance mudados.
async function copiarParaMembros(tenantId, perfilId, membros, copia) {
  let gravados = 0;
  const encerrar = [];
  for (let i = 0; i < membros.length; i += LOTE_PERFIS) {
    const grupo = membros.slice(i, i + LOTE_PERFIS);
    const feito = await adminDb.runTransaction(async (tx) => {
      const snaps = await Promise.all(grupo.map((m) => tx.get(m.ref)));
      const g = [];
      const e = [];
      snaps.forEach((s, k) => {
        if (!s.exists) return;
        const u = s.data() || {};
        if (perfilIdDe(u) !== perfilId || copiaIgual(u.acesso, copia)) return;
        tx.update(grupo[k].ref, { acesso: copia });
        g.push(grupo[k].id);
        if (u.authUid && mudaParaAPessoa(u, copia)) e.push(u.authUid);
      });
      return { g, e };
    });
    gravados += feito.g.length;
    encerrar.push(...feito.e);
  }
  const encerradas = await encerrarSessoes(tenantId, encerrar);
  return { gravados, encerradas };
}

async function handlePerfilSalvar(req, res) {
  try {
    const auth = await verifyRequest(req);
    if (!auth || !auth.tenantId) return res.status(401).json({ error: 'Não autenticado.' });
    const entrada = req.body?.perfil;
    const id = entrada?.id ?? null;
    if (!entrada || typeof entrada !== 'object' || (id !== null && (!isDocId(id) || id === PERFIL_GESTOR))) {
      return res.status(400).json({ error: PERFIL_MESSAGES.invalido });
    }
    const recusa = await recusaDosPerfis(auth);
    if (recusa) return res.status(recusa.status).json({ error: recusa.error });

    const perfis = await perfisDaAcademia(auth.tenantId);
    const anterior = id ? perfis.find((p) => p.id === id) ?? null : null;
    if (id && !anterior) return res.status(404).json({ error: PERFIL_MESSAGES.naoExiste });
    if (anterior?.fabrica && entrada.tipo !== anterior.tipo) return res.status(400).json({ error: PERFIL_MESSAGES.tipoFabrica });
    const problema = problemaDoPerfil(entrada, { nomesUsados: nomesUsadosPor(perfis, id), comModulo: true });
    if (problema) return res.status(400).json({ error: problema });

    const membros = id ? (await equipeDaAcademia(auth.tenantId)).filter((u) => perfilIdDe(u) === id) : [];
    if (anterior && anterior.tipo !== entrada.tipo && membros.length > 0) {
      return res.status(409).json({ error: PERFIL_MESSAGES.tipoComGente(membros.length) });
    }

    const ref = id ? perfisCol(auth.tenantId).doc(id) : perfisCol(auth.tenantId).doc();
    const dados = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const novo = {
        ...perfilParaGravar(entrada, { id: ref.id, anterior: snap.exists ? snap.data() : null }),
        atualizadoPorId: auth.uid,
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      };
      tx.set(ref, novo);
      return novo;
    });
    const { gravados, encerradas } = await copiarParaMembros(auth.tenantId, ref.id, membros, copiaDoPerfil(perfilDe(ref.id, dados)));
    console.info('perfil-salvar', { academia: auth.tenantId, perfil: ref.id, versao: dados.versao, pessoas: gravados, sessoesEncerradas: encerradas, por: auth.uid });
    return res.status(200).json({ ok: true, perfilId: ref.id, versao: dados.versao, pessoas: gravados, sessoesEncerradas: encerradas });
  } catch (error) {
    console.error('perfil-salvar', error);
    return res.status(500).json({ error: 'Erro interno ao salvar o perfil.' });
  }
}
```

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js`
Esperado: PASS.

- [ ] **Passo 5: commit**

```bash
git add api/admin-users.js api/__tests__/perfisDeAcesso.test.js
git commit -m "feat: ação perfil-salvar com a cópia para quem está no perfil"
```

---

### Tarefa 5: `perfil-apagar`

**Arquivos:** modificar `api/admin-users.js` e `api/__tests__/perfisDeAcesso.test.js`.

- [ ] **Passo 1: escrever os testes que falham**

```js
describe('perfil-apagar', () => {
  beforeEach(() => {
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: {}, fabrica: false, versao: 1 });
  });

  it('apaga o perfil sem ninguém dentro', async () => {
    const res = await apagar('estag');
    expect(res.statusCode).toBe(200);
    expect(perfil('estag')).toBeUndefined();
  });

  it('perfil com gente dentro não se apaga', async () => {
    banco.docs.set(`${EQUIPE}/uid-ana`, { ...cadastro('uid-ana'), acesso: { perfilId: 'estag', permissoes: ['tela.leads'], alcance: {}, versao: 1 } });
    const res = await apagar('estag');
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Esse perfil tem 1 pessoa. Passe todas para outro perfil antes de apagar.');
    expect(perfil('estag')).toBeDefined();
  });

  it('perfis de fábrica e o Gestor não se apagam', async () => {
    expect((await apagar('consultor')).body.error).toBe('Os perfis Consultor e Professor não se apagam. Dá para voltar ao padrão.');
    expect((await apagar('gestor')).statusCode).toBe(400);
  });

  it('perfil que não existe dá 404', async () => {
    expect((await apagar('sumiu')).statusCode).toBe(404);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js -t perfil-apagar`
Esperado: FAIL ("Ação inválida").

- [ ] **Passo 3: escrever a ação**

No `switch`: `case PERFIL_APAGAR_ACTION: return handlePerfilApagar(req, res);`

```js
// shortcut: alguém posto no perfil entre a contagem e o delete fica com a
// cópia de um perfil apagado (o can segue a cópia); vale uma transação sobre a
// equipe se isso acontecer na prática.
async function handlePerfilApagar(req, res) {
  try {
    const auth = await verifyRequest(req);
    if (!auth || !auth.tenantId) return res.status(401).json({ error: 'Não autenticado.' });
    const { perfilId } = req.body || {};
    if (!isDocId(perfilId) || perfilId === PERFIL_GESTOR) return res.status(400).json({ error: PERFIL_MESSAGES.invalido });
    if (PERFIS_FABRICA[perfilId]) return res.status(400).json({ error: PERFIL_MESSAGES.apagarFabrica });
    const recusa = await recusaDosPerfis(auth);
    if (recusa) return res.status(recusa.status).json({ error: recusa.error });
    if (!(await lerPerfil(auth.tenantId, perfilId))) return res.status(404).json({ error: PERFIL_MESSAGES.naoExiste });
    const membros = (await equipeDaAcademia(auth.tenantId)).filter((u) => perfilIdDe(u) === perfilId);
    if (membros.length > 0) return res.status(409).json({ error: PERFIL_MESSAGES.apagarComGente(membros.length) });
    await perfisCol(auth.tenantId).doc(perfilId).delete();
    console.info('perfil-apagar', { academia: auth.tenantId, perfil: perfilId, por: auth.uid });
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('perfil-apagar', error);
    return res.status(500).json({ error: 'Erro interno ao apagar o perfil.' });
  }
}
```

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js`
Esperado: PASS.

- [ ] **Passo 5: commit**

```bash
git add api/admin-users.js api/__tests__/perfisDeAcesso.test.js
git commit -m "feat: ação perfil-apagar"
```

---

### Tarefa 6: `perfil-atribuir`

**Arquivos:** modificar `api/admin-users.js` e `api/__tests__/perfisDeAcesso.test.js`.

- [ ] **Passo 1: escrever os testes que falham**

```js
describe('perfil-atribuir', () => {
  beforeEach(() => {
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, fabrica: false, versao: 3 });
    banco.docs.set(`${PERFIS}/monitor`, { nome: 'Monitor', tipo: 'aula', permissoes: ['tela.clientes'], alcance: {}, fabrica: false, versao: 1 });
  });

  it('mesmo tipo: grava a cópia e encerra a sessão', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'estag' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana').acesso).toEqual({ perfilId: 'estag', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, versao: 3 });
    expect(cadastro('uid-ana').role).toBe('consultant');
    expect(contas.revokeRefreshTokens).toHaveBeenCalledWith('uid-ana');
  });

  it('o mesmo perfil de novo não grava nada', async () => {
    await atribuir({ userDocId: 'uid-ana', perfilId: 'estag' });
    contas.revokeRefreshTokens.mockClear();
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'estag' });
    expect(res.body.changed).toBe(false);
    expect(contas.revokeRefreshTokens).not.toHaveBeenCalled();
  });

  it('de vende para aula passa pela troca de papel e grava papel, professor e cópia juntos', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(200);
    expect(cadastro('uid-ana')).toMatchObject({ role: 'professor', professorId: 'prof-lu', acesso: { perfilId: 'monitor', versao: 1 } });
  });

  it('de vende para aula sem professor do cadastro é recusado', async () => {
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor' });
    expect(res.statusCode).toBe(400);
    expect(cadastro('uid-ana').role).toBe('consultant');
  });

  it('de vende para aula com carteira é recusado, como no set-role', async () => {
    banco.docs.set(`${LEADS}/l1`, { name: 'Lead', consultantId: 'uid-ana' });
    const res = await atribuir({ userDocId: 'uid-ana', perfilId: 'monitor', professorId: 'prof-lu' });
    expect(res.statusCode).toBe(409);
    expect(cadastro('uid-ana').acesso).toBeUndefined();
  });

  it('o perfil Gestor, o próprio gestor e a si mesmo são recusados', async () => {
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'gestor' })).body.error).toBe('O perfil Gestor não se dá por aqui. O gestor entra por convite.');
    banco.docs.set(`${EQUIPE}/gestor-2`, { name: 'G2', authUid: 'gestor-2', role: 'admin' });
    expect((await atribuir({ userDocId: 'gestor-2', perfilId: 'estag' })).body.error).toBe('O perfil do gestor não muda por aqui.');
    expect((await atribuir({ userDocId: 'gestor-1', perfilId: 'estag' })).statusCode).toBe(400);
  });

  it('perfil que não existe dá 404', async () => {
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'sumiu' })).statusCode).toBe(404);
  });

  it('sem o Stronix 2.0, recusa', async () => {
    semear({ modules: [] });
    expect((await atribuir({ userDocId: 'uid-ana', perfilId: 'consultor' })).statusCode).toBe(403);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js -t perfil-atribuir`
Esperado: FAIL ("Ação inválida").

- [ ] **Passo 3: escrever a ação**

No `switch`: `case PERFIL_ATRIBUIR_ACTION: return handlePerfilAtribuir(req, res);`

```js
// Troca o perfil de uma pessoa. Quando o perfil muda o papel (vende para aula
// ou o contrário), passa pela troca de papel inteira (aplicarPapel), com as
// recusas do set-role. Senão, só grava a cópia.
async function handlePerfilAtribuir(req, res) {
  try {
    const auth = await verifyRequest(req);
    if (!auth || !auth.tenantId) return res.status(401).json({ error: 'Não autenticado.' });
    const { userDocId, perfilId, professorId, allowExtra } = req.body || {};
    if (!isDocId(userDocId) || !isDocId(perfilId)) return res.status(400).json({ error: 'Campos obrigatórios: userDocId, perfilId.' });
    if (perfilId === PERFIL_GESTOR) return res.status(400).json({ error: PERFIL_MESSAGES.gestorFixo });
    const recusa = await recusaDosPerfis(auth);
    if (recusa) return res.status(recusa.status).json({ error: recusa.error });

    const ref = usersCollection(auth.tenantId).doc(userDocId);
    const snap = await ref.get();
    if (!snap.exists) return res.status(404).json({ error: 'Usuário não encontrado neste tenant.' });
    const member = snap.data() || {};
    if (snap.id === auth.uid || member.authUid === auth.uid) return res.status(400).json({ error: PERFIL_MESSAGES.proprio });
    const from = roleOf(member);
    if (from === ROLES.GESTOR) return res.status(400).json({ error: PERFIL_MESSAGES.gestorNaoMuda });
    const verdict = await resolveTargetVerdict(member.authUid || null, auth.tenantId);
    if (verdict === TARGET_FOREIGN || verdict === TARGET_SUPERADMIN) {
      const denied = targetVerdictError(verdict);
      return res.status(denied.status).json({ error: denied.error });
    }

    const perfil = await lerPerfil(auth.tenantId, perfilId);
    if (!perfil) return res.status(404).json({ error: PERFIL_MESSAGES.naoExiste });
    const copia = copiaDoPerfil(perfil);
    const role = roleDoTipo(perfil.tipo);
    const trocaProfessor = role === ROLES.PROFESSOR && typeof professorId === 'string' && professorId !== (member.professorId || '');
    if (role !== from || trocaProfessor) {
      const r = await aplicarPapel({
        auth, ref, snap, member, from, verdict, role,
        professorId: role === ROLES.PROFESSOR ? (professorId ?? member.professorId) : undefined,
        allowExtra, acesso: copia,
      });
      return res.status(r.status).json(r.body);
    }

    if (copiaIgual(member.acesso, copia)) return res.status(200).json({ ok: true, changed: false });
    await ref.update({ acesso: copia });
    const encerradas = verdict === TARGET_OK && member.authUid && mudaParaAPessoa(member, copia)
      ? await encerrarSessoes(auth.tenantId, [member.authUid])
      : 0;
    console.info('perfil-atribuir', { academia: auth.tenantId, cadastro: snap.id, perfil: perfilId, por: auth.uid, sessoesEncerradas: encerradas });
    return res.status(200).json({ ok: true, changed: true, role });
  } catch (error) {
    console.error('perfil-atribuir', error);
    return res.status(500).json({ error: 'Erro interno ao trocar o perfil.' });
  }
}
```

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run api/__tests__/perfisDeAcesso.test.js api/__tests__/professorAccess.test.js`
Esperado: PASS.

- [ ] **Passo 5: commit**

```bash
git add api/admin-users.js api/__tests__/perfisDeAcesso.test.js
git commit -m "feat: ação perfil-atribuir"
```

---

### Tarefa 7: o perfil no cadastro e no convite

**Arquivos:** modificar `api/admin-users.js` (`handleCreate`), `api/invite-create.js`, `api/invite-accept.js` e `api/__tests__/equipeConvite.test.js`.

- [ ] **Passo 1: escrever os testes que falham**

No fim do `api/__tests__/equipeConvite.test.js`:

```js
describe('perfil de acesso no cadastro e no convite', () => {
  const PERFIS = `artifacts/${T}/public/data/stronix_perfis`;
  beforeEach(() => {
    banco.docs.set(`tenants/${T}`, { ...banco.docs.get(`tenants/${T}`), modules: ['faltosos'] });
    banco.docs.set(`${PERFIS}/estag`, { nome: 'Estagiário', tipo: 'vende', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, fabrica: false, versao: 2 });
  });

  it('create com perfil grava a cópia', async () => {
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA, role: 'consultant', perfilId: 'estag' });
    expect(res.statusCode).toBe(200);
    expect(cadastro(res.body.authUid).acesso).toEqual({ perfilId: 'estag', permissoes: ['tela.leads'], alcance: { leads: 'meu' }, versao: 2 });
  });

  it('create com perfil de outro tipo é recusado', async () => {
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA, role: 'professor', professorId: 'prof-lu', perfilId: 'estag' });
    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe('O perfil escolhido não combina com o papel.');
  });

  it('create sem perfil, com o Consultor salvo, grava a cópia dele', async () => {
    banco.docs.set(`${PERFIS}/consultor`, { nome: 'Consultor', tipo: 'vende', permissoes: ['tela.leads', 'tela.clientes'], alcance: {}, fabrica: true, versao: 4 });
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA });
    expect(cadastro(res.body.authUid).acesso).toMatchObject({ perfilId: 'consultor', versao: 4 });
  });

  it('ninguém entra sem perfil: create sem perfil e sem o Consultor salvo grava o de fábrica', async () => {
    const { PERFIS_FABRICA } = await import('../../src/lib/acesso.js');
    const res = await chamar(adminUsers, { action: 'create', name: 'Lia', email: 'lia@academia.com', password: SENHA });
    expect(cadastro(res.body.authUid).acesso).toEqual({ perfilId: 'consultor', permissoes: [...PERFIS_FABRICA.consultor.permissoes], alcance: {}, versao: 0 });
  });

  it('ninguém entra sem perfil: convite sem perfil grava o padrão do papel no aceite', async () => {
    const convite = await chamar(inviteCreate, { email: 'lia@academia.com', role: 'consultant' });
    await aceitar(convite.body.token);
    const novo = [...banco.docs.entries()].find(([k, d]) => k.startsWith(`${LOGINS}/`) && d.email === 'lia@academia.com')[1];
    expect(novo.acesso.perfilId).toBe('consultor');
  });

  it('o gestor que entra por convite fica no perfil Gestor, sem cópia', async () => {
    const convite = await chamar(inviteCreate, { email: 'g@academia.com', role: 'admin' });
    await aceitar(convite.body.token);
    const novo = [...banco.docs.entries()].find(([k, d]) => k.startsWith(`${LOGINS}/`) && d.email === 'g@academia.com')[1];
    expect(novo.role).toBe('admin');
    expect(novo.acesso).toBeUndefined();
  });

  it('convite com perfil: o aceite grava a cópia do perfil daquele momento', async () => {
    const convite = await chamar(inviteCreate, { email: 'lia@academia.com', role: 'consultant', perfilId: 'estag' });
    expect(convite.statusCode).toBe(200);
    banco.docs.set(`${PERFIS}/estag`, { ...banco.docs.get(`${PERFIS}/estag`), versao: 3 });
    const res = await aceitar(convite.body.token);
    expect(res.statusCode).toBe(200);
    const novo = [...banco.docs.entries()].find(([k, d]) => k.startsWith(`${LOGINS}/`) && d.email === 'lia@academia.com')[1];
    expect(novo.acesso).toMatchObject({ perfilId: 'estag', versao: 3 });
  });

  it('convite com perfil apagado depois: o aceite recusa sem criar conta', async () => {
    const convite = await chamar(inviteCreate, { email: 'lia@academia.com', role: 'consultant', perfilId: 'estag' });
    banco.docs.delete(`${PERFIS}/estag`);
    const res = await aceitar(convite.body.token);
    expect(res.statusCode).toBe(409);
    expect(res.body.error).toBe('Este convite não vale mais. Peça um convite novo ao gestor.');
    expect(contas.createUser).not.toHaveBeenCalled();
  });

  it('convite de gestor não aceita perfil', async () => {
    const res = await chamar(inviteCreate, { email: 'g@academia.com', role: 'admin', perfilId: 'estag' });
    expect(res.statusCode).toBe(400);
  });
});
```

Antes de rodar, conferir no topo do arquivo o nome do mock de contas (`contas`), se o `semear` já põe o `tenants/${T}` e se o banco falso dele faz consulta por coleção inteira. Se o `chamar` ou o `aceitar` tiverem outro nome, usar o do arquivo.

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run api/__tests__/equipeConvite.test.js -t "perfil de acesso"`
Esperado: FAIL (o `acesso` não é gravado e o perfil de outro tipo passa).

- [ ] **Passo 3: o `create`**

No `handleCreate` do `api/admin-users.js`:

1. Ler `perfilId` do corpo, junto com os outros campos.
2. Logo depois da conferência do `fichaId`, conferir o formato:
   ```js
   const comPerfil = perfilId !== undefined && perfilId !== null && perfilId !== '';
   if (comPerfil && (!isDocId(perfilId) || perfilId === PERFIL_GESTOR)) return res.status(400).json({ error: PERFIL_MESSAGES.invalido });
   ```
3. Logo depois do `getSeatUsage` (antes do `professorLinkRefusal`), resolver a cópia:
   ```js
   let acesso = null;
   if (comPerfil) {
     if (!hasModule(seats.modules, MODULES.FALTOSOS)) return res.status(403).json({ error: PERFIL_MESSAGES.moduloDesligado });
     const escolhido = await lerPerfil(auth.tenantId, perfilId);
     if (!escolhido) return res.status(404).json({ error: PERFIL_MESSAGES.naoExiste });
     if (roleDoTipo(escolhido.tipo) !== newRole) return res.status(400).json({ error: PERFIL_MESSAGES.naoCombina });
     acesso = copiaDoPerfil(escolhido);
   } else {
     acesso = await copiaPadraoDoPapel(auth.tenantId, newRole);
   }
   ```
   (importar `hasModule` e `MODULES` de `../src/lib/modules.js`.)
4. No `set` do cadastro novo, acrescentar `...(acesso ? { acesso } : {}),`.

- [ ] **Passo 4: o `invite-create`**

No `api/invite-create.js`:

1. Ler `perfilId` do corpo.
2. Depois do `normalizedRole`:
   ```js
   const comPerfil = perfilId !== undefined && perfilId !== null && perfilId !== '';
   if (comPerfil && (!isDocId(perfilId) || perfilId === PERFIL_GESTOR || normalizedRole === ROLES.GESTOR)) {
     return res.status(400).json({ error: PERFIL_MESSAGES.invalido });
   }
   ```
3. Depois do `getSeatUsage`:
   ```js
   if (comPerfil) {
     if (!hasModule(seats.modules, MODULES.FALTOSOS)) return res.status(403).json({ error: PERFIL_MESSAGES.moduloDesligado });
     const escolhido = await lerPerfil(auth.tenantId, perfilId);
     if (!escolhido) return res.status(404).json({ error: PERFIL_MESSAGES.naoExiste });
     if (roleDoTipo(escolhido.tipo) !== normalizedRole) return res.status(400).json({ error: PERFIL_MESSAGES.naoCombina });
   }
   ```
4. No `lote.set(ref, {...})` do convite: `...(comPerfil ? { perfilId } : {}),`.
5. Imports: `lerPerfil` de `./_perfis.js`; `PERFIL_GESTOR`, `PERFIL_MESSAGES` e `roleDoTipo` de `../src/lib/perfis.js`; `hasModule` e `MODULES` de `../src/lib/modules.js`; `ROLES` de `../src/lib/acesso.js`, se ainda não estiver.

- [ ] **Passo 5: o `invite-accept`**

No `api/invite-accept.js`, depois da conferência do professor (o trecho com `PROFESSOR_LINK_MESSAGES.inviteStale`) e antes do `canAddSeat`:

```js
// O convite guarda só o perfilId; a cópia é a do perfil de agora. Perfil que
// sumiu ou mudou de tipo derruba o convite.
let acesso;
if (typeof invite.perfilId === 'string' && invite.perfilId) {
  const escolhido = await lerPerfil(slug, invite.perfilId);
  if (!escolhido || roleDoTipo(escolhido.tipo) !== role) return res.status(409).json({ error: PERFIL_MESSAGES.conviteVencido });
  acesso = copiaDoPerfil(escolhido);
} else {
  acesso = await copiaPadraoDoPapel(slug, role);
}
```

No `set` do cadastro novo: `...(acesso ? { acesso } : {}),`. Imports: `lerPerfil` e `copiaPadraoDoPapel` de `./_perfis.js`; `PERFIL_MESSAGES`, `roleDoTipo` e `copiaDoPerfil` de `../src/lib/perfis.js`.

- [ ] **Passo 6: rodar e ver passar**

Rodar: `npx vitest run api/__tests__/equipeConvite.test.js api/__tests__/inviteAccept.test.js api/__tests__/adminUsers.test.js api/__tests__/professorAccess.test.js`
Esperado: PASS. O `adminUsers.test.js` tem um banco falso mínimo. O `copiaPadraoDoPapel` só precisa que o `get` de documento inexistente devolva `exists: false`, e esse banco já devolve.

- [ ] **Passo 7: commit**

```bash
git add api/admin-users.js api/invite-create.js api/invite-accept.js api/__tests__/equipeConvite.test.js
git commit -m "feat: perfil de acesso no cadastro e no convite"
```

---

### Tarefa 8: as regras do Firestore

**Arquivos:** modificar `firestore.rules`; criar `src/lib/__tests__/perfisRules.test.js`.

- [ ] **Passo 1: escrever o teste que falha**

```js
// A cópia do perfil (stronix_users.acesso) e os perfis (stronix_perfis) só
// mudam pelo servidor (spec 2026-12-01). Como o carreiraRules.test.js, este
// teste lê o texto da regra, que o Johnny publica à mão no console.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

describe('regras dos perfis de acesso', () => {
  it('acessoKept compara o acesso', () => {
    const inicio = RULES.indexOf('function acessoKept()');
    expect(inicio).toBeGreaterThan(-1);
    expect(RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio)))
      .toContain("request.resource.data.get('acesso', null) == resource.data.get('acesso', null)");
  });

  it('o update de stronix_users pede a trava antes dos ramos do gestor e da pessoa', () => {
    const bloco = blocoDe('stronix_users');
    const update = bloco.slice(bloco.indexOf('allow update'));
    expect(update.indexOf('acessoKept()')).toBeGreaterThan(-1);
    expect(update.indexOf('acessoKept()')).toBeLessThan(update.indexOf('isAdmin(appId)'));
  });

  it('stronix_perfis: lê quem é da academia com o módulo, ninguém grava', () => {
    const bloco = blocoDe('stronix_perfis');
    expect(bloco).toContain("allow read: if inTenant(appId) && hasModule(appId, 'faltosos');");
    expect(bloco).toContain('allow write: if false;');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run src/lib/__tests__/perfisRules.test.js`
Esperado: FAIL.

- [ ] **Passo 3: mudar a regra**

No `firestore.rules`, logo depois do `roleAndProfessorKept()`:

```
    // A cópia do perfil de acesso (spec 2026-12-01-perfis-de-acesso) só muda
    // pelo servidor: api/admin-users.js (perfil-salvar, perfil-atribuir,
    // set-role e create) e api/invite-accept.js. Sem a trava, qualquer pessoa
    // se daria todas as permissões pelo próprio cadastro, e o gestor pularia a
    // troca de papel. Vale em todos os ramos, como o papel.
    function acessoKept() {
      return request.resource.data.get('acesso', null) == resource.data.get('acesso', null);
    }
```

No `allow update` de `stronix_users`, logo depois de `&& roleAndProfessorKept()`: `&& acessoKept()`.

E um bloco novo, depois do de `stronix_users`:

```
    // Perfis de acesso (spec 2026-12-01). Só o servidor grava
    // (api/admin-users.js, pelo Admin SDK). Ler serve à tela do PR 3.
    match /artifacts/{appId}/public/data/stronix_perfis/{perfilId} {
      allow read: if inTenant(appId) && hasModule(appId, 'faltosos');
      allow write: if false;
    }
```

- [ ] **Passo 4: rodar e ver passar**

Rodar: `npx vitest run src/lib/__tests__/perfisRules.test.js src/lib/__tests__/carreiraRules.test.js src/lib/__tests__/modules.test.js src/lib/__tests__/professorRules.test.js`
Esperado: PASS. O `modules.test.js` confere toda chamada do `hasModule` nas regras.

- [ ] **Passo 5: validar a sintaxe**

Pelo plugin do Firebase: `firebase_validate_security_rules` com o `firestore.rules`. Esperado: sem erro.

- [ ] **Passo 6: commit**

```bash
git add firestore.rules src/lib/__tests__/perfisRules.test.js
git commit -m "feat: regras da cópia do perfil e da coleção de perfis"
```

---

### Tarefa 9: documentação, conferência completa e PR

- [ ] **Passo 1: `CLAUDE.md`**

No item "Perfis de acesso" das Convenções gerais, trocar "Ninguém grava `acesso` até o PR 2, então o comportamento é o de antes." por:

> Quem grava `acesso` é só o servidor (PR 2): `perfil-salvar` (copia o perfil para quem está nele, em grupos de 400, e encerra a sessão só de quem teve as permissões ou o alcance mudados), `perfil-apagar` (só perfil sem ninguém; Consultor e Professor não se apagam), `perfil-atribuir` (quando o perfil muda o papel, passa pela troca de papel inteira, `aplicarPapel`), o `set-role` (a cópia do perfil padrão do papel novo), o `create` e o aceite do convite. Ninguém entra na equipe sem perfil (decisão do Johnny, 02/12/2026): o cadastro novo recebe a cópia do perfil escolhido ou, sem escolha, a do perfil padrão do papel, salvo ou de fábrica. O gestor fica no perfil Gestor, fixo e sem cópia. Quem já estava na equipe antes do PR 2 continua sem `acesso` até a primeira gravação de perfil, e vale o de fábrica do papel. Os perfis moram em `stronix_perfis` (os de fábrica só ganham documento quando a academia os salva), e as contas, em `src/lib/perfis.js`, que só importa `acesso.js`. A regra `acessoKept()` trava o campo pelo navegador. O Gestor não entra nem sai por perfil: entra por convite.

- [ ] **Passo 2: conferência igual à do CI**

Rodar: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Esperado: tudo verde.

- [ ] **Passo 3: commit, push e PR**

```bash
git add CLAUDE.md
git commit -m "docs: perfis de acesso, PR 2"
git push -u origin claude/perfis-de-acesso-pr2
```

Abrir o PR com o título "feat: perfis de acesso no servidor (PR 2 de 6)". O corpo diz que a regra do Firestore (`acessoKept` e `stronix_perfis`) precisa ser publicada no console antes do merge.

- [ ] **Passo 4: publicar a regra antes do merge**

Com o OK do Johnny: ler o ruleset ativo, aplicar a mudança e publicar pelo SDK de administrador, anotando o id novo e o anterior para voltar, como nos PRs do Financeiro.

---

## Conferência do plano contra a spec

- Coleção `stronix_perfis`, com leitura com o módulo e sem gravação pelo navegador: Tarefa 8.
- `perfil-salvar` com validação pelo `problemaDoPerfil`, grupos de 400 e sessão encerrada: Tarefa 4.
- Troca de tipo com gente dentro recusada: Tarefa 4.
- `perfil-apagar`, só sem ninguém, e os de fábrica não se apagam: Tarefa 5.
- `perfil-atribuir` com as recusas do `set-role` na troca de tipo, e ninguém troca o próprio perfil: Tarefa 6.
- `create` e `invite-create` aceitam o perfil: Tarefa 7.
- `acesso` no login: já chega no `appUser`, porque o login lê o cadastro inteiro (`...userDoc.data()` no `App.jsx`). Nada a mudar.
- Trava do `acesso` nas regras: Tarefa 8.
- Fica para depois (PR 3): a tela, o `cfg.equipe` cadastrando pelo servidor e o "Voltar ao padrão", que é um `perfil-salvar` com as permissões de fábrica.
