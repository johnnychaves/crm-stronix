# Financeiro B, PR 1: o Corrigir refaz as parcelas em aberto

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quando o Corrigir muda o total de um contrato com parcelas, a diferença é dividida nas parcelas em aberto (ou vira uma parcela nova, ou as cancela), gravada no mesmo lote do contrato e conferida pela regra do Firestore.

**Architecture:** a conta é pura (`src/lib/financeiro/correcao.js`). O `commitContractPatch` ganha três parâmetros e grava as parcelas no lote que já grava o contrato. A regra de `stronix_titulos` ganha `valorCorrigido()` e o cancelamento "Contrato corrigido", os dois presos ao contrato gravado no mesmo lote (`updatedAt == request.time`). O `ContractEditModal` troca o aviso âmbar por um bloco "Parcelas em aberto" com o antes e o depois.

**Tech Stack:** React 19, Firebase SDK 12 (Firestore), Vitest com jsdom.

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-b-antigos-e-corrigir-design.md`, Parte 1.

**Branch:** `feat/financeiro-b-01-corrigir`, a partir da `origin/main`. Rode `npm ci` antes da linha de base e confira que o `package-lock.json` não mudou.

**Comandos:** um teste `npx vitest run <arquivo>`; lint `node_modules/.bin/eslint <arquivos>`; tudo `npm run lint && npm test && npm run verificar:sentry && npm run build`.

---

## Arquivos

- Criar `src/lib/financeiro/correcao.js`: a conta e a frase da linha do tempo.
- Criar `src/lib/__tests__/correcao.test.js`.
- Modificar `src/lib/contractsWrites.js` (`commitContractPatch`) e `src/lib/financeiro/titulosWrites.js` (uma constante).
- Modificar `firestore.rules` (bloco `stronix_titulos`).
- Modificar `src/lib/__tests__/titulosRules.test.js`.
- Modificar `src/modals/ContractEditModal.jsx`.
- Modificar `src/lib/__tests__/contractEditAdicional.behavior.test.js` (o describe "o Corrigir avisa das parcelas já geradas" vira o do bloco novo).
- Modificar `src/lib/__tests__/timeline.test.js`.
- Modificar `CLAUDE.md` (seção "Financeiro do cliente").

---

### Task 1: a conta da correção

**Files:**
- Create: `src/lib/financeiro/correcao.js`
- Test: `src/lib/__tests__/correcao.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/correcao.test.js
import { describe, expect, it } from 'vitest';
import { parcelasDaCorrecao, fraseDaCorrecao, mudaAlgo } from '../financeiro/correcao.js';

const t = (id, valorCentavos, extra = {}) => ({ id, contratoId: 'k1', status: 'aberto', valorCentavos, ordem: Number(id.slice(1)), vencimento: `2026-12-0${id.slice(1)}`, rotulo: `${id.slice(1)} de 3`, ...extra });
const conta = (titulos, antigo, novo) => parcelasDaCorrecao({ titulos, contratoId: 'k1', totalAntigoCentavos: antigo, totalNovoCentavos: novo });

describe('parcelasDaCorrecao', () => {
  it('sem mudar o total, nada muda', () => {
    expect(mudaAlgo(conta([t('t1', 10000)], 30000, 30000))).toBe(false);
  });

  it('contrato sem parcela nenhuma não muda e não avisa', () => {
    const r = conta([], 30000, 20000);
    expect(mudaAlgo(r)).toBe(false);
    expect(r.pagoAMaisCentavos).toBe(0);
  });

  it('divide a diferença nas em aberto, com o resto na primeira, e pula a paga e a de outro contrato', () => {
    const titulos = [t('t1', 10000, { status: 'pago' }), t('t2', 10000), t('t3', 10000), { ...t('t4', 5000), contratoId: 'outro' }];
    const r = conta(titulos, 30000, 30001);
    // Em aberto: 20000 + 1 = 20001 em duas parcelas; a t3 não muda e não é gravada.
    expect(r.atualizar.map((x) => [x.id, x.de, x.para])).toEqual([['t2', 10000, 10001]]);
    expect(r.cancelar).toEqual([]);
    expect(r.criar).toBe(null);
  });

  it('usa a diferença, e não total menos pago: o desconto da renegociação fica', () => {
    // Contrato de R$ 300 renegociado para R$ 200 em aberto. Corrigir para R$ 330: em aberto vira R$ 230.
    expect(conta([t('t1', 10000), t('t2', 10000)], 30000, 33000).atualizar.map((x) => x.para)).toEqual([11500, 11500]);
  });

  it('inclui o restante de um recebimento parcial', () => {
    const r = conta([t('t1', 4000, { rotulo: 'Restante', restanteDe: 't0' }), t('t2', 10000)], 30000, 31000);
    expect(r.atualizar.reduce((s, x) => s + x.para, 0)).toBe(15000);
  });

  it('leva a lista de correções de antes para a gravação', () => {
    const antiga = { de: 9000, para: 10000, porId: 'x', porNome: 'X', em: '2026-11-01T10:00:00.000Z' };
    expect(conta([t('t1', 10000, { correcoesValor: [antiga] })], 10000, 11000).atualizar[0].correcoesValor).toEqual([antiga]);
  });

  it('sem parcela em aberto e o total subindo, cria a diferença depois da maior ordem', () => {
    expect(conta([t('t1', 30000, { status: 'pago' })], 30000, 38910).criar).toEqual({ valorCentavos: 8910, ordem: 2 });
  });

  it('sem parcela em aberto e o total caindo, só avisa o pago a mais', () => {
    const r = conta([t('t1', 30000, { status: 'pago' })], 30000, 25000);
    expect(mudaAlgo(r)).toBe(false);
    expect(r.pagoAMaisCentavos).toBe(5000);
  });

  it('o total cai mais que o aberto: cancela as em aberto e diz o pago a mais', () => {
    const r = conta([t('t1', 10000, { status: 'pago' }), t('t2', 10000)], 20000, 8000);
    expect(r.cancelar.map((x) => x.id)).toEqual(['t2']);
    expect(r.pagoAMaisCentavos).toBe(2000);
  });

  it('o total cai exatamente o aberto: cancela sem pago a mais', () => {
    const r = conta([t('t2', 10000)], 20000, 10000);
    expect(r.cancelar.map((x) => x.id)).toEqual(['t2']);
    expect(r.pagoAMaisCentavos).toBe(0);
  });

  it('ignora a cancelada', () => {
    expect(conta([t('t2', 10000, { status: 'cancelado' }), t('t3', 10000)], 20000, 21000).atualizar.map((x) => [x.id, x.para])).toEqual([['t3', 11000]]);
  });
});

describe('fraseDaCorrecao', () => {
  it('diz o que mudou nas parcelas', () => {
    expect(fraseDaCorrecao(conta([t('t1', 10000), t('t2', 10000)], 20000, 22000))).toBe('As 2 parcelas em aberto passaram a somar R$ 220,00.');
    expect(fraseDaCorrecao(conta([t('t1', 10000)], 10000, 11000))).toBe('A parcela em aberto passou para R$ 110,00.');
    expect(fraseDaCorrecao(conta([t('t1', 10000, { status: 'pago' })], 10000, 18910), { vencimento: '2026-12-10' })).toBe('Nova parcela de R$ 89,10 para 10/12/2026.');
    expect(fraseDaCorrecao(conta([t('t2', 10000)], 20000, 5000))).toBe('As parcelas em aberto foram canceladas. O cliente pagou R$ 50,00 a mais que o novo total.');
    expect(fraseDaCorrecao(conta([], 1, 1))).toBe('');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/correcao.test.js`
Expected: FAIL, o módulo `../financeiro/correcao.js` não existe.

- [ ] **Step 3: Implemente**

```js
// src/lib/financeiro/correcao.js
// O que o Corrigir do contrato faz com as parcelas (spec
// 2026-12-01-financeiro-b-antigos-e-corrigir, Parte 1). Conta pura: recebe os
// títulos do lead e os dois totais em centavos e devolve o que gravar. Usa a
// diferença do total, e não "total menos pago", para não apagar o desconto de
// uma renegociação.
import { fmtBRL } from '../format.js';
import { STATUS_TITULO } from './titulos.js';

const porOrdem = (a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0)
  || String(a.vencimento).localeCompare(String(b.vencimento));

const linha = (t) => ({ id: t.id, rotulo: t.rotulo, vencimento: t.vencimento, de: t.valorCentavos, correcoesValor: t.correcoesValor || [] });

export function parcelasDaCorrecao({ titulos, contratoId, totalAntigoCentavos, totalNovoCentavos }) {
  const diferenca = totalNovoCentavos - totalAntigoCentavos;
  const vazio = { atualizar: [], cancelar: [], criar: null, pagoAMaisCentavos: 0 };
  const doContrato = (titulos || []).filter((t) => t.contratoId === contratoId && t.status !== STATUS_TITULO.CANCELADO);
  if (!diferenca || !doContrato.length) return vazio;
  const abertas = doContrato.filter((t) => t.status === STATUS_TITULO.ABERTO).sort(porOrdem);
  if (!abertas.length) {
    if (diferenca < 0) return { ...vazio, pagoAMaisCentavos: -diferenca };
    const ordem = doContrato.reduce((max, t) => Math.max(max, Number(t.ordem) || 0), 0) + 1;
    return { ...vazio, criar: { valorCentavos: diferenca, ordem } };
  }
  const novoAberto = abertas.reduce((s, t) => s + t.valorCentavos, 0) + diferenca;
  if (novoAberto <= 0) return { ...vazio, cancelar: abertas.map(linha), pagoAMaisCentavos: -novoAberto };
  const base = Math.floor(novoAberto / abertas.length);
  const resto = novoAberto - base * abertas.length;
  const atualizar = abertas
    .map((t, i) => ({ ...linha(t), para: base + (i === 0 ? resto : 0) }))
    .filter((x) => x.para !== x.de);
  return { ...vazio, atualizar };
}

export const mudaAlgo = (r) => Boolean(r && (r.atualizar.length || r.cancelar.length || r.criar));

const reais = (centavos) => fmtBRL(centavos / 100);
const dia = (iso) => iso.split('-').reverse().join('/');

// A frase que entra no fim do texto da correção na linha do tempo. Conta só as
// parcelas que mudaram de valor.
export function fraseDaCorrecao(r, { vencimento = null } = {}) {
  if (!r) return '';
  const partes = [];
  if (r.atualizar.length === 1) partes.push(`A parcela em aberto passou para ${reais(r.atualizar[0].para)}.`);
  if (r.atualizar.length > 1) partes.push(`As ${r.atualizar.length} parcelas em aberto passaram a somar ${reais(r.atualizar.reduce((s, x) => s + x.para, 0))}.`);
  if (r.criar && vencimento) partes.push(`Nova parcela de ${reais(r.criar.valorCentavos)} para ${dia(vencimento)}.`);
  if (r.cancelar.length) partes.push('As parcelas em aberto foram canceladas.');
  if (r.pagoAMaisCentavos > 0) partes.push(`O cliente pagou ${reais(r.pagoAMaisCentavos)} a mais que o novo total.`);
  return partes.join(' ');
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/correcao.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/correcao.js src/lib/__tests__/correcao.test.js
git commit -m "feat: conta das parcelas no Corrigir do contrato

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: gravação no lote do contrato e a regra

**Files:**
- Modify: `src/lib/contractsWrites.js` (`commitContractPatch`, linhas 18-87)
- Modify: `src/lib/financeiro/titulosWrites.js` (constante perto da linha 20)
- Modify: `firestore.rules` (bloco `stronix_titulos`, funções antes do `allow read` e o `allow update`)
- Test: `src/lib/__tests__/titulosRules.test.js`

- [ ] **Step 1: Escreva o teste** (novo `describe` no fim de `titulosRules.test.js`; usa `funcao`, `afetadas`, `chavesDe`, `regraDe`, `lista`, `lead`, `appUser`, `m` e o `commitContractPatch` já importados no topo do arquivo)

```js
describe('regra de stronix_titulos contra o Corrigir do contrato (Financeiro B)', () => {
  const atualizacoes = () => m.writes.filter((w) => w.op === 'update' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const criados = () => m.writes.filter((w) => w.op === 'set' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const base = { db: {}, lead, appUser, contractId: 'k1', contractPatch: { value: 330 }, leadPatch: {}, interactionText: 'Contrato corrigido — x' };

  it('a parcela corrigida grava só valorCentavos e correcoesValor, com as chaves da regra', async () => {
    await commitContractPatch({ ...base, titulosCorrigidos: [{ id: 't1', de: 10000, para: 11500, correcoesValor: [] }] });
    const corpo = funcao('valorCorrigido');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(w.data.valorCentavos).toBe(11500);
    const ultima = w.data.correcoesValor[w.data.correcoesValor.length - 1];
    expect(Object.keys(ultima).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    expect(ultima).toMatchObject({ de: 10000, para: 11500, porId: 'c1', porNome: 'Bia' });
    expect(typeof ultima.em).toBe('string');
    for (const trecho of [
      "resource.data.status == 'aberto'",
      "request.resource.data.status == 'aberto'",
      'request.resource.data.valorCentavos is int',
      'request.resource.data.valorCentavos > 0',
      "request.resource.data.correcoesValor.size() == resource.data.get('correcoesValor', []).size() + 1",
      "request.resource.data.correcoesValor[0:resource.data.get('correcoesValor', []).size()] == resource.data.get('correcoesValor', [])",
      '.de == resource.data.valorCentavos',
      '.para == request.resource.data.valorCentavos',
      'contratoCorrigidoNoLote()',
    ]) expect(corpo, trecho).toContain(trecho);
  });

  it('a lista de correções vai inteira, com as de antes na frente', async () => {
    const antiga = { de: 9000, para: 10000, porId: 'x', porNome: 'X', em: '2026-11-01T10:00:00.000Z' };
    await commitContractPatch({ ...base, titulosCorrigidos: [{ id: 't1', de: 10000, para: 11500, correcoesValor: [antiga] }] });
    const [w] = atualizacoes();
    expect(w.data.correcoesValor[0]).toEqual(antiga);
    expect(w.data.correcoesValor).toHaveLength(2);
  });

  it('o contrato vai no mesmo lote, com o updatedAt do servidor que a regra confere', async () => {
    await commitContractPatch({ ...base, titulosCorrigidos: [{ id: 't1', de: 10000, para: 11500, correcoesValor: [] }] });
    const contrato = m.writes.find((w) => w.path.endsWith('stronix_contratos/k1'));
    expect(contrato.data.updatedAt).toBe('SERVIDOR');
    const corpo = funcao('contratoCorrigidoNoLote');
    expect(corpo).toContain('resource.data.contratoId is string');
    expect(corpo).toContain('stronix_contratos/$(resource.data.contratoId)).data.updatedAt == request.time');
  });

  it('o cancelamento por correção usa o motivo que a regra libera a quem vende', async () => {
    await commitContractPatch({ ...base, titulosCanceladosPorCorrecao: ['t2'] });
    const [w] = atualizacoes();
    expect(w.data.cancelamento.motivo).toBe('Contrato corrigido');
    const update = regraDe('update');
    expect(update).toContain('valorCorrigido()');
    expect(update).toContain("request.resource.data.cancelamento.motivo == 'Contrato corrigido'");
    expect(update).toContain('contratoCorrigidoNoLote()');
  });

  it('a parcela nova da diferença nasce com as chaves que a regra de criação aceita', async () => {
    await commitContractPatch({ ...base, tituloNovo: { leadId: 'l1', contratoId: 'k1', valorCentavos: 8910, ordem: 4, vencimento: '2026-12-10' } });
    const [novo] = criados();
    expect(lista('hasOnly')).toEqual(expect.arrayContaining(Object.keys(novo.data)));
    expect(Object.keys(novo.data)).toEqual(expect.arrayContaining(lista('hasAll')));
    expect(novo.data).toMatchObject({ rotulo: 'Diferença do contrato', descricao: 'Correção do contrato', status: 'aberto', tenantId: 'acad', criadoEm: 'SERVIDOR', criadoPorId: 'c1', ordem: 4, valorCentavos: 8910 });
  });

  it('sem os parâmetros novos, o lote é o de antes', async () => {
    await commitContractPatch({ ...base });
    expect(atualizacoes()).toHaveLength(0);
    expect(criados()).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/titulosRules.test.js`
Expected: FAIL nos testes novos (`valorCorrigido` não existe na regra, e o lote não grava as parcelas).

- [ ] **Step 3: Implemente a gravação**

Em `src/lib/financeiro/titulosWrites.js`, logo abaixo de `export const MOTIVO_RECEBIMENTO_DESFEITO = 'Recebimento desfeito';`:

```js
export const MOTIVO_CONTRATO_CORRIGIDO = 'Contrato corrigido';
```

Em `src/lib/contractsWrites.js`:

1. Troque a linha do import de `./financeiro/titulosWrites.js` por estas duas:

```js
import { cancelamentoDoTitulo, MOTIVO_CONTRATO_CANCELADO, MOTIVO_CONTRATO_CORRIGIDO } from './financeiro/titulosWrites.js';
import { STATUS_TITULO } from './financeiro/titulos.js';
```

2. Na assinatura do `commitContractPatch`, troque `titulosCancelados = []` por:

```js
  titulosCancelados = [],
  // O Corrigir com parcelas (Financeiro B): o valor novo de cada parcela em
  // aberto ({ id, de, para, correcoesValor }), as canceladas e a parcela da
  // diferença. A regra confere o `de` e a lista contra o documento: parcela
  // que mudou em outra aba derruba o lote inteiro.
  titulosCorrigidos = [],
  titulosCanceladosPorCorrecao = [],
  tituloNovo = null
```

3. Logo depois do `for (const id of titulosCancelados || [])` (que termina antes do `batch.set` do contrato), acrescente:

```js
  const tituloDoc = (id) => doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, id);
  const agoraIso = new Date().toISOString();
  for (const t of titulosCorrigidos || []) {
    batch.update(tituloDoc(t.id), {
      valorCentavos: t.para,
      correcoesValor: [
        ...(t.correcoesValor || []),
        { de: t.de, para: t.para, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: agoraIso },
      ],
    });
  }
  for (const id of titulosCanceladosPorCorrecao || []) {
    batch.update(tituloDoc(id), cancelamentoDoTitulo({ motivo: MOTIVO_CONTRATO_CORRIGIDO, appUser }));
  }
  if (tituloNovo) {
    batch.set(doc(collection(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH)), {
      tenantId: appId,
      leadId: tituloNovo.leadId,
      contratoId: tituloNovo.contratoId,
      rotulo: 'Diferença do contrato',
      descricao: 'Correção do contrato',
      ordem: tituloNovo.ordem,
      valorCentavos: tituloNovo.valorCentavos,
      vencimento: tituloNovo.vencimento,
      status: STATUS_TITULO.ABERTO,
      criadoPorId: appUser?.id ?? null,
      criadoPorNome: appUser?.name ?? null,
      criadoEm: serverTimestamp(),
    });
  }
```

`contractsWrites.js` já importa `titulosWrites.js`, que importa `titulos.js`; importar `titulos.js` direto não cria ciclo.

- [ ] **Step 4: Implemente a regra**

Em `firestore.rules`, dentro do `match /artifacts/{appId}/public/data/stronix_titulos/{id}`, logo depois da função `contratoCancelado()`, acrescente (cada função tem um `return` só, terminando em `;`, que é o formato que o `funcao()` do teste lê):

```
      // O contrato do título é gravado no mesmo lote: é o Corrigir do contrato
      // (Financeiro B). O commitContractPatch grava o updatedAt do servidor.
      function contratoCorrigidoNoLote() {
        return resource.data.contratoId is string
          && getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_contratos/$(resource.data.contratoId)).data.updatedAt == request.time;
      }
      // A correção do valor, de aberto para aberto, por quem vende: só o valor
      // e a lista de correções mudam, e a lista cresce uma correção com o
      // valor de antes e o novo. Parcela que mudou em outra aba não bate o `de`.
      function valorCorrigido() {
        return resource.data.status == 'aberto'
          && request.resource.data.status == 'aberto'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['valorCentavos', 'correcoesValor'])
          && request.resource.data.valorCentavos is int
          && request.resource.data.valorCentavos > 0
          && request.resource.data.correcoesValor is list
          && request.resource.data.correcoesValor.size() == resource.data.get('correcoesValor', []).size() + 1
          && request.resource.data.correcoesValor[0:resource.data.get('correcoesValor', []).size()] == resource.data.get('correcoesValor', [])
          && request.resource.data.correcoesValor[request.resource.data.correcoesValor.size() - 1].keys().hasOnly(['de', 'para', 'porId', 'porNome', 'em'])
          && request.resource.data.correcoesValor[request.resource.data.correcoesValor.size() - 1].keys().hasAll(['de', 'para', 'porId', 'porNome', 'em'])
          && request.resource.data.correcoesValor[request.resource.data.correcoesValor.size() - 1].de == resource.data.valorCentavos
          && request.resource.data.correcoesValor[request.resource.data.correcoesValor.size() - 1].para == request.resource.data.valorCentavos
          && request.resource.data.correcoesValor[request.resource.data.correcoesValor.size() - 1].em is string
          && contratoCorrigidoNoLote();
      }
```

No `allow update`, troque:

```
          || (tituloCancelado()
            && request.resource.data.cancelamento.motivo == 'Contrato cancelado'
            && contratoCancelado()));
```

por:

```
          || valorCorrigido()
          || (tituloCancelado()
            && request.resource.data.cancelamento.motivo == 'Contrato corrigido'
            && contratoCorrigidoNoLote())
          || (tituloCancelado()
            && request.resource.data.cancelamento.motivo == 'Contrato cancelado'
            && contratoCancelado()));
```

- [ ] **Step 5: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulosRules.test.js`
Expected: PASS, inclusive os testes de antes.

- [ ] **Step 6: Valide a regra (só valida, não publica)**

Use `mcp__plugin_firebase_firebase__firebase_validate_security_rules` com o arquivo `firestore.rules` (tipo firestore). Expected: sem erro de sintaxe.

- [ ] **Step 7: Commit**

```bash
git add src/lib/contractsWrites.js src/lib/financeiro/titulosWrites.js firestore.rules src/lib/__tests__/titulosRules.test.js
git commit -m "feat: o Corrigir grava as parcelas no lote do contrato, com regra própria

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: o bloco "Parcelas em aberto" no Corrigir

**Files:**
- Modify: `src/modals/ContractEditModal.jsx`
- Test: `src/lib/__tests__/contractEditAdicional.behavior.test.js` (o `describe('o Corrigir avisa das parcelas já geradas', ...)`, da linha 166 até o fim desse describe)

O teste usa o harness do topo do arquivo: `montar`, `clicar`, `botao`, `digitar`, `campoAdicional`, `campoValor`, `texto`, `gravado`, `toast`, `contrato` (R$ 2.878,80 = Flow R$ 2.760 + Musculação 12 x R$ 9,90), `appUser` e o relógio em 30/11/2026.

- [ ] **Step 1: Troque o describe do aviso pelo do bloco**

No topo do arquivo, acrescente ao lado dos outros imports:

```js
import { DISCOUNT_REASONS } from '../renewal.js';
```

Substitua o `describe('o Corrigir avisa das parcelas já geradas', ...)` inteiro por:

```js
describe('o Corrigir refaz as parcelas em aberto', () => {
  const parcela = (id, extra = {}) => ({ id, contratoId: 'k1', leadId: 'l1', valorCentavos: 143940, status: 'aberto', vencimento: `2026-12-1${id.slice(1)}`, rotulo: `${id.slice(1)} de 2`, ordem: Number(id.slice(1)), ...extra });
  const bloco = () => document.body.querySelector('[data-slot="parcelas-correcao"]');
  const tirar = () => clicar(document.body.querySelector('button[aria-label="Tirar Musculação"]'));
  // O Corrigir pede o motivo quando o preço muda; escolhe o primeiro se ele aparecer.
  const salvar = async () => {
    const motivo = botao(DISCOUNT_REASONS[0]);
    if (motivo) await clicar(motivo);
    await clicar(botao('Salvar correção'));
  };

  it('sem mudar o total, o bloco não aparece', async () => {
    await montar({ titulos: [parcela('t1'), parcela('t2')] });
    expect(bloco()).toBe(null);
  });

  it('tirando o adicional, mostra o antes e o depois e grava as parcelas no lote', async () => {
    await montar({ titulos: [parcela('t1'), parcela('t2')] });
    await tirar();
    // O total cai R$ 118,80: em aberto 287880 - 11880 = 276000, R$ 1.380,00 cada.
    expect(texto(bloco())).toContain('R$ 1.439,40');
    expect(texto(bloco())).toContain('R$ 1.380,00');
    await salvar();
    const g = gravado();
    expect(g.titulosCorrigidos.map((x) => [x.id, x.de, x.para])).toEqual([['t1', 143940, 138000], ['t2', 143940, 138000]]);
    expect(g.interactionText).toContain('As 2 parcelas em aberto passaram a somar R$ 2.760,00.');
  });

  it('sem parcela em aberto e o total subindo, pede o vencimento e cria a diferença', async () => {
    await montar({ titulos: [parcela('t1', { status: 'pago' })] });
    // Plano de R$ 2.760 para R$ 2.880: o total sobe R$ 120,00.
    await digitar(campoValor(), '2.880,00');
    expect(texto(bloco())).toContain('Nova');
    const venc = document.body.querySelector('input[aria-label="Vencimento da parcela nova"]');
    expect(venc.value).toBe('2026-11-30');
    await salvar();
    expect(gravado().tituloNovo).toEqual({ contratoId: 'k1', leadId: 'l1', valorCentavos: 12000, ordem: 2, vencimento: '2026-11-30' });
  });

  it('o total caindo mais que o aberto cancela as em aberto e avisa o pago a mais', async () => {
    await montar({ titulos: [parcela('t1', { status: 'pago', valorCentavos: 280000 }), parcela('t2', { valorCentavos: 7880 })] });
    await tirar();
    // Em aberto R$ 78,80, o total cai R$ 118,80: sobra -R$ 40,00.
    expect(texto(bloco())).toContain('Cancelada');
    expect(texto(bloco())).toContain('O cliente já pagou R$ 40,00 a mais que o novo total. A devolução é feita por fora.');
    await salvar();
    expect(gravado().titulosCanceladosPorCorrecao).toEqual(['t2']);
  });

  it('sem o módulo, nada de parcelas', async () => {
    await montar({ titulos: [parcela('t1')], user: { ...appUser, tenantModules: [] }, contract: { ...contrato, adicionais: undefined, value: 2760, listValue: 2760 } });
    await digitar(campoValor(), '2.880,00');
    expect(bloco()).toBe(null);
  });

  it('a regra recusando o lote vira o aviso das parcelas que mudaram', async () => {
    commitContractPatch.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'permission-denied' }));
    await montar({ titulos: [parcela('t1'), parcela('t2')] });
    await tirar();
    await salvar();
    expect(toast.error).toHaveBeenCalledWith('As parcelas mudaram. Feche e abra de novo.');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/contractEditAdicional.behavior.test.js`
Expected: FAIL nos testes novos (não existe `[data-slot="parcelas-correcao"]`).

- [ ] **Step 3: Implemente no modal**

Em `src/modals/ContractEditModal.jsx`:

1. Imports novos:

```js
import { fraseDaCorrecao, mudaAlgo, parcelasDaCorrecao } from '../lib/financeiro/correcao.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
```

2. Estado novo, depois do `const [submitting, setSubmitting] = useState(false);`:

```js
  const [vencNova, setVencNova] = useState(() => hojeEmBrasilia());
```

3. Troque o trecho das linhas 129-136 (o comentário "O Corrigir não regera as parcelas…" e as consts `contratoId`, `temParcela`, `chaveAdicionais`, `novoTotal`, `totalMudou`, `avisaParcelas`) por:

```js
  // O Corrigir refaz as parcelas em aberto quando o total muda (Financeiro B).
  const contratoId = contract?.id ?? lead?.currentContractId;
  const novoTotal = preview?.contractPatch?.value;
  const correcao = stronix2 && Number.isFinite(novoTotal)
    ? parcelasDaCorrecao({
      titulos,
      contratoId,
      totalAntigoCentavos: Math.round((Number(contract?.value) || 0) * 100),
      totalNovoCentavos: Math.round(novoTotal * 100),
    })
    : null;
  const mostraParcelas = Boolean(correcao && (mudaAlgo(correcao) || correcao.pagoAMaisCentavos > 0));
```

Depois da troca, rode `grep -n "avisaParcelas\|temParcela\|totalMudou\|chaveAdicionais" src/modals/ContractEditModal.jsx` e garanta que não sobrou nenhum uso.

4. Em `handleConfirm`, depois da linha `if (bloqueio) { toast.warning(bloqueio); return; }`, acrescente:

```js
    if (correcao?.criar && !/^\d{4}-\d{2}-\d{2}$/.test(vencNova)) { toast.warning('Informe o vencimento da parcela nova.'); return; }
```

E troque a chamada `await commitContractPatch({ ... });` por:

```js
      const frase = correcao ? fraseDaCorrecao(correcao, { vencimento: vencNova }) : '';
      await commitContractPatch({
        db,
        lead,
        appUser,
        contractId: contract ? contract.id : lead?.currentContractId,
        contractPatch: built.contractPatch,
        leadPatch: built.leadPatch,
        interactionText: frase ? `${built.interactionText} ${frase}` : built.interactionText,
        linkedContractId: built.previousPatch ? previous.id : null,
        linkedContractPatch: built.previousPatch || null,
        titulosCorrigidos: correcao?.atualizar || [],
        titulosCanceladosPorCorrecao: (correcao?.cancelar || []).map((t) => t.id),
        tituloNovo: correcao?.criar
          ? { contratoId, leadId: lead.id, valorCentavos: correcao.criar.valorCentavos, ordem: correcao.criar.ordem, vencimento: vencNova }
          : null
      });
```

No `catch`, antes do `console.error`, acrescente:

```js
      if (e?.code === 'permission-denied' && mudaAlgo(correcao)) {
        toast.error('As parcelas mudaram. Feche e abra de novo.');
        return;
      }
```

O `finally` continua tirando o `submitting`.

5. Troque o `{avisaParcelas && ( <p data-slot="titulos-aviso" ...>...</p> )}` por:

```jsx
          {mostraParcelas && (
            <div data-slot="parcelas-correcao" className="rounded-[10px] border border-border px-3 py-2.5 flex flex-col gap-1.5">
              <p className="text-[12px] font-semibold text-foreground">Parcelas em aberto</p>
              {correcao.atualizar.map((t) => (
                <div key={t.id} className="num flex items-baseline justify-between gap-3 text-[12px]">
                  <span className="text-muted-foreground">{t.rotulo} · {t.vencimento.split('-').reverse().join('/')}</span>
                  <span><s className="text-muted-foreground">{fmtBRL(t.de / 100)}</s> <b className="text-foreground">{fmtBRL(t.para / 100)}</b></span>
                </div>
              ))}
              {correcao.cancelar.map((t) => (
                <div key={t.id} className="num flex items-baseline justify-between gap-3 text-[12px]">
                  <span className="text-muted-foreground">{t.rotulo} · {t.vencimento.split('-').reverse().join('/')}</span>
                  <span><s className="text-muted-foreground">{fmtBRL(t.de / 100)}</s> <b className="text-rose-700 dark:text-rose-300">Cancelada</b></span>
                </div>
              ))}
              {correcao.criar && (
                <div className="num flex items-center justify-between gap-3 text-[12px]">
                  <label className="flex items-center gap-2 text-muted-foreground">
                    Nova, vence em
                    <input
                      type="date"
                      aria-label="Vencimento da parcela nova"
                      value={vencNova}
                      onChange={(e) => setVencNova(e.target.value)}
                      className="h-8 rounded-md border border-border bg-card px-2 text-foreground"
                    />
                  </label>
                  <b className="text-foreground">{fmtBRL(correcao.criar.valorCentavos / 100)}</b>
                </div>
              )}
              {correcao.pagoAMaisCentavos > 0 && (
                <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-300 text-pretty">
                  O cliente já pagou {fmtBRL(correcao.pagoAMaisCentavos / 100)} a mais que o novo total. A devolução é feita por fora.
                </p>
              )}
            </div>
          )}
```

`fmtBRL` já é importado no modal.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/contractEditAdicional.behavior.test.js src/lib/__tests__/contractEditModal.test.js src/lib/__tests__/contractEditMotivo.test.js`
Expected: PASS. Se um valor do teste não bater, refaça a conta do comentário dele antes de mexer no código.

- [ ] **Step 5: Lint**

Run: `node_modules/.bin/eslint src/modals/ContractEditModal.jsx src/lib/financeiro/correcao.js src/lib/contractsWrites.js`
Expected: sem erro.

- [ ] **Step 6: Commit**

```bash
git add src/modals/ContractEditModal.jsx src/lib/__tests__/contractEditAdicional.behavior.test.js
git commit -m "feat: o Corrigir mostra e grava as parcelas em aberto refeitas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: linha do tempo e documentação

**Files:**
- Test: `src/lib/__tests__/timeline.test.js` (dentro do `describe('contractEventOf: o tipo, o plano e o valor do próprio evento', ...)`, linha 351)
- Modify: `CLAUDE.md`

- [ ] **Step 1: Escreva o teste**

Primeiro leia um teste de correção que já existe nesse `describe` (procure "Contrato corrigido" no arquivo) e copie dele a forma do objeto de entrada e os nomes que o `contractEventOf` devolve para o tipo, o plano e o valor. Depois acrescente um teste igual a ele, com o texto:

```js
'Contrato corrigido — Plano Flow (R$ 2.760,00), vigência 11/10/2026 → 11/10/2027. As 2 parcelas em aberto passaram a somar R$ 2.760,00.'
```

e espere o mesmo tipo da correção, o plano "Flow" e o valor 2760. Faça o mesmo com o fim "As parcelas em aberto foram canceladas. O cliente pagou R$ 40,00 a mais que o novo total.", esperando o valor 2760 e não 40.

- [ ] **Step 2: Rode**

Run: `npx vitest run src/lib/__tests__/timeline.test.js`
Expected: PASS sem mudar código. Se falhar porque o leitor pegou o segundo "R$", corrija o leitor em `src/lib/timeline.js` para ler o valor só no primeiro "(R$ …)" e rode de novo.

- [ ] **Step 3: Atualize o CLAUDE.md**

Na seção "## Financeiro do cliente" do `CLAUDE.md`, troque o item que começa com "**Em aberto para o Johnny:** o Corrigir do contrato pode trocar o valor ou o plano depois da venda" por:

```markdown
- **O Corrigir refaz as parcelas em aberto** (Financeiro B, spec `docs/superpowers/specs/2026-12-01-financeiro-b-antigos-e-corrigir-design.md`). Com o módulo e o total do contrato mudando, a diferença do total (novo menos antigo, para não apagar o desconto de uma renegociação) é somada ao que está em aberto e dividida igual entre as parcelas em aberto, com o resto na primeira e os vencimentos de antes (`parcelasDaCorrecao`, em `src/lib/financeiro/correcao.js`). Sem parcela em aberto e o total subindo, nasce "Diferença do contrato" com o vencimento escolhido; o total caindo mais que o aberto cancela as em aberto ("Contrato corrigido") e avisa o pago a mais, que se devolve por fora. Contrato sem parcela não muda. As parcelas vão no mesmo lote do `commitContractPatch` (`titulosCorrigidos`, `titulosCanceladosPorCorrecao` e `tituloNovo`), e a regra (`valorCorrigido()` e o cancelamento "Contrato corrigido", os dois com `contratoCorrigidoNoLote()`, que confere o `updatedAt` do contrato no lote) recusa a parcela que mudou em outra aba, pelo `de` e pela lista `correcoesValor`. A recusa vira "As parcelas mudaram. Feche e abra de novo.". Uma parcela lançada em outra aba com o Corrigir aberto fica fora da conta (risco aceito). O texto da correção na linha do tempo ganha a frase das parcelas no fim. O trancamento não mexe nas parcelas.
```

- [ ] **Step 4: Rode tudo**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde.

- [ ] **Step 5: Commit**

```bash
git add src/lib/__tests__/timeline.test.js CLAUDE.md
git commit -m "docs: o Corrigir refazendo as parcelas no CLAUDE.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

(Se o Step 2 exigiu mexer no leitor, inclua `src/lib/timeline.js` no `git add`.)

---

## Antes do merge (quem coordena, não o subagente)

1. Trazer a `origin/main` para o branch e rodar os testes de novo.
2. Com o OK do Johnny, publicar a regra pelo `publicar-regra.mjs` do scratchpad e anotar o ruleset novo e o anterior.
3. Só então pedir o merge.
