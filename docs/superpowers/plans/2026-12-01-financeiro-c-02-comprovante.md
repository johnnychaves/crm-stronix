# Financeiro C, PR 2: o comprovante do recebimento

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada recebimento cria um comprovante (`stronix_comprovantes`) na mesma transação do Receber; o fim do Receber e o Ver recebimento ganham Enviar (WhatsApp ou Stronizap com o link) e Imprimir; o recebimento antigo ganha "Gerar comprovante"; o Desfazer cancela o comprovante; e a página pública `/c/<academia>/<id>` mostra o recibo claro (A4) e o cupom de 80 mm.

**Architecture:** a cópia do comprovante é montada por `src/lib/financeiro/comprovante.js`, puro (código, link, itens, mensagem, textos), e gravada pelo `receberTitulos` no fim da transação dele. O Desfazer acha o comprovante por `array-contains` antes da transação e o cancela lá dentro. `src/lib/financeiro/comprovantesWrites.js` tem a busca e o "Gerar comprovante". A página pública lê pela ação `comprovante-info` da `api/tenant-resolve.js` (`api/_comprovantePublico.js`), sem função nova, e é decidida no `App()` antes do roteador, como o `/avaliar`. O botão Enviar é o `ConversarMenu` de sempre, com rótulo próprio, dentro de `ComprovanteAcoes`.

**Tech Stack:** React 19, Firebase SDK 12 (Firestore) no navegador, firebase-admin na `api/`, Vitest com jsdom, Tailwind v4 e CSS próprio na página pública.

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md`, "Parte 2: o comprovante". Mockup: `docs/superpowers/specs/mockups/2026-12-01-financeiro-c-comprovante.html`, desenho "A · Recibo claro" (aprovado como está) e "C · Cupom de impressora térmica" (segundo formato, pelo botão "Cupom 80 mm").

**Depende do plano 1:** `docs/superpowers/plans/2026-12-01-financeiro-c-01-multa-e-juros.md` precisa estar na `main` (ou no branch) antes deste. Este plano usa o que ele cria: a assinatura nova do `receberTitulos` (`config`, `cobrarAcrescimo`, `motivoDispensa`, `agora`), as variáveis `motivo` e `dispensado` dentro dele, as chaves `multaCentavos`, `jurosCentavos` e `acrescimoDispensado` do recebimento, o `distribuirComAcrescimo` (que dá `multaCentavos` e `jurosCentavos` em cada linha) e o `totalRecebidoCentavos`. As âncoras de edição abaixo citam o texto que o plano 1 deixa no código.

**Branch:** `feat/financeiro-c-02-comprovante`, a partir da `origin/main` com o PR 1 já entrado. Rode `npm ci` antes da linha de base e confira que o `package-lock.json` não mudou.

**Comandos:** um teste `npx vitest run <arquivo>`; lint `node_modules/.bin/eslint <arquivos>`; tudo `npm run lint && npm test && npm run verificar:sentry && npm run build`.

## Decisões deste plano (a spec não fechou)

1. **Todo recebimento cria o comprovante, sem chave de módulo no `receberTitulos`.** Título só existe com o Stronix 2.0, e a regra de `stronix_titulos` já exige o módulo; a de `stronix_comprovantes` exige também. Uma chave a mais só criaria um caminho de recebimento sem comprovante.
2. **O `receberTitulos` passa a devolver `{ comprovante }`**, a cópia gravada com o `id` junto (o `id` não vai para o documento). A referência do comprovante é criada no fim da transação, depois das do restante e das interações, para os ids dos testes de hoje (`novo1`, `novo2`...) não mudarem. O valor sai por uma variável de fora da transação, porque os dublês de `runTransaction` dos testes não devolvem o retorno do callback.
3. **O plano do contrato chega pelo parâmetro `plano`** (o `contrato?.planName` que o modal já tem), e não por uma leitura do contrato dentro da transação. O "Gerar comprovante" faz o mesmo.
4. **O Desfazer cancela o comprovante e refaz o dos títulos que continuam pagos.** Quando ele cobre vários títulos e só um é desfeito, o antigo vira cancelado e, na mesma transação, nasce um comprovante novo (código novo) com os outros títulos, relidos e ainda pagos: as mesmas linhas, o total refeito e a forma, a data e quem recebeu do original (decidido na revisão de 02/12/2026; antes, o comprovante inteiro era cancelado e os outros títulos ficavam sem comprovante válido). Com só o título desfeito, ele só é cancelado. A busca por `array-contains` fica fora da transação (transação no navegador não faz consulta), e o comprovante é relido lá dentro e só muda se ainda for `valido`. O motivo do cancelamento é o do estorno, cortado em 200 caracteres.
5. **O "Gerar comprovante" cobre um título só**, com os dados do recebimento gravado. "Recebido por" é quem está no recebimento (`porId`, `porNome`), e não quem gera, porque o papel impresso diz quem recebeu o dinheiro. Por isso, no comprovante gerado, `recebidoPorId` não é quem o criou (o risco aceito da spec continua: a regra não deixa apagar). Recebimento sem forma ou sem data é recusado ("Esse recebimento não tem os dados do comprovante.").
6. **O endereço na página é só a cidade e a UF** (`settings.city` e `settings.state`, que já são públicos). Rua e número moram no subdocumento privado da academia (`profile`, em `api/_tenantPrivate.js`). A spec fala em "o endereço da academia quando houver": aqui ficou "a cidade quando houver". Decidido em 02/12/2026 (o Johnny deixou a escolha com o Claude): o link do comprovante circula por WhatsApp e não precisa do endereço completo, e assim a página pública não expõe nada do cadastro privado.
7. **A `comprovante-info` devolve só o que a página desenha.** Saem `tenantId`, `leadId`, `contratoId` (vira `comContrato`, verdadeiro ou falso), `tituloIds`, `recebidoPorId`, o motivo da dispensa (vira `dispensado`, verdadeiro ou falso) e o motivo do cancelamento. O cancelamento vira `canceladoEm`, o dia de Brasília em AAAA-MM-DD.
8. **A multa e os juros aparecem na página sem a porcentagem e sem os dias.** O comprovante não guarda a configuração, e os dias contados da data do recebimento podem diferir da conta, que usa o dia de hoje (plano 1, decisão 6). O mockup mostra "Multa (2%)" e "Juros (11 dias)"; aqui fica "Multa" e "Juros".
9. **O botão final do resumo do Receber vira "Fechar"** (era "Concluir"), como a spec pede, e leva `data-slot="recibo-fechar"`, porque o X do diálogo também se chama "Fechar" para o leitor de tela. O título do resumo continua "Título pago", "Títulos pagos" ou "Pago em parte…": a spec diz "Recebido", mas o título de hoje diz mais. O código do comprovante aparece embaixo.
10. **O `ConversarMenu` ganha `rotulo` (padrão "Conversar") e `contentClassName`.** O Enviar precisa do texto "Enviar", e o menu abre dentro de um diálogo de `z-[210]`, então o conteúdo dele precisa de `z-[220]`, senão fica atrás do fundo do diálogo.
11. **A mensagem do Enviar:** "Olá, Mariana! Recebemos R$ 133,90 da Parcela 2 de 10 do Clube+ Start. Seu comprovante: <link>", com "do Restante", "de 3 parcelas" e, na avulsa, "referente a <descrição>". Sem primeiro nome, "Olá!". O nome é o do contato (`contactOf`): no menor, o responsável.
12. **A página usa as fontes do sistema**, sem carregar Geist, Saira nem Space Grotesk: é um recibo, e uma folha que imprime igual em qualquer máquina vale mais que a fonte do mockup.
13. **A página não tem piso de tempo** como a pesquisa de NPS: a única coisa a proteger é o próprio id, que é a chave de acesso (20 caracteres do Firestore). Fica o limite de 60 pedidos por IP a cada 5 minutos, com a chave `comprovante-info:<ip>`, que falha aberto como os outros limites do projeto.
14. **O id do comprovante sai do Sentry.** O caminho `/c/<academia>/<id>` vira `/c/<academia>/:comprovanteId` no `sentryScrub.js` (a transação já vira `/*`, porque `c` é palavra reservada). Na `api/`, o corpo do pedido já não vai ao Sentry, e o `verificar:sentry` ganha o id como marca plantada.
15. **`c` vira palavra reservada.** A criação de academia já exige de 3 a 40 caracteres, então só uma academia antiga de uma letra poderia ter esse id. Antes do merge, confira no console que não existe `tenants/c`.

---

## Arquivos

- Criar `src/lib/financeiro/comprovante.js` e `src/lib/__tests__/comprovante.test.js`.
- Criar `src/lib/financeiro/comprovantesWrites.js` e `src/lib/__tests__/comprovantesWrites.test.js`.
- Criar `src/lib/__tests__/comprovantesRules.test.js`.
- Criar `api/_comprovantePublico.js` e `api/__tests__/comprovantePublico.test.js`.
- Criar `src/lib/comprovanteRoute.js` e `src/lib/__tests__/comprovanteRoute.test.js`.
- Criar `src/views/public/ComprovanteScreen.jsx`, `src/views/public/comprovante.css` e `src/lib/__tests__/comprovanteScreen.behavior.test.js`.
- Criar `src/components/financeiro/ComprovanteAcoes.jsx` e `src/lib/__tests__/comprovanteAcoes.behavior.test.js`.
- Criar `src/lib/__tests__/receberComprovante.behavior.test.js` e `src/lib/__tests__/verRecebimentoComprovante.behavior.test.js`.
- Modificar `src/lib/firebase.js`, `src/lib/financeiro/titulosWrites.js`, `firestore.rules`, `api/tenant-resolve.js`, `src/lib/tenantSlug.js`, `src/lib/sentryScrub.js`, `src/App.jsx`, `src/components/profile/ConversarMenu.jsx`, `src/modals/ReceberTitulosModal.jsx`, `src/modals/VerRecebimentoModal.jsx`, `scripts/verificar-vazamento-sentry.js`, `CLAUDE.md`.
- Modificar os testes `src/lib/__tests__/titulosWrites.test.js`, `titulosRules.test.js`, `receberTitulos.behavior.test.js`, `financeiroAcoes.behavior.test.js`, `receberAcrescimo.behavior.test.js` (do plano 1).

---

### Task 1: a cópia do comprovante, o código, o link e a mensagem

**Files:**
- Create: `src/lib/financeiro/comprovante.js`
- Modify: `src/lib/firebase.js` (logo depois de `export const TITULOS_PATH = 'stronix_titulos';`)
- Test: `src/lib/__tests__/comprovante.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/comprovante.test.js
// O comprovante do recebimento (spec 2026-12-01-financeiro-c, Parte 2): a
// cópia que não muda, o código, o link público, o nome de cada linha, a forma
// e a mensagem do Enviar. Nunca leva CPF, telefone nem endereço do aluno.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  codigoDoComprovante, linkDoComprovante, itemDoComprovante, montarComprovante, comprovanteDoRecebimento,
  nomeDoItem, formaTexto, mensagemDoComprovante, CHAVES_DO_COMPROVANTE, ID_COMPROVANTE_RE, STATUS_COMPROVANTE,
} from '../financeiro/comprovante.js';

const ID = 'x7k2AbCdEfGhIjKlMnOp';
const T2 = { id: 't2', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', vencimento: '2026-11-20', valorCentavos: 13080 };
const ITEM = itemDoComprovante(T2, { pagoCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 });
const BASE = {
  id: ID, tenantId: 'acad', leadId: 'l1', contratoId: 'k1', aluno: ' Mariana Teste ', plano: 'Clube+ Start', itens: [ITEM],
  forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', data: '2026-12-01', recebidoPorId: 'c1', recebidoPorNome: 'Ana Souza',
};

describe('comprovante.js', () => {
  it('não importa pacote: a api/ também lê este arquivo', () => {
    const src = readFileSync(new URL('../financeiro/comprovante.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});

describe('código, link e id', () => {
  it('o código é a data do recebimento e os 4 primeiros caracteres do id, em maiúsculas', () => {
    expect(codigoDoComprovante('2026-12-01', ID)).toBe('REC-20261201-X7K2');
  });

  it('o link é o endereço oficial, com a academia e o id', () => {
    expect(linkDoComprovante('stronix-crm-app', ID)).toBe(`https://stronilead.com.br/c/stronix-crm-app/${ID}`);
  });

  it('o id do Firestore tem 20 letras e números', () => {
    expect(ID_COMPROVANTE_RE.test(ID)).toBe(true);
    expect(ID_COMPROVANTE_RE.test('curto')).toBe(false);
    expect(ID_COMPROVANTE_RE.test(`${ID.slice(0, 19)}-`)).toBe(false);
  });
});

describe('montarComprovante', () => {
  it('monta a cópia com as chaves da spec, sem o criadoEm, e soma o total', () => {
    const c = montarComprovante(BASE);
    expect(Object.keys(c).sort()).toEqual(CHAVES_DO_COMPROVANTE.filter((k) => k !== 'criadoEm').sort());
    expect(c).toMatchObject({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', codigo: 'REC-20261201-X7K2', status: STATUS_COMPROVANTE.VALIDO,
      aluno: 'Mariana Teste', plano: 'Clube+ Start', totalCentavos: 13390, tituloIds: ['t2'],
      forma: 'Cartão de crédito', vezesCartao: 1, bandeira: 'Visa', data: '2026-12-01',
      recebidoPorId: 'c1', recebidoPorNome: 'Ana Souza', acrescimoDispensado: null, cancelamento: null,
    });
    expect(ITEM).toEqual({ tituloId: 't2', rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 });
  });

  it('a dispensa guarda só o motivo', () => {
    expect(montarComprovante({ ...BASE, dispensaMotivo: ' Primeira vez ' }).acrescimoDispensado).toEqual({ motivo: 'Primeira vez' });
  });

  it('sem plano e sem contrato, os dois ficam null', () => {
    const c = montarComprovante({ ...BASE, contratoId: undefined, plano: '  ' });
    expect(c.contratoId).toBe(null);
    expect(c.plano).toBe(null);
  });

  it('nunca leva CPF, telefone nem endereço', () => {
    const json = JSON.stringify(montarComprovante(BASE));
    expect(json).not.toMatch(/cpf|whatsapp|telefone|endereco|phone/i);
  });
});

describe('comprovanteDoRecebimento (Gerar comprovante)', () => {
  const pago = { ...T2, status: 'pago', recebimento: { valorCentavos: 13080, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-11-25', porId: 'c9', porNome: 'Bia' } };

  it('usa o recebimento gravado e quem recebeu; o recebimento antigo, sem multa, conta zero', () => {
    const c = comprovanteDoRecebimento({ id: ID, tenantId: 'acad', lead: { id: 'l1', name: 'Mariana Teste' }, plano: 'Clube+ Start', titulo: pago });
    expect(c).toMatchObject({
      codigo: 'REC-20261125-X7K2', leadId: 'l1', contratoId: 'k1', aluno: 'Mariana Teste', totalCentavos: 13080,
      forma: 'Pix', recebidoPorId: 'c9', recebidoPorNome: 'Bia', tituloIds: ['t2'], acrescimoDispensado: null,
    });
    expect(c.itens[0]).toMatchObject({ valorCentavos: 13080, multaCentavos: 0, jurosCentavos: 0 });
  });

  it('a dispensa do recebimento vira o motivo, e a multa e os juros entram no total', () => {
    const comDispensa = { ...pago, recebimento: { ...pago.recebimento, multaCentavos: 0, jurosCentavos: 0, acrescimoDispensado: { motivo: 'Primeira vez', multaCentavos: 262, jurosCentavos: 48 } } };
    expect(comprovanteDoRecebimento({ id: ID, tenantId: 'acad', lead: {}, titulo: comDispensa }).acrescimoDispensado).toEqual({ motivo: 'Primeira vez' });
    const comAcrescimo = { ...pago, recebimento: { ...pago.recebimento, multaCentavos: 262, jurosCentavos: 48 } };
    expect(comprovanteDoRecebimento({ id: ID, tenantId: 'acad', lead: {}, titulo: comAcrescimo }).totalCentavos).toBe(13390);
  });
});

describe('textos', () => {
  it('o nome da linha: no contrato o rótulo legível, na avulsa a descrição', () => {
    expect(nomeDoItem({ rotulo: '2 de 10', descricao: null }, true)).toBe('Parcela 2 de 10');
    expect(nomeDoItem({ rotulo: 'Entrada', descricao: 'Matrícula' }, true)).toBe('Entrada');
    expect(nomeDoItem({ rotulo: 'Avulsa', descricao: 'Camiseta' }, false)).toBe('Camiseta');
  });

  it('a forma diz a bandeira e, no crédito, as vezes', () => {
    expect(formaTexto({ forma: 'Cartão de crédito', vezesCartao: 3, bandeira: 'Visa' })).toBe('Cartão de crédito Visa, 3x');
    expect(formaTexto({ forma: 'Cartão de crédito', vezesCartao: null, bandeira: null })).toBe('Cartão de crédito, 1x');
    expect(formaTexto({ forma: 'Cartão de débito', vezesCartao: 1, bandeira: 'Elo' })).toBe('Cartão de débito Elo');
    expect(formaTexto({ forma: 'Pix' })).toBe('Pix');
  });

  it('a mensagem do Enviar', () => {
    const c = { contratoId: 'k1', plano: 'Clube+ Start', totalCentavos: 13390, itens: [ITEM] };
    expect(mensagemDoComprovante({ primeiroNome: 'Mariana', comprovante: c, link: 'L' }))
      .toBe('Olá, Mariana! Recebemos R$ 133,90 da Parcela 2 de 10 do Clube+ Start. Seu comprovante: L');
    expect(mensagemDoComprovante({ primeiroNome: 'Mariana', comprovante: { ...c, itens: [{ ...ITEM, rotulo: 'Restante' }] }, link: 'L' }))
      .toBe('Olá, Mariana! Recebemos R$ 133,90 do Restante do Clube+ Start. Seu comprovante: L');
    expect(mensagemDoComprovante({ primeiroNome: 'Mariana', comprovante: { ...c, itens: [ITEM, ITEM] }, link: 'L' }))
      .toBe('Olá, Mariana! Recebemos R$ 133,90 de 2 parcelas do Clube+ Start. Seu comprovante: L');
    const avulsa = { contratoId: null, plano: null, totalCentavos: 5000, itens: [{ rotulo: 'Avulsa', descricao: 'Camiseta', valorCentavos: 5000 }] };
    expect(mensagemDoComprovante({ primeiroNome: '', comprovante: avulsa, link: 'L' }))
      .toBe('Olá! Recebemos R$ 50,00 referente a Camiseta. Seu comprovante: L');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comprovante.test.js`
Expected: FAIL, o módulo `../financeiro/comprovante.js` não existe.

- [ ] **Step 3: Implemente**

Em `src/lib/firebase.js`, logo depois de `export const TITULOS_PATH = 'stronix_titulos';`, acrescente:

```js
// Os comprovantes do recebimento (Financeiro C, PR 2; spec
// 2026-12-01-financeiro-c, Parte 2): a cópia que não muda de cada Receber.
export const COMPROVANTES_PATH = 'stronix_comprovantes';
```

Crie `src/lib/financeiro/comprovante.js`:

```js
// src/lib/financeiro/comprovante.js
// O comprovante do recebimento (Financeiro C, PR 2; spec
// 2026-12-01-financeiro-c-comprovante-acrescimo-taxa, Parte 2): a cópia que
// não muda, gravada em stronix_comprovantes na mesma transação do Receber, o
// código, o link público e a mensagem do Enviar. Nunca leva CPF, telefone nem
// endereço do aluno. Puro e sem pacote: a gravação, as telas e a api/ leem daqui.
import { STRONILEAD_URL } from '../zapIntegration.js';
import { fmtBRL } from '../format.js';
import { tituloLegivel } from './titulos.js';

export const STATUS_COMPROVANTE = Object.freeze({ VALIDO: 'valido', CANCELADO: 'cancelado' });

// As chaves do documento, na ordem da spec. A regra de stronix_comprovantes
// aceita exatamente estas (comprovantesRules.test.js).
export const CHAVES_DO_COMPROVANTE = Object.freeze([
  'tenantId', 'leadId', 'contratoId', 'codigo', 'status', 'aluno', 'plano', 'itens', 'acrescimoDispensado',
  'totalCentavos', 'forma', 'vezesCartao', 'bandeira', 'data', 'recebidoPorId', 'recebidoPorNome', 'tituloIds',
  'criadoEm', 'cancelamento',
]);

// O id automático do Firestore: 20 letras e números. É a chave do link público.
export const ID_COMPROVANTE_RE = /^[A-Za-z0-9]{20}$/;
// Os tamanhos são os da regra de stronix_comprovantes.
export const NOME_MAX = 120;
export const MOTIVO_MAX = 200;

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const num = (v) => Number(v) || 0;
const corta = (v, max = NOME_MAX) => String(v ?? '').trim().slice(0, max) || null;

// "REC-20261201-X7K2": a data do recebimento e os 4 primeiros caracteres do id.
export const codigoDoComprovante = (data, id) => `REC-${String(data || '').replace(/-/g, '')}-${String(id || '').slice(0, 4).toUpperCase()}`;

// O endereço oficial, igual para todas as academias (ver zapIntegration.js).
export const linkDoComprovante = (tenantId, id) => `${STRONILEAD_URL}/c/${tenantId}/${id}`;

// Uma linha do comprovante: o título lido e o que a distribuição pagou nele.
export const itemDoComprovante = (titulo, { pagoCentavos, multaCentavos = 0, jurosCentavos = 0 }) => ({
  tituloId: titulo.id,
  rotulo: titulo.rotulo ?? null,
  descricao: titulo.descricao ?? null,
  vencimento: titulo.vencimento ?? null,
  valorCentavos: num(pagoCentavos),
  multaCentavos: num(multaCentavos),
  jurosCentavos: num(jurosCentavos),
});

export const totalDosItens = (itens) => (itens || []).reduce((s, i) => s + num(i.valorCentavos) + num(i.multaCentavos) + num(i.jurosCentavos), 0);

// O documento, sem o criadoEm: a hora do servidor fica com quem grava.
export function montarComprovante({
  id, tenantId, leadId, contratoId = null, aluno, plano = null, itens, forma, vezesCartao = null, bandeira = null, data,
  recebidoPorId = null, recebidoPorNome = null, dispensaMotivo = null,
}) {
  return {
    tenantId,
    leadId,
    contratoId: contratoId ?? null,
    codigo: codigoDoComprovante(data, id),
    status: STATUS_COMPROVANTE.VALIDO,
    aluno: corta(aluno) ?? '',
    plano: corta(plano),
    itens,
    acrescimoDispensado: corta(dispensaMotivo, MOTIVO_MAX) ? { motivo: corta(dispensaMotivo, MOTIVO_MAX) } : null,
    totalCentavos: totalDosItens(itens),
    forma,
    vezesCartao: vezesCartao ?? null,
    bandeira: bandeira ?? null,
    data,
    recebidoPorId: recebidoPorId ?? null,
    recebidoPorNome: recebidoPorNome ?? null,
    tituloIds: itens.map((i) => i.tituloId),
    cancelamento: null,
  };
}

// O "Gerar comprovante" de um recebimento feito antes do comprovante: um título
// só, com os dados do recebimento gravado. "Recebido por" é quem está no
// recebimento, e não quem gera.
export function comprovanteDoRecebimento({ id, tenantId, lead, plano = null, titulo }) {
  const r = titulo.recebimento || {};
  return montarComprovante({
    id,
    tenantId,
    leadId: titulo.leadId,
    contratoId: titulo.contratoId ?? null,
    aluno: lead?.name,
    plano,
    itens: [itemDoComprovante(titulo, { pagoCentavos: r.valorCentavos, multaCentavos: r.multaCentavos, jurosCentavos: r.jurosCentavos })],
    forma: r.forma,
    vezesCartao: r.vezesCartao,
    bandeira: r.bandeira,
    data: r.data,
    recebidoPorId: r.porId,
    recebidoPorNome: r.porNome,
    dispensaMotivo: r.acrescimoDispensado?.motivo || null,
  });
}

// O nome da linha: no contrato, "Parcela 2 de 10"; na avulsa, a descrição.
export const nomeDoItem = (item, comContrato) => (comContrato ? tituloLegivel(item.rotulo) : item.descricao || tituloLegivel(item.rotulo));

// "Cartão de crédito Visa, 3x", "Cartão de débito Elo", "Pix".
export function formaTexto({ forma, vezesCartao, bandeira }) {
  const marca = bandeira ? ` ${bandeira}` : '';
  if (forma === 'Cartão de crédito') return `${forma}${marca}, ${vezesCartao || 1}x`;
  return `${forma || 'Não informada'}${marca}`;
}

// O texto curto do Enviar. Pelo navegador, o WhatsApp e o /chamar só levam
// texto, então o aluno recebe o link.
export function mensagemDoComprovante({ primeiroNome, comprovante, link }) {
  const itens = comprovante.itens || [];
  const comContrato = Boolean(comprovante.contratoId);
  const primeiro = itens[0] || {};
  let oQue;
  if (itens.length > 1) oQue = `de ${itens.length} parcelas`;
  else if (!comContrato) oQue = `referente a ${nomeDoItem(primeiro, false)}`;
  else oQue = `${primeiro.rotulo === 'Restante' ? 'do' : 'da'} ${nomeDoItem(primeiro, true)}`;
  const doPlano = comContrato && comprovante.plano ? ` do ${comprovante.plano}` : '';
  const ola = primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!';
  return `${ola} Recebemos ${brl(comprovante.totalCentavos)} ${oQue}${doPlano}. Seu comprovante: ${link}`;
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comprovante.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/comprovante.js src/lib/firebase.js src/lib/__tests__/comprovante.test.js
git commit -m "feat: cópia, código, link e mensagem do comprovante do recebimento

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: o Receber grava o comprovante na mesma transação

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js` (imports e `receberTitulos`, já com as mudanças do plano 1)
- Test: `src/lib/__tests__/titulosWrites.test.js`, `src/lib/__tests__/titulosRules.test.js` (só o dublê)

- [ ] **Step 1: Ajuste os dublês e escreva o teste**

Em `src/lib/__tests__/titulosWrites.test.js`:

1. No `vi.mock('../firebase.js', ...)`, acrescente `COMPROVANTES_PATH: 'stronix_comprovantes',` logo depois de `TITULOS_PATH: 'stronix_titulos',`. Sem isso o Vitest recusa a leitura do nome que o mock não tem.
2. No `getDocs` do dublê, troque `q.condicoes.every((c) => d[c.campo] === c.valor)` por:

```js
q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor))
```

3. Logo depois da linha ``const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;``, acrescente:

```js
const C = (id) => `artifacts/acad/public/data/stronix_comprovantes/${id}`;
```

4. Acrescente, logo antes de `describe('desfazerRecebimento', () => {`:

```js
describe('receberTitulos cria o comprovante (Financeiro C, PR 2)', () => {
  it('grava o comprovante na mesma transação e devolve a cópia com o id', async () => {
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900), plano: 'Clube+ Flow' });
    // novo1 é a interação; novo2, o comprovante, criado por último.
    expect(m.store.get(C('novo2'))).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', codigo: 'REC-20260905-NOVO', status: 'valido',
      aluno: 'Mariana Souza', plano: 'Clube+ Flow',
      itens: [{ tituloId: 't1', rotulo: 'Entrada', descricao: null, vencimento: '2026-09-05', valorCentavos: 24900, multaCentavos: 0, jurosCentavos: 0 }],
      acrescimoDispensado: null, totalCentavos: 24900, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-09-05',
      recebidoPorId: 'c1', recebidoPorNome: 'Bia', tituloIds: ['t1'], criadoEm: 'SERVIDOR', cancelamento: null,
    });
    expect(r.comprovante).toMatchObject({ id: 'novo2', codigo: 'REC-20260905-NOVO', totalCentavos: 24900 });
    expect('criadoEm' in r.comprovante).toBe(false);
    expect(escritasEm('stronix_comprovantes')).toHaveLength(1);
  });

  it('no parcial, a linha é o que foi pago, e o comprovante vem depois do restante', async () => {
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(15000) });
    // novo1 é o restante; novo2, a interação; novo3, o comprovante.
    expect(r.comprovante.id).toBe('novo3');
    expect(m.store.get(C('novo3'))).toMatchObject({ totalCentavos: 15000, plano: null, itens: [expect.objectContaining({ tituloId: 't1', valorCentavos: 15000 })] });
  });

  it('vários títulos viram um comprovante só, na ordem do pagamento', async () => {
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10', ordem: 1, vencimento: '2026-10-05' });
    const r = await receberTitulos({ db: {}, lead, appUser, titulos: [{ id: 't1' }, { id: 't2' }], recebimento: pix(49800), plano: 'Clube+ Flow' });
    expect(r.comprovante).toMatchObject({ tituloIds: ['t1', 't2'], totalCentavos: 49800 });
    expect(r.comprovante.itens.map((i) => i.rotulo)).toEqual(['Entrada', '1 de 10']);
    expect(escritasEm('stronix_comprovantes')).toHaveLength(1);
  });

  it('com multa e juros, a linha guarda o acréscimo e o total soma tudo; a dispensa guarda o motivo', async () => {
    // t1 vence em 05/09; hoje é 15/09: 10 dias. Multa R$ 4,98 e juros R$ 0,83 (plano 1).
    const AGORA = new Date(Date.UTC(2026, 8, 15, 15));
    const CFG = { multaPercent: 2, jurosMesPercent: 1, toleranciaDias: 0 };
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, config: CFG, agora: AGORA, recebimento: pix(25481) });
    expect(r.comprovante.itens[0]).toMatchObject({ valorCentavos: 24900, multaCentavos: 498, jurosCentavos: 83 });
    expect(r.comprovante).toMatchObject({ totalCentavos: 25481, acrescimoDispensado: null });
    m.store.set(T('t3'), { ...entrada });
    const d = await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't3' }, config: CFG, agora: AGORA, cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', recebimento: pix(24900),
    });
    expect(d.comprovante).toMatchObject({ totalCentavos: 24900, acrescimoDispensado: { motivo: 'Primeira vez' } });
    expect(d.comprovante.itens[0]).toMatchObject({ multaCentavos: 0, jurosCentavos: 0 });
  });

  it('a avulsa vai sem contrato', async () => {
    m.store.set(T('a1'), { ...entrada, contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', ordem: 1 });
    const r = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: pix(24900) });
    expect(r.comprovante).toMatchObject({ contratoId: null, plano: null });
    expect(r.comprovante.itens[0]).toMatchObject({ rotulo: 'Avulsa', descricao: 'Camiseta' });
  });

  it('recusado, não grava comprovante', async () => {
    await expect(receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(30000) })).rejects.toMatchObject({ code: 'valor' });
    expect(escritasEm('stronix_comprovantes')).toHaveLength(0);
  });
});
```

Em `src/lib/__tests__/titulosRules.test.js`, faça as duas mudanças de dublê do item 1 e do item 2 acima (o `COMPROVANTES_PATH` no `vi.mock('../firebase.js', ...)` e o `array-contains` no `getDocs`). Nenhum teste desse arquivo muda.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: FAIL nos testes novos (`r` é `undefined` e não há escrita em `stronix_comprovantes`).

- [ ] **Step 3: Implemente** em `src/lib/financeiro/titulosWrites.js`

1. Troque a linha de import do `../firebase.js`:

```js
import { appId, INTERACTIONS_PATH, TITULOS_PATH } from '../firebase.js';
```

por:

```js
import { appId, COMPROVANTES_PATH, INTERACTIONS_PATH, TITULOS_PATH } from '../firebase.js';
import { itemDoComprovante, montarComprovante } from './comprovante.js';
```

2. No comentário do `receberTitulos`, logo depois da linha ``// parcela com acréscimo grava zero e a dispensa, com `motivoDispensa`.`` (do plano 1), acrescente:

```js
// O comprovante (Financeiro C, PR 2) nasce no fim da mesma transação, com uma
// linha por título pago, e volta em `{ comprovante }`, com o id junto. `plano`
// é o nome do plano do contrato, que quem chama já tem.
```

3. Troque a assinatura (a linha que o plano 1 deixou):

```js
export async function receberTitulos({ db, lead, appUser, titulos, recebimento, config = null, cobrarAcrescimo = true, motivoDispensa = '', agora = new Date() }) {
```

por:

```js
export async function receberTitulos({ db, lead, appUser, titulos, recebimento, config = null, cobrarAcrescimo = true, motivoDispensa = '', agora = new Date(), plano = null }) {
```

4. Logo depois da linha ``if (motivo.length > MOTIVO_DISPENSA_MAX) throw recusa('invalido', `O motivo vai até ${MOTIVO_DISPENSA_MAX} caracteres.`);`` (do plano 1), acrescente:

```js
  // Fora da transação, porque o dublê de runTransaction dos testes não devolve o retorno.
  let comprovante = null;
```

5. Logo antes de `    for (const linha of linhas) {` (dentro do `runTransaction` do `receberTitulos`), acrescente:

```js
    const itens = [];
    let dispensou = false;
    let primeiro = null;
```

6. Logo depois do bloco do plano 1 que termina em:

```js
        ? { motivo, multaCentavos: seria.multaCentavos, jurosCentavos: seria.jurosCentavos }
        : null;
```

acrescente:

```js
      if (dispensado) dispensou = true;
      if (!primeiro) primeiro = atual;
```

7. Troque o fim do `receberTitulos` (o fechamento da interação, do `for`, da transação e da função, seguido do comentário do `receberTitulo`):

```js
        }),
      }));
    }
  });
}

// Um título só é o caso de uma lista de um.
```

por:

```js
        }),
      }));
      itens.push(itemDoComprovante(atual, linha));
    }
    // O comprovante é o último documento criado, para não mudar os ids do
    // restante e das interações. O id é a chave do link público.
    const ref = doc(colecao(db, COMPROVANTES_PATH));
    const dados = montarComprovante({
      id: ref.id,
      tenantId: appId,
      leadId: primeiro.leadId,
      contratoId: primeiro.contratoId ?? null,
      aluno: lead?.name,
      plano,
      itens,
      forma: comum.forma,
      vezesCartao: comum.vezesCartao,
      bandeira: comum.bandeira,
      data: comum.data,
      recebidoPorId: comum.porId,
      recebidoPorNome: comum.porNome,
      dispensaMotivo: dispensou ? motivo : null,
    });
    tx.set(ref, { ...dados, criadoEm: serverTimestamp() });
    comprovante = { id: ref.id, ...dados };
  });
  return { comprovante };
}

// Um título só é o caso de uma lista de um.
```

Confira com `grep -n "itens.push" src/lib/financeiro/titulosWrites.js` que a linha nova ficou dentro do `for (const linha of linhas)` do `receberTitulos`, depois do `tx.set(...interacao...)`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js`
Expected: PASS, inclusive os testes de antes (os ids do restante e das interações não mudam).

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/titulosWrites.js src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js
git commit -m "feat: o Receber grava o comprovante na mesma transação

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: o Desfazer recebimento cancela o comprovante

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js` (`desfazerRecebimento` e uma função nova perto do `cancelamentoDoTitulo`)
- Test: `src/lib/__tests__/titulosWrites.test.js`

- [ ] **Step 1: Escreva o teste**

Em `src/lib/__tests__/titulosWrites.test.js`, dentro do `describe('desfazerRecebimento', () => {`, logo depois do primeiro teste (`'volta o título a aberto, guarda o estorno e cancela o restante em aberto'`), acrescente:

```js
  it('cancela o comprovante válido do título, no mesmo lote (Financeiro C, PR 2)', async () => {
    const { comprovante } = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'lançado no aluno errado' });
    expect(m.store.get(C(comprovante.id))).toMatchObject({
      status: 'cancelado', cancelamento: { motivo: 'lançado no aluno errado', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' },
    });
    const [w] = escritasEm('stronix_comprovantes');
    expect(Object.keys(w.data).sort()).toEqual(['cancelamento', 'status']);
  });

  it('o comprovante já cancelado fica como está, e o recebimento sem comprovante desfaz como antes', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', data: '2026-09-05', restanteId: null } });
    m.store.set(C('velho'), { status: 'cancelado', tituloIds: ['t1'], cancelamento: { motivo: 'x' } });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    expect(escritasEm('stronix_comprovantes')).toHaveLength(0);
    expect(m.store.get(T('t1')).status).toBe('aberto');
  });

  it('o motivo do cancelamento do comprovante vai até 200 caracteres', async () => {
    const { comprovante } = await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'x'.repeat(300) });
    expect(m.store.get(C(comprovante.id)).cancelamento.motivo).toHaveLength(200);
  });
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: FAIL (o comprovante continua `valido`).

- [ ] **Step 3: Implemente** em `src/lib/financeiro/titulosWrites.js`

1. Logo depois do bloco `export const cancelamentoDoTitulo = ...;` (que termina em `});`), acrescente:

```js
// O cancelamento do comprovante (Financeiro C, PR 2), junto com o Desfazer
// recebimento, que é só do gestor. A regra de stronix_comprovantes aceita só
// estas duas chaves, de valido para cancelado.
const comprovanteRef = (db, id) => doc(db, 'artifacts', appId, 'public', 'data', COMPROVANTES_PATH, id);
const cancelamentoDoComprovante = ({ motivo, appUser }) => ({
  status: 'cancelado',
  cancelamento: { motivo: String(motivo ?? '').trim().slice(0, 200), porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: serverTimestamp() },
});
```

2. No `desfazerRecebimento`, troque:

```js
export async function desfazerRecebimento({ db, lead, appUser, titulo, motivo }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
```

por:

```js
export async function desfazerRecebimento({ db, lead, appUser, titulo, motivo }) {
  const ref = tituloRef(db, titulo.id);
  // O comprovante do recebimento vira cancelado no mesmo lote. A busca fica
  // fora, porque transação no navegador não faz consulta; lá dentro ele é
  // relido e só muda se ainda for válido. O de vários títulos é cancelado
  // inteiro: deixou de dizer a verdade.
  const achados = await getDocs(query(colecao(db, COMPROVANTES_PATH), where('tituloIds', 'array-contains', titulo.id)));
  const comprovanteRefs = achados.docs.map((d) => comprovanteRef(db, d.id));
  await runTransaction(db, async (tx) => {
```

3. Logo depois da linha `if (restante?.status === STATUS_TITULO.PAGO) throw recusa('restante-pago', 'Desfaça antes o recebimento do restante.');`, acrescente (as leituras vêm antes de qualquer escrita, como a transação exige):

```js
    const validos = [];
    for (const cref of comprovanteRefs) {
      const s = await tx.get(cref);
      if (s.exists() && s.data().status === 'valido') validos.push(cref);
    }
```

4. Logo depois do bloco:

```js
    if (restante?.status === STATUS_TITULO.ABERTO) {
      tx.update(restanteRef, cancelamentoDoTitulo({ motivo: MOTIVO_RECEBIMENTO_DESFEITO, appUser }));
    }
```

acrescente:

```js
    for (const cref of validos) tx.update(cref, cancelamentoDoComprovante({ motivo, appUser }));
```

O `getDocs`, o `query` e o `where` já estão no import de `firebase/firestore` deste arquivo (são do `proximaOrdem`); confira com `grep -n "^import" src/lib/financeiro/titulosWrites.js`.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js src/lib/__tests__/titulosRules.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/titulosWrites.js src/lib/__tests__/titulosWrites.test.js
git commit -m "feat: o Desfazer recebimento cancela o comprovante

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: a busca do comprovante e o "Gerar comprovante"

**Files:**
- Create: `src/lib/financeiro/comprovantesWrites.js`
- Test: `src/lib/__tests__/comprovantesWrites.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/comprovantesWrites.test.js
// A busca do comprovante de um título e o "Gerar comprovante" de um
// recebimento feito antes do comprovante (Financeiro C, PR 2), contra um
// Firestore falso em memória.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], seq: 0 }));

vi.mock('../firebase.js', () => ({ appId: 'acad', TITULOS_PATH: 'stronix_titulos', COMPROVANTES_PATH: 'stronix_comprovantes' }));
vi.mock('firebase/firestore', () => ({
  collection: (_db, ...p) => ({ path: p.join('/') }),
  doc: (parent, ...p) => {
    if (p.length === 0) { m.seq += 1; return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` }; }
    return { id: p[p.length - 1], path: p.join('/') };
  },
  serverTimestamp: () => 'SERVIDOR',
  query: (col, ...condicoes) => ({ col, condicoes }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDocs: async (q) => {
    const prefixo = `${q.col.path}/`;
    const docs = [...m.store.entries()]
      .filter(([p, d]) => p.startsWith(prefixo) && !p.slice(prefixo.length).includes('/')
        && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
      .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
    return { docs };
  },
  runTransaction: async (_db, fn) => {
    const pend = [];
    await fn({
      get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
      set: (ref, data) => { pend.push({ path: ref.path, data }); },
    });
    pend.forEach((w) => { m.writes.push(w); m.store.set(w.path, w.data); });
  },
}));

const { buscarComprovanteDoTitulo, gerarComprovante } = await import('../financeiro/comprovantesWrites.js');

const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
const C = (id) => `artifacts/acad/public/data/stronix_comprovantes/${id}`;
const lead = { id: 'l1', name: 'Mariana Souza' };
const recebimento = { valorCentavos: 13080, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-11-25', porId: 'c9', porNome: 'Bia', registradoEm: 'TS', restanteId: null };
const pago = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: '2 de 10', ordem: 2, valorCentavos: 13080, vencimento: '2026-11-20', status: 'pago', recebimento };

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.seq = 0; });

describe('gerarComprovante', () => {
  it('grava a cópia do recebimento antigo e a devolve com o id', async () => {
    m.store.set(T('t2'), pago);
    const c = await gerarComprovante({ db: {}, lead, titulo: { id: 't2' }, plano: 'Clube+ Start' });
    expect(c).toMatchObject({
      id: 'novo1', codigo: 'REC-20261125-NOVO', leadId: 'l1', contratoId: 'k1', plano: 'Clube+ Start', aluno: 'Mariana Souza',
      recebidoPorId: 'c9', recebidoPorNome: 'Bia', tituloIds: ['t2'], totalCentavos: 13080, status: 'valido',
    });
    expect(m.store.get(C('novo1'))).toMatchObject({ status: 'valido', criadoEm: 'SERVIDOR', cancelamento: null });
    expect('id' in m.store.get(C('novo1'))).toBe(false);
  });

  it('recusa o título que não está pago, sem gravar', async () => {
    m.store.set(T('t2'), { ...pago, status: 'aberto', recebimento: undefined });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'nao-pago' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o título de outro cliente', async () => {
    m.store.set(T('t2'), { ...pago, leadId: 'l2' });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'outro-lead' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o recebimento sem forma ou sem data', async () => {
    m.store.set(T('t2'), { ...pago, recebimento: { ...recebimento, data: undefined } });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'invalido', message: 'Esse recebimento não tem os dados do comprovante.' });
    m.store.set(T('t2'), { ...pago, recebimento: { ...recebimento, forma: null } });
    await expect(gerarComprovante({ db: {}, lead, titulo: { id: 't2' } })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('buscarComprovanteDoTitulo', () => {
  it('devolve o válido com o id e ignora o cancelado', async () => {
    m.store.set(C('a'), { status: 'cancelado', tituloIds: ['t2'] });
    m.store.set(C('b'), { status: 'valido', tituloIds: ['t1', 't2'], codigo: 'REC-X' });
    expect(await buscarComprovanteDoTitulo({ db: {}, tituloId: 't2' })).toEqual({ id: 'b', status: 'valido', tituloIds: ['t1', 't2'], codigo: 'REC-X' });
  });

  it('sem comprovante válido, null', async () => {
    m.store.set(C('a'), { status: 'cancelado', tituloIds: ['t2'] });
    expect(await buscarComprovanteDoTitulo({ db: {}, tituloId: 't2' })).toBe(null);
    expect(await buscarComprovanteDoTitulo({ db: {}, tituloId: 't9' })).toBe(null);
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comprovantesWrites.test.js`
Expected: FAIL, o módulo `../financeiro/comprovantesWrites.js` não existe.

- [ ] **Step 3: Implemente**

```js
// src/lib/financeiro/comprovantesWrites.js
// A busca do comprovante de um título e o "Gerar comprovante" de um
// recebimento feito antes do comprovante (Financeiro C, PR 2; spec
// 2026-12-01-financeiro-c, Parte 2). A gravação do comprovante no Receber e o
// cancelamento no Desfazer moram no titulosWrites.js, porque são da mesma
// transação do título. As chaves são as que a regra de stronix_comprovantes
// aceita (comprovantesRules.test.js).
import { collection, doc, getDocs, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { appId, COMPROVANTES_PATH, TITULOS_PATH } from '../firebase.js';
import { comprovanteDoRecebimento, STATUS_COMPROVANTE } from './comprovante.js';
import { STATUS_TITULO } from './titulos.js';

const colecao = (db) => collection(db, 'artifacts', appId, 'public', 'data', COMPROVANTES_PATH);
const recusa = (code, message) => Object.assign(new Error(message), { code });
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

// O comprovante válido do título, com o id, ou null. É um array-contains num
// campo só, que o índice automático do Firestore cobre.
export async function buscarComprovanteDoTitulo({ db, tituloId }) {
  const snap = await getDocs(query(colecao(db), where('tituloIds', 'array-contains', tituloId)));
  const validos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.status === STATUS_COMPROVANTE.VALIDO);
  return validos[0] ?? null;
}

// Cria o comprovante de um título já pago, com os dados do recebimento gravado,
// e o devolve com o id. A transação relê o título: pago, do mesmo cliente e
// com a forma e a data do recebimento.
export async function gerarComprovante({ db, lead, titulo, plano = null }) {
  const tituloRef = doc(db, 'artifacts', appId, 'public', 'data', TITULOS_PATH, titulo.id);
  let comprovante = null;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(tituloRef);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.PAGO || !atual.recebimento) throw recusa('nao-pago', 'Essa parcela não está mais paga.');
    if (lead?.id && atual.leadId !== lead.id) throw recusa('outro-lead', 'Essa parcela é de outro cliente.');
    if (!atual.recebimento.forma || !ISO_RE.test(atual.recebimento.data || '')) throw recusa('invalido', 'Esse recebimento não tem os dados do comprovante.');
    const ref = doc(colecao(db));
    const dados = comprovanteDoRecebimento({ id: ref.id, tenantId: appId, lead, plano, titulo: { id: titulo.id, ...atual } });
    tx.set(ref, { ...dados, criadoEm: serverTimestamp() });
    comprovante = { id: ref.id, ...dados };
  });
  return comprovante;
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comprovantesWrites.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/financeiro/comprovantesWrites.js src/lib/__tests__/comprovantesWrites.test.js
git commit -m "feat: busca do comprovante e Gerar comprovante do recebimento antigo

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: a regra de `stronix_comprovantes`

**Files:**
- Modify: `firestore.rules` (bloco novo logo depois do bloco de `stronix_titulos`)
- Test: `src/lib/__tests__/comprovantesRules.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/comprovantesRules.test.js
// Os comprovantes do recebimento (stronix_comprovantes) moram no
// firestore.rules, que o Johnny publica à mão no console (spec
// 2026-12-01-financeiro-c, Parte 2). No molde do titulosRules.test.js, este
// teste lê o texto da regra e cobra que as chaves que o Receber e o "Gerar
// comprovante" gravam são as que a regra aceita, que o Desfazer grava só o
// status e o cancelamento, e quem pode cada coisa. Mudou a gravação, o teste
// quebra até a regra acompanhar. Aí é mudar a regra, publicar no console e só
// depois fazer o merge.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const m = vi.hoisted(() => ({ store: new Map(), writes: [], seq: 0 }));

vi.mock('../firebase.js', () => ({
  appId: 'acad',
  LEADS_PATH: 'stronix_leads',
  INTERACTIONS_PATH: 'stronix_interactions',
  CONTRACTS_PATH: 'stronix_contratos',
  TITULOS_PATH: 'stronix_titulos',
  COMPROVANTES_PATH: 'stronix_comprovantes',
}));
vi.mock('../aulasWrites.js', () => ({ markConvertingAula: vi.fn(async () => {}) }));
vi.mock('firebase/firestore', () => {
  const aplicar = (w) => {
    m.writes.push(w);
    if (w.op === 'update') {
      const atual = { ...(m.store.get(w.path) || {}) };
      for (const [k, v] of Object.entries(w.data)) { if (v === 'APAGAR') delete atual[k]; else atual[k] = v; }
      m.store.set(w.path, atual);
    } else m.store.set(w.path, w.data);
  };
  return {
    collection: (_db, ...p) => ({ path: p.join('/') }),
    doc: (parent, ...p) => {
      if (p.length === 0) { m.seq += 1; return { id: `novo${m.seq}`, path: `${parent.path}/novo${m.seq}` }; }
      return { id: p[p.length - 1], path: p.join('/') };
    },
    serverTimestamp: () => 'SERVIDOR',
    deleteField: () => 'APAGAR',
    increment: (n) => ({ increment: n }),
    query: (col, ...condicoes) => ({ col, condicoes }),
    where: (campo, op, valor) => ({ campo, op, valor }),
    getDocs: async (q) => {
      const prefixo = `${q.col.path}/`;
      const docs = [...m.store.entries()]
        .filter(([p, d]) => p.startsWith(prefixo) && !p.slice(prefixo.length).includes('/')
          && q.condicoes.every((c) => (c.op === 'array-contains' ? (d[c.campo] || []).includes(c.valor) : d[c.campo] === c.valor)))
        .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
      return { docs };
    },
    runTransaction: async (_db, fn) => {
      const pend = [];
      await fn({
        get: async (ref) => ({ exists: () => m.store.has(ref.path), data: () => m.store.get(ref.path) }),
        update: (ref, data) => { pend.push({ op: 'update', path: ref.path, data }); },
        set: (ref, data) => { pend.push({ op: 'set', path: ref.path, data }); },
      });
      pend.forEach(aplicar);
    },
    writeBatch: () => {
      const pend = [];
      return {
        set: (ref, data) => { pend.push({ op: 'set', path: ref.path, data }); },
        update: (ref, data) => { pend.push({ op: 'update', path: ref.path, data }); },
        commit: async () => { pend.forEach(aplicar); },
      };
    },
  };
});

const { receberTitulo, desfazerRecebimento } = await import('../financeiro/titulosWrites.js');
const { gerarComprovante } = await import('../financeiro/comprovantesWrites.js');
const { CHAVES_DO_COMPROVANTE } = await import('../financeiro/comprovante.js');

const RULES = readFileSync(fileURLToPath(new URL('../../../firestore.rules', import.meta.url)), 'utf8');
const bloco = (() => {
  const i = RULES.indexOf('match /artifacts/{appId}/public/data/stronix_comprovantes/{id}');
  expect(i).toBeGreaterThan(-1);
  return RULES.slice(i, RULES.indexOf('\n    }\n', i));
})();
const lista = (nome) => {
  const r = new RegExp(`request\\.resource\\.data\\.keys\\(\\)\\.${nome}\\(\\[([^\\]]*)\\]\\)`);
  const achado = bloco.match(r);
  expect(achado, nome).toBeTruthy();
  return achado[1].split(',').map((s) => s.trim().replace(/'/g, ''));
};
const regraDe = (acao) => {
  const r = new RegExp(`allow ${acao}: if ([\\s\\S]*?);\\n`);
  return bloco.match(r)?.[1] ?? '';
};
const funcao = (nome) => {
  const r = new RegExp(`function ${nome}\\(\\) \\{\\s*return ([\\s\\S]*?);\\n\\s*\\}`);
  const achado = bloco.match(r);
  expect(achado, nome).toBeTruthy();
  return achado[1];
};
const chavesDe = (trecho, metodo) => {
  const r = new RegExp(`\\.keys\\(\\)\\.${metodo}\\(\\[([^\\]]*)\\]\\)`);
  const achado = trecho.match(r);
  expect(achado, metodo).toBeTruthy();
  return achado[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
};
const afetadas = (trecho) => {
  const achado = trecho.match(/affectedKeys\(\)\.hasOnly\(\[([^\]]*)\]\)/);
  expect(achado).toBeTruthy();
  return achado[1].split(',').map((x) => x.trim().replace(/'/g, '')).sort();
};

const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
const appUser = { id: 'c1', name: 'Bia', authUid: 'u1' };
const lead = { id: 'l1', name: 'Mariana Souza', consultantId: 'c1', consultantName: 'Bia', consultantAuthUid: 'u1' };
const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
const pix = (valorCentavos) => ({ valorCentavos, forma: 'Pix', vezesCartao: null, data: '2026-09-05', vencimentoRestante: '2026-09-05' });
const comprovantes = () => m.writes.filter((w) => w.path.startsWith('artifacts/acad/public/data/stronix_comprovantes/'));

beforeEach(() => { m.store.clear(); m.writes.length = 0; m.seq = 0; m.store.set(T('t1'), { ...entrada }); });

describe('regra de stronix_comprovantes', () => {
  it('o hasOnly e o hasAll são a mesma lista, e são as chaves que o Receber grava', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900), plano: 'Clube+ Flow' });
    const [w] = comprovantes();
    expect(w.op).toBe('set');
    const so = lista('hasOnly');
    expect(new Set(so).size).toBe(so.length);
    expect([...so].sort()).toEqual([...lista('hasAll')].sort());
    expect(Object.keys(w.data).sort()).toEqual([...so].sort());
    expect([...so].sort()).toEqual([...CHAVES_DO_COMPROVANTE].sort());
    expect(w.data).toMatchObject({ tenantId: 'acad', status: 'valido', cancelamento: null, criadoEm: 'SERVIDOR' });
    expect(w.data.codigo).toMatch(/^REC-[0-9]{8}-[A-Z0-9]{4}$/);
  });

  it('o "Gerar comprovante" grava as mesmas chaves', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago', recebimento: { valorCentavos: 24900, forma: 'Pix', vezesCartao: null, bandeira: null, data: '2026-09-05', porId: 'c1', porNome: 'Bia', restanteId: null } });
    await gerarComprovante({ db: {}, lead, titulo: { id: 't1' } });
    const [w] = comprovantes();
    expect(Object.keys(w.data).sort()).toEqual([...lista('hasOnly')].sort());
  });

  it('a criação confere o que o app sempre grava e o primeiro título pago do mesmo lead', () => {
    const r = regraDe('create');
    for (const trecho of [
      "hasModule(appId, 'faltosos')",
      '!isProfessor(appId)',
      'request.resource.data.tenantId == appId',
      "request.resource.data.status == 'valido'",
      'request.resource.data.cancelamento == null',
      'request.resource.data.criadoEm == request.time',
      "request.resource.data.codigo.matches('REC-[0-9]{8}-[A-Z0-9]{4}')",
      'request.resource.data.tituloIds.size() == request.resource.data.itens.size()',
      'request.resource.data.totalCentavos > 0',
      "request.resource.data.forma in ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']",
      'primeiroTituloPago()',
    ]) expect(r, trecho).toContain(trecho);
    for (const trecho of [
      'stronix_titulos/$(request.resource.data.tituloIds[0])',
      "t.status == 'pago'",
      't.leadId == request.resource.data.leadId',
      "t.get('contratoId', null) == request.resource.data.contratoId",
    ]) expect(bloco, trecho).toContain(trecho);
  });

  it('a dispensa guarda só o motivo, e a regra confere', async () => {
    await receberTitulo({
      db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900),
      config: { multaPercent: 2, jurosMesPercent: 1 }, cobrarAcrescimo: false, motivoDispensa: 'Primeira vez', agora: new Date(Date.UTC(2026, 8, 15, 15)),
    });
    const [w] = comprovantes();
    expect(Object.keys(w.data.acrescimoDispensado)).toEqual(['motivo']);
    expect(regraDe('create')).toContain("request.resource.data.acrescimoDispensado.keys().hasOnly(['motivo'])");
    expect(regraDe('create')).toContain('request.resource.data.acrescimoDispensado.motivo.size() <= 200');
  });

  it('o Desfazer grava só o status e o cancelamento, e só o gestor', async () => {
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 't1' }, recebimento: pix(24900) });
    m.writes.length = 0;
    await desfazerRecebimento({ db: {}, lead, appUser, titulo: { id: 't1' }, motivo: 'engano' });
    const [w] = comprovantes();
    expect(w.op).toBe('update');
    const corpo = funcao('comprovanteCancelado');
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    expect(Object.keys(w.data.cancelamento).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    for (const trecho of [
      "resource.data.status == 'valido'",
      "request.resource.data.status == 'cancelado'",
      'request.resource.data.cancelamento.em == request.time',
      'request.resource.data.cancelamento.motivo.size() <= 200',
    ]) expect(corpo, trecho).toContain(trecho);
    expect(regraDe('update')).toContain('isAdmin(appId)');
    expect(regraDe('update')).toContain('comprovanteCancelado()');
  });

  it('a leitura pede o módulo e barra o professor, e ninguém apaga', () => {
    const r = regraDe('read');
    expect(r).toContain("hasModule(appId, 'faltosos')");
    expect(r).toContain('!isProfessor(appId)');
    expect(bloco).toContain('allow delete: if false;');
  });

  it('o comprovante gravado não leva o CPF nem o telefone de ninguém', async () => {
    await receberTitulo({
      db: {}, lead: { ...lead, cpfDigits: '52998224725', whatsapp: '51999990001' }, appUser, titulo: { id: 't1' },
      recebimento: { ...pix(24900), forma: 'Cartão de crédito', bandeira: 'Visa', vezesCartao: 1, titularNome: 'Outra Pessoa', titularCpf: '52998224725' },
    });
    const json = JSON.stringify(comprovantes()[0].data);
    expect(json).not.toContain('52998224725');
    expect(json).not.toContain('51999990001');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comprovantesRules.test.js`
Expected: FAIL (`bloco` não acha o `match` de `stronix_comprovantes`).

- [ ] **Step 3: Implemente a regra** em `firestore.rules`

Logo depois do fim do bloco de `stronix_titulos`, isto é, logo depois de:

```
          || (tituloCancelado()
            && request.resource.data.cancelamento.motivo == 'Contrato cancelado'
            && contratoCancelado()));
      allow delete: if false;
    }
```

e antes da linha em branco que precede `    // Histórico de aulas experimentais (stronix_aulas). Leitura por membro do`, acrescente:

```

    // Comprovantes do recebimento (Financeiro C, PR 2; spec
    // docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md,
    // Parte 2), só com o Stronix 2.0. Lê quem é da academia, menos o professor.
    // Cria quem vende, no lote do Receber ou no "Gerar comprovante" de um
    // recebimento antigo, com exatamente as chaves que o app grava
    // (src/lib/__tests__/comprovantesRules.test.js): o primeiro título da lista
    // termina o lote pago, do mesmo lead e do mesmo contrato. A regra não refaz
    // a soma (risco aceito na spec). Só o gestor cancela, junto com o Desfazer
    // recebimento, e ninguém apaga. A página pública lê pelo Admin SDK
    // (api/_comprovantePublico.js), sem passar por aqui.
    match /artifacts/{appId}/public/data/stronix_comprovantes/{id} {
      function primeiroTituloPago() {
        let t = getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_titulos/$(request.resource.data.tituloIds[0])).data;
        return t.status == 'pago'
          && t.leadId == request.resource.data.leadId
          && t.get('contratoId', null) == request.resource.data.contratoId;
      }
      // De valido para cancelado, com o motivo, pelo Desfazer recebimento.
      function comprovanteCancelado() {
        return resource.data.status == 'valido'
          && request.resource.data.status == 'cancelado'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'cancelamento'])
          && request.resource.data.cancelamento.keys().hasOnly(['motivo', 'porId', 'porNome', 'em'])
          && request.resource.data.cancelamento.keys().hasAll(['motivo', 'porId', 'porNome', 'em'])
          && request.resource.data.cancelamento.motivo is string
          && request.resource.data.cancelamento.motivo.size() >= 1
          && request.resource.data.cancelamento.motivo.size() <= 200
          && request.resource.data.cancelamento.em == request.time;
      }

      allow read: if inTenant(appId) && tenantActive(appId)
        && hasModule(appId, 'faltosos')
        && !isProfessor(appId);
      allow create: if inTenant(appId) && tenantActive(appId)
        && hasModule(appId, 'faltosos')
        && !isProfessor(appId)
        && request.resource.data.keys().hasOnly(['tenantId', 'leadId', 'contratoId', 'codigo', 'status', 'aluno', 'plano', 'itens', 'acrescimoDispensado', 'totalCentavos', 'forma', 'vezesCartao', 'bandeira', 'data', 'recebidoPorId', 'recebidoPorNome', 'tituloIds', 'criadoEm', 'cancelamento'])
        && request.resource.data.keys().hasAll(['tenantId', 'leadId', 'contratoId', 'codigo', 'status', 'aluno', 'plano', 'itens', 'acrescimoDispensado', 'totalCentavos', 'forma', 'vezesCartao', 'bandeira', 'data', 'recebidoPorId', 'recebidoPorNome', 'tituloIds', 'criadoEm', 'cancelamento'])
        && request.resource.data.tenantId == appId
        && request.resource.data.status == 'valido'
        && request.resource.data.cancelamento == null
        && request.resource.data.criadoEm == request.time
        && request.resource.data.leadId is string
        && (request.resource.data.contratoId == null || request.resource.data.contratoId is string)
        && request.resource.data.codigo is string
        && request.resource.data.codigo.matches('REC-[0-9]{8}-[A-Z0-9]{4}')
        && request.resource.data.aluno is string
        && request.resource.data.aluno.size() <= 120
        && (request.resource.data.plano == null
          || (request.resource.data.plano is string && request.resource.data.plano.size() <= 120))
        && request.resource.data.itens is list
        && request.resource.data.itens.size() >= 1
        && request.resource.data.itens.size() <= 24
        && request.resource.data.tituloIds is list
        && request.resource.data.tituloIds.size() == request.resource.data.itens.size()
        && request.resource.data.totalCentavos is int
        && request.resource.data.totalCentavos > 0
        && request.resource.data.forma in ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']
        && request.resource.data.data is string
        && request.resource.data.data.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}')
        && (request.resource.data.acrescimoDispensado == null
          || (request.resource.data.acrescimoDispensado.keys().hasOnly(['motivo'])
            && request.resource.data.acrescimoDispensado.motivo is string
            && request.resource.data.acrescimoDispensado.motivo.size() >= 1
            && request.resource.data.acrescimoDispensado.motivo.size() <= 200))
        && primeiroTituloPago();
      allow update: if inTenant(appId) && tenantActive(appId)
        && hasModule(appId, 'faltosos')
        && !isProfessor(appId)
        && isAdmin(appId)
        && comprovanteCancelado();
      allow delete: if false;
    }
```

Nada de comentário dentro das expressões dos `allow`: o teste lê cada regra até o primeiro `;` seguido de quebra de linha.

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comprovantesRules.test.js src/lib/__tests__/titulosRules.test.js src/lib/__tests__/modules.test.js`
Expected: PASS. O `modules.test.js` confere toda chamada de `hasModule` no `firestore.rules`, e `'faltosos'` é um módulo que existe.

- [ ] **Step 5: Valide a regra (só valida, não publica)**

Use `mcp__plugin_firebase_firebase__firebase_validate_security_rules` com o arquivo `firestore.rules` (tipo firestore). Expected: sem erro de sintaxe. Se o validador recusar o `let` dentro da função, troque o `let t = ...; return t.status ...` por três `getAfter(...)` repetidos, como no `restanteDoRecebimento` do bloco de `stronix_titulos`, e ajuste o segundo `for` do teste de criação para os trechos com `getAfter(`.

- [ ] **Step 6: Commit**

```bash
git add firestore.rules src/lib/__tests__/comprovantesRules.test.js
git commit -m "feat: regra de stronix_comprovantes, com o teste que compara as chaves

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: a ação pública `comprovante-info`

**Files:**
- Create: `api/_comprovantePublico.js`
- Modify: `api/tenant-resolve.js` (imports, comentário do topo e o `handler`)
- Test: `api/__tests__/comprovantePublico.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// api/__tests__/comprovantePublico.test.js
// A página pública do comprovante (Financeiro C, PR 2): a ação
// comprovante-info da api/tenant-resolve.js, com um banco falso que imita o
// SDK de servidor (snap.exists é propriedade). A resposta leva só o que a
// página desenha, e todo caso de link inválido tem a mesma resposta.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const banco = vi.hoisted(() => ({ docs: new Map(), falhar: null }));
const limitador = vi.hoisted(() => ({ ok: true, chaves: [] }));
const sentry = vi.hoisted(() => ({ erros: [] }));

vi.mock('../_firebaseAdmin.js', () => {
  const chave = (caminho) => caminho.join('/');
  const snapDoc = (caminho) => {
    if (banco.falhar) throw banco.falhar;
    const d = banco.docs.get(chave(caminho));
    return { id: caminho.at(-1), exists: d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) };
  };
  const lista = (caminho, filtros) => {
    if (banco.falhar) throw banco.falhar;
    const prefixo = `${chave(caminho)}/`;
    const docs = [...banco.docs.entries()]
      .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
      .filter(([, d]) => filtros.every(([c, v]) => d[c] === v))
      .map(([k, d]) => ({ id: k.slice(prefixo.length), data: () => structuredClone(d) }));
    return { empty: docs.length === 0, docs };
  };
  const consulta = (caminho, filtros) => ({
    where: (c, _op, v) => consulta(caminho, [...filtros, [c, v]]),
    limit: () => consulta(caminho, filtros),
    get: async () => lista(caminho, filtros),
  });
  const docRef = (caminho) => ({ id: caminho.at(-1), caminho, collection: (n) => colecao([...caminho, n]), get: async () => snapDoc(caminho) });
  const colecao = (caminho) => ({ ...consulta(caminho, []), doc: (id) => docRef([...caminho, id]) });
  return { adminDb: { collection: (n) => colecao([n]) }, adminAuth: {}, admin: { firestore: { FieldValue: { serverTimestamp: () => 'TS' } } } };
});
vi.mock('../_rateLimit.js', () => ({
  checkRateLimit: async (k) => { limitador.chaves.push(k); return { ok: limitador.ok }; },
  clientIp: () => '203.0.113.7',
}));
vi.mock('../_sentry.js', () => ({
  withSentry: (h) => h,
  captureError: async (err) => { sentry.erros.push(err); },
}));

const { default: handler } = await import('../tenant-resolve.js');

const T = 'academia-teste';
const ID = 'Ab12Cd34Ef56Gh78Ij90';
const CAMINHO = `artifacts/${T}/public/data/stronix_comprovantes/${ID}`;
const COMP = {
  tenantId: T, leadId: 'lead-ana', contratoId: 'contrato-k1', codigo: 'REC-20261201-AB12', status: 'valido',
  aluno: 'Mariana Teste', plano: 'Clube+ Start',
  itens: [{ tituloId: 'titulo-t2', rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
  acrescimoDispensado: null, totalCentavos: 13390, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: null, data: '2026-12-01',
  recebidoPorId: 'consultora-c1', recebidoPorNome: 'Ana Souza', tituloIds: ['titulo-t2'], criadoEm: new Date('2026-12-01T13:00:00Z'), cancelamento: null,
};

beforeEach(() => {
  banco.docs = new Map();
  banco.falhar = null;
  limitador.ok = true;
  limitador.chaves = [];
  sentry.erros = [];
  banco.docs.set(`tenants/${T}`, {
    displayName: 'Academia Teste', modules: ['faltosos'],
    settings: { logoUrl: 'https://x/logo.png', logoFundoEscuroUrl: 'https://x/escuro.png', city: 'Porto Alegre', state: 'RS' },
  });
  banco.docs.set(CAMINHO, COMP);
});

const chamar = async (body) => {
  const res = { statusCode: 0, body: undefined, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await handler({ method: 'POST', headers: {}, query: {}, body }, res);
  return res;
};
const info = (over = {}) => chamar({ action: 'comprovante-info', slug: T, id: ID, ...over });

describe('comprovante-info', () => {
  it('devolve a academia e só o que a página desenha', async () => {
    const r = await info();
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({
      found: true,
      academia: 'Academia Teste',
      logoUrl: 'https://x/logo.png',
      local: 'Porto Alegre - RS',
      comprovante: {
        codigo: 'REC-20261201-AB12', status: 'valido', aluno: 'Mariana Teste', plano: 'Clube+ Start', comContrato: true,
        itens: [{ rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
        dispensado: false, totalCentavos: 13390, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: null, data: '2026-12-01',
        recebidoPorNome: 'Ana Souza', canceladoEm: null,
      },
    });
    const json = JSON.stringify(r.body);
    for (const interno of ['lead-ana', 'contrato-k1', 'titulo-t2', 'consultora-c1', T]) expect(json, interno).not.toContain(interno);
    expect(limitador.chaves).toEqual(['comprovante-info:203.0.113.7']);
  });

  it('a dispensa vira só "dispensado", sem o motivo', async () => {
    banco.docs.set(CAMINHO, { ...COMP, acrescimoDispensado: { motivo: 'Combinado com o gestor' } });
    const r = await info();
    expect(r.body.comprovante.dispensado).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain('Combinado');
  });

  it('o cancelado diz o dia do cancelamento em Brasília, sem o motivo', async () => {
    // 01:30 UTC do dia 03 é 22:30 do dia 02 em Brasília.
    banco.docs.set(CAMINHO, { ...COMP, status: 'cancelado', cancelamento: { motivo: 'lançado no aluno errado', porId: 'g1', porNome: 'Johnny', em: new Date('2026-12-03T01:30:00Z') } });
    const r = await info();
    expect(r.body.comprovante).toMatchObject({ status: 'cancelado', canceladoEm: '2026-12-02' });
    expect(JSON.stringify(r.body)).not.toContain('aluno errado');
  });

  it('a avulsa vai sem contrato e sem plano', async () => {
    banco.docs.set(CAMINHO, { ...COMP, contratoId: null, plano: null, itens: [{ ...COMP.itens[0], rotulo: 'Avulsa', descricao: 'Camiseta' }] });
    const r = await info();
    expect(r.body.comprovante).toMatchObject({ comContrato: false, plano: null });
    expect(r.body.comprovante.itens[0]).toMatchObject({ rotulo: 'Avulsa', descricao: 'Camiseta' });
  });

  it('sem cidade, o local é null', async () => {
    banco.docs.set(`tenants/${T}`, { displayName: 'Academia Teste', modules: ['faltosos'], settings: {} });
    expect((await info()).body).toMatchObject({ found: true, local: null, logoUrl: null });
  });

  it.each([
    ['academia que não existe', () => banco.docs.delete(`tenants/${T}`)],
    ['academia suspensa', () => banco.docs.set(`tenants/${T}`, { modules: ['faltosos'], status: 'suspended' })],
    ['academia arquivada', () => banco.docs.set(`tenants/${T}`, { modules: ['faltosos'], archived: true })],
    ['academia sem o módulo', () => banco.docs.set(`tenants/${T}`, { modules: [] })],
    ['comprovante que não existe', () => banco.docs.delete(CAMINHO)],
    ['comprovante de outra academia', () => banco.docs.set(CAMINHO, { ...COMP, tenantId: 'outra' })],
  ])('%s: não encontrado', async (_nome, preparar) => {
    preparar();
    const r = await info();
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual({ found: false });
  });

  it('id ou academia fora do formato: não encontrado, sem ler o banco', async () => {
    banco.falhar = new Error('não devia ler o banco');
    for (const over of [{ id: 'curto' }, { id: `${ID}x` }, { id: undefined }, { slug: 'api' }, { slug: 'c' }, { slug: '../x' }]) {
      const r = await info(over);
      expect(r.statusCode, JSON.stringify(over)).toBe(200);
      expect(r.body).toEqual({ found: false });
    }
  });

  it('passou do limite por IP: 429', async () => {
    limitador.ok = false;
    expect((await info()).statusCode).toBe(429);
  });

  it('o erro inesperado vai ao Sentry sem o id', async () => {
    banco.falhar = Object.assign(new Error(`falhou ao ler ${CAMINHO}`), { code: 14 });
    const r = await info();
    expect(r.statusCode).toBe(500);
    expect(sentry.erros).toHaveLength(1);
    expect(sentry.erros[0].message).toBe('comprovante info falhou (14)');
    expect(sentry.erros[0].stack).not.toContain(ID);
  });
});
```

O caso `{ slug: 'c' }` só passa depois da Task 7, que faz de `c` uma palavra reservada. Até lá, o teste falha por esse caso: deixe assim e confira de novo no Step 4 da Task 7.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run api/__tests__/comprovantePublico.test.js`
Expected: FAIL (a ação cai na indicação e responde outra coisa).

- [ ] **Step 3: Implemente**

Crie `api/_comprovantePublico.js`:

```js
// A página pública do comprovante do recebimento (/c/<academia>/<id>,
// Financeiro C, PR 2; spec 2026-12-01-financeiro-c, Parte 2). Uma ação POST na
// api/tenant-resolve.js, a única função pública, para não gastar função da
// Vercel (continuam 11 de 12):
//   { action: 'comprovante-info', slug, id } → a academia e a cópia do comprovante
// Academia inexistente, suspensa, arquivada ou sem o módulo, id fora do
// formato, comprovante que não existe ou de outra academia: a mesma resposta,
// { found: false }. A resposta leva só o que a página desenha: nada de id de
// lead, de contrato, de título ou de quem recebeu, nem o motivo da dispensa ou
// do cancelamento. O id e o nome do aluno nunca vão ao log nem ao Sentry.
import { adminDb } from './_firebaseAdmin.js';
import { dataCollection } from './_auth.js';
import { checkRateLimit, clientIp } from './_rateLimit.js';
import { captureError } from './_sentry.js';
import { diaDeBrasilia, isoDoDia } from './_horarioDeBrasilia.js';
import { TENANT_SLUG_READ_RE, isReservedTenantSlug } from '../src/lib/tenantSlug.js';
import { hasModule, MODULES } from '../src/lib/modules.js';
import { ID_COMPROVANTE_RE } from '../src/lib/financeiro/comprovante.js';

export const isComprovanteAction = (a) => a === 'comprovante-info';

const COMPROVANTES = 'stronix_comprovantes';
const NAO = Object.freeze({ found: false });

const dataDe = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null);
const diaDe = (v) => { const d = dataDe(v); return d ? isoDoDia(diaDeBrasilia(d)) : null; };

// O que a página desenha, e nada mais.
export function copiaPublica(c) {
  return {
    codigo: c.codigo,
    status: c.status === 'cancelado' ? 'cancelado' : 'valido',
    aluno: c.aluno || '',
    plano: c.plano || null,
    comContrato: Boolean(c.contratoId),
    itens: (Array.isArray(c.itens) ? c.itens : []).map((i) => ({
      rotulo: i.rotulo ?? null,
      descricao: i.descricao ?? null,
      vencimento: i.vencimento ?? null,
      valorCentavos: Number(i.valorCentavos) || 0,
      multaCentavos: Number(i.multaCentavos) || 0,
      jurosCentavos: Number(i.jurosCentavos) || 0,
    })),
    dispensado: Boolean(c.acrescimoDispensado),
    totalCentavos: Number(c.totalCentavos) || 0,
    forma: c.forma || null,
    vezesCartao: c.vezesCartao ?? null,
    bandeira: c.bandeira ?? null,
    data: c.data || null,
    recebidoPorNome: c.recebidoPorNome || null,
    canceladoEm: c.status === 'cancelado' ? diaDe(c.cancelamento?.em) : null,
  };
}

// O erro inesperado sobe sem o id: a mensagem do Firestore pode trazer o
// caminho do documento. A pilha fica, sem a primeira linha.
async function falhou(err, req, res) {
  const limpo = new Error(`comprovante info falhou (${err?.code ?? 'sem código'})`);
  limpo.stack = `${limpo.message}\n${String(err?.stack || '').split('\n').slice(1).join('\n')}`;
  console.error(limpo.message);
  await captureError(limpo, req);
  return res.status(500).json({ error: 'Não deu para abrir agora. Tente de novo em instantes.' });
}

export async function handleComprovante(req, res) {
  const rl = await checkRateLimit(`comprovante-info:${clientIp(req)}`, { limit: 60, windowMs: 5 * 60 * 1000 });
  if (!rl.ok) return res.status(429).json({ error: 'Muitas tentativas. Aguarde um momento.' });
  const slug = String(req.body?.slug || '').trim().toLowerCase();
  const id = String(req.body?.id || '').trim();
  if (!TENANT_SLUG_READ_RE.test(slug) || isReservedTenantSlug(slug) || !ID_COMPROVANTE_RE.test(id)) return res.status(200).json(NAO);
  try {
    const tSnap = await adminDb.collection('tenants').doc(slug).get();
    if (!tSnap.exists) return res.status(200).json(NAO);
    const tenant = tSnap.data() || {};
    if (tenant.archived === true || tenant.status === 'suspended' || !hasModule(tenant, MODULES.FALTOSOS)) return res.status(200).json(NAO);
    const cSnap = await dataCollection(slug, COMPROVANTES).doc(id).get();
    if (!cSnap.exists) return res.status(200).json(NAO);
    const c = cSnap.data() || {};
    if (c.tenantId !== slug) return res.status(200).json(NAO);
    const s = tenant.settings || {};
    return res.status(200).json({
      found: true,
      academia: tenant.displayName || slug,
      // A folha é branca: vale o logo de fundo claro.
      logoUrl: s.logoUrl || null,
      // Só a cidade e a UF, que já são públicas. Rua e número moram no
      // subdocumento privado da academia (decisão 6 do plano).
      local: [s.city, s.state].filter(Boolean).join(' - ') || null,
      comprovante: copiaPublica(c),
    });
  } catch (err) {
    return falhou(err, req, res);
  }
}
```

Em `api/tenant-resolve.js`:

1. Logo depois de `import { isNpsAction, handleNps } from './_npsPublico.js';`, acrescente:

```js
import { isComprovanteAction, handleComprovante } from './_comprovantePublico.js';
```

2. Logo depois do parágrafo do comentário do topo que termina em `// nps-answer, para a página /avaliar/<academia>/<código>. Tudo em _npsPublico.js.`, acrescente:

```js
//
// COMPROVANTE DO RECEBIMENTO (Financeiro C, PR 2): comprovante-info, para a
// página /c/<academia>/<id>. Tudo em _comprovantePublico.js.
```

3. Logo depois de `    if (isNpsAction(req.body?.action)) return handleNps(req, res);`, acrescente:

```js
    // A página pública do comprovante do recebimento (/c), pelo mesmo motivo.
    if (isComprovanteAction(req.body?.action)) return handleComprovante(req, res);
```

- [ ] **Step 4: Rode e veja passar (menos o caso `slug: 'c'`)**

Run: `npx vitest run api/__tests__/comprovantePublico.test.js api/__tests__/npsPublico.test.js api/__tests__/tenantResolve.test.js`
Expected: PASS, menos o teste "id ou academia fora do formato", que falha no `{ slug: 'c' }` até a Task 7.

- [ ] **Step 5: Commit**

```bash
git add api/_comprovantePublico.js api/tenant-resolve.js api/__tests__/comprovantePublico.test.js
git commit -m "feat: ação pública comprovante-info na tenant-resolve

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: o endereço `/c`, a palavra reservada e o id fora do Sentry

**Files:**
- Create: `src/lib/comprovanteRoute.js`
- Modify: `src/lib/tenantSlug.js` (`RESERVED_TENANT_SLUGS` e o comentário acima dela), `src/lib/sentryScrub.js` (`scrubLeadPath` e o comentário acima das expressões)
- Test: `src/lib/__tests__/comprovanteRoute.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// src/lib/__tests__/comprovanteRoute.test.js
// O endereço público do comprovante (/c/<academia>/<id>, Financeiro C, PR 2):
// a leitura do caminho, o "c" como palavra reservada de academia e o id do
// comprovante fora do Sentry, porque ele é a chave do link.
import { describe, it, expect } from 'vitest';
import { comprovanteRouteOf } from '../comprovanteRoute.js';
import { isReservedTenantSlug } from '../tenantSlug.js';
import { scrubLeadPath } from '../sentryScrub.js';

const ID = 'Ab12Cd34Ef56Gh78Ij90';

describe('comprovanteRouteOf', () => {
  it('lê a academia (em minúsculas) e o id (como veio)', () => {
    expect(comprovanteRouteOf(`/c/stronix-crm-app/${ID}`)).toEqual({ slug: 'stronix-crm-app', id: ID });
    expect(comprovanteRouteOf(`/c/Stronix-CRM-App/${ID}/`)).toEqual({ slug: 'stronix-crm-app', id: ID });
  });

  it('endereço incompleto ainda é da página, que mostra o não encontrado', () => {
    expect(comprovanteRouteOf('/c')).toEqual({ slug: '', id: '' });
    expect(comprovanteRouteOf('/c/stronix-crm-app')).toEqual({ slug: 'stronix-crm-app', id: '' });
  });

  it('outro endereço não é da página', () => {
    expect(comprovanteRouteOf('/stronix-crm-app/clientes')).toBeNull();
    expect(comprovanteRouteOf('/cadastro/x')).toBeNull();
    expect(comprovanteRouteOf('/')).toBeNull();
  });
});

describe('"c" é palavra reservada', () => {
  it('nenhuma academia pode se chamar c', () => {
    expect(isReservedTenantSlug('c')).toBe(true);
    expect(isReservedTenantSlug(' C ')).toBe(true);
  });
});

describe('o id do comprovante sai do Sentry', () => {
  it('troca o id do caminho, mantém a query e é idempotente', () => {
    const limpo = 'https://stronilead.com.br/c/stronix-crm-app/:comprovanteId';
    expect(scrubLeadPath(`https://stronilead.com.br/c/stronix-crm-app/${ID}`)).toBe(limpo);
    expect(scrubLeadPath(limpo)).toBe(limpo);
    expect(scrubLeadPath(`/c/stronix-crm-app/${ID}?x=1`)).toBe('/c/stronix-crm-app/:comprovanteId?x=1');
  });

  it('não mexe nos outros caminhos', () => {
    expect(scrubLeadPath('/stronix-crm-app/ficha/abc123')).toBe('/stronix-crm-app/ficha/:leadId');
    expect(scrubLeadPath('/stronix-crm-app/clientes')).toBe('/stronix-crm-app/clientes');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comprovanteRoute.test.js`
Expected: FAIL, o módulo `../comprovanteRoute.js` não existe.

- [ ] **Step 3: Implemente**

Crie `src/lib/comprovanteRoute.js`:

```js
// /c/<academia>/<id> abre o comprovante do recebimento (Financeiro C, PR 2),
// decidido no App() antes do roteador, como o /avaliar. Qualquer endereço que
// comece por /c é desta página: o que não tem os dois segmentos chega ao
// servidor como comprovante não encontrado, em vez de cair no app como uma
// academia chamada "c". O id fica como veio, porque o do Firestore distingue
// maiúscula.
export function comprovanteRouteOf(pathname) {
  const partes = String(pathname || '').split('/').filter(Boolean);
  if (partes[0] !== 'c') return null;
  return { slug: String(partes[1] || '').toLowerCase(), id: String(partes[2] || '') };
}
```

Em `src/lib/tenantSlug.js`:

1. Troque a linha do comentário `// - i, convite e invite: indicação pública e convite; avaliar: a pesquisa de NPS;` por:

```js
// - i, convite e invite: indicação pública e convite; avaliar: a pesquisa de NPS;
//   c: o comprovante do recebimento (Financeiro C);
```

2. Na lista, troque `'i', 'avaliar', 'convite',` por `'i', 'avaliar', 'c', 'convite',`.

Em `src/lib/sentryScrub.js`:

1. Logo depois da linha `const EQUIPE_PATH_RE = /(\/configuracoes\/equipe\/)[^/?#\s"'<>]+/gi;`, acrescente:

```js
// Id do comprovante do recebimento (/c/<academia>/<id>, Financeiro C, PR 2):
// é a chave do link público, que mostra o nome do aluno e o valor pago.
const COMPROVANTE_PATH_RE = /(\/c\/[^/?#\s"'<>]+\/)[^/?#\s"'<>]+/gi;
```

2. No `scrubLeadPath`, troque `.replace(EQUIPE_PATH_RE, '$1:pessoaId');` por:

```js
    .replace(EQUIPE_PATH_RE, '$1:pessoaId')
    .replace(COMPROVANTE_PATH_RE, '$1:comprovanteId');
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comprovanteRoute.test.js src/lib/__tests__/tenantSlug.test.js src/lib/__tests__/sentryScrub.test.js src/lib/__tests__/routes.test.js src/lib/__tests__/routes.decision.test.js api/__tests__/comprovantePublico.test.js`
Expected: PASS, agora também o caso `{ slug: 'c' }` da Task 6.

- [ ] **Step 5: Commit**

```bash
git add src/lib/comprovanteRoute.js src/lib/tenantSlug.js src/lib/sentryScrub.js src/lib/__tests__/comprovanteRoute.test.js
git commit -m "feat: endereço /c do comprovante, palavra reservada e id fora do Sentry

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: a página pública do comprovante

**Files:**
- Create: `src/views/public/ComprovanteScreen.jsx`, `src/views/public/comprovante.css`
- Modify: `src/App.jsx` (imports perto da linha 102, o `useState` das rotas públicas perto da linha 180 e o JSX do `App()` perto da linha 185)
- Test: `src/lib/__tests__/comprovanteScreen.behavior.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// @vitest-environment jsdom
// src/lib/__tests__/comprovanteScreen.behavior.test.js
// A página pública do comprovante (/c/<academia>/<id>, Financeiro C, PR 2):
// o recibo claro em A4, o cupom de 80 mm pelo botão, a impressão, o
// cancelado, o não encontrado e o título da aba sem o nome do aluno. O
// servidor é um fetch falso.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ComprovanteScreen } from '../../views/public/ComprovanteScreen.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ID = 'Ab12Cd34Ef56Gh78Ij90';
const COMP = {
  codigo: 'REC-20261201-X7K2', status: 'valido', aluno: 'Mariana Teste', plano: 'Clube+ Start', comContrato: true,
  itens: [{ rotulo: '2 de 10', descricao: null, vencimento: '2026-11-20', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
  dispensado: false, totalCentavos: 13390, forma: 'Cartão de crédito', vezesCartao: 1, bandeira: null, data: '2026-12-01',
  recebidoPorNome: 'Ana Souza', canceladoEm: null,
};
const RESPOSTA = { found: true, academia: 'Academia Exemplo', logoUrl: null, local: 'Porto Alegre - RS', comprovante: COMP };

let root = null;
let resposta = null;
beforeEach(() => {
  resposta = { status: 200, body: RESPOSTA };
  globalThis.fetch = vi.fn(async () => {
    if (resposta instanceof Error) throw resposta;
    return { status: resposta.status, json: async () => resposta.body };
  });
  window.print = vi.fn();
  document.title = '';
});
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
});

async function montar() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(ComprovanteScreen, { slug: 'academia-exemplo', id: ID })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const pagina = () => document.querySelector('.cpv');
const regraDaFolha = () => document.querySelector('.cpv style').textContent;

describe('a página do comprovante', () => {
  it('pede o comprovante pela academia e pelo id', async () => {
    await montar();
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, opcoes] = fetch.mock.calls[0];
    expect(url).toBe('/api/tenant-resolve');
    expect(JSON.parse(opcoes.body)).toEqual({ action: 'comprovante-info', slug: 'academia-exemplo', id: ID });
  });

  it('mostra o recibo claro, em A4, e o título da aba só com a academia', async () => {
    await montar();
    for (const t of [
      'Academia Exemplo', 'REC-20261201-X7K2', 'Pagamento recebido', 'Mariana Teste · Clube+ Start', 'Parcela 2 de 10',
      'venceu em 20/11/2026', 'Multa', 'R$ 2,62', 'Juros', 'R$ 0,48', 'Total pago', 'R$ 133,90', 'Cartão de crédito, 1x',
      '01/12/2026', 'Ana Souza', 'Porto Alegre - RS', 'Comprovante gerado pelo Stronilead',
    ]) expect(corpo(), t).toContain(t);
    expect(pagina().dataset.formato).toBe('a4');
    expect(regraDaFolha()).toContain('size: A4');
    expect(document.title).toBe('Comprovante · Academia Exemplo');
  });

  it('com a logo, mostra a imagem com o nome da academia', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, logoUrl: 'https://x/logo.png' } };
    await montar();
    const img = document.querySelector('.cpv-logo img');
    expect(img.getAttribute('src')).toBe('https://x/logo.png');
    expect(img.getAttribute('alt')).toBe('Academia Exemplo');
  });

  it('Imprimir chama a impressão do navegador, e os botões ficam na área que a impressão esconde', async () => {
    await montar();
    expect(document.querySelector('.cpv-acoes').contains(botao('Imprimir ou salvar PDF'))).toBe(true);
    await clicar(botao('Imprimir ou salvar PDF'));
    expect(window.print).toHaveBeenCalledTimes(1);
  });

  it('Cupom 80 mm troca para o cupom antes de imprimir; Ver o recibo volta', async () => {
    await montar();
    let naHora = null;
    window.print.mockImplementation(() => { naHora = { formato: pagina().dataset.formato, folha: regraDaFolha() }; });
    await clicar(botao('Cupom 80 mm'));
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(naHora).toEqual({ formato: 'cupom', folha: expect.stringContaining('size: 80mm auto') });
    for (const t of ['COMPROVANTE DE PAGAMENTO', 'Aluno: Mariana Teste', 'Plano: Clube+ Start', '130,80', 'TOTAL', 'Recebido por: Ana Souza', 'Obrigado!']) {
      expect(corpo(), t).toContain(t);
    }
    await clicar(botao('Ver o recibo'));
    expect(pagina().dataset.formato).toBe('a4');
  });

  it('a avulsa mostra a descrição, e a dispensa aparece sem o motivo', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, comprovante: { ...COMP, comContrato: false, plano: null, dispensado: true, itens: [{ ...COMP.itens[0], rotulo: 'Avulsa', descricao: 'Camiseta', multaCentavos: 0, jurosCentavos: 0 }] } } };
    await montar();
    expect(corpo()).toContain('Camiseta');
    expect(corpo()).toContain('Multa e juros dispensados');
  });

  it('o cancelado diz o dia', async () => {
    resposta = { status: 200, body: { ...RESPOSTA, comprovante: { ...COMP, status: 'cancelado', canceladoEm: '2026-12-02' } } };
    await montar();
    expect(corpo()).toContain('Este comprovante foi cancelado em 02/12/2026.');
  });

  it('não encontrado, limite e falha têm o próprio texto, sem botão', async () => {
    resposta = { status: 200, body: { found: false } };
    await montar();
    expect(corpo()).toContain('Não encontramos este comprovante.');
    expect(document.querySelectorAll('button')).toHaveLength(0);
    expect(document.title).toBe('Comprovante');
    await act(async () => { root.unmount(); });
    resposta = { status: 429, body: { error: 'x' } };
    await montar();
    expect(corpo()).toContain('Muitas tentativas.');
    await act(async () => { root.unmount(); });
    resposta = new Error('sem rede');
    await montar();
    expect(corpo()).toContain('Não deu para abrir agora.');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comprovanteScreen.behavior.test.js`
Expected: FAIL, o módulo `../../views/public/ComprovanteScreen.jsx` não existe.

- [ ] **Step 3: Implemente a página**

Crie `src/views/public/ComprovanteScreen.jsx`:

```jsx
import { Fragment, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { fmtBRL } from '../../lib/format.js';
import { formaTexto, nomeDoItem } from '../../lib/financeiro/comprovante.js';
import './comprovante.css';

// A página PÚBLICA do comprovante do recebimento (/c/<academia>/<id>,
// Financeiro C, PR 2), aberta pelo link que a recepção manda no WhatsApp, sem
// login. Desenho A do mockup 2026-12-01-financeiro-c-comprovante.html (o
// recibo claro, que imprime em A4) e, pelo botão "Cupom 80 mm", o desenho C (o
// cupom da impressora térmica). Quem decide o que aparece é o servidor
// (api/_comprovantePublico.js): a página só desenha. O título da aba não leva
// o nome do aluno, porque o histórico do navegador da recepção guarda o título.
const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const numero = (centavos) => ((Number(centavos) || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ddmmaaaa = (iso) => (iso ? String(iso).split('-').reverse().join('/') : '');
const FOLHA = { a4: '@page { size: A4; margin: 16mm; }', cupom: '@page { size: 80mm auto; margin: 3mm; }' };

async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

function Cancelado({ c }) {
  if (c.status !== 'cancelado') return null;
  return <p className="cpv-cancelado">{c.canceladoEm ? `Este comprovante foi cancelado em ${ddmmaaaa(c.canceladoEm)}.` : 'Este comprovante foi cancelado.'}</p>;
}

function Recibo({ info }) {
  const c = info.comprovante;
  return (
    <article className="cpv-recibo">
      <header className="cpv-topo">
        <div className="cpv-logo">{info.logoUrl ? <img src={info.logoUrl} alt={info.academia} /> : <b>{info.academia}</b>}</div>
        <div className="cpv-cod">Comprovante<b>{c.codigo}</b></div>
      </header>
      <Cancelado c={c} />
      <h1>Pagamento recebido</h1>
      <p className="cpv-quem">{[c.aluno, c.plano].filter(Boolean).join(' · ')}</p>
      <div className="cpv-linhas">
        {c.itens.map((i, n) => (
          <Fragment key={n}>
            <div className="ln">
              <span>
                {nomeDoItem(i, c.comContrato)}
                {i.vencimento && <small>{`${i.vencimento < c.data ? 'venceu' : 'vence'} em ${ddmmaaaa(i.vencimento)}`}</small>}
              </span>
              <b className="num">{brl(i.valorCentavos)}</b>
            </div>
            {i.multaCentavos > 0 && <div className="ln ac"><span>Multa</span><b className="num">{brl(i.multaCentavos)}</b></div>}
            {i.jurosCentavos > 0 && <div className="ln ac"><span>Juros</span><b className="num">{brl(i.jurosCentavos)}</b></div>}
          </Fragment>
        ))}
        {c.dispensado && <div className="ln"><span>Multa e juros dispensados</span></div>}
      </div>
      <div className="cpv-total"><span>Total pago</span><b className="num">{brl(c.totalCentavos)}</b></div>
      <dl className="cpv-meta">
        <div><dt>Forma</dt><dd>{formaTexto(c)}</dd></div>
        <div><dt>Data</dt><dd>{ddmmaaaa(c.data)}</dd></div>
        {c.recebidoPorNome && <div><dt>Recebido por</dt><dd>{c.recebidoPorNome}</dd></div>}
        {info.local && <div><dt>Academia</dt><dd>{info.local}</dd></div>}
      </dl>
    </article>
  );
}

function Cupom({ info }) {
  const c = info.comprovante;
  return (
    <article className="cpv-cupom">
      <p className="c t">{info.academia}</p>
      {info.local && <p className="c">{info.local}</p>}
      <hr />
      <p className="c t">COMPROVANTE DE PAGAMENTO</p>
      <p className="c">{c.codigo}</p>
      <Cancelado c={c} />
      <hr />
      <p>Aluno: {c.aluno}</p>
      {c.plano && <p>Plano: {c.plano}</p>}
      <hr />
      {c.itens.map((i, n) => (
        <Fragment key={n}>
          <p className="l"><span>{nomeDoItem(i, c.comContrato)}</span><span>{numero(i.valorCentavos)}</span></p>
          {i.multaCentavos > 0 && <p className="l"><span>Multa</span><span>{numero(i.multaCentavos)}</span></p>}
          {i.jurosCentavos > 0 && <p className="l"><span>Juros</span><span>{numero(i.jurosCentavos)}</span></p>}
        </Fragment>
      ))}
      {c.dispensado && <p>Multa e juros dispensados</p>}
      <hr />
      <p className="l g"><span>TOTAL</span><span>{brl(c.totalCentavos)}</span></p>
      <p className="l"><span>{formaTexto(c)}</span><span>{ddmmaaaa(c.data)}</span></p>
      <hr />
      {c.recebidoPorNome && <p>Recebido por: {c.recebidoPorNome}</p>}
      <p className="c fim">Obrigado!</p>
    </article>
  );
}

export function ComprovanteScreen({ slug, id }) {
  const [info, setInfo] = useState(null);
  const [formato, setFormato] = useState('a4');

  useEffect(() => {
    let cancelado = false;
    chamar({ action: 'comprovante-info', slug, id })
      .then((r) => { if (!cancelado) setInfo(r.status === 200 ? r : { found: false, limite: r.status === 429, falhou: r.status !== 429 }); })
      .catch(() => { if (!cancelado) setInfo({ found: false, falhou: true }); });
    return () => { cancelado = true; };
  }, [slug, id]);

  useEffect(() => {
    document.title = info?.found ? `Comprovante · ${info.academia}` : 'Comprovante';
  }, [info]);

  if (!info) return <main className="cpv cpv-msg"><p role="status">Abrindo o comprovante…</p></main>;
  if (!info.found) {
    const [titulo, texto] = info.limite
      ? ['Muitas tentativas.', 'Aguarde um momento e abra o link de novo.']
      : info.falhou
        ? ['Não deu para abrir agora.', 'Tente de novo em instantes.']
        : ['Não encontramos este comprovante.', 'Confira o link com a recepção da academia.'];
    return <main className="cpv cpv-msg"><h1>{titulo}</h1><p>{texto}</p></main>;
  }

  // O botão do cupom troca a página e imprime na mesma hora: o flushSync põe o
  // cupom e a folha de 80 mm na tela antes de o navegador abrir a impressão.
  const imprimirCupom = () => {
    flushSync(() => setFormato('cupom'));
    window.print();
  };

  return (
    <main className="cpv" data-formato={formato}>
      <style>{FOLHA[formato]}</style>
      {formato === 'cupom' ? <Cupom info={info} /> : <Recibo info={info} />}
      <div className="cpv-acoes">
        {formato === 'cupom' ? (
          <>
            <button type="button" className="pri" onClick={() => window.print()}>Imprimir cupom</button>
            <button type="button" onClick={() => setFormato('a4')}>Ver o recibo</button>
          </>
        ) : (
          <>
            <button type="button" className="pri" onClick={() => window.print()}>Imprimir ou salvar PDF</button>
            <button type="button" onClick={imprimirCupom}>Cupom 80 mm</button>
          </>
        )}
      </div>
      <p className="cpv-pe">Comprovante gerado pelo Stronilead</p>
    </main>
  );
}
```

Crie `src/views/public/comprovante.css`:

```css
/* A página pública do comprovante (/c/<academia>/<id>, Financeiro C, PR 2):
   o desenho A (recibo claro) e o C (cupom de 80 mm) do mockup
   docs/superpowers/specs/mockups/2026-12-01-financeiro-c-comprovante.html.
   Tudo dentro de .cpv, para não vazar para o app. Fontes do sistema, de
   propósito: o recibo imprime igual em qualquer máquina. */
.cpv { --ink: #0E1A40; --ink2: #334155; --muted: #64748b; --line: #e2e8f0; --rule: #eef2f7; min-height: 100dvh; background: #f6f7fb; color: var(--ink); font: 14px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; padding: 28px 16px 48px; }
.cpv .num { font-variant-numeric: tabular-nums; }
.cpv h1, .cpv p, .cpv dl, .cpv dd { margin: 0; }
.cpv-msg { display: grid; place-content: center; gap: 6px; text-align: center; }
.cpv-msg h1 { font-size: 20px; font-weight: 700; }

/* A: o recibo claro. */
.cpv-recibo { max-width: 560px; margin: 0 auto; background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 26px 26px 22px; box-shadow: 0 10px 30px -18px rgba(14, 26, 64, .25); }
.cpv-topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.cpv-logo img { display: block; max-height: 40px; max-width: 200px; object-fit: contain; }
.cpv-logo b { font-size: 17px; font-weight: 800; letter-spacing: .02em; }
.cpv-cod { text-align: right; font-size: 12px; color: var(--muted); }
.cpv-cod b { display: block; font: 600 13px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--ink); }
.cpv-recibo h1 { font-size: 20px; font-weight: 700; line-height: 1.2; margin-top: 22px; }
.cpv-quem { color: var(--ink2); margin-top: 4px; }
.cpv-linhas { margin-top: 16px; border-top: 1px solid var(--rule); }
.cpv .ln { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--rule); }
.cpv .ln span { color: var(--ink2); }
.cpv .ln small { display: block; color: var(--muted); font-size: 12px; }
.cpv .ln.ac span { color: #9a3412; }
.cpv-total { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 0 4px; }
.cpv-total span { font-weight: 600; }
.cpv-total b { font-size: 26px; font-weight: 700; line-height: 1; }
.cpv-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; margin-top: 14px; font-size: 13px; }
.cpv-meta dt { color: var(--muted); font-size: 12px; }
.cpv-cancelado { margin-top: 16px; padding: 10px 12px; border-radius: 10px; background: #fff1f2; color: #9f1239; font-weight: 600; }

.cpv-acoes { display: flex; flex-wrap: wrap; gap: 8px; max-width: 560px; margin: 18px auto 0; }
.cpv-acoes button { flex: 1; min-height: 44px; padding: 0 14px; border: 1px solid var(--line); border-radius: 11px; background: #fff; color: var(--ink); font: 600 14px/1 system-ui, sans-serif; cursor: pointer; }
.cpv-acoes button.pri { background: var(--ink); border-color: var(--ink); color: #fff; }
.cpv-acoes button:focus-visible { outline: 2px solid #2B59FF; outline-offset: 2px; }
.cpv-pe { margin-top: 14px; font-size: 11.5px; color: var(--muted); text-align: center; }

/* C: o cupom da impressora térmica, 80 mm. */
.cpv-cupom { width: 300px; max-width: 100%; margin: 0 auto; background: #fff; padding: 18px 16px 26px; font: 12.5px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace; color: #111; border-radius: 4px; box-shadow: 0 10px 30px -18px rgba(0, 0, 0, .35); }
.cpv-cupom .c { text-align: center; }
.cpv-cupom .t { font-weight: 600; font-size: 14px; }
.cpv-cupom hr { border: 0; border-top: 1px dashed #999; margin: 10px 0; }
.cpv-cupom .l { display: flex; justify-content: space-between; gap: 8px; }
.cpv-cupom .g { font-weight: 600; font-size: 15px; }
.cpv-cupom .fim { margin-top: 8px; }
.cpv-cupom .cpv-cancelado { margin-top: 8px; padding: 6px; border-radius: 0; }

@media print {
  .cpv { min-height: 0; padding: 0; background: #fff; }
  .cpv-acoes { display: none; }
  .cpv-recibo { max-width: none; padding: 0; border: 0; box-shadow: none; }
  .cpv-cupom { width: auto; padding: 0; box-shadow: none; }
  .cpv[data-formato='cupom'] .cpv-pe { display: none; }
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comprovanteScreen.behavior.test.js`
Expected: PASS.

- [ ] **Step 5: Ligue a página no `App()`** (`src/App.jsx`)

1. Logo depois de `import { avaliarRouteOf } from './lib/avaliarRoute.js';`, acrescente:

```js
import { ComprovanteScreen } from './views/public/ComprovanteScreen.jsx';
import { comprovanteRouteOf } from './lib/comprovanteRoute.js';
```

2. Logo depois de `const [avaliarRoute] = useState(() => avaliarRouteOf(window.location.pathname));`, acrescente:

```js
  // /c/<academia>/<id> abre o comprovante do recebimento (Financeiro C, PR 2).
  // "c" também é palavra reservada.
  const [comprovanteRoute] = useState(() => comprovanteRouteOf(window.location.pathname));
```

3. No JSX do `App()`, troque:

```jsx
      {avaliarRoute
        ? <ScreenErrorBoundary><AvaliarScreen slug={avaliarRoute.slug} code={avaliarRoute.code} /></ScreenErrorBoundary>
        : referralRoute
```

por:

```jsx
      {avaliarRoute
        ? <ScreenErrorBoundary><AvaliarScreen slug={avaliarRoute.slug} code={avaliarRoute.code} /></ScreenErrorBoundary>
        : comprovanteRoute
        ? <ScreenErrorBoundary><ComprovanteScreen slug={comprovanteRoute.slug} id={comprovanteRoute.id} /></ScreenErrorBoundary>
        : referralRoute
```

- [ ] **Step 6: Rode os testes que leem o App**

Run: `npx vitest run src/lib/__tests__/protecaoDeErro.sweep.test.js src/lib/__tests__/professorShell.test.js src/lib/__tests__/avaliarRoute.test.js src/lib/__tests__/comprovanteScreen.behavior.test.js`
Expected: PASS. O `protecaoDeErro.sweep.test.js` exige a `ScreenErrorBoundary` em toda tela sem sessão, e a nova tem.

- [ ] **Step 7: Lint e commit**

Run: `node_modules/.bin/eslint src/views/public/ComprovanteScreen.jsx src/App.jsx src/lib/comprovanteRoute.js`
Expected: sem erro.

```bash
git add src/views/public/ComprovanteScreen.jsx src/views/public/comprovante.css src/App.jsx src/lib/__tests__/comprovanteScreen.behavior.test.js
git commit -m "feat: página pública do comprovante, com recibo A4 e cupom de 80 mm

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: os botões Enviar e Imprimir

**Files:**
- Create: `src/components/financeiro/ComprovanteAcoes.jsx`
- Modify: `src/components/profile/ConversarMenu.jsx` (as props `rotulo` e `contentClassName`)
- Test: `src/lib/__tests__/comprovanteAcoes.behavior.test.js`

- [ ] **Step 1: Escreva o teste**

```js
// @vitest-environment jsdom
// src/lib/__tests__/comprovanteAcoes.behavior.test.js
// Os botões do comprovante (Financeiro C, PR 2): o Enviar é o menu do
// Conversar, com o WhatsApp ou o Stronizap e a mensagem pronta com o link,
// nunca enviada sozinha; o Imprimir abre a página pública em outra aba.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';
import { ComprovanteAcoes } from '../../components/financeiro/ComprovanteAcoes.jsx';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ID = 'x7k2AbCdEfGhIjKlMnOp';
const LINK = `https://stronilead.com.br/c/acad/${ID}`;
const COMP = {
  id: ID, codigo: 'REC-20261201-X7K2', contratoId: 'k1', plano: 'Clube+ Start', totalCentavos: 13390,
  itens: [{ tituloId: 't2', rotulo: '2 de 10', valorCentavos: 13080, multaCentavos: 262, jurosCentavos: 48 }],
};
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const MARIANA = { id: 'l1', name: 'Mariana Teste', whatsapp: '51999990001' };

let root = null;
async function montar({ lead = MARIANA, appUser = { id: 'c1', tenantId: 'acad' } } = {}) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, h(ComprovanteAcoes, { lead, appUser, comprovante: COMP }))); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const abrirEnviar = async () => {
  const gatilho = botao('Enviar');
  await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
};
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(texto));

describe('ComprovanteAcoes', () => {
  it('Imprimir abre a página pública em outra aba', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar();
    await clicar(botao('Imprimir'));
    expect(abrir).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer');
  });

  it('Enviar pelo WhatsApp leva a mensagem com o link, e o menu abre acima do diálogo', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar();
    await abrirEnviar();
    expect(document.body.querySelector('[role="menu"]').className).toContain('z-[220]');
    expect(itemDoMenu('Stronizap').getAttribute('aria-disabled')).toBe('true');
    await clicar(itemDoMenu('WhatsApp'));
    const url = abrir.mock.calls[0][0];
    expect(url.startsWith('https://wa.me/5551999990001?text=')).toBe(true);
    expect(decodeURIComponent(url)).toContain(`Olá, Mariana! Recebemos R$ 133,90 da Parcela 2 de 10 do Clube+ Start. Seu comprovante: ${LINK}`);
  });

  it('com o Stronizap conectado, abre o /chamar com a mensagem', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ appUser: { id: 'c1', tenantId: 'acad', tenantZap: true } });
    await abrirEnviar();
    await clicar(itemDoMenu('Stronizap'));
    expect(abrir.mock.calls[0][0].startsWith('https://stronizap.com.br/chamar/5551999990001?texto=')).toBe(true);
  });

  it('sem WhatsApp, avisa e não abre nada', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    await montar({ lead: { id: 'l1', name: 'Mariana Teste', whatsapp: '' } });
    await abrirEnviar();
    await clicar(itemDoMenu('WhatsApp'));
    expect(abrir).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith('Mariana Teste está sem WhatsApp cadastrado.');
  });
});
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/comprovanteAcoes.behavior.test.js`
Expected: FAIL, o módulo `../../components/financeiro/ComprovanteAcoes.jsx` não existe.

- [ ] **Step 3: Implemente**

Em `src/components/profile/ConversarMenu.jsx`:

1. Logo depois da linha ``// `chave` fecha o menu quando a tarefa troca com ele aberto, como o "Mais".``, acrescente:

```js
// `rotulo` troca o texto do botão (o Enviar do comprovante), e
// `contentClassName` vai no menu (dentro de um diálogo de z-[210], o menu
// precisa ficar acima dele).
```

2. Troque a assinatura:

```js
export function ConversarMenu({ triggerClassName, onWhatsapp, onStronizap, teclas = false, chave, align = 'start' }) {
```

por:

```js
export function ConversarMenu({ triggerClassName, onWhatsapp, onStronizap, teclas = false, chave, align = 'start', rotulo = 'Conversar', contentClassName }) {
```

3. Troque `<MessageCircle size={15} aria-hidden="true" /> Conversar` por `<MessageCircle size={15} aria-hidden="true" /> {rotulo}`.

4. Troque `<DropdownMenuContent align={align} className="min-w-[270px] p-1.5">` por `<DropdownMenuContent align={align} className={cn('min-w-[270px] p-1.5', contentClassName)}>`.

Crie `src/components/financeiro/ComprovanteAcoes.jsx`:

```jsx
// Os botões do comprovante do recebimento (Financeiro C, PR 2): Enviar, que é
// o menu do Conversar com o WhatsApp ou o Stronizap e a mensagem pronta com o
// link (nunca enviada sozinha), e Imprimir, que abre a página pública em outra
// aba. Ficam no fim do Receber e no Ver recebimento. A mensagem vai para o
// contato do aluno (contactOf): no menor, o responsável.
import { ConversarMenu } from '../profile/ConversarMenu.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { linkDoComprovante, mensagemDoComprovante } from '../../lib/financeiro/comprovante.js';
import { BOTAO_CONTORNO, BOTAO_CONVERSAR } from '../../views/financeiro/estilos.js';

export function ComprovanteAcoes({ lead, appUser, comprovante }) {
  const toast = useToast();
  const link = linkDoComprovante(appUser?.tenantId, comprovante.id);
  const contato = contactOf(lead);
  const mensagem = mensagemDoComprovante({ primeiroNome: firstName(contato.name), comprovante, link });
  const abrir = (href) => {
    if (!href) {
      toast.warning(lead?.name ? `${lead.name} está sem WhatsApp cadastrado.` : 'Cliente sem WhatsApp cadastrado.');
      return;
    }
    window.open(href, '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ConversarMenu
        rotulo="Enviar"
        triggerClassName={BOTAO_CONVERSAR}
        contentClassName="z-[220]"
        onWhatsapp={() => abrir(whatsappHref(contato.phone, mensagem))}
        onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, mensagem)) : null}
      />
      <button type="button" onClick={() => window.open(link, '_blank', 'noopener,noreferrer')} className={BOTAO_CONTORNO}>Imprimir</button>
    </div>
  );
}
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/comprovanteAcoes.behavior.test.js src/lib/__tests__/financeiroCobrar.behavior.test.js`
Expected: PASS. Os testes do Conversar de antes continuam com o rótulo "Conversar".

- [ ] **Step 5: Lint e commit**

Run: `node_modules/.bin/eslint src/components/financeiro/ComprovanteAcoes.jsx src/components/profile/ConversarMenu.jsx`
Expected: sem erro.

```bash
git add src/components/financeiro/ComprovanteAcoes.jsx src/components/profile/ConversarMenu.jsx src/lib/__tests__/comprovanteAcoes.behavior.test.js
git commit -m "feat: botões Enviar e Imprimir do comprovante

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: o fim do Receber mostra o comprovante

**Files:**
- Modify: `src/modals/ReceberTitulosModal.jsx` (imports, `confirmar`, a chamada do `Resumo` e o `Resumo`)
- Test: `src/lib/__tests__/receberComprovante.behavior.test.js`, `src/lib/__tests__/receberTitulos.behavior.test.js` (o teste do Concluir)

- [ ] **Step 1: Escreva o teste**

```js
// @vitest-environment jsdom
// src/lib/__tests__/receberComprovante.behavior.test.js
// O fim do Receber (Financeiro C, PR 2): o resumo mostra o código do
// comprovante com Enviar, Imprimir e Fechar, e só o Fechar chama o onDone.
// O receberTitulos é um dublê que devolve o comprovante.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ receberTitulos: vi.fn() }));
const { receberTitulos } = await import('../financeiro/titulosWrites.js');
const { ReceberTitulosModal } = await import('../../modals/ReceberTitulosModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

// 30/11/2026 às 15h de Brasília. A parcela vence em 05/12: sem acréscimo.
const AGORA = new Date(Date.UTC(2026, 10, 30, 18, 0));
const ID = 'x7k2AbCdEfGhIjKlMnOp';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza', whatsapp: '51999990001' };
const appUser = { id: 'c1', name: 'Bia', tenantId: 'acad' };
const T4 = { leadId: 'l1', contratoId: 'k1', valorCentavos: 27390, status: 'aberto', id: 't4', rotulo: '4 de 10', ordem: 4, vencimento: '2026-12-05' };
const COMPROVANTE = {
  id: ID, codigo: 'REC-20261130-X7K2', contratoId: 'k1', plano: 'Clube+ Flow', totalCentavos: 27390,
  itens: [{ tituloId: 't4', rotulo: '4 de 10', valorCentavos: 27390, multaCentavos: 0, jurosCentavos: 0 }],
};

let root = null;
const onDone = vi.fn();
async function montar() {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(ReceberTitulosModal, { db: {}, lead, appUser, titulo: T4, titulos: [T4], contrato: { planName: 'Clube+ Flow', parcelasRegra: 10 }, agora: AGORA, onClose: vi.fn(), onDone })));
  });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const receber = async () => {
  await clicar([...document.body.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === 'Pix ou depósito'));
  await clicar(botao('Receber agora'));
};
const fechar = () => document.body.querySelector('[data-slot="recibo-fechar"]');
const itemDoMenu = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((i) => i.textContent.includes(texto));

describe('Receber: o comprovante no fim', () => {
  it('manda o plano e mostra o código com Enviar, Imprimir e Fechar', async () => {
    receberTitulos.mockResolvedValue({ comprovante: COMPROVANTE });
    await montar();
    await receber();
    expect(receberTitulos.mock.calls[0][0].plano).toBe('Clube+ Flow');
    expect(corpo()).toContain('REC-20261130-X7K2');
    expect(botao('Enviar')).not.toBeNull();
    expect(botao('Imprimir')).not.toBeNull();
    expect(fechar().textContent.trim()).toBe('Fechar');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(fechar());
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('Imprimir abre a página do comprovante em outra aba', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    receberTitulos.mockResolvedValue({ comprovante: COMPROVANTE });
    await montar();
    await receber();
    await clicar(botao('Imprimir'));
    expect(abrir).toHaveBeenCalledWith(`https://stronilead.com.br/c/acad/${ID}`, '_blank', 'noopener,noreferrer');
    expect(onDone).not.toHaveBeenCalled();
  });

  it('Enviar leva a mensagem com o link pelo WhatsApp', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    receberTitulos.mockResolvedValue({ comprovante: COMPROVANTE });
    await montar();
    await receber();
    const gatilho = botao('Enviar');
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await clicar(itemDoMenu('WhatsApp'));
    expect(decodeURIComponent(abrir.mock.calls[0][0]))
      .toContain(`Olá, Mariana! Recebemos R$ 273,90 da Parcela 4 de 10 do Clube+ Flow. Seu comprovante: https://stronilead.com.br/c/acad/${ID}`);
  });

  it('sem comprovante na resposta, fica só o Fechar', async () => {
    receberTitulos.mockResolvedValue(undefined);
    await montar();
    await receber();
    expect(document.body.querySelector('[data-slot="recibo-comprovante"]')).toBeNull();
    expect(fechar()).not.toBeNull();
  });
});
```

Em `src/lib/__tests__/receberTitulos.behavior.test.js`, troque o nome do teste `'manda os dados certos e mostra o resumo, e só o Concluir chama onDone'` por `'manda os dados certos e mostra o resumo, e só o Fechar chama onDone'`, e troque `await clicar(botao('Concluir'));` por:

```js
    await clicar(document.body.querySelector('[data-slot="recibo-fechar"]'));
```

O X do diálogo também se chama "Fechar" para o leitor de tela, por isso o botão é achado pelo `data-slot`.

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/receberComprovante.behavior.test.js src/lib/__tests__/receberTitulos.behavior.test.js`
Expected: FAIL (não há `[data-slot="recibo-fechar"]` nem o código).

- [ ] **Step 3: Implemente** em `src/modals/ReceberTitulosModal.jsx`

1. Logo depois de `import { receberTitulos } from '../lib/financeiro/titulosWrites.js';`, acrescente:

```js
import { ComprovanteAcoes } from '../components/financeiro/ComprovanteAcoes.jsx';
```

2. No `confirmar`, troque a chamada que o plano 1 deixou:

```js
      await receberTitulos({
        db, lead, appUser, titulos: marcados, recebimento,
        config: cfg, cobrarAcrescimo: cobrar, motivoDispensa: dispensando ? motivoAcr.trim() : '', agora: agora || new Date(),
      });
```

por:

```js
      const feito = await receberTitulos({
        db, lead, appUser, titulos: marcados, recebimento,
        config: cfg, cobrarAcrescimo: cobrar, motivoDispensa: dispensando ? motivoAcr.trim() : '', agora: agora || new Date(),
        plano: contrato?.planName ?? null,
      });
```

3. No `setFim({ ... })`, troque o fim:

```js
        dispensa: dispensando ? motivoAcr.trim() : null,
      });
```

por:

```js
        dispensa: dispensando ? motivoAcr.trim() : null,
        // O comprovante criado na mesma transação (Financeiro C, PR 2).
        comprovante: feito?.comprovante ?? null,
      });
```

4. Troque `<Resumo fim={fim} onConcluir={fechar} />` por `<Resumo fim={fim} lead={lead} appUser={appUser} onConcluir={fechar} />`.

5. No fim do arquivo, troque o comentário e a assinatura do `Resumo`:

```js
// O que foi registrado, com o botão Concluir.
function Resumo({ fim, onConcluir }) {
```

por:

```js
// O que foi registrado, com o código do comprovante, Enviar, Imprimir e Fechar.
// O modal não fecha sozinho: só o Fechar chama o onDone.
function Resumo({ fim, lead, appUser, onConcluir }) {
```

e troque o botão do fim:

```jsx
      <Button type="button" onClick={onConcluir} autoFocus className="w-full max-w-[460px] focus-visible:anel-foco">Concluir</Button>
```

por:

```jsx
      {fim.comprovante && (
        <div data-slot="recibo-comprovante" className="flex w-full max-w-[460px] flex-col items-center gap-2.5 rounded-xl border border-border px-3 py-3">
          <p className="text-[13px] text-muted-foreground">Comprovante <b className="num font-semibold text-foreground">{fim.comprovante.codigo}</b></p>
          <ComprovanteAcoes lead={lead} appUser={appUser} comprovante={fim.comprovante} />
        </div>
      )}
      <Button type="button" data-slot="recibo-fechar" onClick={onConcluir} autoFocus className="w-full max-w-[460px] focus-visible:anel-foco">Fechar</Button>
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/receberComprovante.behavior.test.js src/lib/__tests__/receberTitulos.behavior.test.js src/lib/__tests__/receberAcrescimo.behavior.test.js src/lib/__tests__/pagamentoVenda.behavior.test.js src/lib/__tests__/cobrancaJanelas.behavior.test.js src/lib/__tests__/financeiroTela.behavior.test.js`
Expected: PASS. Se algum teste de outra tela clicar em "Concluir" depois de um Receber, troque pelo `[data-slot="recibo-fechar"]`; confira com `grep -rn "'Concluir'" src/lib/__tests__ | grep -iv "contato\|meta\|foco\|agora\|contactOutcome"`.

- [ ] **Step 5: Lint e commit**

Run: `node_modules/.bin/eslint src/modals/ReceberTitulosModal.jsx`
Expected: sem erro.

```bash
git add src/modals/ReceberTitulosModal.jsx src/lib/__tests__/receberComprovante.behavior.test.js src/lib/__tests__/receberTitulos.behavior.test.js
git commit -m "feat: o fim do Receber mostra o comprovante com Enviar, Imprimir e Fechar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: o comprovante no Ver recebimento

**Files:**
- Modify: `src/modals/VerRecebimentoModal.jsx`
- Test: `src/lib/__tests__/verRecebimentoComprovante.behavior.test.js`, `src/lib/__tests__/financeiroAcoes.behavior.test.js` e `src/lib/__tests__/receberAcrescimo.behavior.test.js` (só o dublê)

- [ ] **Step 1: Escreva o teste e ajuste os dublês**

```js
// @vitest-environment jsdom
// src/lib/__tests__/verRecebimentoComprovante.behavior.test.js
// O comprovante no Ver recebimento (Financeiro C, PR 2): achado pelo título,
// com Enviar e Imprimir; o recebimento antigo ganha "Gerar comprovante"; a
// busca que falha diz isso; e o modo de desfazer esconde o bloco. As
// gravações são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({ desfazerRecebimento: vi.fn(async () => {}) }));
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(), gerarComprovante: vi.fn() }));
const { buscarComprovanteDoTitulo, gerarComprovante } = await import('../financeiro/comprovantesWrites.js');
const { VerRecebimentoModal } = await import('../../modals/VerRecebimentoModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

const ID = 'x7k2AbCdEfGhIjKlMnOp';
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Mariana Souza', whatsapp: '51999990001' };
const gestor = { id: 'g1', name: 'Johnny', role: 'admin', tenantId: 'acad' };
const pago = {
  id: 't3', leadId: 'l1', contratoId: 'k1', rotulo: '3 de 10', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-05', status: 'pago',
  recebimento: { valorCentavos: 27390, forma: 'Pix', data: '2026-11-30', porNome: 'Bia' },
};
const COMPROVANTE = {
  id: ID, codigo: 'REC-20261130-X7K2', status: 'valido', contratoId: 'k1', plano: 'Clube+ Flow', totalCentavos: 27390,
  itens: [{ tituloId: 't3', rotulo: '3 de 10', valorCentavos: 27390, multaCentavos: 0, jurosCentavos: 0 }],
};

let root = null;
async function montar(appUser = gestor) {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => {
    root.render(h(ToastContext.Provider, { value: toast },
      h(VerRecebimentoModal, { db: {}, lead, appUser, titulo: pago, titulos: [pago], contrato: { planName: 'Clube+ Flow' }, onClose: vi.fn(), onDone: vi.fn() })));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const corpo = () => document.body.textContent;
const botao = (texto) => [...document.body.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(texto)) || null;
const clicar = async (el) => { await act(async () => { el.click(); }); };
const bloco = () => document.body.querySelector('[data-slot="ver-comprovante"]');

describe('Ver recebimento: o comprovante', () => {
  it('acha o comprovante pelo título e mostra o código, Enviar e Imprimir', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(COMPROVANTE);
    await montar();
    expect(buscarComprovanteDoTitulo).toHaveBeenCalledWith({ db: {}, tituloId: 't3' });
    expect(bloco().textContent).toContain('REC-20261130-X7K2');
    expect(botao('Enviar')).not.toBeNull();
    expect(botao('Imprimir')).not.toBeNull();
    expect(botao('Gerar comprovante')).toBeNull();
  });

  it('recebimento antigo: Gerar comprovante cria e mostra o código', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(null);
    gerarComprovante.mockResolvedValue(COMPROVANTE);
    await montar();
    await clicar(botao('Gerar comprovante'));
    expect(gerarComprovante).toHaveBeenCalledWith({ db: {}, lead, titulo: pago, plano: 'Clube+ Flow' });
    expect(bloco().textContent).toContain('REC-20261130-X7K2');
    expect(toast.success).toHaveBeenCalledWith('Comprovante gerado.');
  });

  it('a recusa do Gerar aparece na janela', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(null);
    gerarComprovante.mockRejectedValue(Object.assign(new Error('Essa parcela não está mais paga.'), { code: 'nao-pago' }));
    await montar();
    await clicar(botao('Gerar comprovante'));
    expect(corpo()).toContain('Essa parcela não está mais paga.');
  });

  it('a busca que falha diz isso, sem o Gerar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    buscarComprovanteDoTitulo.mockRejectedValue(new Error('permission-denied'));
    await montar();
    expect(bloco().textContent).toContain('Não deu para achar o comprovante agora.');
    expect(botao('Gerar comprovante')).toBeNull();
  });

  it('no modo de desfazer, o bloco do comprovante sai', async () => {
    buscarComprovanteDoTitulo.mockResolvedValue(COMPROVANTE);
    await montar();
    await clicar(botao('Desfazer recebimento'));
    expect(bloco()).toBeNull();
  });
});
```

Em `src/lib/__tests__/financeiroAcoes.behavior.test.js` e em `src/lib/__tests__/receberAcrescimo.behavior.test.js` (do plano 1), logo depois do `vi.mock('../financeiro/titulosWrites.js', ...)`, acrescente o dublê, para o Ver recebimento não chamar o Firestore de verdade:

```js
vi.mock('../financeiro/comprovantesWrites.js', () => ({ buscarComprovanteDoTitulo: vi.fn(async () => null), gerarComprovante: vi.fn(async () => null) }));
```

- [ ] **Step 2: Rode e veja falhar**

Run: `npx vitest run src/lib/__tests__/verRecebimentoComprovante.behavior.test.js`
Expected: FAIL (não há `[data-slot="ver-comprovante"]`).

- [ ] **Step 3: Implemente** em `src/modals/VerRecebimentoModal.jsx`

1. No comentário do topo, logo depois da linha `// restante já pago, o desfazer espera o recebimento do restante ser desfeito.`, acrescente:

```js
// O comprovante do recebimento (Financeiro C, PR 2) é achado pelo título, com
// Enviar e Imprimir; o recebimento feito antes dele ganha "Gerar comprovante".
```

2. Troque `import { useId, useState } from 'react';` por `import { useEffect, useId, useState } from 'react';`.

3. Logo depois de `import { desfazerRecebimento } from '../lib/financeiro/titulosWrites.js';`, acrescente:

```js
import { buscarComprovanteDoTitulo, gerarComprovante } from '../lib/financeiro/comprovantesWrites.js';
import { ComprovanteAcoes } from '../components/financeiro/ComprovanteAcoes.jsx';
import { BOTAO_CONTORNO } from '../views/financeiro/estilos.js';
```

4. Logo depois de `const motivoId = useId();`, acrescente:

```js
  const [comp, setComp] = useState({ carregando: true, doc: null, erro: false });
  const [gerando, setGerando] = useState(false);
  const tituloId = titulo?.id;
  // Uma leitura por abertura (array-contains no campo tituloIds).
  useEffect(() => {
    let vivo = true;
    buscarComprovanteDoTitulo({ db, tituloId })
      .then((doc) => { if (vivo) setComp({ carregando: false, doc, erro: false }); })
      .catch((e) => {
        console.error('Erro ao buscar o comprovante:', e);
        if (vivo) setComp({ carregando: false, doc: null, erro: true });
      });
    return () => { vivo = false; };
  }, [db, tituloId]);

  const gerar = async () => {
    if (gerando) return;
    setGerando(true);
    setErro('');
    try {
      const doc = await gerarComprovante({ db, lead, titulo, plano: contrato?.planName ?? null });
      setComp({ carregando: false, doc, erro: false });
      toast.success('Comprovante gerado.');
    } catch (e) {
      if (!e?.code) console.error('Erro ao gerar o comprovante:', e);
      setErro(e?.code ? e.message : 'Não foi possível gerar o comprovante. Tente de novo.');
    }
    setGerando(false);
  };
```

5. Troque:

```jsx
      </dl>

      {desfazendo && (
```

por:

```jsx
      </dl>

      {!desfazendo && (
        <div data-slot="ver-comprovante" className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {comp.carregando ? (
            <span className="text-[13px] text-muted-foreground">Procurando o comprovante…</span>
          ) : comp.doc ? (
            <>
              <span className="mr-auto text-[13px] text-muted-foreground">Comprovante <b className="num font-semibold text-foreground">{comp.doc.codigo}</b></span>
              <ComprovanteAcoes lead={lead} appUser={appUser} comprovante={comp.doc} />
            </>
          ) : comp.erro ? (
            <span className="text-[13px] text-muted-foreground">Não deu para achar o comprovante agora.</span>
          ) : (
            <button type="button" onClick={gerar} disabled={gerando} className={BOTAO_CONTORNO}>{gerando ? 'Gerando…' : 'Gerar comprovante'}</button>
          )}
        </div>
      )}

      {desfazendo && (
```

- [ ] **Step 4: Rode e veja passar**

Run: `npx vitest run src/lib/__tests__/verRecebimentoComprovante.behavior.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js src/lib/__tests__/receberAcrescimo.behavior.test.js src/lib/__tests__/financeiroTab.test.js`
Expected: PASS.

- [ ] **Step 5: Lint e commit**

Run: `node_modules/.bin/eslint src/modals/VerRecebimentoModal.jsx`
Expected: sem erro. O `setComp` dentro do `.then` não é chamada síncrona no efeito, então a regra `set-state-in-effect` não reclama.

```bash
git add src/modals/VerRecebimentoModal.jsx src/lib/__tests__/verRecebimentoComprovante.behavior.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js src/lib/__tests__/receberAcrescimo.behavior.test.js
git commit -m "feat: comprovante e Gerar comprovante no Ver recebimento

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: o Sentry, a documentação e a verificação

**Files:**
- Modify: `scripts/verificar-vazamento-sentry.js`, `CLAUDE.md`

- [ ] **Step 1: Plante o id do comprovante no `verificar:sentry`**

Em `scripts/verificar-vazamento-sentry.js`:

1. Logo depois da linha `const NASC_BODY = '1990-04-23'; // nascimento do aluno, no mesmo corpo (link universal de indicação)`, acrescente:

```js
const COMPROVANTE_ID = 'Zx9QwErTyUiOpAsDfGh1'; // id do comprovante do recebimento (link público /c/<academia>/<id>), no mesmo corpo
```

2. No objeto `MARCAS`, logo depois de `'nascimento do aluno (corpo)': NASC_BODY,`, acrescente:

```js
  'id do comprovante (corpo)': COMPROVANTE_ID,
```

3. Na linha do `corpoMatch`, troque `birthDate: NASC_BODY, marca: CORPO_MARCA };` por `birthDate: NASC_BODY, comprovanteId: COMPROVANTE_ID, marca: CORPO_MARCA };`.

4. Na mensagem final, troque `'Sentry não recebe a chave do Zap, a chave do Resend, telefone, CPF nem nascimento, e a sabotagem prova que esta verificação enxergaria se recebesse.'` por `'Sentry não recebe a chave do Zap, a chave do Resend, telefone, CPF, nascimento nem o id do comprovante, e a sabotagem prova que esta verificação enxergaria se recebesse.'`.

Run: `npm run verificar:sentry`
Expected: as duas rodadas OK (a normal sem marca, a sabotagem vazando).

- [ ] **Step 2: Atualize o CLAUDE.md**

Na seção "## Financeiro do cliente", logo antes da linha `## Financeiro da academia (tela)` (depois do item de multa e juros do plano 1), acrescente:

```markdown
- **O comprovante do recebimento (Financeiro C, PR 2;** spec `docs/superpowers/specs/2026-12-01-financeiro-c-comprovante-acrescimo-taxa-design.md`, Parte 2; plano `docs/superpowers/plans/2026-12-01-financeiro-c-02-comprovante.md`; mockup `docs/superpowers/specs/mockups/2026-12-01-financeiro-c-comprovante.html`, desenhos A e C).
  - **O documento:** `stronix_comprovantes/{id automático}` (`COMPROVANTES_PATH`), uma cópia que não muda: `codigo` (`REC-AAAAMMDD-XXXX`, a data do recebimento e os 4 primeiros do id), `status` (`valido` ou `cancelado`), o nome do aluno, o plano, as linhas (`itens`, com o pago, a multa e os juros de cada título), a dispensa (só `{ motivo }`), o total, a forma, a data, quem recebeu e os `tituloIds`. Nunca CPF, telefone nem endereço do aluno. A conta mora em `src/lib/financeiro/comprovante.js`, puro, que a `api/` também lê.
  - **Quando nasce:** o `receberTitulos` grava o comprovante no fim da mesma transação, com uma linha por título pago, e devolve `{ comprovante }` (a cópia com o `id`). O `plano` chega de quem chama (`contrato?.planName`). O recebimento antigo ganha "Gerar comprovante" no Ver recebimento (`gerarComprovante`, em `comprovantesWrites.js`): um título só, com os dados do recebimento gravado, e "Recebido por" é quem está no recebimento.
  - **O Desfazer recebimento** acha o comprovante por `array-contains` em `tituloIds` (fora da transação) e o cancela lá dentro, com o motivo do estorno. O comprovante de vários títulos é cancelado e refeito com os títulos que continuam pagos.
  - **No app:** o fim do Receber mostra o código e os botões Enviar (o `ConversarMenu` com `rotulo="Enviar"`, WhatsApp ou Stronizap, mensagem pronta com o link, nunca enviada sozinha), Imprimir (abre a página pública em outra aba) e Fechar (`data-slot="recibo-fechar"`, o único que chama o `onDone`). O Ver recebimento mostra o mesmo, achado por `buscarComprovanteDoTitulo`. Os botões são o `ComprovanteAcoes` (`src/components/financeiro/`).
  - **A página pública** `/c/<academia>/<id>` é decidida no `App()`, fora do roteador, como o `/avaliar` (`comprovanteRouteOf`), dentro de uma `ScreenErrorBoundary`, e `c` é palavra reservada de academia. Ela lê pela ação `comprovante-info` da `api/tenant-resolve.js` (`api/_comprovantePublico.js`, sem função nova): academia inexistente, suspensa, arquivada ou sem o módulo, id fora do formato e comprovante de outra academia dão `{ found: false }`. A resposta leva só o que a página desenha: sem ids internos, sem o motivo da dispensa nem do cancelamento, e só a cidade e a UF (rua e número ficam no subdocumento privado). Limite de 60 pedidos por IP a cada 5 minutos. O desenho é o recibo claro (A4) e, pelo botão "Cupom 80 mm", o cupom térmico (`@page { size: 80mm auto }`); na impressão os botões somem. O título da aba é "Comprovante · <academia>", sem o aluno.
  - **Regra** (`firestore.rules`): lê quem é da academia com o módulo, menos o professor; cria quem vende, com exatamente as chaves do `CHAVES_DO_COMPROVANTE`, `status == 'valido'`, `cancelamento == null`, o `criadoEm` do servidor e o primeiro título da lista pago, do mesmo lead e do mesmo contrato no fim do lote (`getAfter`); só o gestor cancela (`comprovanteCancelado()`, só o `status` e o `cancelamento`); ninguém apaga. Risco aceito: a regra não refaz a soma.
  - **Sentry:** o id no caminho vira `/c/<academia>/:comprovanteId` (`sentryScrub.js`), e o `verificar:sentry` planta o id no corpo.
  - **Testes:** `comprovante.test.js`, `comprovantesWrites.test.js`, `comprovantesRules.test.js`, `titulosWrites.test.js`, `comprovanteRoute.test.js`, `api/__tests__/comprovantePublico.test.js` e, em jsdom, `comprovanteScreen.behavior.test.js`, `comprovanteAcoes.behavior.test.js`, `receberComprovante.behavior.test.js` e `verRecebimentoComprovante.behavior.test.js`.
```

- [ ] **Step 3: Rode tudo**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde.

- [ ] **Step 4: Commit**

```bash
git add scripts/verificar-vazamento-sentry.js CLAUDE.md
git commit -m "docs: comprovante do recebimento no CLAUDE.md e o id no verificar:sentry

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Antes do merge (quem coordena, não o subagente)

1. Trazer a `origin/main` (já com o PR 1 de multa e juros) para o branch e rodar `npm run lint && npm test && npm run verificar:sentry && npm run build` de novo.
2. Conferir no console do Firebase que não existe `tenants/c` (decisão 15). Se existir, parar e falar com o Johnny antes de seguir.
3. Com o OK do Johnny, publicar a regra nova de `stronix_comprovantes` no console (ou pelo SDK de administrador, como nos PRs do Financeiro) e anotar o ruleset novo e o anterior. Sem a regra publicada, todo Receber cai em permission-denied, porque a transação passa a criar o comprovante, e o Desfazer também, porque ele consulta `stronix_comprovantes` antes da transação.
4. O `verificar:sentry` precisa passar com o id do comprovante plantado (Task 12). O id é a chave do link público, que mostra o nome do aluno e o valor pago: confira também, num evento real do Preview, que o caminho `/c/...` chega ao Sentry como `:comprovanteId`.
5. No Preview, com uma academia de teste: receber uma parcela, abrir o link do comprovante numa janela anônima, imprimir em A4 e no cupom, desfazer o recebimento e ver o "cancelado em", e gerar o comprovante de um recebimento antigo.
6. Só então pedir o merge.
