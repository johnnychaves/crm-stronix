# Financeiro C, PR 3: taxa da maquininha e valor líquido

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a academia configura a taxa da maquininha por forma de pagamento e, no crédito, por número de vezes, em Configurações → Administrativo → Financeiro; cada recebimento grava a taxa em centavos (`taxaCentavos`), o Receber mostra a taxa numa linha discreta sem mudar o que o aluno paga, e o Caixa do dia mostra o bruto, a taxa e o líquido, no total e por forma.

**Architecture:** as taxas entram na configuração que o PR 1 criou (`stronix_config/financeiro`, lida por `src/lib/financeiro/config.js` e entregue pelo `GeneralConfigContext` como `financeiro`), no campo `taxas`. A conta mora num arquivo novo e puro, `src/lib/financeiro/taxa.js`: `taxaDoRecebimento` devolve a % da forma (no crédito, a da vez ou a da vez anterior que tem taxa) e `taxaDaLinha` aplica a % ao total recebido de cada título (parcela, multa e juros). O `receberTitulos` grava `taxaCentavos` em todo recebimento, e a regra `tituloRecebido()` passa a exigir a chave. O `caixaDoDia` soma a taxa e o líquido, e a Receita e a comissão continuam no bruto.

**Tech Stack:** React 19, Firebase SDK 12 (Firestore), Vitest com jsdom, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md`, "A configuração do Financeiro" e "Parte 3". Este plano roda **depois** do PR 1 (`docs/superpowers/plans/2026-12-01-financeiro-c-01-multa-e-juros.md`) e do PR 2 (comprovante): ele edita arquivos que o PR 1 criou (`config.js`, `FinanceiroSection.jsx`, `financeiroConfig.test.js`, `financeiroConfigWrites.test.js`, `financeiroSection.behavior.test.js`) e trechos que o PR 1 mudou (`receberTitulos`, `caixaDoDia`, `ReceberTitulosModal`, `CaixaAba`, a regra `tituloRecebido()`). Os trechos "troque X por Y" deste plano citam o código como fica depois do PR 1. Se o PR 2 mexeu no mesmo trecho, mantenha o que o PR 2 pôs e acrescente só o que este plano pede.

**Branch:** `feat/financeiro-c-03-taxa`, a partir da `origin/main` já com os PRs 1 e 2. Rode `npm ci` antes da linha de base e confira que o `package-lock.json` não mudou.

**Comandos:** um teste `npx vitest run <arquivo>`; lint `node_modules/.bin/eslint <arquivos>`; tudo `npm run lint && npm test && npm run verificar:sentry && npm run build`.

## Decisões deste plano (a spec não fechou)

1. **O PR 1 não criou o campo `taxas`.** A spec põe as taxas no mesmo documento, mas o plano do PR 1 só lê multa, juros e tolerância. Este plano acrescenta a leitura, a validação, a gravação e a tela das taxas, sem duplicar nada: usa o `configFinanceiro`, o `problemaDoCampo`, o `patchDaConfig`, o `gravarConfigFinanceiro` e o `CampoConfig` do PR 1.
2. **Cada taxa é um campo gravado sozinho**, como os do PR 1. O nome do campo é um caminho: `taxas.Pix`, `taxas.Cartão de débito`, `taxas.credito.3`. O `patchDaConfig` passa a montar o objeto aninhado (`{ taxas: { credito: { 3: 4.1 } } }`), e o `setDoc` com `merge` junta os mapas sem apagar as outras taxas. O `gravarConfigFinanceiro` não muda.
3. **Campo vazio grava `null`.** Na forma, `null` (ou ausente) é taxa 0. No crédito, `null` é "sem taxa nesta vez": vale a da vez anterior que tem taxa e, sem nenhuma, 0.
4. **A tela mostra o crédito de 1x a 12x.** A leitura aceita até 24x, porque um contrato pode parcelar até 24x (`limiteDoCartao`). De 13x em diante vale a regra da vez anterior, então a taxa de 12x cobre o resto.
5. **A taxa incide sobre o total recebido do título**, com a multa e os juros (`totalRecebidoCentavos`, do PR 1), como a spec diz ("total recebido"). É calculada e arredondada (`Math.round`) por título, porque cada título guarda o próprio recebimento. O Receber mostra a soma das taxas de cada título, que é o que o Caixa vai somar; com vários títulos, isso pode diferir em um centavo da conta feita sobre o total.
6. **`taxaCentavos` é gravada sempre**, 0 quando a forma não tem taxa, porque a regra a põe no `hasAll`. O recebimento sem a chave é o de antes deste PR, e só ele aparece como "sem taxa registrada".
7. **A regra confere só o tipo** (inteiro de 0 ou mais), como na multa: a % depende da configuração do momento, e quem confere a conta é a gravação.
8. **A Receita, a comissão, o "Entrou hoje" da faixa e o pago da ficha seguem no bruto.** O `totalRecebidoCentavos` não soma nem desconta a taxa. O Ver recebimento e o comprovante não mostram a taxa: ela é da academia, não do aluno, e a spec não pede.
9. **O `caixaDoDia` mantém o nome `totalCentavos` para o bruto**, porque a aba Cobrar usa o `CaixaResumo`, e acrescenta `taxaCentavos`, `liquidoCentavos` e `semTaxa` (quantos recebimentos não têm a taxa gravada), no total e em cada forma. O cartão compacto da aba Cobrar mostra só as linhas do total (bruto, taxa e líquido), sem o detalhe por forma.
10. **A linha da taxa no Receber aparece assim que há forma com taxa e valor válido**, sem esperar o rodapé ficar pronto: no crédito, a bandeira é obrigatória, e a pessoa quer ver a taxa ao escolher as vezes.
11. **O Desfazer leva a `taxaCentavos` junto para `estornos`.** A regra do estorno compara o recebimento inteiro (`recebimento == resource.data.recebimento`) e não precisa mudar.
12. **`config.js` guarda a própria lista de formas com taxa** (`TAXA_FORMAS`), em vez de importar `titulos.js`, para continuar sem dependência. Um teste confere que ela é a `FORMAS` sem o crédito.

---

## Arquivos

- Criar `src/lib/financeiro/taxa.js` e `src/lib/__tests__/taxa.test.js`.
- Criar `src/lib/__tests__/receberTaxa.behavior.test.js`.
- Modificar `src/lib/financeiro/config.js` (do PR 1), `src/lib/financeiro/titulosWrites.js`, `src/lib/financeiro/cobranca.js`.
- Modificar `src/views/settings/financeiro/FinanceiroSection.jsx` (do PR 1), `src/modals/ReceberTitulosModal.jsx`, `src/views/financeiro/CaixaAba.jsx`.
- Modificar `firestore.rules` (função `tituloRecebido()`).
- Modificar os testes `src/lib/__tests__/financeiroConfig.test.js`, `financeiroConfigWrites.test.js`, `financeiroSection.behavior.test.js` (os três do PR 1), `titulos.test.js`, `titulosWrites.test.js`, `titulosRules.test.js`, `cobranca.test.js`, `financeiroCaixa.behavior.test.js`, `medir.test.js`, `comissoesCalcular.test.js`.
- Modificar `CLAUDE.md`.

---

### Task 1: as taxas na configuração

**Files:**
- Modify: `src/lib/financeiro/config.js`
- Test: `src/lib/__tests__/financeiroConfig.test.js`

- [ ] **Step 1: Escreva o teste**

Em `src/lib/__tests__/financeiroConfig.test.js`:

1. Troque o import do topo por:

```js
import {
  configFinanceiro, cobraAcrescimo, lerPercentual, lerDias, percentualTexto, problemaDoCampo, patchDaConfig, TAXA_FORMAS,
} from '../financeiro/config.js';
import { FORMAS } from '../financeiro/titulos.js';
```

2. Troque o bloco `describe('configFinanceiro', () => { ... });` inteiro por (a leitura passa a devolver `taxas`):

```js
describe('configFinanceiro', () => {
  const VAZIA = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { credito: {} } };

  it('sem documento: sem multa, sem juros, tolerância zero e sem taxas', () => {
    expect(configFinanceiro(null)).toEqual(VAZIA);
    expect(configFinanceiro(undefined)).toEqual(VAZIA);
  });

  it('lê os valores válidos e descarta os de fora', () => {
    expect(configFinanceiro({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 3 })).toEqual({ ...VAZIA, multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 3 });
    expect(configFinanceiro({ multaPercent: 25, jurosMesPercent: '1', toleranciaDias: 31 })).toEqual(VAZIA);
    expect(configFinanceiro({ multaPercent: 2.555 }).multaPercent).toBe(null);
    expect(configFinanceiro({ multaPercent: 1.15 }).multaPercent).toBe(1.15);
  });

  it('é idempotente: aceita o que ela mesma devolveu, com campos a mais', () => {
    const c = { ...configFinanceiro({ multaPercent: 2, taxas: { Pix: 1, credito: { 2: 4.1 } } }), pronta: true, erro: false };
    expect(configFinanceiro(c)).toEqual({ ...VAZIA, multaPercent: 2, taxas: { Pix: 1, credito: { 2: 4.1 } } });
  });

  it('cobra acréscimo só com multa ou juros acima de zero', () => {
    expect(cobraAcrescimo(configFinanceiro(null))).toBe(false);
    expect(cobraAcrescimo(configFinanceiro({ multaPercent: 0, jurosMesPercent: 0 }))).toBe(false);
    expect(cobraAcrescimo(configFinanceiro({ jurosMesPercent: 1 }))).toBe(true);
  });
});
```

3. No fim do arquivo, acrescente:

```js
describe('as taxas da maquininha (PR 3)', () => {
  it('lê a taxa de cada forma e do crédito por vez, e descarta o resto', () => {
    const taxas = { Pix: 0.99, Dinheiro: 0, 'Cartão de débito': 1.2, Boleto: 31, Outra: 2, credito: { 1: 3.2, 2: '4', 3: 4.1, 25: 9 } };
    expect(configFinanceiro({ taxas }).taxas).toEqual({ Pix: 0.99, Dinheiro: 0, 'Cartão de débito': 1.2, credito: { 1: 3.2, 3: 4.1 } });
    expect(configFinanceiro({ taxas: 'x' }).taxas).toEqual({ credito: {} });
  });

  it('a lista de formas com taxa é a do Financeiro, sem o crédito', () => {
    expect([...TAXA_FORMAS, 'Cartão de crédito'].sort()).toEqual([...FORMAS].sort());
  });

  it('o problema de cada taxa', () => {
    expect(problemaDoCampo('taxas.Pix', 1.2)).toBe('');
    expect(problemaDoCampo('taxas.Pix', null)).toBe('');
    expect(problemaDoCampo('taxas.credito.12', 9.9)).toBe('');
    expect(problemaDoCampo('taxas.credito.24', 12)).toBe('');
    expect(problemaDoCampo('taxas.Pix', 31)).toBe('Use um número de 0 a 30.');
    expect(problemaDoCampo('taxas.Pix', Number.NaN)).toBe('Use um número com até duas casas, como 2 ou 2,5.');
    expect(problemaDoCampo('taxas.Cartão de crédito', 1)).toBe('Campo desconhecido.');
    expect(problemaDoCampo('taxas.credito.0', 1)).toBe('Campo desconhecido.');
    expect(problemaDoCampo('taxas.credito.25', 1)).toBe('Campo desconhecido.');
  });

  it('o que se grava é o campo sozinho, aninhado', () => {
    expect(patchDaConfig('taxas.Cartão de débito', 1.2)).toEqual({ taxas: { 'Cartão de débito': 1.2 } });
    expect(patchDaConfig('taxas.credito.3', null)).toEqual({ taxas: { credito: { 3: null } } });
    expect(patchDaConfig('multaPercent', 2)).toEqual({ multaPercent: 2 });
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroConfig.test.js`
Expected: FAIL (`TAXA_FORMAS` não existe, e a leitura não devolve `taxas`).

- [ ] **Step 3: Implemente** em `src/lib/financeiro/config.js`

1. Logo depois da linha `const lerPct = (v, max) => (percentOk(v, max) ? v : null);` (o `lerTaxas` usa o `lerPct` e o `percentOk`, então o bloco vem depois deles), acrescente:

```js
// Taxa da maquininha (PR 3): por forma e, no crédito, por número de vezes. A
// lista é a FORMAS de titulos.js sem o crédito, escrita aqui para este arquivo
// continuar sem dependência (o teste confere as duas).
export const TAXA_MAX = 30;
export const TAXA_FORMAS = Object.freeze(['Pix', 'Dinheiro', 'Cartão de débito', 'Boleto', 'Transferência']);
export const CREDITO_MAX_VEZES = 24;
export const CREDITO_VEZES_NA_TELA = 12;
const CAMPO_TAXA_CREDITO_RE = /^taxas\.credito\.([1-9]|1\d|2[0-4])$/;
const campoDeTaxa = (campo) => TAXA_FORMAS.some((f) => campo === `taxas.${f}`) || CAMPO_TAXA_CREDITO_RE.test(campo);

// Só as taxas válidas ficam; a vez do crédito é a chave do mapa (texto no
// Firestore). Ausente ou null é "sem taxa".
function lerTaxas(t) {
  const d = t && typeof t === 'object' ? t : {};
  const out = { credito: {} };
  for (const f of TAXA_FORMAS) {
    const v = lerPct(d[f], TAXA_MAX);
    if (v != null) out[f] = v;
  }
  const c = d.credito && typeof d.credito === 'object' ? d.credito : {};
  for (let n = 1; n <= CREDITO_MAX_VEZES; n += 1) {
    const v = lerPct(c[n], TAXA_MAX);
    if (v != null) out.credito[n] = v;
  }
  return out;
}
```

2. Em `configFinanceiro`, acrescente a chave `taxas` ao objeto devolvido, depois de `toleranciaDias`:

```js
    taxas: lerTaxas(d.taxas),
```

3. Em `problemaDoCampo`, logo depois do bloco `if (campo === 'toleranciaDias') { ... }`, acrescente:

```js
  if (String(campo).startsWith('taxas.')) {
    if (!campoDeTaxa(campo)) return 'Campo desconhecido.';
    if (valor === null) return '';
    if (Number.isNaN(valor)) return 'Use um número com até duas casas, como 2 ou 2,5.';
    return percentOk(valor, TAXA_MAX) ? '' : `Use um número de 0 a ${TAXA_MAX}.`;
  }
```

4. Troque o `patchDaConfig` por:

```js
// O que vai para o documento, com merge. O campo da taxa é um caminho
// ('taxas.credito.3') e vira o objeto aninhado: o merge do setDoc junta os
// mapas sem apagar as outras taxas.
export const patchDaConfig = (campo, valor) => String(campo).split('.').reduceRight((acc, k) => ({ [k]: acc }), valor);
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroConfig.test.js src/lib/__tests__/financeiroConfigWrites.test.js src/lib/__tests__/acrescimo.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/config.js src/lib/__tests__/financeiroConfig.test.js
git commit -m "feat: taxas da maquininha na configuração do Financeiro

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: a gravação de cada taxa

**Files:**
- Test: `src/lib/__tests__/financeiroConfigWrites.test.js`

O `gravarConfigFinanceiro` do PR 1 já chama `problemaDoCampo` e `patchDaConfig`; este passo só cobra que a taxa chega aninhada.

- [ ] **Step 1: Escreva o teste** (no fim do `describe('gravarConfigFinanceiro', ...)`)

```js
  it('a taxa vai aninhada, só a da forma ou a da vez (PR 3)', async () => {
    await gravarConfigFinanceiro({ db: {}, campo: 'taxas.credito.3', valor: 4.1, appUser: { id: 'g1' } });
    expect(m.sets).toEqual([{
      path: 'artifacts/acad/public/data/stronix_config/financeiro',
      data: { taxas: { credito: { 3: 4.1 } }, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' },
      opts: { merge: true },
    }]);
  });

  it('a taxa acima de 30 é recusada sem gravar', async () => {
    await expect(gravarConfigFinanceiro({ db: {}, campo: 'taxas.Pix', valor: 31, appUser: {} })).rejects.toMatchObject({ code: 'invalido', message: 'Use um número de 0 a 30.' });
    expect(m.sets).toHaveLength(0);
  });
```

- [ ] **Step 2: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroConfigWrites.test.js`
Expected: PASS (a Task 1 já fez o trabalho; se falhar, a falha está no `patchDaConfig` ou no `problemaDoCampo`).

- [ ] **Step 3: Commit**

```bash
git add src/lib/__tests__/financeiroConfigWrites.test.js
git commit -m "test: a gravação da taxa da maquininha vai aninhada

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: a conta da taxa

**Files:**
- Create: `src/lib/financeiro/taxa.js`
- Test: `src/lib/__tests__/taxa.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/taxa.test.js
// A taxa da maquininha (spec 2026-12-01-financeiro-c, Parte 3): a % do
// recebimento (por forma; no crédito, por vez, com a vez anterior de reserva) e
// a taxa em centavos de cada título, sobre o total recebido dele.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { taxaDoRecebimento, taxaCentavosDe, taxaDaLinha, taxaDasLinhas, taxaRegistrada, textoDaTaxa } from '../financeiro/taxa.js';

describe('taxa.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/taxa.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

describe('taxaDoRecebimento', () => {
  const config = { taxas: { Pix: 0.99, 'Cartão de débito': 1.2, credito: { 1: 3.2, 2: 4.1, 6: 6.5 } } };

  it('a da forma; sem taxa, zero', () => {
    expect(taxaDoRecebimento({ forma: 'Pix', vezesCartao: null, config })).toBe(0.99);
    expect(taxaDoRecebimento({ forma: 'Cartão de débito', vezesCartao: 1, config })).toBe(1.2);
    expect(taxaDoRecebimento({ forma: 'Dinheiro', vezesCartao: null, config })).toBe(0);
    expect(taxaDoRecebimento({ forma: 'Pix', vezesCartao: null, config: null })).toBe(0);
  });

  it('no crédito, a da vez; sem ela, a da vez anterior que tem taxa', () => {
    const credito = (vezesCartao) => taxaDoRecebimento({ forma: 'Cartão de crédito', vezesCartao, config });
    expect(credito(1)).toBe(3.2);
    expect(credito(2)).toBe(4.1);
    expect(credito(3)).toBe(4.1);
    expect(credito(5)).toBe(4.1);
    expect(credito(6)).toBe(6.5);
    expect(credito(24)).toBe(6.5);
    expect(credito(null)).toBe(3.2);
  });

  it('crédito sem nenhuma taxa: zero', () => {
    expect(taxaDoRecebimento({ forma: 'Cartão de crédito', vezesCartao: 3, config: { taxas: { Pix: 1 } } })).toBe(0);
  });
});

describe('a taxa em centavos', () => {
  it('arredonda a conta de cada valor', () => {
    expect(taxaCentavosDe(13390, 3.2)).toBe(428);
    expect(taxaCentavosDe(10000, 0)).toBe(0);
    expect(taxaCentavosDe(100, 0.5)).toBe(1);
  });

  it('a linha paga a taxa sobre a parcela, a multa e os juros', () => {
    expect(taxaDaLinha({ pagoCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }, 3.2)).toBe(428);
    expect(taxaDaLinha({ pagoCentavos: 24900 }, 1)).toBe(249);
  });

  it('a soma das linhas pula o título que não recebe nada', () => {
    expect(taxaDasLinhas([{ pagoCentavos: 24900 }, { pagoCentavos: 10000, multaCentavos: 0, jurosCentavos: 0 }, { pagoCentavos: 0 }], 1)).toBe(349);
    expect(taxaDasLinhas([], 3)).toBe(0);
  });

  it('o texto do Receber', () => {
    expect(textoDaTaxa(428, 3.2)).toBe('Taxa da maquininha: R$ 4,28 (3,2%)');
    expect(textoDaTaxa(274, 1)).toBe('Taxa da maquininha: R$ 2,74 (1%)');
  });

  it('o recebimento de antes do PR 3 não tem a taxa registrada', () => {
    expect(taxaRegistrada({ taxaCentavos: 0 })).toBe(true);
    expect(taxaRegistrada({ taxaCentavos: 428 })).toBe(true);
    expect(taxaRegistrada({ valorCentavos: 100 })).toBe(false);
    expect(taxaRegistrada(null)).toBe(false);
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/taxa.test.js`
Expected: FAIL, o módulo `../financeiro/taxa.js` não existe.

- [ ] **Step 3: Implemente**

```js
// src/lib/financeiro/taxa.js
// A taxa da maquininha (spec 2026-12-01-financeiro-c, Parte 3). A % é a da
// forma e, no crédito, a do número de vezes; sem taxa naquela vez, vale a da
// vez anterior que tenha, e sem nenhuma, 0. A taxa em centavos é calculada por
// título, sobre o total recebido dele (parcela, multa e juros), e gravada no
// recebimento: mudar a configuração depois não muda o que já foi recebido. Não
// entra na Receita nem na comissão. Puro: o Receber, a gravação e o caixa usam.
import { configFinanceiro, CREDITO_MAX_VEZES, percentualTexto } from './config.js';
import { fmtBRL } from '../format.js';

const CREDITO = 'Cartão de crédito';

export function taxaDoRecebimento({ forma, vezesCartao, config }) {
  const { taxas } = configFinanceiro(config);
  if (forma !== CREDITO) return taxas[forma] ?? 0;
  const vezes = Number.isInteger(vezesCartao) && vezesCartao >= 1 ? Math.min(vezesCartao, CREDITO_MAX_VEZES) : 1;
  for (let n = vezes; n >= 1; n -= 1) {
    if (taxas.credito[n] != null) return taxas.credito[n];
  }
  return 0;
}

export const taxaCentavosDe = (totalCentavos, pct) => Math.round(((Number(totalCentavos) || 0) * (Number(pct) || 0)) / 100);

// Uma linha da distribuição (distribuirComAcrescimo): o que o título recebeu.
export const taxaDaLinha = (l, pct) => taxaCentavosDe((Number(l?.pagoCentavos) || 0) + (Number(l?.multaCentavos) || 0) + (Number(l?.jurosCentavos) || 0), pct);

// A soma do Receber, igual à que a gravação guarda título a título.
export const taxaDasLinhas = (linhas, pct) => (linhas || []).filter((l) => l.pagoCentavos > 0).reduce((s, l) => s + taxaDaLinha(l, pct), 0);

// O recebimento de antes do PR 3 não tem a chave: o caixa o marca.
export const taxaRegistrada = (r) => Number.isInteger(r?.taxaCentavos);

export const textoDaTaxa = (centavos, pct) => `Taxa da maquininha: ${fmtBRL((Number(centavos) || 0) / 100)} (${percentualTexto(pct)}%)`;
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/taxa.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/taxa.js src/lib/__tests__/taxa.test.js
git commit -m "feat: conta da taxa da maquininha por forma e por vez no crédito

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: a gravação e a regra do recebimento

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js` (`receberTitulos`)
- Modify: `firestore.rules` (função `tituloRecebido()`)
- Test: `src/lib/__tests__/titulosWrites.test.js`, `src/lib/__tests__/titulosRules.test.js`

- [ ] **Step 1: Escreva os testes**

Em `src/lib/__tests__/titulosWrites.test.js`, acrescente `'taxaCentavos'` à constante `CHAVES_DO_RECEBIMENTO`. Depois do PR 1 ela fica assim (se o PR 2 acrescentou chaves, mantenha-as):

```js
const CHAVES_DO_RECEBIMENTO = [
  'acrescimoDispensado', 'autorizacao', 'bandeira', 'data', 'detalhe', 'forma', 'jurosCentavos', 'multaCentavos', 'nsu', 'obs',
  'porId', 'porNome', 'registradoEm', 'restanteId', 'taxaCentavos', 'titularCpf', 'titularNome', 'valorCentavos', 'vezesCartao',
];
```

e acrescente, logo antes de `describe('desfazerRecebimento', () => {`:

```js
describe('receberTitulos com a taxa da maquininha (Financeiro C, PR 3)', () => {
  const TAXAS = { Pix: 1, 'Cartão de débito': 1.2, credito: { 1: 3.2, 2: 4.1 } };
  const credito = (vezesCartao) => ({ valorCentavos: 24900, forma: 'Cartão de crédito', vezesCartao, bandeira: 'Visa', data: '2026-09-05', vencimentoRestante: null });

  it('grava a taxa da forma sobre o valor recebido', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(249);
  });

  it('no crédito, a taxa da vez; sem ela, a da vez anterior', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: credito(3) });
    // 4,1% de R$ 249,00 = R$ 10,209.
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(1021);
  });

  it('no débito, a taxa do débito', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: { ...pix(24900), forma: 'Cartão de débito', vezesCartao: 1 } });
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(299);
  });

  it('a taxa incide sobre a parcela, a multa e os juros', async () => {
    // t1 vence em 05/09; hoje é 15/09: multa R$ 4,98 e juros R$ 0,83; total R$ 254,81; 1% = R$ 2,55.
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(25481),
      config: { multaPercent: 2, jurosMesPercent: 1, taxas: TAXAS }, agora: new Date(Date.UTC(2026, 8, 15, 15)),
    });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, multaCentavos: 498, jurosCentavos: 83, taxaCentavos: 255 });
  });

  it('sem taxa configurada, grava zero', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento.taxaCentavos).toBe(0);
  });

  it('o parcial cobra a taxa só do que entrou', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: { taxas: TAXAS }, recebimento: pix(15000, { vencimentoRestante: '2026-10-05' }) });
    const pago = m.store.get(T('t1'));
    expect(pago.recebimento.taxaCentavos).toBe(150);
    expect(m.store.get(T(pago.recebimento.restanteId))).not.toHaveProperty('taxaCentavos');
  });
});
```

Em `src/lib/__tests__/titulosRules.test.js`, no teste `'a regra confere os dados do cartão e do titular (as sete chaves novas)'`, some 1 ao `toHaveLength` (depois do PR 1 ele é `18`; fica `19`). Depois, logo depois do teste `'a regra confere a multa, os juros e a dispensa (Financeiro C)'` (do PR 1), acrescente:

```js
  it('a regra confere a taxa da maquininha (Financeiro C, PR 3)', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900), config: { taxas: { Pix: 1 } } });
    const corpo = funcao('tituloRecebido');
    const r = atualizacoes()[0].data.recebimento;
    expect(r.taxaCentavos).toBe(249);
    expect(chavesDe(corpo, 'hasOnly')).toContain('taxaCentavos');
    expect(chavesDe(corpo, 'hasAll')).toContain('taxaCentavos');
    for (const trecho of [
      'request.resource.data.recebimento.taxaCentavos is int',
      'request.resource.data.recebimento.taxaCentavos >= 0',
    ]) expect(corpo, trecho).toContain(trecho);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js`
Expected: FAIL (a chave `taxaCentavos` não é gravada e a regra não a conhece).

- [ ] **Step 3: Implemente a gravação** em `src/lib/financeiro/titulosWrites.js`

1. Acrescente aos imports, logo depois da linha do `./acrescimo.js` (que o PR 1 pôs):

```js
import { taxaDaLinha, taxaDoRecebimento } from './taxa.js';
```

2. No comentário do `receberTitulos`, logo depois da frase do PR 1 que termina em "com `motivoDispensa`.", acrescente:

```js
// Taxa da maquininha (Financeiro C, PR 3): a % sai da mesma `config`, pela
// forma e pelas vezes, e cada título grava `taxaCentavos` sobre o próprio total
// recebido (parcela, multa e juros). Sempre gravada: 0 sem taxa.
```

3. Logo depois do fechamento do objeto `const comum = { ... };`, acrescente:

```js
    const pctTaxa = taxaDoRecebimento({ forma: comum.forma, vezesCartao: comum.vezesCartao, config });
```

4. No `tx.update(tituloRef(db, linha.id), { ... })`, dentro do objeto `recebimento`, logo depois de `acrescimoDispensado: dispensado,`, acrescente:

```js
          taxaCentavos: taxaDaLinha(linha, pctTaxa),
```

O restante (`tx.set(restanteRef, ...)`) não muda: título em aberto não tem taxa.

- [ ] **Step 4: Implemente a regra** em `firestore.rules`, função `tituloRecebido()`

1. Nas duas linhas de chaves do recebimento (`request.resource.data.recebimento.keys().hasOnly([...])` e `...hasAll([...])`), acrescente `'taxaCentavos'` no fim de cada lista, logo antes do `])`. Depois do PR 1 elas terminam em `..., 'multaCentavos', 'jurosCentavos', 'acrescimoDispensado'])` e passam a terminar em `..., 'multaCentavos', 'jurosCentavos', 'acrescimoDispensado', 'taxaCentavos'])`.

2. Logo depois da linha `&& request.resource.data.recebimento.jurosCentavos >= 0` (do PR 1), acrescente:

```
          // Taxa da maquininha (Financeiro C, PR 3): só o tipo; a % depende da
          // configuração do momento, e quem confere a conta é a gravação.
          && request.resource.data.recebimento.taxaCentavos is int
          && request.resource.data.recebimento.taxaCentavos >= 0
```

O comentário fica no meio da expressão, como o do PR 1. Se o validador do Step 6 recusar o comentário ali, mova-o para cima do `function tituloRecebido()`.

- [ ] **Step 5: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js`
Expected: PASS, inclusive os testes de antes (o primeiro teste do recebimento compara as chaves gravadas com o `hasOnly`).

- [ ] **Step 6: Valide a regra (só valida, não publica)**

Use `mcp__plugin_firebase_firebase__firebase_validate_security_rules` com o arquivo `firestore.rules` (tipo firestore). Expected: sem erro de sintaxe.

- [ ] **Step 7: Commit**

```bash
git add src/lib/financeiro/titulosWrites.js firestore.rules src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js
git commit -m "feat: o recebimento grava a taxa da maquininha, com regra

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: a Receita e a comissão ficam no bruto

**Files:**
- Test: `src/lib/__tests__/titulos.test.js`, `src/lib/__tests__/medir.test.js`, `src/lib/__tests__/comissoesCalcular.test.js`

Nenhum código muda: `totalRecebidoCentavos` não lê a taxa, e a comissão usa o `valorCentavos`. Os testes cobram que continue assim.

- [ ] **Step 1: Escreva os testes**

Em `titulos.test.js`, dentro do `describe('o total recebido com o acréscimo (Financeiro C)', ...)` do PR 1, acrescente:

```js
  it('a taxa da maquininha não entra no total recebido (PR 3)', () => {
    expect(totalRecebidoCentavos({ valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48, taxaCentavos: 428 })).toBe(13390);
  });
```

Em `medir.test.js`, logo depois do teste `'receita: soma a multa e os juros recebidos (Financeiro C)'` do PR 1:

```js
  it('receita: a taxa da maquininha não sai do total (Financeiro C, PR 3)', () => {
    const comTaxa = [...titulos, { id: 't9', contratoId: 'k1', status: 'pago', valorCentavos: 10000, recebimento: { valorCentavos: 10000, multaCentavos: 0, jurosCentavos: 0, taxaCentavos: 320, data: '2026-11-15' } }];
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [] }], mes: '2026-11', agora: AGORA, contratos, titulos: comTaxa });
    expect(m.feito).toBe(80000 + 10000);
    expect(m.feitoPorPessoa.ana).toBe(60000 + 10000);
  });
```

Em `comissoesCalcular.test.js`, logo depois do teste `'a multa e os juros não entram na comissão: a base é só a parcela (Financeiro C)'` do PR 1:

```js
  it('a taxa da maquininha não tira nada da base da comissão (Financeiro C, PR 3)', () => {
    const comTaxa = titulos.map((t) => (t.id === 't1' ? { ...t, recebimento: { ...t.recebimento, taxaCentavos: 960 } } : t));
    const r = conta([regra('start', { fixoCentavos: 4000, percentual: 5, contratos: ['start'] })], { config: RECEBIMENTO, titulos: comTaxa });
    expect(comissaoDaPessoa(r, 'ana').vendas.map((v) => [v.chave, v.base, v.valor])).toEqual([['titulo:t1', 30000, 2500]]);
  });
```

- [ ] **Step 2: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulos.test.js src/lib/__tests__/medir.test.js src/lib/__tests__/comissoesCalcular.test.js`
Expected: PASS de primeira (o comportamento já é esse; os testes travam que continue).

- [ ] **Step 3: Commit**

```bash
git add src/lib/__tests__/titulos.test.js src/lib/__tests__/medir.test.js src/lib/__tests__/comissoesCalcular.test.js
git commit -m "test: Receita e comissão seguem no bruto, sem a taxa da maquininha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: o caixa do dia com bruto, taxa e líquido

**Files:**
- Modify: `src/lib/financeiro/cobranca.js` (`caixaDoDia`)
- Test: `src/lib/__tests__/cobranca.test.js`

- [ ] **Step 1: Escreva o teste**

Em `cobranca.test.js`, dentro do `describe('o caixa do dia', ...)`:

1. No teste `'soma o total, por forma e por pessoa, ...'`, troque a linha do `porForma` por (os recebimentos dele são de antes do PR 3, sem a chave):

```js
    expect(c.porForma).toEqual([
      { forma: 'Pix', totalCentavos: 32390, taxaCentavos: 0, liquidoCentavos: 32390 },
      { forma: 'Dinheiro', totalCentavos: 10000, taxaCentavos: 0, liquidoCentavos: 10000 },
    ]);
    expect(c).toMatchObject({ taxaCentavos: 0, liquidoCentavos: 42390, semTaxa: 3 });
```

2. No teste `'dia vazio'`, troque o `toEqual` por:

```js
    expect(caixaDoDia([])).toEqual({ totalCentavos: 0, taxaCentavos: 0, liquidoCentavos: 0, semTaxa: 0, porForma: [], porPessoa: [], recebimentos: [] });
```

3. No teste `'o caixa soma a multa e os juros (Financeiro C)'` do PR 1, troque `expect(c.porForma).toEqual([{ forma: 'Pix', totalCentavos: 13390 }]);` por:

```js
    expect(c.porForma).toEqual([{ forma: 'Pix', totalCentavos: 13390, taxaCentavos: 0, liquidoCentavos: 13390 }]);
```

4. Logo depois desse teste, acrescente:

```js
  it('o caixa mostra a taxa e o líquido, no total e por forma (Financeiro C, PR 3)', () => {
    const r = (id, valorCentavos, forma, taxaCentavos) => ({ id, status: 'pago', recebimento: { valorCentavos, forma, porId: 'c1', porNome: 'Bia', registradoEm: new Date(2026, 11, 1, 9), ...(taxaCentavos == null ? {} : { taxaCentavos }) } });
    const c = caixaDoDia([r('a', 13390, 'Cartão de crédito', 428), r('b', 10000, 'Pix', 0), r('c', 5000, 'Cartão de crédito', 160), r('d', 2000, 'Dinheiro')]);
    expect(c).toMatchObject({ totalCentavos: 30390, taxaCentavos: 588, liquidoCentavos: 29802, semTaxa: 1 });
    expect(c.porForma).toEqual([
      { forma: 'Cartão de crédito', totalCentavos: 18390, taxaCentavos: 588, liquidoCentavos: 17802 },
      { forma: 'Pix', totalCentavos: 10000, taxaCentavos: 0, liquidoCentavos: 10000 },
      { forma: 'Dinheiro', totalCentavos: 2000, taxaCentavos: 0, liquidoCentavos: 2000 },
    ]);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: FAIL (o caixa não devolve a taxa nem o líquido).

- [ ] **Step 3: Implemente** em `src/lib/financeiro/cobranca.js`

1. Logo depois da linha `import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO, totalRecebidoCentavos } from './titulos.js';` (do PR 1), acrescente:

```js
import { taxaRegistrada } from './taxa.js';
```

e, no comentário do topo, troque `// dia de Brasília. Puro: só importa ./titulos.js e ../format.js, que não` por `// dia de Brasília. Puro: só importa ./titulos.js, ./taxa.js e ../format.js, que não`.

2. Troque a função `caixaDoDia` inteira (com o comentário de cima) por:

```js
// Os títulos pagos no dia (a consulta `recebimento.data == dia`). O desfeito
// volta a aberto e fica fora. Só relatório: não há fechamento do dia.
// `totalCentavos` é o bruto (com multa e juros); a taxa da maquininha (PR 3) é
// a gravada em cada recebimento, e o de antes dela conta 0 e entra em `semTaxa`.
export function caixaDoDia(titulosPagos) {
  const recebimentos = (titulosPagos || [])
    .filter((t) => t?.status === STATUS_TITULO.PAGO && t.recebimento)
    .sort((a, b) => msDe(b.recebimento.registradoEm) - msDe(a.recebimento.registradoEm));
  const porForma = new Map();
  const porPessoa = new Map();
  let totalCentavos = 0;
  let taxaCentavos = 0;
  let semTaxa = 0;
  for (const t of recebimentos) {
    const r = t.recebimento;
    const v = totalRecebidoCentavos(r);
    const tx = taxaRegistrada(r) ? r.taxaCentavos : 0;
    if (!taxaRegistrada(r)) semTaxa += 1;
    totalCentavos += v;
    taxaCentavos += tx;
    const f = porForma.get(r.forma) || { totalCentavos: 0, taxaCentavos: 0 };
    f.totalCentavos += v;
    f.taxaCentavos += tx;
    porForma.set(r.forma, f);
    const chave = r.porId || '';
    const p = porPessoa.get(chave) || { porId: r.porId ?? null, porNome: r.porNome || 'Sem nome', totalCentavos: 0 };
    p.totalCentavos += v;
    porPessoa.set(chave, p);
  }
  return {
    totalCentavos,
    taxaCentavos,
    liquidoCentavos: totalCentavos - taxaCentavos,
    semTaxa,
    porForma: [...porForma.entries()]
      .map(([forma, f]) => ({ forma, totalCentavos: f.totalCentavos, taxaCentavos: f.taxaCentavos, liquidoCentavos: f.totalCentavos - f.taxaCentavos }))
      .sort((a, b) => b.totalCentavos - a.totalCentavos || FORMAS.indexOf(a.forma) - FORMAS.indexOf(b.forma)),
    porPessoa: [...porPessoa.values()].sort((a, b) => b.totalCentavos - a.totalCentavos || a.porNome.localeCompare(b.porNome)),
    recebimentos,
  };
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js src/lib/__tests__/telaFinanceiro.test.js src/lib/__tests__/financeiroCaixa.behavior.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/cobranca.js src/lib/__tests__/cobranca.test.js
git commit -m "feat: caixa do dia soma a taxa da maquininha e o líquido

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: a tela do Caixa do dia

**Files:**
- Modify: `src/views/financeiro/CaixaAba.jsx`
- Test: `src/lib/__tests__/financeiroCaixa.behavior.test.js`

- [ ] **Step 1: Escreva o teste** (no fim do `describe('Caixa do dia', ...)`)

```js
  it('mostra o bruto, a taxa e o líquido, no total e por forma (Financeiro C, PR 3)', async () => {
    const comTaxa = [
      { ...p1, recebimento: { ...p1.recebimento, taxaCentavos: 274 } },
      { ...p2, recebimento: { ...p2.recebimento, taxaCentavos: 192 } },
    ];
    await montar({ caixa: caixaDoDia(comTaxa) });
    const t = document.body.textContent;
    expect(t).toContain('Taxa da maquininha');
    expect(t).toContain('R$ 4,66');
    expect(t).toContain('Líquido');
    expect(t).toContain('R$ 329,24');
    expect(t).toContain('Taxa R$ 2,74 · líquido R$ 271,16');
    expect(t).toContain('Taxa R$ 1,92 · líquido R$ 58,08');
    expect(t).not.toContain('sem taxa registrada');
  });

  it('marca o recebimento de antes da taxa (Financeiro C, PR 3)', async () => {
    await montar({ caixa: caixaDoDia([p1, { ...p2, recebimento: { ...p2.recebimento, taxaCentavos: 0 } }]) });
    const t = document.body.textContent;
    expect(t).toContain('1 sem taxa registrada');
    expect(document.body.querySelectorAll('[data-slot="sem-taxa"]')).toHaveLength(1);
    expect(t).not.toContain('Líquido');
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroCaixa.behavior.test.js`
Expected: FAIL (a tela não mostra a taxa).

- [ ] **Step 3: Implemente** em `src/views/financeiro/CaixaAba.jsx`

1. Logo depois da linha `import { totalRecebidoCentavos } from '../../lib/financeiro/titulos.js';` (do PR 1), acrescente:

```js
import { taxaRegistrada } from '../../lib/financeiro/taxa.js';
```

2. No `CaixaResumo`, troque a `<ul className="mt-3 flex flex-col"> ... </ul>` inteira por:

```jsx
          <ul className="mt-3 flex flex-col">
            {caixa.porForma.map((f) => (
              <li key={f.forma} className="flex flex-col py-1.5 text-[13px]">
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2"><span aria-hidden="true" className={cn('size-2 flex-none rounded-full', COR_DA_FORMA[f.forma] || 'bg-slate-400')} />{f.forma}</span>
                  <span className="num font-semibold">{brl(f.totalCentavos)}</span>
                </span>
                {!compacto && f.taxaCentavos > 0 && (
                  <small className="num ml-4 text-[12px] text-muted-foreground">Taxa {brl(f.taxaCentavos)} · líquido {brl(f.liquidoCentavos)}</small>
                )}
              </li>
            ))}
            <li className="mt-1 flex justify-between border-t border-border pt-2 text-[13.5px] font-semibold">
              <span>Total</span><span className="num">{brl(caixa.totalCentavos)}</span>
            </li>
            {caixa.taxaCentavos > 0 && (
              <>
                <li className="flex justify-between pt-1 text-[13px] text-muted-foreground">
                  <span>Taxa da maquininha</span><span className="num">{brl(caixa.taxaCentavos)}</span>
                </li>
                <li className="flex justify-between pt-1 text-[13.5px] font-semibold">
                  <span>Líquido</span><span className="num">{brl(caixa.liquidoCentavos)}</span>
                </li>
              </>
            )}
          </ul>
```

3. No `<p>` de baixo do `CaixaResumo` (o das pessoas), logo depois da linha `{caixa.porPessoa.map((p) => ...).join('')}`, acrescente:

```jsx
            {caixa.semTaxa > 0 ? ` · ${caixa.semTaxa} sem taxa registrada` : ''}
```

4. Na tabela do `CaixaAba`, troque `min-w-[720px]` por `min-w-[820px]`; no `<thead>`, logo depois do `<th ...>Valor</th>`, acrescente:

```jsx
                  <th scope="col" className="border-b border-border px-2.5 py-2 text-right font-semibold">Taxa</th>
```

e no `<tbody>`, logo depois do `<td>` do valor (o que mostra `brl(totalRecebidoCentavos(t.recebimento))`), acrescente:

```jsx
                    <td className="num px-2.5 py-2.5 text-right text-muted-foreground">
                      {taxaRegistrada(t.recebimento) ? brl(t.recebimento.taxaCentavos) : <span data-slot="sem-taxa" className="text-[12px]">sem taxa registrada</span>}
                    </td>
```

5. No comentário do topo do arquivo, troque `// O caixa de um dia (spec 2026-12-01, "Aba Caixa do dia"): a barra e as linhas` por `// O caixa de um dia (spec 2026-12-01, "Aba Caixa do dia"; a taxa e o líquido, spec 2026-12-01-financeiro-c, Parte 3): a barra e as linhas`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroCaixa.behavior.test.js src/lib/__tests__/financeiroCobrar.behavior.test.js src/lib/__tests__/financeiroTela.behavior.test.js`
Expected: PASS.

- [ ] **Step 5: Lint**

Run: `node_modules/.bin/eslint src/views/financeiro/CaixaAba.jsx src/lib/financeiro/cobranca.js src/lib/financeiro/taxa.js`
Expected: sem erro.

- [ ] **Step 6: Commit**

```bash
git add src/views/financeiro/CaixaAba.jsx src/lib/__tests__/financeiroCaixa.behavior.test.js
git commit -m "feat: Caixa do dia mostra a taxa da maquininha e o líquido

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: a linha da taxa no Receber

**Files:**
- Modify: `src/modals/ReceberTitulosModal.jsx`
- Test: `src/lib/__tests__/receberTaxa.behavior.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// @vitest-environment jsdom
// src/lib/__tests__/receberTaxa.behavior.test.js
// A taxa da maquininha no Receber (spec 2026-12-01-financeiro-c, Parte 3): uma
// linha discreta quando a forma tem taxa, que não muda o valor cobrado do aluno.
// O receberTitulos é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn(async () => ({})), desfazerRecebimento: vi.fn(async () => {}) }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 30/11/2026; a parcela vence em 10/12, sem multa nem juros.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const CFG = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { Pix: 1, Dinheiro: 0, credito: { 1: 3.2, 2: 4.1 } }, pronta: true, erro: false };
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const T4 = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto', id: 't4', rotulo: '4 de 10', ordem: 4, vencimento: '2026-12-10' };

let root = null;
async function montar(financeiro = CFG) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const modal = h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo: T4, titulos: [T4], contrato: { planName: 'Clube+ Flow', parcelasRegra: 12 }, agora: AGORA, onClose: vi.fn(), onDone: vi.fn() });
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, modal))); });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : null;
};
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const forma = async (nome) => clicar([...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === nome));
const escolher = async (select, valor) => {
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  await act(async () => { set.call(select, valor); select.dispatchEvent(new Event('change', { bubbles: true })); });
};
const taxa = () => document.body.querySelector('[data-slot="taxa"]');

describe('Receber: taxa da maquininha', () => {
  it('sem forma escolhida, não mostra a taxa', async () => {
    await montar();
    expect(taxa()).toBe(null);
  });

  it('com Pix a 1%, mostra a taxa e não muda o valor cobrado', async () => {
    await montar();
    await forma('Pix ou depósito');
    expect(taxa().textContent).toBe('Taxa da maquininha: R$ 2,74 (1%)');
    expect(campo('Valor a receber').value).toBe('273,90');
    await clicar(botao('Receber agora'));
    expect(receberTitulos.mock.calls[0][0].recebimento.valorCentavos).toBe(27390);
  });

  it('no crédito, segue as vezes, com a vez anterior de reserva', async () => {
    await montar();
    await forma('Cartão de crédito');
    expect(taxa().textContent).toBe('Taxa da maquininha: R$ 8,76 (3,2%)');
    await escolher(campo('Nº de cobranças'), '3');
    expect(taxa().textContent).toBe('Taxa da maquininha: R$ 11,23 (4,1%)');
  });

  it('forma com taxa zero não mostra a linha', async () => {
    await montar();
    await forma('Dinheiro');
    expect(taxa()).toBe(null);
  });

  it('sem configuração, não mostra a linha', async () => {
    await montar(null);
    await forma('Pix ou depósito');
    expect(taxa()).toBe(null);
  });
});
```

Conta: 1% de R$ 273,90 = R$ 2,739, arredonda para R$ 2,74; 3,2% = R$ 8,7648, para R$ 8,76; 4,1% = R$ 11,2299, para R$ 11,23.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/receberTaxa.behavior.test.js`
Expected: FAIL (não existe o `[data-slot="taxa"]`).

- [ ] **Step 3: Implemente** em `src/modals/ReceberTitulosModal.jsx`

1. Logo depois da linha `import { cobraAcrescimo, configFinanceiro } from '../lib/financeiro/config.js';` (do PR 1), acrescente:

```js
import { taxaDasLinhas, taxaDoRecebimento, textoDaTaxa } from '../lib/financeiro/taxa.js';
```

2. Logo depois da linha `const dispensando = !cobrar && acr.totalCentavos > 0;` (do PR 1), acrescente:

```js
  // A taxa da maquininha (Financeiro C, PR 3): só mostra, não muda o valor
  // cobrado. É a soma das taxas de cada título, como a gravação guarda.
  const pctTaxa = forma ? taxaDoRecebimento({ forma, vezesCartao: forma === CREDITO ? vezes : 1, config: cfg }) : 0;
  const taxaCentavos = dist.problema ? 0 : taxaDasLinhas(dist.linhas, pctTaxa);
```

3. No rodapé, dentro do `<div className="min-w-0 flex-1 text-[13px]">`, logo depois do `)}` que fecha o `{falta ? ( ... ) : ( ... )}`, acrescente:

```jsx
                {taxaCentavos > 0 && (
                  <small data-slot="taxa" className="num mt-0.5 block text-[12px] text-muted-foreground">{textoDaTaxa(taxaCentavos, pctTaxa)}</small>
                )}
```

Se o PR 2 trocou o rodapé, ponha a linha logo embaixo do valor que o rodapé mostra, com o mesmo `data-slot="taxa"`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/receberTaxa.behavior.test.js src/lib/__tests__/receberAcrescimo.behavior.test.js src/lib/__tests__/receberTitulos.behavior.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js src/lib/__tests__/cobrancaJanelas.behavior.test.js src/lib/__tests__/pagamentoVenda.behavior.test.js`
Expected: PASS. Fora do Provider, a configuração é a vazia e não há linha de taxa, então os testes de antes não mudam.

- [ ] **Step 5: Lint**

Run: `node_modules/.bin/eslint src/modals/ReceberTitulosModal.jsx`
Expected: sem erro.

- [ ] **Step 6: Commit**

```bash
git add src/modals/ReceberTitulosModal.jsx src/lib/__tests__/receberTaxa.behavior.test.js
git commit -m "feat: o Receber mostra a taxa da maquininha sem mudar o valor cobrado

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: as taxas em Configurações → Financeiro

**Files:**
- Modify: `src/views/settings/financeiro/FinanceiroSection.jsx`
- Test: `src/lib/__tests__/financeiroSection.behavior.test.js`

- [ ] **Step 1: Escreva o teste** (no fim de `financeiroSection.behavior.test.js`, que já tem `montar`, `campo`, `digitar` e `sair` do PR 1)

```js
describe('Configurações → Financeiro: taxa da maquininha (PR 3)', () => {
  const CFG = { multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, taxas: { Pix: 0.99, credito: { 1: 3.2 } }, pronta: true, erro: false };

  it('mostra a taxa de cada forma e de cada vez do crédito', async () => {
    await montar(CFG);
    expect(campo('Pix').value).toBe('0,99');
    expect(campo('Dinheiro').value).toBe('');
    expect(campo('Crédito 1x').value).toBe('3,2');
    expect(campo('Crédito 12x').value).toBe('');
    expect(campo('Crédito 13x')).toBe(undefined);
  });

  it('grava a taxa da forma e a da vez ao sair do campo', async () => {
    await montar(CFG);
    await digitar(campo('Cartão de débito'), '1,2');
    await sair(campo('Cartão de débito'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'taxas.Cartão de débito', valor: 1.2 }));
    await digitar(campo('Crédito 3x'), '4,1');
    await sair(campo('Crédito 3x'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'taxas.credito.3', valor: 4.1 }));
  });

  it('não grava taxa acima de 30, e diz o problema', async () => {
    await montar(CFG);
    await digitar(campo('Pix'), '31');
    await sair(campo('Pix'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Use um número de 0 a 30.');
  });
});
```

O `campo` do PR 1 devolve `document.getElementById(label.htmlFor)` depois de achar o rótulo; sem rótulo ele lê `undefined.htmlFor` e quebra. Por isso, troque a função `campo` do topo do arquivo por esta, que devolve `undefined` quando não acha:

```js
const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : undefined;
};
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroSection.behavior.test.js`
Expected: FAIL (não existem os campos da taxa).

- [ ] **Step 3: Implemente** em `src/views/settings/financeiro/FinanceiroSection.jsx`

1. Troque o import do `config.js` por:

```js
import { cobraAcrescimo, configFinanceiro, CREDITO_VEZES_NA_TELA, lerDias, lerPercentual, percentualTexto, problemaDoCampo, TAXA_FORMAS } from '../../../lib/financeiro/config.js';
```

2. No comentário do topo, troque `// mês e a tolerância da parcela vencida. Cada campo grava sozinho ao sair dele` por `// mês e a tolerância da parcela vencida, e a taxa da maquininha por forma e,\n// no crédito, por vez (PR 3). Cada campo grava sozinho ao sair dele`.

3. Logo depois do `</SettingsPanel>` de "Multa e juros" (dentro do `corpo = ( ... )`), envolva os dois painéis num fragmento e acrescente o segundo. O `corpo` do `else` fica:

```jsx
    corpo = (
      <>
        <SettingsPanel title="Multa e juros" hint="Cobrados no Receber quando a parcela está vencida. Quem recebe pode dispensar, com o motivo." padded>
          <div className="flex flex-wrap gap-6">
            <CampoConfig campo="multaPercent" rotulo="Multa" unidade="%" vazio="não cobra" ajuda="Uma vez, sobre o valor da parcela. De 0 a 20%." valor={cfg.multaPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            <CampoConfig campo="jurosMesPercent" rotulo="Juros ao mês" unidade="%" vazio="não cobra" ajuda="Contados por dia de atraso, sem juros sobre juros. De 0 a 10%." valor={cfg.jurosMesPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            <CampoConfig campo="toleranciaDias" rotulo="Tolerância" unidade="dias" vazio="0" ajuda="Atraso até aqui não paga acréscimo. Passou, conta desde o vencimento." valor={cfg.toleranciaDias} ler={lerDias} texto={diasTexto} onSalvar={salvar} />
          </div>
          <p data-slot="exemplo" className="mt-5 rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground">{exemploTexto(cfg)}</p>
        </SettingsPanel>
        <SettingsPanel title="Taxa da maquininha" hint="O que a maquininha ou o banco desconta de cada forma, de 0 a 30%. O Caixa do dia mostra o valor líquido com ela. Não muda o que o aluno paga." padded>
          <div className="flex flex-wrap gap-6">
            {TAXA_FORMAS.map((f) => (
              <CampoConfig key={f} campo={`taxas.${f}`} rotulo={f} unidade="%" vazio="0" ajuda="" valor={cfg.taxas[f] ?? null} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            ))}
          </div>
          <h4 className="mt-6 text-[13.5px] font-semibold text-foreground">Cartão de crédito, por número de vezes</h4>
          <p className="mt-1 text-[12.5px] text-muted-foreground">A vez sem taxa usa a da vez anterior. De 13x em diante, vale a última vez preenchida.</p>
          <div className="mt-3 flex flex-wrap gap-6">
            {Array.from({ length: CREDITO_VEZES_NA_TELA }, (_, i) => i + 1).map((n) => (
              <CampoConfig key={n} campo={`taxas.credito.${n}`} rotulo={`Crédito ${n}x`} unidade="%" vazio={n === 1 ? '0' : 'a anterior'} ajuda="" valor={cfg.taxas.credito[n] ?? null} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
            ))}
          </div>
        </SettingsPanel>
      </>
    );
```

(O painel "Multa e juros" é o do PR 1, sem mudança; só ganhou o fragmento em volta.)

4. No `SettingsSectionHeader`, troque o `hint` por `"Multa e juros da parcela vencida e a taxa da maquininha. Valem para os próximos recebimentos."`.

Atenção ao `CampoConfig` do PR 1: o `problemaDoCampo` que ele chama já aceita os campos `taxas.*` (Task 1), e o `onSalvar` chama `gravarConfigFinanceiro` com o caminho, que vira o objeto aninhado. Nada muda nele.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroSection.behavior.test.js`
Expected: PASS, inclusive os testes do PR 1.

- [ ] **Step 5: Lint**

Run: `node_modules/.bin/eslint src/views/settings/financeiro/FinanceiroSection.jsx src/lib/financeiro/config.js`
Expected: sem erro.

- [ ] **Step 6: Commit**

```bash
git add src/views/settings/financeiro/FinanceiroSection.jsx src/lib/__tests__/financeiroSection.behavior.test.js
git commit -m "feat: Configurações → Financeiro com a taxa da maquininha

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: documentação e verificação

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Atualize o CLAUDE.md**

Na seção "## Financeiro do cliente", logo depois do item "**Multa e juros (Financeiro C, PR 1;** ..." (e do item do comprovante, que o PR 2 pôs), acrescente:

```markdown
- **Taxa da maquininha (Financeiro C, PR 3;** spec `docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md`, Parte 3; plano `docs/superpowers/plans/2026-12-01-financeiro-c-03-taxa.md`).
  - **Configuração:** o campo `taxas` de `stronix_config/financeiro`: `{ Pix, Dinheiro, 'Cartão de débito', Boleto, Transferência, credito: { 1: 3.2, ... } }`, de 0 a 30% com até duas casas (`TAXA_FORMAS` e `lerTaxas`, em `config.js`). Configurações → Financeiro tem o painel "Taxa da maquininha", com uma caixa por forma e o crédito de 1x a 12x (`CREDITO_VEZES_NA_TELA`); a leitura aceita até 24x. Cada caixa grava sozinha, com o campo como caminho (`taxas.Pix`, `taxas.credito.3`), que o `patchDaConfig` transforma no objeto aninhado para o `merge`. Vazio grava `null`.
  - **A conta** (`src/lib/financeiro/taxa.js`, puro): `taxaDoRecebimento({ forma, vezesCartao, config })` devolve a %; na forma, sem taxa é 0; no crédito, a da vez ou a da vez anterior que tem taxa, e sem nenhuma, 0. `taxaDaLinha` aplica `Math.round` ao total recebido do título (parcela, multa e juros).
  - **A gravação:** o `receberTitulos` grava `taxaCentavos` em todo recebimento, título a título (0 sem taxa). A regra (`tituloRecebido()`) exige a chave, inteira de 0 ou mais, e não confere a conta. O recebimento de antes do PR 3 não tem a chave (`taxaRegistrada`).
  - **O Receber** mostra "Taxa da maquininha: R$ 4,28 (3,2%)" (`[data-slot="taxa"]`) quando a forma tem taxa, sem mudar o valor cobrado do aluno.
  - **O Caixa do dia:** o `caixaDoDia` devolve `totalCentavos` (bruto), `taxaCentavos`, `liquidoCentavos` e `semTaxa`, no total e por forma. A aba mostra a taxa e o líquido por forma e no total, e a coluna Taxa na lista; o recebimento sem a chave aparece "sem taxa registrada". O cartão compacto da aba Cobrar mostra só o total.
  - **Onde não entra:** Receita, comissão, "Entrou hoje", o pago da ficha, o Ver recebimento e o comprovante seguem no bruto (`totalRecebidoCentavos` não lê a taxa).
  - **Testes:** `financeiroConfig.test.js`, `financeiroConfigWrites.test.js`, `taxa.test.js`, `titulosWrites.test.js`, `titulosRules.test.js`, `cobranca.test.js`, `titulos.test.js`, `medir.test.js`, `comissoesCalcular.test.js` e, em jsdom, `financeiroCaixa.behavior.test.js`, `receberTaxa.behavior.test.js` e `financeiroSection.behavior.test.js`.
```

- [ ] **Step 2: Rode tudo**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: taxa da maquininha do Financeiro C no CLAUDE.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Antes do merge (quem coordena, não o subagente)

1. Confirmar que os PRs 1 e 2 já estão na `main` e trazer a `origin/main` para o branch; rodar os testes de novo.
2. Com o OK do Johnny, publicar a regra (a função `tituloRecebido()` mudou: `taxaCentavos` no `hasOnly`, opcional, fora do `hasAll`) e anotar o ruleset novo e o anterior. Como a chave é opcional, a regra pode ser publicada antes do merge sem janela de erro: as abas com o app antigo continuam recebendo sem a chave, e o app novo a grava. Sem a regra publicada, o app novo é recusado, então ela vem antes do merge, porque a Vercel publica o app no merge.
3. Só então pedir o merge.
