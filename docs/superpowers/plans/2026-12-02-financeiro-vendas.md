# Aba Vendas na tela Financeiro: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pôr na tela Financeiro (`/<academia>/financeiro/vendas`) a aba Vendas, com o que foi vendido no período: contratos pela conta do Gerencial e avulsas lançadas à mão, numa lista por dia.

**Architecture:** A conta mora num módulo puro novo, `src/lib/financeiro/vendas.js`. Ele chama o `soldContracts` e o `saleTypeOf` do Gerencial sobre os contratos que o App já assina (normalizados pelo `normalizeContracts`) e junta as avulsas de uma leitura nova das parcelas criadas no período (`useTitulosCriadosEntre`). A aba é um componente novo, `VendasAba.jsx`, montado pela `FinanceiroView` como a quarta aba. O período reaproveita os parâmetros do A receber (`periodo`, `de` e `ate`), com o atalho novo `mes-passado`, e o balão de período (`PeriodoAReceber`) passa a receber os atalhos e o rótulo por prop.

**Tech Stack:** React 19, Vite, Tailwind v4, Firebase Firestore (SDK do navegador), Vitest (jsdom nos testes de tela).

**Fontes:**
- Spec: `docs/superpowers/specs/2026-12-02-financeiro-vendas-design.md`.
- Mockup aprovado: desenho A de `docs/superpowers/specs/mockups/2026-12-02-financeiro-vendas.html`.

---

## Antes de começar

- **Branch:** trabalhe num worktree novo a partir da `origin/main`, no branch `feat/financeiro-vendas`. Na worktree, rode `npm ci` e confira que o `package-lock.json` não mudou.
- **Linha de base:** `npm test` passa antes da primeira mudança. Se não passar, pare e avise.
- **Commits:** em português, no formato `tipo: descrição`, terminando com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Push e PR:** só na Tarefa 8, e só com o OK do Johnny.

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/financeiro/vendas.js` | Novo. Janela do período, avulsas, pagamento e a conta da aba. Puro. |
| `src/lib/__tests__/vendas.test.js` | Novo. Testes da conta. |
| `src/hooks/useTitulosFinanceiro.js` | Ganha o `useTitulosCriadosEntre`. |
| `src/lib/__tests__/useTitulosFinanceiro.test.js` | Casos do hook novo. |
| `firestore.indexes.json` | Índice (`donoAuthUid`, `criadoEm`) de `stronix_titulos`. |
| `src/lib/routes.js` | `vendas` em `FINANCEIRO_SUBS`. |
| `src/lib/screenParams.js` | O `periodo` do Financeiro aceita `mes-passado`. |
| `src/lib/__tests__/routes.test.js`, `src/lib/__tests__/screenParams.test.js` | Os casos novos. |
| `src/views/financeiro/PeriodoAReceber.jsx` | Atalhos e rótulo por prop. |
| `src/views/financeiro/VendasAba.jsx` | Novo. A aba. |
| `src/lib/__tests__/financeiroVendas.behavior.test.js` | Novo. A aba em jsdom. |
| `src/views/financeiro/FinanceiroView.jsx` | A quarta aba, a leitura e a conta. |
| `src/lib/__tests__/financeiroTela.behavior.test.js` | O dublê do hook novo e os casos da aba. |
| `CLAUDE.md` | A seção "Financeiro da academia (tela)" ganha a aba Vendas. |

---

### Task 1: A janela do período

**Files:**
- Create: `src/lib/financeiro/vendas.js`
- Test: `src/lib/__tests__/vendas.test.js`

Na aba Vendas o período olha para trás:
- Hoje;
- Esta semana, de segunda até hoje, que é o padrão;
- Este mês, do dia 1 até hoje;
- Mês passado;
- o intervalo livre, até 92 dias, que nunca passa de hoje.

Os valores do endereço são os mesmos do A receber (`periodo`, `de` e `ate`).

- [ ] **Step 1: Escreva o teste que falha**

Crie `src/lib/__tests__/vendas.test.js` com todos os imports que o arquivo vai usar nas Tarefas 1 e 2 (assim o lint não reclama de import no meio do arquivo):

```js
// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas).
import { describe, it, expect } from 'vitest';
import { janelaVendas, PERIODOS_VENDAS } from '../financeiro/vendas.js';

describe('janelaVendas', () => {
  const HOJE = '2026-12-03'; // quinta-feira

  it('lista os atalhos da aba', () => {
    expect(PERIODOS_VENDAS).toEqual(['hoje', 'semana', 'mes', 'mes-passado']);
  });

  it('sem nada, é esta semana: de segunda até hoje', () => {
    expect(janelaVendas({}, HOJE)).toEqual({ tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' });
  });

  it('na segunda, a semana é só o dia; no domingo, vai de segunda a domingo', () => {
    expect(janelaVendas({}, '2026-11-30')).toMatchObject({ de: '2026-11-30', ate: '2026-11-30' });
    expect(janelaVendas({}, '2026-12-06')).toMatchObject({ de: '2026-11-30', ate: '2026-12-06' });
  });

  it('hoje, este mês e mês passado', () => {
    expect(janelaVendas({ periodo: 'hoje' }, HOJE)).toEqual({ tipo: 'hoje', de: HOJE, ate: HOJE, rotulo: 'Hoje' });
    expect(janelaVendas({ periodo: 'mes' }, HOJE)).toEqual({ tipo: 'mes', de: '2026-12-01', ate: HOJE, rotulo: 'Este mês' });
    expect(janelaVendas({ periodo: 'mes-passado' }, HOJE)).toEqual({ tipo: 'mes-passado', de: '2026-11-01', ate: '2026-11-30', rotulo: 'Mês passado' });
    expect(janelaVendas({ periodo: 'mes-passado' }, '2027-01-15')).toMatchObject({ de: '2026-12-01', ate: '2026-12-31' });
    expect(janelaVendas({ periodo: 'mes-passado' }, '2027-03-10')).toMatchObject({ de: '2027-02-01', ate: '2027-02-28' });
  });

  it('o intervalo que vale ganha do atalho e nunca passa de hoje', () => {
    expect(janelaVendas({ periodo: 'hoje', de: '2026-11-01', ate: '2026-11-15' }, HOJE))
      .toEqual({ tipo: 'intervalo', de: '2026-11-01', ate: '2026-11-15', rotulo: '01/11 a 15/11' });
    expect(janelaVendas({ de: '2026-11-20', ate: '2026-12-20' }, HOJE)).toMatchObject({ tipo: 'intervalo', de: '2026-11-20', ate: HOJE, rotulo: '20/11 a 03/12' });
  });

  it('o intervalo que começa depois de hoje, o torto e o atalho desconhecido caem no padrão', () => {
    expect(janelaVendas({ de: '2026-12-10', ate: '2026-12-20' }, HOJE)).toMatchObject({ tipo: 'semana' });
    expect(janelaVendas({ de: '2026-12-10', ate: '2026-12-01' }, HOJE)).toMatchObject({ tipo: 'semana' });
    expect(janelaVendas({ periodo: 'ontem' }, HOJE)).toMatchObject({ tipo: 'semana' });
  });
});
```

- [ ] **Step 2: Rode o teste e veja falhar**

Run: `npx vitest run src/lib/__tests__/vendas.test.js`
Expected: FAIL, com "Failed to resolve import" ou "janelaVendas is not a function".

- [ ] **Step 3: Escreva o mínimo**

Crie `src/lib/financeiro/vendas.js`:

```js
// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas): o que
// foi vendido no período, os contratos pela conta do Gerencial (soldContracts e
// saleTypeOf) e as avulsas lançadas à mão. Puro. As datas são texto AAAA-MM-DD
// do calendário de Brasília, como em telaFinanceiro.js.
import { ddmm, recusaDoIntervalo, somarDias } from './telaFinanceiro.js';

export const PERIODOS_VENDAS = Object.freeze(['hoje', 'semana', 'mes', 'mes-passado']);
const PADRAO = 'semana';
const ROTULO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', 'mes-passado': 'Mês passado' });
// 0 é domingo, como o getUTCDay.
const diaDaSemana = (dia) => new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)))).getUTCDay();

// O período da aba olha para trás (no A receber ele olha para frente). O
// intervalo que vale ganha do atalho e é cortado em hoje; o que começa depois
// de hoje não tem venda e cai no padrão.
export function janelaVendas({ periodo = null, de = null, ate = null } = {}, hoje) {
  if (recusaDoIntervalo(de, ate) === null && de <= hoje) {
    const fim = ate > hoje ? hoje : ate;
    return { tipo: 'intervalo', de, ate: fim, rotulo: `${ddmm(de)} a ${ddmm(fim)}` };
  }
  const p = PERIODOS_VENDAS.includes(periodo) ? periodo : PADRAO;
  if (p === 'hoje') return { tipo: p, de: hoje, ate: hoje, rotulo: ROTULO[p] };
  if (p === 'semana') return { tipo: p, de: somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7)), ate: hoje, rotulo: ROTULO[p] };
  if (p === 'mes') return { tipo: p, de: `${hoje.slice(0, 8)}01`, ate: hoje, rotulo: ROTULO[p] };
  const fimDoPassado = somarDias(`${hoje.slice(0, 8)}01`, -1);
  return { tipo: p, de: `${fimDoPassado.slice(0, 8)}01`, ate: fimDoPassado, rotulo: ROTULO[p] };
}
```

- [ ] **Step 4: Rode o teste e veja passar**

Run: `npx vitest run src/lib/__tests__/vendas.test.js`
Expected: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/vendas.js src/lib/__tests__/vendas.test.js
git commit -m "feat: janela do período da aba Vendas do Financeiro"
```

---

### Task 2: A conta da aba

**Files:**
- Modify: `src/lib/financeiro/vendas.js`
- Test: `src/lib/__tests__/vendas.test.js`

Regras (spec, seções 1 e 2):
- **Contratos:** são os do `soldContracts` do Gerencial na janela, com os contratos já passados pelo `normalizeContracts`.
  - O valor do contrato é em reais (`value`) e vira centavos.
  - O tipo é o `saleTypeOf`.
  - O cancelado depois (`cancelledAt`) continua no total e leva `cancelada: true`.
- **Avulsas:** título com `origem == 'cobranca'`, sem `restanteDe`, sem `renegociadoDe`, que não está `cancelado` e tem o `criadoEm` na janela.
- **Pagamento do contrato:** conta as parcelas do contrato na lista lida, sem as de cobrança, sem restante e sem renegociação.
  - Nenhuma parcela dá um traço.
  - Uma parcela paga dá "Paga".
  - Uma parcela em aberto dá "À vista".
  - Duas ou mais dão "N parcelas".

  O pagamento da avulsa é "Paga" ou "Em aberto".
- **Recorte:**
  - Com Consultor escolhido (`resp`), entram só os contratos com `consultantId` na lista e as avulsas com `criadoPorId` na lista.
  - Com "Só os dele" (`dono`), entram só os contratos com `consultantAuthUid` igual ao dono. As parcelas já chegam recortadas pela consulta.
- **Dia da venda:** é o dia de Brasília do instante da venda (`saleMoment` no contrato, `criadoEm` na avulsa).
- **Ordem:** os dias vão do mais novo para o mais antigo, e, dentro do dia, a venda mais nova vem primeiro.

- [ ] **Step 1: Escreva os testes que falham**

No topo de `src/lib/__tests__/vendas.test.js`, troque a linha de import de `../financeiro/vendas.js` por estas três:

```js
import { normalizeContracts } from '../operacional/base.js';
import { salesOf } from '../gerencial/sales.js';
import { avulsasDoPeriodo, instantesDaJanela, janelaVendas, pagamentoDaVenda, PERIODOS_VENDAS, TIPOS_VENDA, vendasDoPeriodo } from '../financeiro/vendas.js';
```

E acrescente ao fim do arquivo:

```js
// Instantes em UTC: 13:00 UTC é 10:00 em Brasília.
const em = (dia, h = 13) => new Date(`${dia}T${String(h).padStart(2, '0')}:00:00Z`);
const CRU = [
  { id: 'k1', leadId: 'l1', leadName: 'Mariana Souza', personKey: 'p1', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-02'), startsAt: em('2026-12-02'), consultantId: 'u1', consultantName: 'Ana Júlia', consultantAuthUid: 'auth-u1' },
  { id: 'k2', leadId: 'l2', leadName: 'Pedro Lima', personKey: 'p2', planName: 'Clube+ Flow', value: 2988, createdAt: em('2026-12-01'), startsAt: em('2026-12-01'), renewedFromId: 'k0', consultantId: 'u2', consultantName: 'Hosiel', consultantAuthUid: 'auth-u2' },
  { id: 'k3', leadId: 'l3', leadName: 'Lucas Melo', personKey: 'p3', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-01', 12), startsAt: em('2026-12-01'), cancelledAt: em('2026-12-02'), status: 'cancelado', consultantId: 'u1', consultantName: 'Ana Júlia', consultantAuthUid: 'auth-u1' },
  { id: 'k4', leadId: 'l4', leadName: 'Fora', personKey: 'p4', planName: 'Clube+ Start', value: 999, createdAt: em('2026-11-20'), startsAt: em('2026-11-20'), consultantId: 'u1', consultantName: 'Ana Júlia' },
  { id: 'k5', leadId: 'l5', leadName: 'Importado', personKey: 'p5', planName: 'Clube+ Start', value: 999, createdAt: em('2026-12-02'), startsAt: em('2026-12-02'), importBatchId: 'b1', consultantId: 'u1' },
];
const CONTRATOS = normalizeContracts(CRU);
const parcela = (id, contratoId, status = 'aberto', extra = {}) => ({ id, leadId: 'l1', contratoId, status, valorCentavos: 13080, criadoEm: em('2026-12-02'), ...extra });
const TITULOS = [
  ...Array.from({ length: 10 }, (_, i) => parcela(`k1-${i}`, 'k1')),
  parcela('k2-0', 'k2', 'pago', { leadId: 'l2', valorCentavos: 298800 }),
  { id: 'av1', leadId: 'l6', contratoId: null, origem: 'cobranca', descricao: 'Reavaliação física', status: 'pago', valorCentavos: 6900, criadoEm: em('2026-12-02', 15), criadoPorId: 'u2', criadoPorNome: 'Hosiel' },
  { id: 'av2', leadId: 'l7', contratoId: 'k2', origem: 'cobranca', rotulo: 'Diferença', status: 'aberto', valorCentavos: 7900, criadoEm: em('2026-12-01', 18), criadoPorId: 'u1', criadoPorNome: 'Ana Júlia' },
  { id: 'av3', leadId: 'l7', contratoId: null, origem: 'cobranca', descricao: 'Lançada errado', status: 'cancelado', valorCentavos: 5000, criadoEm: em('2026-12-01'), criadoPorId: 'u1' },
  { id: 'av4', leadId: 'l7', contratoId: null, origem: 'cobranca', rotulo: 'Restante', restanteDe: 'av9', status: 'aberto', valorCentavos: 1000, criadoEm: em('2026-12-01'), criadoPorId: 'u1' },
  { id: 'av5', leadId: 'l7', contratoId: 'k2', origem: 'cobranca', renegociadoDe: ['x'], status: 'aberto', valorCentavos: 1000, criadoEm: em('2026-12-01'), criadoPorId: 'u1' },
];
const JANELA = { tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' };

describe('avulsasDoPeriodo', () => {
  it('só as cobranças lançadas à mão, sem restante, sem renegociação e sem cancelada', () => {
    expect(avulsasDoPeriodo(TITULOS).map((t) => t.id)).toEqual(['av1', 'av2']);
  });
});

describe('pagamentoDaVenda', () => {
  it('conta as parcelas do contrato, fora as de cobrança', () => {
    expect(pagamentoDaVenda('k1', TITULOS)).toBe('10 parcelas');
    expect(pagamentoDaVenda('k2', TITULOS)).toBe('Paga');
    expect(pagamentoDaVenda('k2', [parcela('x', 'k2')])).toBe('À vista');
    expect(pagamentoDaVenda('k3', TITULOS)).toBe('—');
    expect(pagamentoDaVenda('k1', null)).toBe('—');
  });
});

describe('vendasDoPeriodo', () => {
  const v = vendasDoPeriodo({ contratos: CONTRATOS, titulos: TITULOS, janela: JANELA });

  it('soma contratos e avulsas, com a cancelada no total', () => {
    expect(v.contratos).toEqual({ centavos: 130798 + 298800 + 130798, qtd: 3 });
    expect(v.avulsas).toEqual({ centavos: 6900 + 7900, qtd: 2 });
    expect(v.total).toEqual({ centavos: 130798 + 298800 + 130798 + 6900 + 7900, qtd: 5 });
    expect(v.canceladosCentavos).toBe(130798);
  });

  it('separa por tipo, na ordem da barra, só os tipos com venda', () => {
    expect(v.porTipo.map((t) => [t.tipo, t.qtd, t.centavos])).toEqual([
      ['nova', 2, 261596], ['renovacao', 1, 298800], ['avulsa', 2, 14800],
    ]);
    expect(TIPOS_VENDA.map((t) => t.rotulo)).toEqual(['Matrícula nova', 'Renovação', 'Upgrade', 'Retorno', 'Avulsa']);
  });

  it('agrupa pelo dia de Brasília, do mais novo para o mais antigo', () => {
    expect(v.dias.map((d) => [d.dia, d.rotulo, d.centavos, d.vendas.map((x) => x.id)])).toEqual([
      ['2026-12-02', 'Quarta, 02/12', 130798 + 6900, ['av1', 'k1']],
      ['2026-12-01', 'Terça, 01/12', 298800 + 130798 + 7900, ['av2', 'k2', 'k3']],
    ]);
    expect(v.dias[0].vendas[1]).toMatchObject({ tipo: 'nova', leadId: 'l1', nome: 'Mariana Souza', detalhe: 'Clube+ Start', vendeu: 'Ana Júlia', pagamento: '10 parcelas', centavos: 130798, cancelada: false });
    expect(v.dias[1].vendas[2]).toMatchObject({ id: 'k3', cancelada: true, pagamento: '—' });
    expect(v.dias[0].vendas[0]).toMatchObject({ tipo: 'avulsa', nome: null, detalhe: 'Reavaliação física', vendeu: 'Hosiel', pagamento: 'Paga', centavos: 6900 });
    expect(v.dias[1].vendas[0]).toMatchObject({ detalhe: 'Diferença', pagamento: 'Em aberto' });
  });

  it('bate com o vendido do Gerencial na mesma janela', () => {
    const { inicio, fim } = instantesDaJanela(JANELA);
    const g = salesOf(CONTRATOS, { start: inicio, end: fim });
    expect(v.contratos.centavos).toBe(Math.round(g.sold * 100));
    expect(v.contratos.qtd).toBe(g.count);
  });

  it('recorta pelo Consultor: contrato por quem vendeu, avulsa por quem lançou', () => {
    const so = vendasDoPeriodo({ contratos: CONTRATOS, titulos: TITULOS, janela: JANELA, resp: ['u2'] });
    expect(so.dias.flatMap((d) => d.vendas.map((x) => x.id)).sort()).toEqual(['av1', 'k2']);
  });

  it('com "Só os dele", só os contratos da pessoa', () => {
    const so = vendasDoPeriodo({ contratos: CONTRATOS, titulos: [], janela: JANELA, dono: 'auth-u2' });
    expect(so.dias.flatMap((d) => d.vendas.map((x) => x.id))).toEqual(['k2']);
  });

  it('sem as parcelas (carregando ou falha), os contratos aparecem com o pagamento em traço', () => {
    const sem = vendasDoPeriodo({ contratos: CONTRATOS, titulos: null, janela: JANELA });
    expect(sem.avulsas).toEqual({ centavos: 0, qtd: 0 });
    expect(sem.dias.flatMap((d) => d.vendas).every((x) => x.pagamento === '—')).toBe(true);
  });

  it('período sem venda', () => {
    const nada = vendasDoPeriodo({ contratos: CONTRATOS, titulos: [], janela: { tipo: 'hoje', de: '2026-12-03', ate: '2026-12-03', rotulo: 'Hoje' } });
    expect(nada.total).toEqual({ centavos: 0, qtd: 0 });
    expect(nada.dias).toEqual([]);
    expect(nada.porTipo).toEqual([]);
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/vendas.test.js`
Expected: FAIL nos casos novos, com "avulsasDoPeriodo is not a function" (ou erro de export que não existe).

- [ ] **Step 3: Escreva a conta**

Em `src/lib/financeiro/vendas.js`, troque a linha de import por:

```js
import { instanteDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { getSafeDateOrNull } from '../dates.js';
import { soldContracts } from '../gerencial/sales.js';
import { SALE_TYPES, saleMoment, saleTypeOf } from '../gerencial/scope.js';
import { indexContracts } from '../operacional/base.js';
import { hojeEmBrasilia } from './titulos.js';
import { ddmm, recusaDoIntervalo, somarDias } from './telaFinanceiro.js';
```

E acrescente no fim do arquivo:

```js
// Os tipos, na ordem da barra "De onde veio". O texto sempre diz o tipo: a cor
// (VendasAba) só reforça.
export const TIPOS_VENDA = Object.freeze([
  { tipo: SALE_TYPES.NOVA, rotulo: 'Matrícula nova' },
  { tipo: SALE_TYPES.RENOVACAO, rotulo: 'Renovação' },
  { tipo: SALE_TYPES.UPGRADE, rotulo: 'Upgrade' },
  { tipo: SALE_TYPES.RETORNO, rotulo: 'Retorno' },
  { tipo: 'avulsa', rotulo: 'Avulsa' },
]);
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// Do primeiro instante do dia `de` ao primeiro instante do dia seguinte a
// `ate`, em Brasília. É a janela do soldContracts e da leitura das parcelas.
export function instantesDaJanela(janela) {
  return { inicio: instanteDeBrasilia(janela.de, '00:00'), fim: instanteDeBrasilia(somarDias(janela.ate, 1), '00:00') };
}

// As cobranças lançadas à mão (Nova cobrança). O restante e a parcela da
// renegociação copiam a origem e não são venda nova; a cancelada quase sempre
// foi lançada por engano.
export function avulsasDoPeriodo(titulos) {
  return (titulos || []).filter((t) => t.origem === 'cobranca' && !t.restanteDe && !t.renegociadoDe && t.status !== 'cancelado');
}

// Como a venda do contrato foi organizada, pelas parcelas que ela gerou.
export function pagamentoDaVenda(contratoId, titulos) {
  if (!titulos) return '—';
  const parcelas = titulos.filter((t) => t.contratoId === contratoId && t.origem !== 'cobranca' && !t.restanteDe && !t.renegociadoDe);
  if (parcelas.length === 0) return '—';
  if (parcelas.length === 1) return parcelas[0].status === 'pago' ? 'Paga' : 'À vista';
  return `${parcelas.length} parcelas`;
}

const rotuloDoDia = (dia) => `${SEMANA[diaDaSemana(dia)]}, ${ddmm(dia)}`;

// A conta da aba. `contratos` já passou pelo normalizeContracts (como no
// Gerencial); `titulos` são as parcelas criadas na janela (null carregando ou
// na falha); `resp` é o Consultor escolhido; `dono`, o uid de "Só os dele".
export function vendasDoPeriodo({ contratos, titulos, janela, resp = [], dono = null }) {
  const { inicio, fim } = instantesDaJanela(janela);
  const { byPerson } = indexContracts(contratos || []);
  const escolhido = (id) => !resp?.length || resp.includes(id);
  const doContrato = soldContracts(contratos || [], { start: inicio, end: fim })
    .filter((c) => escolhido(c.consultantId) && (!dono || c.consultantAuthUid === dono))
    .map((c) => {
      const momento = saleMoment(c);
      return {
        id: c.id,
        tipo: saleTypeOf(c, byPerson),
        leadId: c.leadId || null,
        nome: c.leadName || null,
        detalhe: c.planName || 'Contrato',
        vendeu: c.consultantName || null,
        pagamento: pagamentoDaVenda(c.id, titulos),
        centavos: Math.round((Number(c.value) || 0) * 100),
        cancelada: Boolean(c.cancelledAt),
        momento,
        dia: hojeEmBrasilia(momento),
      };
    });
  const avulsas = avulsasDoPeriodo(titulos)
    .filter((t) => escolhido(t.criadoPorId))
    .map((t) => {
      const momento = getSafeDateOrNull(t.criadoEm);
      return {
        id: t.id,
        tipo: 'avulsa',
        leadId: t.leadId || null,
        nome: null,
        detalhe: t.descricao || t.rotulo || 'Cobrança',
        vendeu: t.criadoPorNome || null,
        pagamento: t.status === 'pago' ? 'Paga' : 'Em aberto',
        centavos: Number(t.valorCentavos) || 0,
        cancelada: false,
        momento,
        dia: momento ? hojeEmBrasilia(momento) : null,
      };
    })
    .filter((v) => v.dia && v.dia >= janela.de && v.dia <= janela.ate);
  const todas = [...doContrato, ...avulsas];
  const soma = (l) => l.reduce((s, v) => s + v.centavos, 0);
  const porDia = new Map();
  todas.forEach((v) => { if (!porDia.has(v.dia)) porDia.set(v.dia, []); porDia.get(v.dia).push(v); });
  const dias = [...porDia.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([dia, vendas]) => ({
      dia,
      rotulo: rotuloDoDia(dia),
      centavos: soma(vendas),
      vendas: vendas.slice().sort((a, b) => (b.momento?.getTime() || 0) - (a.momento?.getTime() || 0)),
    }));
  return {
    total: { centavos: soma(todas), qtd: todas.length },
    contratos: { centavos: soma(doContrato), qtd: doContrato.length },
    avulsas: { centavos: soma(avulsas), qtd: avulsas.length },
    canceladosCentavos: soma(doContrato.filter((v) => v.cancelada)),
    porTipo: TIPOS_VENDA
      .map(({ tipo, rotulo }) => { const l = todas.filter((v) => v.tipo === tipo); return { tipo, rotulo, qtd: l.length, centavos: soma(l) }; })
      .filter((t) => t.qtd > 0),
    dias,
  };
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/vendas.test.js`
Expected: PASS (todos).

Se o caso "bate com o vendido do Gerencial" falhar, a janela do `soldContracts` e a do teste estão diferentes: confira que os dois usam `instantesDaJanela`.

- [ ] **Step 5: Lint e commit**

Run: `npx eslint src/lib/financeiro/vendas.js src/lib/__tests__/vendas.test.js`
Expected: sem erro.

```bash
git add src/lib/financeiro/vendas.js src/lib/__tests__/vendas.test.js
git commit -m "feat: conta da aba Vendas do Financeiro, contratos e avulsas por dia"
```

---

### Task 3: A leitura das parcelas criadas no período

**Files:**
- Modify: `src/hooks/useTitulosFinanceiro.js`
- Modify: `firestore.indexes.json`
- Test: `src/lib/__tests__/useTitulosFinanceiro.test.js`

O `useAoVivo` do arquivo serializa os `where` em JSON, e uma data viraria texto. Por isso o hook novo monta a consulta à parte:
- recebe os dias (`de` e `ate`) e os converte em instantes pelo `instantesDaJanela`;
- usa como chave do estado o texto `de|ate|dono`.

- [ ] **Step 1: Escreva o teste que falha**

Em `src/lib/__tests__/useTitulosFinanceiro.test.js`, mude a linha do import dos hooks para:

```js
const { useTitulosVencidos, useTitulosAbertosEntre, useTitulosPagosNoDia, useTotaisAReceber, useTitulosCriadosEntre } = await import('../../hooks/useTitulosFinanceiro.js');
```

E acrescente no fim do arquivo:

```js
describe('parcelas criadas no período (aba Vendas)', () => {
  it('consulta o criadoEm do começo do primeiro dia ao começo do dia seguinte ao último, em Brasília', async () => {
    await montar(useTitulosCriadosEntre, { db, de: '2026-11-30', ate: '2026-12-03', active: true });
    expect(listeners).toHaveLength(1);
    expect(listeners[0].q.wheres).toEqual([
      { field: 'criadoEm', op: '>=', value: new Date('2026-11-30T03:00:00Z') },
      { field: 'criadoEm', op: '<', value: new Date('2026-12-04T03:00:00Z') },
    ]);
    await act(async () => { listeners[0].next(snap([{ id: 'av1', origem: 'cobranca' }])); });
    expect(result).toEqual({ titulos: [{ id: 'av1', origem: 'cobranca' }], erro: false });
  });

  it('com "Só os dele", a consulta pede o dono primeiro', async () => {
    await montar(useTitulosCriadosEntre, { db, de: '2026-12-01', ate: '2026-12-01', dono: 'auth-u1', active: true });
    expect(listeners[0].q.wheres[0]).toEqual({ field: 'donoAuthUid', op: '==', value: 'auth-u1' });
  });

  it('não assina com o portão fechado nem sem período, e a falha é dita', async () => {
    await montar(useTitulosCriadosEntre, { db, de: '2026-12-01', ate: '2026-12-01', active: false });
    expect(listeners).toHaveLength(0);
    await renderizar(useTitulosCriadosEntre, { db, de: null, ate: null, active: true });
    expect(listeners).toHaveLength(0);
    await renderizar(useTitulosCriadosEntre, { db, de: '2026-12-01', ate: '2026-12-01', active: true });
    await act(async () => { listeners[0].err(new Error('x')); });
    expect(result).toEqual({ titulos: null, erro: true });
  });
});
```

O `where` do dublê guarda o valor como veio, então o teste confere o `Date` do instante. O `snap` do dublê já tira o campo `id` do dado, como o hook espera.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/useTitulosFinanceiro.test.js`
Expected: FAIL, com "useTitulosCriadosEntre is not a function".

- [ ] **Step 3: Escreva o hook**

Em `src/hooks/useTitulosFinanceiro.js`, acrescente o import logo abaixo do import de `../lib/firebase.js`:

```js
import { instantesDaJanela } from '../lib/financeiro/vendas.js';
```

E, no fim do arquivo:

```js
// As parcelas criadas entre dois dias de Brasília (aba Vendas, spec
// 2026-12-02-financeiro-vendas): as avulsas do período e as parcelas das vendas,
// para o pagamento. Fica fora do useAoVivo porque o JSON da chave viraria a
// data em texto. Sem dono, a consulta é por um campo só (índice automático);
// com dono, usa o índice (donoAuthUid, criadoEm).
export function useTitulosCriadosEntre({ db, de, ate, dono = null, active = true }) {
  const chave = de && ate ? `${de}|${ate}|${dono || ''}` : null;
  const [estado, setEstado] = useState({ chave: null, titulos: null, erro: false });
  useEffect(() => {
    if (!db || !chave || !active) return undefined;
    const [d, a, uid] = chave.split('|');
    const { inicio, fim } = instantesDaJanela({ de: d, ate: a });
    const q = query(col(db), ...(uid ? [where('donoAuthUid', '==', uid)] : []), where('criadoEm', '>=', inicio), where('criadoEm', '<', fim));
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, titulos: snap.docs.map((d2) => ({ ...d2.data(), id: d2.id })), erro: false }),
      (e) => { console.error('financeiro: parcelas criadas no período', e); setEstado({ chave, titulos: null, erro: true }); },
    );
  }, [db, chave, active]);
  return estado.chave === chave ? { titulos: estado.titulos, erro: estado.erro } : { titulos: null, erro: false };
}
```

- [ ] **Step 4: O índice**

Em `firestore.indexes.json`, acrescente ao array `indexes`, logo depois do último índice de `stronix_titulos`, no mesmo formato dos vizinhos (cada campo num objeto em várias linhas):

```json
    {
      "collectionGroup": "stronix_titulos",
      "queryScope": "COLLECTION",
      "fields": [
        {
          "fieldPath": "donoAuthUid",
          "order": "ASCENDING"
        },
        {
          "fieldPath": "criadoEm",
          "order": "ASCENDING"
        }
      ]
    },
```

Confira que o JSON continua válido:

Run: `node -e "JSON.parse(require('fs').readFileSync('firestore.indexes.json','utf8'))" && echo ok`
Expected: `ok`

- [ ] **Step 5: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/useTitulosFinanceiro.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/hooks/useTitulosFinanceiro.js src/lib/__tests__/useTitulosFinanceiro.test.js firestore.indexes.json
git commit -m "feat: leitura das parcelas criadas no período, para a aba Vendas"
```

---

### Task 4: A aba no endereço e o atalho Mês passado

**Files:**
- Modify: `src/lib/routes.js` (o `FINANCEIRO_SUBS`)
- Modify: `src/lib/screenParams.js` (o `periodoAReceber` e o import de `telaFinanceiro.js`)
- Test: `src/lib/__tests__/routes.test.js`, `src/lib/__tests__/screenParams.test.js`

- [ ] **Step 1: Escreva os testes que falham**

Em `src/lib/__tests__/routes.test.js`, no teste "lê a tela e as três abas, e a aba desconhecida abre a tela-mãe", acrescente a linha:

```js
    expect(parseAppPath(`/${T}/financeiro/vendas`)).toMatchObject({ screen: 'financeiro', sub: 'vendas' });
```

Em `src/lib/__tests__/screenParams.test.js`, no `describe('Financeiro')`, acrescente:

```js
  it('aceita o Mês passado da aba Vendas e o escreve no endereço', () => {
    expect(ler('?periodo=mes-passado')).toMatchObject({ periodoAReceber: 'mes-passado' });
    const q = screenParamsQuery('financeiro', { resp: [], periodoAReceber: 'mes-passado', de: null, ate: null, diaCaixa: '2026-12-01' }, ctx);
    expect(q).toBe('?periodo=mes-passado');
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/routes.test.js src/lib/__tests__/screenParams.test.js`
Expected: FAIL nos dois casos novos. No primeiro, a aba vem como desconhecida (`subUnknown: true`); no segundo, o período vem como `'semana'`.

- [ ] **Step 3: Implemente**

Em `src/lib/routes.js`, troque o `FINANCEIRO_SUBS` por:

```js
export const FINANCEIRO_SUBS = Object.freeze({
  cobrar: 'cobrar',
  'a-receber': 'a-receber',
  caixa: 'caixa',
  vendas: 'vendas',
});
```

Em `src/lib/screenParams.js`:
1. No import de `./financeiro/telaFinanceiro.js`, tire o nome `PERIODOS_A_RECEBER`, que deixa de ser usado no arquivo.
2. Acrescente este import logo abaixo:

```js
import { PERIODOS_VENDAS } from './financeiro/vendas.js';
```

3. Troque o `periodoAReceber` por:

```js
// A aba Vendas (spec 2026-12-02-financeiro-vendas) usa o mesmo período e tem o
// Mês passado, que o A receber trata como o padrão dele (janelaAReceber).
const periodoAReceber = param(
  'periodoAReceber',
  (raw) => (PERIODOS_VENDAS.includes(raw) ? raw : PERIODO_PADRAO),
  (v, ctx, ja) => (PERIODOS_VENDAS.includes(v) && v !== PERIODO_PADRAO && !intervaloFinanceiro(ja) ? v : null),
);
```

O `PERIODOS_VENDAS` tem todos os atalhos do A receber mais o `mes-passado`, então o A receber continua lendo os dele. Antes de seguir, confirme que nenhum dos dois arquivos que o `screenParams.js` passa a carregar importa pacote: o `vendas.js` só importa arquivos de `src/lib` e o `api/_horarioDeBrasilia.js`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/routes.test.js src/lib/__tests__/screenParams.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/routes.js src/lib/screenParams.js src/lib/__tests__/routes.test.js src/lib/__tests__/screenParams.test.js
git commit -m "feat: aba vendas no endereço do Financeiro e atalho Mês passado"
```

---

### Task 5: O balão de período com atalhos por prop

**Files:**
- Modify: `src/views/financeiro/PeriodoAReceber.jsx`

O balão continua o mesmo no A receber. A aba Vendas passa outros atalhos e o rótulo "Vendido".

- [ ] **Step 1: Mude a assinatura**

Em `src/views/financeiro/PeriodoAReceber.jsx`:
1. Troque a linha da função por:

```jsx
export function PeriodoAReceber({ janela, onPeriodo, onIntervalo, atalhos = ATALHOS, rotulo = 'Vence' }) {
```

2. No JSX, troque `label="Vence"` por `label={rotulo}` e `options={ATALHOS}` por `options={atalhos}`.
3. No comentário do topo, acrescente que a aba Vendas usa o mesmo balão, com os atalhos dela.

O resto do arquivo não muda.

- [ ] **Step 2: Rode os testes do A receber**

Run: `npx vitest run src/lib/__tests__/financeiroAReceber.behavior.test.js`
Expected: PASS (nada mudou para o A receber).

- [ ] **Step 3: Commit**

```bash
git add src/views/financeiro/PeriodoAReceber.jsx
git commit -m "refactor: balão de período do Financeiro com atalhos e rótulo por prop"
```

---

### Task 6: A aba Vendas

**Files:**
- Create: `src/views/financeiro/VendasAba.jsx`
- Test: `src/lib/__tests__/financeiroVendas.behavior.test.js`

Desenho A do mockup: três números, a barra "De onde veio" com a legenda, e a lista agrupada por dia.
- A cor de cada tipo só reforça: a pílula e a legenda escrevem o nome.
- A venda cancelada depois fica riscada e em cinza, com "Cancelada depois" no lugar do pagamento.

- [ ] **Step 1: Escreva o teste que falha**

Crie `src/lib/__tests__/financeiroVendas.behavior.test.js`:

```js
// @vitest-environment jsdom
// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas): os
// três números, a barra por tipo, a lista por dia, a cancelada riscada, o
// período sem venda, o carregando e a falha das parcelas.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { LeadProfileContext } from '../../contexts/LeadProfileContext.jsx';
import { normalizeContracts } from '../operacional/base.js';
import { brl } from '../financeiro/telaFinanceiro.js';
import { vendasDoPeriodo } from '../financeiro/vendas.js';
import { VendasAba } from '../../views/financeiro/VendasAba.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const PERFIL = { openProfile: () => {}, leadHref: (id) => `/acad/ficha/${id}`, from: 'financeiro' };
const em = (dia, h = 13) => new Date(`${dia}T${String(h).padStart(2, '0')}:00:00Z`);
const CONTRATOS = normalizeContracts([
  { id: 'k1', leadId: 'l1', leadName: 'Mariana Souza', personKey: 'p1', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-02'), startsAt: em('2026-12-02'), consultantId: 'u1', consultantName: 'Ana Júlia' },
  { id: 'k3', leadId: 'l3', leadName: 'Lucas Melo', personKey: 'p3', planName: 'Clube+ Start', value: 1307.98, createdAt: em('2026-12-01'), startsAt: em('2026-12-01'), cancelledAt: em('2026-12-02'), status: 'cancelado', consultantId: 'u1', consultantName: 'Ana Júlia' },
]);
const TITULOS = [{ id: 'av1', leadId: 'l6', contratoId: null, origem: 'cobranca', descricao: 'Reavaliação física', status: 'pago', valorCentavos: 6900, criadoEm: em('2026-12-02', 15), criadoPorId: 'u2', criadoPorNome: 'Hosiel' }];
const JANELA = { tipo: 'semana', de: '2026-11-30', ate: '2026-12-03', rotulo: 'Esta semana' };
const leadsById = new Map([['l6', { id: 'l6', name: 'Carla Dias' }]]);

let root = null;
async function montar(props) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(MemoryRouter, null, h(LeadProfileContext.Provider, { value: PERFIL },
      h(VendasAba, { vendas: vendasDoPeriodo({ contratos: CONTRATOS, titulos: TITULOS, janela: JANELA }), erro: false, janela: JANELA, onPeriodo: vi.fn(), onIntervalo: vi.fn(), leadsById, ...props }))));
  });
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; document.body.innerHTML = ''; });

describe('aba Vendas', () => {
  it('mostra os números, a barra por tipo e a lista por dia', async () => {
    await montar();
    const t = document.body.textContent;
    expect(t).toContain('Vendido no período');
    // 1.307,98 + 1.307,98 (a cancelada conta) + 69,00.
    expect(t).toContain(brl(268496));
    expect(t).toContain(`${brl(130798)} cancelados depois`);
    expect(t).toContain('Matrícula nova');
    expect(t).toContain('Avulsa');
    expect(t).toContain('Quarta, 02/12');
    expect(t).toContain('Terça, 01/12');
    expect(t).toContain('Reavaliação física');
    expect(t).toContain('Carla Dias');
    const link = [...document.body.querySelectorAll('a')].find((a) => a.textContent === 'Mariana Souza');
    expect(link?.getAttribute('href')).toBe('/acad/ficha/l1');
  });

  it('a cancelada depois fica riscada e diz isso no lugar do pagamento', async () => {
    await montar();
    const linha = [...document.body.querySelectorAll('tr')].find((tr) => tr.textContent.includes('Lucas Melo'));
    expect(linha.textContent).toContain('Cancelada depois');
    expect(linha.querySelector('.line-through')).not.toBeNull();
  });

  it('período sem venda', async () => {
    await montar({ vendas: vendasDoPeriodo({ contratos: [], titulos: [], janela: JANELA }) });
    expect(document.body.textContent).toContain('Nada vendido neste período.');
  });

  it('carregando', async () => {
    await montar({ vendas: null });
    expect(document.body.textContent).toContain('Carregando as vendas…');
  });

  it('a falha das parcelas é dita', async () => {
    await montar({ erro: true });
    expect(document.body.querySelector('[role="alert"]')?.textContent).toContain('Não deu para ler as avulsas e os pagamentos. Recarregue a página.');
  });
});
```

O teste usa o próprio `brl` da tela para os valores, então não depende do espaço que o formatador põe depois do "R$".

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroVendas.behavior.test.js`
Expected: FAIL, com "Failed to resolve import ../../views/financeiro/VendasAba.jsx".

- [ ] **Step 3: Escreva a aba**

Crie `src/views/financeiro/VendasAba.jsx`:

```jsx
// A aba Vendas da tela Financeiro (spec 2026-12-02-financeiro-vendas; mockup
// desenho A): os três números, a barra "De onde veio" por tipo e a lista
// agrupada por dia. Só desenha: a conta é a de vendasDoPeriodo (vendas.js),
// feita pela FinanceiroView. A cor de cada tipo só reforça; o texto diz o tipo.
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { brl, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { PERIODOS_VENDAS, TIPOS_VENDA } from '../../lib/financeiro/vendas.js';
import { PeriodoAReceber } from './PeriodoAReceber.jsx';
import { CARTAO } from './estilos.js';

const COR = Object.freeze({ nova: 'bg-brand-600', renovacao: 'bg-emerald-600', upgrade: 'bg-violet-500', retorno: 'bg-amber-500', avulsa: 'bg-slate-500' });
const PILULA = Object.freeze({
  nova: 'bg-brand-600/10 text-brand-700 dark:text-brand-300',
  renovacao: 'bg-emerald-600/10 text-emerald-800 dark:text-emerald-300',
  upgrade: 'bg-violet-500/12 text-violet-800 dark:text-violet-300',
  retorno: 'bg-amber-500/15 text-amber-900 dark:text-amber-200',
  avulsa: 'bg-slate-500/12 text-slate-700 dark:text-slate-300',
});
const ROTULO_ATALHO = Object.freeze({ hoje: 'Hoje', semana: 'Esta semana', mes: 'Este mês', 'mes-passado': 'Mês passado' });
const ATALHOS = PERIODOS_VENDAS.map((key) => ({ key, label: ROTULO_ATALHO[key] }));
const ROTULO_TIPO = Object.freeze(Object.fromEntries(TIPOS_VENDA.map((t) => [t.tipo, t.rotulo])));
const iniciais = (nome) => (nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

function Numero({ titulo, valor, linha }) {
  return (
    <div>
      <p className="text-[12.5px] text-muted-foreground">{titulo}</p>
      <p className="num mt-1 font-display text-[26px] font-bold leading-tight">{valor}</p>
      <p className="text-[12.5px] text-muted-foreground">{linha}</p>
    </div>
  );
}

export function VendasAba({ vendas, erro = false, janela, onPeriodo, onIntervalo, leadsById }) {
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodoAReceber janela={janela} onPeriodo={onPeriodo} onIntervalo={onIntervalo} atalhos={ATALHOS} rotulo="Vendido" />
      </div>
      {erro && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[13px] text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          Não deu para ler as avulsas e os pagamentos. Recarregue a página.
        </p>
      )}
      {vendas == null && <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as vendas…</p>}
      {vendas && (
        <>
          <section aria-label="Números do período" className={cn(CARTAO, 'grid grid-cols-1 gap-4 p-5 sm:grid-cols-3')}>
            <Numero
              titulo="Vendido no período"
              valor={brl(vendas.total.centavos)}
              linha={vendas.canceladosCentavos > 0
                ? `${plural(vendas.total.qtd, 'venda', 'vendas')} · ${brl(vendas.canceladosCentavos)} cancelados depois`
                : plural(vendas.total.qtd, 'venda', 'vendas')}
            />
            <Numero titulo="Contratos" valor={brl(vendas.contratos.centavos)} linha={plural(vendas.contratos.qtd, 'venda de plano', 'vendas de plano')} />
            <Numero titulo="Avulsas" valor={brl(vendas.avulsas.centavos)} linha={plural(vendas.avulsas.qtd, 'cobrança lançada', 'cobranças lançadas')} />
          </section>

          {vendas.dias.length === 0 && (
            <p className={cn(CARTAO, 'px-6 py-10 text-center text-[13.5px] text-muted-foreground')}>Nada vendido neste período.</p>
          )}

          {vendas.dias.length > 0 && (
            <>
              <section aria-label="De onde veio" className={cn(CARTAO, 'p-5')}>
                <h3 className="font-display text-[15px] font-bold">De onde veio</h3>
                <div aria-hidden="true" className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted">
                  {vendas.porTipo.map((t) => (
                    <i key={t.tipo} className={cn('block h-full', COR[t.tipo])} style={{ width: `${vendas.total.centavos ? (t.centavos / vendas.total.centavos) * 100 : 0}%` }} />
                  ))}
                </div>
                <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
                  {vendas.porTipo.map((t) => (
                    <li key={t.tipo} className="flex items-center gap-1.5">
                      <span aria-hidden="true" className={cn('size-2 flex-none rounded-full', COR[t.tipo])} />
                      {t.rotulo} <b className="num">{brl(t.centavos)}</b> · {t.qtd}
                    </li>
                  ))}
                </ul>
              </section>

              <section aria-label="Vendas por dia" className={cn(CARTAO, 'px-2 pb-2')}>
                {vendas.dias.map((d) => (
                  <div key={d.dia}>
                    <h3 className="flex justify-between px-3 pb-2 pt-4 font-display text-[13px] font-bold text-muted-foreground">
                      <span>{d.rotulo}</span><span className="num font-sans font-semibold">{brl(d.centavos)}</span>
                    </h3>
                    <div className="overflow-x-auto overscroll-x-contain">
                      <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
                        <thead>
                          <tr className="text-left text-[12px] text-muted-foreground">
                            <th className="px-3 py-2 font-semibold">Cliente</th>
                            <th className="px-3 py-2 font-semibold">Tipo</th>
                            <th className="px-3 py-2 font-semibold">Vendeu</th>
                            <th className="px-3 py-2 font-semibold">Pagamento</th>
                            <th className="px-3 py-2 text-right font-semibold">Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.vendas.map((v) => {
                            const nome = leadsById?.get(v.leadId)?.name || v.nome || 'Cliente';
                            return (
                              <tr key={v.id} className={cn('border-t border-border', v.cancelada && 'text-muted-foreground')}>
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-2.5">
                                    <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{iniciais(nome)}</span>
                                    <div className="min-w-0">
                                      {v.leadId
                                        ? <LeadLink leadId={v.leadId} className="rounded-md font-semibold outline-none hover:underline focus-visible:anel-foco">{nome}</LeadLink>
                                        : <span className="font-semibold">{nome}</span>}
                                      <small className="block truncate text-[12px] text-muted-foreground">{v.detalhe}</small>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5">
                                  <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', PILULA[v.tipo])}>{ROTULO_TIPO[v.tipo]}</span>
                                </td>
                                <td className="px-3 py-2.5">{v.vendeu || '—'}</td>
                                <td className="px-3 py-2.5 text-muted-foreground">{v.cancelada ? 'Cancelada depois' : v.pagamento}</td>
                                <td className={cn('num px-3 py-2.5 text-right font-semibold', v.cancelada && 'line-through')}>{brl(v.centavos)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </section>
              <p className="px-1 text-[12.5px] text-muted-foreground">A venda cancelada depois continua no dia em que foi vendida e soma no total, como no Gerencial.</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroVendas.behavior.test.js src/lib/__tests__/overscrollGuard.test.js src/lib/__tests__/anelDeFoco.test.js src/lib/__tests__/focusRing.test.js`
Expected: PASS.
- O `overscrollGuard` cobra o `overscroll-x-contain` do rolador.
- Os dois testes de anel cobram o `focus-visible:anel-foco`.

- [ ] **Step 5: Commit**

```bash
git add src/views/financeiro/VendasAba.jsx src/lib/__tests__/financeiroVendas.behavior.test.js
git commit -m "feat: aba Vendas do Financeiro, números, barra por tipo e lista por dia"
```

---

### Task 7: A aba na tela

**Files:**
- Modify: `src/views/financeiro/FinanceiroView.jsx`
- Test: `src/lib/__tests__/financeiroTela.behavior.test.js`

- [ ] **Step 1: Escreva o teste que falha**

Em `src/lib/__tests__/financeiroTela.behavior.test.js`:

1. No `vi.hoisted` do `s`, acrescente `criados: []` à lista de campos.
2. No `vi.mock('../../hooks/useTitulosFinanceiro.js', ...)`, acrescente a linha:

```js
  useTitulosCriadosEntre: vi.fn(() => ({ titulos: s.criados, erro: false })),
```

3. No `afterEach`, acrescente `criados: []` ao `Object.assign(s, {...})`.
4. Acrescente os casos, dentro do `describe` principal do arquivo:

```js
  it('a aba Vendas lê as parcelas criadas na semana e mostra a lista', async () => {
    s.criados = [{ id: 'av1', leadId: 'l3', contratoId: null, origem: 'cobranca', descricao: 'Reavaliação física', status: 'pago', valorCentavos: 6900, criadoEm: new Date(Date.UTC(2026, 11, 1, 13, 0)), criadoPorId: 'u1', criadoPorNome: 'Ana Souza' }];
    await montar('/acad/financeiro/vendas', { aba: 'vendas' });
    expect(hooks.useTitulosCriadosEntre).toHaveBeenLastCalledWith(expect.objectContaining({ de: '2026-11-30', ate: '2026-12-01', active: true }));
    expect(document.body.textContent).toContain('Reavaliação física');
    expect(document.body.textContent).toContain('Vendido no período');
  });

  it('fora da aba Vendas, a leitura das parcelas criadas fica parada', async () => {
    await montar('/acad/financeiro', {});
    expect(hooks.useTitulosCriadosEntre).toHaveBeenLastCalledWith(expect.objectContaining({ active: false }));
  });
```

No dublê do relógio, hoje é terça, 01/12/2026, então Esta semana vai de 30/11 a 01/12.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/financeiroTela.behavior.test.js`
Expected: FAIL nos dois casos novos.

- [ ] **Step 3: Ligue a aba**

Em `src/views/financeiro/FinanceiroView.jsx`:

1. **Imports:** acrescente `useTitulosCriadosEntre` ao import de `../../hooks/useTitulosFinanceiro.js`, e estas linhas:

```js
import { normalizeContracts } from '../../lib/operacional/base.js';
import { janelaVendas, vendasDoPeriodo } from '../../lib/financeiro/vendas.js';
import { VendasAba } from './VendasAba.jsx';
```

2. **Abas:** troque `const ABAS = ['cobrar', 'a-receber', 'caixa'];` por:

```js
const ABAS = ['cobrar', 'a-receber', 'caixa', 'vendas'];
```

3. **Leitura e conta:** logo depois da linha `const diaQ = useTitulosPagosNoDia(...)`, acrescente:

```js
  // A aba Vendas (spec 2026-12-02-financeiro-vendas): as parcelas criadas no
  // período, lidas só com a aba aberta, e os contratos que o App já assina,
  // normalizados como no Gerencial. Enquanto as parcelas carregam, os contratos
  // aparecem com o pagamento em traço.
  const naVendas = abaAtual === 'vendas';
  const janelaV = useMemo(() => janelaVendas({ periodo: periodoAReceber, de, ate }, hoje), [periodoAReceber, de, ate, hoje]);
  const criadosQ = useTitulosCriadosEntre({ db, de: janelaV.de, ate: janelaV.ate, dono, active: listenersActive && naVendas });
  const contratosNorm = useMemo(() => normalizeContracts(contratos || []), [contratos]);
  const vendas = useMemo(
    () => (naVendas && contratosProntos
      ? vendasDoPeriodo({ contratos: contratosNorm, titulos: criadosQ.erro ? null : criadosQ.titulos, janela: janelaV, resp, dono })
      : null),
    [naVendas, contratosProntos, contratosNorm, criadosQ.titulos, criadosQ.erro, janelaV, resp, dono],
  );
```

4. **Leads:** no `useLeadsPorId`, dentro do array que já junta `vencidas`, as parcelas da A receber e as do Caixa, acrescente as vendas desenhadas (todas têm `leadId`):

```js
      ...(vendas ? vendas.dias.flatMap((d) => d.vendas) : []),
```

5. **Gatilho da aba:** depois do `<TabsTrigger value="caixa" ...>`, acrescente:

```jsx
            <TabsTrigger value="vendas" className={TAB_TRIGGER}>Vendas</TabsTrigger>
```

6. **Painel da aba:** depois do `<TabsContent value="caixa" ...>...</TabsContent>`, acrescente:

```jsx
          <TabsContent value="vendas" ref={abaAtual === 'vendas' ? painelRef : undefined} tabIndex={-1} className={PAINEL}>
            <VendasAba
              vendas={vendas}
              erro={criadosQ.erro}
              janela={janelaV}
              onPeriodo={(p) => setParams({ periodoAReceber: p, de: null, ate: null })}
              onIntervalo={(d, a) => setParams({ de: d, ate: a, periodoAReceber: PERIODO_PADRAO })}
              leadsById={leadsById}
            />
          </TabsContent>
```

7. **Comentário do topo:** troque "as abas Cobrar, A receber e Caixa do dia" por "as abas Cobrar, A receber, Caixa do dia e Vendas", e, na lista de leituras, acrescente "as parcelas criadas no período (só na aba Vendas)".

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/financeiroTela.behavior.test.js src/lib/__tests__/filtrosNoEndereco.sweep.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/views/financeiro/FinanceiroView.jsx src/lib/__tests__/financeiroTela.behavior.test.js
git commit -m "feat: aba Vendas ligada à tela Financeiro"
```

---

### Task 8: Documentação, checagem completa e PR

**Files:**
- Modify: `CLAUDE.md` (seção "Financeiro da academia (tela)")

- [ ] **Step 1: Documente**

No `CLAUDE.md` do Stronilead, na seção "## Financeiro da academia (tela)":
- No item **Endereço**:
  - troque "abas `cobrar` (o endereço curto), `a-receber` e `caixa`" por "abas `cobrar` (o endereço curto), `a-receber`, `caixa` e `vendas`";
  - diga que o `periodo` aceita também `mes-passado`, que o A receber trata como o padrão dele.
- Depois do item **Caixa do dia**, acrescente:

```markdown
- **Vendas** (spec `docs/superpowers/specs/2026-12-02-financeiro-vendas-design.md`, mockup desenho A): o que foi vendido no período, pela `janelaVendas`, com os atalhos Hoje, Esta semana (segunda até hoje, o padrão), Este mês, Mês passado e Personalizado (até 92 dias, cortado em hoje).
  - **Contratos:** são os do `soldContracts` do Gerencial sobre os contratos do App normalizados, então o total bate com o "vendido" do Gerencial. A venda cancelada depois continua no total, riscada.
  - **Avulsas:** são os títulos com `origem: 'cobranca'`, sem restante, sem renegociação e sem cancelada, pelo `criadoEm`.
  - **Pagamento:** sai das parcelas do contrato na mesma leitura: "À vista", "N parcelas", "Paga" ou traço.
  - **Leitura:** é o `useTitulosCriadosEntre`, só com a aba aberta. Com "Só os dele" ela usa o índice (`donoAuthUid`, `criadoEm`).
  - **Conta:** mora em `src/lib/financeiro/vendas.js`.
```

- [ ] **Step 2: Checagem completa**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo passa.

- [ ] **Step 3: Commit da documentação**

```bash
git add CLAUDE.md
git commit -m "docs: aba Vendas do Financeiro no CLAUDE.md"
```

- [ ] **Step 4: Índice no Firestore e PR (só com o OK do Johnny)**

1. **Índice:** o índice (`donoAuthUid`, `criadoEm`) de `stronix_titulos` precisa existir no Firestore antes do merge. Sem ele, quem tem "Só os dele" vê "Não deu para ler as avulsas e os pagamentos".
   - Peça o OK do Johnny.
   - Crie pelo `firestore_create_index`: projeto `crm-stronix`, coleção `stronix_titulos`, `queryScope` `COLLECTION`.
   - Espere o estado `READY`.
2. **PR:** também com o OK dele, faça o push do branch e abra o PR contra a `main`, com o corpo terminando em `🤖 Generated with [Claude Code](https://claude.com/claude-code)`.
3. **Merge:** só com a aprovação do Johnny.

---

## Teste no app (depois do merge, com o Johnny)

- Abrir `/stronix-crm-app/financeiro/vendas` e conferir que o total de "Este mês" bate com o "Vendido" do Gerencial do mês.
- Trocar o Consultor e ver o total mudar.
- Lançar uma Nova cobrança avulsa de teste e vê-la entrar em "Hoje". Depois cancelá-la e ver que ela sai.
