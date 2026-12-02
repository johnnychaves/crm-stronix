# Perfis de acesso, PR 4: as regras conferem as ações

> **Para quem executa:** use superpowers:executing-plans e siga as tarefas na ordem. Os passos usam `- [ ]`. Mudou regra, ela é publicada antes do merge, com o OK do Johnny.

**Objetivo:** o `firestore.rules` passa a conferir a permissão do perfil nas ações do catálogo, e não só "é gestor". Assim o perfil restrito segura também quem tenta passar por fora da tela, e o que o gestor dá a outro perfil passa a gravar de verdade.

**Spec:** `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md`, "Nas regras do Firestore". **Mapa das regras:** levantado em 02/12/2026 (resumo nas tabelas abaixo).

**Arquitetura:** duas funções novas no topo do `firestore.rules`, logo depois do `isAdmin`. Cada ponto de ação troca o `isAdmin` ou o "qualquer um que vende" pela função certa, com a permissão escrita por extenso. Um teste confere que toda permissão citada nas regras existe no catálogo e que cada ponto chama a permissão esperada.

---

## Proposta de divisão (para o Johnny decidir)

O mapa mostrou que liberar as **Configurações** para outros perfis é um trabalho à parte. Ele mexe em cerca de 20 coleções e nas funções do servidor, que hoje só aceitam o gestor (cadastrar pessoa, convite, chave do Stronizap, catraca). Mexe também na tela de Configurações, que hoje é só do gestor. E o documento `stronix_config/general` mistura várias seções num só. Proponho:

- **PR 4 (este plano):** as ações. Leads, contratos, parcelas, freepass e rotinas.
- **PR 4b (plano à parte):** as Configurações (`cfg.*`), a carreira da equipe (`carreira.equipe`) e a importação de faltosos (`faltosos.importar`), que mora dentro das Configurações.

Os PRs 5 e 6 ("Só os dele") continuam como estão na visão geral.

## Decisões deste plano

1. **Excluir lead passa a ser só de quem tem a permissão.** Hoje a regra deixa o dono do lead apagar, embora o app só mostre o botão ao gestor. Com o PR 4, vale a permissão `lead.excluir`, que o consultor de fábrica não tem. Para a STRONIX nada muda na tela, porque o consultor nunca teve o botão.
2. **Mudar fase, marcar perda e editar o cadastro não são conferidos pela regra.** As três caem no mesmo update do lead, sem lista de campos, e separar pede conhecer cada campo que o app grava em cada caminho. Continuam conferidas só na tela. A troca de responsável é conferida, porque ela se reconhece pelo `consultantId` que muda.
3. **Cadastrar indicação e criar lead dividem a mesma permissão na regra.** A indicação cria um lead igual ao Novo lead, então o create aceita `lead.criar` ou `indicacao.cadastrar`.
4. **O update de contrato aceita qualquer uma das permissões de contrato** (vender, corrigir, trancar ou cancelar). A regra não separa as quatro, porque todas mudam o mesmo documento sem lista de campos. Quem não tem nenhuma delas não mexe em contrato.
5. **A parcela nova sem marca aceita vender, corrigir ou lançar cobrança.** A parcela da venda, a "Diferença do contrato" do Corrigir e a cobrança dentro de um contrato têm o mesmo formato.
6. **Quem não tem cópia do perfil continua como hoje.** Nos pontos já abertos a quem vende, sem `acesso` gravado a regra deixa passar como sempre. Isso vale também para o cadastro antigo, com id diferente do uid, que a regra não consegue ler.

---

## As funções novas

Logo depois do `isAdmin` (linha 67 do `firestore.rules`):

```
    // Perfis de acesso (spec 2026-12-01). A permissão vem da cópia do perfil
    // no cadastro (stronix_users/{uid}.acesso), gravada só pelo servidor
    // (acessoKept). O get repetido no mesmo pedido não é cobrado de novo.
    //
    // pode: o que era só do gestor. Passa o gestor, ou quem tem a cópia com
    // uma das permissões. Sem cópia, não passa (o consultor de fábrica não
    // tinha nenhuma delas).
    function pode(appId, ps) {
      return isAdmin(appId)
        || (exists(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_users/$(request.auth.uid))
          && userDoc(appId).data.get('acesso', null) != null
          && userDoc(appId).data.acesso.permissoes.hasAny(ps));
    }

    // podePadrao: o que já era aberto a quem vende. Sem cópia, como sempre
    // (o perfil de fábrica do consultor tem todas essas); com a cópia, uma das
    // permissões. Cadastro antigo, que a regra não lê, também passa como hoje.
    function podePadrao(appId, ps) {
      return !exists(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_users/$(request.auth.uid))
        || userDoc(appId).data.get('acesso', null) == null
        || userDoc(appId).data.role == 'admin'
        || userDoc(appId).data.acesso.permissoes.hasAny(ps);
    }
```

O `!isProfessor` de cada ponto continua onde está: as travas do professor não mudam.

## Os pontos

| Coleção | Ponto (linha de hoje) | Hoje | Depois |
|---|---|---|---|
| `stronix_leads` | create (236) | gestor, ou o próprio dono | `(isAdmin \|\| dono == uid) && podePadrao(['lead.criar', 'indicacao.cadastrar'])` |
| `stronix_leads` | update (239) | `isAdmin \|\| ownerFieldsMoveTogether()` | igual, mais: se o `consultantId` muda, `podePadrao(['lead.responsavel', 'cfg.manutencao'])` |
| `stronix_leads` | delete (241) | `isAdmin \|\| ownsLead` | `pode(['lead.excluir'])` (decisão 1) |
| `stronix_contratos` | create (634) | quem vende | `podePadrao(['contrato.editar'])` |
| `stronix_contratos` | update (636) | mesmo autor, ou gestor | `podePadrao(['contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar'])` e (mesmo autor `\|\| pode(['contrato.responsavel'])`) |
| `stronix_titulos` | create (853) | quem vende | com `restanteDe`: `podePadrao(['fin.receber'])`; com `renegociadoDe`: `podePadrao(['fin.renegociar'])`; senão: `podePadrao(['fin.cobranca', 'contrato.editar', 'contrato.corrigir'])` |
| `stronix_titulos` | `tituloRecebido()` (876) | quem vende | `&& podePadrao(['fin.receber'])` |
| `stronix_titulos` | `vencimentoTrocado()` (877) | quem vende | `&& podePadrao(['fin.vencimento'])` |
| `stronix_titulos` | `tituloRenegociado()` (878) | quem vende | `&& podePadrao(['fin.renegociar'])` |
| `stronix_titulos` | estorno (879) | gestor | `pode(['fin.desfazer']) && tituloEstornado()` |
| `stronix_titulos` | cancelar parcela (879) | gestor | `pode(['fin.cancelar']) && tituloCancelado()` |
| `stronix_titulos` | `valorCorrigido()` e "Contrato corrigido" (880, 881) | quem vende | `&& podePadrao(['contrato.corrigir'])` |
| `stronix_titulos` | "Contrato cancelado" (883) | quem vende | `&& podePadrao(['contrato.cancelar'])` |
| `stronix_freepass` | create (1026) | quem vende | `&& podePadrao(['freepass.lancar'])` |
| `stronix_rotina_modelos` | write (1120) | gestor | `pode(['rotinas.montar'])` |
| `stronix_rotina_versoes` | create, update (1125) | gestor | `pode(['rotinas.montar'])` |

As linhas são as do `firestore.rules` em `39f982b`. Conferir no arquivo antes de editar.

---

### Tarefa 1: as funções e o teste do catálogo

**Arquivos:** `firestore.rules` e `src/lib/__tests__/perfisRegrasAcoes.test.js` (novo).

- [ ] **Passo 1: escrever o teste que falha**

```js
// As ações do catálogo conferidas pelo firestore.rules (spec 2026-12-01, PR 4).
// Como os outros *Rules.test.js, lê o texto da regra, que o Johnny publica à
// mão no console.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CATALOGO_IDS } from '../acesso.js';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}
const chamadas = (texto) => [...texto.matchAll(/pode(?:Padrao)?\(appId, \[([^\]]*)\]\)/g)]
  .flatMap((m) => m[1].split(',').map((s) => s.trim().replace(/'/g, '')).filter(Boolean));

describe('as regras conferem as permissões do perfil', () => {
  it('pode e podePadrao existem e leem o acesso do cadastro', () => {
    expect(RULES).toContain('function pode(appId, ps)');
    expect(RULES).toContain('function podePadrao(appId, ps)');
    expect(RULES).toContain("userDoc(appId).data.get('acesso', null)");
  });

  it('toda permissão citada nas regras existe no catálogo', () => {
    const citadas = chamadas(RULES);
    expect(citadas.length).toBeGreaterThan(0);
    expect(citadas.filter((p) => !CATALOGO_IDS.includes(p))).toEqual([]);
  });

  it.each([
    ['stronix_leads', ['lead.criar', 'indicacao.cadastrar', 'lead.responsavel', 'lead.excluir']],
    ['stronix_contratos', ['contrato.editar', 'contrato.corrigir', 'contrato.trancar', 'contrato.cancelar', 'contrato.responsavel']],
    ['stronix_titulos', ['fin.receber', 'fin.vencimento', 'fin.renegociar', 'fin.cobranca', 'fin.cancelar', 'fin.desfazer', 'contrato.corrigir', 'contrato.cancelar']],
    ['stronix_freepass', ['freepass.lancar']],
    ['stronix_rotina_modelos', ['rotinas.montar']],
    ['stronix_rotina_versoes', ['rotinas.montar']],
  ])('%s confere as permissões dele', (colecao, esperadas) => {
    const bloco = blocoDe(colecao);
    for (const p of esperadas) expect(chamadas(bloco), `${colecao}: ${p}`).toContain(p);
  });

  it('excluir lead não aceita mais o dono sem a permissão', () => {
    const del = blocoDe('stronix_leads').split('\n').find((l) => l.includes('allow delete'));
    expect(del).not.toContain('ownsLead');
  });

  it('o estorno e o cancelamento de parcela pedem permissões separadas', () => {
    const bloco = blocoDe('stronix_titulos');
    expect(bloco).toContain("pode(appId, ['fin.desfazer']) && tituloEstornado()");
    expect(bloco).toContain("pode(appId, ['fin.cancelar']) && tituloCancelado()");
  });
});
```

- [ ] **Passo 2: rodar e ver falhar**

Rodar: `npx vitest run src/lib/__tests__/perfisRegrasAcoes.test.js`
Esperado: FAIL.

- [ ] **Passo 3: escrever as funções**

Colar o bloco de "As funções novas" logo depois do `isAdmin`.

- [ ] **Passo 4: trocar cada ponto**

Seguir a tabela "Os pontos". No update de lead, a troca de responsável entra assim:

```
      allow update: if inTenant(appId) && tenantActive(appId)
        && (isAdmin(appId) || ownerFieldsMoveTogether())
        && (request.resource.data.get('consultantId', null) == resource.data.get('consultantId', null)
          || podePadrao(appId, ['lead.responsavel', 'cfg.manutencao']))
        && (!isProfessor(appId) || professorLeadUpdateOk(appId));
```

Antes, conferir com `grep -rn "consultantId" src --include=*.js --include=*.jsx` quais gravações do navegador trocam o `consultantId` do lead: a troca de responsável da ficha, o Migrar leads e as Indicações sem dono. Se aparecer outro caminho (a venda, por exemplo), ele precisa caber numa das duas permissões, ou a regra o recusa.

No create de título, a parte nova fica junto das outras conferências:

```
        && (('restanteDe' in request.resource.data && podePadrao(appId, ['fin.receber']))
          || ('renegociadoDe' in request.resource.data && podePadrao(appId, ['fin.renegociar']))
          || (!('restanteDe' in request.resource.data) && !('renegociadoDe' in request.resource.data)
            && podePadrao(appId, ['fin.cobranca', 'contrato.editar', 'contrato.corrigir'])))
```

- [ ] **Passo 5: rodar o teste novo e os de regras**

Rodar: `npx vitest run src/lib/__tests__/perfisRegrasAcoes.test.js src/lib/__tests__/titulosRules.test.js src/lib/__tests__/freepassRules.test.js src/lib/__tests__/rotinaRules.test.js src/lib/__tests__/professorRules.test.js src/lib/__tests__/modules.test.js`
Esperado: o novo passa. Os antigos que procuram `isAdmin(appId)` por texto nos pontos trocados (o mapa aponta o `titulosRules`, o `rotinaRules` e o `freepassRules`) vão quebrar: acertar cada um para o texto novo, sem tirar o que eles cobram. O `freepassRules` confere o texto exato do create, então a linha nova entra no esperado.

- [ ] **Passo 6: validar a sintaxe**

`firebase_validate_security_rules` com o `firestore.rules`. Esperado: sem erro. O aviso antigo da `ownsLead` pode sumir, porque o `ownsLead` sai do delete; se ela ficar sem uso, apagar a função.

- [ ] **Passo 7: commit**

```bash
git add firestore.rules src/lib/__tests__
git commit -m "feat: as regras conferem as permissões dos perfis nas ações"
```

---

### Tarefa 2: a tela deixa de avisar o que já vale

**Arquivos:** `src/lib/perfis.js` e `src/lib/__tests__/perfis.test.js`.

- [ ] **Passo 1:** tirar de `AINDA_SO_DO_GESTOR` as que passam a valer: `lead.excluir`, `contrato.responsavel`, `fin.cancelar`, `fin.desfazer` e `rotinas.montar`. Ficam `carreira.equipe`, `faltosos.importar` e as `cfg.*`, que são do PR 4b. Acertar o teste do `perfis.test.js` que cita `LEAD_EXCLUIR` e `FIN_CANCELAR` (passa a citar `cfg.crm` e `faltosos.importar`).
- [ ] **Passo 2:** a tela Rotinas já abre por `rotinas.montar` (PR 1). Conferir que a lista de consultores e a gravação dos modelos não perguntam `isGestor` em lugar nenhum (`grep -rn isGestor src/views/RotinasView.jsx src/components/rotinas src/lib/rotinas*.js`). Se perguntarem, trocar por `can(appUser, ACTIONS.ROTINAS_MONTAR)` e tirar o arquivo da lista do `gestorSweep.test.js`.
- [ ] **Passo 3:** rodar `npx vitest run src/lib/__tests__/perfis.test.js src/lib/__tests__/perfisSection.behavior.test.js src/lib/__tests__/gestorSweep.test.js` e fazer o commit (`feat: a tela dos perfis deixa de avisar o que já vale`).

---

### Tarefa 3: documentação, conferência, PR e publicação

- [ ] **Passo 1: `CLAUDE.md`.** No item "Perfis de acesso", trocar a frase do PR 3 sobre `AINDA_SO_DO_GESTOR` por: "Desde o PR 4, o `firestore.rules` confere as ações pelo `pode` (o que era só do gestor: passa o gestor ou a cópia com a permissão) e pelo `podePadrao` (o que já era de quem vende: sem cópia, como sempre; com cópia, a permissão), com as permissões escritas por extenso e conferidas contra o catálogo pelo `perfisRegrasAcoes.test.js`. Mudar fase, marcar perda e editar o cadastro continuam conferidos só na tela, e excluir lead deixou de aceitar o dono sem a permissão. As Configurações, a carreira da equipe e a importação de faltosos ficam para o PR 4b."
- [ ] **Passo 2:** `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] **Passo 3:** commit, push e PR "feat: as regras conferem as permissões dos perfis (PR 4 de 6)", dizendo que a regra precisa ser publicada antes do merge.
- [ ] **Passo 4: publicar, com o OK do Johnny.** Pelo Admin SDK, como no PR 2: ler o ruleset ativo, conferir que é igual ao da main, aplicar só a diferença deste PR, conferir com `diff` que nenhuma linha antiga sai além das trocadas, publicar e anotar o id novo e o anterior.

---

## Conferência contra a spec

- `pode` nos pontos que eram do gestor e "sem `acesso`, como hoje; com `acesso`, a permissão" nos que eram de quem vende: Tarefa 1.
- Um teste por coleção liga a regra às permissões: o `perfisRegrasAcoes.test.js`, que confere a permissão de cada ponto, e os testes de regras de hoje, que continuam ligando as gravações de verdade às chaves.
- As travas de professor não mudam.
- O que fica fora deste PR: as Configurações, a carreira da equipe e a importação de faltosos (PR 4b), mudar fase, perda e cadastro na regra (decisão 2), e o "Só os dele" (PRs 5 e 6).
