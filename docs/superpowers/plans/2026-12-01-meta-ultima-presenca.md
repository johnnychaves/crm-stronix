# Última presença na Meta diária — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Meta diária mostra a última presença e as vezes nos últimos 30 dias de cada pessoa, numa faixa no bloco Agora (consultor e professor) e num selo na fila "Depois".

**Architecture:** A transação da catraca (`api/_catraca.js`) passa a gravar no lead um resumo `presenca { ultimoDia, ultimaHora, dias }`, montado por uma função pura (`mesclarResumo`). A tela lê esse campo do lead que já tem, por uma conta pura (`resumoDaPresenca`), sem leitura nova. Um script preenche o resumo de quem já tem presença.

**Tech Stack:** React 19, Tailwind v4, Vitest (jsdom nos testes de tela), Firebase Admin nas funções `api/`.

**Spec:** `docs/superpowers/specs/2026-12-01-meta-ultima-presenca-design.md`. **Mockup:** `docs/superpowers/specs/mockups/2026-12-01-meta-ultima-presenca.html` (variação B no Agora e B na fila).

**Regras do repositório:** leia o `CLAUDE.md` (seções "Catraca" e "A Meta diária é a tela do Foco agora"). Dia é texto `AAAA-MM-DD` do calendário de Brasília (`src/lib/faltosos/dias.js`). Nada de nome de aluno em log. Commit em português, formato `tipo: descrição`, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Rode os testes com `npx vitest run <arquivo>`.

---

## Mapa de arquivos

- Modify `api/_catracaPresenca.js` — `mesclarResumo` e `resumoDosDocs` (puras).
- Modify `api/_catraca.js` — a transação grava o resumo no lead.
- Create `src/lib/presencaResumo.js` — `resumoDaPresenca`, a conta da tela.
- Create `src/components/dailygoal/PresencaFaixa.jsx` — a faixa e o selo.
- Modify `src/components/dailygoal/foco/AgoraCard.jsx`, `src/components/dailygoal/professor/AgoraFalta.jsx`, `src/components/dailygoal/foco/FocoParts.jsx`, `src/components/dailygoal/foco/MetaFocoScreen.jsx`.
- Create `scripts/backfill-presenca-resumo.js`.
- Tests: `api/__tests__/catracaPresenca.test.js`, `api/__tests__/catracaRoute.test.js`, `src/lib/__tests__/presencaResumo.test.js`, `src/lib/__tests__/presencaFaixa.behavior.test.js`.
- Modify `CLAUDE.md`.

---

### Task 1: A mescla do resumo

**Files:**
- Modify: `api/_catracaPresenca.js`
- Test: `api/__tests__/catracaPresenca.test.js`

- [ ] **Step 1: Escreva os testes que falham**

No fim de `api/__tests__/catracaPresenca.test.js`, acrescente `mesclarResumo` e `resumoDosDocs` ao import da linha 2 e:

```js
describe('mesclarResumo', () => {
  const pas = (dia, hora = '07:00') => ({ dia, hora });

  it('sem resumo, nasce do dia da passagem', () => {
    expect(mesclarResumo(null, [pas('2026-11-29', '07:04')])).toEqual({
      resumo: { ultimoDia: '2026-11-29', ultimaHora: '07:04', dias: ['2026-11-29'] }, mudou: true,
    });
  });

  it('dia novo vira o último e entra na lista', () => {
    const atual = { ultimoDia: '2026-11-29', ultimaHora: '07:04', dias: ['2026-11-29'] };
    expect(mesclarResumo(atual, [pas('2026-11-30', '18:40')]).resumo)
      .toEqual({ ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-29', '2026-11-30'] });
  });

  it('hora mais cedo no último dia troca a hora; mais tarde não muda nada', () => {
    const atual = { ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-30'] };
    expect(mesclarResumo(atual, [pas('2026-11-30', '06:10')]).resumo.ultimaHora).toBe('06:10');
    expect(mesclarResumo(atual, [pas('2026-11-30', '20:00')])).toEqual({ resumo: atual, mudou: false });
  });

  it('dia velho entra na lista sem trocar o último dia', () => {
    const atual = { ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-30'] };
    expect(mesclarResumo(atual, [pas('2026-11-20')]).resumo)
      .toEqual({ ultimoDia: '2026-11-30', ultimaHora: '18:40', dias: ['2026-11-20', '2026-11-30'] });
  });

  it('corta os dias com mais de 34 dias antes do último', () => {
    const atual = { ultimoDia: '2026-11-01', ultimaHora: '07:00', dias: ['2026-10-01', '2026-11-01'] };
    expect(mesclarResumo(atual, [pas('2026-12-05')]).resumo.dias).toEqual(['2026-11-01', '2026-12-05']);
    expect(mesclarResumo(null, [pas('2026-12-05'), pas('2026-10-31')]).resumo.dias).toEqual(['2026-12-05']);
  });

  it('reenviar as mesmas passagens não muda', () => {
    const { resumo } = mesclarResumo(null, [pas('2026-11-29'), pas('2026-11-30')]);
    expect(mesclarResumo(resumo, [pas('2026-11-29'), pas('2026-11-30')]).mudou).toBe(false);
  });

  it('resumo quebrado é tratado como ausente', () => {
    expect(mesclarResumo({ ultimoDia: 'x', dias: 'y' }, [pas('2026-11-29')]).resumo)
      .toEqual({ ultimoDia: '2026-11-29', ultimaHora: '07:00', dias: ['2026-11-29'] });
  });
});

describe('resumoDosDocs', () => {
  it('junta os dias de vários meses, com a hora menor de cada dia', () => {
    const docs = [
      { dias: { '2026-11-29': { hora: '09:00' }, '2026-11-30': { hora: '18:40' } } },
      { dias: { '2026-12-01': { hora: '07:10' } } },
    ];
    expect(resumoDosDocs(docs)).toEqual({ ultimoDia: '2026-12-01', ultimaHora: '07:10', dias: ['2026-11-29', '2026-11-30', '2026-12-01'] });
  });

  it('sem dia válido, devolve null', () => {
    expect(resumoDosDocs([{ dias: {} }, { dias: { lixo: { hora: '07:00' } } }])).toBeNull();
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run api/__tests__/catracaPresenca.test.js`
Expected: FAIL, `mesclarResumo is not a function`.

- [ ] **Step 3: Implemente**

Em `api/_catracaPresenca.js`, acrescente depois de `mesclarDia` (o `menorHora`, o `HORA_RE`, o `diaValido` e o `somarDias` já existem no arquivo):

```js
// O resumo da presença gravado no lead, que a Meta diária lê sem consultar
// stronix_presencas (spec 2026-12-01-meta-ultima-presenca). `dias` guarda os
// dias dentro de 35 dias contados para trás do último (o próprio dia e os 34
// anteriores), para a conta dos 30 dias ter folga sem o campo crescer.
export const JANELA_DO_RESUMO = 35;
const horaOk = (h) => (typeof h === 'string' && HORA_RE.test(h) ? h : null);

function lerResumo(r) {
  if (!r || !diaValido(r.ultimoDia) || !Array.isArray(r.dias)) return null;
  return { ultimoDia: r.ultimoDia, ultimaHora: horaOk(r.ultimaHora), dias: r.dias.filter(diaValido) };
}

// Junta as passagens ({ dia, hora }) ao resumo atual. Devolve { resumo, mudou }.
export function mesclarResumo(atual, passagens) {
  const antes = lerResumo(atual);
  const dias = new Set(antes?.dias || []);
  let ultimoDia = antes?.ultimoDia || null;
  let ultimaHora = antes?.ultimaHora || null;
  for (const p of passagens || []) {
    if (!diaValido(p?.dia)) continue;
    dias.add(p.dia);
    if (!ultimoDia || p.dia > ultimoDia) { ultimoDia = p.dia; ultimaHora = horaOk(p.hora); }
    else if (p.dia === ultimoDia) ultimaHora = menorHora(ultimaHora, horaOk(p.hora));
  }
  if (!ultimoDia) return { resumo: null, mudou: false };
  const corte = somarDias(ultimoDia, -(JANELA_DO_RESUMO - 1));
  const resumo = { ultimoDia, ultimaHora, dias: [...dias].filter((d) => d >= corte && d <= ultimoDia).sort() };
  const mudou = !antes || antes.ultimoDia !== resumo.ultimoDia || antes.ultimaHora !== resumo.ultimaHora
    || JSON.stringify([...antes.dias].sort()) !== JSON.stringify(resumo.dias);
  return { resumo: mudou ? resumo : atual, mudou };
}

// O resumo a partir dos documentos de stronix_presencas de um lead (o script de
// preenchimento). Usa todos os dias, de qualquer origem.
export function resumoDosDocs(docs) {
  const passagens = [];
  for (const d of docs || []) {
    for (const [dia, v] of Object.entries(d?.dias || {})) if (diaValido(dia)) passagens.push({ dia, hora: v?.hora });
  }
  return mesclarResumo(null, passagens).resumo;
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run api/__tests__/catracaPresenca.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/_catracaPresenca.js api/__tests__/catracaPresenca.test.js
git commit -m "feat: resumo da presença para a Meta diária"
```

---

### Task 2: A catraca grava o resumo no lead

**Files:**
- Modify: `api/_catraca.js` (função `gravarPassagensDoAluno`, perto da linha 171)
- Test: `api/__tests__/catracaRoute.test.js` (bloco `describe('catraca-presencas')`, perto da linha 264)

- [ ] **Step 1: Escreva os testes que falham**

Antes, abra `api/__tests__/_catracaBanco.js` e veja se o banco falso conta as gravações por caminho e se o `tx.update` existe. Se faltar, acrescente ao banco falso (com teste em `catracaBanco.test.js`) um `update` na transação que funde os campos e recusa documento inexistente, e um contador `gravacoesEm(caminho)`.

Dentro de `describe('catraca-presencas', …)`, acrescente:

```js
  const lead = () => ctx.banco.ler(A('stronix_leads', 'l1'));

  it('grava o resumo da presença no lead junto com o dia', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-11-28', hora: '18:40' }), passagem()] });
    expect(lead().presenca).toEqual({ ultimoDia: '2026-11-29', ultimaHora: '07:04', dias: ['2026-11-28', '2026-11-29'] });
    expect(lead().name).toBe('Ana Teste');
  });

  it('passagem que não muda o resumo não regrava o lead', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem()] });
    const antes = ctx.banco.gravacoesEm(A('stronix_leads', 'l1'));
    await chamar('catraca-presencas', { passagens: [passagem({ hora: '09:00' })] });
    expect(lead().presenca.ultimaHora).toBe('07:04');
    expect(ctx.banco.gravacoesEm(A('stronix_leads', 'l1'))).toBe(antes);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js -t "resumo"`
Expected: FAIL, `lead().presenca` é `undefined`.

- [ ] **Step 3: Implemente**

Em `api/_catraca.js`, acrescente `mesclarResumo` ao import de `./_catracaPresenca.js`. Em `gravarPassagensDoAluno`, logo depois da linha `meses.forEach((m, i) => { if (mudados.has(m)) tx.set(presencaRefs[i], docs.get(m), { merge: true }); });`, acrescente:

```js
    // O resumo que a Meta diária lê no lead (última presença e os dias das
    // últimas semanas). Só grava quando muda: no máximo uma vez por aluno por dia.
    const resumo = mesclarResumo(leadSnap.data().presenca, passagens);
    if (resumo.mudou) tx.update(leadRef, { presenca: resumo.resumo });
```

Isso fica antes do `planejarVolta`, e todas as leituras da transação já aconteceram.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js api/__tests__/catracaBanco.test.js`
Expected: PASS (os testes antigos também).

- [ ] **Step 5: Commit**

```bash
git add api/_catraca.js api/__tests__/catracaRoute.test.js api/__tests__/_catracaBanco.js api/__tests__/catracaBanco.test.js
git commit -m "feat: a catraca grava a última presença no lead"
```

---

### Task 3: A conta da tela

**Files:**
- Create: `src/lib/presencaResumo.js`
- Test: `src/lib/__tests__/presencaResumo.test.js`

- [ ] **Step 1: Escreva os testes que falham**

```js
import { describe, it, expect, beforeAll } from 'vitest';

let resumoDaPresenca;
beforeAll(async () => {
  process.env.TZ = 'UTC';
  ({ resumoDaPresenca } = await import('../presencaResumo.js'));
});

const lead = (ultimoDia, ultimaHora, dias) => ({ presenca: { ultimoDia, ultimaHora, dias } });
const HOJE = '2026-11-27';

describe('resumoDaPresenca', () => {
  it('sem presença, devolve null', () => {
    expect(resumoDaPresenca({}, HOJE)).toBeNull();
    expect(resumoDaPresenca({ presenca: { ultimoDia: 'x' } }, HOJE)).toBeNull();
  });

  it('veio hoje', () => {
    const r = resumoDaPresenca(lead('2026-11-27', '09:58', ['2026-11-27']), HOJE);
    expect(r).toMatchObject({ diasSemVir: 0, longo: 'Hoje às 09:58', curto: 'veio hoje', vezes30: 1, vezesTexto: '1 vez', tom: 'ok' });
    expect(r.marcas).toHaveLength(30);
    expect(r.marcas[29]).toBe(true);
  });

  it('ontem, há poucos dias e há muitos dias', () => {
    expect(resumoDaPresenca(lead('2026-11-26', '18:40', ['2026-11-26']), HOJE)).toMatchObject({ longo: 'Ontem às 18:40', curto: 'veio ontem', tom: 'ok' });
    expect(resumoDaPresenca(lead('2026-11-20', '07:00', ['2026-11-20']), HOJE)).toMatchObject({ curto: 'veio há 7 dias', tom: 'ok' });
    expect(resumoDaPresenca(lead('2026-11-15', '07:10', ['2026-11-15']), HOJE)).toMatchObject({ longo: 'Há 12 dias, em 15/11 às 07:10', curto: 'não vem há 12 dias', tom: 'warn' });
    expect(resumoDaPresenca(lead('2026-11-01', '19:05', ['2026-11-01']), HOJE)).toMatchObject({ curto: 'não vem há 26 dias', tom: 'late', vezes30: 0, vezesTexto: '0 vezes' });
  });

  it('põe o ano quando é outro e conta os 30 dias na virada do ano', () => {
    const r = resumoDaPresenca(lead('2026-12-20', '07:00', ['2026-12-20', '2026-12-30']), '2027-01-05');
    expect(r.longo).toBe('Há 16 dias, em 20/12/2026 às 07:00');
    expect(r.vezes30).toBe(2);
  });

  it('sem hora, não escreve "às"', () => {
    expect(resumoDaPresenca(lead('2026-11-26', null, ['2026-11-26']), HOJE).longo).toBe('Ontem');
  });

  it('dia no futuro conta como hoje', () => {
    expect(resumoDaPresenca(lead('2026-11-28', '07:00', ['2026-11-28']), HOJE)).toMatchObject({ diasSemVir: 0, curto: 'veio hoje' });
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/presencaResumo.test.js`
Expected: FAIL, o módulo não existe.

- [ ] **Step 3: Implemente**

Confira em `src/lib/faltosos/dias.js` a ordem do `diasEntre(a, b)` (o teste "há 12 dias" mostra se está certa) e crie `src/lib/presencaResumo.js`:

```js
// A última presença e os 30 dias de presença de uma pessoa, a partir do resumo
// que a catraca grava no lead (lead.presenca). Puro: a Meta diária e, depois, o
// risco de abandono leem daqui. Spec 2026-12-01-meta-ultima-presenca.
import { diaValido, diasEntre, ddmm, ddmmaaaa, somarDias } from './faltosos/dias.js';

// ok até 7 dias, warn de 8 a 14, late de 15 em diante.
const tomDe = (dias) => (dias <= 7 ? 'ok' : dias <= 14 ? 'warn' : 'late');

export function resumoDaPresenca(lead, hojeDia) {
  const p = lead?.presenca;
  if (!p || !diaValido(p.ultimoDia) || !diaValido(hojeDia)) return null;
  const diasSemVir = Math.max(0, diasEntre(p.ultimoDia, hojeDia));
  const hora = typeof p.ultimaHora === 'string' && p.ultimaHora ? ` às ${p.ultimaHora}` : '';
  const data = p.ultimoDia.slice(0, 4) === hojeDia.slice(0, 4) ? ddmm(p.ultimoDia) : ddmmaaaa(p.ultimoDia);
  const longo = diasSemVir === 0 ? `Hoje${hora}` : diasSemVir === 1 ? `Ontem${hora}` : `Há ${diasSemVir} dias, em ${data}${hora}`;
  const curto = diasSemVir === 0 ? 'veio hoje' : diasSemVir === 1 ? 'veio ontem'
    : diasSemVir <= 7 ? `veio há ${diasSemVir} dias` : `não vem há ${diasSemVir} dias`;
  const dias = new Set((Array.isArray(p.dias) ? p.dias : []).filter(diaValido));
  const marcas = Array.from({ length: 30 }, (_, i) => dias.has(somarDias(hojeDia, i - 29)));
  const vezes30 = marcas.filter(Boolean).length;
  return { diasSemVir, longo, curto, vezes30, vezesTexto: `${vezes30} ${vezes30 === 1 ? 'vez' : 'vezes'}`, marcas, tom: tomDe(diasSemVir) };
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/presencaResumo.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/presencaResumo.js src/lib/__tests__/presencaResumo.test.js
git commit -m "feat: conta da última presença para a Meta diária"
```

---

### Task 4: A faixa no bloco Agora (consultor e professor)

**Files:**
- Create: `src/components/dailygoal/PresencaFaixa.jsx`
- Modify: `src/components/dailygoal/foco/AgoraCard.jsx` (depois do bloco `{note && (…)}`, dentro da coluna do nome)
- Modify: `src/components/dailygoal/professor/AgoraFalta.jsx` (depois do parágrafo do contato, perto da linha 47)
- Test: `src/lib/__tests__/presencaFaixa.behavior.test.js`

- [ ] **Step 1: Escreva o teste que falha**

Confira antes como os outros testes `.behavior` montam componentes (`src/lib/__tests__/presencasFicha.behavior.test.js`): se usam `@testing-library/react` ou `createRoot` com `act`. Use o mesmo. Com `createRoot`:

```js
// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { readFileSync } from 'node:fs';
import { PresencaFaixa, PresencaSelo } from '../../components/dailygoal/PresencaFaixa.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let raiz, alvo;
const montar = (el) => { alvo = document.createElement('div'); document.body.append(alvo); raiz = createRoot(alvo); act(() => raiz.render(el)); return alvo; };
afterEach(() => { act(() => raiz?.unmount()); alvo?.remove(); });

const HOJE = '2026-11-27';
const lead = { presenca: { ultimoDia: '2026-11-26', ultimaHora: '18:40', dias: ['2026-11-20', '2026-11-26'] } };

describe('PresencaFaixa', () => {
  it('mostra a última presença e as vezes nos 30 dias, com os tracinhos escondidos do leitor', () => {
    const el = montar(createElement(PresencaFaixa, { lead, hojeDia: HOJE }));
    expect(el.textContent).toContain('Última presença Ontem às 18:40');
    expect(el.textContent).toContain('2 vezes nos últimos 30 dias');
    const tracos = el.querySelector('[data-slot="presenca-tracos"]');
    expect(tracos.getAttribute('aria-hidden')).toBe('true');
    expect(tracos.children).toHaveLength(30);
  });

  it('diz "no freepass" quando pedido', () => {
    const el = montar(createElement(PresencaFaixa, { lead, hojeDia: HOJE, freepass: true }));
    expect(el.textContent).toContain('nos últimos 30 dias, no freepass');
  });

  it('sem presença, não desenha nada', () => {
    expect(montar(createElement(PresencaFaixa, { lead: {}, hojeDia: HOJE })).innerHTML).toBe('');
  });
});

describe('PresencaSelo', () => {
  it('mostra o texto curto, nunca só a cor', () => {
    expect(montar(createElement(PresencaSelo, { lead, hojeDia: HOJE })).textContent).toContain('veio ontem');
  });

  it('sem presença, não desenha nada', () => {
    expect(montar(createElement(PresencaSelo, { lead: {}, hojeDia: HOJE })).innerHTML).toBe('');
  });
});

describe('ligação', () => {
  it('o AgoraCard e o AgoraFalta mostram a faixa', () => {
    for (const f of ['src/components/dailygoal/foco/AgoraCard.jsx', 'src/components/dailygoal/professor/AgoraFalta.jsx']) {
      expect(readFileSync(f, 'utf8')).toMatch(/<PresencaFaixa /);
    }
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/presencaFaixa.behavior.test.js`
Expected: FAIL, o componente não existe.

- [ ] **Step 3: Implemente o componente**

```jsx
import { cn } from '@/lib/utils';
import { resumoDaPresenca } from '../../lib/presencaResumo.js';

// Cores do texto por tom, com 4,5:1 nos dois temas (as mesmas da Meta).
const TOM_TEXTO = {
  ok: 'text-emerald-700 dark:text-emerald-300',
  warn: 'text-amber-700 dark:text-amber-300',
  late: 'text-rose-700 dark:text-rose-300',
};
const TOM_SELO = { ok: 'bg-emerald-500/10', warn: 'bg-amber-500/15', late: 'bg-rose-500/10' };

// A faixa do bloco Agora: "Última presença Ontem às 18:40 · 11 vezes nos
// últimos 30 dias" e os 30 tracinhos (mockup B, 01/12/2026).
export function PresencaFaixa({ lead, hojeDia, freepass = false, className }) {
  const r = resumoDaPresenca(lead, hojeDia);
  if (!r) return null;
  return (
    <div className={cn('mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-xl bg-muted px-3.5 py-2.5 text-[13.5px] text-slate-700 dark:text-slate-200', className)}>
      <span>Última presença <b className={cn('num font-bold', TOM_TEXTO[r.tom])}>{r.longo}</b></span>
      <span aria-hidden="true">·</span>
      <span><b className="num font-bold text-foreground">{r.vezesTexto}</b> nos últimos 30 dias{freepass ? ', no freepass' : ''}</span>
      <span data-slot="presenca-tracos" aria-hidden="true" className="ml-auto flex items-end gap-0.5 max-[560px]:ml-0 max-[560px]:basis-full">
        {r.marcas.map((veio, i) => (
          <i key={i} className={cn('h-3.5 w-[5px] rounded-sm', veio ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-white/10', i === 29 && 'ring-1 ring-inset ring-brand-600')} />
        ))}
      </span>
    </div>
  );
}

// O selo da fila "Depois": "● veio ontem", sempre com texto.
export function PresencaSelo({ lead, hojeDia }) {
  const r = resumoDaPresenca(lead, hojeDia);
  if (!r) return null;
  return (
    <span className={cn('inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold', TOM_TEXTO[r.tom], TOM_SELO[r.tom])}>
      <span aria-hidden="true">●</span>{r.curto}
    </span>
  );
}
```

O "Última presença " tem um espaço antes do `<b>` para o texto lido ficar "Última presença Ontem às 18:40".

- [ ] **Step 4: Ligue no AgoraCard e no AgoraFalta**

Em `AgoraCard.jsx`, importe `PresencaFaixa` (de `../PresencaFaixa.jsx`), `hojeEmBrasilia` (de `../../../lib/faltosos/dias.js`), `visitorOf` (de `../../../lib/visitante.js`) e `isClientLead` (de `../../../lib/leads.js`; confira se já não estão importados). Logo depois do bloco `{note && (…)}`, ainda dentro da `div.min-w-0`, acrescente:

```jsx
          <PresencaFaixa lead={lead} hojeDia={hojeEmBrasilia(now)} freepass={!isClientLead(lead) && Boolean(visitorOf(lead, now))} />
```

Em `AgoraFalta.jsx`, importe `PresencaFaixa` (de `../PresencaFaixa.jsx`) e, logo depois do parágrafo `<p className="mt-3 mb-4 flex …">…</p>` do contato, acrescente:

```jsx
          {lead && <PresencaFaixa lead={lead} hojeDia={hojeDia} className="mb-4 mt-0" />}
```

(`hojeDia` já é prop do `AgoraFalta`.)

- [ ] **Step 5: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/presencaFaixa.behavior.test.js src/lib/__tests__/metaFocoView.test.js src/lib/__tests__/faltosos.metaProfessor.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/dailygoal/PresencaFaixa.jsx src/components/dailygoal/foco/AgoraCard.jsx src/components/dailygoal/professor/AgoraFalta.jsx src/lib/__tests__/presencaFaixa.behavior.test.js
git commit -m "feat: faixa da última presença no bloco Agora da Meta"
```

---

### Task 5: O selo na fila "Depois"

**Files:**
- Modify: `src/components/dailygoal/foco/FocoParts.jsx` (`FilaDepois`, linha 106, e a linha da fila perto da 140)
- Modify: `src/components/dailygoal/foco/MetaFocoScreen.jsx` (linha 317)
- Test: `src/lib/__tests__/presencaFaixa.behavior.test.js`

- [ ] **Step 1: Escreva o teste que falha**

No `describe('ligação')`:

```js
  it('a linha da fila tem o selo e a MetaFocoScreen passa o dia', () => {
    expect(readFileSync('src/components/dailygoal/foco/FocoParts.jsx', 'utf8')).toMatch(/<PresencaSelo lead=\{e\.lead\} hojeDia=\{hojeDia\} \/>/);
    expect(readFileSync('src/components/dailygoal/foco/MetaFocoScreen.jsx', 'utf8')).toMatch(/<FilaDepois [^>]*hojeDia=/);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/presencaFaixa.behavior.test.js`
Expected: FAIL.

- [ ] **Step 3: Implemente**

Em `FocoParts.jsx`:
- importe `PresencaSelo` de `../PresencaFaixa.jsx`;
- a assinatura vira `export function FilaDepois({ items, sla, onPick, whyOf, comEspera = false, voltouKey = null, hojeDia = null })`;
- na linha do botão, troque `grid-cols-[4px_34px_minmax(0,1fr)_auto_16px]` por `grid-cols-[4px_34px_minmax(0,1fr)_auto_auto_16px] max-sm:grid-cols-[4px_34px_minmax(0,1fr)_auto_16px]`;
- entre o `</span>` que fecha o bloco do nome e o `<span className={cn('text-right …', WHY_TEXT[why.tone])}>`, acrescente:

```jsx
                    <span className="max-sm:hidden">{hojeDia && <PresencaSelo lead={e.lead} hojeDia={hojeDia} />}</span>
```

Em `MetaFocoScreen.jsx`, importe `hojeEmBrasilia` (de `../../../lib/faltosos/dias.js`) e acrescente `hojeDia={hojeEmBrasilia(now)}` ao `<FilaDepois …>`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/presencaFaixa.behavior.test.js src/lib/__tests__/metaFocoView.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/dailygoal/foco/FocoParts.jsx src/components/dailygoal/foco/MetaFocoScreen.jsx src/lib/__tests__/presencaFaixa.behavior.test.js
git commit -m "feat: selo da última presença na fila da Meta"
```

---

### Task 6: O script de preenchimento

**Files:**
- Create: `scripts/backfill-presenca-resumo.js`

- [ ] **Step 1: Escreva o script**

Copie a estrutura de `scripts/backfill-birth-month-day.js`: o cabeçalho com contexto e uso, a leitura das credenciais `FIREBASE_ADMIN_*`, a lista de academias obrigatória, o `--apply`, os lotes de 400 com a precondição `lastUpdateTime` (no mesmo formato daquele script) e o erro da precondição ("um lead mudou depois da leitura; rode de novo"). O miolo, por academia:

```js
import { resumoDosDocs } from '../api/_catracaPresenca.js';
import { hojeEmBrasilia, mesDoDia, somarDias } from '../src/lib/faltosos/dias.js';

// Lê os documentos de presença com `mes` a partir de 150 dias atrás (o
// histórico da catraca começa em 03/08/2026), junta por lead e compara com o
// resumo gravado. A saída mostra ids e datas, nunca o nome.
async function planejar(db, tenantId) {
  const base = db.collection('artifacts').doc(tenantId).collection('public').doc('data');
  const desde = mesDoDia(somarDias(hojeEmBrasilia(), -150));
  const snap = await base.collection('stronix_presencas').where('mes', '>=', desde).get();
  const porLead = new Map();
  snap.forEach((d) => {
    const v = d.data();
    if (!v?.leadId) return;
    if (!porLead.has(v.leadId)) porLead.set(v.leadId, []);
    porLead.get(v.leadId).push(v);
  });
  const mudancas = [];
  for (const [leadId, docs] of porLead) {
    const ref = base.collection('stronix_leads').doc(leadId);
    const lead = await ref.get();
    if (!lead.exists) continue;
    const resumo = resumoDosDocs(docs);
    if (!resumo || JSON.stringify(lead.data().presenca || null) === JSON.stringify(resumo)) continue;
    mudancas.push({ ref, resumo, lastUpdateTime: lead.updateTime });
  }
  return { alunos: porLead.size, mudancas };
}
```

O resto (imprimir "N alunos com presença, M resumos para gravar", os 10 primeiros com id, último dia e quantidade de dias; no DRY-RUN dizer que nada foi gravado; com `--apply` gravar `{ presenca: resumo }` em lotes) segue o modelo.

- [ ] **Step 2: Confira que carrega**

Run: `node --check scripts/backfill-presenca-resumo.js`
Expected: sem saída. **Não rode o script contra o banco**: o dry-run e o `--apply` são com o Johnny, depois do merge.

- [ ] **Step 3: Commit**

```bash
git add scripts/backfill-presenca-resumo.js
git commit -m "feat: script que preenche o resumo da presença dos leads"
```

---

### Task 7: Documentação, verificação e PR

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: O `CLAUDE.md`**

No fim da seção "Catraca (presenças pelo log da Next Fit)", acrescente:

```markdown
- **O resumo da presença no lead** (spec `docs/superpowers/specs/2026-12-01-meta-ultima-presenca-design.md`). A transação das passagens grava `presenca { ultimoDia, ultimaHora, dias }` no lead quando ele muda (`mesclarResumo`, em `api/_catracaPresenca.js`): o último dia, a hora de chegada nesse dia e os dias dentro de 35 dias antes do último. A importação semanal não grava o resumo, então a presença só da agenda fica de fora. A tela lê pelo `resumoDaPresenca` (`src/lib/presencaResumo.js`): textos, as vezes nos últimos 30 dias, os 30 tracinhos e o tom (verde até 7 dias, âmbar de 8 a 14, vermelho de 15 em diante). Quem tinha presença antes do deploy ganha o resumo pelo `scripts/backfill-presenca-resumo.js`, que só grava com `--apply`.
```

No item "A Meta diária é a tela do Foco agora", acrescente um subitem:

```markdown
  - **A última presença** (01/12/2026, mockup `docs/superpowers/specs/mockups/2026-12-01-meta-ultima-presenca.html`, variação B nos dois): o bloco Agora mostra a `PresencaFaixa` ("Última presença Ontem às 18:40 · 11 vezes nos últimos 30 dias", com os 30 tracinhos escondidos do leitor de tela) e a fila "Depois" mostra o `PresencaSelo` ("● veio ontem") numa coluna que some abaixo de `sm`. Vale para toda pessoa com `lead.presenca`, e o bloco Agora do professor (`AgoraFalta`) mostra a mesma faixa. A Meta não lê `stronix_presencas`.
```

- [ ] **Step 2: Verificação completa**

Se existir o harness local `src/__repro__/` (fora do git), mova-o para fora da pasta durante a verificação e devolva no fim. Rode:

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: última presença na Meta diária"
```

- [ ] **Step 4: PR (só com o OK do Johnny para o push)**

```bash
git push -u origin claude/meta-ultima-presenca
gh pr create --title "feat: última presença na Meta diária" --body-file -
```

O corpo diz o que muda (resumo gravado pela catraca, faixa no Agora do consultor e do professor, selo na fila), que nenhuma regra do Firestore mudou, que o script de preenchimento roda depois do merge com o OK do Johnny (primeiro sem `--apply`) e que nada foi testado logado com dado real. Termina com `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
