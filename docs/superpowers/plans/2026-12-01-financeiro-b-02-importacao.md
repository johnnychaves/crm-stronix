# Financeiro B, PR 2: importar da Next Fit as parcelas em aberto

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** um script, só da STRONIX, lê o export "Contas a receber" da Next Fit e cria no Stronilead os títulos das parcelas em aberto (sem o No Limit), no contrato do aluno ou como avulsa, sem duplicar ao rodar de novo; o título importado fica fora da comissão por recebimento.

**Architecture:** as regras moram em `src/lib/nextFitTitulos.js`, puras e testadas, e reaproveitam o casamento do acerto de 11/11 (`buildIndex`, `matchOne` e `leadItem` de `src/lib/nextFitSync.js`). O script `scripts/import-titulos-next-fit.js` só lê o arquivo e o banco, chama essas funções, escreve o relatório fora do repositório e, com `--apply`, cria os títulos pelo Admin SDK. A comissão ganha uma linha que pula o título com `origem: 'nextfit'`.

**Tech Stack:** Node 22, firebase-admin, SheetJS (`xlsx`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-b-antigos-e-corrigir-design.md`, Parte 2.

**Branch:** `feat/financeiro-b-02-importacao`, a partir da `origin/main` (não depende do PR 1). Rode `npm ci` antes da linha de base e confira que o `package-lock.json` não mudou.

**Regras de segurança desta tarefa:** o subagente NUNCA roda o script com `--env-file`, nem com nem sem `--apply`: a primeira execução contra o banco é de quem coordena, com o Johnny. Nenhum nome, telefone ou valor de aluno vai para o repositório, para o commit ou para o log.

---

## Arquivos

- Criar `src/lib/nextFitTitulos.js` e `src/lib/__tests__/nextFitTitulos.test.js`.
- Modificar `src/lib/comissoes/calcular.js` (`linhasPorVenda`, linha 84) e `src/lib/__tests__/comissoesCalcular.test.js`.
- Criar `scripts/import-titulos-next-fit.js`.
- Modificar `CLAUDE.md` (seção "Financeiro do cliente").

---

### Task 1: as regras puras da importação

**Files:**
- Create: `src/lib/nextFitTitulos.js`
- Test: `src/lib/__tests__/nextFitTitulos.test.js`

O export tem uma aba, com o cabeçalho na primeira linha: Cliente, Descrição, Data de emissão, Data de vencimento, Data de recebimento, DDD, Telefone, Valor, Valor recebido, Valor em créditos, Valor desconto, Valor multa, Valor taxa, Método de pagamento, Operadora/Emissor, Usuário recebimento, Número de parcelas, Situação, Consultor, Usuário, Observação. As datas são texto `dd/mm/aaaa`, o Valor é número em reais e a Situação é "Aberto", "Em andamento", "Recebido", "Cancelado" ou "Renegociado".

A tabela de planos (`plano-next-fit.json`, do acerto de 11/11) liga `normalizeName(descrição)` (de `src/lib/clientImport.js`) ao id do plano no Stronilead, ou a `'__skip__'` / `'__text__'`. Exemplo de chave: `"clube + start (12 meses)"`.

- [ ] **Step 1: Escreva o teste** (dados inventados)

```js
// src/lib/__tests__/nextFitTitulos.test.js
import { describe, expect, it } from 'vitest';
import {
  COLUNAS_CONTAS_RECEBER, faltamColunas, isoDeData, lerLinha, motivoFora,
  contratoDaLinha, rotuloNextFit, tituloDaLinha,
} from '../nextFitTitulos.js';
import { normalizeName } from '../clientImport.js';

const linhaCrua = (extra = {}) => ({
  Cliente: 'Maria Teste da Silva', Descrição: 'Clube + Start (12 meses)', 'Data de emissão': '10/04/2026',
  'Data de vencimento': '10/05/2026', DDD: '51', Telefone: '99999-0001', Valor: 109.9, Situação: 'Aberto', ...extra,
});

describe('cabeçalho e datas', () => {
  it('confere as colunas que a importação usa', () => {
    expect(faltamColunas(Object.keys(linhaCrua()))).toEqual([]);
    expect(faltamColunas(['Cliente', 'Valor'])).toEqual(COLUNAS_CONTAS_RECEBER.filter((c) => !['Cliente', 'Valor'].includes(c)));
  });
  it('lê dd/mm/aaaa e recusa o resto', () => {
    expect(isoDeData('05/02/2026')).toBe('2026-02-05');
    expect(isoDeData(' 05/02/2026 ')).toBe('2026-02-05');
    expect(isoDeData('2026-02-05')).toBe(null);
    expect(isoDeData('')).toBe(null);
  });
});

describe('lerLinha', () => {
  it('monta a linha com o valor em centavos, o nome e a chave do telefone', () => {
    expect(lerLinha(linhaCrua())).toMatchObject({
      descricao: 'Clube + Start (12 meses)', emissao: '2026-04-10', vencimento: '2026-05-10', valorCentavos: 10990,
      situacao: 'Aberto', nameLower: normalizeName('Maria Teste da Silva'), phoneKey: '5199990001',
    });
  });
  it('a chave da linha é estável e muda com qualquer campo dela', () => {
    expect(lerLinha(linhaCrua()).chave).toBe(lerLinha(linhaCrua()).chave);
    expect(lerLinha(linhaCrua({ Valor: 110 })).chave).not.toBe(lerLinha(linhaCrua()).chave);
  });
  it('valor com ponto flutuante vira centavo inteiro', () => {
    expect(lerLinha(linhaCrua({ Valor: 0.1 + 0.2 })).valorCentavos).toBe(30);
  });
});

describe('motivoFora', () => {
  it('só entra Aberto, e nunca o No Limit', () => {
    expect(motivoFora(lerLinha(linhaCrua()))).toBe(null);
    expect(motivoFora(lerLinha(linhaCrua({ Situação: 'Em andamento' })))).toBe('Em andamento (recorrência na Next Fit)');
    expect(motivoFora(lerLinha(linhaCrua({ Situação: 'Recebido' })))).toBe('Situação Recebido');
    expect(motivoFora(lerLinha(linhaCrua({ Descrição: 'Plano No Limit I Musculação, Taxa de matrícula' })))).toBe('No Limit (recorrência na Next Fit)');
    expect(motivoFora(lerLinha(linhaCrua({ Valor: 0 })))).toBe('Valor inválido');
    expect(motivoFora(lerLinha(linhaCrua({ 'Data de vencimento': 'x' })))).toBe('Vencimento inválido');
  });
});

describe('contratoDaLinha', () => {
  const planMap = { [normalizeName('Clube + Start (12 meses)')]: 'start', [normalizeName('Taxa de matrícula')]: '__skip__' };
  const k = (id, extra = {}) => ({ id, planId: 'start', status: 'ativo', startsAt: new Date(2026, 3, 1), endsAt: new Date(2027, 3, 1), ...extra });
  const l = lerLinha(linhaCrua());

  it('um contrato do plano, não cancelado: é ele', () => {
    expect(contratoDaLinha(l, [k('a'), k('b', { status: 'cancelado' }), k('c', { planId: 'outro' })], planMap)?.id).toBe('a');
  });
  it('dois do plano: vale o único cuja vigência contém a emissão', () => {
    expect(contratoDaLinha(l, [k('a'), k('b', { startsAt: new Date(2025, 3, 1), endsAt: new Date(2026, 2, 1) })], planMap)?.id).toBe('a');
  });
  it('sem contrato único, sem plano na tabela ou com plano marcado para pular: avulsa', () => {
    expect(contratoDaLinha(l, [k('a'), k('b')], planMap)).toBe(null);
    expect(contratoDaLinha(l, [], planMap)).toBe(null);
    expect(contratoDaLinha(lerLinha(linhaCrua({ Descrição: 'Barrinha I Protwins' })), [k('a')], planMap)).toBe(null);
    expect(contratoDaLinha(lerLinha(linhaCrua({ Descrição: 'Taxa de matrícula' })), [k('a')], planMap)).toBe(null);
  });
});

describe('tituloDaLinha', () => {
  const l = lerLinha(linhaCrua());
  it('no contrato: rótulo da Next Fit e a ordem pedida', () => {
    expect(tituloDaLinha({ linha: l, leadId: 'l1', contratoId: 'k1', ordem: 3, tenantId: 'acad' })).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Next Fit, venc. 05/2026', ordem: 3,
      valorCentavos: 10990, vencimento: '2026-05-10', status: 'aberto',
      criadoPorId: null, criadoPorNome: 'Importação Next Fit', descricao: 'Clube + Start (12 meses)', origem: 'nextfit',
    });
  });
  it('avulsa: sem contrato, rótulo Avulsa, ordem 1 e a descrição cortada em 80', () => {
    const t = tituloDaLinha({ linha: lerLinha(linhaCrua({ Descrição: 'x'.repeat(100) })), leadId: 'l1', contratoId: null, ordem: 99, tenantId: 'acad' });
    expect(t).toMatchObject({ contratoId: null, rotulo: 'Avulsa', ordem: 1 });
    expect(t.descricao).toHaveLength(80);
  });
  it('rotuloNextFit', () => {
    expect(rotuloNextFit('2026-12-05')).toBe('Next Fit, venc. 12/2026');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/nextFitTitulos.test.js`
Expected: FAIL, o módulo não existe.

- [ ] **Step 3: Implemente**

```js
// src/lib/nextFitTitulos.js
// Importação das parcelas em aberto da Next Fit (Financeiro B, spec
// 2026-12-01-financeiro-b-antigos-e-corrigir, Parte 2). Regra pura, sem
// Firestore e sem leitura de arquivo: o scripts/import-titulos-next-fit.js lê
// o export "Contas a receber" e o banco e chama estas funções.
import { normalizeName, PLAN_AS_TEXT } from './clientImport.js';
import { PLAN_SKIP } from './nextFitSync.js';
import { zapMatchKey } from '../../api/_zapPhone.js';

export const COLUNAS_CONTAS_RECEBER = Object.freeze([
  'Cliente', 'Descrição', 'Data de emissão', 'Data de vencimento', 'DDD', 'Telefone', 'Valor', 'Situação',
]);

export const faltamColunas = (cabecalho) => COLUNAS_CONTAS_RECEBER.filter((c) => !(cabecalho || []).includes(c));

export function isoDeData(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(texto ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function lerLinha(row) {
  const valor = Number(row['Valor']);
  return {
    cliente: String(row['Cliente'] ?? '').trim(),
    descricao: String(row['Descrição'] ?? '').trim(),
    emissao: isoDeData(row['Data de emissão']),
    vencimento: isoDeData(row['Data de vencimento']),
    valorCentavos: Number.isFinite(valor) ? Math.round(valor * 100) : NaN,
    situacao: String(row['Situação'] ?? '').trim(),
    nameLower: normalizeName(row['Cliente']),
    phoneKey: zapMatchKey(`${row['DDD'] ?? ''}${row['Telefone'] ?? ''}`),
    // A chave da linha vira o id do título (com o SHA-1 no script): rodar de novo não duplica.
    chave: [row['Cliente'], row['Descrição'], row['Data de emissão'], row['Data de vencimento'], row['Valor']]
      .map((v) => String(v ?? '')).join('|'),
  };
}

// Por que a linha não entra, ou null.
export function motivoFora(l) {
  if (l.situacao === 'Em andamento') return 'Em andamento (recorrência na Next Fit)';
  if (l.situacao !== 'Aberto') return `Situação ${l.situacao || 'vazia'}`;
  if (/no\s*limit/i.test(l.descricao)) return 'No Limit (recorrência na Next Fit)';
  if (!Number.isInteger(l.valorCentavos) || l.valorCentavos <= 0) return 'Valor inválido';
  if (!l.vencimento) return 'Vencimento inválido';
  return null;
}

const contem = (k, iso) => {
  if (!(k.startsAt instanceof Date) || !(k.endsAt instanceof Date) || !iso) return false;
  const t = new Date(`${iso}T12:00:00`).getTime();
  return t >= k.startsAt.getTime() && t <= k.endsAt.getTime();
};

// O contrato do cliente onde a parcela cai, ou null (avulsa). `contratos` são
// os do lead, com startsAt e endsAt como Date.
export function contratoDaLinha(l, contratos, planMap) {
  const planId = planMap?.[normalizeName(l.descricao)];
  if (!planId || planId === PLAN_SKIP || planId === PLAN_AS_TEXT) return null;
  const candidatos = (contratos || []).filter((k) => k.planId === planId && k.status !== 'cancelado');
  if (candidatos.length === 1) return candidatos[0];
  const naVigencia = candidatos.filter((k) => contem(k, l.emissao));
  return naVigencia.length === 1 ? naVigencia[0] : null;
}

export const rotuloNextFit = (iso) => `Next Fit, venc. ${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// O título sem o criadoEm, que o script põe com a hora do servidor.
export function tituloDaLinha({ linha, leadId, contratoId, ordem, tenantId }) {
  return {
    tenantId,
    leadId,
    contratoId: contratoId || null,
    rotulo: contratoId ? rotuloNextFit(linha.vencimento) : 'Avulsa',
    ordem: contratoId ? ordem : 1,
    valorCentavos: linha.valorCentavos,
    vencimento: linha.vencimento,
    status: 'aberto',
    criadoPorId: null,
    criadoPorNome: 'Importação Next Fit',
    descricao: linha.descricao.slice(0, 80),
    origem: 'nextfit',
  };
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/nextFitTitulos.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nextFitTitulos.js src/lib/__tests__/nextFitTitulos.test.js
git commit -m "feat: regras da importação das parcelas em aberto da Next Fit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: o título importado fica fora da comissão

**Files:**
- Modify: `src/lib/comissoes/calcular.js:83-84`
- Test: `src/lib/__tests__/comissoesCalcular.test.js` (no `describe('no recebimento', ...)`, perto da linha 93)

- [ ] **Step 1: Escreva o teste**, logo depois do teste "o título avulso (sem contrato) não vira linha":

```js
  it('o título importado da Next Fit não vira linha: foi comissionado lá', () => {
    const comImportado = [...titulos, { id: 't8', contratoId: 'k1', rotulo: 'Next Fit, venc. 11/2026', origem: 'nextfit', status: 'pago', recebimento: { valorCentavos: 30000, data: '2026-11-05' } }];
    const r = conta([regra('toda', { percentual: 10 })], { config: RECEBIMENTO, titulos: comImportado });
    expect(r.pessoas.flatMap((p) => p.vendas.map((v) => v.chave))).not.toContain('titulo:t8');
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comissoesCalcular.test.js`
Expected: FAIL no teste novo (`titulo:t8` aparece).

- [ ] **Step 3: Implemente**: em `src/lib/comissoes/calcular.js`, dentro do `.map((t) => {` de `linhasPorVenda`, como primeira linha do corpo:

```js
        // Importado da Next Fit (Financeiro B): vendido e comissionado lá.
        if (t.origem === 'nextfit') return null;
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comissoesCalcular.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/comissoes/calcular.js src/lib/__tests__/comissoesCalcular.test.js
git commit -m "feat: parcela importada da Next Fit fica fora da comissão por recebimento

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: o script

**Files:**
- Create: `scripts/import-titulos-next-fit.js`

O molde é o `scripts/sync-clientes-next-fit.js` (leia as linhas 1-140 antes): credenciais por `node --env-file`, conferência do tenant em `tenants/{id}`, pasta de saída em `~/Backups/next-fit-sync/` com `mode: 0o700`, arquivos com `mode: 0o600` e console só com contagens.

- [ ] **Step 1: Escreva o script**

```js
// Importa da Next Fit as parcelas em aberto (Financeiro B, spec
// docs/superpowers/specs/2026-12-01-financeiro-b-antigos-e-corrigir-design.md,
// Parte 2). Lê o export "Contas a receber", casa cada linha com o cliente por
// telefone e nome (as regras do acerto de 11/11) e cria os títulos em aberto,
// no contrato do aluno ou como avulsa. Fica de fora o No Limit e o que está
// "Em andamento": a Next Fit Pay continua cobrando esses.
// As regras moram em src/lib/nextFitTitulos.js, com teste.
//
// Uso (a credencial de administrador vem do .env.local do checkout principal):
//   node --env-file=/Users/johnnybittencourt/STRONIX-FIRMA/06-sistemas/stronilead/.env.local \
//     scripts/import-titulos-next-fit.js <tenantId> \
//     --arquivo=<contas-receber.xlsx> --planos=<plano-next-fit.json> [--apply]
//
//   - Sem --apply: só o relatório. (padrão)
//   - Com --apply: cria os títulos que ainda não existem. Rodar de novo não
//     duplica: o id do título sai da própria linha do export.
//
// O relatório sai em ~/Backups/next-fit-sync/<tenant>-titulos-<data>/, fora do
// repositório, porque leva nome e telefone. O console mostra só contagens.

import process from 'node:process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import admin from 'firebase-admin';
import * as XLSX from 'xlsx';
import { buildIndex, leadItem, matchOne } from '../src/lib/nextFitSync.js';
import { contratoDaLinha, faltamColunas, lerLinha, motivoFora, tituloDaLinha } from '../src/lib/nextFitTitulos.js';

const USO = 'Uso: node --env-file=<.env.local> scripts/import-titulos-next-fit.js <tenantId> --arquivo=<xlsx> --planos=<json> [--apply]';
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const APPLY = args.includes('--apply');
const TENANT = args.find((a) => !a.startsWith('--'));
const ARQUIVO = flag('arquivo');
const PLANOS = flag('planos');

const desconhecidas = args.filter((a) => a.startsWith('--') && a !== '--apply' && !/^--(arquivo|planos)=/.test(a));
if (desconhecidas.length || !TENANT || !ARQUIVO || !PLANOS) {
  console.error(`${desconhecidas.length ? `Opção desconhecida: ${desconhecidas.join(', ')}\n` : ''}${USO}\nO tenant é obrigatório. Não existe padrão.`);
  process.exit(1);
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');
if (!projectId || !clientEmail || !privateKey) {
  console.error('Faltam env vars: FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY');
  process.exit(1);
}
if (!admin.apps.length) admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
const db = admin.firestore();

const col = (name) => db.collection('artifacts').doc(TENANT).collection('public').doc('data').collection(name);
const readAll = async (name) => (await col(name).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const asDate = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null);
const idDoTitulo = (chave) => `nf-${crypto.createHash('sha1').update(chave).digest('hex').slice(0, 20)}`;

async function run() {
  if (!(await db.collection('tenants').doc(TENANT).get()).exists) {
    console.error(`Tenant "${TENANT}" não existe na coleção 'tenants'.`);
    process.exit(1);
  }

  // As datas do export são texto dd/mm/aaaa: lidas como vêm (raw), sem conversão de fuso.
  const wb = XLSX.read(fs.readFileSync(ARQUIVO), { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
  const faltam = faltamColunas(Object.keys(rows[0] || {}));
  if (faltam.length) {
    console.error(`O arquivo não é o export de Contas a receber da Next Fit. Faltam: ${faltam.join(', ')}`);
    process.exit(1);
  }
  const planMap = JSON.parse(fs.readFileSync(PLANOS, 'utf8'));

  const [leads, contratos, titulos] = await Promise.all([readAll('stronix_leads'), readAll('stronix_contratos'), readAll('stronix_titulos')]);
  const index = buildIndex(leads.map(leadItem));
  const contratosDoLead = new Map();
  for (const k of contratos) {
    if (!k.leadId) continue;
    if (!contratosDoLead.has(k.leadId)) contratosDoLead.set(k.leadId, []);
    contratosDoLead.get(k.leadId).push({ ...k, startsAt: asDate(k.startsAt), endsAt: asDate(k.endsAt) });
  }
  const existentes = new Set(titulos.map((t) => t.id));
  const maiorOrdem = new Map();
  for (const t of titulos) {
    if (t.contratoId) maiorOrdem.set(t.contratoId, Math.max(maiorOrdem.get(t.contratoId) ?? 0, Number(t.ordem) || 0));
  }

  const fora = [];
  const semCliente = [];
  const aCriar = [];
  const jaExistem = [];
  for (const row of rows) {
    const linha = lerLinha(row);
    const motivo = motivoFora(linha);
    if (motivo) { fora.push({ linha, motivo }); continue; }
    const r = matchOne({ cpfDigits: null, phoneKey: linha.phoneKey, nameLower: linha.nameLower }, index, { prefer: (it) => it.isClient });
    if (!r.item) { semCliente.push({ linha, motivo: r.kind === 'ambiguous' ? 'Homônimo' : 'Não achado' }); continue; }
    const id = idDoTitulo(linha.chave);
    if (existentes.has(id)) { jaExistem.push({ linha, id }); continue; }
    const leadId = r.item.id;
    const contrato = contratoDaLinha(linha, contratosDoLead.get(leadId), planMap);
    let ordem = 1;
    if (contrato) {
      ordem = (maiorOrdem.get(contrato.id) ?? 0) + 1;
      maiorOrdem.set(contrato.id, ordem);
    }
    existentes.add(id);
    aCriar.push({ id, linha, data: tituloDaLinha({ linha, leadId, contratoId: contrato?.id ?? null, ordem, tenantId: TENANT }) });
  }

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const outDir = path.join(os.homedir(), 'Backups', 'next-fit-sync', `${TENANT}-titulos-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const reais = (c) => (c / 100).toFixed(2).replace('.', ',');
  const txt = ({ linha }, extra = '') => `${linha.cliente} | ${linha.descricao} | venc. ${linha.vencimento ?? '?'} | R$ ${Number.isFinite(linha.valorCentavos) ? reais(linha.valorCentavos) : '?'}${extra}`;
  const noContrato = aCriar.filter((x) => x.data.contratoId);
  const avulsas = aCriar.filter((x) => !x.data.contratoId);
  const soma = (lista) => reais(lista.reduce((s, x) => s + x.data.valorCentavos, 0));
  // Recebido e Cancelado são a maior parte do arquivo e não interessam na lista; contam no total.
  const foraQueImporta = fora.filter((x) => !['Situação Recebido', 'Situação Cancelado'].includes(x.motivo));
  const relatorio = [
    `Importação de parcelas em aberto da Next Fit, ${TENANT}, ${stamp}`,
    `Linhas no arquivo: ${rows.length}`,
    `A criar no contrato: ${noContrato.length} (R$ ${soma(noContrato)})`,
    `A criar como avulsa: ${avulsas.length} (R$ ${soma(avulsas)})`,
    `Já importadas antes: ${jaExistem.length}`,
    `Sem cliente: ${semCliente.length}`,
    `Fora: ${fora.length}`,
    '',
    '## No contrato', ...noContrato.map((x) => txt(x, ` -> ${x.data.rotulo}`)),
    '', '## Avulsas', ...avulsas.map((x) => txt(x)),
    '', '## Sem cliente (não entram)', ...semCliente.map((x) => txt(x, ` -> ${x.motivo}`)),
    '', '## Fora (não entram, sem Recebido e Cancelado)', ...foraQueImporta.map((x) => txt(x, ` -> ${x.motivo}`)),
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'relatorio.txt'), relatorio, { mode: 0o600 });

  console.log(`No contrato: ${noContrato.length} · avulsas: ${avulsas.length} · já importadas: ${jaExistem.length} · sem cliente: ${semCliente.length} · fora: ${fora.length}`);
  console.log(`Relatório em ${outDir}`);

  if (!APPLY) { console.log('Sem --apply: nada foi gravado.'); return; }

  const { FieldValue } = admin.firestore;
  for (let i = 0; i < aCriar.length; i += 400) {
    const lote = db.batch();
    for (const x of aCriar.slice(i, i + 400)) lote.create(col('stronix_titulos').doc(x.id), { ...x.data, criadoEm: FieldValue.serverTimestamp() });
    await lote.commit();
    console.log(`Gravados ${Math.min(i + 400, aCriar.length)} de ${aCriar.length}`);
  }
}

run().catch((e) => {
  console.error('Falhou:', e?.code || '', e?.message || e);
  process.exit(1);
});
```

Duas linhas iguais no export (mesmo cliente, descrição, datas e valor) dariam o mesmo id; o `existentes.add(id)` faz a segunda cair em "já importadas" em vez de derrubar o lote no `create`.

- [ ] **Step 2: Confira que o script carrega sem banco**

Run: `node scripts/import-titulos-next-fit.js`
Expected: sai com o texto de uso e código 1, sem stack trace (os imports de `src/lib` e `api/` resolveram).

Run: `node scripts/import-titulos-next-fit.js stronix-crm-app --arquivo=x.xlsx --planos=y.json`
Expected: sai com "Faltam env vars", código 1.

NÃO rode com `--env-file`.

- [ ] **Step 3: Lint**

Run: `node_modules/.bin/eslint scripts/import-titulos-next-fit.js src/lib/nextFitTitulos.js`
Expected: sem erro.

- [ ] **Step 4: Commit**

```bash
git add scripts/import-titulos-next-fit.js
git commit -m "feat: script que importa da Next Fit as parcelas em aberto

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: documentação

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Acrescente** no fim da lista da seção "## Financeiro do cliente" do `CLAUDE.md`:

```markdown
- **Parcelas em aberto importadas da Next Fit** (Financeiro B, só STRONIX, spec `docs/superpowers/specs/2026-12-01-financeiro-b-antigos-e-corrigir-design.md`, Parte 2). O `scripts/import-titulos-next-fit.js <tenant> --arquivo=<contas-receber.xlsx> --planos=<plano-next-fit.json> [--apply]` lê o export "Contas a receber" e cria os títulos das linhas "Aberto", sem o No Limit e sem o "Em andamento" (a Next Fit Pay segue cobrando esses até a recorrência). O casamento é por telefone e nome, com as regras do acerto de 11/11 (o export não traz CPF), e homônimo ou não achado fica de fora. A parcela de plano cai no contrato do aluno com o plano da tabela (o único não cancelado, ou o único cuja vigência contém a emissão), com o rótulo "Next Fit, venc. MM/AAAA"; o resto vira avulsa com a descrição da Next Fit. O título leva `origem: 'nextfit'`, `criadoPorNome: 'Importação Next Fit'` e o id `nf-` mais o SHA-1 da linha, então rodar de novo não duplica. Fica fora da comissão por recebimento (`linhasPorVenda`) e conta na meta de Receita. As regras moram em `src/lib/nextFitTitulos.js`. O relatório sai em `~/Backups/next-fit-sync/`, fora do repositório. Roda no dia da virada, com export novo e o OK do Johnny; dali em diante a baixa dessas parcelas é só no Stronilead.
```

- [ ] **Step 2: Rode tudo**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde.

- [ ] **Step 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: importação das parcelas em aberto da Next Fit no CLAUDE.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Depois do merge (quem coordena, com o Johnny)

1. O Johnny escolhe o dia da virada e baixa um export novo de Contas a receber, com o período inteiro.
2. Rodar sem `--apply` com a tabela de planos de 11/11 (`~/Backups/next-fit-sync/stronix-crm-app-2026-11-11-20-36-30/plano-next-fit.json`) e mostrar as contagens e o relatório.
3. Só com o OK dele, rodar com `--apply`.
