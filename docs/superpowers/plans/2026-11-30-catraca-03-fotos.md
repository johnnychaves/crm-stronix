# Fotos pela catraca, PR 3: as fotos dos alunos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A foto que a Next Fit já tem de cada aluno (a de perfil e, na falta dela, a do cadastro facial) entra no avatar do Stronilead sozinha, sem trocar a foto que alguém pôs à mão. A academia pode desligar a foto facial e apagar as que entraram por ela.

**Architecture:** O programa da catraca lê os endereços das fotos no `banco.db3` e manda só os de alunos ligados e só o que mudou. O servidor (`POST /api/zap`, ação `catraca-fotos`) confere o endereço (só o armazenamento da Next Fit), baixa com limites, grava no Storage pelo Admin SDK num objeto próprio (`avatar-nextfit.jpg`) e preenche os campos de foto do lead, com `photoSource` dizendo de onde a foto veio. A ficha passa a marcar `photoSource: 'manual'` no upload e na remoção à mão, e o servidor nunca mexe numa foto manual. O gestor tem a chave da foto facial e a remoção em massa na tela da catraca.

**Tech Stack:** firebase-admin (Firestore e Storage), `fetch` do Node 22, Vitest (jsdom na tela), React 19.

**Spec:** `docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md`. **Visão geral:** `2026-11-30-catraca-00-visao-geral.md`. Depende do PR 1 (servidor) e do PR 2 (programa) na `main`.

**Antes de começar:** o Johnny cadastra `FIREBASE_STORAGE_BUCKET` na Vercel (Production e Preview), com o nome do bucket do projeto `crm-stronix`, o mesmo do `storageBucket` da configuração do app (`src/lib/firebase.js`). Sem ela, a ação `catraca-fotos` responde 503 e nada é gravado.

---

## Tarefa 0: Branch e linha de base

- [ ] **Passo 1: Criar a branch a partir da main (com os PRs 1 e 2 mergeados)**

```bash
git fetch origin main
git switch -c claude/catraca-fotos origin/main
npm ci
```

- [ ] **Passo 2: Confirmar a linha de base**

Run: `npx vitest run api/__tests__/catracaRoute.test.js catraca`
Expected: PASS. Se um dos dois não existir, um PR anterior ainda não entrou: pare e avise o Johnny.

---

## Tarefa 1: O Storage no Admin SDK e as contagens num lugar só

**Files:**
- Modify: `api/_firebaseAdmin.js`
- Modify: `api/_catracaBase.js`
- Modify: `api/_catraca.js`

- [ ] **Passo 1: O bucket no Admin SDK**

Em `api/_firebaseAdmin.js`, troque o `admin.initializeApp({ credential: ... })` por:

```js
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId,
      clientEmail,
      privateKey
    }),
    // Só as fotos da catraca usam o Storage pelo servidor (api/_catracaFotos.js).
    // Sem a variável, o Storage fica sem bucket padrão e a ação responde 503.
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET || undefined
  });
```

e, depois de `export const adminAuth = admin.auth();`:

```js
// O bucket padrão do Storage. Chamado na hora do uso, para as funções que não
// mexem com foto nunca carregarem o cliente do Storage.
export const adminBucket = () => admin.storage().bucket();
```

- [ ] **Passo 2: Levar `somarContagens` para a base**

O handler das fotos também soma as contagens do dia, e o `_catracaFotos.js` não deve importar o `_catraca.js`, porque o roteador importa o arquivo das fotos. Recorte a função `somarContagens` do fim de `api/_catraca.js` e cole no fim de `api/_catracaBase.js`, exportada:

```js
// As contagens do dia, na tela de Conexões. Ficam em
// integrations.catraca.contagens.<AAAA-MM-DD>, somadas com FieldValue.increment.
// Cada dia ocupa umas dezenas de bytes, e o documento da academia aguenta anos.
export async function somarContagens(tenantId, porDia) {
  const dias = Object.keys(porDia);
  if (dias.length === 0) return;
  const somar = admin.firestore.FieldValue.increment;
  const contagens = Object.fromEntries(dias.map((d) => [d, Object.fromEntries(Object.entries(porDia[d]).map(([campo, n]) => [campo, somar(n)]))]));
  await tenantRef(tenantId).set({ integrations: { catraca: { contagens } } }, { merge: true });
}
```

Em `api/_catracaBase.js`, troque `import { adminDb, verifyRequest } from './_firebaseAdmin.js';` por:

```js
import { admin, adminDb, verifyRequest } from './_firebaseAdmin.js';
```

Em `api/_catraca.js`, acrescente `somarContagens` ao import de `./_catracaBase.js`.

- [ ] **Passo 3: Rodar os testes da rota**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: PASS em todos (nada mudou de comportamento).

- [ ] **Passo 4: Commit**

```bash
git add api/_firebaseAdmin.js api/_catracaBase.js api/_catraca.js
git commit -m "refactor: bucket do Storage no Admin SDK e contagens da catraca na base"
```

---

## Tarefa 2: O endereço, o download e a decisão (arquivo puro)

**Files:**
- Modify: `api/_catracaMensagens.js`
- Create: `api/_catracaFoto.js`
- Create: `api/__tests__/catracaFoto.test.js`

- [ ] **Passo 1: Os textos e o limite**

Em `api/_catracaMensagens.js`, dentro de `CATRACA_MENSAGENS`, acrescente:

```js
  fotos: 'Envie de 1 a 10 fotos, cada uma com o código do cliente, o endereço e a origem (perfil ou facial).',
  fotosDesligadas: 'As fotos pela catraca ainda não estão ligadas no servidor.',
```

e troque a linha de `MAXIMOS` por:

```js
export const MAXIMOS = Object.freeze({ passagens: 500, clientes: 5000, rotulos: 500, fotos: 10 });
```

- [ ] **Passo 2: Escrever o teste que falha**

`api/__tests__/catracaFoto.test.js`:

```js
import { describe, it, expect } from 'vitest';
import {
  enderecoPermitido, ehJpeg, baixarJpeg, decidirFoto, lerFotos, caminhoDaFoto, urlDeDownload, ORIGEM_DA_FOTO, MAX_FOTO_BYTES,
} from '../_catracaFoto.js';

const BOA = 'https://axabc123xyz.compat.objectstorage.sa-saopaulo-1.oraclecloud.com/nextfitprod/clientes/123/foto.jpg';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
const resposta = (corpo, { status = 200, headers = {} } = {}) => new Response(corpo, { status, headers });

describe('enderecoPermitido', () => {
  it('aceita só https no armazenamento da Next Fit, no bucket nextfitprod', () => {
    expect(enderecoPermitido(BOA)).toBe(true);
    expect(enderecoPermitido(BOA.replace('https:', 'http:'))).toBe(false);
    expect(enderecoPermitido(BOA.replace('/nextfitprod/', '/outro/'))).toBe(false);
    expect(enderecoPermitido(BOA.replace('sa-saopaulo-1', 'us-ashburn-1'))).toBe(false);
    expect(enderecoPermitido('https://169.254.169.254/nextfitprod/x.jpg')).toBe(false);
    expect(enderecoPermitido('https://evil.com/axabc123xyz.compat.objectstorage.sa-saopaulo-1.oraclecloud.com/nextfitprod/x.jpg')).toBe(false);
    expect(enderecoPermitido(BOA.replace('https://', 'https://user:pass@'))).toBe(false);
    expect(enderecoPermitido(BOA.replace('.com/', '.com:8443/'))).toBe(false);
    expect(enderecoPermitido(`${BOA}${'a'.repeat(2100)}`)).toBe(false);
    expect(enderecoPermitido('não é endereço')).toBe(false);
  });
});

describe('ehJpeg', () => {
  it('confere os três primeiros bytes', () => {
    expect(ehJpeg(JPEG)).toBe(true);
    expect(ehJpeg(Buffer.from('<html>'))).toBe(false);
    expect(ehJpeg(Buffer.from([0xff, 0xd8]))).toBe(false);
  });
});

describe('baixarJpeg', () => {
  it('baixa o JPEG e não segue redirecionamento', async () => {
    let opcoes = null;
    const r = await baixarJpeg(BOA, { fetch: async (_url, o) => { opcoes = o; return resposta(JPEG); } });
    expect(r).toEqual({ ok: true, bytes: JPEG });
    expect(opcoes.redirect).toBe('manual');
    expect(opcoes.signal).toBeInstanceOf(AbortSignal);
  });

  it('recusa redirecionamento, erro, arquivo grande demais, o que não é JPEG e falha de rede', async () => {
    const motivo = async (fetch) => (await baixarJpeg(BOA, { fetch })).motivo;
    expect(await motivo(async () => resposta(null, { status: 302, headers: { location: 'https://x' } }))).toBe('resposta');
    expect(await motivo(async () => resposta('x', { status: 404 }))).toBe('resposta');
    expect(await motivo(async () => resposta(JPEG, { headers: { 'content-length': String(MAX_FOTO_BYTES + 1) } }))).toBe('grande');
    expect(await motivo(async () => resposta(Buffer.concat([JPEG, Buffer.alloc(MAX_FOTO_BYTES)])))).toBe('grande');
    expect(await motivo(async () => resposta('<html>'))).toBe('nao-jpeg');
    expect(await motivo(async () => { throw new TypeError('fetch failed'); })).toBe('rede');
  });
});

describe('decidirFoto', () => {
  const item = { url: BOA, origem: 'perfil' };

  it('grava quando o aluno não tem foto', () => {
    expect(decidirFoto({ lead: {}, ...item, usarFotoFacial: true })).toBe('gravar');
  });

  it('nunca mexe na foto posta à mão, nem na antiga sem origem, nem na removida à mão', () => {
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'manual' }, ...item, usarFotoFacial: true })).toBe('foto-manual');
    expect(decidirFoto({ lead: { photoUrl: 'u' }, ...item, usarFotoFacial: true })).toBe('foto-manual');
    expect(decidirFoto({ lead: { photoUrl: null, photoSource: 'manual' }, ...item, usarFotoFacial: true })).toBe('foto-manual');
  });

  it('o mesmo endereço é igual, e a facial não troca a de perfil', () => {
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'nextfit-perfil', photoSourceUrl: BOA }, ...item, usarFotoFacial: true })).toBe('igual');
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'nextfit-perfil', photoSourceUrl: 'outra' }, url: BOA, origem: 'facial', usarFotoFacial: true })).toBe('ja-tem-perfil');
  });

  it('a de perfil troca a facial, e a facial desligada é pulada', () => {
    expect(decidirFoto({ lead: { photoUrl: 'u', photoSource: 'nextfit-facial', photoSourceUrl: 'outra' }, ...item, usarFotoFacial: true })).toBe('gravar');
    expect(decidirFoto({ lead: {}, url: BOA, origem: 'facial', usarFotoFacial: false })).toBe('facial-desligada');
  });
});

describe('lerFotos', () => {
  const ok = { idCliente: 7, url: BOA, origem: 'perfil' };

  it('aceita de 1 a 10 itens no formato e devolve só os três campos', () => {
    expect(lerFotos({ fotos: [{ ...ok, lixo: 1 }] }).value).toEqual([ok]);
  });

  it('recusa o lote fora do formato', () => {
    const recusa = (corpo) => lerFotos(corpo).refusal?.body?.field;
    expect(recusa({ fotos: [] })).toBe('fotos');
    expect(recusa({})).toBe('fotos');
    expect(recusa({ fotos: Array.from({ length: 11 }, (_, i) => ({ ...ok, idCliente: i + 1 })) })).toBe('fotos');
    expect(recusa({ fotos: [{ ...ok, idCliente: 0 }] })).toBe('fotos');
    expect(recusa({ fotos: [{ ...ok, origem: 'outra' }] })).toBe('fotos');
    expect(recusa({ fotos: [{ ...ok, url: 5 }] })).toBe('fotos');
    expect(recusa({ fotos: [ok, ok] })).toBe('fotos');
  });
});

describe('onde a foto fica', () => {
  it('num objeto próprio, ao lado do avatar posto à mão', () => {
    expect(caminhoDaFoto('acad', 'l1')).toBe('tenants/acad/leads/l1/avatar-nextfit.jpg');
    expect(urlDeDownload('b.appspot.com', 'tenants/acad/leads/l1/avatar-nextfit.jpg', 'tk'))
      .toBe('https://firebasestorage.googleapis.com/v0/b/b.appspot.com/o/tenants%2Facad%2Fleads%2Fl1%2Favatar-nextfit.jpg?alt=media&token=tk');
    expect(ORIGEM_DA_FOTO).toEqual({ perfil: 'nextfit-perfil', facial: 'nextfit-facial' });
  });
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaFoto.test.js`
Expected: FAIL, módulo `../_catracaFoto.js` não encontrado.

- [ ] **Passo 4: Implementar**

`api/_catracaFoto.js`:

```js
// As fotos da catraca: o endereço que o servidor aceita baixar, o download com
// limites e a decisão de gravar. Sem Firestore nem Storage: o handler
// (_catracaFotos.js) lê e grava.
//
// O servidor só baixa do armazenamento da Next Fit (Oracle Cloud em São Paulo,
// bucket nextfitprod), com https, sem seguir redirecionamento, em até 5 s e até
// 2 MB, e só se o arquivo começar como JPEG. Assim uma chave vazada não consegue
// apontar o servidor para um endereço interno nem fazê-lo baixar qualquer coisa.
import { invalidData } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG, MAXIMOS } from './_catracaMensagens.js';

export const MAX_FOTO_BYTES = 2 * 1024 * 1024;
export const TEMPO_FOTO_MS = 5000;
const MAX_URL = 2048;
const HOST_RE = /^[a-z0-9]{6,40}\.compat\.objectstorage\.sa-saopaulo-\d\.oraclecloud\.com$/;

export const ORIGEM_DA_FOTO = Object.freeze({ perfil: 'nextfit-perfil', facial: 'nextfit-facial' });

export function enderecoPermitido(texto) {
  if (typeof texto !== 'string' || texto.length > MAX_URL) return false;
  let url;
  try {
    url = new URL(texto);
  } catch {
    return false;
  }
  return url.protocol === 'https:' && !url.username && !url.password && url.port === ''
    && HOST_RE.test(url.hostname) && url.pathname.startsWith('/nextfitprod/');
}

export const ehJpeg = (bytes) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

// Devolve { ok: true, bytes } ou { ok: false, motivo }, sem lançar.
export async function baixarJpeg(url, { fetch = globalThis.fetch } = {}) {
  let res;
  try {
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TEMPO_FOTO_MS) });
  } catch {
    return { ok: false, motivo: 'rede' };
  }
  if (res.status !== 200 || !res.body) return { ok: false, motivo: 'resposta' };
  if (Number(res.headers.get('content-length')) > MAX_FOTO_BYTES) return { ok: false, motivo: 'grande' };
  const partes = [];
  let total = 0;
  try {
    const leitor = res.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.length;
      if (total > MAX_FOTO_BYTES) {
        await leitor.cancel().catch(() => {});
        return { ok: false, motivo: 'grande' };
      }
      partes.push(value);
    }
  } catch {
    return { ok: false, motivo: 'rede' };
  }
  const bytes = Buffer.concat(partes);
  return ehJpeg(bytes) ? { ok: true, bytes } : { ok: false, motivo: 'nao-jpeg' };
}

// 'gravar', ou o motivo de não gravar. A foto posta à mão (photoSource
// 'manual', ou foto sem origem nenhuma, de antes deste PR) nunca é trocada, e a
// remoção à mão também marca 'manual'. A de perfil troca a facial; a facial
// nunca troca a de perfil.
export function decidirFoto({ lead, url, origem, usarFotoFacial }) {
  if (origem === 'facial' && !usarFotoFacial) return 'facial-desligada';
  if (lead.photoSource === 'manual' || (lead.photoUrl && !lead.photoSource)) return 'foto-manual';
  if (lead.photoSourceUrl === url) return 'igual';
  if (origem === 'facial' && lead.photoUrl && lead.photoSource === ORIGEM_DA_FOTO.perfil) return 'ja-tem-perfil';
  return 'gravar';
}

const idValido = (n) => Number.isInteger(n) && n >= 1 && n <= 2147483647;

// O pedido catraca-fotos. O lote fora do formato é recusado inteiro (o programa
// nunca o manda); endereço fora da lista é decidido item a item, no handler.
export function lerFotos(body) {
  const lista = body?.fotos;
  const recusa = { refusal: invalidData('fotos', MSG.fotos) };
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.fotos) return recusa;
  const vistos = new Set();
  const saida = [];
  for (const f of lista) {
    if (!idValido(f?.idCliente) || vistos.has(f.idCliente)) return recusa;
    if (typeof f.url !== 'string' || !f.url || f.url.length > MAX_URL) return recusa;
    if (!Object.hasOwn(ORIGEM_DA_FOTO, f.origem)) return recusa;
    vistos.add(f.idCliente);
    saida.push({ idCliente: f.idCliente, url: f.url, origem: f.origem });
  }
  return { value: saida };
}

// Objeto próprio, ao lado do avatar.jpg da ficha: a foto da catraca nunca
// sobrescreve o arquivo de uma foto posta à mão, nem a URL dela.
export const caminhoDaFoto = (tenantId, leadId) => `tenants/${tenantId}/leads/${leadId}/avatar-nextfit.jpg`;

export const urlDeDownload = (bucket, caminho, token) =>
  `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(caminho)}?alt=media&token=${token}`;
```

- [ ] **Passo 5: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaFoto.test.js`
Expected: PASS em todos.

- [ ] **Passo 6: Commit**

```bash
git add api/_catracaMensagens.js api/_catracaFoto.js api/__tests__/catracaFoto.test.js
git commit -m "feat: endereço, download e decisão das fotos da catraca"
```

---

## Tarefa 3: As ações das fotos no servidor

**Files:**
- Create: `api/_catracaFotos.js`
- Modify: `api/_catraca.js` (roteador)
- Modify: `api/__tests__/catracaRoute.test.js`

- [ ] **Passo 1: O bucket falso no teste da rota**

Em `api/__tests__/catracaRoute.test.js`:

1. No `vi.hoisted`, acrescente `bucket: null` ao objeto `ctx`.
2. No `vi.mock('../_firebaseAdmin.js', ...)`, acrescente ao objeto devolvido:

```js
    adminBucket: () => ctx.bucket,
```

3. Depois dos `await import` do topo, acrescente o bucket falso e o dia do relógio do arquivo:

```js
const { hojeEmBrasilia: hojeDaRota } = await import('../../src/lib/faltosos/dias.js');

// O Storage do Admin SDK, só no que as fotos usam: file(caminho).save e .delete.
function criarBucket() {
  const arquivos = new Map();
  return {
    name: 'crm-teste.appspot.com',
    arquivos,
    file: (caminho) => ({
      save: async (bytes, opcoes) => { arquivos.set(caminho, { bytes, opcoes }); },
      delete: async ({ ignoreNotFound } = {}) => {
        if (!arquivos.has(caminho) && !ignoreNotFound) throw Object.assign(new Error('No such object'), { code: 404 });
        arquivos.delete(caminho);
      },
    }),
  };
}
```

Se o arquivo já importa `hojeEmBrasilia` com outro nome, use o que existe.

4. No `beforeEach`, acrescente `ctx.bucket = criarBucket();`.

- [ ] **Passo 2: Escrever os testes, que falham**

No fim de `api/__tests__/catracaRoute.test.js`:

```js
describe('catraca-fotos', () => {
  const URL_FOTO = 'https://axabc123xyz.compat.objectstorage.sa-saopaulo-1.oraclecloud.com/nextfitprod/clientes/7/foto.jpg';
  const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const foto = (extra = {}) => ({ idCliente: 7, url: URL_FOTO, origem: 'perfil', ...extra });
  const lead = () => ctx.banco.ler(A('stronix_leads', 'l1'));
  const vinculo = (idCliente, leadId) => ctx.banco.semear(A('stronix_catraca_vinculos', idCliente), {
    idCliente, leadId, por: 'cpf', ativo: true, semVinculo: false, conflito: false,
  });
  const semear = (dadosDoLead = {}) => {
    vinculo(7, 'l1');
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana Teste', ...dadosDoLead });
  };
  const contagensDeHoje = () => ctx.banco.ler('tenants/acad').integrations.catraca.contagens?.[hojeDaRota()];
  let baixados;

  beforeEach(() => {
    vi.stubEnv('FIREBASE_STORAGE_BUCKET', 'crm-teste.appspot.com');
    baixados = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => { baixados.push(url); return new Response(JPEG); }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('baixa, grava no objeto próprio e preenche a foto do aluno com a origem', async () => {
    semear();
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, gravadas: 1, iguais: 0, puladas: 0, falharam: 0, resultados: [{ idCliente: 7, resultado: 'gravada' }] });
    const salvo = ctx.bucket.arquivos.get('tenants/acad/leads/l1/avatar-nextfit.jpg');
    expect(salvo.bytes).toEqual(JPEG);
    expect(salvo.opcoes).toMatchObject({ contentType: 'image/jpeg', resumable: false });
    const token = salvo.opcoes.metadata.metadata.firebaseStorageDownloadTokens;
    expect(lead()).toMatchObject({
      photoUrl: `https://firebasestorage.googleapis.com/v0/b/crm-teste.appspot.com/o/tenants%2Facad%2Fleads%2Fl1%2Favatar-nextfit.jpg?alt=media&token=${token}`,
      photoPath: 'tenants/acad/leads/l1/avatar-nextfit.jpg',
      photoSource: 'nextfit-perfil',
      photoSourceUrl: URL_FOTO,
    });
    expect(lead().photoUpdatedAt).toBeInstanceOf(Date);
    expect(contagensDeHoje()).toEqual({ fotosGravadas: 1 });
  });

  it('a mesma foto de novo é igual e não baixa nada', async () => {
    semear({ photoUrl: 'u', photoSource: 'nextfit-perfil', photoSourceUrl: URL_FOTO });
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.corpo).toMatchObject({ gravadas: 0, iguais: 1, resultados: [{ idCliente: 7, resultado: 'igual' }] });
    expect(baixados).toEqual([]);
  });

  it('foto posta à mão nunca é trocada', async () => {
    semear({ photoUrl: 'manual-url', photoSource: 'manual' });
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.corpo.resultados).toEqual([{ idCliente: 7, resultado: 'pulada', motivo: 'foto-manual' }]);
    expect(lead().photoUrl).toBe('manual-url');
    expect(contagensDeHoje()).toEqual({ fotosPuladas: 1 });
  });

  it('sem vínculo, endereço fora da lista e facial desligada são pulados, item a item', async () => {
    semear();
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: null, usarFotoFacial: false } } }));
    vinculo(8, 'l1');
    vinculo(9, 'l1');
    const r = await chamar('catraca-fotos', {
      fotos: [foto({ idCliente: 99 }), foto({ idCliente: 8, url: 'https://evil.com/nextfitprod/x.jpg' }), foto({ idCliente: 9, origem: 'facial' })],
    });
    expect(r.corpo.resultados).toEqual([
      { idCliente: 99, resultado: 'pulada', motivo: 'sem-vinculo' },
      { idCliente: 8, resultado: 'pulada', motivo: 'endereco' },
      { idCliente: 9, resultado: 'pulada', motivo: 'facial-desligada' },
    ]);
    expect(baixados).toEqual([]);
  });

  it('download que falha é contado como falha, e o resto do lote segue', async () => {
    semear();
    vinculo(8, 'l2');
    ctx.banco.semear(A('stronix_leads', 'l2'), { name: 'Bia Teste' });
    globalThis.fetch = vi.fn(async (url) => (url.includes('/7/') ? new Response('<html>') : new Response(JPEG)));
    const r = await chamar('catraca-fotos', { fotos: [foto(), foto({ idCliente: 8, url: URL_FOTO.replace('/7/', '/8/') })] });
    expect(r.corpo).toMatchObject({ gravadas: 1, falharam: 1 });
    expect(r.corpo.resultados[0]).toEqual({ idCliente: 7, resultado: 'falhou', motivo: 'nao-jpeg' });
    expect(lead().photoUrl).toBeUndefined();
  });

  it('a foto posta à mão durante o download vence', async () => {
    semear();
    globalThis.fetch = vi.fn(async () => {
      ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana Teste', photoUrl: 'manual-url', photoSource: 'manual' });
      return new Response(JPEG);
    });
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.corpo.resultados).toEqual([{ idCliente: 7, resultado: 'pulada', motivo: 'foto-manual' }]);
    expect(lead().photoUrl).toBe('manual-url');
  });

  it('sem o bucket configurado: 503, sem gravar nada', async () => {
    semear();
    vi.stubEnv('FIREBASE_STORAGE_BUCKET', '');
    const r = await chamar('catraca-fotos', { fotos: [foto()] });
    expect(r.status).toBe(503);
    expect(r.corpo.error).toBe('fotos_desligadas');
    expect(baixados).toEqual([]);
  });

  it('lote fora do formato: 400; e o limite por hora: 429', async () => {
    expect((await chamar('catraca-fotos', { fotos: [] })).status).toBe(400);
    ctx.limite.ok = false;
    expect((await chamar('catraca-fotos', { fotos: [foto()] })).status).toBe(429);
    expect(ctx.limite.chamadas).toContain('catraca-fotos:acad');
  });
});

describe('catraca-remover-fotos-faciais', () => {
  const caminho = (id) => `tenants/acad/leads/${id}/avatar-nextfit.jpg`;
  const gestorChama = () => {
    ctx.auth = { uid: 'g1', tenantId: 'acad' };
    ctx.admin = true;
    return chamar('catraca-remover-fotos-faciais', {}, { chave: null });
  };

  it('apaga só as fotos faciais (objeto e campos) e desliga a foto facial', async () => {
    ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'u1', photoPath: caminho('f1'), photoSource: 'nextfit-facial', photoSourceUrl: 'x' });
    ctx.banco.semear(A('stronix_leads', 'p1'), { photoUrl: 'u2', photoPath: caminho('p1'), photoSource: 'nextfit-perfil', photoSourceUrl: 'y' });
    ctx.banco.semear(A('stronix_leads', 'm1'), { photoUrl: 'u3', photoPath: 'tenants/acad/leads/m1/avatar.jpg', photoSource: 'manual' });
    await ctx.bucket.file(caminho('f1')).save(Buffer.from([1]), {});
    await ctx.bucket.file(caminho('p1')).save(Buffer.from([1]), {});

    const r = await gestorChama();
    expect(r).toEqual({ status: 200, corpo: { ok: true, removidas: 1 } });
    expect(ctx.banco.ler(A('stronix_leads', 'f1'))).toMatchObject({ photoUrl: null, photoPath: null, photoSource: null, photoSourceUrl: null });
    expect(ctx.banco.ler(A('stronix_leads', 'p1')).photoSource).toBe('nextfit-perfil');
    expect(ctx.banco.ler(A('stronix_leads', 'm1')).photoSource).toBe('manual');
    expect(ctx.bucket.arquivos.has(caminho('f1'))).toBe(false);
    expect(ctx.bucket.arquivos.has(caminho('p1'))).toBe(true);
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.usarFotoFacial).toBe(false);
  });

  it('objeto que já não existe no Storage não trava a remoção', async () => {
    ctx.banco.semear(A('stronix_leads', 'f1'), { photoUrl: 'u1', photoPath: caminho('f1'), photoSource: 'nextfit-facial' });
    expect((await gestorChama()).corpo).toEqual({ ok: true, removidas: 1 });
  });

  it('só o gestor: sem login, não vale', async () => {
    expect((await chamar('catraca-remover-fotos-faciais')).status).toBe(401);
  });
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js -t "fotos"`
Expected: FAIL (as duas ações respondem 400 "Ação inválida").

- [ ] **Passo 4: Implementar**

`api/_catracaFotos.js`:

```js
// As fotos dos alunos pela catraca, em POST /api/zap:
// - catraca-fotos (programa, chave ctk_): até 10 endereços de foto da Next Fit;
//   o servidor baixa, grava no Storage e preenche a foto do aluno;
// - catraca-remover-fotos-faciais (gestor, ID token): apaga as fotos que vieram
//   do cadastro facial e desliga a foto facial.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { randomUUID } from 'node:crypto';
import { admin, adminDb, adminBucket } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import {
  PATHS, LIMITES, abrirComoGestor, abrirPelaChave, colecaoDaAcademia, responder, somarContagens, tenantRef,
} from './_catracaBase.js';
import {
  baixarJpeg, caminhoDaFoto, decidirFoto, enderecoPermitido, lerFotos, ORIGEM_DA_FOTO, urlDeDownload,
} from './_catracaFoto.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';

const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const LOTE_REMOCAO = 400;

// Uma foto: vínculo, aluno, decisão, download, Storage e, numa transação que
// confere de novo a decisão, os campos do aluno. A foto posta à mão no meio do
// download vence.
async function gravarUmaFoto({ tenantId, usarFotoFacial, bucket, item }) {
  const vinculo = await colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(item.idCliente)).get();
  const leadId = vinculo.exists ? vinculo.data().leadId : null;
  if (!leadId) return { resultado: 'pulada', motivo: 'sem-vinculo' };
  if (!enderecoPermitido(item.url)) return { resultado: 'pulada', motivo: 'endereco' };

  const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
  const snap = await leadRef.get();
  if (!snap.exists) return { resultado: 'pulada', motivo: 'sem-aluno' };
  const antes = decidirFoto({ lead: snap.data(), url: item.url, origem: item.origem, usarFotoFacial });
  if (antes === 'igual') return { resultado: 'igual' };
  if (antes !== 'gravar') return { resultado: 'pulada', motivo: antes };

  const baixado = await baixarJpeg(item.url);
  if (!baixado.ok) return { resultado: 'falhou', motivo: baixado.motivo };

  const caminho = caminhoDaFoto(tenantId, leadId);
  const token = randomUUID();
  await bucket.file(caminho).save(baixado.bytes, {
    contentType: 'image/jpeg',
    resumable: false,
    metadata: { cacheControl: 'private, max-age=3600', metadata: { firebaseStorageDownloadTokens: token } },
  });

  const final = await adminDb.runTransaction(async (tx) => {
    const atual = await tx.get(leadRef);
    if (!atual.exists) return 'sem-aluno';
    const decisao = decidirFoto({ lead: atual.data(), url: item.url, origem: item.origem, usarFotoFacial });
    if (decisao !== 'gravar') return decisao;
    tx.update(leadRef, {
      photoUrl: urlDeDownload(bucket.name, caminho, token),
      photoPath: caminho,
      photoUpdatedAt: SERVER_TS(),
      photoSource: ORIGEM_DA_FOTO[item.origem],
      photoSourceUrl: item.url,
    });
    return 'gravar';
  });
  if (final === 'gravar') return { resultado: 'gravada' };
  if (final === 'igual') return { resultado: 'igual' };
  return { resultado: 'pulada', motivo: final };
}

export async function handleFotos(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, catraca } = acesso;
    if (!process.env.FIREBASE_STORAGE_BUCKET) return responder(res, refusal(503, 'fotos_desligadas', MSG.fotosDesligadas));
    const limite = await checkRateLimit(`catraca-fotos:${tenantId}`, LIMITES.fotos);
    if (!limite.ok) return responder(res, refusal(429, 'limite', MSG.rateLimited));
    const lido = lerFotos(req.body);
    if (lido.refusal) return responder(res, lido.refusal);

    const bucket = adminBucket();
    const usarFotoFacial = catraca.usarFotoFacial !== false;
    const resultados = [];
    // Uma por vez: são no máximo 10, e o download é o que demora.
    for (const item of lido.value) {
      resultados.push({ idCliente: item.idCliente, ...(await gravarUmaFoto({ tenantId, usarFotoFacial, bucket, item })) });
    }
    const contar = (r) => resultados.filter((x) => x.resultado === r).length;
    const corpo = { ok: true, gravadas: contar('gravada'), iguais: contar('igual'), puladas: contar('pulada'), falharam: contar('falhou'), resultados };
    const doDia = {};
    if (corpo.gravadas) doDia.fotosGravadas = corpo.gravadas;
    if (corpo.puladas) doDia.fotosPuladas = corpo.puladas;
    if (Object.keys(doDia).length) await somarContagens(tenantId, { [hojeEmBrasilia()]: doDia });
    return res.status(200).json(corpo);
  } catch (e) {
    throw scrubbedError('catraca-fotos', e);
  }
}

// Apaga as fotos que vieram do cadastro facial (objeto e campos) e desliga a
// foto facial antes, para o programa não mandar outras no meio. A de perfil e a
// posta à mão ficam.
export async function handleRemoverFaciais(req, res) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    await tenantRef(tenantId).set({ integrations: { catraca: { usarFotoFacial: false } } }, { merge: true });

    const leads = colecaoDaAcademia(tenantId, PATHS.LEADS);
    const snap = await leads.where('photoSource', '==', ORIGEM_DA_FOTO.facial).get();
    const bucket = adminBucket();
    for (let i = 0; i < snap.docs.length; i += LOTE_REMOCAO) {
      const parte = snap.docs.slice(i, i + LOTE_REMOCAO);
      await Promise.all(parte.map((d) => (d.data().photoPath ? bucket.file(d.data().photoPath).delete({ ignoreNotFound: true }) : null)));
      const lote = adminDb.batch();
      for (const d of parte) {
        lote.update(leads.doc(d.id), { photoUrl: null, photoPath: null, photoSource: null, photoSourceUrl: null, photoUpdatedAt: SERVER_TS() });
      }
      await lote.commit();
    }
    return res.status(200).json({ ok: true, removidas: snap.docs.length });
  } catch (e) {
    throw scrubbedError('catraca-remover-fotos-faciais', e);
  }
}
```

No roteador `handleCatraca` de `api/_catraca.js`, acrescente o import:

```js
import { handleFotos, handleRemoverFaciais } from './_catracaFotos.js';
```

e, antes da linha `if (GESTOR.has(acao))`:

```js
  if (acao === 'catraca-fotos') return handleFotos(req, res);
  if (acao === 'catraca-remover-fotos-faciais') return handleRemoverFaciais(req, res);
```

- [ ] **Passo 5: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js api/__tests__/catracaFoto.test.js api/__tests__/catracaWiring.test.js api/__tests__/zapRoute.test.js`
Expected: PASS em todos.

- [ ] **Passo 6: O Sentry**

Run: `npm run verificar:sentry`
Expected: verde. O erro inesperado das duas ações sobe pelo `scrubbedError`, só com o nome da ação e o código.

- [ ] **Passo 7: Commit**

```bash
git add api/_catracaFotos.js api/_catraca.js api/__tests__/catracaRoute.test.js
git commit -m "feat: fotos dos alunos pela catraca e remoção das fotos faciais"
```

---

## Tarefa 4: A ficha marca a foto posta à mão

**Files:**
- Modify: `src/views/LeadProfileView.jsx` (linhas 249 e 271)
- Create: `src/lib/__tests__/fotoManual.sweep.test.js`

A foto subida ou removida na ficha passa a gravar `photoSource: 'manual'`. Assim o servidor sabe que alguém decidiu à mão, e a foto da Next Fit nunca volta por cima, nem depois de uma remoção. A ficha é o único lugar do app que grava a foto do lead (conferido com `grep -rn "photoUrl:" src api`).

- [ ] **Passo 1: Escrever o teste que falha**

`src/lib/__tests__/fotoManual.sweep.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// A foto do lead só é gravada na ficha (upload e remoção). As duas gravações
// marcam photoSource 'manual', senão o programa da catraca troca a foto que
// alguém escolheu (api/_catracaFoto.js, decidirFoto).
const FICHA = readFileSync(new URL('../../views/LeadProfileView.jsx', import.meta.url), 'utf8');

describe('foto do lead posta à mão', () => {
  it('o upload e a remoção gravam photoSource manual e limpam o endereço da Next Fit', () => {
    const gravacoes = FICHA.match(/\{ photoUrl: [^}]*\}/g) || [];
    expect(gravacoes).toHaveLength(2);
    for (const g of gravacoes) {
      expect(g).toContain("photoSource: 'manual'");
      expect(g).toContain('photoSourceUrl: null');
    }
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/fotoManual.sweep.test.js`
Expected: FAIL (as duas gravações não têm `photoSource`).

- [ ] **Passo 3: Implementar**

Em `src/views/LeadProfileView.jsx`, troque

```js
        { photoUrl: url, photoPath: path, photoUpdatedAt: serverTimestamp() }
```

por

```js
        { photoUrl: url, photoPath: path, photoUpdatedAt: serverTimestamp(), photoSource: 'manual', photoSourceUrl: null }
```

e

```js
        { photoUrl: null, photoPath: null, photoUpdatedAt: serverTimestamp() }
```

por

```js
        { photoUrl: null, photoPath: null, photoUpdatedAt: serverTimestamp(), photoSource: 'manual', photoSourceUrl: null }
```

Na remoção, o `deleteLeadPhoto` continua apagando o `lead.photoPath`, que pode ser o `avatar-nextfit.jpg`: é o que se quer. No upload depois de uma foto da Next Fit, o `avatar-nextfit.jpg` fica sem uso no Storage. É um arquivo pequeno por aluno e não aparece em lugar nenhum; apagá-lo fica para quando houver motivo.

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/fotoManual.sweep.test.js src/lib/__tests__/professorRules.test.js`
Expected: PASS. O professor não grava foto (`canEditCadastro`), então a regra dele não muda.

- [ ] **Passo 5: Commit**

```bash
git add src/views/LeadProfileView.jsx src/lib/__tests__/fotoManual.sweep.test.js
git commit -m "feat: foto posta à mão na ficha fica marcada como manual"
```

---

## Tarefa 5: A tela da catraca ganha as fotos

**Files:**
- Modify: `src/views/settings/CatracaSection.jsx`
- Modify: `src/lib/__tests__/catracaSection.behavior.test.js`

- [ ] **Passo 1: Escrever os testes, que falham**

No fim de `src/lib/__tests__/catracaSection.behavior.test.js`:

```js
describe('fotos dos alunos', () => {
  const interruptor = () => document.querySelector('[role="switch"]');

  it('mostra as contagens de hoje e a chave da foto facial ligada por padrão', async () => {
    fs.tenant = { integrations: { catraca: {
      keyHash: 'h', lastSeenAt: minutosAtras(1), contagens: { [hojeEmBrasilia()]: { fotosGravadas: 40, fotosPuladas: 2 } },
    } } };
    await montar();
    expect(document.body.textContent).toMatch(/40 fotos gravadas/);
    expect(document.body.textContent).toMatch(/2 puladas/);
    expect(interruptor().getAttribute('aria-checked')).toBe('true');
  });

  it('desligar a foto facial salva pela api', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    await montar();
    await act(async () => { interruptor().click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-config', usarFotoFacial: false });
  });

  it('remover as fotos faciais pede confirmação, chama a api e diz quantas saíram', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    globalThis.fetch = vi.fn(async (url, opcoes) => {
      chamadas.push({ url, corpo: JSON.parse(opcoes.body) });
      return { ok: true, json: async () => ({ ok: true, removidas: 12 }) };
    });
    await montar();
    await act(async () => { botao('Remover as fotos do cadastro facial').click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-remover-fotos-faciais' });
    expect(toast.success).toHaveBeenCalledWith('12 fotos removidas.');
  });

  it('sem confirmar, nada é removido', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    vi.stubGlobal('confirm', () => false);
    await montar();
    await act(async () => { botao('Remover as fotos do cadastro facial').click(); });
    expect(chamadas).toEqual([]);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/catracaSection.behavior.test.js -t "fotos"`
Expected: FAIL (o painel ainda não existe).

- [ ] **Passo 3: Implementar**

Em `src/views/settings/CatracaSection.jsx`:

1. Troque o import dos ícones por `import { Camera, Copy, DoorOpen, KeyRound } from 'lucide-react';` e acrescente:

```js
import { Switch } from '../../components/ui/switch.jsx';
```

2. Depois da função `ligar`, acrescente:

```js
  const usarFotoFacial = integracao?.usarFotoFacial !== false;

  const alternarFotoFacial = (ligado) => executar(
    () => chamar('catraca-config', { usarFotoFacial: ligado }),
    ligado ? 'Foto do cadastro facial ligada.' : 'Foto do cadastro facial desligada.',
    'Não foi possível mudar a foto do cadastro facial.',
  );

  const removerFaciais = () => {
    if (!window.confirm(
      'Remover as fotos que vieram do cadastro facial?\n\nElas saem da ficha dos alunos, e a foto do cadastro facial fica desligada. As fotos de perfil da Next Fit e as postas à mão continuam.',
    )) return undefined;
    setOcupado(true);
    return chamar('catraca-remover-fotos-faciais')
      .then((dados) => toast.success(`${dados.removidas} fotos removidas.`))
      .catch((err) => { console.error(err); toast.error(err.message || 'Não foi possível remover as fotos.'); })
      .finally(() => setOcupado(false));
  };
```

3. Entre o painel "Horário de funcionamento" e o painel "Clientes sem vínculo", acrescente:

```jsx
      <SettingsPanel
        icon={<Camera size={16} />}
        title="Fotos dos alunos"
        hint="O programa manda a foto de perfil que a Next Fit tem de cada aluno ligado. A foto posta à mão na ficha nunca é trocada."
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          <p className="text-[12.5px]">
            <span className="text-muted-foreground">Hoje: </span>
            <span className="font-semibold">{contagem.fotosGravadas} fotos gravadas, {contagem.fotosPuladas} puladas</span>
          </p>
          <label className="flex items-start gap-3 text-[12.5px]">
            <Switch checked={usarFotoFacial} onCheckedChange={alternarFotoFacial} disabled={ocupado} aria-describedby="catraca-foto-facial-ajuda" />
            <span className="flex flex-col gap-1">
              <span className="font-semibold">Usar a foto do cadastro facial quando o aluno não tiver foto de perfil</span>
              <span id="catraca-foto-facial-ajuda" className="text-muted-foreground">
                É a mesma foto do reconhecimento na catraca. Desligar faz o programa parar de mandar essas fotos, mas não tira as que já entraram.
              </span>
            </span>
          </label>
          <div>
            <SettingsBtn kind="danger" size={36} onClick={removerFaciais} disabled={ocupado}>Remover as fotos do cadastro facial</SettingsBtn>
          </div>
        </div>
      </SettingsPanel>
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/catracaSection.behavior.test.js`
Expected: PASS em todos (os testes do PR 1 continuam passando). Se o clique no `Switch` não chegar ao `onCheckedChange` no jsdom, dispare a tecla espaço no elemento com `role="switch"`, como nos outros testes de primitivos do Radix do app.

- [ ] **Passo 5: Commit**

```bash
git add src/views/settings/CatracaSection.jsx src/lib/__tests__/catracaSection.behavior.test.js
git commit -m "feat: fotos dos alunos na tela da catraca"
```

---

## Tarefa 6: O programa manda as fotos

**Files:**
- Modify: `catraca/src/banco.js`
- Create: `catraca/src/fotos.js`
- Modify: `catraca/src/agente.js`
- Modify: `catraca/src/main.js`
- Modify: `catraca/src/versao.js` e `catraca/package.json`
- Modify: `catraca/test/banco.test.js`
- Modify: `catraca/test/agente.test.js` (só a versão)
- Create: `catraca/test/fotos.test.js`

- [ ] **Passo 1: Escrever os testes, que falham**

No `beforeEach` de `catraca/test/banco.test.js`, dentro do `db.exec`, acrescente a tabela facial e os endereços:

```sql
    create table CLIENTEFACIAL (IDCLIENTEFACIAL integer primary key, IDCLIENTE integer, INATIVO integer, URLIMAGEM text);
    update CLIENTES set URLIMAGEM = 'https://x/perfil-10.jpg' where IDCLIENTE = 10;
    insert into CLIENTEFACIAL values (1, 10, 0, 'https://x/facial-10.jpg'), (2, 11, 0, 'https://x/facial-11-velha.jpg'), (3, 11, 0, 'https://x/facial-11.jpg'), (4, 12, 1, 'https://x/facial-12.jpg');
```

acrescente `lerFotosDoBanco` ao import de `../src/banco.js` e, no fim do arquivo:

```js
describe('lerFotosDoBanco', () => {
  it('a de perfil do cadastro e a facial ativa mais recente', () => {
    const fotos = comBanco(caminho, lerFotosDoBanco);
    expect(fotos.get(10)).toEqual({ perfil: 'https://x/perfil-10.jpg', facial: 'https://x/facial-10.jpg' });
    expect(fotos.get(11)).toEqual({ perfil: null, facial: 'https://x/facial-11.jpg' });
    expect(fotos.has(12)).toBe(false);
  });
});
```

`catraca/test/fotos.test.js`:

```js
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { escolherFoto, fotosParaEnviar, esquecerFaciais } from '../src/fotos.js';
import { criarAgente } from '../src/agente.js';
import { carregarEstado, salvarEstado, ESTADO_INICIAL } from '../src/estado.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
// A marca da chave no estado: com ela igual, o agente não reenvia os vínculos.
const MARCA = createHash('sha256').update(CHAVE).digest('hex').slice(0, 16);

describe('escolherFoto', () => {
  it('a de perfil primeiro; a facial só com a chave ligada', () => {
    expect(escolherFoto({ perfil: 'p', facial: 'f' }, true)).toEqual({ url: 'p', origem: 'perfil' });
    expect(escolherFoto({ perfil: null, facial: 'f' }, true)).toEqual({ url: 'f', origem: 'facial' });
    expect(escolherFoto({ perfil: null, facial: 'f' }, false)).toBeNull();
    expect(escolherFoto(undefined, true)).toBeNull();
  });
});

describe('fotosParaEnviar e esquecerFaciais', () => {
  const fotos = new Map([[1, { perfil: 'p1', facial: null }], [2, { perfil: null, facial: 'f2' }], [3, { perfil: 'p3', facial: null }]]);

  it('só de quem está ligado e só o que mudou', () => {
    expect(fotosParaEnviar({ fotos, vinculados: [1, 2, 9], enviadas: { 1: { url: 'p1', origem: 'perfil' } }, usarFotoFacial: true }))
      .toEqual([{ idCliente: 2, url: 'f2', origem: 'facial' }]);
  });

  it('esquecerFaciais tira só as faciais já enviadas', () => {
    expect(esquecerFaciais({ 1: { url: 'p1', origem: 'perfil' }, 2: { url: 'f2', origem: 'facial' } })).toEqual({ 1: { url: 'p1', origem: 'perfil' } });
  });
});

describe('o agente e as fotos', () => {
  let pasta;
  let chamadas;
  let relogio;
  const FOTOS = new Map(Array.from({ length: 25 }, (_, i) => [i + 1, { perfil: `p${i + 1}`, facial: null }]));

  const novoAgente = ({ usarFotoFacial = true } = {}) => criarAgente({
    config: { chave: CHAVE, pastaLog: join(pasta, 'logs') },
    pasta,
    api: async (acao, corpo) => {
      chamadas.push({ acao, corpo });
      if (acao === 'catraca-fotos') {
        return { ok: true, status: 200, corpo: { ok: true, resultados: corpo.fotos.map((f) => ({ idCliente: f.idCliente, resultado: f.idCliente === 3 ? 'falhou' : 'gravada' })) } };
      }
      if (acao === 'catraca-status') return { ok: true, status: 200, corpo: { ok: true, usarFotoFacial } };
      return { ok: true, status: 200, corpo: { ok: true } };
    },
    lerClientes: () => [],
    lerFotos: () => FOTOS,
    dormir: async () => {},
    agora: () => relogio,
    log: () => {},
  });
  const lotesDeFoto = () => chamadas.filter((c) => c.acao === 'catraca-fotos');

  beforeEach(() => {
    pasta = mkdtempSync(join(tmpdir(), 'fotos-'));
    mkdirSync(join(pasta, 'logs'));
    chamadas = [];
    relogio = new Date('2026-11-30T15:00:00Z');
    salvarEstado(join(pasta, 'estado.json'), {
      ...structuredClone(ESTADO_INICIAL), primeiraLeitura: false, vinculosEm: '2026-11-30', chaveMarca: MARCA,
      vinculados: Array.from({ length: 25 }, (_, i) => i + 1),
    });
  });
  afterEach(() => { rmSync(pasta, { recursive: true, force: true }); });

  it('manda em lotes de 10, guarda o que foi enviado e tenta de novo só o que falhou', async () => {
    const agente = novoAgente();
    await agente.ciclo();
    expect(lotesDeFoto().map((l) => l.corpo.fotos.length)).toEqual([10, 10, 5]);
    const enviadas = carregarEstado(join(pasta, 'estado.json')).fotos;
    expect(Object.keys(enviadas)).toHaveLength(24);
    expect(enviadas[3]).toBeUndefined();

    chamadas = [];
    relogio = new Date(relogio.getTime() + 31 * 60_000);
    await agente.ciclo();
    expect(lotesDeFoto().flatMap((c) => c.corpo.fotos.map((f) => f.idCliente))).toEqual([3]);
  });

  it('entre duas rodadas, espera 30 minutos', async () => {
    const agente = novoAgente();
    await agente.ciclo();
    chamadas = [];
    relogio = new Date(relogio.getTime() + 60_000);
    await agente.ciclo();
    expect(lotesDeFoto()).toEqual([]);
  });

  it('quando a foto facial é desligada, as faciais enviadas são esquecidas e a de perfil vai', async () => {
    const estado = carregarEstado(join(pasta, 'estado.json'));
    salvarEstado(join(pasta, 'estado.json'), { ...estado, usarFotoFacial: true, fotos: { 1: { url: 'f1', origem: 'facial' }, 2: { url: 'p2', origem: 'perfil' } } });
    await novoAgente({ usarFotoFacial: false }).ciclo();
    const depois = carregarEstado(join(pasta, 'estado.json'));
    expect(depois.usarFotoFacial).toBe(false);
    expect(depois.fotos[1]).toEqual({ url: 'p1', origem: 'perfil' });
    expect(lotesDeFoto().flatMap((c) => c.corpo.fotos.map((f) => f.idCliente))).not.toContain(2);
  });

  it('sem nenhum aluno ligado, não manda foto nenhuma', async () => {
    const estado = carregarEstado(join(pasta, 'estado.json'));
    salvarEstado(join(pasta, 'estado.json'), { ...estado, vinculados: [] });
    await novoAgente().ciclo();
    expect(lotesDeFoto()).toEqual([]);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run catraca/test/fotos.test.js catraca/test/banco.test.js`
Expected: FAIL (`lerFotosDoBanco` e `../src/fotos.js` não existem).

- [ ] **Passo 3: As fotos no banco**

No fim de `catraca/src/banco.js`:

```js
// Os endereços das fotos: a de perfil (CLIENTES.URLIMAGEM) e a do cadastro
// facial ativa mais recente (a de maior rowid em CLIENTEFACIAL). Só quem tem
// alguma das duas entra no mapa.
export function lerFotosDoBanco(db) {
  const fotos = new Map();
  const de = (id) => {
    if (!fotos.has(id)) fotos.set(id, { perfil: null, facial: null });
    return fotos.get(id);
  };
  for (const r of db.prepare("select IDCLIENTE as id, URLIMAGEM as url from CLIENTES where coalesce(URLIMAGEM, '') <> ''").all()) {
    de(Number(r.id)).perfil = r.url;
  }
  const faciais = "select IDCLIENTE as id, URLIMAGEM as url from CLIENTEFACIAL where INATIVO = 0 and coalesce(URLIMAGEM, '') <> '' order by rowid";
  for (const r of db.prepare(faciais).all()) de(Number(r.id)).facial = r.url;
  return fotos;
}
```

- [ ] **Passo 4: A escolha das fotos**

`catraca/src/fotos.js`:

```js
// Que foto mandar de cada aluno ligado: a de perfil e, na falta dela e com a
// chave da academia ligada, a do cadastro facial. Só vai o que mudou desde o
// último envio (estado.fotos guarda o endereço e a origem enviados).
export const LOTE_FOTOS = 10;
export const MAX_LOTES_POR_RODADA = 60;
export const PAUSA_ENTRE_LOTES_MS = 5000;
export const FOTOS_MS = 30 * 60_000;

export function escolherFoto(foto, usarFotoFacial) {
  if (foto?.perfil) return { url: foto.perfil, origem: 'perfil' };
  if (foto?.facial && usarFotoFacial) return { url: foto.facial, origem: 'facial' };
  return null;
}

export function fotosParaEnviar({ fotos, vinculados, enviadas, usarFotoFacial }) {
  const saida = [];
  for (const id of vinculados) {
    const escolhida = escolherFoto(fotos.get(id), usarFotoFacial);
    if (escolhida && enviadas[id]?.url !== escolhida.url) saida.push({ idCliente: id, ...escolhida });
  }
  return saida.sort((a, b) => a.idCliente - b.idCliente);
}

export const esquecerFaciais = (enviadas) => Object.fromEntries(Object.entries(enviadas).filter(([, f]) => f.origem !== 'facial'));
```

- [ ] **Passo 5: O agente manda as fotos**

Em `catraca/src/agente.js`:

1. Acrescente o import:

```js
import { FOTOS_MS, LOTE_FOTOS, MAX_LOTES_POR_RODADA, PAUSA_ENTRE_LOTES_MS, esquecerFaciais, fotosParaEnviar } from './fotos.js';
```

2. Troque a assinatura de `criarAgente` por:

```js
export function criarAgente({
  config, pasta, api, lerClientes, lerFotos = null, agora = () => new Date(), log = () => {},
  dormir = (ms) => new Promise((ok) => { setTimeout(ok, ms); }),
}) {
```

e, junto de `let statusEm = 0;`, acrescente `let fotosEm = 0;`.

3. Em `sincronizarVinculos`, troque o `return { ...estado, vinculosEm: hoje, chaveMarca: marca, vinculados };` do fim por:

```js
    // Com a chave nova, as fotos recomeçam do zero (o servidor pula as iguais
    // pelo endereço, então nada é baixado de novo à toa).
    const trocouChave = Boolean(estado.chaveMarca) && estado.chaveMarca !== marca;
    return { ...estado, vinculosEm: hoje, chaveMarca: marca, vinculados, fotos: trocouChave ? {} : estado.fotos };
```

4. Em `enviarStatus`, troque o `return { ...estado, usarFotoFacial: r.corpo.usarFotoFacial !== false };` por:

```js
    const usarFotoFacial = r.corpo.usarFotoFacial !== false;
    if (usarFotoFacial === estado.usarFotoFacial) return estado;
    // A chave mudou: as faciais já enviadas voltam a ser avaliadas (desligada,
    // a de perfil passa na frente quando existir; ligada, as faciais voltam).
    fotosEm = 0;
    return { ...estado, usarFotoFacial, fotos: esquecerFaciais(estado.fotos) };
```

5. Depois de `enviarStatus`, acrescente:

```js
  // A cada 30 minutos, as fotos de quem está ligado e mudou, em lotes de 10 com
  // uma pausa entre eles, e no máximo 60 lotes por rodada (o limite do servidor
  // é de 300 pedidos de foto por hora). O que falhou no download volta na
  // rodada seguinte; o resto fica marcado como enviado.
  async function enviarFotos(estado) {
    if (!lerFotos || !estado.vinculosEm || !estado.vinculados.length || emEspera()) return estado;
    const agoraMs = agora().getTime();
    if (agoraMs - fotosEm < FOTOS_MS) return estado;
    fotosEm = agoraMs;
    let fotos;
    try {
      fotos = lerFotos();
    } catch (e) {
      log(`não deu para ler as fotos no banco da Next Fit (${e.code || e.message})`);
      return estado;
    }
    const lista = fotosParaEnviar({ fotos, vinculados: estado.vinculados, enviadas: estado.fotos, usarFotoFacial: estado.usarFotoFacial });
    const enviadas = { ...estado.fotos };
    let gravadas = 0;
    for (let i = 0, lotes = 0; i < lista.length && lotes < MAX_LOTES_POR_RODADA; i += LOTE_FOTOS, lotes += 1) {
      if (lotes > 0) await dormir(PAUSA_ENTRE_LOTES_MS);
      const lote = lista.slice(i, i + LOTE_FOTOS);
      const r = await api('catraca-fotos', { fotos: lote });
      if (!r.ok) {
        if (r.tipo !== 'pedido') falhou(r);
        break;
      }
      const porId = new Map(lote.map((f) => [f.idCliente, f]));
      for (const res of r.corpo.resultados || []) {
        if (res.resultado === 'falhou' || !porId.has(res.idCliente)) continue;
        const { url, origem } = porId.get(res.idCliente);
        enviadas[res.idCliente] = { url, origem };
        if (res.resultado === 'gravada') gravadas += 1;
      }
    }
    if (lista.length) log(`fotos: ${lista.length} para enviar, ${gravadas} gravadas`);
    return { ...estado, fotos: enviadas };
  }
```

6. Em `ciclo`, troque as duas linhas antes do `return lido.resumo;`:

```js
    estado = await enviarStatus(estado);
    salvarEstado(caminhos.estado, estado);
```

por:

```js
    estado = await enviarStatus(estado);
    salvarEstado(caminhos.estado, estado);
    estado = await enviarFotos(estado);
    salvarEstado(caminhos.estado, estado);
```

7. Em `simular`, depois do cálculo de `clientes`, conte as fotos:

```js
    let fotos = null;
    if (lerFotos) {
      try {
        const lista = [...lerFotos().values()];
        fotos = { comPerfil: lista.filter((f) => f.perfil).length, soFacial: lista.filter((f) => !f.perfil && f.facial).length };
      } catch (e) {
        fotos = { erro: e.code || e.message };
      }
    }
```

e acrescente `fotos,` ao objeto devolvido, depois de `clientes,`.

- [ ] **Passo 6: Ligar no `main.js`**

Em `catraca/src/main.js`, troque o import do banco por:

```js
import { comBanco, lerClientesDoBanco, lerFotosDoBanco } from './banco.js';
```

e, no `criarAgente`, depois da linha `lerClientes: ...`, acrescente:

```js
    lerFotos: () => comBanco(config.banco, lerFotosDoBanco),
```

- [ ] **Passo 7: Subir a versão do programa**

Troque `0.1.0` por `0.2.0` em `catraca/package.json` e em `catraca/src/versao.js`. No teste do sinal de vida de `catraca/test/agente.test.js`, troque `versao: '0.1.0'` por `versao: '0.2.0'`.

- [ ] **Passo 8: Rodar e ver passar**

Run: `npx vitest run catraca src/lib/__tests__/catracaEspelho.test.js`
Expected: PASS em todos, inclusive os testes do PR 2 (o agente sem `lerFotos` não manda foto).

- [ ] **Passo 9: Commit**

```bash
git add catraca
git commit -m "feat: o programa da catraca manda as fotos dos alunos"
```

---

## Tarefa 7: Documentação, verificação e PR

**Files:**
- Modify: `CLAUDE.md` (seção "Catraca")
- Modify: `catraca/INSTALAR.md`

- [ ] **Passo 1: O `CLAUDE.md`**

No fim da seção "Catraca" do `CLAUDE.md`, acrescente:

```markdown
**As fotos** (PR 3). O programa lê a foto de perfil (`CLIENTES.URLIMAGEM`) e, na falta dela e com `usarFotoFacial` ligado, a do cadastro facial ativa mais recente (`CLIENTEFACIAL`). Ele manda só as de alunos ligados e só o que mudou, em lotes de 10, a cada 30 minutos (`catraca-fotos`). O servidor (`api/_catracaFotos.js`, regras em `api/_catracaFoto.js`):
- só baixa do armazenamento da Next Fit (`*.compat.objectstorage.sa-saopaulo-N.oraclecloud.com`, caminho `/nextfitprod/`), com https, sem seguir redirecionamento, em até 5 s e 2 MB, e só JPEG;
- grava sem redimensionar em `tenants/<academia>/leads/<id>/avatar-nextfit.jpg`, um objeto próprio, para nunca sobrescrever o `avatar.jpg` da foto posta à mão;
- preenche `photoUrl`, `photoPath`, `photoUpdatedAt`, `photoSource` (`nextfit-perfil` ou `nextfit-facial`) e `photoSourceUrl`, numa transação que confere de novo a decisão depois do download;
- nunca troca a foto posta à mão. A ficha grava `photoSource: 'manual'` no upload e na remoção, e foto sem origem (de antes deste PR) conta como manual. A de perfil troca a facial; a facial nunca troca a de perfil.

O Admin SDK conhece o bucket pela variável `FIREBASE_STORAGE_BUCKET`, e sem ela o `catraca-fotos` responde 503. O gestor desliga a foto facial e apaga as que entraram por ela na tela da catraca (`catraca-remover-fotos-faciais`, que desliga a chave antes de apagar). A foto do cadastro facial é a mesma do reconhecimento, que a LGPD trata como dado biométrico. O Johnny decidiu ligá-la em 30/11/2026, e a remoção em massa é a saída.
```

- [ ] **Passo 2: O guia de instalação**

No `catraca/INSTALAR.md`, no fim de "Conferir", acrescente:

```markdown
- Meia hora depois do primeiro envio de vínculos, as fotos começam a aparecer nas fichas. A tela da catraca mostra quantas foram gravadas no dia.
```

- [ ] **Passo 3: Verificação completa**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build && npm --prefix catraca run build:exe`
Expected: tudo verde e o `.exe` 0.2.0 montado.

- [ ] **Passo 4: Commit**

```bash
git add CLAUDE.md catraca/INSTALAR.md
git commit -m "docs: fotos dos alunos pela catraca"
```

- [ ] **Passo 5: Abrir o PR (com o OK do Johnny para o push)**

```bash
git push -u origin claude/catraca-fotos
gh pr create --title "feat: fotos dos alunos pela catraca (PR 3 de 3)" --body-file -
```

Corpo do PR:

```markdown
## O que muda

- O programa da catraca (0.2.0) manda a foto de perfil da Next Fit de cada aluno ligado e, na falta dela, a do cadastro facial. Vai só o que mudou, em lotes de 10.
- O servidor baixa só do armazenamento da Next Fit, com limites, e grava num objeto próprio (`avatar-nextfit.jpg`), sem tocar na foto posta à mão.
- A ficha marca a foto subida ou removida à mão como `manual`, e o programa nunca a troca.
- A tela da catraca mostra as fotos do dia, a chave da foto facial e o botão que apaga as fotos faciais.

## Antes do merge

- `FIREBASE_STORAGE_BUCKET` cadastrada na Vercel (Production e Preview).

## Depois do deploy

- Instalar o `.exe` 0.2.0 na catraca (trocar o arquivo e reiniciar a tarefa).
- Em meia hora, conferir algumas fichas com foto nova e uma com foto posta à mão, que não pode ter mudado.

## Testes

`npx vitest run api/__tests__/catracaFoto.test.js api/__tests__/catracaRoute.test.js src/lib/__tests__/fotoManual.sweep.test.js src/lib/__tests__/catracaSection.behavior.test.js catraca`

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
