# Perfis de acesso, PR 4c: Equipe & acessos e Conexões

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem tem `cfg.equipe` cadastra, convida, desliga e cuida do acesso da equipe, e quem tem `cfg.conexoes` cuida do Stronizap e da catraca, sem ser gestor e sem poder se dar mais poder.

**Architecture:** uma conferência no servidor, `podeNoServidor(tenantId, uid, permissao)` em `api/_perfis.js`, troca o `isTenantAdmin` das ações de equipe (`api/admin-users.js`, `api/invite-create.js`) e de conexões (`api/zap.js` generate/revoke, `api/_catracaBase.js` `abrirComoGestor`). Quem não é gestor ganha travas extras no servidor: nunca mexe num gestor nem em si mesmo, nunca troca perfil ou papel, só dá acesso no perfil Consultor e não confirma vaga extra paga. As regras do Firestore de `stronix_equipe`, `stronix_professores`, `stronix_users` e `stronix_catraca_vinculos` aceitam a permissão. A tela abre as seções pelo `perm` do trilho, como no PR 4b.

**Tech Stack:** Vercel functions com firebase-admin, Firestore rules, React, Vitest.

Spec: `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md`, em especial: "`cfg.equipe` cadastra, desliga e dá acesso, mas nunca troca o perfil de ninguém" e "com `cfg.equipe`, o coordenador cadastra só no perfil Consultor".

---

## Decisões para o Johnny

1. **O que quem tem `cfg.equipe` faz, sem ser gestor.**
   - Faz: cadastra pessoa (ficha, professor sem acesso), dá acesso e convida **só no perfil Consultor** (o de fábrica ou o salvo com esse id), troca o e-mail de login, gera senha temporária, desliga, readmite, exclui o cadastro feito por engano e edita a ficha.
   - Não faz: mexer em quem é gestor (ficha, acesso, senha, e-mail, desligar), mexer em si mesmo, trocar o perfil ou o papel de alguém (Consultor para Professor e o contrário), cadastrar gestor, convidar gestor e confirmar vaga extra paga.
   - Senha e e-mail de outro coordenador: deixa, porque o poder é o mesmo. Se quiser fechar, a regra vira "só mexe em quem tem o perfil Consultor".
2. **Vaga extra paga.** Cadastro de consultor além das vagas do plano gera cobrança extra, e hoje o gestor confirma. Proposta: com `cfg.equipe`, o servidor recusa o extra ("Fale com o gestor: o plano não tem vaga livre."), para ninguém gerar cobrança sem o gestor.
3. **`cfg.conexoes`.** Gera e revoga a chave do Stronizap e da catraca, muda a configuração da catraca, faz o vínculo manual e apaga as fotos faciais. Gerar a chave do Stronizap também roda o preenchimento da chave de telefone dos leads, como hoje.

---

## Arquivos

- Modify: `api/_perfis.js` (`podeNoServidor`)
- Modify: `api/admin-users.js` (create, set-password, set-email, delete, desligar; set-role e perfil-* continuam do gestor)
- Modify: `api/invite-create.js`
- Modify: `api/zap.js` (generate e revoke) e `api/_catracaBase.js` (`abrirComoGestor` passa a conferir `cfg.conexoes`, com o mesmo retorno)
- Modify: `firestore.rules` (`stronix_equipe`, `stronix_professores`, `stronix_users`, `stronix_catraca_vinculos`)
- Modify: `src/lib/acesso.js` (`PERMS_DE_CONFIG` ganha `cfg.equipe` e `cfg.conexoes`)
- Modify: `src/lib/settingsRail.js` (`team` com `cfg.equipe`; `zap` e `catraca` com `cfg.conexoes`)
- Modify: `src/views/settings/TeamAccessSection.jsx`, `src/views/settings/equipe/CadastrarPessoa.jsx`, `DarAcessoDialog.jsx`, `EditarAcessoDialog.jsx`, `FichaAcesso.jsx` (o que só o gestor faz some para os outros)
- Modify: `src/lib/perfis.js` (`AINDA_SO_DO_GESTOR` fica vazio e sai, com o aviso da tela)
- Modify: `CLAUDE.md`
- Test: `api/__tests__/perfisDeAcesso.test.js`, `equipeDesligar.test.js`, `adminUsersSetEmail.test.js`, `zapRoute.test.js`, `catracaRoute.test.js`; `src/lib/__tests__/equipeRules.test.js`, `catracaRules.test.js`, `perfisRegrasAcoes.test.js`, `settingsRail.test.js`, `routes.permissoes.test.js`, `perfis.test.js`, `perfisSection.behavior.test.js`, `gestorSweep.test.js` e os de equipe em jsdom

---

### Task 1: a conferência no servidor

**Files:** `api/_perfis.js`, `api/__tests__/perfisDeAcesso.test.js`.

- [ ] **Passo 1: teste que falha.** No `perfisDeAcesso.test.js`, com o banco falso que ele já usa:

```js
it('podeNoServidor: gestor sempre; os outros pela cópia do perfil', async () => {
  // g1 é admin; c1 tem acesso { permissoes: ['cfg.equipe'] }; c2 não tem cópia
  expect(await podeNoServidor('acad', 'uid-g1', 'cfg.equipe')).toEqual({ pode: true, gestor: true, membro: expect.any(Object) });
  expect((await podeNoServidor('acad', 'uid-c1', 'cfg.equipe')).pode).toBe(true);
  expect((await podeNoServidor('acad', 'uid-c1', 'cfg.conexoes')).pode).toBe(false);
  expect((await podeNoServidor('acad', 'uid-c2', 'cfg.equipe')).pode).toBe(false);
  expect((await podeNoServidor('acad', 'uid-x', 'cfg.equipe')).pode).toBe(false);
});
```

- [ ] **Passo 2: implementar.** Em `api/_perfis.js`:

```js
// Quem chama pode a permissão: o gestor sempre; os outros só pela cópia do
// perfil gravada pelo servidor (acesso.permissoes). Sem cópia, não: o que era
// só do gestor continua só dele (perfis de acesso, PR 4c).
export async function podeNoServidor(tenantId, uid, permissao) {
  if (!tenantId || !uid) return { pode: false, gestor: false, membro: null };
  const col = usersCollection(tenantId);
  const direto = await col.doc(uid).get();
  const snap = direto.exists ? direto : (await col.where('authUid', '==', uid).limit(1).get()).docs[0];
  const membro = snap?.exists ? { id: snap.id, ...snap.data() } : null;
  if (!membro) return { pode: false, gestor: false, membro: null };
  const gestor = membro.role === 'admin';
  const pode = gestor || (Array.isArray(membro.acesso?.permissoes) && membro.acesso.permissoes.includes(permissao));
  return { pode, gestor, membro };
}
```

Rode e faça o commit `feat: conferência de permissão no servidor`.

### Task 2: equipe no servidor

**Files:** `api/admin-users.js`, `api/invite-create.js`, testes de API.

- [ ] **Passo 1: testes que falham**, um por regra, no `perfisDeAcesso.test.js` e no `equipeDesligar.test.js`, com um coordenador (`acesso.permissoes: ['cfg.equipe']`):
  - `create` no perfil consultor: 200; com `perfilId: 'estag'`: 403 "Com a permissão da equipe, o acesso novo entra no perfil Consultor."; com `role: 'admin'`: 403; com `allowExtra: true`: 403 "Fale com o gestor: o plano não tem vaga livre.";
  - `invite-create` no perfil consultor: 200; de gestor: 403;
  - `set-password` e `set-email` num consultor: 200; num gestor ou em si mesmo: 403 "Essa pessoa só o gestor muda.";
  - `delete` e `desligar` num consultor: 200; num gestor ou em si mesmo: 403;
  - `set-role` e `perfil-atribuir`: 403 para o coordenador (continuam do gestor);
  - o consultor sem `cfg.equipe`: 403 em todas.
- [ ] **Passo 2: implementar.** Em cada ação, o `isTenantAdmin` vira:

```js
const quem = await podeNoServidor(auth.tenantId, auth.uid, 'cfg.equipe');
if (!quem.pode) return res.status(403).json({ error: <a mensagem de hoje> });
```

E, quando `!quem.gestor`, antes de gravar:
  - **alvo** (set-password, set-email, delete, desligar): recusa se `roleOf(alvo) === ROLES.GESTOR`, se a ficha tem `funcao === 'gestor'` ou se o alvo é o próprio (`alvo.id === quem.membro.id || alvo.authUid === auth.uid`), com `EQUIPE_MSG.soGestor`;
  - **create e invite-create**: recusa `role` gestor, `perfilId` diferente de `'consultor'` (sem `perfilId`, usa `'consultor'`), `role: 'professor'` com acesso (o professor sem acesso continua pela ficha, sem login), e `allowExtra`.

  As mensagens moram num `EQUIPE_MSG` em `api/_perfis.js`. `set-role` e os `perfil-*` não mudam.
- [ ] **Passo 3:** rode `npx vitest run api/__tests__` e faça o commit `feat: a equipe segue a permissão no servidor`.

### Task 3: conexões no servidor

**Files:** `api/zap.js`, `api/_catracaBase.js`, testes de rota.

- [ ] **Passo 1: testes que falham** no `zapRoute.test.js` e no `catracaRoute.test.js`: um coordenador com `cfg.conexoes` gera e revoga a chave do Stronizap e da catraca (200); o consultor sem a permissão recebe 403 com o texto de hoje.
- [ ] **Passo 2: implementar.** No `zap.js`, o `isTenantAdmin` do generate/revoke vira `(await podeNoServidor(auth.tenantId, auth.uid, 'cfg.conexoes')).pode`. No `_catracaBase.js`, `abrirComoGestor` passa a usar a mesma conferência (o nome fica, para não mexer nos dois chamadores; o comentário diz que agora é "quem tem `cfg.conexoes`").
- [ ] **Passo 3:** rode os testes e faça o commit `feat: as conexões seguem a permissão no servidor`.

### Task 4: as regras do Firestore

**Files:** `firestore.rules`, `perfisRegrasAcoes.test.js`, `equipeRules.test.js`, `catracaRules.test.js`.

- [ ] **Passo 1: testes que falham.** No `it.each` do `perfisRegrasAcoes.test.js`:

```js
['stronix_equipe', ['cfg.equipe']],
['stronix_catraca_vinculos', ['cfg.conexoes']],
```

E acrescente `'cfg.equipe'` às esperadas de `stronix_professores` e de `stronix_users`.
- [ ] **Passo 2: implementar.**
  - **`stronix_equipe`:** a leitura passa a `pode(appId, ['cfg.equipe'])`. A gravação também, mas quem não é gestor não grava a ficha do gestor: `isAdmin(appId) || (pode(appId, ['cfg.equipe']) && request.resource.data.get('funcao', '') != 'gestor' && (resource == null || resource.data.get('funcao', '') != 'gestor'))`.
  - **`stronix_professores`:** `allow write` com `pode(appId, ['cfg.equipe'])`, ao lado do ramo do `carreira.equipe` do PR 4b.
  - **`stronix_users` (update):** no ramo novo do PR 4b, um terceiro caso: `pode(appId, ['cfg.equipe'])`, no cadastro de outra pessoa que não é gestor (`resource.data.role != 'admin'`), mudando só as chaves que a tela da equipe grava. Antes, confira no código (`renomearPessoa`, `EditarAcessoDialog`) quais chaves são e use exatamente essas.
  - **`stronix_catraca_vinculos`:** a leitura passa a `pode(appId, ['cfg.conexoes'])`.
- [ ] **Passo 3:** ajuste o `equipeRules.test.js` e o `catracaRules.test.js` ao texto novo. Rode `npx vitest run Rules perfisRegrasAcoes`, valide a regra no MCP `firebase_validate_security_rules` com o caminho absoluto e faça o commit `feat: as regras conferem a equipe e as conexões`.

### Task 5: a tela

**Files:** `src/lib/acesso.js`, `src/lib/settingsRail.js`, os componentes de equipe, `src/lib/perfis.js` e os testes.

- [ ] **Passo 1:** `PERMS_DE_CONFIG` ganha `cfg.equipe` e `cfg.conexoes`. No trilho, `team` recebe `perm: P.CFG_EQUIPE` e `zap` e `catraca` recebem `perm: P.CFG_CONEXOES`. `perfis`, `profile`, `billing` e `overview` continuam `perm: null`.
- [ ] **Passo 2:** na tela da equipe, quando quem está logado não é gestor:
  - o Cadastrar pessoa mostra só o perfil Consultor (e "Professor sem acesso"), sem Gestor;
  - o Dar acesso não tem a escolha do perfil (vai Consultor);
  - o Editar acesso esconde o campo Perfil de acesso;
  - as ações de acesso, senha, e-mail, desligar e excluir somem no cadastro do gestor e no da própria pessoa;
  - a confirmação de vaga extra vira o aviso "Fale com o gestor: o plano não tem vaga livre.".

  O `gestorSweep.test.js` ganha os arquivos que passam a perguntar `isGestor` para isso, com o motivo.
- [ ] **Passo 3:** `AINDA_SO_DO_GESTOR` fica vazio. Apague a constante, o aviso "Só passa a valer por completo numa próxima atualização." da tela dos perfis e os testes dele. O "Só os dele" continua com o aviso dele.
- [ ] **Passo 4: teste de comportamento** (jsdom) no `settingsPermissoes.behavior.test.js`: com só `cfg.equipe`, o trilho mostra Equipe & acessos e não Perfis de acesso. No Cadastrar pessoa, a lista de perfis traz Consultor e não traz Gestor.
- [ ] **Passo 5:** rode `npx vitest run settings perfis equipe routes gestorSweep` e faça o commit `feat: a tela da equipe e das conexões segue o perfil`.

### Task 6: documentação, conferência, PR e publicação

- [ ] **Passo 1:** no `CLAUDE.md` (Perfis de acesso), troque a frase do PR 4b sobre Equipe, Stronizap e Catraca por: "Desde o PR 4c, `cfg.equipe` abre Equipe & acessos e `cfg.conexoes` abre Stronizap e Catraca. O servidor confere pelo `podeNoServidor` (`api/_perfis.js`), e quem não é gestor nunca mexe num gestor nem em si mesmo, nunca troca perfil ou papel, só dá acesso no perfil Consultor e não confirma vaga extra." Ajuste a menção ao `AINDA_SO_DO_GESTOR`.
- [ ] **Passo 2:** rode `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] **Passo 3:** faça o commit, o push e o PR "feat: Equipe e Conexões seguem o perfil (PR 4c de 6)". O corpo diz que a regra precisa ser publicada antes do merge.
- [ ] **Passo 4:** publique a regra, com o OK do Johnny. **Antes, junte a main na branch**: se a main recebeu regra nova depois do branch, publicar sem ela apaga essa regra. Leia o ativo, confira que é igual à main, publique e anote os ids. O merge também espera o OK dele.

---

## Limites conhecidos

- O coordenador troca a senha e o e-mail de outro coordenador (decisão 1).
- O professor com login só é cadastrado pelo gestor, porque é a troca de papel que liga o professor ao login.
- Os textos de recusa do servidor chegam à tela pelo toast, como hoje.
