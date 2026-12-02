# Financeiro C, PR 1: multa e juros na parcela vencida

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a academia configura multa, juros ao mês e tolerância em Configurações → Administrativo → Financeiro, e o Receber cobra esse acréscimo nas parcelas vencidas, com uma chave para dispensar (com motivo); cada recebimento grava a multa, os juros e a dispensa, e a regra do Firestore confere as chaves.

**Architecture:** a configuração mora em `stronix_config/financeiro` (regra geral de `stronix_config`, sem regra nova) e é lida e validada por `src/lib/financeiro/config.js`, puro. O App assina o documento (só com o Stronix 2.0) e o entrega pelo `GeneralConfigContext` como `financeiro`, que o Receber e a tela de Configurações leem sem leitura própria. A conta é `src/lib/financeiro/acrescimo.js`, pura. O `receberTitulos` refaz a conta dentro da transação, com os títulos lidos, e grava `multaCentavos`, `jurosCentavos` e `acrescimoDispensado` em todo recebimento. `totalRecebidoCentavos` (em `titulos.js`) é a única soma do que entrou, usada pela Receita, pelo caixa e pelas telas; a comissão continua só com o `valorCentavos`.

**Tech Stack:** React 19, Firebase SDK 12 (Firestore), Vitest com jsdom, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md`, "A configuração do Financeiro" e "Parte 1". Mockup: `docs/superpowers/specs/mockups/2026-12-01-financeiro-c-comprovante.html`, desenho "1 · Uma chave para o acréscimo".

**Branch:** `feat/financeiro-c-01-multa-e-juros`, a partir da `origin/main`. Rode `npm ci` antes da linha de base e confira que o `package-lock.json` não mudou.

**Comandos:** um teste `npx vitest run <arquivo>`; lint `node_modules/.bin/eslint <arquivos>`; tudo `npm run lint && npm test && npm run verificar:sentry && npm run build`.

## Decisões deste plano (a spec não fechou)

1. **A configuração chega pelo `GeneralConfigContext`**, como a dos faltosos. O `ReceberTitulosModal` é aberto por cinco lugares (aba Financeiro da ficha, fila Cobrar, Nova cobrança, gaveta de lançamento e `ContractModal`), e uma leitura própria no modal quebraria os testes que o montam com `db: {}`. Fora do Provider, `financeiro` é `null` e vale a configuração vazia: o Receber fica como hoje.
2. **Parcela marcada com acréscimo que não recebe nada é recusada** ("Desmarque a parcela que fica em aberto: ela tem multa e juros."). A spec diz que o acréscimo é pago primeiro e por inteiro e que cada parcela recebida guarda o próprio acréscimo; se uma parcela com acréscimo ficasse sem recebimento, o acréscimo dela não teria onde ser gravado.
3. **Os parâmetros novos do `receberTitulos` ficam fora do `recebimento`** (`config`, `cobrarAcrescimo`, `motivoDispensa`, `agora`), para o teste que confere o objeto `recebimento` exato continuar valendo e para o PR 3 reaproveitar o `config` na taxa.
4. **O botão continua "Receber agora"**: o total com o acréscimo aparece no campo "Valor a receber" e no rodapé. Os testes de hoje acham o botão por esse texto.
5. **A tela de Configurações grava cada campo ao sair dele** (blur ou Enter), com `merge`, e mostra o problema embaixo do campo, sem gravar.
6. **A conta do dia usa a data do recebimento** (corrigido na revisão, 02/12/2026). O Receber aceita data no passado, e o aluno que pagou dentro da tolerância e foi lançado dias depois não pode pagar multa. A tela recalcula quando a data muda (o valor padrão acompanha, se ninguém digitou), e a gravação usa a mesma `recebimento.data` (limitada a hoje), o que também tira a diferença da virada da meia-noite entre abrir o modal e confirmar.

---

## Arquivos

- Criar `src/lib/financeiro/config.js` e `src/lib/__tests__/financeiroConfig.test.js`.
- Criar `src/lib/financeiro/acrescimo.js` e `src/lib/__tests__/acrescimo.test.js`.
- Criar `src/lib/financeiro/configWrites.js` e `src/lib/__tests__/financeiroConfigWrites.test.js`.
- Criar `src/views/settings/financeiro/FinanceiroSection.jsx` e `src/lib/__tests__/financeiroSection.behavior.test.js`.
- Criar `src/lib/__tests__/receberAcrescimo.behavior.test.js`.
- Modificar `src/lib/financeiro/titulos.js`, `src/lib/financeiro/titulosWrites.js`, `src/lib/financeiro/cobranca.js`, `src/lib/financeiro/telaFinanceiro.js`, `src/lib/metas/medir.js`.
- Modificar `src/views/financeiro/CaixaAba.jsx`, `src/modals/ReceberTitulosModal.jsx`, `src/modals/VerRecebimentoModal.jsx`.
- Modificar `src/lib/firebase.js`, `src/contexts/GeneralConfigContext.jsx`, `src/App.jsx`.
- Modificar `src/lib/settingsRail.js`, `src/lib/routes.js`, `src/views/settings/settingsRailIcons.js`, `src/views/settings/SettingsView.jsx`.
- Modificar `firestore.rules` (função `tituloRecebido()`).
- Modificar os testes `src/lib/__tests__/titulos.test.js`, `titulosWrites.test.js`, `titulosRules.test.js`, `medir.test.js`, `comissoesCalcular.test.js`, `cobranca.test.js`, `settingsRail.test.js`.
- Modificar `CLAUDE.md`.

---

### Task 1: a configuração do Financeiro (leitura e validação)

**Files:**
- Create: `src/lib/financeiro/config.js`
- Test: `src/lib/__tests__/financeiroConfig.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/financeiroConfig.test.js
// A configuração do Financeiro (stronix_config/financeiro, spec
// 2026-12-01-financeiro-c): a leitura, o que a tela aceita e o que se grava.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  configFinanceiro, cobraAcrescimo, lerPercentual, lerDias, percentualTexto, problemaDoCampo, patchDaConfig,
} from '../financeiro/config.js';

describe('config.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/config.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

describe('configFinanceiro', () => {
  it('sem documento: sem multa, sem juros e tolerância zero', () => {
    expect(configFinanceiro(null)).toEqual({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0 });
    expect(configFinanceiro(undefined)).toEqual({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0 });
  });

  it('lê os valores válidos e descarta os de fora', () => {
    expect(configFinanceiro({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 3 })).toEqual({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 3 });
    expect(configFinanceiro({ multaPercent: 25, jurosMesPercent: '1', toleranciaDias: 31 })).toEqual({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0 });
    expect(configFinanceiro({ multaPercent: 2.555 }).multaPercent).toBe(null);
    expect(configFinanceiro({ multaPercent: 1.15 }).multaPercent).toBe(1.15);
  });

  it('é idempotente: aceita o que ela mesma devolveu, com campos a mais', () => {
    const c = { ...configFinanceiro({ multaPercent: 2 }), pronta: true, erro: false };
    expect(configFinanceiro(c)).toEqual({ multaPercent: 2, jurosMesPercent: null, toleranciaDias: 0 });
  });

  it('cobra acréscimo só com multa ou juros acima de zero', () => {
    expect(cobraAcrescimo(configFinanceiro(null))).toBe(false);
    expect(cobraAcrescimo(configFinanceiro({ multaPercent: 0, jurosMesPercent: 0 }))).toBe(false);
    expect(cobraAcrescimo(configFinanceiro({ jurosMesPercent: 1 }))).toBe(true);
  });
});

describe('o que a tela aceita', () => {
  it('lê percentual com vírgula ou ponto e até duas casas', () => {
    expect(lerPercentual('')).toBe(null);
    expect(lerPercentual('  ')).toBe(null);
    expect(lerPercentual('2,5')).toBe(2.5);
    expect(lerPercentual('2.75')).toBe(2.75);
    expect(Number.isNaN(lerPercentual('2,555'))).toBe(true);
    expect(Number.isNaN(lerPercentual('abc'))).toBe(true);
  });

  it('lê os dias como inteiro, e vazio é zero', () => {
    expect(lerDias('')).toBe(0);
    expect(lerDias('5')).toBe(5);
    expect(Number.isNaN(lerDias('3,5'))).toBe(true);
  });

  it('diz o problema de cada campo', () => {
    expect(problemaDoCampo('multaPercent', 2)).toBe('');
    expect(problemaDoCampo('multaPercent', null)).toBe('');
    expect(problemaDoCampo('multaPercent', 25)).toBe('Use um número de 0 a 20.');
    expect(problemaDoCampo('jurosMesPercent', 11)).toBe('Use um número de 0 a 10.');
    expect(problemaDoCampo('multaPercent', Number.NaN)).toBe('Use um número com até duas casas, como 2 ou 2,5.');
    expect(problemaDoCampo('toleranciaDias', 31)).toBe('Use um número inteiro de 0 a 30 dias.');
    expect(problemaDoCampo('toleranciaDias', Number.NaN)).toBe('Use um número inteiro de 0 a 30 dias.');
    expect(problemaDoCampo('outro', 1)).toBe('Campo desconhecido.');
  });

  it('escreve o percentual com vírgula', () => {
    expect(percentualTexto(2.5)).toBe('2,5');
    expect(percentualTexto(2)).toBe('2');
    expect(percentualTexto(null)).toBe('');
  });

  it('o que se grava é o campo sozinho', () => {
    expect(patchDaConfig('multaPercent', 2)).toEqual({ multaPercent: 2 });
    expect(patchDaConfig('toleranciaDias', 0)).toEqual({ toleranciaDias: 0 });
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroConfig.test.js`
Expected: FAIL, o módulo `../financeiro/config.js` não existe.

- [ ] **Step 3: Implemente**

```js
// src/lib/financeiro/config.js
// A configuração do Financeiro da academia (spec
// 2026-12-01-financeiro-c-comprovante-acrescimo-taxa, "A configuração do
// Financeiro"), em stronix_config/financeiro, na regra geral de stronix_config:
// todo membro lê, só o gestor grava. Aqui ficam a leitura (configFinanceiro), o
// que a tela aceita e o que se grava, um campo por vez. Puro e sem pacote: o
// Receber, a tela de Configurações e a gravação leem daqui.

export const LIMITES = Object.freeze({ multaPercent: 20, jurosMesPercent: 10 });
export const TOLERANCIA_MAX = 30;

// Número de 0 ao máximo com até duas casas. A conta das casas tolera o erro do
// ponto flutuante (1,15 × 100 = 114,999…).
const percentOk = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max
  && Math.abs(Math.round(v * 100) - v * 100) < 1e-9;
const lerPct = (v, max) => (percentOk(v, max) ? v : null);

export function configFinanceiro(data) {
  const d = data && typeof data === 'object' ? data : {};
  const tol = d.toleranciaDias;
  return {
    multaPercent: lerPct(d.multaPercent, LIMITES.multaPercent),
    jurosMesPercent: lerPct(d.jurosMesPercent, LIMITES.jurosMesPercent),
    toleranciaDias: Number.isInteger(tol) && tol >= 0 && tol <= TOLERANCIA_MAX ? tol : 0,
  };
}

export const cobraAcrescimo = (cfg) => Boolean(cfg && (cfg.multaPercent > 0 || cfg.jurosMesPercent > 0));

// O texto do campo: vazio é null, o que não é número com até duas casas é NaN.
export function lerPercentual(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(t)) return Number.NaN;
  return Number(t.replace(',', '.'));
}

export function lerDias(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return 0;
  if (!/^\d{1,2}$/.test(t)) return Number.NaN;
  return Number(t);
}

export const percentualTexto = (v) => (v == null ? '' : String(v).replace('.', ','));

// O problema do valor de um campo, ou '' quando dá para gravar.
export function problemaDoCampo(campo, valor) {
  if (campo === 'toleranciaDias') {
    return Number.isInteger(valor) && valor >= 0 && valor <= TOLERANCIA_MAX ? '' : `Use um número inteiro de 0 a ${TOLERANCIA_MAX} dias.`;
  }
  const max = LIMITES[campo];
  if (max == null) return 'Campo desconhecido.';
  if (valor === null) return '';
  if (Number.isNaN(valor)) return 'Use um número com até duas casas, como 2 ou 2,5.';
  return percentOk(valor, max) ? '' : `Use um número de 0 a ${max}.`;
}

// O que vai para o documento, com merge.
export const patchDaConfig = (campo, valor) => ({ [campo]: valor });
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroConfig.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/config.js src/lib/__tests__/financeiroConfig.test.js
git commit -m "feat: leitura e validação da configuração do Financeiro

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: a conta do acréscimo

**Files:**
- Create: `src/lib/financeiro/acrescimo.js`
- Test: `src/lib/__tests__/acrescimo.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/acrescimo.test.js
// A multa e os juros da parcela vencida (spec 2026-12-01-financeiro-c, Parte 1):
// a conta por título, a soma das marcadas e a distribuição do dinheiro, com o
// acréscimo pago primeiro e por inteiro.
import { describe, it, expect } from 'vitest';
import {
  acrescimoDe, acrescimosDosTitulos, distribuirComAcrescimo, rotuloDaMulta, rotuloDosJuros, NAO_COBRE, FICA_COM_ACRESCIMO,
} from '../financeiro/acrescimo.js';

const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 };

describe('acrescimoDe', () => {
  it('o caso do mockup: R$ 130,80, 11 dias, 2% e 1% ao mês', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: CFG }))
      .toEqual({ dias: 11, multaCentavos: 262, jurosCentavos: 48 });
  });

  it('não venceu: nada', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-12-01', hoje: '2026-12-01', config: CFG }))
      .toEqual({ dias: 0, multaCentavos: 0, jurosCentavos: 0 });
  });

  it('dentro da tolerância não cobra; passou, conta desde o vencimento', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: { ...CFG, toleranciaDias: 11 } }))
      .toEqual({ dias: 11, multaCentavos: 0, jurosCentavos: 0 });
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: { ...CFG, toleranciaDias: 10 } }))
      .toEqual({ dias: 11, multaCentavos: 262, jurosCentavos: 48 });
  });

  it('configuração vazia: nada', () => {
    expect(acrescimoDe({ valorCentavos: 13080, vencimento: '2026-11-20', hoje: '2026-12-01', config: null }))
      .toEqual({ dias: 11, multaCentavos: 0, jurosCentavos: 0 });
  });

  it('juros simples: sem juros sobre juros, por dia', () => {
    expect(acrescimoDe({ valorCentavos: 10000, vencimento: '2026-01-01', hoje: '2026-03-02', config: { jurosMesPercent: 1 } }).jurosCentavos).toBe(200);
  });
});

describe('acrescimosDosTitulos', () => {
  const t1 = { id: 't1', valorCentavos: 13080, vencimento: '2026-11-20' };
  const t2 = { id: 't2', valorCentavos: 13080, vencimento: '2026-12-10' };
  const t3 = { id: 't3', valorCentavos: 10000, vencimento: '2026-10-22' };

  it('soma as marcadas e guarda o de cada uma', () => {
    const a = acrescimosDosTitulos([t1, t2], { hoje: '2026-12-01', config: CFG });
    expect(a.porId.t1).toEqual({ dias: 11, multaCentavos: 262, jurosCentavos: 48 });
    expect(a.porId.t2).toEqual({ dias: 0, multaCentavos: 0, jurosCentavos: 0 });
    expect(a).toMatchObject({ multaCentavos: 262, jurosCentavos: 48, totalCentavos: 310, diasJuros: 11 });
  });

  it('com juros em mais de uma parcela, não diz os dias', () => {
    expect(acrescimosDosTitulos([t1, t3], { hoje: '2026-12-01', config: CFG }).diasJuros).toBe(null);
  });

  it('os rótulos do bloco', () => {
    expect(rotuloDaMulta(CFG)).toBe('Multa (2%)');
    expect(rotuloDosJuros(CFG, { diasJuros: 11 })).toBe('Juros (1% ao mês, 11 dias)');
    expect(rotuloDosJuros(CFG, { diasJuros: 1 })).toBe('Juros (1% ao mês, 1 dia)');
    expect(rotuloDosJuros({ jurosMesPercent: 1.5 }, { diasJuros: null })).toBe('Juros (1,5% ao mês)');
  });
});

describe('distribuirComAcrescimo', () => {
  const t1 = { id: 't1', valorCentavos: 13080 };
  const porId = { t1: { dias: 11, multaCentavos: 262, jurosCentavos: 48 } };

  it('o acréscimo sai primeiro, e o resto paga a parcela', () => {
    expect(distribuirComAcrescimo([t1], 13390, porId)).toEqual({
      linhas: [{ id: 't1', valorCentavos: 13080, pagoCentavos: 13080, ficaCentavos: 0, dias: 11, multaCentavos: 262, jurosCentavos: 48 }],
      restanteCentavos: 0,
      acrescimoCentavos: 310,
    });
  });

  it('pagar até o acréscimo é recusado', () => {
    expect(distribuirComAcrescimo([t1], 300, porId).problema).toBe(NAO_COBRE);
    expect(distribuirComAcrescimo([t1], 310, porId).problema).toBe(NAO_COBRE);
  });

  it('o parcial deixa o restante sem acréscimo', () => {
    const d = distribuirComAcrescimo([t1], 10310, porId);
    expect(d.linhas[0]).toMatchObject({ pagoCentavos: 10000, ficaCentavos: 3080, multaCentavos: 262, jurosCentavos: 48 });
    expect(d.restanteCentavos).toBe(3080);
  });

  it('parcela com acréscimo que não recebe nada é recusada', () => {
    const t0 = { id: 't0', valorCentavos: 10000 };
    expect(distribuirComAcrescimo([t0, t1], 5310, porId).problema).toBe(FICA_COM_ACRESCIMO);
  });

  it('sem acréscimo, é a distribuição de sempre', () => {
    const d = distribuirComAcrescimo([t1], 13080, {});
    expect(d.linhas[0]).toMatchObject({ pagoCentavos: 13080, multaCentavos: 0, jurosCentavos: 0 });
    expect(distribuirComAcrescimo([t1], 20000, {}).problema).toBe('O valor recebido passa do total dos títulos marcados.');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/acrescimo.test.js`
Expected: FAIL, o módulo `../financeiro/acrescimo.js` não existe.

- [ ] **Step 3: Implemente**

```js
// src/lib/financeiro/acrescimo.js
// A multa e os juros da parcela vencida (spec 2026-12-01-financeiro-c, Parte 1).
// O atraso são os dias de calendário entre o vencimento e hoje (texto
// AAAA-MM-DD do dia de Brasília). Dentro da tolerância não há acréscimo;
// passou, conta desde o vencimento. Multa uma vez, juros simples por dia, sobre
// o valor da parcela em aberto. Puro: a tela e a gravação usam a mesma conta.
import { configFinanceiro, percentualTexto } from './config.js';
import { distribuirRecebimento } from './recebimento.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const msDoDia = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };

export const MOTIVOS_DISPENSA = Object.freeze(['Atraso foi do banco', 'Primeira vez', 'Combinado com o gestor']);
export const MOTIVO_DISPENSA_MAX = 200;
export const NAO_COBRE = 'O valor não cobre a multa e os juros.';
export const FICA_COM_ACRESCIMO = 'Desmarque a parcela que fica em aberto: ela tem multa e juros.';
export const FALTA_MOTIVO = 'Escreva por que não cobrar a multa e os juros.';

export function acrescimoDe({ valorCentavos, vencimento, hoje, config }) {
  if (!ISO_RE.test(vencimento || '') || !ISO_RE.test(hoje || '') || vencimento >= hoje) return { dias: 0, multaCentavos: 0, jurosCentavos: 0 };
  const cfg = configFinanceiro(config);
  const dias = Math.round((msDoDia(hoje) - msDoDia(vencimento)) / 86400000);
  if (dias <= cfg.toleranciaDias) return { dias, multaCentavos: 0, jurosCentavos: 0 };
  const v = Number(valorCentavos) || 0;
  return {
    dias,
    multaCentavos: Math.round((v * (cfg.multaPercent || 0)) / 100),
    jurosCentavos: Math.round((v * (cfg.jurosMesPercent || 0) * dias) / 3000),
  };
}

// O acréscimo de cada título marcado e a soma. `diasJuros` diz os dias quando
// só uma parcela tem juros (o rótulo "11 dias" do mockup).
export function acrescimosDosTitulos(titulos, { hoje, config }) {
  const cfg = configFinanceiro(config);
  const porId = {};
  let multaCentavos = 0;
  let jurosCentavos = 0;
  const diasComJuros = [];
  for (const t of titulos || []) {
    const a = acrescimoDe({ valorCentavos: t.valorCentavos, vencimento: t.vencimento, hoje, config: cfg });
    porId[t.id] = a;
    multaCentavos += a.multaCentavos;
    jurosCentavos += a.jurosCentavos;
    if (a.jurosCentavos > 0) diasComJuros.push(a.dias);
  }
  return { porId, multaCentavos, jurosCentavos, totalCentavos: multaCentavos + jurosCentavos, diasJuros: diasComJuros.length === 1 ? diasComJuros[0] : null };
}

export const rotuloDaMulta = (config) => `Multa (${percentualTexto(configFinanceiro(config).multaPercent)}%)`;
export function rotuloDosJuros(config, { diasJuros = null } = {}) {
  const dias = diasJuros ? `, ${diasJuros} ${diasJuros === 1 ? 'dia' : 'dias'}` : '';
  return `Juros (${percentualTexto(configFinanceiro(config).jurosMesPercent)}% ao mês${dias})`;
}

// O dinheiro recebido paga primeiro o acréscimo, por inteiro; o que sobra vai
// para as parcelas pela distribuição de sempre. `porId` é o acréscimo cobrado de
// cada título (vazio com a chave desligada). Cada linha leva o acréscimo do seu
// título. A parcela com acréscimo que não recebe nada é recusada, porque o
// acréscimo dela não teria onde ser gravado.
export function distribuirComAcrescimo(titulos, recebidoCentavos, porId = {}) {
  const de = (id) => porId[id] || { multaCentavos: 0, jurosCentavos: 0 };
  const acrescimoCentavos = (titulos || []).reduce((s, t) => s + de(t.id).multaCentavos + de(t.id).jurosCentavos, 0);
  const falha = (problema) => ({ linhas: [], restanteCentavos: 0, acrescimoCentavos, problema });
  if (acrescimoCentavos > 0 && Number.isInteger(recebidoCentavos) && recebidoCentavos > 0 && recebidoCentavos <= acrescimoCentavos) return falha(NAO_COBRE);
  const base = Number.isInteger(recebidoCentavos) ? recebidoCentavos - acrescimoCentavos : recebidoCentavos;
  const d = distribuirRecebimento(titulos, base);
  if (d.problema) return falha(d.problema);
  const linhas = d.linhas.map((l) => ({ ...l, ...de(l.id) }));
  if (linhas.some((l) => l.pagoCentavos <= 0 && l.multaCentavos + l.jurosCentavos > 0)) return falha(FICA_COM_ACRESCIMO);
  return { linhas, restanteCentavos: d.restanteCentavos, acrescimoCentavos };
}
```

Atenção: no teste de "sem acréscimo", a linha não tem `dias` porque `de(id)` cai no objeto sem `dias`; o `toMatchObject` não liga para isso.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/acrescimo.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/acrescimo.js src/lib/__tests__/acrescimo.test.js
git commit -m "feat: conta da multa e dos juros da parcela vencida

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: o total recebido e o texto da linha do tempo

**Files:**
- Modify: `src/lib/financeiro/titulos.js` (`totaisDoCliente`, `textoDoRecebimento` e uma função nova)
- Test: `src/lib/__tests__/titulos.test.js`

- [ ] **Step 1: Escreva o teste** (no fim de `titulos.test.js`; acrescente `totalRecebidoCentavos` ao import do topo, na linha com `limiteDoCartao, planoDoRecebimento, …`)

```js
describe('o total recebido com o acréscimo (Financeiro C)', () => {
  it('soma a parcela, a multa e os juros; o recebimento antigo é só a parcela', () => {
    expect(totalRecebidoCentavos({ valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 })).toBe(13390);
    expect(totalRecebidoCentavos({ valorCentavos: 13080 })).toBe(13080);
    expect(totalRecebidoCentavos(null)).toBe(0);
  });

  it('o pago do cliente soma o acréscimo', () => {
    const t = totaisDoCliente([{ status: 'pago', valorCentavos: 13080, recebimento: { valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 } }], '2026-12-01');
    expect(t.pago.centavos).toBe(13390);
  });

  it('a linha do tempo diz a multa e os juros, ou a dispensa', () => {
    const base = { rotulo: '2 de 10', valorCentavos: 13080, forma: 'Pix' };
    expect(textoDoRecebimento(base)).toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix.');
    expect(textoDoRecebimento({ ...base, acrescimoCentavos: 310 })).toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix, com multa e juros de R$ 3,10.');
    expect(textoDoRecebimento({ ...base, dispensa: 'Atraso foi do banco.' })).toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix. Multa e juros dispensados: Atraso foi do banco.');
    expect(textoDoRecebimento({ ...base, acrescimoCentavos: 310, restanteCentavos: 5000, vencimentoRestante: '2026-12-20' }))
      .toBe('Parcela 2 de 10 recebida: R$ 130,80 no Pix, com multa e juros de R$ 3,10. Ficou um restante de R$ 50,00, vencendo em 20/12/2026.');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/titulos.test.js`
Expected: FAIL (`totalRecebidoCentavos` não existe).

- [ ] **Step 3: Implemente** em `src/lib/financeiro/titulos.js`

1. Logo acima de `// Os totais do alto da aba.`, acrescente:

```js
// O dinheiro que entrou num recebimento: a parte da parcela, a multa e os juros
// (Financeiro C). É a única soma disso: a Receita, o caixa e as telas a usam. A
// comissão por recebimento fica só com o valorCentavos.
export const totalRecebidoCentavos = (r) => (Number(r?.valorCentavos) || 0) + (Number(r?.multaCentavos) || 0) + (Number(r?.jurosCentavos) || 0);
```

2. Em `totaisDoCliente`, troque:

```js
      t.pago.centavos += Number(ti.recebimento?.valorCentavos ?? ti.valorCentavos) || 0;
```

por:

```js
      t.pago.centavos += ti.recebimento ? totalRecebidoCentavos(ti.recebimento) : Number(ti.valorCentavos) || 0;
```

3. Troque a função `textoDoRecebimento` inteira por:

```js
// A linha do tempo do recebimento: "Parcela 2 de 10 recebida: R$ 273,90 no
// Pix." Com acréscimo: ", com multa e juros de R$ 3,10." Dispensado: ". Multa e
// juros dispensados: <motivo>." No parcial, diz o restante e o vencimento dele.
export function textoDoRecebimento({ rotulo, valorCentavos, forma, vezesCartao, bandeira = null, restanteCentavos = 0, vencimentoRestante = null, acrescimoCentavos = 0, dispensa = null }) {
  const sujeito = `${tituloLegivel(rotulo)} ${rotulo === 'Restante' ? 'recebido' : 'recebida'}`;
  const resto = restanteCentavos > 0 ? ` Ficou um restante de ${brl(restanteCentavos)}, vencendo em ${ddmmaaaa(vencimentoRestante)}.` : '';
  const parcelado = forma === CREDITO && vezesCartao > 1;
  // Com a bandeira: "no cartão de crédito Visa, 3x". Sem ela, o texto de sempre.
  const como = bandeira ? `${COMO[forma] || `em ${forma}`} ${bandeira}${parcelado ? `, ${vezesCartao}x` : ''}` : `${COMO[forma] || `em ${forma}`}${parcelado ? ` em ${vezesCartao}x` : ''}`;
  const acr = acrescimoCentavos > 0 ? `, com multa e juros de ${brl(acrescimoCentavos)}` : '';
  const dispensado = dispensa ? ` Multa e juros dispensados: ${String(dispensa).trim().replace(/\.+$/, '')}.` : '';
  return `${sujeito}: ${brl(valorCentavos)} ${como}${acr}.${dispensado}${resto}`;
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulos.test.js src/lib/__tests__/cobranca.test.js src/lib/__tests__/financeiroLinhaDoTempo.test.js`
Expected: PASS (os textos de antes não mudam).

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/titulos.js src/lib/__tests__/titulos.test.js
git commit -m "feat: total recebido com multa e juros e o texto do recebimento

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: a gravação e a regra do recebimento

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js` (`receberTitulos`, linhas 54-140)
- Modify: `firestore.rules` (função `tituloRecebido()`, linhas 641-682)
- Test: `src/lib/__tests__/titulosWrites.test.js`, `src/lib/__tests__/titulosRules.test.js`

- [ ] **Step 1: Escreva os testes**

Em `src/lib/__tests__/titulosWrites.test.js`, troque a constante `CHAVES_DO_RECEBIMENTO` (linha 116) por:

```js
const CHAVES_DO_RECEBIMENTO = [
  'acrescimoDispensado', 'autorizacao', 'bandeira', 'data', 'detalhe', 'forma', 'jurosCentavos', 'multaCentavos', 'nsu', 'obs',
  'porId', 'porNome', 'registradoEm', 'restanteId', 'titularCpf', 'titularNome', 'valorCentavos', 'vezesCartao',
];
```

e acrescente, logo antes de `describe('desfazerRecebimento', () => {`:

```js
describe('receberTitulos com multa e juros (Financeiro C)', () => {
  // t1 vence em 05/09; hoje é 15/09: 10 dias. 2% de R$ 249,00 = R$ 4,98; 1% ao mês por 10 dias = R$ 0,83.
  const AGORA = new Date(Date.UTC(2026, 8, 15, 15));
  const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 };
  const receber = (extra = {}) => receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: CFG, agora: AGORA, recebimento: pix(25481), ...extra });

  it('cobra o acréscimo primeiro e grava a multa e os juros na parcela', async () => {
    await receber();
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ valorCentavos: 24900, multaCentavos: 498, jurosCentavos: 83, acrescimoDispensado: null, restanteId: null });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Entrada recebida: R$ 249,00 no Pix, com multa e juros de R$ 5,81.');
  });

  it('a dispensa grava zero e guarda o motivo com o que seria cobrado', async () => {
    await receber({ cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({
      valorCentavos: 24900, multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: { motivo: 'Primeira vez', multaCentavos: 498, jurosCentavos: 83 },
    });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Entrada recebida: R$ 249,00 no Pix. Multa e juros dispensados: Primeira vez.');
  });

  it('a dispensa sem motivo é recusada, sem gravar nada', async () => {
    await expect(receber({ cobrarAcrescimo: false, motivoDispensa: '  ', recebimento: pix(24900) })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toHaveLength(0);
  });

  it('o valor que não cobre o acréscimo é recusado', async () => {
    await expect(receber({ recebimento: pix(500) })).rejects.toMatchObject({ code: 'valor', message: 'O valor não cobre a multa e os juros.' });
  });

  it('sem configuração, grava zero e nenhuma dispensa', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    expect(m.store.get(T('t1')).recebimento).toMatchObject({ multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: null });
  });
});
```

Em `src/lib/__tests__/titulosRules.test.js`, no teste `'a regra confere os dados do cartão e do titular (as sete chaves novas)'`, troque `expect(gravadas).toHaveLength(15);` por `expect(gravadas).toHaveLength(18);`, e acrescente dentro do `describe('regra de stronix_titulos contra o recebimento, o estorno e o cancelamento (PR 2)', ...)`, logo depois desse teste:

```js
  it('a regra confere a multa, os juros e a dispensa (Financeiro C)', async () => {
    m.store.set(T('t1'), { ...entrada });
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900),
      config: { multaPercent: 2, jurosMesPercent: 1 }, cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', agora: new Date(Date.UTC(2026, 8, 15, 15)),
    });
    const corpo = funcao('tituloRecebido');
    const r = atualizacoes()[0].data.recebimento;
    for (const k of ['multaCentavos', 'jurosCentavos', 'acrescimoDispensado']) {
      expect(chavesDe(corpo, 'hasOnly'), k).toContain(k);
      expect(chavesDe(corpo, 'hasAll'), k).toContain(k);
    }
    expect(Object.keys(r.acrescimoDispensado).sort()).toEqual(['jurosCentavos', 'motivo', 'multaCentavos']);
    for (const trecho of [
      'request.resource.data.recebimento.multaCentavos is int',
      'request.resource.data.recebimento.multaCentavos >= 0',
      'request.resource.data.recebimento.jurosCentavos is int',
      'request.resource.data.recebimento.jurosCentavos >= 0',
      'request.resource.data.recebimento.acrescimoDispensado == null',
      "request.resource.data.recebimento.acrescimoDispensado.keys().hasOnly(['motivo', 'multaCentavos', 'jurosCentavos'])",
      "request.resource.data.recebimento.acrescimoDispensado.keys().hasAll(['motivo', 'multaCentavos', 'jurosCentavos'])",
      'request.resource.data.recebimento.acrescimoDispensado.motivo.size() <= 200',
      '(request.resource.data.recebimento.multaCentavos == 0 && request.resource.data.recebimento.jurosCentavos == 0)',
    ]) expect(corpo, trecho).toContain(trecho);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js`
Expected: FAIL (as chaves novas não são gravadas e a regra não as conhece).

- [ ] **Step 3: Implemente a gravação** em `src/lib/financeiro/titulosWrites.js`

1. Acrescente aos imports, logo depois da linha `import { BANDEIRAS, distribuirRecebimento, PASSA_DO_TOTAL } from './recebimento.js';`:

```js
import { acrescimosDosTitulos, distribuirComAcrescimo, FALTA_MOTIVO, MOTIVO_DISPENSA_MAX } from './acrescimo.js';
```

e tire `distribuirRecebimento` da linha do `./recebimento.js` (ela fica `import { BANDEIRAS, PASSA_DO_TOTAL } from './recebimento.js';`). Rode `grep -n "distribuirRecebimento" src/lib/financeiro/titulosWrites.js` e confira que não sobrou uso.

2. Troque o comentário e a assinatura do `receberTitulos` (linhas 54-59) por:

```js
// Recebe um ou mais títulos de uma vez, na ordem em que o dinheiro os paga. A
// distribuição roda sobre os valores lidos aqui dentro, não sobre os da tela: o
// título pode ter mudado em outra aba. Só o último que recebe algo fica em
// parte e gera o restante; o título aponta para ele (restanteId), para o
// Desfazer achar o restante dentro da própria transação.
// Multa e juros (Financeiro C): `config` é a configuração do Financeiro, e a
// conta do acréscimo é refeita aqui com os títulos lidos e o dia de `agora`. O
// acréscimo é pago primeiro e por inteiro. Com `cobrarAcrescimo` desligado, cada
// parcela com acréscimo grava zero e a dispensa, com `motivoDispensa`.
export async function receberTitulos({ db, lead, appUser, titulos, recebimento, config = null, cobrarAcrescimo = true, motivoDispensa = '', agora = new Date() }) {
```

3. Logo depois da linha `if (new Set(ids).size !== ids.length) throw recusa('repetido', 'Um título foi marcado duas vezes.');`, acrescente:

```js
  const motivo = String(motivoDispensa ?? '').trim();
  if (motivo.length > MOTIVO_DISPENSA_MAX) throw recusa('invalido', `O motivo vai até ${MOTIVO_DISPENSA_MAX} caracteres.`);
```

4. Troque o trecho:

```js
    const { linhas, problema } = distribuirRecebimento(lidos, recebimento.valorCentavos);
```

por:

```js
    const acr = acrescimosDosTitulos(lidos, { hoje: hojeEmBrasilia(agora), config });
    if (!cobrarAcrescimo && acr.totalCentavos > 0 && !motivo) throw recusa('invalido', FALTA_MOTIVO);
    const { linhas, problema } = distribuirComAcrescimo(lidos, recebimento.valorCentavos, cobrarAcrescimo ? acr.porId : {});
```

5. Dentro do `for (const linha of linhas)`, troque o `tx.update(tituloRef(db, linha.id), { ... });` por:

```js
      const seria = acr.porId[linha.id] || { multaCentavos: 0, jurosCentavos: 0 };
      const dispensado = !cobrarAcrescimo && seria.multaCentavos + seria.jurosCentavos > 0
        ? { motivo, multaCentavos: seria.multaCentavos, jurosCentavos: seria.jurosCentavos }
        : null;
      tx.update(tituloRef(db, linha.id), {
        status: STATUS_TITULO.PAGO,
        recebimento: {
          ...comum,
          valorCentavos: linha.pagoCentavos,
          multaCentavos: linha.multaCentavos,
          jurosCentavos: linha.jurosCentavos,
          acrescimoDispensado: dispensado,
          registradoEm: serverTimestamp(),
          restanteId: restanteRef ? restanteRef.id : null,
        },
      });
```

6. No `textoDoRecebimento({ ... })` da interação, acrescente as duas chaves depois de `vencimentoRestante: recebimento.vencimentoRestante,`:

```js
          acrescimoCentavos: linha.multaCentavos + linha.jurosCentavos,
          dispensa: dispensado ? motivo : null,
```

- [ ] **Step 4: Implemente a regra** em `firestore.rules`, função `tituloRecebido()`

1. Troque as duas linhas de chaves do recebimento:

```
          && request.resource.data.recebimento.keys().hasOnly(['valorCentavos', 'forma', 'vezesCartao', 'data', 'porId', 'porNome', 'registradoEm', 'restanteId', 'bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf'])
          && request.resource.data.recebimento.keys().hasAll(['valorCentavos', 'forma', 'vezesCartao', 'data', 'porId', 'porNome', 'registradoEm', 'restanteId', 'bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf'])
```

por:

```
          && request.resource.data.recebimento.keys().hasOnly(['valorCentavos', 'forma', 'vezesCartao', 'data', 'porId', 'porNome', 'registradoEm', 'restanteId', 'bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf', 'multaCentavos', 'jurosCentavos', 'acrescimoDispensado'])
          && request.resource.data.recebimento.keys().hasAll(['valorCentavos', 'forma', 'vezesCartao', 'data', 'porId', 'porNome', 'registradoEm', 'restanteId', 'bandeira', 'autorizacao', 'nsu', 'detalhe', 'obs', 'titularNome', 'titularCpf', 'multaCentavos', 'jurosCentavos', 'acrescimoDispensado'])
```

2. Logo depois de `&& request.resource.data.recebimento.registradoEm == request.time`, acrescente (o `.keys().hasOnly` da dispensa vem depois do das chaves do recebimento, que é o primeiro que o teste lê):

```
          // Multa e juros (Financeiro C): a conta não é conferida aqui, porque
          // depende da configuração e do dia; quem confere é a gravação.
          && request.resource.data.recebimento.multaCentavos is int
          && request.resource.data.recebimento.multaCentavos >= 0
          && request.resource.data.recebimento.jurosCentavos is int
          && request.resource.data.recebimento.jurosCentavos >= 0
          && (request.resource.data.recebimento.acrescimoDispensado == null
            || (request.resource.data.recebimento.acrescimoDispensado.keys().hasOnly(['motivo', 'multaCentavos', 'jurosCentavos'])
              && request.resource.data.recebimento.acrescimoDispensado.keys().hasAll(['motivo', 'multaCentavos', 'jurosCentavos'])
              && request.resource.data.recebimento.acrescimoDispensado.motivo is string
              && request.resource.data.recebimento.acrescimoDispensado.motivo.size() >= 1
              && request.resource.data.recebimento.acrescimoDispensado.motivo.size() <= 200
              && (request.resource.data.recebimento.multaCentavos == 0 && request.resource.data.recebimento.jurosCentavos == 0)))
```

O comentário fica no meio da expressão, e o `funcao()` do teste lê do `return` até o `;` seguido de quebra de linha e `}` (o `;` do comentário vem seguido de espaço, então não corta a leitura). Se o validador do Step 6 recusar o comentário ali, mova-o para cima do `function tituloRecebido()`.

- [ ] **Step 5: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js`
Expected: PASS, inclusive os testes de antes.

- [ ] **Step 6: Valide a regra (só valida, não publica)**

Use `mcp__plugin_firebase_firebase__firebase_validate_security_rules` com o arquivo `firestore.rules` (tipo firestore). Expected: sem erro de sintaxe.

- [ ] **Step 7: Commit**

```bash
git add src/lib/financeiro/titulosWrites.js firestore.rules src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js
git commit -m "feat: o recebimento grava a multa, os juros e a dispensa, com regra

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: a Receita, a comissão e o caixa leem o total recebido

**Files:**
- Modify: `src/lib/metas/medir.js` (linha 96), `src/lib/financeiro/cobranca.js` (`caixaDoDia`, linha 142), `src/lib/financeiro/telaFinanceiro.js` (linha 129 e o import), `src/views/financeiro/CaixaAba.jsx` (linha 93)
- Test: `src/lib/__tests__/medir.test.js`, `src/lib/__tests__/comissoesCalcular.test.js`, `src/lib/__tests__/cobranca.test.js`

- [ ] **Step 1: Escreva os testes**

Em `medir.test.js`, dentro do `describe('os tipos de meta', ...)`, logo depois do teste `'receita: o título avulso pago entra no total da academia e em nenhuma pessoa'`:

```js
  it('receita: soma a multa e os juros recebidos (Financeiro C)', () => {
    const comAcrescimo = [...titulos, { id: 't8', contratoId: 'k1', status: 'pago', valorCentavos: 10000, recebimento: { valorCentavos: 10000, multaCentavos: 200, jurosCentavos: 50, data: '2026-11-15' } }];
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [] }], mes: '2026-11', agora: AGORA, contratos, titulos: comAcrescimo });
    expect(m.feito).toBe(80000 + 10250);
    expect(m.feitoPorPessoa.ana).toBe(60000 + 10250);
  });
```

Em `comissoesCalcular.test.js`, dentro do `describe('no recebimento', ...)`, logo depois do teste `'cada título pago no mês, até hoje, paga proporcional ao que entrou'`:

```js
  it('a multa e os juros não entram na comissão: a base é só a parcela (Financeiro C)', () => {
    const comAcrescimo = titulos.map((t) => (t.id === 't1' ? { ...t, recebimento: { ...t.recebimento, multaCentavos: 600, jurosCentavos: 90 } } : t));
    const r = conta([regra('start', { fixoCentavos: 4000, percentual: 5, contratos: ['start'] })], { config: RECEBIMENTO, titulos: comAcrescimo });
    expect(comissaoDaPessoa(r, 'ana').vendas.map((v) => [v.chave, v.base, v.valor])).toEqual([['titulo:t1', 30000, 2500]]);
  });
```

Em `cobranca.test.js`, dentro do `describe('o caixa do dia', ...)`, logo depois do teste `'dia vazio'`:

```js
  it('o caixa soma a multa e os juros (Financeiro C)', () => {
    const c = caixaDoDia([{ id: 'a', status: 'pago', recebimento: { valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48, forma: 'Pix', porId: 'c1', porNome: 'Bia', registradoEm: new Date(2026, 11, 1, 9) } }]);
    expect(c.totalCentavos).toBe(13390);
    expect(c.porForma).toEqual([{ forma: 'Pix', totalCentavos: 13390 }]);
    expect(c.porPessoa[0].totalCentavos).toBe(13390);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/medir.test.js src/lib/__tests__/cobranca.test.js src/lib/__tests__/comissoesCalcular.test.js`
Expected: FAIL na Receita e no caixa (a comissão já passa: a conta de hoje usa só o `valorCentavos`, e o teste passa a cobrar isso).

- [ ] **Step 3: Implemente**

`src/lib/metas/medir.js`: acrescente o import, depois de `import { comissaoDoContrato } from '../contratosRegras.js';`:

```js
import { totalRecebidoCentavos } from '../financeiro/titulos.js';
```

troque na linha 96 `valor: Number(t.recebimento.valorCentavos) || 0,` por `valor: totalRecebidoCentavos(t.recebimento),`, e no comentário do topo troque a linha `//   - Receita: o recebimento dos títulos pagos no mês, pelo vendedor do` por `//   - Receita: o total recebido (com multa e juros) dos títulos pagos no mês, pelo vendedor do`.

`src/lib/financeiro/cobranca.js`: troque o import `import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO } from './titulos.js';` por `import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO, totalRecebidoCentavos } from './titulos.js';` e, em `caixaDoDia`, troque `const v = Number(r.valorCentavos) || 0;` por `const v = totalRecebidoCentavos(r);`.

`src/lib/financeiro/telaFinanceiro.js`: troque o import `import { fmtBRL } from '../format.js';` por:

```js
import { fmtBRL } from '../format.js';
import { totalRecebidoCentavos } from './titulos.js';
```

no comentário do topo troque `// Puro: só importa ../format.js, que não importa nada.` por `// Puro: só importa ../format.js e ./titulos.js, que não importam pacote.`, e na função `numerosDaFaixa` troque `soma(pagosHoje, (t) => t.recebimento?.valorCentavos)` por `soma(pagosHoje, (t) => totalRecebidoCentavos(t.recebimento))`.

`src/views/financeiro/CaixaAba.jsx`: troque o import `import { brl, ddmmaaaa, descricaoDoTitulo, plural, somarDias } from '../../lib/financeiro/telaFinanceiro.js';` acrescentando, numa linha nova abaixo dele:

```js
import { totalRecebidoCentavos } from '../../lib/financeiro/titulos.js';
```

e troque `{brl(t.recebimento?.valorCentavos)}` por `{brl(totalRecebidoCentavos(t.recebimento))}`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/medir.test.js src/lib/__tests__/cobranca.test.js src/lib/__tests__/comissoesCalcular.test.js src/lib/__tests__/telaFinanceiro.test.js src/lib/__tests__/financeiroCaixa.behavior.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/metas/medir.js src/lib/financeiro/cobranca.js src/lib/financeiro/telaFinanceiro.js src/views/financeiro/CaixaAba.jsx src/lib/__tests__/medir.test.js src/lib/__tests__/comissoesCalcular.test.js src/lib/__tests__/cobranca.test.js
git commit -m "feat: Receita e caixa somam a multa e os juros; comissão fica na parcela

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: a gravação da configuração e a leitura no App

**Files:**
- Create: `src/lib/financeiro/configWrites.js`
- Modify: `src/lib/firebase.js` (perto da linha 185), `src/contexts/GeneralConfigContext.jsx`, `src/App.jsx` (imports perto da linha 50 e 77, estado perto da linha 406, efeito perto das linhas 941-950 e 985, `generalConfigValue` na linha 410)
- Test: `src/lib/__tests__/financeiroConfigWrites.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/financeiroConfigWrites.test.js
// A gravação da configuração do Financeiro: um campo por vez, com merge, na
// regra geral de stronix_config. O que não passa na validação não grava.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({ sets: [] }));
vi.mock('../firebase.js', () => ({ appId: 'acad', CONFIG_PATH: 'stronix_config', CONFIG_FINANCEIRO_ID: 'financeiro' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...p) => ({ path: p.join('/') }),
  serverTimestamp: () => 'SERVIDOR',
  setDoc: async (ref, data, opts) => { m.sets.push({ path: ref.path, data, opts }); },
}));
const { gravarConfigFinanceiro } = await import('../financeiro/configWrites.js');

beforeEach(() => { m.sets.length = 0; });

describe('gravarConfigFinanceiro', () => {
  it('grava o campo com merge, quem gravou e a hora do servidor', async () => {
    await gravarConfigFinanceiro({ db: {}, campo: 'multaPercent', valor: 2, appUser: { id: 'g1' } });
    expect(m.sets).toEqual([{
      path: 'artifacts/acad/public/data/stronix_config/financeiro',
      data: { multaPercent: 2, atualizadoPorId: 'g1', atualizadoEm: 'SERVIDOR' },
      opts: { merge: true },
    }]);
  });

  it('o valor vazio grava null (não cobra)', async () => {
    await gravarConfigFinanceiro({ db: {}, campo: 'jurosMesPercent', valor: null, appUser: { id: 'g1' } });
    expect(m.sets[0].data.jurosMesPercent).toBe(null);
  });

  it('o valor fora da faixa é recusado sem gravar', async () => {
    await expect(gravarConfigFinanceiro({ db: {}, campo: 'multaPercent', valor: 25, appUser: {} })).rejects.toMatchObject({ code: 'invalido', message: 'Use um número de 0 a 20.' });
    expect(m.sets).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroConfigWrites.test.js`
Expected: FAIL, o módulo `../financeiro/configWrites.js` não existe.

- [ ] **Step 3: Implemente a gravação**

Em `src/lib/firebase.js`, logo depois da linha `export const CONFIG_COMISSOES_ID = 'comissoes';`, acrescente:

```js
// A configuração do Financeiro (spec 2026-12-01-financeiro-c): multa, juros,
// tolerância e, no PR 3, as taxas da maquininha. Mora em
// stronix_config/financeiro, na regra geral de stronix_config.
export const CONFIG_FINANCEIRO_ID = 'financeiro';
```

Crie `src/lib/financeiro/configWrites.js`:

```js
// A gravação da configuração do Financeiro (spec 2026-12-01-financeiro-c): um
// campo por vez, com merge, em stronix_config/financeiro. A regra é a geral de
// stronix_config (só o gestor grava), sem trava de chave. Quem confere o valor
// é o problemaDoCampo, aqui e na tela.
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { appId, CONFIG_FINANCEIRO_ID, CONFIG_PATH } from '../firebase.js';
import { patchDaConfig, problemaDoCampo } from './config.js';

export async function gravarConfigFinanceiro({ db, campo, valor, appUser }) {
  const problema = problemaDoCampo(campo, valor);
  if (problema) throw Object.assign(new Error(problema), { code: 'invalido' });
  await setDoc(
    doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_FINANCEIRO_ID),
    { ...patchDaConfig(campo, valor), atualizadoPorId: appUser?.id ?? null, atualizadoEm: serverTimestamp() },
    { merge: true },
  );
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroConfigWrites.test.js`
Expected: PASS.

- [ ] **Step 5: Ligue a leitura no App**

Em `src/contexts/GeneralConfigContext.jsx`, acrescente `financeiro: null` aos dois objetos padrão (o do `createContext` e o do `useGeneralConfig`), logo depois de `faltosos: null`, e troque o comentário do topo acrescentando a frase:

```js
// `financeiro` é a configuração de stronix_config/financeiro (Financeiro C),
// também só com o módulo. Fora do Provider ela é null, e o configFinanceiro
// (src/lib/financeiro/config.js) cai na configuração vazia.
```

Em `src/App.jsx`:

1. No import de `./lib/firebase.js` (linhas 40-52), acrescente `CONFIG_FINANCEIRO_ID,` logo depois de `CONFIG_FALTOSOS_ID,`.
2. Logo depois de `import { CONFIG_FALTOSOS_PADRAO, normalizarConfigFaltosos } from './lib/faltosos/configFaltosos.js';`, acrescente:

```js
import { configFinanceiro } from './lib/financeiro/config.js';
```

3. Logo depois do `useMemo` do `faltosos` (o que termina em `), [faltososLido, faltososTenant]);`), acrescente:

```js
  // Configuração do Financeiro (Financeiro C): multa, juros e tolerância. Só com
  // o módulo, como a dos faltosos, e pela mesma razão a academia vai junto.
  const [financeiroLido, setFinanceiroLido] = useState({ tenant: null, data: null, erro: false });
  const financeiro = useMemo(() => (
    financeiroLido.tenant !== null && financeiroLido.tenant === faltososTenant
      ? { ...configFinanceiro(financeiroLido.data), pronta: true, erro: financeiroLido.erro }
      : { ...configFinanceiro(null), pronta: false, erro: false }
  ), [financeiroLido, faltososTenant]);
```

4. No `generalConfigValue`, acrescente `financeiro` no fim do objeto e no fim da lista de dependências:

```js
  const generalConfigValue = useMemo(
    () => ({ modalities, trialClassOptions, freepassTypes, adicionais, units, metaWeekdays, slaOverdueDays, dailyVolumeTarget, planos, contratos, contractThresholdDays, renewalCheckpoints, renewalGraceDays, professores, dores, faltosos, financeiro }),
    [modalities, trialClassOptions, freepassTypes, adicionais, units, metaWeekdays, slaOverdueDays, dailyVolumeTarget, planos, contratos, contractThresholdDays, renewalCheckpoints, renewalGraceDays, professores, dores, faltosos, financeiro]
  );
```

5. No efeito de leitura, logo depois do bloco `if (hasModule(appUser.tenantModules, MODULES.FALTOSOS)) { unsubFaltosos = onSnapshot(...); }`, acrescente:

```js
  let unsubFinanceiro = () => {};
  if (hasModule(appUser.tenantModules, MODULES.FALTOSOS)) {
    unsubFinanceiro = onSnapshot(
      doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_FINANCEIRO_ID),
      (snap) => setFinanceiroLido({ tenant: configTenant, data: snap.exists() ? snap.data() : null, erro: false }),
      (err) => {
        console.error('onSnapshot financeiro falhou', err);
        setFinanceiroLido({ tenant: configTenant, data: null, erro: true });
      }
    );
  }
```

e no `return () => { ... }` do mesmo efeito, logo depois de `unsubFaltosos();`, acrescente `unsubFinanceiro();`.

- [ ] **Step 6: Rode os testes que leem o App**

Run: `npx vitest run src/lib/__tests__/professorShell.test.js src/lib/__tests__/tenantModulesWiring.test.js src/lib/__tests__/protecaoDeErro.sweep.test.js`
Expected: PASS. Se algum teste contar as assinaturas do efeito, acrescente a nova à lista dele, com o comentário do motivo.

- [ ] **Step 7: Commit**

```bash
git add src/lib/financeiro/configWrites.js src/lib/firebase.js src/contexts/GeneralConfigContext.jsx src/App.jsx src/lib/__tests__/financeiroConfigWrites.test.js
git commit -m "feat: gravação da configuração do Financeiro e leitura no App

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Configurações → Administrativo → Financeiro

**Files:**
- Create: `src/views/settings/financeiro/FinanceiroSection.jsx`
- Modify: `src/lib/settingsRail.js` (grupo `adm` de `SETTINGS_RAIL_GROUPS_2`), `src/lib/routes.js` (`SETTINGS_SECTIONS`), `src/views/settings/settingsRailIcons.js`, `src/views/settings/SettingsView.jsx` (imports e a lista de seções, perto da linha 220)
- Test: `src/lib/__tests__/financeiroSection.behavior.test.js`, `src/lib/__tests__/settingsRail.test.js`

- [ ] **Step 1: Escreva o teste da tela**

```js
// @vitest-environment jsdom
// src/lib/__tests__/financeiroSection.behavior.test.js
// Configurações → Administrativo → Financeiro (spec 2026-12-01-financeiro-c):
// multa, juros e tolerância, cada campo gravado ao sair dele, com o problema
// embaixo e sem gravar o que não passa. A gravação é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../financeiro/configWrites.js', () => ({ gravarConfigFinanceiro: vi.fn(async () => {}) }));
const { gravarConfigFinanceiro } = await import('../financeiro/configWrites.js');
const { FinanceiroSection } = await import('../../views/settings/financeiro/FinanceiroSection.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const appUser = { id: 'g1', name: 'Johnny', role: 'admin' };

let root = null;
async function montar(financeiro) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(GeneralConfigContext.Provider, { value: { financeiro } }, h(FinanceiroSection, { db: {}, appUser }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return document.getElementById(label.htmlFor);
};
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const sair = async (input) => { await act(async () => { input.focus(); input.blur(); }); };

describe('Configurações → Financeiro', () => {
  it('mostra os valores de agora e o exemplo', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false });
    expect(campo('Multa').value).toBe('2');
    expect(campo('Juros ao mês').value).toBe('1');
    expect(document.querySelector('[data-slot="exemplo"]').textContent)
      .toBe('Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento fica R$ 102,33 (multa de R$ 2,00 e juros de R$ 0,33).');
  });

  it('grava o campo ao sair dele, com o número lido', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false });
    await digitar(campo('Multa'), '2,5');
    await sair(campo('Multa'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'multaPercent', valor: 2.5, appUser }));
    expect(toast.success).toHaveBeenCalledWith('Salvo.');
  });

  it('não grava o valor que não passa, e diz o problema', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: false });
    await digitar(campo('Multa'), '25');
    await sair(campo('Multa'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="alert"]').textContent).toBe('Use um número de 0 a 20.');
  });

  it('sem mudança não grava; vazio grava null', async () => {
    await montar({ multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false });
    await sair(campo('Multa'));
    expect(gravarConfigFinanceiro).not.toHaveBeenCalled();
    await digitar(campo('Juros ao mês'), '');
    await sair(campo('Juros ao mês'));
    expect(gravarConfigFinanceiro).toHaveBeenCalledWith(expect.objectContaining({ campo: 'jurosMesPercent', valor: null }));
  });

  it('sem configuração, diz que o Receber cobra só a parcela', async () => {
    await montar({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: false });
    expect(document.querySelector('[data-slot="exemplo"]').textContent).toBe('Sem multa e sem juros, o Receber cobra só o valor da parcela.');
  });

  it('a leitura que falhou não mostra os campos', async () => {
    await montar({ multaPercent: null, jurosMesPercent: null, toleranciaDias: 0, pronta: true, erro: true });
    expect(document.body.textContent).toContain('Não deu para ler a configuração do Financeiro. Recarregue a página.');
    expect(document.body.querySelector('input')).toBe(null);
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroSection.behavior.test.js`
Expected: FAIL, o componente não existe.

- [ ] **Step 3: Implemente a tela**

```jsx
// src/views/settings/financeiro/FinanceiroSection.jsx
// Configurações → Administrativo → Financeiro, só com o Stronix 2.0 (spec
// 2026-12-01-financeiro-c, "A configuração do Financeiro"). A multa, os juros ao
// mês e a tolerância da parcela vencida. Cada campo grava sozinho ao sair dele
// (blur ou Enter), com merge; o que não passa mostra o problema e não grava. A
// configuração chega pelo GeneralConfigContext (o App assina o documento).
import { useId, useState } from 'react';
import { SettingsPanel, SettingsSectionHeader } from '../../../components/ui/SettingsCard.jsx';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { acrescimoDe } from '../../../lib/financeiro/acrescimo.js';
import { cobraAcrescimo, configFinanceiro, lerDias, lerPercentual, percentualTexto, problemaDoCampo } from '../../../lib/financeiro/config.js';
import { gravarConfigFinanceiro } from '../../../lib/financeiro/configWrites.js';
import { fmtBRL } from '../../../lib/format.js';
import { cn } from '../../../lib/utils.js';

const brl = (c) => fmtBRL(c / 100);
const diasTexto = (n) => (n ? String(n) : '');

// Um campo da configuração. O texto digitado fica aqui; quando o valor muda por
// fora (outra aba gravou), o texto acompanha.
export function CampoConfig({ campo, rotulo, unidade, ajuda, vazio, valor, ler, texto, onSalvar }) {
  const id = useId();
  const ajudaId = useId();
  const erroId = useId();
  const [rascunho, setRascunho] = useState(() => texto(valor));
  const [visto, setVisto] = useState(valor);
  const [erro, setErro] = useState('');
  if (!Object.is(visto, valor)) {
    setVisto(valor);
    setRascunho(texto(valor));
  }
  async function salvar() {
    const n = ler(rascunho);
    if (Object.is(n, valor)) { setErro(''); return; }
    const problema = problemaDoCampo(campo, n);
    if (problema) { setErro(problema); return; }
    setErro('');
    try {
      await onSalvar(campo, n);
    } catch (e) {
      // Só a recusa da validação tem texto para a tela; a do Firestore vem em inglês.
      if (e?.code !== 'invalido') console.error('Erro ao salvar a configuração do Financeiro:', e);
      setErro(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    }
  }
  return (
    <div className="flex w-[200px] flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-foreground">{rotulo}</label>
      <div className={cn('inline-flex h-10 items-center gap-1.5 rounded-[11px] border bg-card px-3 focus-within:anel-foco', erro ? 'border-rose-500' : 'border-border')}>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={rascunho}
          placeholder={vazio}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? `${ajudaId} ${erroId}` : ajudaId}
          onChange={(e) => { setErro(''); setRascunho(e.target.value); }}
          onBlur={salvar}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className="w-full min-w-0 border-0 bg-transparent p-0 text-right text-[15px] font-semibold tabular-nums outline-none placeholder:text-[12px] placeholder:font-medium placeholder:text-muted-foreground"
        />
        <span className="text-[12.5px] text-muted-foreground">{unidade}</span>
      </div>
      <p id={ajudaId} className="text-[12.5px] leading-snug text-muted-foreground">{ajuda}</p>
      {erro && <p id={erroId} role="alert" className="text-[12.5px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
    </div>
  );
}

function exemploTexto(cfg) {
  if (!cobraAcrescimo(cfg)) return 'Sem multa e sem juros, o Receber cobra só o valor da parcela.';
  const a = acrescimoDe({ valorCentavos: 10000, vencimento: '2026-01-01', hoje: '2026-01-11', config: cfg });
  if (a.multaCentavos + a.jurosCentavos === 0) return 'Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento não paga acréscimo, porque está dentro da tolerância.';
  return `Exemplo: uma parcela de R$ 100,00 paga 10 dias depois do vencimento fica ${brl(10000 + a.multaCentavos + a.jurosCentavos)} (multa de ${brl(a.multaCentavos)} e juros de ${brl(a.jurosCentavos)}).`;
}

export function FinanceiroSection({ db, appUser }) {
  const toast = useToast();
  const lido = useGeneralConfig()?.financeiro;
  const cfg = configFinanceiro(lido);
  const salvar = async (campo, valor) => {
    await gravarConfigFinanceiro({ db, campo, valor, appUser });
    toast.success('Salvo.');
  };
  let corpo;
  if (lido?.erro) {
    corpo = <p role="alert" className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-rose-700 dark:text-rose-300">Não deu para ler a configuração do Financeiro. Recarregue a página.</p>;
  } else if (lido && lido.pronta === false) {
    corpo = <p className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-muted-foreground">Carregando a configuração…</p>;
  } else {
    corpo = (
      <SettingsPanel title="Multa e juros" hint="Cobrados no Receber quando a parcela está vencida. Quem recebe pode dispensar, com o motivo." padded>
        <div className="flex flex-wrap gap-6">
          <CampoConfig campo="multaPercent" rotulo="Multa" unidade="%" vazio="não cobra" ajuda="Uma vez, sobre o valor da parcela. De 0 a 20%." valor={cfg.multaPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
          <CampoConfig campo="jurosMesPercent" rotulo="Juros ao mês" unidade="%" vazio="não cobra" ajuda="Contados por dia de atraso, sem juros sobre juros. De 0 a 10%." valor={cfg.jurosMesPercent} ler={lerPercentual} texto={percentualTexto} onSalvar={salvar} />
          <CampoConfig campo="toleranciaDias" rotulo="Tolerância" unidade="dias" vazio="0" ajuda="Atraso até aqui não paga acréscimo. Passou, conta desde o vencimento." valor={cfg.toleranciaDias} ler={lerDias} texto={diasTexto} onSalvar={salvar} />
        </div>
        <p data-slot="exemplo" className="mt-5 rounded-xl bg-muted px-3 py-2.5 text-[13px] text-foreground">{exemploTexto(cfg)}</p>
      </SettingsPanel>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <SettingsSectionHeader title="Financeiro" hint="Multa e juros da parcela vencida. Valem para os próximos recebimentos." />
      {corpo}
    </div>
  );
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroSection.behavior.test.js`
Expected: PASS.

- [ ] **Step 5: Ponha a seção no trilho e no endereço**

Em `src/lib/__tests__/settingsRail.test.js`:
- linha 141: troque `'metas', 'comissoes', 'funnels'` por `'metas', 'comissoes', 'financeiro', 'funnels'`;
- linha 173: troque `['contratos', 'modalidades', 'metas', 'comissoes', 'tags'` por `['contratos', 'modalidades', 'metas', 'comissoes', 'financeiro', 'tags'`;
- linha 187: troque `.toEqual(['contratos', 'modalidades', 'metas', 'comissoes']);` por `.toEqual(['contratos', 'modalidades', 'metas', 'comissoes', 'financeiro']);`.

Run: `npx vitest run src/lib/__tests__/settingsRail.test.js`
Expected: FAIL nos três.

Em `src/lib/settingsRail.js`, no grupo `adm` de `SETTINGS_RAIL_GROUPS_2`, logo depois de `{ id: 'comissoes', label: 'Comissões' },`, acrescente:

```js
      { id: 'financeiro', label: 'Financeiro' },
```

Em `src/lib/routes.js`, em `SETTINGS_SECTIONS`, logo depois de `comissoes: 'comissoes',`, acrescente:

```js
  // Financeiro (spec 2026-12-01-financeiro-c): multa, juros e, no PR 3, as taxas.
  financeiro: 'financeiro',
```

Em `src/views/settings/settingsRailIcons.js`, acrescente `Wallet` ao import do `lucide-react` (em ordem alfabética, depois de `Users`) e, no `SETTINGS_ITEM_ICONS`, logo depois de `comissoes: HandCoins,`, acrescente `financeiro: Wallet,`.

Em `src/views/settings/SettingsView.jsx`, acrescente o import logo depois de `import { ComissoesSection } from './comissoes/ComissoesSection.jsx';`:

```js
import { FinanceiroSection } from './financeiro/FinanceiroSection.jsx';
```

e, logo depois do bloco `{secao === 'comissoes' && ( ... )}`, acrescente:

```jsx
        {secao === 'financeiro' && <FinanceiroSection db={db} appUser={appUser} />}
```

- [ ] **Step 6: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/settingsRail.test.js src/lib/__tests__/settingsRail.behavior.test.js src/lib/__tests__/settingsRailAberto.behavior.test.js src/lib/__tests__/financeiroSection.behavior.test.js`
Expected: PASS.

- [ ] **Step 7: Lint**

Run: `node_modules/.bin/eslint src/views/settings/financeiro/FinanceiroSection.jsx src/lib/settingsRail.js src/lib/routes.js src/views/settings/settingsRailIcons.js src/views/settings/SettingsView.jsx`
Expected: sem erro. Se o `react-hooks` reclamar do ajuste de estado no render do `CampoConfig`, use o mesmo padrão do `src/views/settings/carreira/CampoNumero.jsx`, que passa no lint.

- [ ] **Step 8: Commit**

```bash
git add src/views/settings/financeiro/FinanceiroSection.jsx src/lib/settingsRail.js src/lib/routes.js src/views/settings/settingsRailIcons.js src/views/settings/SettingsView.jsx src/lib/__tests__/financeiroSection.behavior.test.js src/lib/__tests__/settingsRail.test.js
git commit -m "feat: Configurações → Financeiro com multa, juros e tolerância

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: o acréscimo no Receber e no Ver recebimento

**Files:**
- Modify: `src/modals/ReceberTitulosModal.jsx`, `src/modals/VerRecebimentoModal.jsx`
- Test: `src/lib/__tests__/receberAcrescimo.behavior.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// @vitest-environment jsdom
// src/lib/__tests__/receberAcrescimo.behavior.test.js
// Multa e juros no Receber (spec 2026-12-01-financeiro-c, Parte 1; desenho 1 do
// mockup): o bloco embaixo dos títulos, a chave que dispensa com motivo, o
// total com o acréscimo e o Ver recebimento. O receberTitulos é um dublê.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { GeneralConfigContext } from '../../contexts/GeneralConfigContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn(async () => ({})), desfazerRecebimento: vi.fn(async () => {}) }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');
const { VerRecebimentoModal } = await import('../../modals/VerRecebimentoModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// 30/11/2026 às 15h de Brasília. A parcela 3 venceu em 05/11: 25 dias.
// Multa 2% de R$ 273,90 = R$ 5,48; juros 1% ao mês por 25 dias = R$ 2,28.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0, pronta: true, erro: false };
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza' };
const T3 = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto', id: 't3', rotulo: '3 de 10', ordem: 3, vencimento: '2026-11-05' };

let root = null;
async function montar(el, financeiro = CFG) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  const comProvider = financeiro === undefined ? el : h(GeneralConfigContext.Provider, { value: { financeiro } }, el);
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, comProvider)); });
}
const receber = (financeiro) => montar(h(ReceberTitulosModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo: T3, titulos: [T3], contrato: { planName: 'Clube+ Flow' }, agora: AGORA, onClose: vi.fn(), onDone: vi.fn() }), financeiro);
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; vi.clearAllMocks(); });

const corpo = () => document.body.textContent;
const campo = (rotulo) => {
  const label = [...document.body.querySelectorAll('label')].find((l) => l.textContent.trim() === rotulo);
  return label ? document.getElementById(label.htmlFor) : null;
};
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const digitar = async (input, texto) => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  await act(async () => { set.call(input, texto); input.dispatchEvent(new Event('input', { bubbles: true })); });
};
const forma = async (nome) => clicar([...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === nome));
const status = () => document.body.querySelector('[role="status"]').textContent;
const bloco = () => document.body.querySelector('[data-slot="acrescimo"]');

describe('Receber: multa e juros', () => {
  it('soma o acréscimo da parcela vencida, com a chave ligada, e o aviso antigo some', async () => {
    await receber();
    expect(bloco().textContent).toContain('Multa (2%)');
    expect(bloco().textContent).toContain('R$ 5,48');
    expect(bloco().textContent).toContain('Juros (1% ao mês, 25 dias)');
    expect(bloco().textContent).toContain('R$ 2,28');
    expect(campo('Cobrar multa e juros').getAttribute('aria-checked')).toBe('true');
    expect(campo('Valor a receber').value).toBe('281,66');
    expect(corpo()).not.toContain('sem juros nem multa');
  });

  it('recebe com o acréscimo', async () => {
    await receber();
    await forma('Pix ou depósito');
    await clicar(botao('Receber agora'));
    const arg = receberTitulos.mock.calls[0][0];
    expect(arg.recebimento.valorCentavos).toBe(28166);
    expect(arg).toMatchObject({ cobrarAcrescimo: true, config: expect.objectContaining({ multaPercent: 2, jurosMesPercent: 1 }) });
    expect(corpo()).toContain('Multa e juros');
    expect(corpo()).toContain('R$ 7,76');
  });

  it('desligar a chave pede o motivo, com atalhos, e tira o acréscimo do total', async () => {
    await receber();
    await clicar(campo('Cobrar multa e juros'));
    expect(campo('Valor a receber').value).toBe('273,90');
    await forma('Pix ou depósito');
    expect(status()).toBe('Escreva por que não cobrar a multa e os juros.');
    await clicar(botao('Primeira vez'));
    expect(campo('Por que não cobrar?').value).toBe('Primeira vez');
    expect(status()).toBe('Pronto para receber.');
    await clicar(botao('Receber agora'));
    expect(receberTitulos.mock.calls[0][0]).toMatchObject({ cobrarAcrescimo: false, motivoDispensa: 'Primeira vez' });
    expect(receberTitulos.mock.calls[0][0].recebimento.valorCentavos).toBe(27390);
  });

  it('o valor que não cobre o acréscimo é recusado', async () => {
    await receber();
    await digitar(campo('Valor a receber'), '5,00');
    expect(corpo()).toContain('O valor não cobre a multa e os juros.');
  });

  it('sem multa e juros configurados, fica o aviso de hoje e não há bloco', async () => {
    await receber(undefined);
    expect(bloco()).toBe(null);
    expect(corpo()).toContain('sem juros nem multa por atraso');
    expect(campo('Valor a receber').value).toBe('273,90');
  });
});

describe('Ver recebimento: multa, juros e dispensa', () => {
  const pago = (recebimento) => ({ ...T3, status: 'pago', recebimento: { forma: 'Pix', data: '2026-11-30', porNome: 'Bia', valorCentavos: 27390, ...recebimento } });
  const ver = (titulo) => montar(h(VerRecebimentoModal, { db: {}, lead, appUser: { id: 'c1', name: 'Bia' }, titulo, titulos: [titulo], contrato: { planName: 'Clube+ Flow' }, onClose: vi.fn(), onDone: vi.fn() }));

  it('mostra a multa, os juros e o total recebido', async () => {
    await ver(pago({ multaCentavos: 548, jurosCentavos: 228, acrescimoDispensado: null }));
    expect(corpo()).toContain('Multa');
    expect(corpo()).toContain('R$ 5,48');
    expect(corpo()).toContain('Total recebido');
    expect(corpo()).toContain('R$ 281,66');
  });

  it('mostra a dispensa com o motivo e o valor', async () => {
    await ver(pago({ multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: { motivo: 'Primeira vez', multaCentavos: 548, jurosCentavos: 228 } }));
    expect(corpo()).toContain('Dispensados: Primeira vez (R$ 7,76)');
    expect(corpo()).not.toContain('Total recebido');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/receberAcrescimo.behavior.test.js`
Expected: FAIL (não existe o bloco `[data-slot="acrescimo"]`).

- [ ] **Step 3: Implemente no Receber** (`src/modals/ReceberTitulosModal.jsx`)

1. Imports. Troque a linha `import { BANDEIRAS, cpfFinal, cpfValido, distribuirRecebimento, lerReais, maskCpf, maskReais } from '../lib/financeiro/recebimento.js';` por:

```js
import { BANDEIRAS, cpfFinal, cpfValido, lerReais, maskCpf, maskReais } from '../lib/financeiro/recebimento.js';
import { acrescimosDosTitulos, distribuirComAcrescimo, FALTA_MOTIVO, MOTIVOS_DISPENSA, MOTIVO_DISPENSA_MAX, rotuloDaMulta, rotuloDosJuros } from '../lib/financeiro/acrescimo.js';
import { cobraAcrescimo, configFinanceiro } from '../lib/financeiro/config.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
```

2. Logo depois de `const toast = useToast();`, acrescente:

```js
  // Multa e juros (Financeiro C): a configuração chega pelo contexto. Fora do
  // Provider é null, e o Receber fica como antes.
  const cfg = configFinanceiro(useGeneralConfig()?.financeiro);
```

3. Logo depois de `const [fim, setFim] = useState(null);`, acrescente:

```js
  const [cobrar, setCobrar] = useState(true);
  const [motivoAcr, setMotivoAcr] = useState('');
```

e, no objeto `ids` (a linha com `const ids = { valor: useId(), ... }`), acrescente no fim, antes do `}`: `, cobrar: useId(), motivoAcr: useId()`.

4. Troque as linhas:

```js
  const valorTexto = valorDigitado ?? (somaCentavos > 0 ? maskReais(String(somaCentavos)) : '');
  const recebidoCentavos = lerReais(valorTexto);
  const dist = distribuirRecebimento(marcados, recebidoCentavos);
```

por:

```js
  // O acréscimo é pago primeiro e por inteiro (distribuirComAcrescimo).
  const acr = acrescimosDosTitulos(marcados, { hoje, config: cfg });
  const acrCobrado = cobrar ? acr.totalCentavos : 0;
  const devidoCentavos = somaCentavos + acrCobrado;
  const valorTexto = valorDigitado ?? (devidoCentavos > 0 ? maskReais(String(devidoCentavos)) : '');
  const recebidoCentavos = lerReais(valorTexto);
  const dist = distribuirComAcrescimo(marcados, recebidoCentavos, cobrar ? acr.porId : {});
  const dispensando = !cobrar && acr.totalCentavos > 0;
```

5. No bloco do `falta`, logo antes de `else if (dist.problema) falta = dist.problema;`, acrescente:

```js
  else if (dispensando && !motivoAcr.trim()) falta = FALTA_MOTIVO;
```

6. Em `confirmar`, troque `await receberTitulos({ db, lead, appUser, titulos: marcados, recebimento });` por:

```js
      await receberTitulos({
        db, lead, appUser, titulos: marcados, recebimento,
        config: cfg, cobrarAcrescimo: cobrar, motivoDispensa: dispensando ? motivoAcr.trim() : '', agora: agora || new Date(),
      });
```

e, no `setFim({ ... })`, acrescente depois de `data,`:

```js
        acrescimoCentavos: acrCobrado,
        dispensa: dispensando ? motivoAcr.trim() : null,
```

7. Troque o aviso:

```jsx
                {vencidos.length > 0 && (
                  <div className={cn(AVISO, 'recebe-entra mt-3')}>Há título vencido na seleção. O sistema recebe o valor do título, sem juros nem multa por atraso.</div>
                )}
```

por:

```jsx
                {vencidos.length > 0 && !cobraAcrescimo(cfg) && (
                  <div className={cn(AVISO, 'recebe-entra mt-3')}>Há título vencido na seleção. O sistema recebe o valor do título, sem juros nem multa por atraso.</div>
                )}
                {acr.totalCentavos > 0 && (
                  <div data-slot="acrescimo" className="recebe-entra mt-3 rounded-xl border border-border p-3">
                    {cobrar && (
                      <div className="flex flex-col gap-1 text-[13.5px]">
                        {acr.multaCentavos > 0 && (
                          <div className="flex justify-between gap-3"><span className="text-orange-800 dark:text-orange-300">{rotuloDaMulta(cfg)}</span><b className="num font-semibold">{brl(acr.multaCentavos)}</b></div>
                        )}
                        {acr.jurosCentavos > 0 && (
                          <div className="flex justify-between gap-3"><span className="text-orange-800 dark:text-orange-300">{rotuloDosJuros(cfg, acr)}</span><b className="num font-semibold">{brl(acr.jurosCentavos)}</b></div>
                        )}
                      </div>
                    )}
                    <div className={cn('flex items-center justify-between gap-3', cobrar && 'mt-2.5 border-t border-border pt-2.5')}>
                      <label htmlFor={ids.cobrar} className="text-[14px] font-semibold">Cobrar multa e juros</label>
                      <Switch id={ids.cobrar} checked={cobrar} onCheckedChange={(ligado) => { setErro(''); setCobrar(ligado); if (ligado) setMotivoAcr(''); }} />
                    </div>
                    {!cobrar && (
                      <div className="recebe-entra mt-2.5">
                        <label htmlFor={ids.motivoAcr} className={LABEL}>Por que não cobrar?</label>
                        <input id={ids.motivoAcr} autoComplete="off" maxLength={MOTIVO_DISPENSA_MAX} value={motivoAcr} onChange={(e) => mudar(setMotivoAcr)(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {MOTIVOS_DISPENSA.map((m) => (
                            <button
                              key={m}
                              type="button"
                              aria-pressed={motivoAcr === m}
                              onClick={() => mudar(setMotivoAcr)(m)}
                              className={cn('h-7 rounded-full border px-3 text-[12.5px] outline-none transition focus-visible:anel-foco', motivoAcr === m ? ESCOLHA_ON : ESCOLHA_OFF)}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
```

8. No `hint` do campo "Valor a receber", troque `recebidoCentavos < somaCentavos ? \`Faltam ${brl(somaCentavos - recebidoCentavos)} dos marcados.\`` por `recebidoCentavos < devidoCentavos ? \`Faltam ${brl(devidoCentavos - recebidoCentavos)} dos marcados.\``.

9. No `Resumo`, no array `detalhes`, logo depois da linha `['Valor recebido', brl(fim.valorCentavos)],`, acrescente:

```js
    ...(fim.acrescimoCentavos > 0 ? [['Multa e juros', `${brl(fim.acrescimoCentavos)}, já no valor recebido`]] : []),
    ...(fim.dispensa ? [['Multa e juros', `Dispensados: ${fim.dispensa}`]] : []),
```

- [ ] **Step 4: Implemente no Ver recebimento** (`src/modals/VerRecebimentoModal.jsx`)

1. Troque `import { restanteDe, tituloLegivel } from '../lib/financeiro/titulos.js';` por `import { restanteDe, tituloLegivel, totalRecebidoCentavos } from '../lib/financeiro/titulos.js';`.
2. Logo depois de `const r = titulo?.recebimento || {};`, acrescente:

```js
  const acrescimo = (Number(r.multaCentavos) || 0) + (Number(r.jurosCentavos) || 0);
  const dispensa = r.acrescimoDispensado || null;
```

3. Logo depois do `</Linha>` de "Valor recebido", acrescente:

```jsx
        {r.multaCentavos > 0 && <Linha rotulo="Multa">{brl(r.multaCentavos)}</Linha>}
        {r.jurosCentavos > 0 && <Linha rotulo="Juros">{brl(r.jurosCentavos)}</Linha>}
        {acrescimo > 0 && <Linha rotulo="Total recebido">{brl(totalRecebidoCentavos(r))}</Linha>}
        {dispensa && (
          <Linha rotulo="Multa e juros">Dispensados: {dispensa.motivo} ({brl((Number(dispensa.multaCentavos) || 0) + (Number(dispensa.jurosCentavos) || 0))})</Linha>
        )}
```

- [ ] **Step 5: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/receberAcrescimo.behavior.test.js src/lib/__tests__/receberTitulos.behavior.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js src/lib/__tests__/cobrancaJanelas.behavior.test.js src/lib/__tests__/pagamentoVenda.behavior.test.js`
Expected: PASS. O `receberTitulos.behavior.test.js` monta o modal fora do Provider, então nada muda para ele.

- [ ] **Step 6: Lint**

Run: `node_modules/.bin/eslint src/modals/ReceberTitulosModal.jsx src/modals/VerRecebimentoModal.jsx src/lib/financeiro/acrescimo.js`
Expected: sem erro.

- [ ] **Step 7: Commit**

```bash
git add src/modals/ReceberTitulosModal.jsx src/modals/VerRecebimentoModal.jsx src/lib/__tests__/receberAcrescimo.behavior.test.js
git commit -m "feat: o Receber cobra multa e juros com a chave para dispensar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: documentação e verificação

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Atualize o CLAUDE.md**

Na seção "## Financeiro do cliente", logo antes da linha `## Financeiro da academia (tela)`, acrescente:

```markdown
- **Multa e juros (Financeiro C, PR 1;** spec `docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md`, Parte 1; plano `docs/superpowers/plans/2026-12-01-financeiro-c-01-multa-e-juros.md`).
  - **Configuração:** `stronix_config/financeiro` (`CONFIG_FINANCEIRO_ID`), na regra geral de `stronix_config` (todo membro lê, só o gestor grava, sem trava de chave). Configurações → Administrativo → Financeiro (`/configuracoes/financeiro`, `FinanceiroSection`, só com o Stronix 2.0): multa (0 a 20%), juros ao mês (0 a 10%) e tolerância (0 a 30 dias), até duas casas, cada campo gravado ao sair dele (`gravarConfigFinanceiro`, com `merge`). A leitura, a validação e o que se grava moram em `src/lib/financeiro/config.js`, puro. O App assina o documento só com o módulo e o entrega no `GeneralConfigContext` como `financeiro` (com `pronta` e `erro`); fora do Provider é `null`, e o `configFinanceiro` devolve a configuração vazia.
  - **A conta** (`src/lib/financeiro/acrescimo.js`, puro): os dias de calendário entre o vencimento e hoje (Brasília); dentro da tolerância, nada; passou, conta desde o vencimento. Multa `round(valor × % / 100)` uma vez; juros simples `round(valor × % × dias / 3000)`. Base: o valor da parcela em aberto (no restante, o valor do restante).
  - **No Receber:** o bloco `[data-slot="acrescimo"]` aparece com parcela vencida e acréscimo maior que zero, com a multa, os juros e a chave "Cobrar multa e juros" (ligada). O valor a receber já vem com o acréscimo. Desligar pede o motivo ("Por que não cobrar?", com os atalhos de `MOTIVOS_DISPENSA`), e sem motivo o rodapé trava. O acréscimo é pago primeiro e por inteiro (`distribuirComAcrescimo`): valor até o acréscimo é recusado, o restante do parcial nasce sem acréscimo, e parcela com acréscimo que não recebe nada é recusada (decisão do plano). O aviso "sem juros nem multa" só aparece quando a academia não cobra acréscimo.
  - **A gravação:** o `receberTitulos` recebe `config`, `cobrarAcrescimo`, `motivoDispensa` e `agora`, refaz a conta com os títulos lidos e grava em todo recebimento `multaCentavos`, `jurosCentavos` e `acrescimoDispensado` (`null` ou `{ motivo, multaCentavos, jurosCentavos }`, com as duas de cima em zero). O `valorCentavos` continua sendo só a parte da parcela. A regra (`tituloRecebido()`) confere os tipos e a dispensa, não a conta.
  - **O total que entrou** é `totalRecebidoCentavos(recebimento)` (`titulos.js`), a única soma: Receita (`medir.js`), caixa do dia, "Entrou hoje", o pago da ficha e o Ver recebimento. A comissão por recebimento fica só com o `valorCentavos`.
  - **Linha do tempo:** "…, com multa e juros de R$ 3,10." ou ". Multa e juros dispensados: <motivo>." (`textoDoRecebimento`).
  - **Testes:** `financeiroConfig.test.js`, `financeiroConfigWrites.test.js`, `acrescimo.test.js`, `titulosWrites.test.js`, `titulosRules.test.js`, `medir.test.js`, `comissoesCalcular.test.js`, `cobranca.test.js` e, em jsdom, `financeiroSection.behavior.test.js` e `receberAcrescimo.behavior.test.js`.
```

- [ ] **Step 2: Rode tudo**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: multa e juros do Financeiro C no CLAUDE.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Antes do merge (quem coordena, não o subagente)

1. Trazer a `origin/main` para o branch e rodar os testes de novo.
2. Com o OK do Johnny, publicar a regra (a função `tituloRecebido()` mudou) e anotar o ruleset novo e o anterior. Sem a regra publicada, todo recebimento cai em permission-denied, porque o app passa a gravar as três chaves novas.
3. Só então pedir o merge.
