# Link universal de indicação Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Um endereço único por academia, `stronilead.com.br/i/<academia>`, em que o aluno ativo confirma CPF e data de nascimento e indica amigos, que caem na ficha dele no funil Indicações.

**Architecture:** Duas ações novas no `api/tenant-resolve.js` (sem função nova na Vercel): `referral-identify` devolve um passe assinado por HMAC, e o `referral-signup` aceita esse passe no lugar do `ref`. Um módulo por academia (`indicacao_universal`) liga o fluxo. A página pública `/i/<academia>` sem `ref` troca o formulário antigo pelo passo a passo do mockup F quando o módulo está ligado.

**Tech Stack:** Node (funções da Vercel) + Firebase Admin, React 19 + CSS próprio, Vitest (node e jsdom).

**Spec:** `docs/superpowers/specs/2026-11-11-link-universal-de-indicacao-design.md`. Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-11-link-indicacao-f-passo-a-passo-com-passe.html`.

**Comandos de teste:** `npx vitest run <arquivo>`. Teste de tela leva `// @vitest-environment jsdom` na primeira linha.

**Mensagem de commit:** português, `tipo: descrição curta`, terminando com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. O push e o PR só saem quando o Johnny pedir.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/lib/modules.js` | Novo módulo `indicacao_universal` |
| `src/views/console/TenantModulesCard.jsx` | Chave do módulo no console do super-admin |
| `api/_referralPass.js` | Novo. Assina e confere o passe (HMAC, 30 min) |
| `api/_referralIdentify.js` | Novo. Entrada, elegibilidade, comparação do nascimento, chave do limitador por CPF |
| `api/_referralCoverage.js` | Novo. Conta a cobertura de CPF e nascimento (só leitura) |
| `api/tenant-resolve.js` | Ação `referral-identify`, ramo `token` no signup, `universal` no info |
| `src/lib/universalReferral.js` | Novo. Máscaras, mensagens e chamadas à API do lado da página |
| `src/views/public/UniversalReferralFlow.jsx` | Novo. O passo a passo (mockup F) |
| `src/views/public/universalReferral.css` | Novo. Visual e movimento do mockup F |
| `src/views/public/ReferralLandingScreen.jsx` | Escolhe o fluxo por `info.universal` |
| `src/views/settings/UniversalReferralLinkCard.jsx` | Novo. Linha com o endereço e o Copiar |
| `src/views/settings/SettingsView.jsx` | Monta o cartão em Perfil da academia |
| `scripts/cobertura-link-indicacao.js` | Novo. Relatório de cobertura, só leitura |
| `scripts/verificar-vazamento-sentry.js` | CPF e nascimento plantados |
| `docs/indicacoes.md`, `CLAUDE.md` | Regras novas |

Testes: `api/__tests__/referralPass.test.js`, `referralIdentify.test.js`, `referralCoverage.test.js`, `referralUniversalRoute.test.js`; `src/lib/__tests__/universalReferral.test.js`, `universalReferralFlow.test.js`, `universalReferralLanding.test.js`, `universalReferralLinkCard.test.js`; e a edição de `modules.test.js`.

---

### Task 0: Branch do link e documentos no git

O spec, o plano e os mockups estão fora do git. O PR #308 (motor da Next Fit) ainda está aberto na branch atual, então o link ganha branch própria para os dois PRs não se misturarem.

**Files:**
- Create (git): os arquivos já existentes de spec, plano e mockups

- [ ] **Step 1: Ver o estado do #308**

Run: `gh pr view 308 --json state,baseRefName,headRefName`
Expected: `"state":"OPEN"` (ou `MERGED`).

- [ ] **Step 2: Criar a branch**

Se o #308 estiver aberto, parta da branch atual (o PR do link nasce empilhado nela):

```bash
git switch -c claude/link-universal-indicacao
```

Se já estiver `MERGED`, parta da main:

```bash
git fetch origin && git switch -c claude/link-universal-indicacao origin/main
```

Os arquivos não rastreados acompanham a troca.

- [ ] **Step 3: Commitar spec, plano e mockups**

```bash
git add docs/superpowers/specs/2026-11-11-link-universal-de-indicacao-design.md \
        docs/superpowers/plans/2026-11-11-link-universal-de-indicacao.md \
        docs/superpowers/specs/mockups/2026-11-11-link-indicacao-*
git commit -m "docs: spec, plano e mockups do link universal de indicação" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

Expected: um commit com o spec, o plano e os 9 arquivos de mockup.

---

### Task 1: Módulo `indicacao_universal`

**Files:**
- Modify: `src/lib/modules.js`
- Modify: `src/lib/__tests__/modules.test.js`
- Modify: `src/views/console/TenantModulesCard.jsx`

- [ ] **Step 1: Escrever o teste que falha**

Em `src/lib/__tests__/modules.test.js`, dentro de `describe('MODULES e KNOWN_MODULES', ...)`, logo depois do primeiro `it` (o do `faltosos`), acrescente:

```js
  it('o módulo do link universal de indicação se chama indicacao_universal', () => {
    expect(MODULES.INDICACAO_UNIVERSAL).toBe('indicacao_universal');
    expect(KNOWN_MODULES).toContain('indicacao_universal');
  });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/modules.test.js`
Expected: FAIL em `o módulo do link universal...` (`MODULES.INDICACAO_UNIVERSAL` é `undefined`).

- [ ] **Step 3: Implementar**

Em `src/lib/modules.js`, troque a linha do `MODULES`:

```js
export const MODULES = Object.freeze({
  FALTOSOS: 'faltosos',
  INDICACAO_UNIVERSAL: 'indicacao_universal',
});
```

E, no comentário do topo, troque "Hoje existe um módulo só, o do professor e dos\n// faltosos, ligado apenas na STRONIX." por:

```js
// Hoje existem dois: o do professor e dos faltosos, ligado apenas na STRONIX,
// e o do link universal de indicação, que nasce desligado.
```

(Se o texto exato do comentário não bater, edite o trecho equivalente; o que importa é não deixar escrito que existe um módulo só.)

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/modules.test.js api/__tests__/tenantStatusModules.test.js`
Expected: PASS nos dois arquivos.

- [ ] **Step 5: Chave no console**

Em `src/views/console/TenantModulesCard.jsx`, no array `MODULE_ROWS`, depois do objeto do `FALTOSOS`, acrescente:

```js
  {
    key: MODULES.INDICACAO_UNIVERSAL,
    title: 'Link universal de indicação',
    hint: 'O aluno ativo indica amigos em /i/<academia>, confirmando CPF e data de nascimento. Ligue só com a base de CPF e nascimento em dia.',
  },
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/modules.js src/lib/__tests__/modules.test.js src/views/console/TenantModulesCard.jsx
git commit -m "feat: módulo indicacao_universal por academia" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 2: O passe (token assinado)

**Files:**
- Create: `api/_referralPass.js`
- Test: `api/__tests__/referralPass.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `api/__tests__/referralPass.test.js`:

```js
import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { signReferralPass, verifyReferralPass, PASS_TTL_SEC } from '../_referralPass.js';

const SEGREDO = 'segredo-de-teste-do-passe';
const AGORA = Date.UTC(2026, 10, 11, 15, 0, 0);
const ACADEMIA = 'academia-teste';

// Monta um passe do jeito do servidor, para testar versão e carga que o
// signReferralPass nunca produz.
const forjar = (carga, segredo = SEGREDO) => {
  const chave = crypto.createHmac('sha256', segredo).update('stronilead:referral-pass').digest();
  const corpo = Buffer.from(JSON.stringify(carga)).toString('base64url');
  return `${corpo}.${crypto.createHmac('sha256', chave).update(corpo).digest('base64url')}`;
};

describe('passe de indicação', () => {
  it('um passe novo confere e devolve o id da ficha', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toEqual({
      leadId: 'aluna-1',
      expiresAt: AGORA / 1000 + PASS_TTL_SEC,
    });
  });

  it('vale 30 minutos', () => {
    expect(PASS_TTL_SEC).toBe(1800);
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA + 1799 * 1000)).not.toBeNull();
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA + 1800 * 1000)).toBeNull();
  });

  it('o passe só leva o id da ficha: sem nome, CPF ou telefone', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const carga = JSON.parse(Buffer.from(passe.split('.')[0], 'base64url').toString('utf8'));
    expect(Object.keys(carga).sort()).toEqual(['e', 'r', 't', 'v']);
  });

  it('carga adulterada não confere', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const [corpo, assinatura] = passe.split('.');
    const carga = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
    const outro = Buffer.from(JSON.stringify({ ...carga, r: 'aluna-2' })).toString('base64url');
    expect(verifyReferralPass(SEGREDO, `${outro}.${assinatura}`, ACADEMIA, AGORA)).toBeNull();
  });

  it('assinatura adulterada não confere', () => {
    const passe = signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    const adulterado = `${passe.slice(0, -2)}${passe.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(verifyReferralPass(SEGREDO, adulterado, ACADEMIA, AGORA)).toBeNull();
  });

  it('passe de outra academia não vale', () => {
    const passe = signReferralPass(SEGREDO, { tenant: 'outra', leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toBeNull();
  });

  it('passe assinado com outro segredo não vale', () => {
    const passe = signReferralPass('outro-segredo', { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA);
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toBeNull();
  });

  it('versão desconhecida não vale, mesmo bem assinada', () => {
    const passe = forjar({ v: 2, t: ACADEMIA, r: 'aluna-1', e: AGORA / 1000 + 60 });
    expect(verifyReferralPass(SEGREDO, passe, ACADEMIA, AGORA)).toBeNull();
  });

  it('carga sem id da ficha ou sem validade não vale', () => {
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: '', e: AGORA / 1000 + 60 }), ACADEMIA, AGORA)).toBeNull();
    expect(verifyReferralPass(SEGREDO, forjar({ v: 1, t: ACADEMIA, r: 'aluna-1' }), ACADEMIA, AGORA)).toBeNull();
  });

  it('lixo no lugar do passe nunca confere nem lança', () => {
    for (const lixo of [undefined, null, '', 'x', 'a.b.c', 'a.', '.b', 42, {}, 'a'.repeat(700)]) {
      expect(verifyReferralPass(SEGREDO, lixo, ACADEMIA, AGORA), String(lixo)).toBeNull();
    }
  });

  it('sem segredo, não assina', () => {
    expect(() => signReferralPass('', { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA)).toThrow();
    expect(() => signReferralPass(undefined, { tenant: ACADEMIA, leadId: 'aluna-1' }, AGORA)).toThrow();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/referralPass.test.js`
Expected: FAIL, "Failed to resolve import ../_referralPass.js".

- [ ] **Step 3: Implementar**

Crie `api/_referralPass.js`:

```js
import crypto from 'node:crypto';

// O passe do link universal de indicação (docs/superpowers/specs/
// 2026-11-11-link-universal-de-indicacao-design.md). Quem se identifica com CPF
// e nascimento recebe este passe, e o envio da indicação o devolve no lugar do
// ref. Sem estado no banco: o passe é a carga assinada por HMAC-SHA256.
//
// A chave sai da chave privada do Admin (que já é obrigatória), com um rótulo só
// deste uso, no molde do "Esqueci a senha". Trocar a chave privada invalida os
// passes pendentes, e tudo bem: eles duram 30 minutos. Sem segredo lança erro,
// porque com chave vazia qualquer um forjaria um passe.

export const PASS_TTL_SEC = 30 * 60;
const VERSION = 1;
const MAX_LENGTH = 600;

function passKey(secret) {
  if (typeof secret !== 'string' || !secret) throw new Error('link-universal: falta o segredo do passe');
  return crypto.createHmac('sha256', secret).update('stronilead:referral-pass').digest();
}

const sign = (secret, corpo) => crypto.createHmac('sha256', passKey(secret)).update(corpo).digest();

// A carga leva só o id da ficha de quem indica (aleatório), a academia e a
// validade. Nada de nome, CPF ou telefone.
export function signReferralPass(secret, { tenant, leadId }, nowMs = Date.now()) {
  const expiraEm = Math.floor(nowMs / 1000) + PASS_TTL_SEC;
  const corpo = Buffer.from(JSON.stringify({ v: VERSION, t: tenant, r: leadId, e: expiraEm })).toString('base64url');
  return `${corpo}.${sign(secret, corpo).toString('base64url')}`;
}

// { leadId, expiresAt } quando o passe é deste servidor, desta academia e ainda
// vale. null em qualquer outro caso, sem dizer por quê.
export function verifyReferralPass(secret, token, tenant, nowMs = Date.now()) {
  if (typeof token !== 'string' || token.length === 0 || token.length > MAX_LENGTH) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;
  const [corpo, assinatura] = partes;
  const dada = Buffer.from(assinatura, 'base64url');
  const esperada = sign(secret, corpo);
  if (dada.length !== esperada.length || !crypto.timingSafeEqual(dada, esperada)) return null;
  let carga;
  try {
    carga = JSON.parse(Buffer.from(corpo, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (carga?.v !== VERSION || carga.t !== tenant) return null;
  if (typeof carga.r !== 'string' || !carga.r) return null;
  if (!Number.isFinite(carga.e) || carga.e * 1000 <= nowMs) return null;
  return { leadId: carga.r, expiresAt: carga.e };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/referralPass.test.js`
Expected: PASS, 11 testes.

- [ ] **Step 5: Commit**

```bash
git add api/_referralPass.js api/__tests__/referralPass.test.js
git commit -m "feat: passe assinado do link universal de indicação" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Entrada, elegibilidade e chave do limitador

**Files:**
- Create: `api/_referralIdentify.js`
- Test: `api/__tests__/referralIdentify.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `api/__tests__/referralIdentify.test.js`:

```js
import { describe, it, expect } from 'vitest';
import {
  LINK_ELIGIBLE_STATUSES, birthIsoOf, parseIdentifyInput, isEligibleStudent, matchStudent, cpfRateKey,
} from '../_referralIdentify.js';

const DIA = 86400000;
const AGORA = new Date('2026-11-11T15:00:00Z');
const aluna = (over = {}) => ({
  id: 'aluna-1',
  name: 'Maria Souza',
  lifecycleBucket: 'cliente',
  cpfDigits: '52998224725',
  birthDate: new Date('1990-04-23T03:00:00Z'),
  currentContractStatus: 'ativo',
  currentContractStartsAt: new Date(AGORA.getTime() - 60 * DIA),
  currentContractEndsAt: new Date(AGORA.getTime() + 120 * DIA),
  ...over,
});

describe('birthIsoOf: o dia de calendário do nascimento gravado, lido em UTC', () => {
  it.each([
    ['meia-noite de Brasília (03:00 UTC)', new Date('1990-04-23T03:00:00Z'), '1990-04-23'],
    ['meia-noite de Brasília no horário de verão antigo (02:00 UTC)', new Date('1985-11-20T02:00:00Z'), '1985-11-20'],
    ['meia-noite UTC', new Date('1990-04-23T00:00:00Z'), '1990-04-23'],
    ['Timestamp do Firestore', { toDate: () => new Date('1990-04-23T03:00:00Z') }, '1990-04-23'],
    ['segundos de um Timestamp serializado', { seconds: Math.floor(Date.UTC(1990, 3, 23, 3) / 1000) }, '1990-04-23'],
  ])('%s', (_, valor, esperado) => {
    expect(birthIsoOf(valor)).toBe(esperado);
  });

  it('vazio ou inválido dá null', () => {
    for (const v of [null, undefined, '', 'não é data', new Date('x')]) expect(birthIsoOf(v), String(v)).toBeNull();
  });
});

describe('parseIdentifyInput', () => {
  const agora = AGORA.getTime();

  it('aceita o CPF com máscara e tira os dígitos', () => {
    expect(parseIdentifyInput({ cpf: '529.982.247-25', birthDate: '1990-04-23' }, agora))
      .toEqual({ cpfDigits: '52998224725', birthIso: '1990-04-23' });
  });

  it('CPF com dígito verificador errado vira erro do campo cpf', () => {
    expect(parseIdentifyInput({ cpf: '52998224726', birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
    expect(parseIdentifyInput({ cpf: '', birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
    expect(parseIdentifyInput({ cpf: '11111111111', birthDate: '1990-04-23' }, agora).error.field).toBe('cpf');
  });

  it.each([
    ['31 de fevereiro', '1990-02-31'],
    ['formato brasileiro', '23/04/1990'],
    ['futuro', '2026-11-12'],
    ['antes de 1900', '1899-12-31'],
    ['vazio', ''],
    ['não é texto', 12345],
  ])('data inválida (%s) vira erro do campo birthDate', (_, birthDate) => {
    expect(parseIdentifyInput({ cpf: '52998224725', birthDate }, agora).error.field).toBe('birthDate');
  });

  it('hoje é uma data aceita', () => {
    expect(parseIdentifyInput({ cpf: '52998224725', birthDate: '2026-11-11' }, agora).birthIso).toBe('2026-11-11');
  });
});

describe('isEligibleStudent', () => {
  it('só entram os estados da constante', () => {
    expect([...LINK_ELIGIBLE_STATUSES].sort()).toEqual(['a_vencer', 'ativo']);
  });

  it('cliente com contrato ativo entra', () => {
    expect(isEligibleStudent(aluna(), AGORA)).toBe(true);
  });

  it('cliente com contrato a vencer entra', () => {
    expect(isEligibleStudent(aluna({ currentContractEndsAt: new Date(AGORA.getTime() + 5 * DIA) }), AGORA)).toBe(true);
  });

  it.each([
    ['trancado', { currentContractStatus: 'trancado' }],
    ['vencido', { currentContractEndsAt: new Date(AGORA.getTime() - DIA) }],
    ['cancelado', { currentContractStatus: 'cancelado' }],
    ['agendado (ainda não começou)', { currentContractStartsAt: new Date(AGORA.getTime() + 10 * DIA), currentContractEndsAt: new Date(AGORA.getTime() + 400 * DIA) }],
    ['sem contrato', { currentContractStatus: undefined, currentContractStartsAt: undefined, currentContractEndsAt: undefined }],
    ['lead que não virou cliente', { lifecycleBucket: 'ativo' }],
  ])('%s fica de fora', (_, over) => {
    expect(isEligibleStudent(aluna(over), AGORA)).toBe(false);
  });
});

describe('matchStudent', () => {
  const opcoes = { birthIso: '1990-04-23', now: AGORA };

  it('um elegível com o nascimento certo é reconhecido', () => {
    const r = matchStudent([aluna()], opcoes);
    expect(r.ok).toBe(true);
    expect(r.lead.id).toBe('aluna-1');
  });

  it('diz o motivo de cada recusa, para o log', () => {
    expect(matchStudent([], opcoes)).toEqual({ ok: false, reason: 'cpf_nao_achado' });
    expect(matchStudent([aluna()], { ...opcoes, birthIso: '1990-04-24' })).toEqual({ ok: false, reason: 'nascimento' });
    expect(matchStudent([aluna({ currentContractStatus: 'trancado' })], opcoes)).toEqual({ ok: false, reason: 'inelegivel' });
    expect(matchStudent([aluna(), aluna({ id: 'aluna-2' })], opcoes)).toEqual({ ok: false, reason: 'duplicado' });
  });

  it('CPF repetido com um cadastro que não é aluno ativo reconhece o ativo', () => {
    const antigo = aluna({ id: 'lead-antigo', lifecycleBucket: 'ativo', currentContractStatus: undefined });
    const r = matchStudent([antigo, aluna()], opcoes);
    expect(r.ok).toBe(true);
    expect(r.lead.id).toBe('aluna-1');
  });
});

describe('cpfRateKey', () => {
  it('é estável, não carrega o CPF e muda por academia e por CPF', () => {
    const a = cpfRateKey('segredo', 'academia-a', '52998224725');
    expect(a).toBe(cpfRateKey('segredo', 'academia-a', '52998224725'));
    expect(a.startsWith('referral-identify:cpf:')).toBe(true);
    expect(a).not.toContain('52998224725');
    expect(a).not.toBe(cpfRateKey('segredo', 'academia-b', '52998224725'));
    expect(a).not.toBe(cpfRateKey('segredo', 'academia-a', '11144477735'));
  });

  it('sem segredo lança erro', () => {
    expect(() => cpfRateKey('', 'academia-a', '52998224725')).toThrow();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/referralIdentify.test.js`
Expected: FAIL, "Failed to resolve import ../_referralIdentify.js".

- [ ] **Step 3: Implementar**

Crie `api/_referralIdentify.js`:

```js
import crypto from 'node:crypto';
import { CONTRACT_STATUS, deriveLeadContractStatus } from '../src/lib/contracts.js';
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { isValidCpf } from '../src/lib/brazilLookups.js';

// Quem o link universal de indicação reconhece (spec 2026-11-11-link-universal-
// de-indicacao-design.md). As regras são puras e testadas; a rota só lê o banco
// e chama estas funções.

// Contrato ativo ou a vencer. Trancado fica de fora porque o acesso está
// pausado. É a conta do cartão do Stronizap (deriveLeadContractStatus), e como
// só estes dois estados entram, o limite de "a vencer" da academia não muda o
// resultado.
export const LINK_ELIGIBLE_STATUSES = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER]);

// O dia de calendário do nascimento gravado, em AAAA-MM-DD, lido em UTC. O app e
// o motor da Next Fit gravam à meia-noite do fuso de quem gravou (03:00 UTC em
// Brasília, 02:00 UTC no horário de verão antigo), e nos dois casos o dia em UTC
// é o certo. O mesmo vale para uma data gravada à meia-noite UTC. Ler o dia em
// Brasília erraria justamente essa última, que cairia na véspera.
export function birthIsoOf(value) {
  const d = getSafeDateOrNull(value);
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function validIso(value, nowMs) {
  const m = ISO_RE.exec(typeof value === 'string' ? value : '');
  if (!m) return null;
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(ano, mes - 1, dia));
  if (t.getUTCFullYear() !== ano || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== dia) return null;
  if (ano < 1900 || t.getTime() > nowMs) return null;
  return m[0];
}

// { cpfDigits, birthIso } ou { error: { field, message } }. Erro de formato não
// diz nada sobre a base: CPF com dígito verificador errado nunca existiria nela.
export function parseIdentifyInput(body, nowMs = Date.now()) {
  const cpfDigits = String(body?.cpf ?? '').slice(0, 20).replace(/\D/g, '');
  if (!isValidCpf(cpfDigits)) return { error: { field: 'cpf', message: 'CPF inválido.' } };
  const birthIso = validIso(body?.birthDate, nowMs);
  if (!birthIso) return { error: { field: 'birthDate', message: 'Data de nascimento inválida.' } };
  return { cpfDigits, birthIso };
}

export const isEligibleStudent = (lead, now = new Date()) =>
  lead?.lifecycleBucket === 'cliente' && LINK_ELIGIBLE_STATUSES.has(deriveLeadContractStatus(lead, now));

// Entre os cadastros que casam o CPF, só contam os que passam em todas as regras.
// Sobrou um: é ele. Zero ou mais de um: ninguém, porque indicar no nome errado é
// pior que não indicar. O motivo vai só para o log.
export function matchStudent(leads, { birthIso, now = new Date() }) {
  if (!leads.length) return { ok: false, reason: 'cpf_nao_achado' };
  const mesmoNascimento = leads.filter((l) => birthIsoOf(l.birthDate) === birthIso);
  if (!mesmoNascimento.length) return { ok: false, reason: 'nascimento' };
  const elegiveis = mesmoNascimento.filter((l) => isEligibleStudent(l, now));
  if (!elegiveis.length) return { ok: false, reason: 'inelegivel' };
  if (elegiveis.length > 1) return { ok: false, reason: 'duplicado' };
  return { ok: true, lead: elegiveis[0] };
}

// A chave do limitador por CPF é o HMAC do CPF, nunca o CPF: a coleção de limites
// guarda o id do documento.
export function cpfRateKey(secret, tenant, cpfDigits) {
  if (typeof secret !== 'string' || !secret) throw new Error('link-universal: falta o segredo da chave do CPF');
  const hash = crypto.createHmac('sha256', secret).update(`stronilead:referral-cpf:${tenant}:${cpfDigits}`).digest('hex');
  return `referral-identify:cpf:${hash.slice(0, 32)}`;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/referralIdentify.test.js`
Expected: PASS.

Se algum caso de `isEligibleStudent` falhar, não afrouxe o teste: leia `deriveContractStatus` em `src/lib/contracts.js:180` e ajuste só o fixture `aluna()` (datas e `currentContract*`).

- [ ] **Step 5: Commit**

```bash
git add api/_referralIdentify.js api/__tests__/referralIdentify.test.js
git commit -m "feat: elegibilidade e entrada do link universal de indicação" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Ação `referral-identify`

**Files:**
- Modify: `api/tenant-resolve.js`
- Test: `api/__tests__/referralUniversalRoute.test.js` (novo; a Task 5 estende)

- [ ] **Step 1: Escrever o teste que falha**

Crie `api/__tests__/referralUniversalRoute.test.js`:

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import handler from '../tenant-resolve.js';
import { verifyReferralPass } from '../_referralPass.js';

// As ações públicas do link universal (referral-identify, referral-info e o
// referral-signup com passe), com um banco em memória e o limitador falso.

const ACADEMIA = 'academia-teste';
const BASE = `artifacts/${ACADEMIA}/public/data`;
const LEADS = `${BASE}/stronix_leads`;
const SEGREDO = 'segredo-de-teste-da-rota';
const DIA = 86400000;

const banco = vi.hoisted(() => ({ docs: new Map(), gravacoes: [], proximoId: 0 }));
const limites = vi.hoisted(() => ({ chaves: [], bloquear: null }));

vi.mock('../_firebaseAdmin.js', () => {
  const ehDocumento = (caminho) => caminho.length % 2 === 0;
  const filhos = (caminho) => {
    const prefixo = `${caminho.join('/')}/`;
    return [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
      .map(([k, v]) => ({ id: k.slice(prefixo.length), data: () => ({ ...v }) }));
  };
  const consulta = (caminho, filtros = []) => {
    const q = {
      where: (campo, _op, valor) => consulta(caminho, [...filtros, [campo, valor]]),
      limit: () => q,
      get: async () => {
        const docs = filhos(caminho).filter((d) => filtros.every(([c, v]) => d.data()[c] === v));
        return { empty: docs.length === 0, docs };
      },
    };
    return q;
  };
  const registrar = (caminho, id, dados) => {
    banco.docs.set(`${caminho}/${id}`, dados);
    banco.gravacoes.push({ caminho, id, dados });
  };
  const ref = (caminho) => ({
    path: caminho.join('/'),
    collection: (nome) => ref([...caminho, nome]),
    doc: (id) => ref([...caminho, id ?? `auto${(banco.proximoId += 1)}`]),
    where: (...args) => consulta(caminho).where(...args),
    get: async () => {
      if (ehDocumento(caminho)) {
        const dados = banco.docs.get(caminho.join('/'));
        return { id: caminho.at(-1), exists: dados !== undefined, data: () => (dados ? { ...dados } : undefined) };
      }
      const docs = filhos(caminho);
      return { empty: docs.length === 0, docs };
    },
    add: async (dados) => {
      const id = `auto${(banco.proximoId += 1)}`;
      registrar(caminho.join('/'), id, dados);
      return { id };
    },
  });
  const batch = () => {
    const pendentes = [];
    return {
      set: (r, dados) => { pendentes.push([r.path, dados]); },
      commit: async () => {
        for (const [caminho, dados] of pendentes) {
          const partes = caminho.split('/');
          registrar(partes.slice(0, -1).join('/'), partes.at(-1), dados);
        }
      },
    };
  };
  return {
    adminDb: { ...ref([]), batch },
    adminAuth: {},
    admin: { firestore: { FieldValue: { serverTimestamp: () => 'TS' } } },
  };
});

vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (chave) => {
    limites.chaves.push(chave);
    return { ok: !(limites.bloquear && chave.includes(limites.bloquear)) };
  },
  clientIp: () => '203.0.113.7',
}));

const semear = (caminho, dados) => banco.docs.set(caminho, dados);
const ALUNA = () => ({
  name: 'Maria Souza',
  lifecycleBucket: 'cliente',
  cpfDigits: '52998224725',
  birthDate: new Date('1990-04-23T03:00:00Z'),
  currentContractStatus: 'ativo',
  currentContractStartsAt: new Date(Date.now() - 60 * DIA),
  currentContractEndsAt: new Date(Date.now() + 120 * DIA),
  consultantId: 'u1',
  consultantName: 'Ana',
  consultantAuthUid: 'auth-u1',
});

const resposta = () => ({
  statusCode: 0,
  body: undefined,
  status(c) { this.statusCode = c; return this; },
  json(b) { this.body = b; return this; },
});
const post = (corpo) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: corpo });

// O piso de 1200 ms usa setTimeout: com o relógio falso, o teste o faz andar.
async function chamar(corpo) {
  const res = resposta();
  const andamento = handler(post(corpo), res);
  await vi.advanceTimersByTimeAsync(2000);
  await andamento;
  return res;
}

beforeEach(() => {
  banco.docs.clear();
  banco.gravacoes.length = 0;
  banco.proximoId = 0;
  limites.chaves.length = 0;
  limites.bloquear = null;
  vi.stubEnv('FIREBASE_ADMIN_PRIVATE_KEY', SEGREDO);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: ['indicacao_universal'] });
  semear(`${LEADS}/aluna-1`, ALUNA());
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const NAO_ENCONTRADO = {
  status: 404,
  body: {
    error: 'nao_encontrado',
    message: 'Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.',
  },
};
const MUITAS_TENTATIVAS = {
  status: 429,
  body: { error: 'limite', message: 'Muitas tentativas. Espere alguns minutos e tente de novo.' },
};
const identificar = (extra = {}) => ({
  action: 'referral-identify', slug: ACADEMIA, cpf: '529.982.247-25', birthDate: '1990-04-23', website: '', ...extra,
});
const saida = (res) => ({ status: res.statusCode, body: res.body });

describe('referral-identify', () => {
  it('reconhece a aluna e devolve o primeiro nome e o passe', async () => {
    const res = await chamar(identificar());
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ ok: true, firstName: 'Maria', expiresInSec: 1800 });
    expect(Object.keys(res.body).sort()).toEqual(['expiresInSec', 'firstName', 'ok', 'token']);
    expect(verifyReferralPass(SEGREDO, res.body.token, ACADEMIA)?.leadId).toBe('aluna-1');
  });

  it('CPF repetido com um cadastro que não é aluno ativo reconhece o ativo', async () => {
    semear(`${LEADS}/lead-antigo`, { ...ALUNA(), lifecycleBucket: 'ativo', currentContractStatus: undefined });
    const res = await chamar(identificar());
    expect(res.statusCode).toBe(200);
    expect(verifyReferralPass(SEGREDO, res.body.token, ACADEMIA)?.leadId).toBe('aluna-1');
  });

  it.each([
    ['CPF que não existe', () => {}, { cpf: '11144477735' }],
    ['nascimento diferente', () => {}, { birthDate: '1990-04-24' }],
    ['contrato trancado', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractStatus: 'trancado' }), {}],
    ['contrato vencido', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractEndsAt: new Date(Date.now() - DIA) }), {}],
    ['lead que não virou cliente', () => semear(`${LEADS}/aluna-1`, { ...ALUNA(), lifecycleBucket: 'ativo' }), {}],
    ['dois cadastros elegíveis com o mesmo CPF', () => semear(`${LEADS}/aluna-2`, ALUNA()), {}],
    ['campo escondido preenchido', () => {}, { website: 'http://spam' }],
  ])('%s: a mesma resposta, em corpo e em status', async (_, preparar, extra) => {
    preparar();
    expect(saida(await chamar(identificar(extra)))).toEqual(NAO_ENCONTRADO);
  });

  it('nenhuma resposta sai antes do piso de 1200 ms', async () => {
    const res = resposta();
    const andamento = handler(post(identificar({ birthDate: '1990-04-24' })), res);
    await vi.advanceTimersByTimeAsync(1100);
    expect(res.statusCode).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    await andamento;
    expect(res.statusCode).toBe(404);
  });

  it('CPF ou data impossíveis dão 400 do campo, sem gastar a cota do CPF', async () => {
    const cpf = await chamar(identificar({ cpf: '529.982.247-26' }));
    expect(cpf.statusCode).toBe(400);
    expect(cpf.body).toMatchObject({ error: 'dados_invalidos', field: 'cpf' });
    const data = await chamar(identificar({ birthDate: '1990-02-31' }));
    expect(data.body).toMatchObject({ error: 'dados_invalidos', field: 'birthDate' });
    expect(limites.chaves.some((c) => c.startsWith('referral-identify:cpf:'))).toBe(false);
  });

  it('a chave do limite por CPF não carrega o CPF', async () => {
    await chamar(identificar());
    const chaves = limites.chaves.filter((c) => c.startsWith('referral-identify:cpf:'));
    expect(chaves).toHaveLength(1);
    expect(chaves[0]).not.toContain('52998224725');
  });

  it.each([
    ['IP em 15 minutos', 'referral-identify:203.0.113.7'],
    ['IP no dia', 'referral-identify-day:'],
    ['academia na hora', 'referral-identify:slug:'],
    ['CPF no dia', 'referral-identify:cpf:'],
  ])('limite de %s devolve 429', async (_, chave) => {
    limites.bloquear = chave;
    expect(saida(await chamar(identificar()))).toEqual(MUITAS_TENTATIVAS);
  });

  it('módulo desligado: link indisponível, sem tocar nos leads', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    const res = await chamar(identificar());
    expect(res.statusCode).toBe(404);
    expect(res.body.error).toBe('indisponivel');
  });

  it('endereço de academia com formato inválido dá 400', async () => {
    const res = await chamar(identificar({ slug: 'Academia_Legada!' }));
    expect(res.statusCode).toBe(400);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/referralUniversalRoute.test.js`
Expected: FAIL. Hoje a ação `referral-identify` cai no `405 Método não permitido`.

- [ ] **Step 3: Implementar — imports e constantes**

Em `api/tenant-resolve.js`, troque

```js
import { isPasswordResetAction, handlePasswordReset } from './_passwordResetRoute.js';
import { zapMatchKey } from './_zapPhone.js';
```

por

```js
import { isPasswordResetAction, handlePasswordReset, rateKeyIp } from './_passwordResetRoute.js';
import { zapMatchKey } from './_zapPhone.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { signReferralPass, PASS_TTL_SEC } from './_referralPass.js';
import { parseIdentifyInput, matchStudent, cpfRateKey } from './_referralIdentify.js';
```

E, depois de `const MODALITIES_PATH = 'stronix_modalities';`, acrescente:

```js

// Link universal de indicação (docs/superpowers/specs/2026-11-11-link-universal-
// de-indicacao-design.md).
const DAY_MS = 24 * 60 * 60 * 1000;
// Toda resposta do referral-identify que passa do limitador demora no mínimo
// isto, para o tempo não dizer se o CPF existe. Mesmo raciocínio do piso da
// troca de senha (api/_passwordResetRoute.js). O log guarda quanto o trabalho
// levou: um valor perto do piso pede piso maior.
const IDENTIFY_MIN_MS = 1200;
const IDENTIFY_NOT_FOUND = Object.freeze({
  status: 404,
  body: {
    error: 'nao_encontrado',
    message: 'Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.'
  }
});
const TOO_MANY = { error: 'limite', message: 'Muitas tentativas. Espere alguns minutos e tente de novo.' };
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const referralSecret = () => process.env.FIREBASE_ADMIN_PRIVATE_KEY;
```

- [ ] **Step 4: Implementar — o roteamento e a função**

Em `handleReferral`, acrescente a linha depois da do `referral-info`:

```js
  if (action === 'referral-identify') return referralIdentify(req, res);
```

E insira, imediatamente antes de `async function referralSignup(req, res) {`:

```js
// Identifica o aluno por CPF e nascimento e devolve o passe. Qualquer causa de
// "não achei" dá a mesma resposta, no mesmo tempo. O CPF e o nascimento nunca
// vão para o log, para uma chave de limite nem para a URL.
async function referralIdentify(req, res) {
  const ip = rateKeyIp(clientIp(req));
  const slugKey = String(req.body?.slug || '').slice(0, 64);
  // O limite por IP é folgado de propósito: o wifi da academia põe vários alunos
  // atrás do mesmo IP. Quem barra o chute de verdade é a chave do CPF.
  const [rlJanela, rlDia, rlAcademia] = await Promise.all([
    checkRateLimit(`referral-identify:${ip}`, { limit: 30, windowMs: 15 * 60 * 1000 }),
    checkRateLimit(`referral-identify-day:${ip}`, { limit: 200, windowMs: DAY_MS }),
    checkRateLimit(`referral-identify:slug:${slugKey}`, { limit: 400, windowMs: 60 * 60 * 1000 })
  ]);
  if (!rlJanela.ok || !rlDia.ok || !rlAcademia.ok) return res.status(429).json(TOO_MANY);

  try {
    const loaded = await loadPublicTenant(req.body?.slug);
    if (loaded.error) return res.status(loaded.error[0]).json({ error: 'indisponivel', message: loaded.error[1] });
    const { slug, tenant } = loaded;
    if (!hasModule(tenant, MODULES.INDICACAO_UNIVERSAL)) {
      return res.status(404).json({ error: 'indisponivel', message: 'Este link ainda não está ativo.' });
    }

    const input = parseIdentifyInput(req.body, Date.now());
    if (input.error) {
      return res.status(400).json({ error: 'dados_invalidos', field: input.error.field, message: input.error.message });
    }
    const rlCpf = await checkRateLimit(cpfRateKey(referralSecret(), slug, input.cpfDigits), { limit: 8, windowMs: DAY_MS });
    if (!rlCpf.ok) return res.status(429).json(TOO_MANY);

    const started = Date.now();
    const floor = sleep(IDENTIFY_MIN_MS);
    let out;
    try {
      if (String(req.body?.website || '').trim()) {
        console.info('referral-identify', { slug, motivo: 'honeypot' });
        out = IDENTIFY_NOT_FOUND;
      } else {
        const snap = await dataCollection(slug, LEADS_PATH).where('cpfDigits', '==', input.cpfDigits).limit(5).get();
        const leads = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const found = matchStudent(leads, { birthIso: input.birthIso, now: new Date() });
        if (found.ok) {
          const token = signReferralPass(referralSecret(), { tenant: slug, leadId: found.lead.id });
          out = { status: 200, body: { ok: true, token, firstName: firstNameOf(found.lead.name), expiresInSec: PASS_TTL_SEC } };
        } else {
          console.info('referral-identify', { slug, motivo: found.reason });
          out = IDENTIFY_NOT_FOUND;
        }
      }
    } catch (err) {
      // Só o código: a mensagem do Firestore pode repetir o valor da consulta.
      console.error('referral-identify:', err?.code || 'erro');
      out = { status: 500, body: { error: 'erro', message: 'Não foi possível confirmar agora. Tente de novo.' } };
    }
    console.info('referral-identify: respondido', { slug, status: out.status, ms: Date.now() - started });
    await floor;
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('referral-identify:', err?.code || 'erro');
    return res.status(500).json({ error: 'erro', message: 'Não foi possível confirmar agora. Tente de novo.' });
  }
}

```

Nada mais no arquivo muda nesta tarefa.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run api/__tests__/referralUniversalRoute.test.js api/__tests__/tenantResolve.test.js`
Expected: PASS nos dois (o segundo prova que `ref` e a marca da academia seguem iguais).

- [ ] **Step 6: Lint dos arquivos da tarefa**

Run: `npx eslint api/tenant-resolve.js api/_referralPass.js api/_referralIdentify.js`
Expected: sem erros.

- [ ] **Step 7: Commit**

```bash
git add api/tenant-resolve.js api/__tests__/referralUniversalRoute.test.js
git commit -m "feat: referral-identify, a identificação do link universal" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Indicação com o passe e o `universal` do info

**Files:**
- Modify: `api/tenant-resolve.js`
- Modify: `api/__tests__/referralUniversalRoute.test.js`

- [ ] **Step 1: Escrever os testes que falham**

No fim de `api/__tests__/referralUniversalRoute.test.js`, acrescente:

```js

const FUNIL = `${BASE}/stronix_funnels`;
const ETAPAS = `${BASE}/stronix_statuses`;
const INTERACOES = `${BASE}/stronix_interactions`;
const MODALIDADES = `${BASE}/stronix_modalities`;

function semearFunil() {
  semear(`${FUNIL}/f-ind`, { name: 'Indicações', systemKind: 'referral', isDefault: false, order: 4 });
  semear(`${ETAPAS}/s-entrada`, { funnelId: 'f-ind', name: 'Aguardando ação', isEntry: true, order: 0 });
}
const passeEm = (nowMs) => signReferralPass(SEGREDO, { tenant: ACADEMIA, leadId: 'aluna-1' }, nowMs);
const indicar = (extra = {}) => ({
  action: 'referral-signup',
  slug: ACADEMIA,
  token: passeEm(Date.now()),
  name: 'Pedro Lima',
  whatsapp: '(51) 9 8765-4321',
  modalidade: 'Musculação',
  website: '',
  ...extra,
});
const leadGravado = () => banco.gravacoes.find((g) => g.caminho === LEADS && g.dados.name === 'Pedro Lima')?.dados;

describe('referral-info', () => {
  it('diz se o link universal está ligado e traz as modalidades', async () => {
    semear(`${MODALIDADES}/m1`, { name: 'Musculação', order: 1 });
    semear(`${MODALIDADES}/m2`, { name: 'Funcional', order: 2 });
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body).toMatchObject({
      found: true, displayName: 'Academia Teste', referrerFirstName: null, universal: true,
      modalities: ['Musculação', 'Funcional'],
    });
  });

  it('com o módulo desligado, universal é false', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    const res = await chamar({ action: 'referral-info', slug: ACADEMIA });
    expect(res.body.universal).toBe(false);
  });
});

describe('referral-signup com o passe', () => {
  beforeEach(semearFunil);

  it('grava o amigo no funil Indicações, no nome da aluna e com o consultor dela', async () => {
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, firstName: 'Pedro' });
    expect(leadGravado()).toMatchObject({
      name: 'Pedro Lima',
      source: 'Indicação',
      funnelId: 'f-ind',
      status: 'Aguardando ação',
      referredById: 'aluna-1',
      referredByName: 'Maria Souza',
      referralVia: 'link',
      consultantId: 'u1',
      modalidade: 'Musculação',
    });
    const textos = banco.gravacoes.filter((g) => g.caminho === INTERACOES).map((g) => g.dados.text);
    expect(textos).toEqual(expect.arrayContaining(['🤝 Indicado por Maria Souza', '🤝 Indicou Pedro Lima']));
  });

  it('conta a indicação na cota diária da aluna', async () => {
    await chamar(indicar());
    expect(limites.chaves).toContain('referral-signup:ref:aluna-1');
  });

  it('o passe vale no lugar do ref, mesmo com um ref de outra pessoa', async () => {
    await chamar(indicar({ ref: 'outra-pessoa' }));
    expect(leadGravado().referredById).toBe('aluna-1');
  });

  it('o caminho antigo, só com ref, segue igual', async () => {
    const res = await chamar(indicar({ token: undefined, ref: 'aluna-1' }));
    expect(res.statusCode).toBe(200);
    expect(leadGravado()).toMatchObject({ referredById: 'aluna-1', referralVia: 'link' });
  });

  it.each([
    ['passe vencido', () => ({ token: passeEm(Date.now() - 3600 * 1000) })],
    ['passe de outra academia', () => ({ token: signReferralPass(SEGREDO, { tenant: 'outra', leadId: 'aluna-1' }) })],
    ['passe adulterado', () => ({ token: `${passeEm(Date.now()).slice(0, -3)}AAA` })],
    ['passe que não é texto', () => ({ token: 12345 })],
  ])('%s: 401 e nada é gravado', async (_, extra) => {
    const res = await chamar(indicar(extra()));
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: 'passe_expirado', message: 'Sua sessão acabou. Confirme seus dados de novo.' });
    expect(leadGravado()).toBeUndefined();
  });

  it('contrato cancelado depois da identificação: 401', async () => {
    semear(`${LEADS}/aluna-1`, { ...ALUNA(), currentContractStatus: 'cancelado' });
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(401);
    expect(leadGravado()).toBeUndefined();
  });

  it('módulo desligado depois da identificação: 401', async () => {
    semear(`tenants/${ACADEMIA}`, { displayName: 'Academia Teste', modules: [] });
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(401);
    expect(leadGravado()).toBeUndefined();
  });

  it('passou da cota de 10 por dia: 429 e nada é gravado', async () => {
    limites.bloquear = 'referral-signup:ref:aluna-1';
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(429);
    expect(res.body).toEqual({
      error: 'limite_aluno',
      message: 'Você já indicou muitos amigos hoje. Fale com a recepção.',
    });
    expect(leadGravado()).toBeUndefined();
  });

  it('amigo que já está no CRM: mesma resposta de sucesso e nenhum lead novo', async () => {
    semear(`${LEADS}/pedro-antigo`, {
      name: 'Pedro', whatsapp: '(51) 9 8765-4321', whatsappDigits: '51987654321', zapMatchKey: '5187654321', consultantId: 'u2',
    });
    const res = await chamar(indicar());
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ ok: true, firstName: 'Pedro' });
    expect(leadGravado()).toBeUndefined();
  });
});
```

E, no começo do mesmo arquivo, troque o import do passe por

```js
import { signReferralPass, verifyReferralPass } from '../_referralPass.js';
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/referralUniversalRoute.test.js`
Expected: FAIL nos testes de `referral-info` (sem `universal`) e de `referral-signup com o passe` (o passe é ignorado e o servidor responde 403).

- [ ] **Step 3: Imports, constante e `universal` no `referral-info`**

Em `api/tenant-resolve.js`, troque as duas linhas de import da Task 4

```js
import { signReferralPass, PASS_TTL_SEC } from './_referralPass.js';
import { parseIdentifyInput, matchStudent, cpfRateKey } from './_referralIdentify.js';
```

por

```js
import { signReferralPass, verifyReferralPass, PASS_TTL_SEC } from './_referralPass.js';
import { parseIdentifyInput, matchStudent, isEligibleStudent, cpfRateKey } from './_referralIdentify.js';
```

e, logo depois de `const TOO_MANY = { ... };`, acrescente

```js
const PASS_EXPIRED = { error: 'passe_expirado', message: 'Sua sessão acabou. Confirme seus dados de novo.' };
```

Depois, na resposta de `referralInfo`, depois de

```js
      referrerFirstName: referrer ? firstNameOf(referrer.name) : null,
```

acrescente

```js
      // Ligado, a página sem ref abre o passo a passo do link universal.
      universal: hasModule(tenant, MODULES.INDICACAO_UNIVERSAL),
```

- [ ] **Step 4: O ramo do passe no `referral-signup`**

Em `referralSignup`, troque

```js
    const { slug } = loaded;
```

por

```js
    const { slug, tenant } = loaded;
```

E troque

```js
    const now = admin.firestore.FieldValue.serverTimestamp();
    const referrer = await loadReferrer(slug, req.body?.ref);
```

por

```js
    const now = admin.firestore.FieldValue.serverTimestamp();
    // Link universal: quem se identificou manda o passe no lugar do ref. O aluno
    // é conferido de novo, porque o contrato pode ter acabado entre a
    // identificação e o envio. A cota diária da aluna conta toda tentativa que
    // passa da validação, a repetida inclusive.
    const hasToken = req.body?.token != null && req.body.token !== '';
    let referrer;
    if (hasToken) {
      const pass = hasModule(tenant, MODULES.INDICACAO_UNIVERSAL)
        ? verifyReferralPass(referralSecret(), req.body.token, slug)
        : null;
      if (!pass) return res.status(401).json(PASS_EXPIRED);
      const cap = await checkRateLimit(`referral-signup:ref:${pass.leadId}`, { limit: 10, windowMs: DAY_MS });
      if (!cap.ok) {
        return res.status(429).json({ error: 'limite_aluno', message: 'Você já indicou muitos amigos hoje. Fale com a recepção.' });
      }
      referrer = await loadReferrer(slug, pass.leadId);
      if (!referrer || !isEligibleStudent(referrer)) return res.status(401).json(PASS_EXPIRED);
    } else {
      referrer = await loadReferrer(slug, req.body?.ref);
    }
```

O resto da função (a recusa sem indicador, o dedupe silencioso, o funil, a gravação) não muda.

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run api/__tests__/referralUniversalRoute.test.js api/__tests__/tenantResolve.test.js`
Expected: PASS nos dois.

- [ ] **Step 6: Lint e suíte da `api/`**

Run: `npx eslint api && npx vitest run api`
Expected: lint limpo; todos os testes de `api/__tests__` passam.

- [ ] **Step 7: Commit**

```bash
git add api/tenant-resolve.js api/__tests__/referralUniversalRoute.test.js
git commit -m "feat: referral-signup aceita o passe e o info diz se o link universal está ligado" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 6: A biblioteca da página

**Files:**
- Create: `src/lib/universalReferral.js`
- Test: `src/lib/__tests__/universalReferral.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `src/lib/__tests__/universalReferral.test.js`:

```js
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildUniversalReferralLink, cpfDigitsOf, formatBirth, birthToIso, maskedCpf, identifyStudent, sendReferral,
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE,
} from '../universalReferral.js';

afterEach(() => { vi.unstubAllGlobals(); });

const fetchDe = (status, corpo) => {
  const fn = vi.fn(async () => ({ status, json: async () => corpo }));
  vi.stubGlobal('fetch', fn);
  return fn;
};
const fetchSemRede = () => {
  const fn = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
  vi.stubGlobal('fetch', fn);
  return fn;
};
const corpoEnviado = (fn) => JSON.parse(fn.mock.calls[0][1].body);

describe('buildUniversalReferralLink', () => {
  it('é o endereço oficial mais /i/<academia>, sem ref', () => {
    expect(buildUniversalReferralLink('stronix-crm-app')).toBe('https://stronilead.com.br/i/stronix-crm-app');
  });
});

describe('máscaras e datas', () => {
  it('cpfDigitsOf tira tudo que não é dígito e corta em 11', () => {
    expect(cpfDigitsOf('529.982.247-25')).toBe('52998224725');
    expect(cpfDigitsOf('5299822472599')).toBe('52998224725');
  });

  it('formatBirth monta dd/mm/aaaa enquanto digita', () => {
    expect(formatBirth('2')).toBe('2');
    expect(formatBirth('2304')).toBe('23/04');
    expect(formatBirth('23041990')).toBe('23/04/1990');
    expect(formatBirth('230419901234')).toBe('23/04/1990');
  });

  it('birthToIso devolve AAAA-MM-DD para data real e null para o resto', () => {
    const agora = Date.UTC(2026, 10, 11);
    expect(birthToIso('23/04/1990', agora)).toBe('1990-04-23');
    expect(birthToIso('31/02/1990', agora)).toBeNull();
    expect(birthToIso('23/04/2027', agora)).toBeNull();
    expect(birthToIso('23/04/1899', agora)).toBeNull();
    expect(birthToIso('23/04/19', agora)).toBeNull();
    expect(birthToIso('', agora)).toBeNull();
  });

  it('maskedCpf mostra só os dois últimos dígitos', () => {
    expect(maskedCpf('529.982.247-25')).toBe('•••.•••.•••-25');
    expect(maskedCpf('529.982')).toBe('');
  });
});

describe('identifyStudent', () => {
  const pedido = { slug: 'academia-teste', cpf: '529.982.247-25', birthIso: '1990-04-23' };

  it('manda só os dígitos do CPF e a data em ISO, para o endereço sem query', async () => {
    const fn = fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    await identifyStudent(pedido);
    expect(fn.mock.calls[0][0]).toBe('/api/tenant-resolve');
    expect(corpoEnviado(fn)).toEqual({
      action: 'referral-identify', slug: 'academia-teste', cpf: '52998224725', birthDate: '1990-04-23', website: '',
    });
  });

  it('200 com passe: ok', async () => {
    fetchDe(200, { ok: true, token: 'passe-1', firstName: 'Maria' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'ok', token: 'passe-1', firstName: 'Maria' });
  });

  it('404 nao_encontrado: erro. Outro 404 ou 403: indisponível', async () => {
    fetchDe(404, { error: 'nao_encontrado' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'erro' });
    fetchDe(404, { error: 'indisponivel' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'indisponivel' });
    fetchDe(403, { error: 'indisponivel' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'indisponivel' });
  });

  it('429: limite. Sem rede: rede. Outro status: falha', async () => {
    fetchDe(429, { error: 'limite' });
    expect(await identifyStudent(pedido)).toEqual({ kind: 'limite' });
    fetchSemRede();
    expect(await identifyStudent(pedido)).toEqual({ kind: 'rede' });
    fetchDe(500, {});
    expect(await identifyStudent(pedido)).toEqual({ kind: 'falha' });
  });
});

describe('sendReferral', () => {
  const pedido = { slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima', whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação' };

  it('manda o passe no lugar do ref', async () => {
    const fn = fetchDe(200, { ok: true, firstName: 'Pedro' });
    await sendReferral(pedido);
    expect(corpoEnviado(fn)).toEqual({
      action: 'referral-signup', slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima',
      whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação', website: '',
    });
  });

  it('200: ok com o primeiro nome do amigo', async () => {
    fetchDe(200, { ok: true, firstName: 'Pedro' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'ok', firstName: 'Pedro' });
  });

  it('401: o passe acabou', async () => {
    fetchDe(401, { error: 'passe_expirado' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'expirou' });
  });

  it('429 usa a mensagem do servidor; sem mensagem, a padrão', async () => {
    fetchDe(429, { error: 'limite_aluno', message: 'Você já indicou muitos amigos hoje. Fale com a recepção.' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'limite', message: 'Você já indicou muitos amigos hoje. Fale com a recepção.' });
    fetchDe(429, {});
    expect((await sendReferral(pedido)).message).toBe(TOO_MANY_MESSAGE);
  });

  it('recusa do servidor mostra o texto dele; sem rede, rede', async () => {
    fetchDe(400, { error: 'Informe um WhatsApp válido, com DDD.' });
    expect(await sendReferral(pedido)).toEqual({ kind: 'falha', message: 'Informe um WhatsApp válido, com DDD.' });
    fetchSemRede();
    expect(await sendReferral(pedido)).toEqual({ kind: 'rede' });
  });

  it('a mensagem de "não encontrado" é a do mockup', () => {
    expect(NOT_FOUND_MESSAGE).toBe('Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/universalReferral.test.js`
Expected: FAIL, "Failed to resolve import ../universalReferral.js".

- [ ] **Step 3: Implementar**

Crie `src/lib/universalReferral.js`:

```js
import { STRONILEAD_URL } from './zapIntegration.js';

// O que a página do link universal de indicação sabe fazer (docs/superpowers/
// specs/2026-11-11-link-universal-de-indicacao-design.md): o endereço, as
// máscaras, as mensagens e as duas chamadas ao servidor. Nada aqui guarda CPF
// nem nascimento: quem chama decide quanto tempo eles ficam na memória.

// O endereço oficial é o mesmo para todas as academias (ver zapIntegration.js).
export const buildUniversalReferralLink = (tenantId) => `${STRONILEAD_URL}/i/${tenantId}`;

export const NOT_FOUND_MESSAGE = 'Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção.';
export const TOO_MANY_MESSAGE = 'Muitas tentativas. Espere alguns minutos e tente de novo.';
export const PASS_EXPIRED_MESSAGE = 'Sua sessão acabou. Confirme seus dados de novo.';
export const NETWORK_MESSAGE = 'Sem conexão. Confira a internet e tente de novo.';
export const FAILED_MESSAGE = 'Não deu para concluir agora. Tente de novo.';
export const UNAVAILABLE_MESSAGE = 'Este link ainda não está ativo. Fale com a recepção.';

export const cpfDigitsOf = (value) => String(value || '').replace(/\D/g, '').slice(0, 11);

// dd/mm/aaaa enquanto a pessoa digita.
export function formatBirth(value) {
  const d = String(value || '').replace(/\D/g, '').slice(0, 8);
  if (d.length > 4) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  if (d.length > 2) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return d;
}

// "23/04/1990" vira "1990-04-23". null para data que não existe, no futuro ou
// antes de 1900. É o formato que o servidor espera.
export function birthToIso(text, nowMs = Date.now()) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || ''));
  if (!m) return null;
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(ano, mes - 1, dia));
  if (t.getUTCFullYear() !== ano || t.getUTCMonth() !== mes - 1 || t.getUTCDate() !== dia) return null;
  if (ano < 1900 || t.getTime() > nowMs) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// "•••.•••.•••-25": o resumo do passo do CPF mostra só o fim.
export function maskedCpf(value) {
  const d = cpfDigitsOf(value);
  return d.length === 11 ? `•••.•••.•••-${d.slice(9)}` : '';
}

async function post(body) {
  try {
    const r = await fetch('/api/tenant-resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    return { status: r.status, data };
  } catch {
    return { status: 0, data: {} };
  }
}

// { kind: 'ok', token, firstName } | 'erro' | 'limite' | 'rede' | 'indisponivel' | 'falha'.
// O CPF vai só em dígitos e a data em AAAA-MM-DD, no corpo do POST, nunca na URL.
export async function identifyStudent({ slug, cpf, birthIso, website = '' }) {
  const { status, data } = await post({
    action: 'referral-identify', slug, cpf: cpfDigitsOf(cpf), birthDate: birthIso, website,
  });
  if (status === 200 && data.token) return { kind: 'ok', token: data.token, firstName: data.firstName || '' };
  if (status === 0) return { kind: 'rede' };
  if (status === 429) return { kind: 'limite' };
  if (status === 404 && data.error === 'nao_encontrado') return { kind: 'erro' };
  if (status === 404 || status === 403) return { kind: 'indisponivel' };
  return { kind: 'falha' };
}

// { kind: 'ok', firstName } | 'expirou' | 'limite' | 'rede' | 'falha', os dois
// últimos com `message` quando o servidor mandou uma.
export async function sendReferral({ slug, token, name, whatsapp, modalidade, website = '' }) {
  const { status, data } = await post({
    action: 'referral-signup', slug, token, name, whatsapp, modalidade, website,
  });
  if (status === 200 && data.ok) return { kind: 'ok', firstName: data.firstName || '' };
  if (status === 0) return { kind: 'rede' };
  if (status === 401) return { kind: 'expirou' };
  if (status === 429) return { kind: 'limite', message: data.message || TOO_MANY_MESSAGE };
  return { kind: 'falha', message: data.message || data.error || FAILED_MESSAGE };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/universalReferral.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/universalReferral.js src/lib/__tests__/universalReferral.test.js
git commit -m "feat: biblioteca da página do link universal de indicação" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 7: O passo a passo (mockup F)

Antes de escrever a tela, invoque a skill `frontend-design` (o projeto exige para UI nova) e abra o mockup F ao lado: o visual já está aprovado, a tarefa é portá-lo sem redesenhar.

**Files:**
- Create: `src/views/public/universalReferral.css`
- Create: `src/views/public/UniversalReferralFlow.jsx`
- Test: `src/lib/__tests__/universalReferralFlow.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `src/lib/__tests__/universalReferralFlow.test.js`:

```js
// @vitest-environment jsdom
// O passo a passo do link universal de indicação (src/views/public/
// UniversalReferralFlow.jsx), com o fetch trocado por respostas prontas.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { UniversalReferralFlow } from '../../views/public/UniversalReferralFlow.jsx';
import { NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE, PASS_EXPIRED_MESSAGE } from '../universalReferral.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const INFO = { displayName: 'Academia Teste', logoUrl: null, modalities: ['Musculação', 'Funcional'] };
let root = null;
let respostas = [];
let chamadas = [];

function fetchFalso() {
  const fn = vi.fn(async (_url, opts) => {
    chamadas.push(JSON.parse(opts.body));
    const r = respostas.shift() ?? { status: 500, corpo: {} };
    return { status: r.status, json: async () => r.corpo };
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

async function montar(info = INFO) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(UniversalReferralFlow, { slug: 'academia-teste', info })); });
}

const texto = () => document.body.textContent;
const campo = (rotulo) => document.querySelector(`input[aria-label="${rotulo}"]`);
const botao = (rotulo) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === rotulo);
const alerta = () => document.querySelector('[role="alert"]')?.textContent;
const titulo = () => document.querySelector('h1').textContent;

async function escrever(el, valor) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    setter.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function clicar(el) {
  await act(async () => { el.click(); await new Promise((r) => setTimeout(r, 0)); });
}

const IDENTIFICADA = { status: 200, corpo: { ok: true, token: 'passe-1', firstName: 'Maria', expiresInSec: 1800 } };

async function identificar() {
  respostas.push(IDENTIFICADA);
  await escrever(campo('Seu CPF'), '52998224725');
  await clicar(botao('Continuar'));
  await escrever(campo('Sua data de nascimento'), '23041990');
  await clicar(botao('Confirmar que sou aluno'));
}

beforeEach(() => {
  respostas = [];
  chamadas = [];
  fetchFalso();
});

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('o passo a passo do link universal', () => {
  it('abre no CPF, só avança com CPF válido e formata o campo', async () => {
    await montar();
    expect(titulo()).toBe('Traga um amigo.');
    expect(botao('Continuar').disabled).toBe(true);
    await escrever(campo('Seu CPF'), '52998224726');
    expect(texto()).toContain('Confira o CPF');
    expect(botao('Continuar').disabled).toBe(true);
    await escrever(campo('Seu CPF'), '52998224725');
    expect(campo('Seu CPF').value).toBe('529.982.247-25');
    expect(botao('Continuar').disabled).toBe(false);
  });

  it('identifica o aluno: manda CPF em dígitos e a data em ISO, e troca os passos 1 e 2 pela linha de confirmação', async () => {
    await montar();
    await identificar();
    expect(chamadas[0]).toEqual({
      action: 'referral-identify', slug: 'academia-teste', cpf: '52998224725', birthDate: '1990-04-23', website: '',
    });
    expect(texto()).toContain('Aluno confirmado');
    expect(texto()).toContain('Maria');
    expect(campo('Seu CPF')).toBeNull();
    expect(campo('Sua data de nascimento')).toBeNull();
  });

  it('depois de identificar, o foco vai para o nome do amigo', async () => {
    await montar();
    await identificar();
    expect(document.activeElement).toBe(campo('Nome do seu amigo'));
  });

  it('dados que não conferem: mostra o aviso do mockup e fica no passo da data', async () => {
    await montar();
    respostas.push({ status: 404, corpo: { error: 'nao_encontrado' } });
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    await escrever(campo('Sua data de nascimento'), '23041990');
    await clicar(botao('Confirmar que sou aluno'));
    expect(alerta()).toBe(NOT_FOUND_MESSAGE);
    expect(campo('Sua data de nascimento')).toBeTruthy();
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('muitas tentativas: aviso e botão desligado até a pessoa mexer na data', async () => {
    await montar();
    respostas.push({ status: 429, corpo: { error: 'limite' } });
    await escrever(campo('Seu CPF'), '52998224725');
    await clicar(botao('Continuar'));
    await escrever(campo('Sua data de nascimento'), '23041990');
    await clicar(botao('Confirmar que sou aluno'));
    expect(alerta()).toBe(TOO_MANY_MESSAGE);
    expect(botao('Confirmar que sou aluno').disabled).toBe(true);
    await escrever(campo('Sua data de nascimento'), '23041991');
    expect(botao('Confirmar que sou aluno').disabled).toBe(false);
  });

  it('percorre os passos até emitir o passe, mandando o passe e nunca o ref', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Musculação'));
    await clicar(botao('Continuar'));
    expect(texto()).toContain('Tudo certo, Maria?');
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(chamadas[1]).toEqual({
      action: 'referral-signup', slug: 'academia-teste', token: 'passe-1', name: 'Pedro Lima',
      whatsapp: '(51) 9 8765-4321', modalidade: 'Musculação', website: '',
    });
    expect(titulo()).toBe('Passe emitido, Maria.');
    expect(texto()).toContain('EMITIDO');
    expect(texto()).toContain('Pedro');
  });

  it('pular a modalidade segue sem ela', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Ainda não sabe? Pular'));
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    expect(chamadas[1].modalidade).toBe('');
  });

  it('academia sem modalidade cadastrada não tem o passo da modalidade', async () => {
    await montar({ ...INFO, modalities: [] });
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    expect(texto()).toContain('Tudo certo, Maria?');
  });

  it('"Indicar outro amigo" volta ao nome com a aluna ainda identificada; "Terminar" recomeça', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    respostas.push({ status: 200, corpo: { ok: true, firstName: 'Pedro' } });
    await clicar(botao('Emitir passe'));
    await clicar(botao('Indicar outro amigo'));
    expect(campo('Nome do seu amigo').value).toBe('');
    expect(texto()).toContain('Aluno confirmado');
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('"Não sou eu" apaga tudo do amigo e recomeça no CPF', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Não sou eu'));
    expect(campo('Seu CPF')).toBeTruthy();
    expect(texto()).not.toContain('Pedro');
    expect(titulo()).toBe('Traga um amigo.');
  });

  it('passe vencido no envio: volta ao CPF com o aviso e sem dados da pessoa', async () => {
    await montar();
    await identificar();
    await escrever(campo('Nome do seu amigo'), 'Pedro Lima');
    await clicar(botao('Continuar'));
    await escrever(campo('WhatsApp do seu amigo'), '51987654321');
    await clicar(botao('Continuar'));
    await clicar(botao('Continuar'));
    respostas.push({ status: 401, corpo: { error: 'passe_expirado' } });
    await clicar(botao('Emitir passe'));
    expect(alerta()).toBe(PASS_EXPIRED_MESSAGE);
    expect(campo('Seu CPF').value).toBe('');
    expect(texto()).not.toContain('Aluno confirmado');
  });

  it('CPF e nascimento nunca vão para a URL, o título ou outro endereço que não o da API', async () => {
    const fn = fetch;
    await montar();
    await identificar();
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('');
    expect(document.title).not.toMatch(/\d{4}/);
    expect(fn.mock.calls.every((c) => c[0] === '/api/tenant-resolve')).toBe(true);
  });

  it('não guarda o passe nem os dados no armazenamento do navegador', async () => {
    await montar();
    await identificar();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('o campo escondido (honeypot) existe e está fora do Tab e da leitura', async () => {
    await montar();
    const hp = document.querySelector('input[name="website"]');
    expect(hp).toBeTruthy();
    expect(hp.tabIndex).toBe(-1);
    expect(hp.getAttribute('aria-hidden')).toBe('true');
  });

  it('o CSS desliga o movimento com prefers-reduced-motion', () => {
    const css = readFileSync(new URL('../../views/public/universalReferral.css', import.meta.url), 'utf8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toMatch(/animation:\s*none\s*!important/);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/universalReferralFlow.test.js`
Expected: FAIL, "Failed to resolve import ../../views/public/UniversalReferralFlow.jsx".

- [ ] **Step 3: O CSS (porte do mockup F)**

Crie `src/views/public/universalReferral.css`:

```css
/* O passo a passo do link universal de indicação: porte do mockup F
   (docs/superpowers/specs/mockups/2026-11-11-link-indicacao-f-passo-a-passo-com-passe.html).
   Tudo sob .ur-root, com o prefixo ur-, para não vazar para o resto do app.
   Tema escuro fixo: a página pública não segue o dark mode do app. */
.ur-root {
  --bg: #0D0F14; --fg: #F3F5F8; --fg2: #A3ACC0; --card: #171A21; --line: #2B303C;
  --acc: #FF6A2B; --ink: #121830; --focus: #8CA2FF;
  --disp: 'Space Grotesk', system-ui, sans-serif; --body: 'Geist', 'Inter', system-ui, sans-serif;
  position: relative; min-height: 100dvh; background: var(--bg); color: var(--fg);
  font-family: var(--body); -webkit-font-smoothing: antialiased; overflow-x: hidden;
}
.ur-root *, .ur-root *::before, .ur-root *::after { box-sizing: border-box; }
.ur-page { width: 100%; max-width: 440px; margin: 0 auto; padding: 22px 20px 32px; min-height: 100dvh; display: flex; flex-direction: column; }

.ur-gym { display: flex; align-items: center; gap: 10px; }
.ur-logo { width: 34px; height: 34px; border-radius: 9px; background: var(--acc); color: var(--ink); display: grid; place-items: center; font: 700 16px/1 var(--disp); object-fit: cover; }
.ur-gname { font: 700 15px/1 var(--disp); letter-spacing: -.01em; }

.ur-h1 { margin: 22px 0 0; font: 700 30px/1.05 var(--disp); letter-spacing: -.03em; text-wrap: balance; }
.ur-hint { margin: 10px 0 0; color: var(--fg2); font-size: 12.5px; line-height: 1.45; }
.ur-foot { margin: 0; margin-top: auto; padding-top: 24px; color: var(--fg2); font-size: 12.5px; line-height: 1.45; }

/* o passe: é também o indicador de progresso, e se preenche a cada passo */
.ur-pass { position: relative; margin-top: 18px; color: var(--ink); transform: rotate(-1deg); filter: drop-shadow(0 14px 18px rgba(255, 106, 43, .22)); }
.ur-pass-in { position: relative; background: var(--acc); border-radius: 18px; }
.ur-pass-main { padding: 14px 18px 16px; }
.ur-pass-k { margin: 0; font-size: 12.5px; font-weight: 600; }
.ur-pass-name { margin: 2px 0 0; font: 700 38px/1.05 var(--disp); letter-spacing: -.03em; word-break: break-word; }
.ur-pass-name.empty { font-weight: 500; opacity: .5; }
.ur-pass-line { margin: 6px 0 0; display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 14px; font-weight: 600; min-height: 20px; }
.ur-pass-line .off { font-weight: 500; opacity: .55; }
.ur-pass-stub { position: relative; display: flex; justify-content: space-between; gap: 12px; padding: 10px 18px 12px; border-top: 2px dashed rgba(18, 24, 48, .45); font-size: 12.5px; font-weight: 600; }
.ur-pass-stub::before, .ur-pass-stub::after { content: ''; position: absolute; top: -13px; width: 24px; height: 24px; border-radius: 50%; background: var(--bg); }
.ur-pass-stub::before { left: -12px; }
.ur-pass-stub::after { right: -12px; }
.ur-pass.big .ur-pass-name { font-size: 50px; }

@keyframes ur-stamp { from { opacity: 0; transform: translateY(-18px) rotate(-8deg) scale(.96); } to { opacity: 1; transform: translateY(0) rotate(-1deg) scale(1); } }
.ur-pass.enter { animation: ur-stamp .42s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes ur-tick {
  0% { transform: rotate(-1deg) translateY(0) scale(1); }
  40% { transform: rotate(-1.7deg) translateY(-5px) scale(1.018); }
  100% { transform: rotate(-1deg) translateY(0) scale(1); }
}
.ur-pass.tick { animation: ur-tick .4s cubic-bezier(.2, .8, .2, 1); }

/* o carimbo bate no passe ao emitir */
.ur-seal {
  display: none; position: absolute; right: 14px; top: 12px; width: 92px; height: 92px; border-radius: 50%;
  place-items: center; text-align: center; color: var(--ink); border: 3px solid var(--ink);
  box-shadow: inset 0 0 0 4px var(--acc), inset 0 0 0 6px var(--ink);
  font: 700 13px/1 var(--disp); letter-spacing: .12em; transform: rotate(-14deg); opacity: .88; pointer-events: none;
}
.ur-pass.big .ur-seal { display: grid; animation: ur-seal .5s .38s cubic-bezier(.2, 1.5, .4, 1) both; }
.ur-pass.big .ur-pass-main { padding-right: 112px; }
@keyframes ur-seal { from { opacity: 0; transform: scale(2.4) rotate(-34deg); } to { opacity: .88; transform: scale(1) rotate(-14deg); } }
.ur-pass.big .ur-pass-in { animation: ur-thump .22s .78s ease-out; }
@keyframes ur-thump { 0%, 100% { transform: translateY(0); } 40% { transform: translateY(3px) scale(.992); } }

/* os passos: um aberto, o feito vira resumo, os de baixo esperam */
.ur-steps { margin-top: 20px; display: flex; flex-direction: column; gap: 8px; }
.ur-step { border: 1px solid var(--line); border-radius: 16px; background: var(--card); overflow: hidden; }
.ur-step-head { display: flex; align-items: center; gap: 12px; padding: 12px 14px; }
.ur-dot { width: 26px; height: 26px; border-radius: 50%; flex: none; display: grid; place-items: center; border: 1.5px solid var(--line); color: var(--fg2); font: 700 13px/1 var(--disp); }
.ur-step-q { margin: 0; font: 700 21px/1.15 var(--disp); letter-spacing: -.02em; }
.ur-step-l { font: 600 15px/1.2 var(--disp); }
.ur-step-sum { margin-left: auto; display: flex; align-items: center; gap: 12px; color: var(--fg2); font-size: 13.5px; min-width: 0; }
.ur-step-sum b { color: var(--fg); font-weight: 600; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ur-step-body { padding: 0 14px 16px; }
.ur-step[data-status='active'] { border-color: var(--acc); box-shadow: 0 0 0 1px var(--acc); }
.ur-step[data-status='active'] .ur-dot { background: var(--acc); border-color: var(--acc); color: var(--ink); }
.ur-step[data-status='done'] .ur-dot { background: #1B3A2E; border-color: #1B3A2E; color: #5BE3A5; font-size: 0; }
.ur-step[data-status='done'] .ur-dot::after { content: '✓'; font-size: 14px; }
.ur-step[data-status='wait'] { opacity: .55; }

.ur-who { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 16px; background: var(--card); border: 1px solid var(--line); }
.ur-who-dot { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: #1B3A2E; color: #5BE3A5; font-size: 14px; flex: none; }
.ur-who-t { font: 700 15px/1.2 var(--disp); }
.ur-who-s { font-size: 12.5px; color: #7FD9B1; margin-top: 2px; }
.ur-who .ur-link { margin-left: auto; }

.ur-input {
  width: 100%; margin-top: 12px; background: transparent; border: 0; border-bottom: 1.5px solid var(--line); border-radius: 0; outline: none;
  color: var(--fg); font: 600 26px/1.3 var(--disp); letter-spacing: .02em; font-variant-numeric: tabular-nums; padding: 2px 0 8px;
}
.ur-input.cpf { letter-spacing: .07em; }
.ur-input::placeholder { color: #4A5163; font-weight: 500; }
.ur-input:focus-visible { outline: 3px solid var(--focus); outline-offset: 4px; border-radius: 4px; }

.ur-alert { margin-top: 14px; padding: 12px 14px; border-radius: 12px; background: #2A1716; border: 1px solid #5A2A27; color: #FFB9AF; font-size: 13.5px; line-height: 1.45; display: flex; gap: 10px; }
.ur-alert svg { flex: none; margin-top: 1px; }

.ur-btn { width: 100%; height: 54px; margin-top: 16px; border-radius: 14px; border: 0; cursor: pointer; font: 700 17px/1 var(--disp); background: var(--acc); color: var(--ink); }
.ur-btn:hover { filter: brightness(1.06); }
.ur-btn.ghost { background: transparent; color: var(--fg); border: 1.5px solid var(--line); margin-top: 10px; }
.ur-btn[disabled] { background: #3A2A22; color: #8A7A72; cursor: not-allowed; filter: none; }
.ur-btn:focus-visible, .ur-link:focus-visible, .ur-chip:focus-visible { outline: 3px solid var(--focus); outline-offset: 3px; }
.ur-link { background: none; border: 0; padding: 0; cursor: pointer; color: var(--fg); font: 600 13px/1.3 var(--body); text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; }
.ur-skip { display: block; margin: 14px auto 0; }

.ur-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.ur-chip { height: 42px; padding: 0 16px; border-radius: 999px; border: 1.5px solid var(--line); background: transparent; color: var(--fg); font: 500 14px/1 var(--body); cursor: pointer; }
.ur-chip[aria-pressed='true'] { background: var(--acc); border-color: var(--acc); color: var(--ink); font-weight: 700; }

.ur-final { padding: 16px 16px 18px; border-radius: 16px; background: var(--card); border: 1px solid var(--acc); box-shadow: 0 0 0 1px var(--acc); }
.ur-final-q { margin: 0; font: 700 21px/1.15 var(--disp); letter-spacing: -.02em; }
.ur-final-sub { margin: 8px 0 0; font: 400 14px/1.45 var(--body); color: var(--fg2); }
.ur-final .ur-btn { margin-top: 16px; }
.ur-sent-actions { margin-top: 30px; }

.ur-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
.ur-hp { position: absolute; left: -9999px; top: 0; width: 0; height: 0; opacity: 0; }

/* efeitos: só onde respondem a uma ação */
@keyframes ur-open { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
.ur-step[data-status='active'] .ur-step-body { animation: ur-open .3s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes ur-pop { 0% { transform: scale(.55); } 60% { transform: scale(1.18); } 100% { transform: scale(1); } }
.ur-step[data-status='done'] .ur-dot { animation: ur-pop .38s cubic-bezier(.2, 1.4, .4, 1); }
@keyframes ur-slide-in { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: none; } }
.ur-who { animation: ur-slide-in .32s cubic-bezier(.2, .8, .2, 1) both; }
@keyframes ur-shake { 0%, 100% { transform: translateX(0); } 20% { transform: translateX(-7px); } 45% { transform: translateX(6px); } 70% { transform: translateX(-3px); } }
.ur-alert { animation: ur-shake .42s ease-out; }

.ur-btn, .ur-chip { transition: transform .12s ease, filter .15s ease, background-color .15s ease; }
.ur-btn:active:not([disabled]), .ur-chip:active { transform: scale(.97); }
.ur-input { transition: border-color .18s ease; }
.ur-input:focus { border-bottom-color: var(--acc); }

@media (prefers-reduced-motion: reduce) {
  .ur-root *, .ur-root *::before, .ur-root *::after { animation: none !important; transition: none !important; }
  .ur-pass.big .ur-seal { opacity: .88; transform: rotate(-14deg); }
}
```

- [ ] **Step 4: O componente**

Crie `src/views/public/UniversalReferralFlow.jsx`:

```jsx
import { useEffect, useRef, useState } from 'react';
import './universalReferral.css';
import { formatCPF, formatPhone, phoneDigits } from '../../lib/masks.js';
import { isValidCpf } from '../../lib/brazilLookups.js';
import {
  NOT_FOUND_MESSAGE, TOO_MANY_MESSAGE, PASS_EXPIRED_MESSAGE, NETWORK_MESSAGE, FAILED_MESSAGE, UNAVAILABLE_MESSAGE,
  cpfDigitsOf, formatBirth, birthToIso, maskedCpf, identifyStudent, sendReferral,
} from '../../lib/universalReferral.js';

// O passo a passo do link universal de indicação (mockup F, aprovado em
// 11/11/2026). O estado todo mora aqui, na memória da página: o CPF e o
// nascimento saem dela assim que o servidor reconhece a pessoa, e nada vai para
// a URL, o título ou o armazenamento do navegador.

const EMPTY_FRIEND = { name: '', phone: '', modality: '' };
const FAIL_TEXT = {
  erro: NOT_FOUND_MESSAGE,
  limite: TOO_MANY_MESSAGE,
  rede: NETWORK_MESSAGE,
  indisponivel: UNAVAILABLE_MESSAGE,
  falha: FAILED_MESSAGE,
  expirou: PASS_EXPIRED_MESSAGE,
};
const QUESTION = {
  cpf: 'Qual é o seu CPF?',
  birth: 'E a sua data de nascimento?',
  friend: 'Quem vem treinar com você?',
  phone: 'Qual o WhatsApp do seu amigo?',
  modality: 'O que seu amigo quer treinar?',
};
const LABEL = {
  cpf: 'Seu CPF',
  birth: 'Data de nascimento',
  friend: 'Nome do amigo',
  phone: 'WhatsApp',
  modality: 'Modalidade',
};
const firstName = (value) => String(value || '').trim().split(/\s+/)[0] || '';

function Alert({ children }) {
  return (
    <div className="ur-alert" role="alert">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" />
      </svg>
      <span>{children}</span>
    </div>
  );
}

function Step({ n, status, question, label, summary, editLabel, onEdit, children }) {
  return (
    <section className="ur-step" data-status={status}>
      <div className="ur-step-head">
        <span className="ur-dot" aria-hidden="true">{n}</span>
        {status === 'active'
          ? <h2 className="ur-step-q">{question}</h2>
          : <span className="ur-step-l">{label}</span>}
        {status === 'done' && (
          <span className="ur-step-sum">
            <b>{summary}</b>
            <button className="ur-link" type="button" aria-label={editLabel} onClick={onEdit}>Editar</button>
          </span>
        )}
      </div>
      {status === 'active' && <div className="ur-step-body">{children}</div>}
    </section>
  );
}

export function UniversalReferralFlow({ slug, info }) {
  const modalities = info.modalities || [];
  const order = ['cpf', 'birth', 'friend', 'phone', ...(modalities.length ? ['modality'] : []), 'review', 'sent'];
  const [step, setStep] = useState('cpf');
  const [cpf, setCpf] = useState('');
  const [birth, setBirth] = useState('');
  const [fail, setFail] = useState(null);
  const [who, setWho] = useState(null);
  const [friend, setFriend] = useState(EMPTY_FRIEND);
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState('');
  const [sentName, setSentName] = useState('');
  const [pulse, setPulse] = useState({ kind: 'enter', n: 0 });
  const rootRef = useRef(null);
  const painted = useRef(false);

  // Depois da primeira pintura, o campo do passo que abriu ganha o foco. Na
  // abertura da página não: o teclado do celular não deve subir sozinho.
  useEffect(() => {
    if (!painted.current) { painted.current = true; return; }
    rootRef.current?.querySelector('[data-ur-focus]')?.focus({ preventScroll: true });
  }, [step]);

  const idx = order.indexOf(step);
  const cpfOk = isValidCpf(cpfDigitsOf(cpf));
  const birthIso = birthToIso(birth);
  const nome = who?.firstName || '';
  const statusOf = (key) => {
    const i = order.indexOf(key);
    return i < idx ? 'done' : i === idx ? 'active' : 'wait';
  };
  const nextAfter = (key) => order[order.indexOf(key) + 1];
  const goTo = (next, kind = 'tick') => {
    setStep(next);
    setPulse((p) => ({ kind, n: p.n + 1 }));
  };
  const setFriendField = (patch) => setFriend((f) => ({ ...f, ...patch }));

  // Quem volta a se identificar recomeça: o passe do amigo e os dados da pessoa
  // saem da memória.
  const restart = (failKind = null) => {
    setWho(null);
    setFriend(EMPTY_FRIEND);
    setCpf('');
    setBirth('');
    setSendError('');
    setSentName('');
    setFail(failKind);
    goTo('cpf');
  };

  const confirmIdentity = async () => {
    if (busy || !cpfOk || !birthIso) return;
    setBusy(true);
    setFail(null);
    const r = await identifyStudent({ slug, cpf, birthIso, website });
    setBusy(false);
    if (r.kind === 'ok') {
      setWho({ firstName: r.firstName, token: r.token });
      setCpf('');
      setBirth('');
      goTo('friend');
      return;
    }
    setFail(r.kind);
  };

  const emit = async () => {
    if (busy || !who) return;
    setBusy(true);
    setSendError('');
    const r = await sendReferral({
      slug, token: who.token, name: friend.name.trim(), whatsapp: friend.phone, modalidade: friend.modality, website,
    });
    setBusy(false);
    if (r.kind === 'ok') {
      setSentName(r.firstName || firstName(friend.name));
      goTo('sent', 'enter');
      return;
    }
    if (r.kind === 'expirou') { restart('expirou'); return; }
    setSendError(r.kind === 'rede' ? NETWORK_MESSAGE : r.message || FAILED_MESSAGE);
  };

  const passName = step === 'sent' ? sentName : firstName(friend.name);
  const announce = step === 'sent'
    ? `Passe emitido${nome ? `, ${nome}` : ''}.`
    : step === 'review' ? `Tudo certo${nome ? `, ${nome}` : ''}?` : QUESTION[step];

  return (
    <div className="ur-root" ref={rootRef}>
      <main className="ur-page">
        <div className="ur-gym">
          {info.logoUrl
            ? <img className="ur-logo" src={info.logoUrl} alt="" />
            : <div className="ur-logo" aria-hidden="true">{(info.displayName || 'A').slice(0, 1).toUpperCase()}</div>}
          <div className="ur-gname">{info.displayName}</div>
        </div>

        <h1 className="ur-h1">{step === 'sent' ? `Passe emitido${nome ? `, ${nome}` : ''}.` : 'Traga um amigo.'}</h1>

        <div key={pulse.n} className={`ur-pass ${pulse.kind}${step === 'sent' ? ' big' : ''}`} aria-hidden="true">
          <div className="ur-pass-in">
            <div className="ur-seal">EMITIDO</div>
            <div className="ur-pass-main">
              <p className="ur-pass-k">Passe de visita para</p>
              <p className={`ur-pass-name${passName ? '' : ' empty'}`}>{passName || 'Para quem?'}</p>
              <p className="ur-pass-line">
                <span className={friend.phone ? '' : 'off'}>{friend.phone || 'WhatsApp pendente'}</span>
                <span>{friend.modality}</span>
              </p>
            </div>
            <div className="ur-pass-stub">
              <span>{who ? `Indicação de ${nome || 'aluno'}` : 'Indicação sua'}</span>
              <span>{info.displayName}</span>
            </div>
          </div>
        </div>

        {step !== 'sent' ? (
          <div className="ur-steps">
            {!who && (
              <>
                <Step
                  n={1} status={statusOf('cpf')} question={QUESTION.cpf} label={LABEL.cpf}
                  summary={maskedCpf(cpf)} editLabel="Editar CPF" onEdit={() => { setFail(null); goTo('cpf'); }}
                >
                  <form
                    autoComplete="off"
                    onSubmit={(e) => { e.preventDefault(); if (cpfOk) goTo('birth'); }}
                  >
                    <input
                      className="ur-input cpf" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                      aria-label="Seu CPF" placeholder="000.000.000-00" value={cpf}
                      onChange={(e) => setCpf(formatCPF(e.target.value))}
                    />
                    <p className="ur-hint">
                      {cpfDigitsOf(cpf).length === 11 && !cpfOk
                        ? 'Confira o CPF, ele parece incorreto.'
                        : 'Usamos só para achar o seu cadastro de aluno.'}
                    </p>
                    {fail === 'expirou' && <Alert>{FAIL_TEXT.expirou}</Alert>}
                    <button className="ur-btn" type="submit" disabled={!cpfOk}>Continuar</button>
                  </form>
                </Step>

                <Step n={2} status={statusOf('birth')} question={QUESTION.birth} label={LABEL.birth}>
                  <form
                    autoComplete="off"
                    onSubmit={(e) => { e.preventDefault(); confirmIdentity(); }}
                  >
                    <input
                      className="ur-input" data-ur-focus type="text" inputMode="numeric" autoComplete="off"
                      aria-label="Sua data de nascimento" placeholder="dd/mm/aaaa" value={birth}
                      onChange={(e) => { setBirth(formatBirth(e.target.value)); if (fail) setFail(null); }}
                    />
                    {birth.length === 10 && !birthIso && <p className="ur-hint">Confira a data.</p>}
                    {fail && fail !== 'expirou' && <Alert>{FAIL_TEXT[fail]}</Alert>}
                    <button className="ur-btn" type="submit" disabled={!birthIso || busy || fail === 'limite'}>
                      {busy ? 'Conferindo…' : 'Confirmar que sou aluno'}
                    </button>
                  </form>
                </Step>
              </>
            )}

            {who && (
              <div className="ur-who">
                <span className="ur-who-dot" aria-hidden="true">✓</span>
                <div>
                  <div className="ur-who-t">{nome || 'Aluno'}</div>
                  <div className="ur-who-s">Aluno confirmado</div>
                </div>
                <button className="ur-link" type="button" onClick={() => restart()}>Não sou eu</button>
              </div>
            )}

            <Step
              n={3} status={statusOf('friend')} question={QUESTION.friend} label={LABEL.friend}
              summary={friend.name.trim()} editLabel="Editar nome do amigo" onEdit={() => goTo('friend')}
            >
              <form
                autoComplete="off"
                onSubmit={(e) => { e.preventDefault(); if (friend.name.trim().length >= 2) goTo('phone'); }}
              >
                <input
                  className="ur-input" data-ur-focus type="text" autoComplete="off" maxLength={120}
                  aria-label="Nome do seu amigo" placeholder="Nome e sobrenome" value={friend.name}
                  onChange={(e) => setFriendField({ name: e.target.value })}
                />
                <button className="ur-btn" type="submit" disabled={friend.name.trim().length < 2}>Continuar</button>
              </form>
            </Step>

            <Step
              n={4} status={statusOf('phone')} question={QUESTION.phone} label={LABEL.phone}
              summary={friend.phone} editLabel="Editar WhatsApp do amigo" onEdit={() => goTo('phone')}
            >
              <form
                autoComplete="off"
                onSubmit={(e) => { e.preventDefault(); if (phoneDigits(friend.phone).length >= 10) goTo(nextAfter('phone')); }}
              >
                <input
                  className="ur-input" data-ur-focus type="tel" inputMode="tel" autoComplete="off"
                  aria-label="WhatsApp do seu amigo" placeholder="(51) 9 9999-0000" value={friend.phone}
                  onChange={(e) => setFriendField({ phone: formatPhone(e.target.value) })}
                />
                <p className="ur-hint">A equipe chama nesse número para combinar a primeira visita.</p>
                <button className="ur-btn" type="submit" disabled={phoneDigits(friend.phone).length < 10}>Continuar</button>
              </form>
            </Step>

            {modalities.length > 0 && (
              <Step
                n={5} status={statusOf('modality')} question={QUESTION.modality} label={LABEL.modality}
                summary={friend.modality || 'Sem preferência'} editLabel="Editar modalidade" onEdit={() => goTo('modality')}
              >
                <div className="ur-chips" role="group" aria-label="Modalidade">
                  {modalities.map((m, i) => (
                    <button
                      key={m} type="button" className="ur-chip" aria-pressed={friend.modality === m}
                      data-ur-focus={i === 0 ? '' : undefined}
                      onClick={() => setFriendField({ modality: friend.modality === m ? '' : m })}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <button className="ur-btn" type="button" onClick={() => goTo(nextAfter('modality'))}>Continuar</button>
                <button
                  className="ur-link ur-skip" type="button"
                  onClick={() => { setFriendField({ modality: '' }); goTo(nextAfter('modality')); }}
                >
                  Ainda não sabe? Pular
                </button>
              </Step>
            )}

            {step === 'review' && (
              <section className="ur-final">
                <p className="ur-final-q">Tudo certo{nome ? `, ${nome}` : ''}?</p>
                <p className="ur-final-sub">
                  O passe do seu amigo está pronto no alto da tela. Ao emitir, a equipe chama no WhatsApp para combinar a primeira visita.
                </p>
                {sendError && <Alert>{sendError}</Alert>}
                <button className="ur-btn" type="button" data-ur-focus disabled={busy} onClick={emit}>
                  {busy ? 'Emitindo…' : 'Emitir passe'}
                </button>
              </section>
            )}
          </div>
        ) : (
          <div className="ur-sent-actions">
            <button
              className="ur-btn" type="button" data-ur-focus
              onClick={() => { setFriend(EMPTY_FRIEND); setSentName(''); setSendError(''); goTo('friend'); }}
            >
              Indicar outro amigo
            </button>
            <button className="ur-btn ghost" type="button" onClick={() => restart()}>Terminar</button>
          </div>
        )}

        <p className="ur-foot">
          {step === 'sent' ? 'Pode fechar esta página.' : 'Tem dúvida ou não é aluno ativo? Fale com a recepção.'}
        </p>
      </main>

      <p className="ur-sr" aria-live="polite">{announce}</p>
      <input
        type="text" name="website" className="ur-hp" tabIndex={-1} aria-hidden="true" autoComplete="off"
        value={website} onChange={(e) => setWebsite(e.target.value)}
      />
    </div>
  );
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/universalReferralFlow.test.js`
Expected: PASS.

Se o teste de foco ("o foco vai para o nome do amigo") falhar, confira que o `useEffect` roda depois da troca de `step` e que o `Step` de `friend` só monta o corpo quando está ativo (o `data-ur-focus` precisa existir no DOM no momento do efeito).

- [ ] **Step 6: Lint**

Run: `npx eslint src/views/public src/lib/universalReferral.js`
Expected: limpo.

- [ ] **Step 7: Commit**

```bash
git add src/views/public/UniversalReferralFlow.jsx src/views/public/universalReferral.css src/lib/__tests__/universalReferralFlow.test.js
git commit -m "feat: passo a passo do link universal de indicação (mockup F)" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Ligar o fluxo na página de indicação

**Files:**
- Modify: `src/views/public/ReferralLandingScreen.jsx`
- Test: `src/lib/__tests__/universalReferralLanding.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `src/lib/__tests__/universalReferralLanding.test.js`:

```js
// @vitest-environment jsdom
// A página pública de indicação escolhe o fluxo: com o módulo ligado e sem ref,
// o passo a passo do link universal; nos outros casos, o formulário de sempre.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ReferralLandingScreen } from '../../views/public/ReferralLandingScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;

async function abrir({ universal, refId = '', referrerFirstName = null }) {
  vi.stubGlobal('fetch', vi.fn(async () => ({
    status: 200,
    ok: true,
    json: async () => ({
      found: true, displayName: 'Academia Teste', logoUrl: null, referrerFirstName, modalities: ['Musculação'], universal,
    }),
  })));
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ReferralLandingScreen, { slug: 'academia-teste', refId })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('ReferralLandingScreen e o link universal', () => {
  it('módulo ligado e sem ref: abre o passo a passo', async () => {
    await abrir({ universal: true });
    expect(document.querySelector('h1').textContent).toBe('Traga um amigo.');
    expect(document.querySelector('input[aria-label="Seu CPF"]')).toBeTruthy();
  });

  it('módulo desligado e sem ref: o formulário de antes', async () => {
    await abrir({ universal: false });
    expect(document.body.textContent).toContain('Seu nome');
    expect(document.querySelector('input[aria-label="Seu CPF"]')).toBeNull();
  });

  it('com ref, mesmo com o módulo ligado: o link pessoal de antes', async () => {
    await abrir({ universal: true, refId: 'aluna-1', referrerFirstName: 'Maria' });
    expect(document.body.textContent).toContain('Maria treina aqui');
    expect(document.querySelector('input[aria-label="Seu CPF"]')).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/universalReferralLanding.test.js`
Expected: FAIL no primeiro teste (a página abre o formulário antigo).

- [ ] **Step 3: Implementar**

Em `src/views/public/ReferralLandingScreen.jsx`, acrescente o import depois do de `formatPhone`:

```js
import { UniversalReferralFlow } from './UniversalReferralFlow.jsx';
```

E, logo depois do bloco `if (!info) { ... }` (o que mostra o spinner) e antes de `return (` do formulário, acrescente:

```jsx
  // Link universal: a página sem ref, numa academia com o módulo ligado. O link
  // pessoal (com ref) segue como sempre.
  if (info.universal && !refId) return <UniversalReferralFlow slug={slug} info={info} />;

```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/universalReferralLanding.test.js src/lib/__tests__/universalReferralFlow.test.js`
Expected: PASS nos dois.

- [ ] **Step 5: Commit**

```bash
git add src/views/public/ReferralLandingScreen.jsx src/lib/__tests__/universalReferralLanding.test.js
git commit -m "feat: a página de indicação abre o passo a passo quando o módulo está ligado" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 9: O link nas Configurações

**Files:**
- Create: `src/views/settings/UniversalReferralLinkCard.jsx`
- Modify: `src/views/settings/SettingsView.jsx`
- Test: `src/lib/__tests__/universalReferralLinkCard.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `src/lib/__tests__/universalReferralLinkCard.test.js`:

```js
// @vitest-environment jsdom
// O cartão com o endereço do link universal, em Configurações → Perfil da
// academia. Só aparece com o módulo ligado.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastProvider } from '../../contexts/ToastContext.jsx';
import { UniversalReferralLinkCard } from '../../views/settings/UniversalReferralLinkCard.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root = null;

async function montar(appUser) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastProvider, null, h(UniversalReferralLinkCard, { appUser }))); });
}

afterEach(async () => {
  if (root) await act(async () => { root.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('UniversalReferralLinkCard', () => {
  it('com o módulo ligado, mostra o endereço oficial e copia', async () => {
    const escrever = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    await montar({ tenantId: 'academia-teste', tenantModules: ['indicacao_universal'] });
    expect(document.body.textContent).toContain('https://stronilead.com.br/i/academia-teste');
    const copiar = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Copiar');
    await act(async () => { copiar.click(); await new Promise((r) => setTimeout(r, 0)); });
    expect(escrever).toHaveBeenCalledWith('https://stronilead.com.br/i/academia-teste');
  });

  it('sem o módulo, não desenha nada', async () => {
    await montar({ tenantId: 'academia-teste', tenantModules: ['faltosos'] });
    expect(document.body.textContent).toBe('');
  });

  it('sem usuário ou sem academia, não desenha nada', async () => {
    await montar(null);
    expect(document.body.textContent).toBe('');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/lib/__tests__/universalReferralLinkCard.test.js`
Expected: FAIL, "Failed to resolve import ../../views/settings/UniversalReferralLinkCard.jsx".

- [ ] **Step 3: Implementar o cartão**

Crie `src/views/settings/UniversalReferralLinkCard.jsx`:

```jsx
import { Copy, Link2 } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { hasModule, MODULES } from '../../lib/modules.js';
import { buildUniversalReferralLink } from '../../lib/universalReferral.js';
import { SettingsBtn } from './settingsBits.jsx';

// O endereço do link universal de indicação da academia, em Configurações →
// Perfil da academia. O aluno ativo abre esse endereço, confirma CPF e data de
// nascimento e indica amigos. Só aparece com o módulo ligado pelo super-admin.
function UniversalReferralLinkCard({ appUser }) {
  const toast = useToast();
  if (!appUser?.tenantId || !hasModule(appUser.tenantModules, MODULES.INDICACAO_UNIVERSAL)) return null;
  const link = buildUniversalReferralLink(appUser.tenantId);

  const copy = async () => {
    try { await navigator.clipboard.writeText(link); toast.success('Link copiado!'); }
    catch { toast.info('Copie manualmente.'); }
  };

  return (
    <div className="rounded-2xl border border-border bg-card shadow-card p-5 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link2 size={16} className="text-brand-600" />
        <h3 className="font-display text-[15px] font-bold tracking-tight">Link universal de indicação</h3>
      </div>
      <p className="text-[12.5px] text-muted-foreground">
        O mesmo endereço para todos os alunos. Quem tem contrato ativo confirma o CPF e a data de nascimento e indica amigos, que caem na ficha dele.
      </p>
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[12px] text-muted-foreground truncate num p-2.5 rounded-[10px] bg-muted/60 border border-border">
          {link}
        </span>
        <SettingsBtn size={34} icon={<Copy size={13} />} onClick={copy}>Copiar</SettingsBtn>
      </div>
    </div>
  );
}

export { UniversalReferralLinkCard };
```

- [ ] **Step 4: Montar em Perfil da academia**

Em `src/views/settings/SettingsView.jsx`, acrescente o import depois de `import { GymProfileTab } from './GymProfileTab.jsx';`:

```js
import { UniversalReferralLinkCard } from './UniversalReferralLinkCard.jsx';
```

E, na seção `profile`, troque

```jsx
            <GymProfileTab />
```

por

```jsx
            <UniversalReferralLinkCard appUser={appUser} />
            <GymProfileTab />
```

- [ ] **Step 5: Rodar e ver passar**

Run: `npx vitest run src/lib/__tests__/universalReferralLinkCard.test.js && npx eslint src/views/settings`
Expected: PASS e lint limpo.

- [ ] **Step 6: Commit**

```bash
git add src/views/settings/UniversalReferralLinkCard.jsx src/views/settings/SettingsView.jsx src/lib/__tests__/universalReferralLinkCard.test.js
git commit -m "feat: endereço do link universal em Configurações" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 10: Relatório de cobertura (somente leitura)

**Files:**
- Create: `api/_referralCoverage.js`
- Create: `scripts/cobertura-link-indicacao.js`
- Test: `api/__tests__/referralCoverage.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Crie `api/__tests__/referralCoverage.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { coverageOf } from '../_referralCoverage.js';

const DIA = 86400000;
const AGORA = new Date('2026-11-11T15:00:00Z');
const aluno = (id, over = {}) => ({
  id,
  lifecycleBucket: 'cliente',
  cpf: '529.982.247-25',
  cpfDigits: '52998224725',
  birthDate: new Date('1990-04-23T03:00:00Z'),
  currentContractStatus: 'ativo',
  currentContractStartsAt: new Date(AGORA.getTime() - 60 * DIA),
  currentContractEndsAt: new Date(AGORA.getTime() + 120 * DIA),
  ...over,
});

describe('coverageOf', () => {
  it('conta só clientes com contrato ativo ou a vencer', () => {
    const r = coverageOf([
      aluno('a'),
      aluno('b', { cpfDigits: '11144477735', cpf: '111.444.777-35', currentContractStatus: 'trancado' }),
      aluno('c', { cpfDigits: '39053344705', cpf: '390.533.447-05', lifecycleBucket: 'ativo' }),
    ], AGORA);
    expect(r.clientesAtivos).toBe(1);
    expect(r.prontos).toBe(1);
  });

  it('separa quem não tem CPF, quem tem CPF sem os dígitos derivados e quem não tem nascimento', () => {
    const r = coverageOf([
      aluno('sem-cpf', { cpf: '', cpfDigits: '' }),
      aluno('sem-digitos', { cpfDigits: '', cpf: '111.444.777-35' }),
      aluno('sem-nascimento', { cpfDigits: '11144477735', cpf: '111.444.777-35', birthDate: null }),
    ], AGORA);
    expect(r.semCpf).toEqual(['sem-cpf']);
    expect(r.cpfSemDigitos).toEqual(['sem-digitos']);
    expect(r.semNascimento).toEqual(['sem-nascimento']);
    expect(r.prontos).toBe(0);
  });

  it('aceita o nascimento à meia-noite de um fuso a oeste de Greenwich e UTC, e aponta os outros horários', () => {
    const r = coverageOf([
      aluno('brasilia', { cpfDigits: '52998224725', birthDate: new Date('1990-04-23T03:00:00Z') }),
      aluno('verao', { cpfDigits: '11144477735', birthDate: new Date('1985-11-20T02:00:00Z') }),
      aluno('manaus', { cpfDigits: '12345678909', birthDate: new Date('1990-04-23T04:00:00Z') }),
      aluno('utc', { cpfDigits: '39053344705', birthDate: new Date('1990-04-23T00:00:00Z') }),
      aluno('estranho', { cpfDigits: '71428793860', birthDate: new Date('1990-04-23T15:30:00Z') }),
      // meia-noite em UTC+1: o dia em UTC cairia na véspera
      aluno('leste', { cpfDigits: '98765432100', birthDate: new Date('1990-04-22T23:00:00Z') }),
    ], AGORA);
    expect(r.nascimentoEstranho.sort()).toEqual(['estranho', 'leste']);
  });

  it('CPF gravado com dígito verificador errado é apontado e não conta como pronto', () => {
    const r = coverageOf([aluno('x', { cpfDigits: '52998224726', cpf: '529.982.247-26' })], AGORA);
    expect(r.cpfInvalido).toEqual(['x']);
    expect(r.prontos).toBe(0);
  });

  it('CPF repetido entre clientes ativos sai da conta dos prontos', () => {
    const r = coverageOf([aluno('a'), aluno('b')], AGORA);
    expect(r.cpfRepetido.sort()).toEqual(['a', 'b']);
    expect(r.prontos).toBe(0);
  });

  it('o relatório só leva ids, nunca nome, CPF ou telefone', () => {
    const r = coverageOf([aluno('a', { name: 'Maria Souza', whatsapp: '51987654321' })], AGORA);
    expect(JSON.stringify(r)).not.toMatch(/Maria|52998224725|51987654321/);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run api/__tests__/referralCoverage.test.js`
Expected: FAIL, "Failed to resolve import ../_referralCoverage.js".

- [ ] **Step 3: Implementar a conta**

Crie `api/_referralCoverage.js`:

```js
import { getSafeDateOrNull } from '../src/lib/dates.js';
import { isValidCpf } from '../src/lib/brazilLookups.js';
import { birthIsoOf, isEligibleStudent } from './_referralIdentify.js';

// Quantos clientes ativos o link universal consegue reconhecer hoje. Só leitura:
// quem usa é o scripts/cobertura-link-indicacao.js, antes de ligar o módulo.
// Devolve ids, nunca nome, CPF ou telefone.

// O nascimento tem de estar gravado à meia-noite local de um fuso a oeste de
// Greenwich (02:00 a 05:00 UTC cobre todo o Brasil, o horário de verão antigo
// incluído) ou à meia-noite UTC. Outro horário é dado a conferir: a comparação
// do link lê o dia em UTC, e um fuso a leste de Greenwich cairia na véspera.
const ACCEPTED_UTC_HOURS = new Set([0, 2, 3, 4, 5]);

export function coverageOf(leads, now = new Date()) {
  const out = {
    clientesAtivos: 0,
    prontos: 0,
    semCpf: [],
    cpfSemDigitos: [],
    cpfInvalido: [],
    semNascimento: [],
    nascimentoEstranho: [],
    cpfRepetido: [],
  };
  const porCpf = new Map();
  const completos = [];

  for (const lead of leads) {
    if (!isEligibleStudent(lead, now)) continue;
    out.clientesAtivos += 1;

    const cpfDigits = String(lead.cpfDigits || '');
    const temCpf = cpfDigits.length === 11;
    if (!temCpf) {
      const cpfNoTexto = String(lead.cpf || '').replace(/\D/g, '').length === 11;
      (cpfNoTexto ? out.cpfSemDigitos : out.semCpf).push(lead.id);
    }

    const nascimento = birthIsoOf(lead.birthDate);
    if (!nascimento) {
      out.semNascimento.push(lead.id);
    } else {
      const d = getSafeDateOrNull(lead.birthDate);
      if (d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0 || !ACCEPTED_UTC_HOURS.has(d.getUTCHours())) {
        out.nascimentoEstranho.push(lead.id);
      }
    }

    // CPF gravado com dígito verificador errado: o aluno digitaria o CPF certo e
    // não acharia a ficha. O Cadastro da ficha deixa gravar CPF inválido.
    const cpfValido = temCpf && isValidCpf(cpfDigits);
    if (temCpf && !cpfValido) out.cpfInvalido.push(lead.id);
    if (temCpf) porCpf.set(cpfDigits, [...(porCpf.get(cpfDigits) || []), lead.id]);
    if (cpfValido && nascimento) completos.push(lead.id);
  }

  for (const ids of porCpf.values()) if (ids.length > 1) out.cpfRepetido.push(...ids);
  const repetidos = new Set(out.cpfRepetido);
  out.prontos = completos.filter((id) => !repetidos.has(id)).length;
  return out;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run api/__tests__/referralCoverage.test.js`
Expected: PASS.

- [ ] **Step 5: O script**

Crie `scripts/cobertura-link-indicacao.js`:

```js
// Cobertura do link universal de indicação numa academia: quantos clientes
// ativos o link reconheceria hoje e o que falta nos outros. SÓ LEITURA: nunca
// grava nada. Imprime contagens e ids de ficha, nunca nome, CPF ou telefone.
//
// Uso (mesmas credenciais Admin das funções api/, do .env.local do checkout
// principal):
//   node --env-file=<checkout principal>/.env.local scripts/cobertura-link-indicacao.js <tenantId>
//
// O que fazer com o resultado:
//   - cpfSemDigitos: corrigir com scripts/backfill-scale-fields.js (primeiro --dry-run).
//   - cpfInvalido: CPF gravado com dígito verificador errado; a recepção corrige
//     no Cadastro da ficha, senão o aluno não acha a própria ficha.
//   - semCpf e semNascimento: a recepção completa no Cadastro da ficha, ou o
//     motor da Next Fit (scripts/sync-clientes-next-fit.js) quando houver
//     exportação nova.
//   - nascimentoEstranho: conferir a ficha; a comparação do link lê o dia em UTC.
//   - cpfRepetido: dois clientes ativos com o mesmo CPF; corrigir antes de ligar.

import process from 'node:process';
import admin from 'firebase-admin';
import { coverageOf } from '../api/_referralCoverage.js';

const TENANT_ID = process.argv.slice(2).find((a) => !a.startsWith('--')) || '';

if (!TENANT_ID) {
  console.error('Uso: node scripts/cobertura-link-indicacao.js <tenantId>');
  console.error('O tenant é obrigatório. Não existe default: errar o alvo aqui mede a academia errada.');
  process.exit(1);
}

const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY?.replace(/\\n/g, '\n');

if (!projectId || !clientEmail || !privateKey) {
  console.error('Faltam env vars: FIREBASE_ADMIN_PROJECT_ID / FIREBASE_ADMIN_CLIENT_EMAIL / FIREBASE_ADMIN_PRIVATE_KEY');
  process.exit(1);
}

if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert({ projectId, clientEmail, privateKey }) });
}

const db = admin.firestore();

// Tenant inexistente varre um caminho vazio e conclui "0 clientes" como se
// tivesse dado certo. Recusar antes de medir.
const tenantDoc = await db.collection('tenants').doc(TENANT_ID).get();
if (!tenantDoc.exists) {
  console.error(`Tenant "${TENANT_ID}" não existe na coleção 'tenants'.`);
  process.exit(1);
}

const snap = await db
  .collection('artifacts').doc(TENANT_ID)
  .collection('public').doc('data')
  .collection('stronix_leads')
  .where('lifecycleBucket', '==', 'cliente')
  .get();

const leads = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const r = coverageOf(leads, new Date());

console.log(`Academia: ${TENANT_ID}`);
console.log(`Clientes lidos: ${leads.length}`);
console.log(`Clientes com contrato ativo ou a vencer: ${r.clientesAtivos}`);
console.log(`Prontos para o link (CPF, nascimento e CPF único): ${r.prontos}`);
const lista = (titulo, ids) => {
  console.log(`\n${titulo}: ${ids.length}`);
  if (ids.length) console.log(ids.join(', '));
};
lista('Sem CPF', r.semCpf);
lista('CPF no cadastro, sem os dígitos derivados (cpfDigits)', r.cpfSemDigitos);
lista('CPF gravado com dígito verificador errado', r.cpfInvalido);
lista('Sem data de nascimento', r.semNascimento);
lista('Nascimento gravado em horário fora do esperado', r.nascimentoEstranho);
lista('CPF repetido entre clientes ativos', r.cpfRepetido);
console.log('\nSomente leitura: nada foi gravado.');
process.exit(0);
```

- [ ] **Step 6: Lint**

Run: `npx eslint api/_referralCoverage.js scripts/cobertura-link-indicacao.js`
Expected: limpo.

- [ ] **Step 7: Commit**

```bash
git add api/_referralCoverage.js api/__tests__/referralCoverage.test.js scripts/cobertura-link-indicacao.js
git commit -m "feat: relatório de cobertura do link universal (somente leitura)" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 11: Sentry sem CPF nem nascimento

**Files:**
- Modify: `scripts/verificar-vazamento-sentry.js`

- [ ] **Step 1: Plantar o CPF e o nascimento**

Em `scripts/verificar-vazamento-sentry.js`:

1. Depois de `const TEL_QUERY = '5521912345678'; // telefone do GET, na query`, acrescente:

```js
const CPF_BODY = '52998224725'; // CPF do aluno, no corpo do POST de identificação (link universal)
const NASC_BODY = '1990-04-23'; // nascimento do aluno, no mesmo corpo
```

2. Em `MARCAS`, depois de `'telefone da query (GET)': TEL_QUERY,`, acrescente:

```js
  'cpf do aluno (corpo)': CPF_BODY,
  'nascimento do aluno (corpo)': NASC_BODY,
```

3. No `handlerSimulado`, no ramo do POST, depois de `const phones = req.body?.phones;`, acrescente:

```js
    const cpf = req.body?.cpf;
    const birthDate = req.body?.birthDate;
```

4. Ainda no POST, troque a mensagem do erro direto no handler

```js
      throw new Error(`Firestore indisponível (simulado, direto no handler) ${phones.length}. ${RECUSA_RESEND}`);
```

por

```js
      throw new Error(`Firestore indisponível (simulado, direto no handler) ${phones.length}/${String(cpf).length}/${String(birthDate).length}. ${RECUSA_RESEND}`);
```

(Usar `cpf` e `birthDate` na mensagem os mantém vivos na pilha, que é o que faz a rodada de sabotagem enxergar a variável local vazando.)

5. Troque

```js
  const corpoMatch = { action: 'match', tenant: TENANT, phones: [TEL_BODY], marca: CORPO_MARCA };
```

por

```js
  const corpoMatch = { action: 'match', tenant: TENANT, phones: [TEL_BODY], marca: CORPO_MARCA, cpf: CPF_BODY, birthDate: NASC_BODY };
```

6. No texto final do orquestrador, troque `'Sentry não recebe a chave do Zap, a chave do Resend nem telefone, e a sabotagem prova...'` por `'Sentry não recebe a chave do Zap, a chave do Resend, telefone, CPF nem nascimento, e a sabotagem prova...'` (mantendo o resto da frase).

- [ ] **Step 2: Rodar a verificação**

Run: `npm run verificar:sentry`
Expected: as duas rodadas terminam `OK`. Na normal, "nenhuma marca encontrada"; na sabotagem, "a sabotagem vazou, como esperado", com `cpf do aluno (corpo)` e `nascimento do aluno (corpo)` entre as marcas achadas.

Se a rodada normal achar o CPF ou o nascimento, o Sentry está recebendo o corpo ou a variável local: **pare**, é defeito de verdade (leia `api/_sentry.js` e `src/lib/sentryScrub.js`) e não se resolve afrouxando a verificação.

- [ ] **Step 3: Commit**

```bash
git add scripts/verificar-vazamento-sentry.js
git commit -m "test: verificação do Sentry passa a plantar CPF e nascimento" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 12: Documentação

**Files:**
- Modify: `docs/indicacoes.md`
- Modify: `CLAUDE.md`

- [ ] **Step 1: `docs/indicacoes.md`**

Acrescente no fim do arquivo:

```markdown

## Fase 4 — link universal (2026-11-11)

Um endereço só por academia, `stronilead.com.br/i/<academia>`. O aluno ativo
confirma CPF e data de nascimento, é reconhecido pelo primeiro nome e indica
amigos, que caem na ficha dele no funil Indicações, com o consultor dele como
responsável. Spec em `docs/superpowers/specs/2026-11-11-link-universal-de-indicacao-design.md`,
desenho em `docs/superpowers/specs/mockups/2026-11-11-link-indicacao-f-passo-a-passo-com-passe.html`.

- **Liga por academia**, pelo módulo `indicacao_universal` (cartão Módulos do
  console). Desligado, `/i/<academia>` sem `ref` abre o formulário de antes. O
  link pessoal (`?ref=`) nunca muda.
- **Quem entra:** cliente com `cpfDigits` igual ao digitado, `birthDate` no mesmo
  dia (lido em UTC), `lifecycleBucket` igual a `cliente` e contrato ativo ou a
  vencer. Trancado fica de fora (`LINK_ELIGIBLE_STATUSES`, `api/_referralIdentify.js`).
- **Duas ações no `tenant-resolve`:** `referral-identify` devolve o passe (HMAC,
  30 minutos, só o id da ficha), e o `referral-signup` aceita `token` no lugar do
  `ref`. O resto do cadastro do amigo é o código de sempre.
- **Antes de ligar numa academia:** `node --env-file=<checkout principal>/.env.local
  scripts/cobertura-link-indicacao.js <tenantId>` (só leitura) mede quantos
  clientes ativos o link reconheceria.
```

- [ ] **Step 2: `CLAUDE.md` — módulos**

No tópico "Módulos da academia", troque

```
Hoje existe um módulo, `faltosos` (professor e faltosos), pensado só para a STRONIX.
```

por

```
Hoje existem dois: `faltosos` (professor e faltosos), pensado só para a STRONIX, e `indicacao_universal` (link universal de indicação), que nasce desligado.
```

- [ ] **Step 3: `CLAUDE.md` — seção nova**

Antes do título `## Acerto da base com a Next Fit`, insira:

```markdown
## Link universal de indicação

Um endereço por academia (`/i/<academia>`, sem `ref`) em que o aluno ativo confirma CPF e data de nascimento e indica amigos, que caem na ficha dele. Spec em `docs/superpowers/specs/2026-11-11-link-universal-de-indicacao-design.md`, plano em `docs/superpowers/plans/2026-11-11-link-universal-de-indicacao.md`.

- **Liga pelo módulo `indicacao_universal`**, por academia, no console. Desligado, a página sem `ref` é o formulário de antes. O link pessoal com `?ref=` não muda nunca.
- **Duas ações no `api/tenant-resolve.js`** (sem função nova, são 11 de 12): `referral-identify` e o ramo `token` do `referral-signup`. As regras puras moram em `api/_referralIdentify.js` (quem entra) e `api/_referralPass.js` (o passe).
- **Quem entra:** `cpfDigits` igual ao digitado, `birthDate` no mesmo dia, `lifecycleBucket` igual a `cliente` e contrato ativo ou a vencer (`deriveLeadContractStatus`). Trancado, vencido, cancelado, agendado e sem contrato ficam de fora. Entre os cadastros do mesmo CPF só contam os que passam em tudo, e zero ou mais de um dá "não achei".
- **O nascimento é lido em UTC.** O app e o motor da Next Fit gravam à meia-noite do fuso de quem gravou (03:00 UTC em Brasília, 02:00 UTC no horário de verão antigo), e nos dois casos o dia em UTC é o certo. Ler o dia em Brasília erraria a data gravada à meia-noite UTC.
- **Toda recusa é igual:** CPF desconhecido, nascimento diferente, aluno inelegível, CPF duplicado e campo escondido preenchido devolvem o mesmo corpo e o mesmo status (404), e nenhuma resposta sai antes de 1200 ms (`IDENTIFY_MIN_MS`). O motivo real vai só para o log, em uma palavra. CPF e nascimento nunca vão para log, chave de limite, Sentry, URL ou título; a chave do limite por CPF é o HMAC dele.
- **O passe** é `base64url(carga).assinatura`, HMAC-SHA256 com chave derivada da `FIREBASE_ADMIN_PRIVATE_KEY`, 30 minutos, só o id da ficha de quem indica. Mora na memória da página, nunca no `localStorage`. O `referral-signup` com passe confere de novo que o aluno ainda é elegível.
- **Limites:** `referral-identify` tem 30 por IP a cada 15 minutos e 200 por dia (folgado, o wifi da academia divide o IP), 8 por CPF por dia e 400 por academia por hora; o signup com passe tem 10 indicações por aluno por dia (`referral-signup:ref:<id>`).
- **A tela** é o mockup F (`src/views/public/UniversalReferralFlow.jsx` e `universalReferral.css`), escolhida pela `ReferralLandingScreen` quando o `referral-info` diz `universal: true` e não há `ref`. Texto, foco e movimento (desligado com `prefers-reduced-motion`) seguem o mockup.
- **O lead indicado é o de sempre:** funil Indicações, etapa de entrada, `referredBy*`, `referralVia: 'link'`, consultor herdado do aluno. Nenhum campo novo.
- **Antes de ligar numa academia**, rode `scripts/cobertura-link-indicacao.js <tenantId>` (só leitura) e corrija o que ele listar. Aluno sem CPF ou nascimento no cadastro não usa o link.
- **Verificação do Sentry:** o `npm run verificar:sentry` planta um CPF e uma data de nascimento no corpo e nas variáveis locais, e a rodada de sabotagem prova que o vazamento seria visto.

```

- [ ] **Step 4: Commit**

```bash
git add docs/indicacoes.md CLAUDE.md
git commit -m "docs: regras do link universal de indicação" \
           -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Verificação final e entrega

- [ ] **Step 1: Os quatro checks do CI**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo passa. Se um teste de varredura reprovar algum arquivo novo (por exemplo, sobre cor de borda, anel de foco ou palavra reservada), leia o teste antes de mexer: ele diz a regra. Corrija o arquivo novo, não o teste.

- [ ] **Step 2: A função da Vercel continua em 11**

Run: `ls api | grep -E '^[^_].*\.js$' | wc -l`
Expected: `11` (os arquivos que não começam com `_` em `api/`). Não pode subir.

- [ ] **Step 3: Medir a cobertura na STRONIX (somente leitura)**

Mostre o comando ao Johnny e rode só com o OK dele, porque lê a produção:

```bash
node --env-file=/Users/johnnybittencourt/STRONIX-FIRMA/06-sistemas/stronilead/.env.local scripts/cobertura-link-indicacao.js stronix-crm-app
```

Expected: contagens e ids, sem nome nem CPF. Entregue o resultado ao Johnny: ele decide se corrige antes de ligar.

- [ ] **Step 4: Conferência manual no preview**

Depois que o Johnny autorizar o push (a Vercel monta o preview do PR), numa academia de teste com o módulo ligado no console:

1. Abrir `/i/<academia-de-teste>`: aparece "Traga um amigo." e o passe laranja.
2. Digitar um CPF e nascimento de um cliente de teste ativo: aparece "Aluno confirmado" com o primeiro nome.
3. Digitar dados errados: o aviso vermelho e a tremida.
4. Percorrer nome, WhatsApp, modalidade e "Emitir passe": o carimbo bate e o amigo aparece no funil Indicações, na ficha do cliente, com a linha "Indicou fulano".
5. "Indicar outro amigo" e "Terminar".
6. Com o módulo desligado, a página volta ao formulário de antes; o link com `?ref=` abre igual.
7. Celular real: teclado numérico no CPF e na data, nada de zoom ao focar os campos, passe legível a 375 px.

- [ ] **Step 5: Pedir o push e o PR**

Pergunte ao Johnny se pode dar push em `claude/link-universal-indicacao` e abrir o PR. Se o #308 ainda estiver aberto, o PR nasce com base na branch do motor (`claude/universal-referral-link-cpf-d2b853`) e, quando o #308 entrar na main, mude a base com `gh pr edit <n> --base main` **antes** de apagar a branch antiga (apagar a base fecha o PR filho).

---

## Auto-revisão (feita ao escrever)

**Cobertura do spec:**

| Seção do spec | Tarefa |
|---|---|
| Quem o link reconhece (4 regras, desempate, constante) | 3 |
| Data de nascimento lida em UTC | 3 (`birthIsoOf`), 10 (horários estranhos) |
| Fluxo e estados do mockup F, textos, foco, movimento, acessibilidade | 7 |
| `referral-identify`, tabela de respostas, piso de tempo, log | 4 |
| O passe (HMAC, 30 min, só o id) | 2 |
| `referral-signup` com `token`, cota, nova conferência | 5 |
| `referral-info` com `universal` | 5, 8 |
| Limites e chaves, CPF só em HMAC, Sentry | 4, 5, 11 |
| Módulo por academia, desligado por padrão | 1, 4, 5 |
| De onde o gestor pega o link | 9 |
| Pré-requisitos (cobertura, donos, cadastro completo) | 10, 13 (os donos e o cadastro são decisões do Johnny, citadas no passo 3 do 13) |
| Testes e conferência manual | 2 a 11, 13 |
| Fora do spec | nada construído |
| Arquivos previstos | todos têm tarefa |

**Tipos e nomes:** `signReferralPass`/`verifyReferralPass`/`PASS_TTL_SEC` (Task 2) são os usados nas Tasks 4 e 5; `parseIdentifyInput`/`matchStudent`/`isEligibleStudent`/`cpfRateKey`/`birthIsoOf`/`LINK_ELIGIBLE_STATUSES` (Task 3) são os usados nas Tasks 4, 5 e 10; `identifyStudent`/`sendReferral`/`birthToIso`/`formatBirth`/`maskedCpf`/`cpfDigitsOf`/`buildUniversalReferralLink` e as mensagens (Task 6) são os usados nas Tasks 7 e 9; os códigos de erro `nao_encontrado`, `limite`, `limite_aluno`, `passe_expirado`, `indisponivel` e `dados_invalidos` batem entre servidor, biblioteca e tela.

**Decisão do plano que não estava no spec:** a Task 4 não exige `content-type: application/json` no `referral-identify` (o "Esqueci a senha" exige). Um formulário de outro site só gastaria a cota de IP de quem o abriu, e o `referral-signup` de hoje também não exige. Se o Johnny quiser, é exportar o `isJsonBody` de `api/_passwordResetRoute.js` e chamá-lo no começo do `referralIdentify`.
