# Presenças pela catraca, PR 1: servidor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Stronilead recebe as passagens da catraca pelo programa, liga o código da Next Fit ao aluno, grava a presença do dia, fecha a volta do aluno faltoso na hora e mostra a situação em Configurações → Conexões → Catraca.

**Architecture:** Ações novas `catraca-*` no `POST /api/zap`, roteadas por `api/_catraca.js` (a função da Vercel é a mesma). A chave `ctk_` fica só como hash em `tenants/{id}.integrations.catraca`. A regra de negócio mora em arquivos puros (`_catracaVinculo.js`, `_catracaPresenca.js`, `src/lib/catracaIntegration.js`), e os handlers só juntam e gravam. A presença usa o formato da importação semanal, e a volta reaproveita `fecharComoVolta` e `montarVolta`.

**Tech Stack:** Node 22 (funções da Vercel), firebase-admin, Vitest (jsdom nos testes de tela), React 19, Firestore.

**Spec:** `docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md`. **Visão geral:** `2026-11-30-catraca-00-visao-geral.md`.

---

## Tarefa 0: Branch e linha de base

- [ ] **Passo 1: Criar a branch a partir da main (com o PR de docs já mergeado)**

```bash
git fetch origin main
git switch -c claude/catraca-servidor origin/main
npm ci
```

Se o PR de docs ainda não entrou na `main`, crie a branch a partir de `claude/catraca-presencas-e-fotos-spec` e avise o Johnny.

- [ ] **Passo 2: Confirmar a linha de base**

Run: `npx vitest run src/lib/__tests__/faltosos.planoImportacao.test.js api/__tests__/zapRoute.test.js`
Expected: todos os testes passam (nenhum FAIL).

---

## Tarefa 1: Exportar `fecharComoVolta`

**Files:**
- Modify: `src/lib/faltosos/planoImportacao.js:140`
- Create: `src/lib/__tests__/faltosos.fecharComoVolta.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

```js
import { describe, it, expect } from 'vitest';
import { fecharComoVolta } from '../faltosos/planoImportacao.js';

const estado = (tarefa) => ({
  status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: true, tarefa,
});

describe('fecharComoVolta', () => {
  it('fecha o estado como voltou, com o dia exato, e a tarefa pendente também', () => {
    const novo = fecharComoVolta(
      estado({ status: 'pendente', inicioFalta: '2026-11-14', marco: 14 }),
      { voltouEm: '2026-11-20', voltouEntre: null }, '2026-11-20', null,
    );
    expect(novo).toMatchObject({
      status: 'voltou', voltouEm: '2026-11-20', voltouEntre: null, ultimaPresenca: '2026-11-20', urgente: false, atualizadoNaImportacao: null,
    });
    expect(novo.tarefa.status).toBe('voltou');
  });

  it('a tarefa já feita continua como estava', () => {
    const novo = fecharComoVolta(
      estado({ status: 'feita', inicioFalta: '2026-11-14', marco: 14 }),
      { voltouEm: '2026-11-20', voltouEntre: null }, '2026-11-20', null,
    );
    expect(novo.tarefa.status).toBe('feita');
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/faltosos.fecharComoVolta.test.js`
Expected: FAIL com `fecharComoVolta is not a function` (a função ainda não é exportada).

- [ ] **Passo 3: Exportar a função**

Em `src/lib/faltosos/planoImportacao.js`, troque a linha `function fecharComoVolta(atual, { voltouEm, voltouEntre }, ultimaPresenca, importacaoId) {` por:

```js
export function fecharComoVolta(atual, { voltouEm, voltouEntre }, ultimaPresenca, importacaoId) {
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/faltosos.fecharComoVolta.test.js src/lib/__tests__/faltosos.planoImportacao.test.js src/lib/__tests__/faltosos.imports.test.js`
Expected: PASS em todos.

- [ ] **Passo 5: Commit**

```bash
git add src/lib/faltosos/planoImportacao.js src/lib/__tests__/faltosos.fecharComoVolta.test.js
git commit -m "refactor: exporta fecharComoVolta para a volta pela catraca"
```

---

## Tarefa 2: A chave `ctk_`

**Files:**
- Create: `api/_catracaKey.js`
- Create: `api/__tests__/catracaKey.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

```js
import { describe, it, expect } from 'vitest';
import { generateCatracaKey, verifyCatracaKey, CATRACA_KEY_RE } from '../_catracaKey.js';

describe('chave da catraca', () => {
  it('tem o formato ctk_ mais 48 hexadecimais e guarda só o hash', () => {
    const { key, keyPrefix, keyHash } = generateCatracaKey();
    expect(key).toMatch(CATRACA_KEY_RE);
    expect(key).toHaveLength(52);
    expect(keyPrefix).toBe(key.slice(0, 12));
    expect(keyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(keyHash).not.toContain(key);
  });

  it('confere a chave certa e recusa a errada, a do Zap e o vazio', () => {
    const { key, keyHash } = generateCatracaKey();
    expect(verifyCatracaKey(key, keyHash)).toBe(true);
    expect(verifyCatracaKey(generateCatracaKey().key, keyHash)).toBe(false);
    expect(verifyCatracaKey(`szk_${'a'.repeat(48)}`, keyHash)).toBe(false);
    expect(verifyCatracaKey('', keyHash)).toBe(false);
    expect(verifyCatracaKey(undefined, keyHash)).toBe(false);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaKey.test.js`
Expected: FAIL, módulo `../_catracaKey.js` não encontrado.

- [ ] **Passo 3: Implementar**

```js
// Chave de integração do programa da catraca. Mesmo molde da chave do Zap
// (api/_zapAuth.js): emitida pelo Stronilead, guardada só como hash, e o valor em
// claro aparece uma vez na tela. O prefixo próprio (ctk_) deixa o Sentry e o
// log reconhecerem e mascararem a chave.
import { randomBytes } from 'node:crypto';
import { hashZapKey, verifyZapKey } from './_zapAuth.js';

const PREFIX = 'ctk_';
export const CATRACA_KEY_RE = /^ctk_[0-9a-f]{48}$/;

export function generateCatracaKey() {
  const key = `${PREFIX}${randomBytes(24).toString('hex')}`;
  return { key, keyPrefix: key.slice(0, 12), keyHash: hashZapKey(key) };
}

// O formato é conferido antes do hash: a chave do Zap nunca vale aqui.
export const verifyCatracaKey = (key, storedHash) => CATRACA_KEY_RE.test(String(key ?? '')) && verifyZapKey(key, storedHash);
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaKey.test.js`
Expected: PASS (2 testes).

- [ ] **Passo 5: Commit**

```bash
git add api/_catracaKey.js api/__tests__/catracaKey.test.js
git commit -m "feat: chave ctk_ da catraca"
```

---

## Tarefa 3: Textos, limites e o vínculo (arquivos puros)

**Files:**
- Create: `api/_catracaMensagens.js`
- Create: `api/_catracaVinculo.js`
- Create: `api/__tests__/catracaVinculo.test.js`

- [ ] **Passo 1: Criar os textos e limites**

`api/_catracaMensagens.js`:

```js
// Os textos que a api da catraca devolve ao programa e à tela, e os tamanhos
// máximos dos pedidos. Arquivo puro: os módulos de regra o importam sem carregar
// o firebase-admin.
export const CATRACA_MENSAGENS = Object.freeze({
  passagens: 'Envie de 1 a 500 passagens.',
  idCliente: 'O código do cliente precisa ser um número inteiro positivo.',
  dia: 'O dia da passagem precisa estar no formato AAAA-MM-DD, sem ser futuro e sem passar de 400 dias atrás.',
  hora: 'A hora da passagem precisa estar no formato HH:MM.',
  clientes: 'Envie de 1 a 5.000 clientes, cada um com código, CPF e nome embaralhados e a situação do contrato.',
  rotulos: 'Envie de 1 a 500 nomes com o código do cliente.',
  leadId: 'Informe o aluno a ligar, ou deixe vazio para desligar.',
  config: 'A configuração da catraca tem um campo inválido.',
  semAluno: 'Esse aluno não existe mais.',
  semCliente: 'Esse cliente da Next Fit não está na lista de vínculos.',
  moduloDesligado: 'O Stronix 2.0 não está ligado nesta academia.',
  rateLimited: 'Muitas chamadas em pouco tempo. Tente de novo em alguns minutos.',
});

export const MAXIMOS = Object.freeze({ passagens: 500, clientes: 5000, rotulos: 500 });
```

- [ ] **Passo 2: Escrever o teste do vínculo, que falha**

`api/__tests__/catracaVinculo.test.js`:

```js
import { describe, it, expect } from 'vitest';
import {
  cpfDigitos, embaralhar, hashDoCpf, hashDoNome, casarClientes, lerClientes, lerRotulos, HMAC_RE,
} from '../_catracaVinculo.js';

const CHAVE = `ctk_${'ab'.repeat(24)}`;
const cliente = (idCliente, { cpf = null, nome = null, ativo = true } = {}) => ({
  idCliente, cpf: cpf && hashDoCpf(CHAVE, cpf), nome: nome && hashDoNome(CHAVE, nome), ativo,
});
const lead = (id, name, cpfDigits = '') => ({ id, name, cpfDigits });

describe('embaralhar', () => {
  it('é estável, depende da chave e do tipo, e sai em 64 hexadecimais', () => {
    const a = embaralhar(CHAVE, 'cpf', '52998224725');
    expect(a).toMatch(HMAC_RE);
    expect(embaralhar(CHAVE, 'cpf', '52998224725')).toBe(a);
    expect(embaralhar(`ctk_${'cd'.repeat(24)}`, 'cpf', '52998224725')).not.toBe(a);
    expect(embaralhar(CHAVE, 'nome', '52998224725')).not.toBe(a);
  });

  it('o CPF só vale com 11 dígitos, com ou sem pontuação', () => {
    expect(cpfDigitos('529.982.247-25')).toBe('52998224725');
    expect(cpfDigitos('5299822472')).toBeNull();
    expect(cpfDigitos('')).toBeNull();
    expect(hashDoCpf(CHAVE, '529.982.247-25')).toBe(hashDoCpf(CHAVE, '52998224725'));
  });

  it('o nome ignora acento, caixa e espaço a mais', () => {
    expect(hashDoNome(CHAVE, 'JOÃO  da Silva')).toBe(hashDoNome(CHAVE, 'joao da silva'));
    expect(hashDoNome(CHAVE, '')).toBeNull();
  });
});

describe('casarClientes', () => {
  it('liga pelo CPF quando é único dos dois lados', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' })],
      leads: [lead('l1', 'Ana', '52998224725'), lead('l2', 'Bia', '11144477735')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'cpf' }]);
    expect(r.conflitos).toEqual([]);
    expect(r.semVinculo).toEqual([]);
  });

  it('CPF repetido entre clientes é conflito, e ninguém é ligado', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' }), cliente(11, { cpf: '52998224725' })],
      leads: [lead('l1', 'Ana', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.conflitos.sort()).toEqual([10, 11]);
  });

  it('CPF repetido entre alunos do Stronilead é conflito', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' })],
      leads: [lead('l1', 'Ana', '52998224725'), lead('l2', 'Ana B', '52998224725')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.conflitos).toEqual([10]);
  });

  it('liga pelo nome só quando o aluno não tem CPF', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725', nome: 'Ana Souza' })],
      leads: [lead('l1', 'ana souza')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'nome' }]);
  });

  it('não liga pelo nome quando os dois têm CPF e eles são diferentes', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725', nome: 'Ana Souza' })],
      leads: [lead('l1', 'Ana Souza', '11144477735')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([]);
    expect(r.semVinculo).toEqual([10]);
  });

  it('cliente sem CPF casa com o aluno de mesmo nome, mesmo que o aluno tenha CPF', () => {
    const r = casarClientes({
      clientes: [cliente(10, { nome: 'Ana Souza' })],
      leads: [lead('l1', 'Ana Souza', '11144477735')],
      chave: CHAVE,
    });
    expect(r.vinculos).toEqual([{ idCliente: 10, leadId: 'l1', por: 'nome' }]);
  });

  it('nome repetido de um dos lados é conflito', () => {
    const doisAlunos = casarClientes({
      clientes: [cliente(10, { nome: 'Ana Souza' })],
      leads: [lead('l1', 'Ana Souza'), lead('l2', 'Ana  Souza')],
      chave: CHAVE,
    });
    expect(doisAlunos.conflitos).toEqual([10]);
    const doisClientes = casarClientes({
      clientes: [cliente(10, { nome: 'Ana Souza' }), cliente(11, { nome: 'ANA SOUZA' })],
      leads: [lead('l1', 'Ana Souza')],
      chave: CHAVE,
    });
    expect(doisClientes.conflitos.sort()).toEqual([10, 11]);
  });

  it('quem não casa e tem contrato valendo vai para a lista sem vínculo, e quem não tem contrato fica de fora', () => {
    const r = casarClientes({
      clientes: [cliente(10, { cpf: '52998224725' }), cliente(11, { cpf: '11144477735', ativo: false })],
      leads: [],
      chave: CHAVE,
    });
    expect(r.semVinculo).toEqual([10]);
    expect(r.vinculos).toEqual([]);
  });
});

describe('lerClientes e lerRotulos', () => {
  const ok = { idCliente: 1, cpf: embaralhar(CHAVE, 'cpf', '52998224725'), nome: null, ativo: true };

  it('aceita o formato certo', () => {
    expect(lerClientes([ok])).toEqual([ok]);
  });

  it('recusa lista vazia, grande demais, repetida e campo fora do formato', () => {
    expect(lerClientes([])).toBeNull();
    expect(lerClientes('x')).toBeNull();
    expect(lerClientes(Array.from({ length: 5001 }, (_, i) => ({ ...ok, idCliente: i + 1 })))).toBeNull();
    expect(lerClientes([ok, ok])).toBeNull();
    expect(lerClientes([{ ...ok, idCliente: 0 }])).toBeNull();
    expect(lerClientes([{ ...ok, cpf: '52998224725' }])).toBeNull();
    expect(lerClientes([{ ...ok, ativo: 'sim' }])).toBeNull();
  });

  it('o rótulo perde caracteres de controle e de direção, e passa de 100 caracteres cortado', () => {
    const [r] = lerRotulos([{ idCliente: 5, nome: `  Ana‮\n  Souza ${'x'.repeat(200)}` }]);
    expect(r.nome.startsWith('Ana Souza x')).toBe(true);
    expect(Array.from(r.nome)).toHaveLength(100);
    expect(lerRotulos([{ idCliente: 5, nome: '   ' }])).toBeNull();
    expect(lerRotulos([])).toBeNull();
  });
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaVinculo.test.js`
Expected: FAIL, módulo `../_catracaVinculo.js` não encontrado.

- [ ] **Passo 4: Implementar**

`api/_catracaVinculo.js`:

```js
// O vínculo entre o código do cliente na Next Fit e o aluno do Stronilead.
// Puro: o handler lê os alunos e grava o resultado. O CPF e o nome chegam
// embaralhados (HMAC-SHA256 com a chave da integração como segredo), então quem
// não é aluno do Stronilead nunca aparece em claro. O programa da catraca tem
// uma cópia pequena de cpfDigitos, nomeChave e embaralhar, e um teste compara
// as duas (src/lib/__tests__/catracaEspelho.test.js).
import { createHmac } from 'node:crypto';
import { nomeChave } from '../src/lib/faltosos/nextfitArquivos.js';
import { MAXIMOS } from './_catracaMensagens.js';

export const HMAC_RE = /^[0-9a-f]{64}$/;

export const cpfDigitos = (valor) => {
  const digitos = String(valor ?? '').replace(/\D/g, '');
  return digitos.length === 11 ? digitos : null;
};

export const embaralhar = (chave, tipo, valor) => createHmac('sha256', String(chave)).update(`${tipo}:${valor}`, 'utf8').digest('hex');

export const hashDoCpf = (chave, cpf) => {
  const digitos = cpfDigitos(cpf);
  return digitos ? embaralhar(chave, 'cpf', digitos) : null;
};

export const hashDoNome = (chave, nome) => {
  const k = nomeChave(nome);
  return k ? embaralhar(chave, 'nome', k) : null;
};

const juntar = (mapa, k, v) => {
  if (!mapa.has(k)) mapa.set(k, []);
  mapa.get(k).push(v);
};
const contar = (lista) => lista.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());

// clientes: [{ idCliente, cpf (hmac|null), nome (hmac|null), ativo }]
// leads: [{ id, name, cpfDigits }]
// Devolve { vinculos: [{ idCliente, leadId, por }], conflitos: [idCliente],
// semVinculo: [idCliente] }. Cliente que não casa só entra em semVinculo
// quando tem contrato valendo.
export function casarClientes({ clientes, leads, chave }) {
  const leadsPorCpf = new Map();
  const leadsPorNome = new Map();
  const leadsSemCpf = new Set();
  for (const l of leads) {
    const hc = hashDoCpf(chave, l.cpfDigits);
    if (hc) juntar(leadsPorCpf, hc, l.id);
    else leadsSemCpf.add(l.id);
    const hn = hashDoNome(chave, l.name);
    if (hn) juntar(leadsPorNome, hn, l.id);
  }
  const clientesPorCpf = contar(clientes.map((c) => c.cpf).filter(Boolean));
  const clientesPorNome = contar(clientes.map((c) => c.nome).filter(Boolean));

  const vinculos = [];
  const conflitos = [];
  const semVinculo = [];
  for (const c of clientes) {
    const doCpf = c.cpf ? leadsPorCpf.get(c.cpf) || [] : [];
    if (doCpf.length === 1 && clientesPorCpf.get(c.cpf) === 1) {
      vinculos.push({ idCliente: c.idCliente, leadId: doCpf[0], por: 'cpf' });
      continue;
    }
    if (doCpf.length > 0) {
      conflitos.push(c.idCliente);
      continue;
    }
    // Pelo nome, só quando um dos lados não tem CPF: o cliente sem CPF casa com
    // qualquer aluno de mesmo nome, e o cliente com CPF só com aluno sem CPF.
    const doNome = (c.nome ? leadsPorNome.get(c.nome) || [] : []).filter((id) => !c.cpf || leadsSemCpf.has(id));
    const nomesIguais = c.nome ? clientesPorNome.get(c.nome) : 0;
    if (doNome.length === 1 && nomesIguais === 1) {
      vinculos.push({ idCliente: c.idCliente, leadId: doNome[0], por: 'nome' });
      continue;
    }
    if (doNome.length > 1 || (doNome.length === 1 && nomesIguais > 1)) {
      conflitos.push(c.idCliente);
      continue;
    }
    if (c.ativo) semVinculo.push(c.idCliente);
  }
  return { vinculos, conflitos, semVinculo };
}

const idValido = (n) => Number.isInteger(n) && n >= 1 && n <= 2147483647;

// O pedido catraca-vinculos. Devolve a lista limpa, ou null se qualquer item
// estiver fora do formato.
export function lerClientes(lista) {
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.clientes) return null;
  const vistos = new Set();
  const saida = [];
  for (const c of lista) {
    if (!idValido(c?.idCliente) || vistos.has(c.idCliente) || typeof c.ativo !== 'boolean') return null;
    const hmac = (v) => (v === null || v === undefined ? null : (typeof v === 'string' && HMAC_RE.test(v) ? v : false));
    const cpf = hmac(c.cpf);
    const nome = hmac(c.nome);
    if (cpf === false || nome === false) return null;
    vistos.add(c.idCliente);
    saida.push({ idCliente: c.idCliente, cpf, nome, ativo: c.ativo });
  }
  return saida;
}

const limparNome = (texto) => Array.from(
  String(texto).replace(/[‪-‮⁦-⁩]/g, '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim(),
).slice(0, 100).join('').trim();

// O pedido catraca-rotulos: o nome em claro, só de quem ficou sem vínculo.
export function lerRotulos(lista) {
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.rotulos) return null;
  const saida = [];
  for (const r of lista) {
    if (!idValido(r?.idCliente) || typeof r.nome !== 'string') return null;
    const nome = limparNome(r.nome);
    if (!nome) return null;
    saida.push({ idCliente: r.idCliente, nome });
  }
  return saida;
}
```

- [ ] **Passo 5: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaVinculo.test.js`
Expected: PASS em todos os testes.

- [ ] **Passo 6: Commit**

```bash
git add api/_catracaMensagens.js api/_catracaVinculo.js api/__tests__/catracaVinculo.test.js
git commit -m "feat: vínculo entre o código da Next Fit e o aluno"
```

---

## Tarefa 4: As passagens, o dia de presença e a volta (arquivo puro)

**Files:**
- Create: `api/_catracaPresenca.js`
- Create: `api/__tests__/catracaPresenca.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

```js
import { describe, it, expect } from 'vitest';
import { lerPassagens, mesclarDia, planejarVolta, linhaDaVolta } from '../_catracaPresenca.js';

const HOJE = '2026-11-30';
const p = (extra = {}) => ({ idCliente: 7, dia: '2026-11-29', hora: '07:04', ...extra });

describe('lerPassagens', () => {
  it('aceita passagens no formato e devolve só os três campos', () => {
    const r = lerPassagens({ passagens: [{ ...p(), lixo: 1 }] }, HOJE);
    expect(r.value).toEqual([p()]);
  });

  it('recusa lista vazia, grande demais e cada campo fora do formato', () => {
    const recusa = (corpo) => lerPassagens(corpo, HOJE).refusal?.body?.field;
    expect(recusa({ passagens: [] })).toBe('passagens');
    expect(recusa({})).toBe('passagens');
    expect(recusa({ passagens: Array.from({ length: 501 }, () => p()) })).toBe('passagens');
    expect(recusa({ passagens: [p({ idCliente: 0 })] })).toBe('idCliente');
    expect(recusa({ passagens: [p({ idCliente: 1.5 })] })).toBe('idCliente');
    expect(recusa({ passagens: [p({ dia: '2026-12-01' })] })).toBe('dia');
    expect(recusa({ passagens: [p({ dia: '2025-01-01' })] })).toBe('dia');
    expect(recusa({ passagens: [p({ dia: '2026-13-40' })] })).toBe('dia');
    expect(recusa({ passagens: [p({ hora: '7:04' })] })).toBe('hora');
    expect(recusa({ passagens: [p({ hora: '24:00' })] })).toBe('hora');
  });

  it('hoje é aceito, e 400 dias atrás também', () => {
    expect(lerPassagens({ passagens: [p({ dia: HOJE })] }, HOJE).value).toHaveLength(1);
    expect(lerPassagens({ passagens: [p({ dia: '2025-10-26' })] }, HOJE).value).toHaveLength(1);
  });
});

describe('mesclarDia', () => {
  it('cria o mês com a catraca e a hora', () => {
    const { doc, mudou } = mesclarDia(null, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' });
    expect(mudou).toBe(true);
    expect(doc).toEqual({ leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '07:04', origens: ['catraca'], modalidades: [] } } });
  });

  it('fica com a hora menor e soma a origem sem perder a agenda nem as modalidades', () => {
    const atual = { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '09:00', origens: ['agenda'], modalidades: ['Funcional'] } } };
    const { doc, mudou } = mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' });
    expect(mudou).toBe(true);
    expect(doc.dias['2026-11-29']).toEqual({ hora: '07:04', origens: ['agenda', 'catraca'], modalidades: ['Funcional'] });
  });

  it('a mesma passagem de novo não muda nada, e hora maior não troca a menor', () => {
    const atual = { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '07:04', origens: ['catraca'], modalidades: [] } } };
    expect(mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' }).mudou).toBe(false);
    const depois = mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '18:30' });
    expect(depois.mudou).toBe(false);
    expect(depois.doc.dias['2026-11-29'].hora).toBe('07:04');
  });

  it('guarda os outros dias do mês', () => {
    const atual = { leadId: 'l1', mes: '2026-11', dias: { '2026-11-02': { hora: '08:00', origens: ['catraca'], modalidades: [] } } };
    const { doc } = mesclarDia(atual, { leadId: 'l1', dia: '2026-11-29', hora: '07:04' });
    expect(Object.keys(doc.dias)).toEqual(['2026-11-02', '2026-11-29']);
  });
});

describe('planejarVolta', () => {
  const estado = (extra = {}) => ({
    status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: true,
    tarefa: { status: 'pendente', inicioFalta: '2026-11-14', marco: 14 }, ...extra,
  });

  it('fecha a volta no primeiro dia depois da última presença', () => {
    const v = planejarVolta({ estado: estado(), dias: ['2026-11-25', '2026-11-20'], hoje: HOJE });
    expect(v.voltouEm).toBe('2026-11-20');
    expect(v.inicioFalta).toBe('2026-11-14');
    expect(v.estado).toMatchObject({
      status: 'voltou', voltouEm: '2026-11-20', voltouEntre: null, ultimaPresenca: '2026-11-25', urgente: false, atualizadoPor: 'catraca',
    });
    expect(v.estado.tarefa.status).toBe('voltou');
  });

  it('não faz nada sem estado faltando, sem dia novo ou com dia futuro', () => {
    expect(planejarVolta({ estado: null, dias: ['2026-11-20'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado({ status: 'voltou' }), dias: ['2026-11-20'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado(), dias: ['2026-11-13', '2026-11-10'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado(), dias: ['2026-12-02'], hoje: HOJE })).toBeNull();
    expect(planejarVolta({ estado: estado({ ultimaPresenca: null }), dias: ['2026-11-20'], hoje: HOJE })).toBeNull();
  });

  it('a tarefa já feita continua feita', () => {
    const v = planejarVolta({ estado: estado({ tarefa: { status: 'feita', inicioFalta: '2026-11-14' } }), dias: ['2026-11-20'], hoje: HOJE });
    expect(v.estado.tarefa.status).toBe('feita');
  });
});

describe('linhaDaVolta', () => {
  it('usa o id da importação, o tipo presence_return e a marca da catraca, sem autor', () => {
    const lead = { id: 'l1', name: 'Ana Teste', consultantId: 'c1', consultantAuthUid: 'u1' };
    const linha = linhaDaVolta({ lead, inicioFalta: '2026-11-14', voltouEm: '2026-11-20', carimbo: 'CARIMBO' });
    expect(linha.id).toBe('volta_l1_2026-11-14');
    expect(linha.dados).toMatchObject({
      leadId: 'l1', leadName: 'Ana Teste', type: 'presence_return', text: 'Voltou a treinar em 20/11',
      voltouEm: '2026-11-20', voltouEntre: null, inicioFalta: '2026-11-14', importacaoId: null, via: 'catraca',
      consultantName: null, actorId: null, actorAuthUid: null, leadConsultantId: 'c1', leadConsultantAuthUid: 'u1', createdAt: 'CARIMBO',
    });
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaPresenca.test.js`
Expected: FAIL, módulo `../_catracaPresenca.js` não encontrado.

- [ ] **Passo 3: Implementar**

```js
// As passagens da catraca: o pedido, o dia de presença e a volta do aluno
// faltoso. Puro, sem Firestore: o handler lê e grava.
//
// O dia de presença segue o formato da importação semanal
// (stronix_presencas/{leadId}_{AAAA-MM}, dias[dia] = { hora, origens,
// modalidades }), então a ficha e a importação convivem: a hora é a menor e as
// origens se somam. A volta usa as mesmas funções da importação (fecharComoVolta,
// montarVolta), com o mesmo id de linha, então a importação semanal não duplica.
import { diaValido, hojeEmBrasilia, somarDias } from '../src/lib/faltosos/dias.js';
import { STATUS, fecharComoVolta, idDaVolta, textoDaVolta } from '../src/lib/faltosos/planoImportacao.js';
import { montarVolta } from '../src/lib/faltosos/lotesImportacao.js';
import { invalidData } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG, MAXIMOS } from './_catracaMensagens.js';

export const DIAS_PARA_TRAS = 400;
const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// O pedido catraca-presencas. Devolve { value: [{ idCliente, dia, hora }] } ou
// { refusal }. O dia vale de 400 dias atrás até hoje, em Brasília: dá para
// recuperar o histórico dos logs, mas passagem do futuro é dado errado.
export function lerPassagens(body, hoje = hojeEmBrasilia()) {
  const lista = body?.passagens;
  if (!Array.isArray(lista) || lista.length === 0 || lista.length > MAXIMOS.passagens) {
    return { refusal: invalidData('passagens', MSG.passagens) };
  }
  const limite = somarDias(hoje, -DIAS_PARA_TRAS);
  const saida = [];
  for (const p of lista) {
    if (!Number.isInteger(p?.idCliente) || p.idCliente < 1 || p.idCliente > 2147483647) {
      return { refusal: invalidData('idCliente', MSG.idCliente) };
    }
    if (!diaValido(p.dia) || p.dia > hoje || p.dia < limite) return { refusal: invalidData('dia', MSG.dia) };
    if (typeof p.hora !== 'string' || !HORA_RE.test(p.hora)) return { refusal: invalidData('hora', MSG.hora) };
    saida.push({ idCliente: p.idCliente, dia: p.dia, hora: p.hora });
  }
  return { value: saida };
}

const menorHora = (a, b) => (a && b ? (a < b ? a : b) : a || b || null);
const ordenar = (lista) => [...lista].sort((x, y) => String(x).localeCompare(String(y), 'pt-BR'));

// Soma a passagem ao documento do mês. `atual` é o documento lido (ou null).
// `mudou` diz se o dia gravado é diferente do que já existia.
export function mesclarDia(atual, { leadId, dia, hora }) {
  const dias = { ...(atual?.dias || {}) };
  const antes = dias[dia] || null;
  const novo = {
    hora: menorHora(antes?.hora ?? null, hora),
    origens: ordenar(new Set([...(Array.isArray(antes?.origens) ? antes.origens : []), 'catraca'])),
    modalidades: Array.isArray(antes?.modalidades) ? antes.modalidades : [],
  };
  const igual = Boolean(antes) && antes.hora === novo.hora && JSON.stringify(antes.origens) === JSON.stringify(novo.origens);
  dias[dia] = novo;
  return { doc: { leadId, mes: dia.slice(0, 7), dias }, mudou: !igual };
}

// Se o aluno estava faltando e passou num dia depois da última presença, o
// período fecha como volta nesse dia. `dias` são os dias de passagem recebidos
// para este aluno. Devolve null quando não há o que fechar.
export function planejarVolta({ estado, dias, hoje }) {
  if (estado?.status !== STATUS.FALTANDO || !diaValido(estado.ultimaPresenca) || !diaValido(estado.inicioFalta)) return null;
  const novos = dias.filter((d) => diaValido(d) && d > estado.ultimaPresenca && d <= hoje).sort();
  if (novos.length === 0) return null;
  const voltouEm = novos[0];
  const fechado = fecharComoVolta(estado, { voltouEm, voltouEntre: null }, novos[novos.length - 1], null);
  return { estado: { ...fechado, atualizadoPor: 'catraca' }, voltouEm, inicioFalta: estado.inicioFalta };
}

// A linha "Voltou a treinar" da ficha. Mesmo id e mesmo desenho da importação,
// sem autor, com a marca de que veio da catraca.
export function linhaDaVolta({ lead, inicioFalta, voltouEm, carimbo }) {
  const op = montarVolta({
    volta: {
      id: idDaVolta(lead.id, inicioFalta), leadId: lead.id, lead, text: textoDaVolta({ voltouEm }), voltouEm, voltouEntre: null, inicioFalta,
    },
    importacaoId: null,
    quem: null,
    carimbo,
  });
  return { id: op.id, dados: { ...op.dados, via: 'catraca' } };
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaPresenca.test.js api/__tests__/catracaVinculo.test.js`
Expected: PASS. Se `linhaDaVolta` falhar por campo diferente, leia o `montarVolta` (`src/lib/faltosos/lotesImportacao.js:130`) e ajuste só o teste ao que a importação realmente grava, sem mudar a importação.

- [ ] **Passo 5: Rodar os testes de imports puros**

Run: `npx vitest run src/lib/__tests__/faltosos.imports.test.js`
Expected: PASS (nenhum módulo de `src/lib/faltosos/` ganhou import novo).

- [ ] **Passo 6: Commit**

```bash
git add api/_catracaPresenca.js api/__tests__/catracaPresenca.test.js
git commit -m "feat: passagens, dia de presença e volta do aluno pela catraca"
```

---

## Tarefa 5: A situação, o horário e a configuração da catraca (arquivo puro)

**Files:**
- Create: `src/lib/catracaIntegration.js`
- Create: `src/lib/__tests__/catracaIntegration.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

```js
import { describe, it, expect } from 'vitest';
import {
  ESTADO_CATRACA, FUNCIONAMENTO_PADRAO, lerConfigDaCatraca, funcionamentoDe, dentroDoFuncionamento,
  catracaEstado, avisoDaCatraca, contagemDoDia,
} from '../catracaIntegration.js';

// Segunda 30/11/2026, meio-dia em Brasília, é 15h em UTC.
const SEG_12H = new Date('2026-11-30T15:00:00Z');
const SEG_23H = new Date('2026-12-01T02:00:00Z');
const DOM_12H = new Date('2026-11-29T15:00:00Z');
const visto = (min, base = SEG_12H) => new Date(base.getTime() - min * 60000);
const integ = (extra = {}) => ({ keyHash: 'h', lastSeenAt: visto(2), ...extra });

describe('lerConfigDaCatraca', () => {
  it('aceita a chave da foto facial e o horário, ordenando os dias', () => {
    expect(lerConfigDaCatraca({ usarFotoFacial: false })).toEqual({ usarFotoFacial: false });
    expect(lerConfigDaCatraca({ funcionamento: { dias: [6, 1, 2], de: '06:00', ate: '22:30' } }))
      .toEqual({ funcionamento: { dias: [1, 2, 6], de: '06:00', ate: '22:30' } });
  });

  it('recusa campo fora do formato e corpo sem nada a gravar', () => {
    expect(lerConfigDaCatraca({})).toBeNull();
    expect(lerConfigDaCatraca({ usarFotoFacial: 'sim' })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [], de: '06:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [1, 1], de: '06:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [7], de: '06:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [1], de: '6:00', ate: '22:00' } })).toBeNull();
    expect(lerConfigDaCatraca({ funcionamento: { dias: [1], de: '22:00', ate: '06:00' } })).toBeNull();
  });
});

describe('horário de funcionamento', () => {
  it('sem configuração vale segunda a sábado, das 6h às 22h', () => {
    expect(funcionamentoDe({})).toEqual(FUNCIONAMENTO_PADRAO);
    expect(funcionamentoDe({ funcionamento: { dias: [1], de: '08:00', ate: '12:00' } })).toEqual({ dias: [1], de: '08:00', ate: '12:00' });
  });

  it('conta o dia e a hora de Brasília', () => {
    const f = FUNCIONAMENTO_PADRAO;
    expect(dentroDoFuncionamento(SEG_12H, f)).toBe(true);
    expect(dentroDoFuncionamento(SEG_23H, f)).toBe(false);
    expect(dentroDoFuncionamento(DOM_12H, f)).toBe(false);
  });
});

describe('catracaEstado', () => {
  it('sem chave, revogada e aguardando o programa', () => {
    expect(catracaEstado(null, SEG_12H)).toBe(ESTADO_CATRACA.SEM_CHAVE);
    expect(catracaEstado({ keyHash: 'h', revokedAt: new Date() }, SEG_12H)).toBe(ESTADO_CATRACA.REVOGADA);
    expect(catracaEstado({ keyHash: 'h' }, SEG_12H)).toBe(ESTADO_CATRACA.AGUARDANDO);
  });

  it('conectada com sinal recente, e sem sinal passando de 15 minutos dentro do horário', () => {
    expect(catracaEstado(integ(), SEG_12H)).toBe(ESTADO_CATRACA.CONECTADA);
    expect(catracaEstado(integ({ lastSeenAt: visto(16) }), SEG_12H)).toBe(ESTADO_CATRACA.SEM_SINAL);
  });

  it('fora do horário, o silêncio não é problema', () => {
    expect(catracaEstado(integ({ lastSeenAt: visto(300, SEG_23H) }), SEG_23H)).toBe(ESTADO_CATRACA.CONECTADA);
    expect(catracaEstado(integ({ lastSeenAt: visto(300, DOM_12H) }), DOM_12H)).toBe(ESTADO_CATRACA.CONECTADA);
  });

  it('formato não entendido ganha do resto, e o Timestamp do Firestore também serve', () => {
    expect(catracaEstado(integ({ formatChanged: true }), SEG_12H)).toBe(ESTADO_CATRACA.FORMATO);
    expect(catracaEstado(integ({ lastSeenAt: { toDate: () => visto(1) } }), SEG_12H)).toBe(ESTADO_CATRACA.CONECTADA);
  });
});

describe('avisoDaCatraca', () => {
  it('só avisa sem sinal e formato, com id por dia', () => {
    expect(avisoDaCatraca({ integracao: integ(), agora: SEG_12H })).toBeNull();
    expect(avisoDaCatraca({ integracao: null, agora: SEG_12H })).toBeNull();
    const sem = avisoDaCatraca({ integracao: integ({ lastSeenAt: visto(20) }), agora: SEG_12H });
    expect(sem).toMatchObject({ id: 'catraca-sem-sinal:2026-11-30', titulo: 'A catraca parou de enviar presenças', subtitulo: 'Sem sinal há 20 min.' });
    const horas = avisoDaCatraca({ integracao: integ({ lastSeenAt: visto(150) }), agora: SEG_12H });
    expect(horas.subtitulo).toBe('Sem sinal há 2 h.');
    const formato = avisoDaCatraca({ integracao: integ({ formatChanged: true }), agora: SEG_12H });
    expect(formato.id).toBe('catraca-formato:2026-11-30');
    expect(formato.titulo).toMatch(/não entendeu/);
  });
});

describe('contagemDoDia', () => {
  it('lê o dia pedido e completa o que falta com zero', () => {
    const integracao = { contagens: { '2026-11-30': { pessoas: 12, semVinculo: 3 } } };
    expect(contagemDoDia(integracao, '2026-11-30')).toEqual({ pessoas: 12, semVinculo: 3, fotosGravadas: 0, fotosPuladas: 0 });
    expect(contagemDoDia(integracao, '2026-11-29')).toEqual({ pessoas: 0, semVinculo: 0, fotosGravadas: 0, fotosPuladas: 0 });
    expect(contagemDoDia(null, '2026-11-30').pessoas).toBe(0);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/catracaIntegration.test.js`
Expected: FAIL, módulo `../catracaIntegration.js` não encontrado.

- [ ] **Passo 3: Implementar**

```js
// A situação da catraca, o horário de funcionamento e o aviso de "sem sinal".
// Puro e sem import: a tela de Configurações, o sino e a api (validação da
// configuração) leem daqui. O dia e a hora são sempre os de Brasília.
export const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const FUNCIONAMENTO_PADRAO = Object.freeze({ dias: Object.freeze([1, 2, 3, 4, 5, 6]), de: '06:00', ate: '22:00' });
// Passou disso sem sinal, dentro do horário, a tela e o sino avisam.
export const SEM_SINAL_MINUTOS = 15;

export const ESTADO_CATRACA = Object.freeze({
  SEM_CHAVE: 'sem-chave',
  REVOGADA: 'revogada',
  AGUARDANDO: 'aguardando',
  CONECTADA: 'conectada',
  SEM_SINAL: 'sem-sinal',
  FORMATO: 'formato',
});

export const ESTADO_CATRACA_TEXTO = Object.freeze({
  'sem-chave': 'Sem chave',
  revogada: 'Chave revogada',
  aguardando: 'Aguardando o programa',
  conectada: 'Conectada',
  'sem-sinal': 'Sem sinal',
  formato: 'Log não entendido',
});

// O corpo do catraca-config (usarFotoFacial e funcionamento, juntos ou um só).
// Devolve o que vai gravar, ou null se algum campo estiver fora do formato ou se
// não houver nada a gravar.
export function lerConfigDaCatraca(corpo) {
  const saida = {};
  if (corpo && 'usarFotoFacial' in corpo) {
    if (typeof corpo.usarFotoFacial !== 'boolean') return null;
    saida.usarFotoFacial = corpo.usarFotoFacial;
  }
  if (corpo && 'funcionamento' in corpo) {
    const f = corpo.funcionamento;
    const dias = Array.isArray(f?.dias) ? f.dias : null;
    if (!dias || dias.length < 1 || dias.length > 7) return null;
    if (!dias.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) || new Set(dias).size !== dias.length) return null;
    if (!HORA_RE.test(f.de ?? '') || !HORA_RE.test(f.ate ?? '') || f.de >= f.ate) return null;
    saida.funcionamento = { dias: [...dias].sort((a, b) => a - b), de: f.de, ate: f.ate };
  }
  return Object.keys(saida).length ? saida : null;
}

export function funcionamentoDe(integracao) {
  const f = integracao?.funcionamento;
  if (Array.isArray(f?.dias) && HORA_RE.test(f.de ?? '') && HORA_RE.test(f.ate ?? '')) return { dias: f.dias, de: f.de, ate: f.ate };
  return { dias: [...FUNCIONAMENTO_PADRAO.dias], de: FUNCIONAMENTO_PADRAO.de, ate: FUNCIONAMENTO_PADRAO.ate };
}

const paraData = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);

const SEMANA = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const formatador = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

// O dia (AAAA-MM-DD), o dia da semana (0 = domingo) e a hora (HH:MM) em Brasília.
function emBrasilia(agora) {
  const p = Object.fromEntries(formatador.formatToParts(agora).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, semana: SEMANA.indexOf(p.weekday), hora: `${p.hour}:${p.minute}` };
}

export function dentroDoFuncionamento(agora, funcionamento) {
  const b = emBrasilia(agora);
  return funcionamento.dias.includes(b.semana) && b.hora >= funcionamento.de && b.hora < funcionamento.ate;
}

export function catracaEstado(integracao, agora = new Date()) {
  if (!integracao?.keyHash) return ESTADO_CATRACA.SEM_CHAVE;
  if (integracao.revokedAt) return ESTADO_CATRACA.REVOGADA;
  const visto = paraData(integracao.lastSeenAt);
  if (!visto) return ESTADO_CATRACA.AGUARDANDO;
  if (integracao.formatChanged === true) return ESTADO_CATRACA.FORMATO;
  const minutos = (agora.getTime() - visto.getTime()) / 60000;
  if (minutos > SEM_SINAL_MINUTOS && dentroDoFuncionamento(agora, funcionamentoDe(integracao))) return ESTADO_CATRACA.SEM_SINAL;
  return ESTADO_CATRACA.CONECTADA;
}

const tempoTexto = (min) => (min < 60 ? `${Math.floor(min)} min` : `${Math.floor(min / 60)} h`);

// O aviso do sino e do Início, ou null. O id leva o dia, então o "já li" vale
// até a virada.
export function avisoDaCatraca({ integracao, agora = new Date() }) {
  const estado = catracaEstado(integracao, agora);
  const dia = emBrasilia(agora).dia;
  if (estado === ESTADO_CATRACA.FORMATO) {
    return {
      id: `catraca-formato:${dia}`,
      estado,
      titulo: 'A catraca mandou um log que o programa não entendeu',
      subtitulo: 'Pode ter sido uma atualização da Next Fit. Veja em Configurações, Conexões, Catraca.',
      at: agora,
    };
  }
  if (estado !== ESTADO_CATRACA.SEM_SINAL) return null;
  const minutos = (agora.getTime() - paraData(integracao.lastSeenAt).getTime()) / 60000;
  return {
    id: `catraca-sem-sinal:${dia}`,
    estado,
    titulo: 'A catraca parou de enviar presenças',
    subtitulo: `Sem sinal há ${tempoTexto(minutos)}.`,
    at: agora,
  };
}

export function contagemDoDia(integracao, dia) {
  const c = integracao?.contagens?.[dia] || {};
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return { pessoas: n(c.pessoas), semVinculo: n(c.semVinculo), fotosGravadas: n(c.fotosGravadas), fotosPuladas: n(c.fotosPuladas) };
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/catracaIntegration.test.js`
Expected: PASS em todos os testes.

- [ ] **Passo 5: Commit**

```bash
git add src/lib/catracaIntegration.js src/lib/__tests__/catracaIntegration.test.js
git commit -m "feat: situação, horário e aviso da catraca"
```

---

## Tarefa 6: A base da rota, o banco falso e a autenticação pela chave

**Files:**
- Create: `api/_catracaBase.js`
- Create: `api/_catraca.js` (só o roteador, por enquanto)
- Create: `api/__tests__/_catracaBanco.js`
- Create: `api/__tests__/catracaRoute.test.js`

- [ ] **Passo 1: Criar o banco falso**

`api/__tests__/_catracaBanco.js` (imita o firebase-admin no que a rota usa: `snap.exists` é propriedade, a transação lê antes de gravar, o batch aceita até 500 operações e campo `undefined` é recusado):

```js
// Banco em memória que imita o firebase-admin no que a api da catraca usa.
// Como o SDK de servidor: snap.exists é propriedade (e não função), a transação
// só lê antes de gravar, o batch aceita até 500 operações e campo undefined
// numa gravação é recusado (o adminDb do projeto não liga
// ignoreUndefinedProperties). O que NÃO imita: where com operador que não seja
// ==, update com caminho pontilhado, contenção e repetição da transação.
const HORA = Object.freeze({ horaDoServidor: true });
const incremento = (n) => Object.freeze({ incremento: n });
const sentinela = (v) => v === HORA || (v && typeof v === 'object' && Object.keys(v).length === 1 && 'incremento' in v);
const mapaComum = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !sentinela(v);

function resolver(valor, anterior) {
  if (valor === HORA) return new Date();
  if (sentinela(valor)) return (Number(anterior) || 0) + valor.incremento;
  if (mapaComum(valor)) return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, resolver(v, anterior?.[k])]));
  return valor;
}

// Mescla mapas em profundidade, como o set com merge.
function mesclar(anterior, novo) {
  const saida = { ...(anterior || {}) };
  for (const [k, v] of Object.entries(novo)) {
    saida[k] = mapaComum(v) && mapaComum(saida[k]) ? mesclar(saida[k], v) : resolver(v, saida[k]);
  }
  return saida;
}

function recusarUndefined(valor, onde = 'documento') {
  if (valor === undefined) throw new Error(`campo undefined em ${onde}`);
  if (mapaComum(valor)) for (const [k, v] of Object.entries(valor)) recusarUndefined(v, `${onde}.${k}`);
  if (Array.isArray(valor)) valor.forEach((v, i) => recusarUndefined(v, `${onde}[${i}]`));
}

export function criarBanco() {
  const docs = new Map();
  const gravacoes = [];
  const chave = (partes) => partes.join('/');
  const existe = (partes) => docs.has(chave(partes));

  const snapshot = (partes) => {
    const d = docs.get(chave(partes));
    return { id: partes.at(-1), exists: d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) };
  };

  function gravar(partes, dados, modo) {
    recusarUndefined(dados);
    const atual = docs.get(chave(partes));
    docs.set(chave(partes), modo === 'merge' ? mesclar(atual, dados) : resolver(dados, undefined));
    gravacoes.push({ caminho: chave(partes), modo });
  }

  function ref(partes) {
    return {
      id: partes.at(-1),
      caminho: partes,
      collection: (nome) => consulta([...partes, nome]),
      get: async () => snapshot(partes),
      set: async (dados, opcoes) => gravar(partes, dados, opcoes?.merge ? 'merge' : 'set'),
      update: async (dados) => {
        if (!existe(partes)) throw Object.assign(new Error('5 NOT_FOUND'), { code: 5 });
        gravar(partes, dados, 'merge');
      },
      delete: async () => { docs.delete(chave(partes)); },
    };
  }

  function consulta(partes, filtros = [], campos = null, limite = null) {
    return {
      id: partes.at(-1),
      doc: (id) => ref([...partes, id]),
      where: (campo, op, valor) => {
        if (op !== '==') throw new Error(`operador ${op} fora do banco falso`);
        return consulta(partes, [...filtros, [campo, valor]], campos, limite);
      },
      select: (...c) => consulta(partes, filtros, c, limite),
      limit: (n) => consulta(partes, filtros, campos, n),
      get: async () => {
        const prefixo = `${chave(partes)}/`;
        let linhas = [...docs.entries()]
          .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
          .map(([k, dados]) => ({ id: k.slice(prefixo.length), dados }))
          .filter((l) => filtros.every(([c, v]) => (l.dados[c] ?? null) === v));
        if (limite != null) linhas = linhas.slice(0, limite);
        const documentos = linhas.map(({ id, dados }) => ({
          id,
          exists: true,
          data: () => structuredClone(campos ? Object.fromEntries(campos.map((c) => [c, dados[c]])) : dados),
        }));
        return { empty: documentos.length === 0, size: documentos.length, docs: documentos };
      },
    };
  }

  const adminDb = {
    collection: (nome) => consulta([nome]),
    getAll: async (...refs) => Promise.all(refs.map((r) => r.get())),
    batch: () => {
      const ops = [];
      const lote = {
        set: (r, d, o) => { ops.push(() => r.set(d, o)); return lote; },
        update: (r, d) => { ops.push(() => r.update(d)); return lote; },
        delete: (r) => { ops.push(() => r.delete()); return lote; },
        commit: async () => {
          if (ops.length > 500) throw new Error('batch com mais de 500 operações');
          for (const op of ops) await op();
        },
      };
      return lote;
    },
    runTransaction: async (fn) => {
      const escritas = [];
      let escreveu = false;
      const tx = {
        get: async (r) => {
          if (escreveu) throw new Error('leitura depois de escrita dentro da transação');
          return r.get();
        },
        set: (r, d, o) => { escreveu = true; escritas.push(() => r.set(d, o)); },
        update: (r, d) => { escreveu = true; escritas.push(() => r.update(d)); },
        delete: (r) => { escreveu = true; escritas.push(() => r.delete()); },
        create: (r, d) => {
          escreveu = true;
          escritas.push(async () => {
            if (existe(r.caminho)) throw Object.assign(new Error('6 ALREADY_EXISTS'), { code: 6 });
            await r.set(d);
          });
        },
      };
      const resultado = await fn(tx);
      for (const e of escritas) await e();
      return resultado;
    },
  };

  const admin = { firestore: { FieldValue: { serverTimestamp: () => HORA, increment: incremento } } };

  return {
    adminDb,
    admin,
    gravacoes,
    // Caminhos completos, como 'tenants/acad' ou 'artifacts/acad/public/data/stronix_leads/l1'.
    semear: (caminho, dados) => { docs.set(caminho, structuredClone(dados)); },
    ler: (caminho) => (docs.has(caminho) ? structuredClone(docs.get(caminho)) : undefined),
    listar: (prefixo) => [...docs.keys()].filter((k) => k.startsWith(`${prefixo}/`)),
    limpar: () => { docs.clear(); gravacoes.length = 0; },
  };
}
```

- [ ] **Passo 2: Escrever os testes de autenticação, que falham**

`api/__tests__/catracaRoute.test.js` (esta tarefa cria o arquivo com a autenticação; as tarefas 7 a 10 acrescentam blocos `describe` no fim):

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// A rota inteira, com o Firestore trocado por um banco em memória (ver
// _catracaBanco.js, que lista o que ele imita e o que não).
const ctx = vi.hoisted(() => ({ banco: null, auth: null, admin: false, limite: { ok: true, chamadas: [] } }));

vi.mock('../_firebaseAdmin.js', async () => {
  const { criarBanco } = await import('./_catracaBanco.js');
  ctx.banco = criarBanco();
  return { adminDb: ctx.banco.adminDb, admin: ctx.banco.admin, verifyRequest: async () => ctx.auth };
});
vi.mock('../_auth.js', () => ({ isTenantAdmin: async () => ctx.admin }));
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    ctx.limite.chamadas.push(chave);
    return ctx.limite.ok ? { ok: true } : { ok: false, retryAfterMs: 1000 };
  },
}));

const { handleCatraca } = await import('../_catraca.js');
const { generateCatracaKey } = await import('../_catracaKey.js');
const { generateZapKey } = await import('../_zapAuth.js');

const ACAD = 'acad';
const A = (nome, id) => `artifacts/${ACAD}/public/data/${nome}/${id}`;
const { key: CHAVE, keyHash } = generateCatracaKey();

const tenant = (extra = {}) => ({
  status: 'active', modules: ['faltosos'],
  integrations: { catraca: { keyHash, keyPrefix: CHAVE.slice(0, 12), revokedAt: null } },
  ...extra,
});

// Chama o roteador como a Vercel chamaria, e devolve { status, corpo }.
async function chamar(action, corpo = {}, { chave = CHAVE, tenantId = ACAD } = {}) {
  const req = { method: 'POST', headers: chave ? { 'x-catraca-key': chave } : {}, body: { action, tenant: tenantId, ...corpo } };
  const saida = { status: null, corpo: null };
  const res = { status(c) { saida.status = c; return this; }, json(b) { saida.corpo = b; return this; } };
  await handleCatraca(req, res);
  return saida;
}

beforeEach(() => {
  ctx.banco.limpar();
  ctx.auth = null;
  ctx.admin = false;
  ctx.limite = { ok: true, chamadas: [] };
  ctx.banco.semear('tenants/acad', tenant());
  // Segunda, 30/11/2026, meio-dia em Brasília.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

describe('autenticação pela chave', () => {
  const corpoStatus = { versao: '0.1.0' };

  it('sem chave ou sem academia: 401', async () => {
    expect((await chamar('catraca-status', corpoStatus, { chave: null })).status).toBe(401);
    expect((await chamar('catraca-status', corpoStatus, { tenantId: null })).status).toBe(401);
  });

  it('chave errada, chave do Zap e academia que não existe respondem igual: 401', async () => {
    const errada = await chamar('catraca-status', corpoStatus, { chave: generateCatracaKey().key });
    const doZap = await chamar('catraca-status', corpoStatus, { chave: generateZapKey().key });
    const semAcademia = await chamar('catraca-status', corpoStatus, { tenantId: 'outra' });
    for (const r of [errada, doZap, semAcademia]) expect(r).toEqual({ status: 401, corpo: { error: 'credencial_invalida', message: 'Credencial inválida.' } });
  });

  it('identificador fora do formato nem chega ao banco', async () => {
    const r = await chamar('catraca-status', corpoStatus, { tenantId: 'a/b' });
    expect(r.status).toBe(401);
    expect(ctx.banco.gravacoes).toHaveLength(0);
  });

  it('chave revogada: 401', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: new Date() } } }));
    expect((await chamar('catraca-status', corpoStatus)).status).toBe(401);
  });

  it('academia suspensa: 403 academia_bloqueada', async () => {
    ctx.banco.semear('tenants/acad', tenant({ status: 'suspended' }));
    const r = await chamar('catraca-status', corpoStatus);
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('academia_bloqueada');
  });

  it('sem o Stronix 2.0 ligado: 403 modulo_desligado', async () => {
    ctx.banco.semear('tenants/acad', tenant({ modules: [] }));
    const r = await chamar('catraca-status', corpoStatus);
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('modulo_desligado');
  });

  it('ação desconhecida: 400', async () => {
    const r = await chamar('catraca-xyz');
    expect(r.status).toBe(400);
  });
});
```

- [ ] **Passo 3: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: FAIL, módulo `../_catraca.js` não encontrado.

- [ ] **Passo 4: Criar a base da rota**

`api/_catracaBase.js`:

```js
// O que as ações da catraca dividem: a autenticação pela chave do programa e
// pelo gestor, as coleções da academia, os limites por hora e o formato da
// resposta. Os handlers moram em _catraca.js (e, no PR de fotos, em
// _catracaFotos.js).
import { adminDb, verifyRequest } from './_firebaseAdmin.js';
import { isTenantAdmin } from './_auth.js';
import { refusal, tenantBlocked, ZAP_LEAD_MESSAGES } from './_zapLead.js';
import { verifyCatracaKey } from './_catracaKey.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { MODULES, hasModule } from '../src/lib/modules.js';

// Mesmo formato de identificador de api/zap.js e api/tenant-resolve.js: "a/b"
// viraria caminho aninhado e lançaria erro antes da autenticação.
export const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export const PATHS = Object.freeze({
  LEADS: 'stronix_leads',
  PRESENCAS: 'stronix_presencas',
  FALTOSOS: 'stronix_faltosos',
  INTERACOES: 'stronix_interactions',
  VINCULOS: 'stronix_catraca_vinculos',
});

const HORA = 60 * 60 * 1000;
// Por hora e por academia. A carga inicial do programa (histórico de logs e
// fotos) cabe folgada: 500 passagens por pedido e 10 fotos por pedido.
export const LIMITES = Object.freeze({
  status: { limit: 60, windowMs: HORA },
  vinculos: { limit: 12, windowMs: HORA },
  rotulos: { limit: 60, windowMs: HORA },
  presencas: { limit: 600, windowMs: HORA },
  fotos: { limit: 300, windowMs: HORA },
});

export const colecaoDaAcademia = (tenantId, nome) => adminDb.collection('artifacts').doc(tenantId)
  .collection('public').doc('data').collection(nome);
export const tenantRef = (tenantId) => adminDb.collection('tenants').doc(tenantId);
export const responder = (res, { status, body }) => res.status(status).json(body);

const credencialInvalida = () => refusal(401, 'credencial_invalida', 'Credencial inválida.');

// Autentica o programa da catraca: identificador no formato da casa, chave da
// academia, academia ativa e Stronix 2.0 ligado. Devolve { tenantId, tenant,
// catraca, chave } ou { refusal }. Academia inexistente responde igual a chave
// errada. A chave em claro volta porque é o segredo do embaralhamento do vínculo.
export async function abrirPelaChave(req) {
  const chave = req.headers?.['x-catraca-key'];
  const tenantId = req.body?.tenant;
  if (!chave || !tenantId) return { refusal: refusal(401, 'credencial_ausente', 'Credencial ausente.') };
  if (typeof tenantId !== 'string' || !TENANT_RE.test(tenantId)) return { refusal: credencialInvalida() };
  const snap = await tenantRef(tenantId).get();
  const tenant = snap.exists ? snap.data() : null;
  const catraca = tenant?.integrations?.catraca;
  if (!catraca?.keyHash || catraca.revokedAt || !verifyCatracaKey(chave, catraca.keyHash)) return { refusal: credencialInvalida() };
  // O firebase-admin passa por cima das regras do Firestore, então a conta do
  // tenantActive é refeita aqui.
  if (tenantBlocked(tenant, new Date())) return { refusal: refusal(403, 'academia_bloqueada', ZAP_LEAD_MESSAGES.blocked) };
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'modulo_desligado', MSG.moduloDesligado) };
  return { tenantId, tenant, catraca, chave };
}

// Autentica o gestor logado no CRM (ID token): admin da academia, com o Stronix
// 2.0 ligado. Devolve { auth, tenantId, tenant } ou { refusal }.
export async function abrirComoGestor(req) {
  const auth = await verifyRequest(req);
  if (!auth?.tenantId) return { refusal: { status: 401, body: { error: 'Não autenticado.' } } };
  if (!(await isTenantAdmin(auth.tenantId, auth.uid))) {
    return { refusal: { status: 403, body: { error: 'Só o admin da academia pode alterar a integração.' } } };
  }
  const snap = await tenantRef(auth.tenantId).get();
  const tenant = snap.exists ? snap.data() : null;
  if (!hasModule(tenant, MODULES.FALTOSOS)) return { refusal: refusal(403, 'modulo_desligado', MSG.moduloDesligado) };
  return { auth, tenantId: auth.tenantId, tenant };
}

// Um ISO com fuso, sem data no futuro além de 10 minutos, ou null.
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
export function dataIso(valor, agora = new Date()) {
  if (typeof valor !== 'string' || !ISO.test(valor)) return null;
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) || d.getTime() > agora.getTime() + 10 * 60000 ? null : d;
}
```

`api/_catraca.js` (roteador mínimo; os handlers entram nas tarefas seguintes):

```js
// As ações da catraca em POST /api/zap (roteadas por api/zap.js): o programa que
// lê o log do Controle de acesso da Next Fit manda as passagens, o vínculo e o
// sinal de vida, e o gestor gera a chave e ajusta a configuração pela tela.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { responder, abrirPelaChave } from './_catracaBase.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';

const GESTOR = new Set(['catraca-generate', 'catraca-revoke', 'catraca-config', 'catraca-vincular']);

export async function handleCatraca(req, res) {
  const acao = req.body?.action;
  if (acao === 'catraca-status') return handleStatus(req, res);
  return res.status(400).json({ error: 'Ação inválida' });
}

// Provisório: as tarefas seguintes trocam isto pelos handlers de verdade.
async function handleStatus(req, res) {
  const acesso = await abrirPelaChave(req);
  if (acesso.refusal) return responder(res, acesso.refusal);
  return res.status(200).json({ ok: true, aviso: MSG.rateLimited, gestor: GESTOR.size });
}
```

- [ ] **Passo 5: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: PASS nos sete testes de autenticação.

- [ ] **Passo 6: Commit**

```bash
git add api/_catracaBase.js api/_catraca.js api/__tests__/_catracaBanco.js api/__tests__/catracaRoute.test.js
git commit -m "feat: base da rota da catraca, banco falso e autenticação pela chave"
```

---

## Tarefa 7: O sinal de vida do programa (`catraca-status`)

**Files:**
- Modify: `api/_catraca.js`
- Modify: `api/__tests__/catracaRoute.test.js`

- [ ] **Passo 1: Acrescentar os testes, que falham**

No fim de `api/__tests__/catracaRoute.test.js`:

```js
describe('catraca-status', () => {
  const sinal = (extra = {}) => ({ versao: '0.1.0', ultimaPassagem: '2026-11-30T14:55:00.000Z', naoEntendidas: 2, formatoMudou: false, ...extra });

  it('grava o sinal do programa e devolve a chave da foto facial', async () => {
    const r = await chamar('catraca-status', sinal());
    expect(r).toEqual({ status: 200, corpo: { ok: true, usarFotoFacial: true } });
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c).toMatchObject({ version: '0.1.0', unparsed: 2, formatChanged: false, keyHash });
    expect(c.lastSeenAt).toBeInstanceOf(Date);
    expect(c.lastPassAt).toEqual(new Date('2026-11-30T14:55:00.000Z'));
  });

  it('sem última passagem, não apaga a que já estava', async () => {
    await chamar('catraca-status', sinal());
    await chamar('catraca-status', sinal({ ultimaPassagem: null }));
    expect(ctx.banco.ler('tenants/acad').integrations.catraca.lastPassAt).toEqual(new Date('2026-11-30T14:55:00.000Z'));
  });

  it('formatoMudou verdadeiro fica gravado, e passagem no futuro é ignorada', async () => {
    await chamar('catraca-status', sinal({ formatoMudou: true, ultimaPassagem: '2030-01-01T00:00:00.000Z' }));
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c.formatChanged).toBe(true);
    expect(c.lastPassAt).toBeUndefined();
  });

  it('devolve usarFotoFacial falso quando a academia desligou', async () => {
    ctx.banco.semear('tenants/acad', tenant({ integrations: { catraca: { keyHash, revokedAt: null, usarFotoFacial: false } } }));
    expect((await chamar('catraca-status', sinal())).corpo.usarFotoFacial).toBe(false);
  });

  it('versão e contagem fora do formato viram valores seguros', async () => {
    await chamar('catraca-status', { versao: 12, naoEntendidas: -3 });
    const c = ctx.banco.ler('tenants/acad').integrations.catraca;
    expect(c.version).toBeNull();
    expect(c.unparsed).toBe(0);
  });

  it('conta no limite por academia e responde 429 quando estoura', async () => {
    await chamar('catraca-status', sinal());
    expect(ctx.limite.chamadas).toContain('catraca-status:acad');
    ctx.limite.ok = false;
    expect((await chamar('catraca-status', sinal())).status).toBe(429);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js -t "catraca-status"`
Expected: FAIL (o handler provisório responde outra coisa e não grava).

- [ ] **Passo 3: Implementar o handler**

Em `api/_catraca.js`, troque o conteúdo inteiro por:

```js
// As ações da catraca em POST /api/zap (roteadas por api/zap.js): o programa que
// lê o log do Controle de acesso da Next Fit manda as passagens, o vínculo e o
// sinal de vida, e o gestor gera a chave e ajusta a configuração pela tela.
// Spec: docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md.
import { admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { LIMITES, abrirPelaChave, dataIso, responder, tenantRef } from './_catracaBase.js';

const GESTOR = new Set(['catraca-generate', 'catraca-revoke', 'catraca-config', 'catraca-vincular']);

// Confere o limite por hora da ação. Devolve false (já respondendo 429) quando
// estourou.
async function dentroDoLimite(res, nome, tenantId) {
  const r = await checkRateLimit(`catraca-${nome}:${tenantId}`, LIMITES[nome]);
  if (r.ok) return true;
  responder(res, refusal(429, 'limite', MSG.rateLimited));
  return false;
}

export async function handleCatraca(req, res) {
  const acao = req.body?.action;
  if (acao === 'catraca-status') return handleStatus(req, res);
  if (GESTOR.has(acao)) return res.status(400).json({ error: 'Ação inválida' });
  return res.status(400).json({ error: 'Ação inválida' });
}

// O programa avisa que está vivo, com a versão, a última passagem lida e quantos
// blocos do log ele não entendeu. A tela e o aviso do sino leem daqui.
async function handleStatus(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, catraca } = acesso;
    if (!(await dentroDoLimite(res, 'status', tenantId))) return undefined;

    const b = req.body || {};
    const ultimaPassagem = dataIso(b.ultimaPassagem);
    const sinal = {
      lastSeenAt: admin.firestore.FieldValue.serverTimestamp(),
      version: typeof b.versao === 'string' ? b.versao.slice(0, 40) : null,
      unparsed: Number.isInteger(b.naoEntendidas) && b.naoEntendidas >= 0 ? b.naoEntendidas : 0,
      formatChanged: b.formatoMudou === true,
    };
    // Sem passagem nova, a última que já estava gravada continua valendo.
    if (ultimaPassagem) sinal.lastPassAt = ultimaPassagem;
    await tenantRef(tenantId).set({ integrations: { catraca: sinal } }, { merge: true });
    return res.status(200).json({ ok: true, usarFotoFacial: catraca.usarFotoFacial !== false });
  } catch (e) {
    throw scrubbedError('catraca-status', e);
  }
}
```

(O `GESTOR` e a linha duplicada do roteador ficam como estão por enquanto: a tarefa 10 troca o `if (GESTOR.has(acao))` pelo handler real.)

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: PASS (autenticação e status).

- [ ] **Passo 5: Commit**

```bash
git add api/_catraca.js api/__tests__/catracaRoute.test.js
git commit -m "feat: sinal de vida do programa da catraca"
```

---

## Tarefa 8: Vínculos e rótulos (`catraca-vinculos`, `catraca-rotulos`)

**Files:**
- Modify: `api/_catraca.js`
- Modify: `api/__tests__/catracaRoute.test.js`

- [ ] **Passo 1: Acrescentar os testes, que falham**

No topo do arquivo de teste, junto dos outros `await import`, acrescente:

```js
const { hashDoCpf, hashDoNome } = await import('../_catracaVinculo.js');
```

No fim do arquivo:

```js
describe('catraca-vinculos e catraca-rotulos', () => {
  const lead = (id, name, cpfDigits = '') => ctx.banco.semear(A('stronix_leads', id), { name, cpfDigits });
  const cli = (idCliente, { cpf = null, nome = null, ativo = true } = {}) => ({
    idCliente, cpf: cpf && hashDoCpf(CHAVE, cpf), nome: nome && hashDoNome(CHAVE, nome), ativo,
  });
  const vinculo = (id) => ctx.banco.ler(A('stronix_catraca_vinculos', id));

  it('liga pelo CPF, grava o vínculo e devolve quem ficou ligado', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    lead('l2', 'Bia Lima', '11144477735');
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' })] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, vinculados: [10], semVinculo: [], conflitos: [], gravados: 1 });
    expect(vinculo(10)).toMatchObject({ idCliente: 10, leadId: 'l1', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
  });

  it('o mesmo pedido de novo não grava nada', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    const corpo = { clientes: [cli(10, { cpf: '52998224725' })] };
    await chamar('catraca-vinculos', corpo);
    const antes = ctx.banco.gravacoes.length;
    const r = await chamar('catraca-vinculos', corpo);
    expect(r.corpo.gravados).toBe(0);
    expect(ctx.banco.gravacoes.length).toBe(antes);
  });

  it('quem não casa e tem contrato valendo vai para a lista, e o rótulo guarda o nome só dele', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    const r = await chamar('catraca-vinculos', {
      clientes: [cli(10, { cpf: '52998224725' }), cli(20, { cpf: '11144477735' }), cli(30, { cpf: '22233344405', ativo: false })],
    });
    expect(r.corpo.semVinculo).toEqual([20]);
    expect(vinculo(20)).toMatchObject({ leadId: null, semVinculo: true, ativo: true });
    expect(vinculo(30)).toBeUndefined();

    const rot = await chamar('catraca-rotulos', { rotulos: [{ idCliente: 20, nome: 'Carlos  Teste' }, { idCliente: 10, nome: 'Ana Souza' }, { idCliente: 99, nome: 'Fulano' }] });
    expect(rot.corpo).toEqual({ ok: true, guardados: 1 });
    expect(vinculo(20).nome).toBe('Carlos Teste');
    expect(vinculo(10).nome).toBeUndefined();
  });

  it('conflito de CPF entra na lista com a marca de conflito', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' }), cli(11, { cpf: '52998224725' })] });
    expect(r.corpo.vinculados).toEqual([]);
    expect(r.corpo.conflitos.sort()).toEqual([10, 11]);
    expect(vinculo(10)).toMatchObject({ leadId: null, semVinculo: true, conflito: true });
  });

  it('o vínculo manual nunca é sobrescrito, nem o desligamento manual', async () => {
    lead('l1', 'Ana Souza', '52998224725');
    lead('l2', 'Bia Lima');
    ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: 'l2', por: 'manual', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_catraca_vinculos', 11), { idCliente: 11, leadId: null, por: 'manual', ativo: true, semVinculo: false, conflito: false });
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' }), cli(11, { cpf: '52998224725' })] });
    expect(r.corpo.vinculados).toEqual([10]);
    expect(vinculo(10).leadId).toBe('l2');
    expect(vinculo(11).leadId).toBeNull();
    expect(vinculo(11).por).toBe('manual');
  });

  it('um vínculo automático que deixou de casar volta a não ter aluno', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: 'l1', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    const r = await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' })] });
    expect(r.corpo.semVinculo).toEqual([10]);
    expect(vinculo(10)).toMatchObject({ leadId: null, por: null, semVinculo: true });
  });

  it('pedido fora do formato: 400 com o campo, e nada é lido nem gravado', async () => {
    const r = await chamar('catraca-vinculos', { clientes: [{ idCliente: 1, cpf: '52998224725', nome: null, ativo: true }] });
    expect(r.status).toBe(400);
    expect(r.corpo).toMatchObject({ error: 'dados_invalidos', field: 'clientes' });
    expect((await chamar('catraca-rotulos', { rotulos: [] })).corpo.field).toBe('rotulos');
  });

  it('usa os limites próprios de cada ação', async () => {
    await chamar('catraca-vinculos', { clientes: [cli(10, { cpf: '52998224725' })] });
    await chamar('catraca-rotulos', { rotulos: [{ idCliente: 10, nome: 'Ana' }] });
    expect(ctx.limite.chamadas).toEqual(['catraca-vinculos:acad', 'catraca-rotulos:acad']);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js -t "catraca-vinculos"`
Expected: FAIL (as ações ainda respondem 400 "Ação inválida").

- [ ] **Passo 3: Implementar os handlers**

Em `api/_catraca.js`, troque os imports do topo por:

```js
import { adminDb, admin } from './_firebaseAdmin.js';
import { checkRateLimit } from './_rateLimit.js';
import { refusal, invalidData, scrubbedError } from './_zapLead.js';
import { CATRACA_MENSAGENS as MSG } from './_catracaMensagens.js';
import { casarClientes, lerClientes, lerRotulos } from './_catracaVinculo.js';
import { PATHS, LIMITES, abrirPelaChave, colecaoDaAcademia, dataIso, responder, tenantRef } from './_catracaBase.js';
```

No roteador `handleCatraca`, acrescente antes da linha `if (GESTOR.has(acao))`:

```js
  if (acao === 'catraca-vinculos') return handleVinculos(req, res);
  if (acao === 'catraca-rotulos') return handleRotulos(req, res);
```

E acrescente no fim do arquivo:

```js
const SERVER_TS = () => admin.firestore.FieldValue.serverTimestamp();
const CAMPOS_DO_VINCULO = ['leadId', 'por', 'ativo', 'semVinculo', 'conflito'];

// Casa os clientes da Next Fit com os alunos do Stronilead, pelo CPF e pelo nome
// embaralhados, e grava só o que mudou. O pedido leva todos os clientes de uma
// vez, porque a regra "único nos dois lados" precisa ver todos.
async function handleVinculos(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId, chave } = acesso;
    if (!(await dentroDoLimite(res, 'vinculos', tenantId))) return undefined;
    const clientes = lerClientes(req.body?.clientes);
    if (!clientes) return responder(res, invalidData('clientes', MSG.clientes));

    const [leadsSnap, atuaisSnap] = await Promise.all([
      colecaoDaAcademia(tenantId, PATHS.LEADS).select('name', 'cpfDigits').get(),
      colecaoDaAcademia(tenantId, PATHS.VINCULOS).get(),
    ]);
    const leads = leadsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const atuais = new Map(atuaisSnap.docs.map((d) => [Number(d.id), d.data()]));
    const { vinculos, conflitos, semVinculo } = casarClientes({ clientes, leads, chave });
    const doVinculo = new Map(vinculos.map((v) => [v.idCliente, v]));
    const emConflito = new Set(conflitos);
    const sem = new Set(semVinculo);

    const escritas = [];
    const vinculados = [];
    const listaSem = [];
    for (const c of clientes) {
      const antes = atuais.get(c.idCliente) || null;
      // O que o gestor ligou ou desligou à mão fica como ele deixou.
      if (antes?.por === 'manual') {
        if (antes.leadId) vinculados.push(c.idCliente);
        continue;
      }
      const v = doVinculo.get(c.idCliente);
      let novo;
      if (v) {
        novo = { leadId: v.leadId, por: v.por, ativo: c.ativo, semVinculo: false, conflito: false };
        vinculados.push(c.idCliente);
      } else if (emConflito.has(c.idCliente) || sem.has(c.idCliente)) {
        novo = { leadId: null, por: null, ativo: c.ativo, semVinculo: c.ativo, conflito: emConflito.has(c.idCliente) };
        if (c.ativo) listaSem.push(c.idCliente);
      } else if (antes) {
        novo = { leadId: null, por: null, ativo: c.ativo, semVinculo: false, conflito: false };
      } else {
        continue;
      }
      if (antes && CAMPOS_DO_VINCULO.every((k) => (antes[k] ?? null) === novo[k])) continue;
      escritas.push({ id: c.idCliente, dados: { idCliente: c.idCliente, ...novo, atualizadoEm: SERVER_TS() } });
    }

    for (let i = 0; i < escritas.length; i += 400) {
      const lote = adminDb.batch();
      for (const e of escritas.slice(i, i + 400)) {
        lote.set(colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(e.id)), e.dados, { merge: true });
      }
      await lote.commit();
    }
    return res.status(200).json({
      ok: true, vinculados, semVinculo: listaSem, conflitos: clientes.filter((c) => emConflito.has(c.idCliente)).map((c) => c.idCliente), gravados: escritas.length,
    });
  } catch (e) {
    throw scrubbedError('catraca-vinculos', e);
  }
}

// O nome em claro, só de quem ficou sem vínculo. A tela mostra esse nome para o
// gestor ligar à mão. Cliente que já tem aluno ou que a lista não conhece é
// ignorado.
async function handleRotulos(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    if (!(await dentroDoLimite(res, 'rotulos', tenantId))) return undefined;
    const rotulos = lerRotulos(req.body?.rotulos);
    if (!rotulos) return responder(res, invalidData('rotulos', MSG.rotulos));

    const refs = rotulos.map((r) => colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(r.idCliente)));
    const snaps = await adminDb.getAll(...refs);
    const lote = adminDb.batch();
    let guardados = 0;
    snaps.forEach((s, i) => {
      if (s.exists && s.data().semVinculo === true) {
        lote.set(refs[i], { nome: rotulos[i].nome }, { merge: true });
        guardados += 1;
      }
    });
    if (guardados > 0) await lote.commit();
    return res.status(200).json({ ok: true, guardados });
  } catch (e) {
    throw scrubbedError('catraca-rotulos', e);
  }
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: PASS em todos os `describe` até aqui.

- [ ] **Passo 5: Commit**

```bash
git add api/_catraca.js api/__tests__/catracaRoute.test.js
git commit -m "feat: vínculo e rótulos dos clientes da Next Fit"
```

---

## Tarefa 9: As passagens (`catraca-presencas`)

**Files:**
- Modify: `api/_catraca.js`
- Modify: `api/__tests__/catracaRoute.test.js`

- [ ] **Passo 1: Acrescentar os testes, que falham**

No fim de `api/__tests__/catracaRoute.test.js`:

```js
describe('catraca-presencas', () => {
  const semearAluno = () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'l1', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana Teste', consultantId: 'c1', consultantAuthUid: 'u1' });
  };
  const passagem = (extra = {}) => ({ idCliente: 7, dia: '2026-11-29', hora: '07:04', ...extra });
  const mes = () => ctx.banco.ler(A('stronix_presencas', 'l1_2026-11'));
  const contagens = (dia) => ctx.banco.ler('tenants/acad').integrations.catraca.contagens?.[dia];

  it('grava o dia da presença no formato da importação e conta a pessoa', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, gravadas: 1, jaExistiam: 0, voltaram: 0, semVinculo: 0 });
    expect(mes()).toEqual({ leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '07:04', origens: ['catraca'], modalidades: [] } } });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1 });
  });

  it('a mesma passagem de novo não grava nem conta outra vez', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem()] });
    const r = await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(r.corpo).toEqual({ ok: true, gravadas: 0, jaExistiam: 1, voltaram: 0, semVinculo: 0 });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1 });
  });

  it('soma a catraca ao dia que a agenda já tinha, sem perder a modalidade', async () => {
    semearAluno();
    ctx.banco.semear(A('stronix_presencas', 'l1_2026-11'), { leadId: 'l1', mes: '2026-11', dias: { '2026-11-29': { hora: '09:00', origens: ['agenda'], modalidades: ['Funcional'] } } });
    await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(mes().dias['2026-11-29']).toEqual({ hora: '07:04', origens: ['agenda', 'catraca'], modalidades: ['Funcional'] });
  });

  it('passagem de quem não tem vínculo é descartada e contada', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem(), passagem({ idCliente: 99 })] });
    expect(r.corpo).toMatchObject({ gravadas: 1, semVinculo: 1 });
    expect(contagens('2026-11-29')).toEqual({ pessoas: 1, semVinculo: 1 });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(1);
  });

  it('aluno apagado depois do vínculo também conta como sem vínculo', async () => {
    ctx.banco.semear(A('stronix_catraca_vinculos', 7), { idCliente: 7, leadId: 'sumiu', por: 'cpf', ativo: true, semVinculo: false, conflito: false });
    const r = await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(r.corpo).toMatchObject({ gravadas: 0, semVinculo: 1 });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(0);
  });

  describe('a volta do aluno faltoso', () => {
    const faltando = () => ({
      leadId: 'l1', status: 'faltando', ultimaPresenca: '2026-11-13', inicioFalta: '2026-11-14', urgente: true, professorId: 'p1',
      tarefa: { status: 'pendente', inicioFalta: '2026-11-14', marco: 14 },
    });

    it('fecha o período como voltou, fecha a tarefa e grava a linha da ficha', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      const r = await chamar('catraca-presencas', { passagens: [passagem()] });
      expect(r.corpo).toMatchObject({ gravadas: 1, voltaram: 1 });
      expect(ctx.banco.ler(A('stronix_faltosos', 'l1'))).toMatchObject({
        status: 'voltou', voltouEm: '2026-11-29', voltouEntre: null, ultimaPresenca: '2026-11-29', urgente: false,
        professorId: 'p1', atualizadoPor: 'catraca', tarefa: { status: 'voltou', marco: 14 },
      });
      const linha = ctx.banco.ler(A('stronix_interactions', 'volta_l1_2026-11-14'));
      expect(linha).toMatchObject({
        leadId: 'l1', type: 'presence_return', text: 'Voltou a treinar em 29/11', via: 'catraca', leadConsultantId: 'c1', consultantName: null,
      });
      expect(linha.createdAt).toBeInstanceOf(Date);
    });

    it('a segunda chamada não fecha de novo nem regrava a linha', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      await chamar('catraca-presencas', { passagens: [passagem()] });
      const r = await chamar('catraca-presencas', { passagens: [passagem()] });
      expect(r.corpo).toMatchObject({ gravadas: 0, voltaram: 0 });
    });

    it('passagem de antes da última presença só grava o dia, sem voltar', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      const r = await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-11-10' })] });
      expect(r.corpo).toMatchObject({ gravadas: 1, voltaram: 0 });
      expect(ctx.banco.ler(A('stronix_faltosos', 'l1')).status).toBe('faltando');
    });

    it('vários dias de uma vez: a volta é no primeiro dia depois da última presença', async () => {
      semearAluno();
      ctx.banco.semear(A('stronix_faltosos', 'l1'), faltando());
      await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-11-25' }), passagem({ dia: '2026-11-20', hora: '18:10' })] });
      expect(ctx.banco.ler(A('stronix_faltosos', 'l1'))).toMatchObject({ voltouEm: '2026-11-20', ultimaPresenca: '2026-11-25' });
    });

    it('meses diferentes no mesmo pedido gravam um documento por mês', async () => {
      semearAluno();
      await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-10-30' }), passagem({ dia: '2026-11-02' })] });
      expect(ctx.banco.ler(A('stronix_presencas', 'l1_2026-10')).dias).toHaveProperty('2026-10-30');
      expect(ctx.banco.ler(A('stronix_presencas', 'l1_2026-11')).dias).toHaveProperty('2026-11-02');
    });
  });

  it('pedido fora do formato: 400 com o campo e nada gravado', async () => {
    semearAluno();
    const r = await chamar('catraca-presencas', { passagens: [passagem({ dia: '2026-12-01' })] });
    expect(r.status).toBe(400);
    expect(r.corpo).toMatchObject({ error: 'dados_invalidos', field: 'dia' });
    expect(ctx.banco.listar('artifacts/acad/public/data/stronix_presencas')).toHaveLength(0);
  });

  it('usa o limite próprio das passagens', async () => {
    semearAluno();
    await chamar('catraca-presencas', { passagens: [passagem()] });
    expect(ctx.limite.chamadas).toContain('catraca-presencas:acad');
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js -t "catraca-presencas"`
Expected: FAIL (a ação ainda responde 400 "Ação inválida").

- [ ] **Passo 3: Implementar o handler**

Em `api/_catraca.js`, acrescente o import e a linha do roteador, e os handlers no fim do arquivo.

Import (junto dos outros, no topo):

```js
import { lerPassagens, mesclarDia, planejarVolta, linhaDaVolta } from './_catracaPresenca.js';
import { hojeEmBrasilia } from '../src/lib/faltosos/dias.js';
```

No roteador `handleCatraca`, antes da linha `if (GESTOR.has(acao))`:

```js
  if (acao === 'catraca-presencas') return handlePresencas(req, res);
```

No fim do arquivo:

```js
// As contagens do dia, na tela de Conexões. Ficam em
// integrations.catraca.contagens.<AAAA-MM-DD>, somadas com FieldValue.increment.
// Cada dia ocupa umas dezenas de bytes, e o documento da academia aguenta anos.
async function somarContagens(tenantId, porDia) {
  const dias = Object.keys(porDia);
  if (dias.length === 0) return;
  const somar = admin.firestore.FieldValue.increment;
  const contagens = Object.fromEntries(dias.map((d) => [d, Object.fromEntries(Object.entries(porDia[d]).map(([campo, n]) => [campo, somar(n)]))]));
  await tenantRef(tenantId).set({ integrations: { catraca: { contagens } } }, { merge: true });
}

// Grava as passagens de um aluno numa transação: o dia (ou os dias) de presença
// e, se ele estava faltando e voltou, o estado, a tarefa e a linha da ficha.
// Todas as leituras vêm antes de qualquer gravação.
function gravarPassagensDoAluno({ tenantId, leadId, passagens, hoje }) {
  const meses = [...new Set(passagens.map((p) => p.dia.slice(0, 7)))].sort();
  return adminDb.runTransaction(async (tx) => {
    const leadRef = colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId);
    const presencaRefs = meses.map((m) => colecaoDaAcademia(tenantId, PATHS.PRESENCAS).doc(`${leadId}_${m}`));
    const estadoRef = colecaoDaAcademia(tenantId, PATHS.FALTOSOS).doc(leadId);
    const leadSnap = await tx.get(leadRef);
    const presencaSnaps = [];
    for (const ref of presencaRefs) presencaSnaps.push(await tx.get(ref));
    const estadoSnap = await tx.get(estadoRef);
    // O aluno pode ter sido apagado depois do vínculo.
    if (!leadSnap.exists) return { semAluno: true };

    const docs = new Map(meses.map((m, i) => [m, presencaSnaps[i].exists ? presencaSnaps[i].data() : null]));
    const mudados = new Set();
    const diasGravados = [];
    for (const p of [...passagens].sort((a, b) => a.dia.localeCompare(b.dia))) {
      const mes = p.dia.slice(0, 7);
      const { doc, mudou } = mesclarDia(docs.get(mes), { leadId, dia: p.dia, hora: p.hora });
      docs.set(mes, doc);
      if (mudou) {
        mudados.add(mes);
        diasGravados.push(p.dia);
      }
    }
    meses.forEach((m, i) => { if (mudados.has(m)) tx.set(presencaRefs[i], docs.get(m), { merge: true }); });

    const volta = estadoSnap.exists ? planejarVolta({ estado: estadoSnap.data(), dias: passagens.map((p) => p.dia), hoje }) : null;
    if (volta) {
      const lead = { id: leadSnap.id, ...leadSnap.data() };
      const linha = linhaDaVolta({ lead, inicioFalta: volta.inicioFalta, voltouEm: volta.voltouEm, carimbo: SERVER_TS() });
      tx.set(estadoRef, volta.estado);
      tx.set(colecaoDaAcademia(tenantId, PATHS.INTERACOES).doc(linha.id), linha.dados);
    }
    return { diasGravados, voltou: Boolean(volta) };
  });
}

// As passagens que o programa leu do log. Cada pessoa vinculada ganha o dia de
// presença; sem vínculo (ou com o aluno apagado), a passagem é descartada e
// contada. O pedido é idempotente: reenviar não muda nada.
async function handlePresencas(req, res) {
  try {
    const acesso = await abrirPelaChave(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { tenantId } = acesso;
    if (!(await dentroDoLimite(res, 'presencas', tenantId))) return undefined;
    const hoje = hojeEmBrasilia();
    const lido = lerPassagens(req.body, hoje);
    if (lido.refusal) return responder(res, lido.refusal);

    const ids = [...new Set(lido.value.map((p) => p.idCliente))];
    const refs = ids.map((id) => colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(id)));
    const snaps = await adminDb.getAll(...refs);
    const leadDoCliente = new Map();
    snaps.forEach((s, i) => {
      const leadId = s.exists ? s.data().leadId : null;
      if (leadId) leadDoCliente.set(ids[i], leadId);
    });

    const porDia = {};
    const somar = (dia, campo, n = 1) => {
      porDia[dia] = porDia[dia] || {};
      porDia[dia][campo] = (porDia[dia][campo] || 0) + n;
    };
    const total = { gravadas: 0, jaExistiam: 0, voltaram: 0, semVinculo: 0 };
    const porLead = new Map();
    for (const p of lido.value) {
      const leadId = leadDoCliente.get(p.idCliente);
      if (!leadId) {
        total.semVinculo += 1;
        somar(p.dia, 'semVinculo');
        continue;
      }
      if (!porLead.has(leadId)) porLead.set(leadId, []);
      porLead.get(leadId).push(p);
    }
    for (const [leadId, passagens] of porLead) {
      const r = await gravarPassagensDoAluno({ tenantId, leadId, passagens, hoje });
      if (r.semAluno) {
        total.semVinculo += passagens.length;
        passagens.forEach((p) => somar(p.dia, 'semVinculo'));
        continue;
      }
      total.gravadas += r.diasGravados.length;
      total.jaExistiam += passagens.length - r.diasGravados.length;
      if (r.voltou) total.voltaram += 1;
      r.diasGravados.forEach((dia) => somar(dia, 'pessoas'));
    }
    await somarContagens(tenantId, porDia);
    return res.status(200).json({ ok: true, ...total });
  } catch (e) {
    throw scrubbedError('catraca-presencas', e);
  }
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: PASS em todos os blocos.

- [ ] **Passo 5: Commit**

```bash
git add api/_catraca.js api/__tests__/catracaRoute.test.js
git commit -m "feat: presença e volta do aluno pelas passagens da catraca"
```

---

## Tarefa 10: As ações do gestor (gerar, revogar, configurar e ligar à mão)

**Files:**
- Modify: `api/_catraca.js`
- Modify: `api/__tests__/catracaRoute.test.js`

- [ ] **Passo 1: Acrescentar os testes, que falham**

No topo do arquivo de teste, junto dos outros `await import`:

```js
const { verifyCatracaKey } = await import('../_catracaKey.js');
```

No fim do arquivo:

```js
describe('ações do gestor', () => {
  const comoGestor = () => { ctx.auth = { uid: 'u-admin', tenantId: 'acad', superAdmin: false }; ctx.admin = true; };
  const gestor = (action, corpo = {}) => chamar(action, corpo, { chave: null });
  const integracao = () => ctx.banco.ler('tenants/acad').integrations.catraca;

  it('sem login ou sem ser admin: 401 e 403', async () => {
    expect((await gestor('catraca-generate')).status).toBe(401);
    ctx.auth = { uid: 'u1', tenantId: 'acad' };
    expect((await gestor('catraca-generate')).status).toBe(403);
  });

  it('sem o Stronix 2.0: 403 modulo_desligado', async () => {
    comoGestor();
    ctx.banco.semear('tenants/acad', tenant({ modules: [] }));
    const r = await gestor('catraca-generate');
    expect(r.status).toBe(403);
    expect(r.corpo.error).toBe('modulo_desligado');
  });

  it('gerar devolve a chave uma vez, guarda só o hash e derruba a chave de antes', async () => {
    comoGestor();
    const r = await gestor('catraca-generate');
    expect(r.status).toBe(200);
    expect(r.corpo.key).toMatch(/^ctk_[0-9a-f]{48}$/);
    expect(r.corpo.keyPrefix).toBe(r.corpo.key.slice(0, 12));
    const c = integracao();
    expect(c.keyHash).not.toBe(keyHash);
    expect(verifyCatracaKey(r.corpo.key, c.keyHash)).toBe(true);
    expect(c.revokedAt).toBeNull();
    expect(JSON.stringify(ctx.banco.ler('tenants/acad'))).not.toContain(r.corpo.key);
    expect((await chamar('catraca-status', { versao: '1' }, { chave: CHAVE })).status).toBe(401);
    expect((await chamar('catraca-status', { versao: '1' }, { chave: r.corpo.key })).status).toBe(200);
  });

  it('revogar para de aceitar a chave', async () => {
    comoGestor();
    expect((await gestor('catraca-revoke')).corpo).toEqual({ ok: true });
    expect(integracao().revokedAt).toBeInstanceOf(Date);
    expect((await chamar('catraca-status', { versao: '1' })).status).toBe(401);
  });

  it('configurar grava a foto facial e o horário, e recusa o que está fora do formato', async () => {
    comoGestor();
    const ok = await gestor('catraca-config', { usarFotoFacial: false, funcionamento: { dias: [6, 1], de: '06:00', ate: '22:30' } });
    expect(ok.corpo).toEqual({ ok: true });
    expect(integracao()).toMatchObject({ usarFotoFacial: false, funcionamento: { dias: [1, 6], de: '06:00', ate: '22:30' }, keyHash });
    const ruim = await gestor('catraca-config', { funcionamento: { dias: [], de: '06:00', ate: '22:00' } });
    expect(ruim.status).toBe(400);
    expect(ruim.corpo).toMatchObject({ error: 'dados_invalidos', field: 'config' });
    expect((await gestor('catraca-config', {})).status).toBe(400);
  });

  describe('ligar à mão', () => {
    const semearLista = () => {
      comoGestor();
      ctx.banco.semear(A('stronix_leads', 'l1'), { name: 'Ana' });
      ctx.banco.semear(A('stronix_catraca_vinculos', 10), { idCliente: 10, leadId: null, por: null, ativo: true, semVinculo: true, conflito: false, nome: 'Ana Souza' });
    };
    const vinculo = () => ctx.banco.ler(A('stronix_catraca_vinculos', 10));

    it('liga o cliente ao aluno, tira da lista e marca como manual', async () => {
      semearLista();
      const r = await gestor('catraca-vincular', { idCliente: 10, leadId: 'l1' });
      expect(r.corpo).toEqual({ ok: true });
      expect(vinculo()).toMatchObject({ leadId: 'l1', por: 'manual', semVinculo: false, conflito: false, nome: 'Ana Souza' });
    });

    it('desligar deixa sem aluno e fora da lista, ainda como manual', async () => {
      semearLista();
      await gestor('catraca-vincular', { idCliente: 10, leadId: 'l1' });
      await gestor('catraca-vincular', { idCliente: 10, leadId: null });
      expect(vinculo()).toMatchObject({ leadId: null, por: 'manual', semVinculo: false });
    });

    it('aluno que não existe e cliente desconhecido: 404', async () => {
      semearLista();
      expect((await gestor('catraca-vincular', { idCliente: 10, leadId: 'nao-existe' })).corpo.error).toBe('aluno_inexistente');
      const r = await gestor('catraca-vincular', { idCliente: 99, leadId: 'l1' });
      expect(r.status).toBe(404);
      expect(r.corpo.error).toBe('cliente_desconhecido');
    });

    it('pedido fora do formato: 400', async () => {
      semearLista();
      expect((await gestor('catraca-vincular', { idCliente: 'x', leadId: 'l1' })).status).toBe(400);
      expect((await gestor('catraca-vincular', { idCliente: 10, leadId: 'a/b' })).status).toBe(400);
    });
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js -t "ações do gestor"`
Expected: FAIL (as ações do gestor ainda respondem 400 "Ação inválida").

- [ ] **Passo 3: Implementar**

Em `api/_catraca.js`, acrescente os imports:

```js
import { generateCatracaKey } from './_catracaKey.js';
import { lerConfigDaCatraca } from '../src/lib/catracaIntegration.js';
```

e acrescente `abrirComoGestor` ao import de `./_catracaBase.js`:

```js
import { PATHS, LIMITES, abrirComoGestor, abrirPelaChave, colecaoDaAcademia, dataIso, responder, tenantRef } from './_catracaBase.js';
```

No roteador, troque as duas linhas `if (GESTOR.has(acao)) return res.status(400)...` e `return res.status(400)...` por:

```js
  if (GESTOR.has(acao)) return handleGestor(req, res, acao);
  return res.status(400).json({ error: 'Ação inválida' });
```

No fim do arquivo:

```js
// As ações do gestor logado no CRM (ID token, admin da academia, Stronix 2.0
// ligado): gerar e revogar a chave, ajustar a configuração e ligar um cliente
// da Next Fit a um aluno à mão. A chave em claro sai uma vez, na geração.
async function handleGestor(req, res, acao) {
  try {
    const acesso = await abrirComoGestor(req);
    if (acesso.refusal) return responder(res, acesso.refusal);
    const { auth, tenantId } = acesso;
    const ref = tenantRef(tenantId);

    if (acao === 'catraca-generate') {
      const { key, keyPrefix, keyHash } = generateCatracaKey();
      await ref.set({
        integrations: { catraca: { keyHash, keyPrefix, revokedAt: null, createdAt: SERVER_TS(), createdBy: auth.uid } },
      }, { merge: true });
      return res.status(200).json({ key, keyPrefix });
    }

    if (acao === 'catraca-revoke') {
      await ref.set({ integrations: { catraca: { revokedAt: SERVER_TS() } } }, { merge: true });
      return res.status(200).json({ ok: true });
    }

    if (acao === 'catraca-config') {
      const config = lerConfigDaCatraca(req.body);
      if (!config) return responder(res, invalidData('config', MSG.config));
      await ref.set({ integrations: { catraca: config } }, { merge: true });
      return res.status(200).json({ ok: true });
    }

    return await vincularAMao(req, res, tenantId);
  } catch (e) {
    throw scrubbedError(acao, e);
  }
}

// Liga (ou desliga, com leadId nulo) um cliente da Next Fit a um aluno. O que o
// gestor decide aqui o vínculo automático nunca desfaz.
async function vincularAMao(req, res, tenantId) {
  const idCliente = req.body?.idCliente;
  const leadId = req.body?.leadId ?? null;
  const leadIdOk = leadId === null || (typeof leadId === 'string' && leadId.length > 0 && !leadId.includes('/'));
  if (!Number.isInteger(idCliente) || idCliente < 1 || !leadIdOk) return responder(res, invalidData('leadId', MSG.leadId));

  const vinculoRef = colecaoDaAcademia(tenantId, PATHS.VINCULOS).doc(String(idCliente));
  if (!(await vinculoRef.get()).exists) return responder(res, refusal(404, 'cliente_desconhecido', MSG.semCliente));
  if (leadId && !(await colecaoDaAcademia(tenantId, PATHS.LEADS).doc(leadId).get()).exists) {
    return responder(res, refusal(404, 'aluno_inexistente', MSG.semAluno));
  }
  await vinculoRef.set({ leadId, por: 'manual', semVinculo: false, conflito: false, atualizadoEm: SERVER_TS() }, { merge: true });
  return res.status(200).json({ ok: true });
}
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaRoute.test.js`
Expected: PASS em todos os blocos (autenticação, status, vínculos, presenças, gestor).

- [ ] **Passo 5: Commit**

```bash
git add api/_catraca.js api/__tests__/catracaRoute.test.js
git commit -m "feat: ações do gestor da catraca (chave, configuração e vínculo manual)"
```

---

## Tarefa 11: Ligar a rota ao `api/zap.js`

**Files:**
- Modify: `api/zap.js` (import perto da linha 29, comentário do topo e `handlePost` na linha 233)
- Create: `api/__tests__/catracaWiring.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

```js
// A ligação do api/zap.js com as ações da catraca: o roteador entrega toda ação
// catraca-* ao handleCatraca antes do caminho do login, que é o do gestor do
// Stronizap. Se alguém apagar a linha, o programa da catraca recebe 401 do
// login em vez de ser atendido.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ZAP = readFileSync(fileURLToPath(new URL('../zap.js', import.meta.url)), 'utf8');

describe('api/zap.js e a catraca', () => {
  it('importa o roteador da catraca', () => {
    expect(ZAP).toContain("import { handleCatraca } from './_catraca.js';");
  });

  it('entrega as ações catraca-* antes do caminho do login', () => {
    const entrega = ZAP.indexOf("action.startsWith('catraca-')");
    const login = ZAP.indexOf('const auth = await verifyRequest(req);');
    expect(entrega).toBeGreaterThan(-1);
    expect(login).toBeGreaterThan(-1);
    expect(entrega).toBeLessThan(login);
    expect(ZAP).toContain("return handleCatraca(req, res);");
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/catracaWiring.test.js`
Expected: FAIL (o `zap.js` ainda não importa nem entrega nada).

- [ ] **Passo 3: Ligar**

Em `api/zap.js`, junto dos imports (depois da linha `import { generateZapKey, verifyZapKey } from './_zapAuth.js';`):

```js
import { handleCatraca } from './_catraca.js';
```

Em `handlePost`, logo depois de `const action = req.body?.action;` (e antes de `if (action === 'match')`):

```js
  // As ações catraca-* são do programa da catraca (chave própria, ctk_) e do
  // gestor da tela de Conexões. Quem as atende é o api/_catraca.js.
  if (typeof action === 'string' && action.startsWith('catraca-')) return handleCatraca(req, res);
```

No comentário do topo do arquivo, depois da linha `// escreveu, a equipe enviou.` (linha 8), acrescente:

```js
//
// As ações catraca-* (api/_catraca.js) vivem no mesmo endpoint, para não gastar
// uma função da Vercel: o programa da catraca manda as passagens, o vínculo e o
// sinal de vida, com a chave ctk_ no cabeçalho x-catraca-key.
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/catracaWiring.test.js api/__tests__/zapRoute.test.js`
Expected: PASS (a rota do Zap continua igual).

- [ ] **Passo 5: Commit**

```bash
git add api/zap.js api/__tests__/catracaWiring.test.js
git commit -m "feat: api/zap.js entrega as ações catraca-* ao roteador da catraca"
```

---

## Tarefa 12: A regra do Firestore de `stronix_catraca_vinculos`

**Files:**
- Modify: `firestore.rules` (antes do comentário `// Freepass das aulas experimentais (spec`)
- Create: `src/lib/__tests__/catracaRules.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

```js
// As regras de stronix_catraca_vinculos. O Johnny publica o firestore.rules à
// mão no console, e este teste lê o texto da regra e cobra: só o gestor lê, com
// o módulo ligado e a academia ativa, e o navegador não grava nem apaga. Quem
// grava é a api/ com o Admin SDK.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');

function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

describe('regras de stronix_catraca_vinculos', () => {
  const bloco = blocoDe('stronix_catraca_vinculos');

  it('só o gestor lê, com o módulo ligado e a academia ativa', () => {
    const leitura = /allow read:([^;]*);/.exec(bloco)?.[1] ?? '';
    for (const termo of ['inTenant(appId)', 'tenantActive(appId)', "hasModule(appId, 'faltosos')", 'isAdmin(appId)']) {
      expect(leitura, termo).toContain(termo);
    }
  });

  it('o navegador não grava nem apaga', () => {
    expect(/allow write:\s*if false;/.test(bloco)).toBe(true);
    expect(/allow (create|update|delete)/.test(bloco)).toBe(false);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/catracaRules.test.js`
Expected: FAIL (`stronix_catraca_vinculos` não existe no `firestore.rules`).

- [ ] **Passo 3: Acrescentar o bloco**

Em `firestore.rules`, troque a linha `    // Freepass das aulas experimentais (spec` por:

```
    // Vínculo entre o código do cliente na Next Fit e o aluno
    // (stronix_catraca_vinculos/{idCliente}). Quem grava é a api/ com o Admin
    // SDK (api/_catraca.js), nunca o navegador. Só o gestor lê, porque a tela de
    // Conexões mostra o nome de quem ficou sem vínculo para ele ligar à mão. O
    // src/lib/__tests__/catracaRules.test.js lê este bloco.
    match /artifacts/{appId}/public/data/stronix_catraca_vinculos/{idCliente} {
      allow read: if inTenant(appId) && tenantActive(appId) && hasModule(appId, 'faltosos')
        && isAdmin(appId);
      allow write: if false;
    }
    // Freepass das aulas experimentais (spec
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/catracaRules.test.js src/lib/__tests__/faltososRules.test.js src/lib/__tests__/modules.test.js`
Expected: PASS. O `modules.test.js` confere toda chamada de `hasModule` do arquivo, e a nova usa o texto `'faltosos'` por extenso.

- [ ] **Passo 5: Validar a sintaxe da regra**

Use a ferramenta `mcp__plugin_firebase_firebase__firebase_validate_security_rules` com o conteúdo de `firestore.rules`, ou rode `npx firebase-tools firestore:rules` se estiver configurado. Expected: sem erros. Esta validação só lê, não publica.

- [ ] **Passo 6: Commit**

```bash
git add firestore.rules src/lib/__tests__/catracaRules.test.js
git commit -m "feat: regra de stronix_catraca_vinculos, só o gestor lê"
```

**Aviso ao Johnny, antes do merge:** a regra nova precisa ser publicada no console do Firebase (Firestore → Regras), com o conteúdo do `firestore.rules` desta branch. Sem ela, a lista "Sem vínculo" da tela dá permission-denied. Quem publica é o Johnny, e só depois o merge acontece.

---

## Tarefa 13: A chave `ctk_` no Sentry

**Files:**
- Modify: `src/lib/sentryScrub.js:16`
- Modify: `src/lib/__tests__/sentryScrub.test.js` (teste novo e a cópia `PATTERNS_ANTES`, linha 102)
- Modify: `scripts/verificar-vazamento-sentry.js` (linhas 61, 77 e 262)

- [ ] **Passo 1: Escrever o teste que falha**

Em `src/lib/__tests__/sentryScrub.test.js`, logo depois do teste `'mascara a chave do zap'` (linha 50), acrescente:

```js
  it('mascara a chave da catraca', () => {
    const chave = `ctk_${'a1b2'.repeat(12)}`; // 48 hex, formato de generateCatracaKey
    expect(maskSensitive(`erro com a chave ${chave} invalida`))
      .toBe('erro com a chave [chave] invalida');
  });

  it('mascara a chave da catraca inteira mesmo com 11 dígitos seguidos no meio dela', () => {
    const chave = `ctk_ab12345678901${'cd'.repeat(17)}e`; // 48 hex
    expect(maskSensitive(`erro com a chave ${chave} invalida`))
      .toBe('erro com a chave [chave] invalida');
  });
```

Run: `npx vitest run src/lib/__tests__/sentryScrub.test.js -t "catraca"`
Expected: FAIL (a chave sai em claro).

- [ ] **Passo 2: Acrescentar o padrão**

Em `src/lib/sentryScrub.js`, logo depois da linha `  [/\bszk_[0-9a-f]{48}\b/g, '[chave]'],` (linha 16), acrescente:

```js
  // Chave da catraca: ctk_ + 48 hex (api/_catracaKey.js). Mesmo raciocínio da
  // chave do Zap: prefixo próprio, alfabeto de 16 símbolos e antes do CPF.
  [/\bctk_[0-9a-f]{48}\b/g, '[chave]'],
```

- [ ] **Passo 3: Manter a cópia do teste em dia**

O `sentryScrub.test.js` guarda uma cópia dos padrões (`PATTERNS_ANTES`, por volta da linha 101) para provar que o limite do e-mail não mudou o resultado. Depois da linha `  [/\bszk_[0-9a-f]{48}\b/g, '[chave]'],` dessa cópia, acrescente:

```js
  [/\bctk_[0-9a-f]{48}\b/g, '[chave]'],
```

- [ ] **Passo 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/sentryScrub.test.js`
Expected: PASS em todos, inclusive o da cópia dos padrões.

- [ ] **Passo 5: Plantar a chave no verificador do Sentry**

Em `scripts/verificar-vazamento-sentry.js`:

1. Depois da linha 61 (`const CHAVE = ...`), acrescente:

```js
const CHAVE_CATRACA = `ctk_${'a9b8c7d6'.repeat(6)}`; // 52 chars, formato de generateCatracaKey (api/_catracaKey.js)
```

2. No objeto `MARCAS`, depois de `'chave do zap': CHAVE,`, acrescente:

```js
  'chave da catraca': CHAVE_CATRACA,
```

3. Troque a linha `const headersPadrao = { 'x-stronizap-key': CHAVE, ...` por:

```js
  const headersPadrao = { 'x-stronizap-key': CHAVE, 'x-catraca-key': CHAVE_CATRACA, 'content-type': 'application/json', 'user-agent': 'verificar-vazamento-sentry' };
```

- [ ] **Passo 6: Rodar o verificador**

Run: `npm run verificar:sentry`
Expected: termina com código 0 e sem marca vazada. Se acusar `chave da catraca`, abra `api/_sentry.js`, ache a lista de cabeçalhos que ele corta na origem e acrescente `x-catraca-key`, e rode de novo.

- [ ] **Passo 7: Commit**

```bash
git add src/lib/sentryScrub.js src/lib/__tests__/sentryScrub.test.js scripts/verificar-vazamento-sentry.js
git commit -m "feat: o Sentry mascara a chave ctk_ da catraca"
```

---

## Tarefa 14: A volta da catraca convive com a importação semanal

**Files:**
- Modify: `src/lib/__tests__/faltosos.planoImportacao.test.js` (import da linha 7 e um teste depois da linha 510)

- [ ] **Passo 1: Escrever o teste**

No import da linha 7, acrescente `fecharComoVolta`:

```js
import {
  planejarImportacao, e0Da, idDaImportacao, idDaVolta, textoDaVolta, fecharComoVolta, STATUS, TAREFA,
} from '../faltosos/planoImportacao.js';
```

Dentro do `describe('período novo, mesmo período e reabertura', ...)`, logo depois do teste `'quem já se sabe que veio depois da data do Faltantes não muda'` (termina na linha 510), acrescente:

```js
  it('a volta que a catraca fechou não reabre o período nem duplica a linha quando o Faltantes ainda traz o aluno', () => {
    const daCatraca = {
      ...fecharComoVolta(faltando('2026-10-06', tarefa(7, '2026-10-06')), { voltouEm: '2026-10-08', voltouEntre: null }, '2026-10-08', null),
      atualizadoPor: 'catraca',
    };
    const mundo = base({ ana: daCatraca }, { id: ID1, dataFaltantes: E1 });
    // O Faltantes de 13/10 ainda lista a Ana com a última presença de 06/10: a
    // Next Fit não contou a passagem de 08/10.
    const plano = planejar(mundo, { faltantes: arquivoF([linhaF('Ana Teste', 1, E2, 7)]), agora: AGORA2 });
    expect(plano.voltasDesfeitas).toEqual([]);
    expect(plano.voltas).toEqual([]);
    const ana = plano.estados.find((e) => e.leadId === 'ana')?.doc ?? daCatraca;
    expect(ana.status).not.toBe(STATUS.FALTANDO);
    expect(ana.voltouEm).toBe('2026-10-08');
  });
```

- [ ] **Passo 2: Rodar**

Run: `npx vitest run src/lib/__tests__/faltosos.planoImportacao.test.js -t "catraca fechou"`
Expected: PASS.

**Se falhar**, não ajuste o teste para passar. A falha é uma divergência real entre o programa da catraca e a importação semanal (a importação reabriria um aluno que passou na catraca). Pare, anote o `plano.estados` e `plano.voltasDesfeitas` que apareceram e avise o Johnny antes de seguir. A correção seria na regra da importação (`planoImportacao.js`), e isso muda a spec.

- [ ] **Passo 3: Rodar a suíte inteira da importação**

Run: `npx vitest run src/lib/__tests__/faltosos.planoImportacao.test.js src/lib/__tests__/faltosos.lotesImportacao.test.js src/lib/__tests__/faltosos.gravarImportacao.test.js`
Expected: PASS.

- [ ] **Passo 4: Commit**

```bash
git add src/lib/__tests__/faltosos.planoImportacao.test.js
git commit -m "test: a volta da catraca convive com a importação semanal"
```

---

## Tarefa 15: A tela Configurações → Conexões → Catraca

**Files:**
- Modify: `src/lib/firebase.js` (depois da linha 222)
- Modify: `src/lib/routes.js` (`SETTINGS_SECTIONS`, depois de `zap: 'stronizap',`)
- Modify: `src/lib/settingsRail.js` (grupo Conexões do trilho do Stronix 2.0, linha 112)
- Modify: `src/views/settings/SettingsView.jsx` (linhas 23 e 251 a 253)
- Create: `src/views/settings/CatracaSection.jsx`
- Create: `src/lib/__tests__/catracaSection.behavior.test.js`

- [ ] **Passo 1: A constante do caminho**

Em `src/lib/firebase.js`, depois da linha `export const NEXTFIT_ALUNOS_PATH = 'stronix_nextfit_alunos';`:

```js
// Vínculo entre o código do cliente na Next Fit e o aluno. Só o gestor lê, e quem
// grava é a api/ (api/_catraca.js).
export const CATRACA_VINCULOS_PATH = 'stronix_catraca_vinculos';
```

- [ ] **Passo 2: O endereço da seção e o item do trilho**

Em `src/lib/routes.js`, dentro de `SETTINGS_SECTIONS`, depois da linha `  zap: 'stronizap',`:

```js
  // Só no trilho do Stronix 2.0 (settingsRail.js). Spec 2026-11-30-catraca.
  catraca: 'catraca',
```

Em `src/lib/settingsRail.js`, no trilho do Stronix 2.0 (`SETTINGS_RAIL_GROUPS_2`), troque o trecho do grupo Dia a dia e o grupo Conexões que vem logo depois (o texto abaixo só existe uma vez no arquivo, porque no trilho antigo o grupo anterior é o Funil):

```js
      { id: 'rotinas', label: 'Rotinas', screen: 'rotinas' },
    ],
  },
  { id: 'conexoes', label: 'Conexões', items: [{ id: 'zap', label: 'Stronizap' }] },
```

por:

```js
      { id: 'rotinas', label: 'Rotinas', screen: 'rotinas' },
    ],
  },
  { id: 'conexoes', label: 'Conexões', items: [{ id: 'zap', label: 'Stronizap' }, { id: 'catraca', label: 'Catraca' }] },
```

- [ ] **Passo 3: Rodar os testes do trilho e dos endereços**

Run: `npx vitest run src/lib/__tests__/settingsRail.test.js src/lib/__tests__/routes.test.js src/lib/__tests__/screenParams.test.js`
Expected: PASS. Se o `settingsRail.test.js` reclamar de resumo ou de contagem por item, abra o teste, veja qual tabela ele cobra e acrescente o `catraca` onde ele pedir.

- [ ] **Passo 4: Escrever o teste da tela, que falha**

`src/lib/__tests__/catracaSection.behavior.test.js`:

```js
// @vitest-environment jsdom
// A tela Configurações → Conexões → Catraca, montada de verdade, com o
// Firestore falso respondendo tenants/{id} e a lista de quem ficou sem vínculo.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

const fs = vi.hoisted(() => ({ tenant: null, vinculos: [] }));
vi.mock('firebase/firestore', async (original) => {
  const real = await original();
  return {
    ...real,
    doc: (_db, ...p) => ({ tipo: 'doc', caminho: p.join('/') }),
    collection: (_db, ...p) => ({ tipo: 'col', caminho: p.join('/') }),
    where: () => ({}),
    query: (col) => col,
    onSnapshot: (ref, ok) => {
      if (ref.tipo === 'doc') ok({ exists: () => fs.tenant != null, data: () => fs.tenant });
      else ok({ docs: fs.vinculos.map((v) => ({ id: String(v.id), data: () => v })) });
      return () => {};
    },
  };
});
vi.mock('../firebase.js', () => ({
  appId: 'acad', CATRACA_VINCULOS_PATH: 'stronix_catraca_vinculos', db: {},
  auth: { currentUser: { getIdToken: async () => 'tok' } },
}));

const { CatracaSection } = await import('../../views/settings/CatracaSection.jsx');
const { hojeEmBrasilia } = await import('../faltosos/dias.js');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const LEADS = [{ id: 'l1', name: 'Ana Souza' }, { id: 'l2', name: 'Bia Lima' }];
const KEY = `ctk_${'a'.repeat(48)}`;

let root = null;
let chamadas = [];
async function montar() {
  const c = document.createElement('div');
  document.body.appendChild(c);
  root = createRoot(c);
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast }, h(CatracaSection, { db: {}, appUser: { tenantId: 'acad' }, leads: LEADS })));
  });
}
const botao = (texto) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === texto);
const digitar = (input, valor) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const minutosAtras = (n) => new Date(Date.now() - n * 60000);

beforeEach(() => {
  // Segunda, 30/11/2026, meio-dia em Brasília: dentro do horário padrão.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-11-30T15:00:00Z'));
  fs.tenant = null;
  fs.vinculos = [];
  chamadas = [];
  globalThis.fetch = vi.fn(async (url, opcoes) => {
    chamadas.push({ url, corpo: JSON.parse(opcoes.body) });
    return { ok: true, json: async () => ({ ok: true, key: KEY, keyPrefix: KEY.slice(0, 12) }) };
  });
  vi.stubGlobal('confirm', () => true);
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('situação e chave', () => {
  it('sem chave: mostra o estado e o botão de gerar', async () => {
    await montar();
    expect(document.body.textContent).toContain('Sem chave');
    expect(botao('Gerar chave')).toBeTruthy();
  });

  it('gerar chama a api, mostra a chave uma vez e avisa para copiar', async () => {
    await montar();
    await act(async () => { botao('Gerar chave').click(); });
    expect(chamadas[0]).toEqual({ url: '/api/zap', corpo: { action: 'catraca-generate' } });
    expect(document.body.textContent).toContain(KEY);
    expect(document.body.textContent).toContain('Copie agora');
  });

  it('conectada: mostra a versão, a hora do último sinal e as contagens de hoje', async () => {
    fs.tenant = { integrations: { catraca: {
      keyHash: 'h', keyPrefix: 'ctk_aaaaaaaa', lastSeenAt: minutosAtras(1), lastPassAt: minutosAtras(3), version: '0.1.0', unparsed: 0,
      contagens: { [hojeEmBrasilia()]: { pessoas: 12, semVinculo: 3 } },
    } } };
    await montar();
    const texto = document.body.textContent;
    expect(texto).toContain('Conectada');
    expect(texto).toContain('0.1.0');
    expect(texto).toMatch(/12 pessoas/);
    expect(texto).toMatch(/3 sem vínculo/);
  });

  it('sem sinal dentro do horário: avisa em vermelho', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(30) } } };
    await montar();
    expect(document.body.textContent).toContain('Sem sinal');
  });

  it('log não entendido: mostra o aviso do formato', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1), formatChanged: true, unparsed: 14 } } };
    await montar();
    expect(document.body.textContent).toContain('Log não entendido');
    expect(document.body.textContent).toMatch(/14 blocos/);
  });
});

describe('horário de funcionamento', () => {
  it('liga o domingo e salva pela api', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    await montar();
    expect(botao('Salvar horário').disabled).toBe(true);
    await act(async () => { botao('Dom').click(); });
    expect(botao('Salvar horário').disabled).toBe(false);
    await act(async () => { botao('Salvar horário').click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-config', funcionamento: { dias: [0, 1, 2, 3, 4, 5, 6], de: '06:00', ate: '22:00' } });
  });
});

describe('quem ficou sem vínculo', () => {
  it('lista o cliente, busca o aluno pelo nome e liga pela api', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    fs.vinculos = [{ id: 10, nome: 'Ana S.', semVinculo: true, conflito: false }];
    await montar();
    expect(document.body.textContent).toContain('Ana S.');
    const busca = document.querySelector('input[type="search"]');
    await act(async () => { digitar(busca, 'ana'); });
    expect(document.body.textContent).toContain('Ana Souza');
    expect(document.body.textContent).not.toContain('Bia Lima');
    await act(async () => { botao('Ligar').click(); });
    expect(chamadas.at(-1).corpo).toEqual({ action: 'catraca-vincular', idCliente: 10, leadId: 'l1' });
  });

  it('lista vazia explica quando o nome aparece', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    await montar();
    expect(document.body.textContent).toContain('Quem estiver com contrato valendo e não tiver aluno aparece aqui');
  });

  it('cliente em conflito diz que mais de um aluno combina', async () => {
    fs.tenant = { integrations: { catraca: { keyHash: 'h', lastSeenAt: minutosAtras(1) } } };
    fs.vinculos = [{ id: 11, semVinculo: true, conflito: true }];
    await montar();
    expect(document.body.textContent).toContain('Mais de um aluno combina');
    expect(document.body.textContent).toContain('Cliente 11');
  });
});
```

- [ ] **Passo 5: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/catracaSection.behavior.test.js`
Expected: FAIL, módulo `CatracaSection.jsx` não encontrado.

- [ ] **Passo 6: Criar a tela**

`src/views/settings/CatracaSection.jsx`:

```jsx
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { Copy, DoorOpen, KeyRound } from 'lucide-react';
import { appId, auth, CATRACA_VINCULOS_PATH } from '../../lib/firebase.js';
import { cn } from '../../lib/utils.js';
import { normalize } from '../../lib/globalSearch.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { ESTADO_CATRACA, ESTADO_CATRACA_TEXTO, catracaEstado, contagemDoDia, funcionamentoDe } from '../../lib/catracaIntegration.js';

// A integração com a catraca da Next Fit (spec
// docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md): o
// gestor gera aqui a chave do programa que lê o log da catraca, vê se ele está
// mandando as passagens, ajusta o horário de funcionamento e liga à mão quem
// ficou sem vínculo. O estado vem de tenants/{id} e da lista de vínculos; toda
// escrita passa pelo /api/zap, com o Admin SDK do outro lado.
//
// A chave em claro só existe no navegador entre o "Gerar" e o gestor sair da
// tela. O servidor guarda só o hash.

const TOM = {
  [ESTADO_CATRACA.SEM_CHAVE]: 'bg-amber-500',
  [ESTADO_CATRACA.REVOGADA]: 'bg-rose-500',
  [ESTADO_CATRACA.AGUARDANDO]: 'bg-amber-500',
  [ESTADO_CATRACA.CONECTADA]: 'bg-emerald-500',
  [ESTADO_CATRACA.SEM_SINAL]: 'bg-rose-500',
  [ESTADO_CATRACA.FORMATO]: 'bg-rose-500',
};
const TOM_TEXTO = {
  [ESTADO_CATRACA.SEM_CHAVE]: 'text-amber-600 dark:text-amber-400',
  [ESTADO_CATRACA.REVOGADA]: 'text-rose-600 dark:text-rose-400',
  [ESTADO_CATRACA.AGUARDANDO]: 'text-amber-600 dark:text-amber-400',
  [ESTADO_CATRACA.CONECTADA]: 'text-emerald-600 dark:text-emerald-400',
  [ESTADO_CATRACA.SEM_SINAL]: 'text-rose-600 dark:text-rose-400',
  [ESTADO_CATRACA.FORMATO]: 'text-rose-600 dark:text-rose-400',
};
const DIAS = [['Seg', 1], ['Ter', 2], ['Qua', 3], ['Qui', 4], ['Sex', 5], ['Sáb', 6], ['Dom', 0]];

const paraData = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);
const quando = (v) => {
  const d = paraData(v);
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nenhuma ainda';
};

function LinhaSemVinculo({ cliente, leads, ocupado, onLigar }) {
  const [busca, setBusca] = useState('');
  const termo = normalize(busca).trim();
  const achados = useMemo(
    () => (termo.length < 2 ? [] : leads.filter((l) => normalize(l.name || '').includes(termo)).slice(0, 5)),
    [termo, leads],
  );
  const nome = cliente.nome || `Cliente ${cliente.id}`;
  return (
    <li className="flex flex-col gap-2 px-5 py-3 border-t border-border first:border-t-0">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold truncate">{nome}</p>
        <p className="text-[11.5px] text-muted-foreground num">
          Código {cliente.id}.{cliente.conflito ? ' Mais de um aluno combina.' : ''}
        </p>
      </div>
      <input
        type="search"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder="Buscar o aluno pelo nome"
        aria-label={`Buscar o aluno de ${nome}`}
        className="h-9 rounded-[10px] border border-border bg-background px-3 text-[13px]"
      />
      {achados.length > 0 && (
        <ul className="flex flex-col gap-1">
          {achados.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] truncate">{l.name}</span>
              <SettingsBtn size={30} disabled={ocupado} onClick={() => onLigar(Number(cliente.id), l.id)}>Ligar</SettingsBtn>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function CatracaSection({ db, appUser, leads = [] }) {
  const toast = useToast();
  const tenantId = appUser?.tenantId;

  const [integracao, setIntegracao] = useState(null);
  const [lido, setLido] = useState(false);
  // A leitura falhou: o estado da chave é desconhecido. Sem isso a tela diria
  // "Sem chave" e ofereceria gerar uma, derrubando a que o programa usa.
  const [falhou, setFalhou] = useState(false);
  const [semVinculo, setSemVinculo] = useState([]);
  const [ocupado, setOcupado] = useState(false);
  const [novaChave, setNovaChave] = useState('');
  const [agora, setAgora] = useState(() => new Date());
  const [rascunho, setRascunho] = useState(null);

  useEffect(() => {
    const id = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!db || !tenantId) return undefined;
    return onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => {
        setIntegracao(snap.exists() ? snap.data()?.integrations?.catraca || null : null);
        setFalhou(false);
        setLido(true);
      },
      (err) => { console.error('catraca integration', err); setFalhou(true); setLido(true); },
    );
  }, [db, tenantId]);

  useEffect(() => {
    if (!db) return undefined;
    return onSnapshot(
      query(collection(db, 'artifacts', appId, 'public', 'data', CATRACA_VINCULOS_PATH), where('semVinculo', '==', true)),
      (snap) => setSemVinculo(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.error('catraca vinculos', err),
    );
  }, [db]);

  const estado = catracaEstado(integracao, agora);
  const contagem = contagemDoDia(integracao, hojeEmBrasilia(agora));
  const funcionamento = rascunho ?? funcionamentoDe(integracao);

  const chamar = async (acao, corpo = {}) => {
    const res = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify({ action: acao, ...corpo }),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados?.message || dados?.error || 'Não foi possível falar com a integração.');
    return dados;
  };

  const executar = async (fazer, sucesso, falha) => {
    setOcupado(true);
    try {
      await fazer();
      if (sucesso) toast.success(sucesso);
    } catch (err) {
      console.error(err);
      toast.error(err.message || falha);
    } finally {
      setOcupado(false);
    }
  };

  const gerar = () => {
    // Gerar a primeira chave é inofensivo. Gerar quando já existe uma derruba a
    // que o programa usa, então a segunda vez em diante pede confirmação.
    if (integracao?.keyHash && !window.confirm(
      'Gerar uma chave nova?\n\nA chave atual para de funcionar na hora, e o programa da catraca para de enviar até alguém colar a nova no config.json.',
    )) return undefined;
    return executar(async () => {
      const dados = await chamar('catraca-generate');
      setNovaChave(dados.key);
    }, 'Chave gerada. Copie agora, porque ela não aparece de novo.', 'Não foi possível gerar a chave.');
  };

  const revogar = () => {
    if (!window.confirm('Revogar a chave da catraca?\n\nO programa para de enviar as passagens até você gerar uma chave nova.')) return undefined;
    return executar(async () => {
      await chamar('catraca-revoke');
      setNovaChave('');
    }, 'Chave revogada.', 'Não foi possível revogar a chave.');
  };

  const salvarHorario = () => executar(async () => {
    await chamar('catraca-config', { funcionamento });
    setRascunho(null);
  }, 'Horário salvo.', 'Não foi possível salvar o horário.');

  const ligar = (idCliente, leadId) => executar(
    () => chamar('catraca-vincular', { idCliente, leadId }),
    'Cliente ligado ao aluno.',
    'Não foi possível ligar o cliente.',
  );

  const copiar = async (texto, mensagem) => {
    try { await navigator.clipboard.writeText(texto); toast.success(mensagem); } catch { toast.info('Copie manualmente.'); }
  };

  const alternarDia = (dia) => {
    const dias = funcionamento.dias.includes(dia) ? funcionamento.dias.filter((d) => d !== dia) : [...funcionamento.dias, dia];
    setRascunho({ ...funcionamento, dias: dias.sort((a, b) => a - b) });
  };

  if (!lido) return <div className="text-center text-[13px] text-muted-foreground py-12">Carregando a catraca…</div>;
  if (falhou) {
    return (
      <div className="flex flex-col gap-5">
        <SettingsSectionHeader title="Catraca" hint="Não deu para ler o estado da integração." />
        <p role="alert" className="text-[13px] text-muted-foreground">
          Recarregue a página para ver a chave. Enquanto isso, nada foi mudado na integração.
        </p>
      </div>
    );
  }

  const temChave = Boolean(integracao?.keyHash) && !integracao?.revokedAt;
  const mudouHorario = rascunho !== null;
  const horarioValido = funcionamento.dias.length > 0;

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Catraca"
        hint="O programa que roda no computador da catraca lê o log do Controle de acesso da Next Fit e manda as passagens para cá. A presença do aluno entra na hora."
      />

      <SettingsPanel icon={<DoorOpen size={16} />} title="Situação" hint="O programa avisa a cada 5 minutos que está funcionando.">
        <div className="px-5 pb-5 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <span className={cn('size-[7px] rounded-full shrink-0', TOM[estado])} />
            <span className={cn('text-[12.5px] font-semibold', TOM_TEXTO[estado])}>{ESTADO_CATRACA_TEXTO[estado]}</span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px]">
            <div><dt className="text-muted-foreground">Último sinal do programa</dt><dd className="font-semibold">{quando(integracao?.lastSeenAt)}</dd></div>
            <div><dt className="text-muted-foreground">Última passagem recebida</dt><dd className="font-semibold">{quando(integracao?.lastPassAt)}</dd></div>
            <div><dt className="text-muted-foreground">Versão do programa</dt><dd className="font-semibold">{integracao?.version || 'Nenhuma ainda'}</dd></div>
            <div>
              <dt className="text-muted-foreground">Hoje</dt>
              <dd className="font-semibold">{contagem.pessoas} pessoas, {contagem.semVinculo} sem vínculo</dd>
            </div>
          </dl>
          {estado === ESTADO_CATRACA.FORMATO && (
            <p role="alert" className="text-[12.5px] text-rose-600 dark:text-rose-400">
              O programa leu {integracao?.unparsed ?? 0} blocos do log que não entendeu. Pode ter sido uma atualização da Next Fit.
            </p>
          )}
        </div>
      </SettingsPanel>

      <SettingsPanel
        icon={<KeyRound size={16} />}
        title="Chave do programa"
        hint="O programa guarda esta chave no config.json e a manda em cada pedido."
        action={temChave ? <SettingsBtn kind="danger" size={36} onClick={revogar} disabled={ocupado}>Revogar</SettingsBtn> : null}
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          {temChave && integracao?.keyPrefix && (
            <span className="text-[12px] text-muted-foreground num">Chave atual: {integracao.keyPrefix}…</span>
          )}
          {!novaChave && (
            <div>
              <SettingsBtn kind="primary" size={38} icon={<KeyRound size={14} />} onClick={gerar} disabled={ocupado}>
                {temChave ? 'Gerar nova chave' : 'Gerar chave'}
              </SettingsBtn>
            </div>
          )}
          {novaChave && (
            <div className="flex flex-col gap-2.5 p-3.5 rounded-[12px] bg-muted/60 border border-border">
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[12.5px] num truncate select-all">{novaChave}</code>
                <SettingsBtn size={34} icon={<Copy size={13} />} onClick={() => copiar(novaChave, 'Chave copiada!')}>Copiar</SettingsBtn>
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">Copie agora. Ela não será mostrada de novo.</p>
                <button type="button" onClick={() => setNovaChave('')} className="text-[11.5px] font-semibold text-muted-foreground hover:text-foreground shrink-0">
                  Já copiei
                </button>
              </div>
            </div>
          )}
        </div>
        <PanelNote>
          A chave nunca fica salva aqui em texto puro, só um hash. Se você revogar ou perder a chave, gere uma nova e cole no config.json do programa.
        </PanelNote>
      </SettingsPanel>

      <SettingsPanel
        title="Horário de funcionamento"
        hint="O aviso de sem sinal só vale dentro deste horário, nos dias marcados. Fora dele, o silêncio do programa não é problema."
      >
        <div className="px-5 pb-5 flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Dias de funcionamento">
            {DIAS.map(([rotulo, dia]) => {
              const ligado = funcionamento.dias.includes(dia);
              return (
                <button
                  key={dia}
                  type="button"
                  aria-pressed={ligado}
                  onClick={() => alternarDia(dia)}
                  className={cn(
                    'h-8 px-3 rounded-full text-[12.5px] font-semibold border transition',
                    ligado ? 'bg-brand-600 text-white border-brand-600' : 'border-border text-muted-foreground hover:bg-muted',
                  )}
                >
                  {rotulo}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3 text-[12.5px]">
            <label className="flex items-center gap-2">
              Das
              <input type="time" value={funcionamento.de} onChange={(e) => setRascunho({ ...funcionamento, de: e.target.value })} className="h-9 rounded-[10px] border border-border bg-background px-2" />
            </label>
            <label className="flex items-center gap-2">
              às
              <input type="time" value={funcionamento.ate} onChange={(e) => setRascunho({ ...funcionamento, ate: e.target.value })} className="h-9 rounded-[10px] border border-border bg-background px-2" />
            </label>
          </div>
          <div>
            <SettingsBtn kind="primary" size={36} onClick={salvarHorario} disabled={ocupado || !mudouHorario || !horarioValido}>Salvar horário</SettingsBtn>
          </div>
        </div>
      </SettingsPanel>

      <SettingsPanel
        title="Clientes sem vínculo"
        hint="Clientes da Next Fit com contrato valendo que o Stronilead não conseguiu ligar a um aluno pelo CPF nem pelo nome. Ligue à mão."
      >
        {semVinculo.length === 0 ? (
          <p className="px-5 pb-5 text-[12.5px] text-muted-foreground">
            Quem estiver com contrato valendo e não tiver aluno aparece aqui depois que o programa enviar a lista de clientes.
          </p>
        ) : (
          <ul className="pb-2">
            {semVinculo.map((c) => <LinhaSemVinculo key={c.id} cliente={c} leads={leads} ocupado={ocupado} onLigar={ligar} />)}
          </ul>
        )}
      </SettingsPanel>
    </div>
  );
}

export { CatracaSection };
```

- [ ] **Passo 7: Montar a seção na tela de Configurações**

Em `src/views/settings/SettingsView.jsx`, depois da linha `import { ZapIntegrationSection } from './ZapIntegrationSection.jsx';`:

```jsx
import { CatracaSection } from './CatracaSection.jsx';
```

E troque o bloco:

```jsx
        {secao === 'zap' && (
          <ZapIntegrationSection db={db} appUser={appUser} />
        )}
```

por:

```jsx
        {secao === 'zap' && (
          <ZapIntegrationSection db={db} appUser={appUser} />
        )}
        {secao === 'catraca' && (
          <CatracaSection db={db} appUser={appUser} leads={leads} />
        )}
```

- [ ] **Passo 8: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/catracaSection.behavior.test.js src/lib/__tests__/settingsRail.test.js src/lib/__tests__/routes.test.js`
Expected: PASS. Se o teste da tela acusar `Salvar horário` já habilitado, confira que o rascunho só nasce depois de um clique ou de uma digitação, e não no render.

- [ ] **Passo 9: Rodar o lint dos arquivos novos**

Run: `npx eslint src/views/settings/CatracaSection.jsx src/lib/catracaIntegration.js api/_catraca.js api/_catracaBase.js api/_catracaVinculo.js api/_catracaPresenca.js api/_catracaKey.js api/_catracaMensagens.js`
Expected: sem erros. Corrija import sem uso ou regra do `react-hooks` no lugar, sem desligar a regra.

- [ ] **Passo 10: Commit**

```bash
git add src/lib/firebase.js src/lib/routes.js src/lib/settingsRail.js src/views/settings/SettingsView.jsx src/views/settings/CatracaSection.jsx src/lib/__tests__/catracaSection.behavior.test.js
git commit -m "feat: tela Configurações, Conexões, Catraca"
```

---

## Tarefa 16: O aviso de "sem sinal" no sino e no Início

**Files:**
- Modify: `src/lib/inicio/avisosNovos.js` (imports no topo e uma função nova no fim)
- Modify: `src/hooks/useAvisosNovos.js` (imports, dois hooks novos, a chamada e o retorno)
- Modify: `src/lib/notifications.js` (linhas 39, 45, 131, 133, 136 e 142)
- Modify: `src/components/layout/NotificationBell.jsx` (linhas 90 a 99 e o grupo novo)
- Modify: `src/views/inicio/InicioView.jsx` (`avisosDoFeed` e o `buildNotificationFeed`)
- Create: `src/lib/__tests__/catracaAviso.test.js`

- [ ] **Passo 1: Escrever o teste que falha**

`src/lib/__tests__/catracaAviso.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { catracaSemSinal } from '../inicio/avisosNovos.js';
import { buildNotificationFeed } from '../notifications.js';

const SEG_12H = new Date('2026-11-30T15:00:00Z');
const GESTOR = { id: 'u1', role: 'admin', authUid: 'a1', tenantId: 'acad', tenantModules: ['faltosos'] };
const CONSULTOR = { id: 'u2', role: 'consultant', authUid: 'a2', tenantId: 'acad', tenantModules: ['faltosos'] };
const semSinal = { keyHash: 'h', lastSeenAt: new Date(SEG_12H.getTime() - 30 * 60000) };

describe('catracaSemSinal', () => {
  it('só o gestor recebe, e só quando há o que avisar', () => {
    const lista = catracaSemSinal({ integracao: semSinal, appUser: GESTOR, agora: SEG_12H });
    expect(lista).toHaveLength(1);
    expect(lista[0].id).toBe('catraca-sem-sinal:2026-11-30');
    expect(catracaSemSinal({ integracao: semSinal, appUser: CONSULTOR, agora: SEG_12H })).toEqual([]);
    expect(catracaSemSinal({ integracao: { keyHash: 'h', lastSeenAt: new Date(SEG_12H.getTime() - 60000) }, appUser: GESTOR, agora: SEG_12H })).toEqual([]);
    expect(catracaSemSinal({ integracao: null, appUser: GESTOR, agora: SEG_12H })).toEqual([]);
  });
});

describe('o aviso no feed do sino', () => {
  const [aviso] = catracaSemSinal({ integracao: semSinal, appUser: GESTOR, agora: SEG_12H });

  it('entra como não lido, soma no contador e no "marcar tudo como lido"', () => {
    const feed = buildNotificationFeed({ appUser: GESTOR, catraca: [aviso], now: SEG_12H });
    expect(feed.catraca).toHaveLength(1);
    expect(feed.catraca[0].unread).toBe(true);
    expect(feed.idsNovos).toContain(aviso.id);
    expect(feed.unreadCount).toBe(1);
  });

  it('o "já li" pelo id apaga o não lido até a virada do dia', () => {
    const feed = buildNotificationFeed({ appUser: GESTOR, catraca: [aviso], seenIds: [aviso.id], now: SEG_12H });
    expect(feed.catraca[0].unread).toBe(false);
    expect(feed.unreadCount).toBe(0);
  });

  it('sem aviso, o feed continua com o grupo vazio', () => {
    expect(buildNotificationFeed({ appUser: GESTOR, now: SEG_12H }).catraca).toEqual([]);
    expect(buildNotificationFeed({ appUser: null }).catraca).toEqual([]);
  });
});
```

- [ ] **Passo 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/catracaAviso.test.js`
Expected: FAIL (`catracaSemSinal` não existe e o feed não tem o grupo `catraca`).

- [ ] **Passo 3: A função pura do aviso**

Abra as linhas 1 a 23 de `src/lib/inicio/avisosNovos.js`. Acrescente, junto dos outros imports:

```js
import { avisoDaCatraca } from '../catracaIntegration.js';
```

Se `isGestor` ainda não estiver importado de `../acesso.js`, importe-o também. No fim do arquivo:

```js
// O aviso de que o programa da catraca parou de mandar passagens, ou de que o log
// chegou num formato que ele não entende. Só o gestor recebe. O id leva o dia
// (src/lib/catracaIntegration.js), então o "já li" vale até a virada.
export function catracaSemSinal({ integracao, appUser, agora = new Date() }) {
  if (!isGestor(appUser)) return [];
  const aviso = avisoDaCatraca({ integracao, agora });
  return aviso ? [aviso] : [];
}
```

- [ ] **Passo 4: O grupo novo no feed**

Em `src/lib/notifications.js`:

1. Depois da linha 39 (`  vendasTrocadas: vendasTrocadasIn = [],`), acrescente:

```js
  catraca: catracaIn = [],
```

2. Na linha 45 (o retorno quando não há `appUser`), troque `vendasTrocadas: [], idsNovos: [], unreadCount: 0 };` por:

```js
vendasTrocadas: [], catraca: [], idsNovos: [], unreadCount: 0 };
```

3. Depois da linha 131 (`  const vendasTrocadas = lidos(vendasTrocadasIn);`), acrescente:

```js
  const catraca = lidos(catracaIn);
```

4. Nas linhas 133 e 136, troque as duas ocorrências de `...aniversarios, ...vendasTrocadas]` por `...aniversarios, ...vendasTrocadas, ...catraca]`.

5. Na linha 142, troque o retorno por:

```js
  return { news, referrals, handoffs, cancelamentos, parcelas, metas, aniversarios, vendasTrocadas, catraca, idsNovos, unreadCount };
```

- [ ] **Passo 5: A leitura e o hook**

Em `src/hooks/useAvisosNovos.js`:

1. Troque o import do Firestore por (acrescenta `doc`):

```js
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
```

2. Troque o import dos avisos por:

```js
import { aniversarios, catracaSemSinal, metasBatidas, parcelasVencidas, vendasTrocadas } from '../lib/inicio/avisosNovos.js';
```

3. Depois da função `useAniversariantesDoDia` (antes de `export function useAvisosNovos`), acrescente:

```js
// A integração da catraca, ao vivo, só para o gestor. É o documento da academia
// (tenants/{id}), que o programa atualiza a cada 5 minutos pelo catraca-status.
function useCatracaIntegracao({ db, tenantId, active }) {
  const chave = active && tenantId ? tenantId : null;
  const [lido, setLido] = useState({ chave: null, integracao: null });
  useEffect(() => {
    if (!db || !chave) return undefined;
    return onSnapshot(
      doc(db, 'tenants', chave),
      (snap) => setLido({ chave, integracao: snap.exists() ? snap.data()?.integrations?.catraca || null : null }),
      (e) => { console.error('useCatracaIntegracao', e); setLido({ chave, integracao: null }); },
    );
  }, [db, chave]);
  return lido.chave === chave ? lido.integracao : null;
}

// O aviso de sem sinal depende da hora, e o documento só muda quando o programa
// fala. Sem este relógio, o programa mudo nunca acenderia o aviso.
function useAgoraPorMinuto(ativo) {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    if (!ativo) return undefined;
    const id = setInterval(() => setAgora(new Date()), 60000);
    return () => clearInterval(id);
  }, [ativo]);
  return agora;
}
```

4. Dentro de `useAvisosNovos`, depois da linha `const doDia = useAniversariantesDoDia(...)`, acrescente:

```js
  const ehGestor = isGestor(appUser);
  const integracaoCatraca = useCatracaIntegracao({ db, tenantId, active: ligado && ehGestor && listenersActive });
  const agoraCatraca = useAgoraPorMinuto(ligado && ehGestor);
  const catraca = useMemo(() => (ligado && ehGestor
    ? catracaSemSinal({ integracao: integracaoCatraca, appUser, agora: agoraCatraca })
      .map((a) => ({ ...a, href: hrefFor(tenantId, 'settings', { sub: 'catraca' }) }))
    : NADA), [ligado, ehGestor, integracaoCatraca, appUser, agoraCatraca, tenantId]);
```

5. Troque a linha do retorno por:

```js
  return { parcelas, metasBatidas: metasOk, aniversarios: aniversariantes, vendasTrocadas: trocadas, catraca };
```

- [ ] **Passo 6: O sino**

Em `src/components/layout/NotificationBell.jsx`:

1. No import de `lucide-react` do topo do arquivo, acrescente `PlugZap`.
2. Na desestruturação da linha 90, acrescente `catraca,` depois de `vendasTrocadas,`.
3. Na linha 93, depois de `vendasTrocadas: avisosNovos.vendasTrocadas,`, acrescente ` catraca: avisosNovos.catraca,`.
4. Na linha 95, troque o final `avisosNovos.vendasTrocadas]` por `avisosNovos.vendasTrocadas, avisosNovos.catraca]`.
5. Na linha 99, troque `&& vendasTrocadas.length === 0;` por `&& vendasTrocadas.length === 0 && catraca.length === 0;`.
6. Antes da linha `{vendasTrocadas.length > 0 && <GroupLabel>Vendas registradas para outra pessoa</GroupLabel>}`, acrescente:

```jsx
          {catraca.length > 0 && <GroupLabel>Catraca</GroupLabel>}
          {catraca.map((c) => (
            <NotificationRow
              key={c.id}
              icon={<PlugZap size={15} />}
              tone="bg-rose-50 text-rose-600 dark:bg-rose-500/12 dark:text-rose-300"
              title={c.titulo}
              subtitle={c.subtitulo}
              time={relTime(c.at)}
              unread={c.unread}
              href={c.href}
              onNavigate={() => setOpen(false)}
            />
          ))}
```

- [ ] **Passo 7: O Início**

Em `src/views/inicio/InicioView.jsx`:

1. No import de `lucide-react` do topo, acrescente `PlugZap`.
2. Troque a assinatura da linha 66 por:

```jsx
function avisosDoFeed({ news, referrals, handoffs, cancelamentos, parcelas, metas, aniversarios, vendasTrocadas, catraca }, agora) {
```

3. Depois da linha `  return [` (linha 67), acrescente a primeira entrada da lista:

```jsx
    ...catraca.map((c) => ({ key: c.id, icon: <PlugZap size={15} />, tone: 'bg-rose-50 text-rose-600 dark:bg-rose-500/12 dark:text-rose-300', title: c.titulo, subtitle: c.subtitulo, at: c.at, unread: c.unread, href: c.href })),
```

4. No `buildNotificationFeed` (linha 166), depois de `vendasTrocadas: avisos.vendasTrocadas,`, acrescente:

```jsx
    catraca: avisos.catraca,
```

5. Na lista de dependências (linha 168), troque `avisos.vendasTrocadas, instante]` por `avisos.vendasTrocadas, avisos.catraca, instante]`.

- [ ] **Passo 8: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/catracaAviso.test.js src/lib/__tests__/inicio.behavior.test.js src/lib/__tests__/notifications.test.js`
Expected: PASS. Se outro teste do sino ou do Início quebrar por causa do grupo novo, ele estava comparando o objeto inteiro do feed: acrescente `catraca: []` ao esperado.

- [ ] **Passo 9: Commit**

```bash
git add src/lib/inicio/avisosNovos.js src/hooks/useAvisosNovos.js src/lib/notifications.js src/components/layout/NotificationBell.jsx src/views/inicio/InicioView.jsx src/lib/__tests__/catracaAviso.test.js
git commit -m "feat: aviso de sem sinal da catraca no sino e no Início"
```

---

## Tarefa 17: Documentação, verificação completa e PR

**Files:**
- Modify: `CLAUDE.md` do Stronilead (nova seção antes de `## Rotinas dos consultores`)

- [ ] **Passo 1: Documentar no `CLAUDE.md`**

Troque a linha `## Rotinas dos consultores` por (a seção nova, e o título de antes logo depois):

```markdown
## Catraca (presenças pelo log da Next Fit)

O programa da catraca lê o log diário do Controle de acesso da Next Fit e manda ao Stronilead as passagens, o vínculo entre o código do cliente e o aluno e um sinal de vida. Só com o Stronix 2.0. Spec em `docs/superpowers/specs/2026-11-30-catraca-presencas-e-fotos-design.md` e planos em `docs/superpowers/plans/2026-11-30-catraca-*.md`. Esta seção descreve o servidor (PR 1). O programa (PR 2) e as fotos (PR 3) entram depois.

- **As ações moram em `api/_catraca.js`** e `api/zap.js` só delega as `catraca-*` (continuam 11 das 12 funções da Vercel). `api/_catracaBase.js` tem a autenticação e as coleções, e as regras puras ficam em `_catracaVinculo.js`, `_catracaPresenca.js`, `_catracaKey.js` e `src/lib/catracaIntegration.js`.
- **A chave é `ctk_` mais 48 hexadecimais**, guardada só como hash em `tenants/{id}.integrations.catraca` e enviada no cabeçalho `x-catraca-key`. O Sentry a mascara (`src/lib/sentryScrub.js`) e o `verificar:sentry` a planta.
- **O vínculo usa CPF e nome embaralhados** (HMAC-SHA256, com a chave da integração como segredo). Casa pelo CPF quando é único dos dois lados e pelo nome só quando um dos lados não tem CPF. O resultado vai para `stronix_catraca_vinculos/{idCliente}` (só o gestor lê, só a `api/` grava). O vínculo manual e o desligamento manual nunca são desfeitos pelo automático. O pedido leva todos os clientes de uma vez (até 5.000).
- **A presença usa o formato da importação** (`stronix_presencas/{leadId}_{AAAA-MM}`, `dias[dia] = { hora, origens, modalidades }`): hora menor, origens somadas. A volta do aluno faltoso reaproveita `fecharComoVolta` e `montarVolta` da importação, com o mesmo id de linha (`volta_{leadId}_{inicioFalta}`), então a importação semanal não duplica e não reabre o período.
- **As contagens do dia** ficam em `integrations.catraca.contagens.<AAAA-MM-DD>` (`pessoas`, `semVinculo`), somadas com `FieldValue.increment`.
- **A tela** é Configurações → Conexões → Catraca (`src/views/settings/CatracaSection.jsx`): chave, situação, horário de funcionamento e a lista de quem ficou sem vínculo. O aviso de sem sinal é calculado no navegador (`avisoDaCatraca`, `useAvisosNovos`), sem cron, e só aparece com o app aberto.
- **Regra do Firestore:** `stronix_catraca_vinculos` é lida só pelo gestor e o navegador não grava. Publicada à mão no console antes do merge.

## Rotinas dos consultores
```

- [ ] **Passo 2: Verificação completa**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo passa. Se um teste antigo quebrar por causa do grupo `catraca` no feed ou do item novo do trilho, corrija o esperado dele (ver passos das tarefas 15 e 16) e rode de novo.

- [ ] **Passo 3: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: seção da catraca no CLAUDE.md do Stronilead"
```

- [ ] **Passo 4: Parar e pedir o OK do Johnny**

Não faça push nem abra o PR sem o pedido do Johnny. Quando ele pedir, o PR leva este corpo:

```markdown
## O que muda
O Stronilead passa a receber as passagens da catraca da Next Fit: chave própria, vínculo entre o código do cliente e o aluno, presença do dia no formato da importação, volta do aluno faltoso na hora e a tela Configurações → Conexões → Catraca. O programa que lê o log é o PR 2.

## Antes do merge
- [ ] Johnny publica no console do Firebase a regra nova de `stronix_catraca_vinculos` (o `firestore.rules` desta branch).

## Como conferir depois do deploy
1. Em Configurações → Conexões → Catraca, gerar a chave (aparece uma vez).
2. Com a chave numa variável de ambiente, nunca colada em chat:
   `curl -s -X POST https://stronilead.com.br/api/zap -H 'content-type: application/json' -H "x-catraca-key: $CHAVE" -d '{"action":"catraca-status","tenant":"<identificador da academia>","versao":"teste"}'`
   Esperado: `{"ok":true,"usarFotoFacial":true}`, e a tela passa a mostrar "Conectada".

## Testes
`npm run lint && npm test && npm run verificar:sentry && npm run build`, tudo verde.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
```
