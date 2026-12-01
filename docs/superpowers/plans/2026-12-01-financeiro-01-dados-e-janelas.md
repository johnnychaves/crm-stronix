# Financeiro da academia, PR 1: dados e janelas

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para implementar este plano tarefa por tarefa. Os passos usam checkbox (`- [ ]`).

**Objetivo:** dar ao título três caminhos novos (trocar o vencimento, renegociar parcelas de um contrato e lançar uma cobrança à mão, avulsa ou num contrato), com as três janelas abertas pelo menu ⋯ e pelo botão Nova cobrança da aba Financeiro da ficha, e deixar prontas as contas puras que a tela Financeiro (PR 2) vai usar.

**Arquitetura:**
- **Contas puras** em `src/lib/financeiro/cobranca.js` (novo): fila de cobrança, frase e mensagem do Conversar, A receber por dia, caixa do dia, renegociação, validação das três janelas e os textos da linha do tempo. Só importa `./titulos.js` e `../format.js`.
- **Gravações** em `src/lib/financeiro/titulosWrites.js`: `trocarVencimento` e `renegociar` numa transação que relê os títulos; `lancarCobranca` num lote. A maior `ordem` do contrato sai de uma consulta antes da transação, porque transação no navegador não faz consulta.
- **Regra** de `stronix_titulos`: criar aceita `descricao`, `renegociacaoId` e `renegociadoDe`; o update ganha `vencimentoTrocado()` e `tituloRenegociado()`, os dois para quem vende. **Publicar no console antes do merge.**
- **Janelas** em `src/modals/`, sobre o `PopupShell` da Meta: `TrocarVencimentoModal`, `RenegociarModal` e `NovaCobrancaModal`.
- **Em volta:** a aba Financeiro da ficha ganha o menu ⋯ para quem vende, o botão Nova cobrança e o bloco Avulsas; o aviso "Parcela vencida" passa a tratar a avulsa; Meta de Receita e Comissões ganham teste de regressão (o código já faz o que a spec pede).

**Tech Stack:** React 19, Vite, Firebase Firestore (SDK web), Vitest (jsdom nos testes de tela), Tailwind v4, shadcn/ui (Radix).

**Spec:** `docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md`, só o PR 1 da seção "Divisão em PRs". **Mockup:** `docs/superpowers/specs/mockups/2026-12-01-financeiro-contas-a-receber.html`, aba "Ações". A tela Financeiro (rota, menu, abas e fila) é o PR 2 e **não entra aqui**.

---

## Decisões deste plano

1. **Ordem dos títulos novos.** `proximaOrdem(db, contratoId)` lê os títulos do contrato por `where('contratoId', '==', id)` (campo único, índice automático) antes da gravação e devolve a maior `ordem` mais um. Duas gravações no mesmo instante podem repetir a ordem; aceito, porque a ordem só organiza a tabela.
2. **O texto do título na frase.** `nomeDoTitulo` (em `titulos.js`) só põe "parcela" na frente do rótulo numerado ("2 de 10"). "Renegociação 1 de 3", "Diferença" e "Avulsa" ficam como estão. Os rótulos de hoje (`Entrada`, `Restante`, `Parcela única`, `N de M`) não mudam de texto.
3. **A avulsa no meio das frases** usa a descrição: o recebimento diz "Reavaliação física recebida: …", e o restante da avulsa copia a `descricao` (a regra exige descrição quando não há contrato).
4. **"3x de R$ 80,59" da spec não existe**: a divisão da venda põe o resto dos centavos na primeira (R$ 80,60 e 2x de R$ 80,58). O texto diz `3x de R$ 80,00` quando as parcelas são iguais e `3x (R$ 80,60 e 2x de R$ 80,58)` quando não são (`vezesTexto`).
5. **Mensagem do Conversar na avulsa.** "do seu Reavaliação física" não funciona em português; a avulsa diz "da cobrança de R$ 69,00 (Reavaliação física), que venceu em 20/11".
6. **Troca de vencimento** recusa também quando o vencimento mudou com a janela aberta (o título lido não tem mais o vencimento que a janela mostrou).
7. **O motivo da renegociação** vai para o cancelamento com os espaços e quebras de linha juntados num espaço, porque a regra confere `matches('Renegociada: .+')` e o `.` do RE2 não pega quebra de linha.
8. **Na ficha**, o Renegociar abre com a parcela clicada marcada (as "vencidas do item" são da fila, no PR 2).
9. **Erros nas janelas.** O que falta vai no rodapé (`role="status"` do `PopupShell`); a recusa da gravação vai num parágrafo `role="alert"` no corpo, e a janela não fecha. A recusa do título que mudou tem a mensagem "Essa parcela mudou. Feche e abra de novo." (`code: 'nao-aberto'`).
10. **As gravações aceitam `agora`** (opcional, padrão `new Date()`), para os testes fixarem o dia de Brasília.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/financeiro/titulos.js` | `nomeDoTitulo` só prefixa "parcela" no rótulo numerado |
| `src/lib/financeiro/cobranca.js` (novo) | `itensDaFila`, `fraseDoItem`, `mensagemDeCobranca`, `agruparPorVencimento`, `caixaDoDia`, `problemaTrocaVencimento`, `problemaRenegociacao`, `problemaNovaCobranca`, `parcelasDaRenegociacao`, `vezesTexto`, `descontoDaRenegociacao`, `somaDosTitulos`, `comNomeNaTela`, `textoDaTrocaDeVencimento`, `textoDaRenegociacao`, `textoDaCobranca`, `chaveDoItem` |
| `src/lib/financeiro/titulosWrites.js` | `trocarVencimento`, `renegociar`, `lancarCobranca`, `proximaOrdem`; o restante da avulsa leva a `descricao` |
| `firestore.rules` | bloco `stronix_titulos`: `descricaoOk`, `novaDaRenegociacao`, `vencimentoTrocado`, `tituloRenegociado`, create e update |
| `src/components/dailygoal/popup/popupKit.js` | `POPUP_ALERT`, a classe da recusa nas janelas |
| `src/modals/TrocarVencimentoModal.jsx` (novo) | a janela Trocar vencimento |
| `src/modals/RenegociarModal.jsx` (novo) | a janela Renegociar |
| `src/modals/NovaCobrancaModal.jsx` (novo) | a janela Nova cobrança, com e sem cliente |
| `src/components/profile/financeiro/FinanceiroTab.jsx` | menu ⋯ de quem vende, botão Nova cobrança, bloco Avulsas |
| `src/lib/inicio/avisosNovos.js` | a avulsa vencida avisa o gestor e quem a criou |
| `src/lib/metas/medir.js`, `src/lib/comissoes/calcular.js` | só o comentário do cabeçalho (o código já trata a avulsa) |
| `CLAUDE.md` | subseção nova em "Financeiro do cliente" |
| testes | `cobranca.test.js` (novo), `titulosWrites.test.js`, `titulosRules.test.js`, `cobrancaJanelas.behavior.test.js` (novo), `financeiroTab.test.js`, `financeiroAcoes.behavior.test.js`, `medir.test.js`, `comissoesCalcular.test.js`, `avisosNovos.test.js`, `financeiroLinhaDoTempo.test.js` |

---

### Tarefa 1: o nome do título na frase

**Files:**
- Modify: `src/lib/financeiro/titulos.js:163-167`
- Create: `src/lib/__tests__/cobranca.test.js`

- [ ] **Passo 1: o teste que falha.** Criar `src/lib/__tests__/cobranca.test.js`:

```js
// src/lib/__tests__/cobranca.test.js
// As contas do Financeiro da academia (spec 2026-12-01-financeiro-contas-a-receber):
// a fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { textoDoRecebimento, textoDoEstorno, tituloLegivel } from '../financeiro/titulos.js';

describe('o nome do título na frase', () => {
  it('só o rótulo numerado ganha "parcela"', () => {
    expect(tituloLegivel('2 de 10')).toBe('Parcela 2 de 10');
    expect(tituloLegivel('Entrada')).toBe('Entrada');
    expect(tituloLegivel('Restante')).toBe('Restante');
    expect(tituloLegivel('Parcela única')).toBe('Parcela única');
    expect(tituloLegivel('Renegociação 1 de 3')).toBe('Renegociação 1 de 3');
    expect(tituloLegivel('Diferença')).toBe('Diferença');
  });

  it('o recebimento e o estorno de antes não mudam, e a avulsa fala pela descrição', () => {
    expect(textoDoRecebimento({ rotulo: '2 de 10', valorCentavos: 27390, forma: 'Pix' })).toBe('Parcela 2 de 10 recebida: R$ 273,90 no Pix.');
    expect(textoDoRecebimento({ rotulo: 'Reavaliação física', valorCentavos: 6900, forma: 'Pix' })).toBe('Reavaliação física recebida: R$ 69,00 no Pix.');
    expect(textoDoEstorno({ rotulo: '2 de 10', valorCentavos: 27390, motivo: 'engano' })).toBe('Recebimento desfeito: parcela 2 de 10, R$ 273,90. Motivo: engano.');
  });
});

describe('cobranca.js', () => {
  it('não importa pacote nem firebase', () => {
    const src = readFileSync(new URL('../financeiro/cobranca.js', import.meta.url), 'utf8');
    expect(src).not.toMatch(/import\s*\(|^\s*import\s+['"]/m);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect(imports.filter((p) => !p.startsWith('.'))).toEqual([]);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: FAIL em "Renegociação 1 de 3" (sai "Parcela Renegociação 1 de 3") e no teste de importação (o arquivo `cobranca.js` ainda não existe).

- [ ] **Passo 3: a correção.** Em `src/lib/financeiro/titulos.js`, trocar as linhas 163 a 165:

```js
// O título no meio da frase: "parcela 2 de 10" para o rótulo numerado, e o
// rótulo como está para os outros ("Entrada", "Restante", "Parcela única",
// "Renegociação 1 de 3", "Diferença").
const nomeDoTitulo = (rotulo) => (/^\d+ de \d+$/.test(String(rotulo || '')) ? `parcela ${rotulo}` : String(rotulo || ''));
```

E criar `src/lib/financeiro/cobranca.js` só com o cabeçalho e os imports (as funções entram nas tarefas 2 a 4):

```js
// src/lib/financeiro/cobranca.js
// As contas do Financeiro da academia (spec
// docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md): a
// fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo. Valores em centavos inteiros, datas em texto AAAA-MM-DD do
// dia de Brasília. Puro: só importa ./titulos.js e ../format.js, que não
// importam pacote (o cobranca.test.js confere).
import { fmtBRL } from '../format.js';
import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO } from './titulos.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmm = (iso) => (ISO_RE.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const motivoLimpo = (m) => String(m || '').trim().replace(/\.+$/, '');

export const somaDosTitulos = (lista) => (lista || []).reduce((s, t) => s + (Number(t?.valorCentavos) || 0), 0);
```

(O lint reclama de import sem uso até a Tarefa 2; rode o lint só no fim da Tarefa 4.)

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js src/lib/__tests__/titulos.test.js src/lib/__tests__/titulosWrites.test.js`
Expected: PASS.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/financeiro/titulos.js src/lib/financeiro/cobranca.js src/lib/__tests__/cobranca.test.js
git commit -m "$(cat <<'EOF'
feat: nome do título na frase só prefixa parcela no rótulo numerado

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 2: a fila, a frase e a mensagem do Conversar

**Files:**
- Modify: `src/lib/financeiro/cobranca.js`
- Test: `src/lib/__tests__/cobranca.test.js`

- [ ] **Passo 1: os testes que falham.** Acrescentar ao import do topo do `cobranca.test.js`:

```js
import { fraseDoItem, itensDaFila, mensagemDeCobranca } from '../financeiro/cobranca.js';
```

E, no fim do arquivo:

```js
const HOJE = '2026-12-01';
const titulosDaFila = [
  { id: 'a1', leadId: 'l1', contratoId: 'k1', ordem: 3, valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' },
  { id: 'a2', leadId: 'l1', contratoId: 'k1', ordem: 4, valorCentavos: 27390, vencimento: '2026-11-25', status: 'aberto' },
  // Vence depois de hoje: não está vencida.
  { id: 'a3', leadId: 'l1', contratoId: 'k1', ordem: 5, valorCentavos: 27390, vencimento: '2026-12-10', status: 'aberto' },
  { id: 'b1', leadId: 'l2', contratoId: 'k2', ordem: 0, valorCentavos: 12088, vencimento: '2026-11-10', status: 'aberto' },
  { id: 'c1', leadId: 'l1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-11-20', status: 'aberto' },
  // Paga e vencendo hoje: ficam fora.
  { id: 'd1', leadId: 'l3', contratoId: 'k3', ordem: 0, valorCentavos: 50000, vencimento: '2026-11-01', status: 'pago' },
  { id: 'e1', leadId: 'l4', contratoId: 'k4', ordem: 0, valorCentavos: 9900, vencimento: HOJE, status: 'aberto' },
];
const contratosById = new Map([['k1', { id: 'k1', planName: 'Clube+ Flow' }], ['k2', { id: 'k2', planName: 'Clube+ Start' }]]);

describe('a fila de cobrança', () => {
  it('um item por cliente e contrato, as avulsas à parte, do mais antigo para o mais novo e, no empate, o maior valor', () => {
    const fila = itensDaFila(titulosDaFila, { hoje: HOJE, contratosById });
    expect(fila.map((i) => i.chave)).toEqual(['l1:k1', 'l2:k2', 'l1:avulsa']);
    expect(fila[0]).toMatchObject({
      leadId: 'l1', contratoId: 'k1', totalCentavos: 54780, maisAntigo: '2026-11-10', diasAtraso: 21,
      contrato: { planName: 'Clube+ Flow' }, descricao: null,
    });
    expect(fila[0].titulos.map((t) => t.id)).toEqual(['a1', 'a2']);
    expect(fila[2]).toMatchObject({ contratoId: null, descricao: 'Reavaliação física', totalCentavos: 6900, diasAtraso: 11, contrato: null });
  });

  it('sem nada vencido, a fila é vazia', () => {
    expect(itensDaFila([titulosDaFila[2], titulosDaFila[6]], { hoje: HOJE, contratosById })).toEqual([]);
  });

  it('a frase do Agora', () => {
    const fila = itensDaFila(titulosDaFila, { hoje: HOJE, contratosById });
    expect(fraseDoItem(fila[0])).toBe('2 parcelas vencidas, a mais antiga há 21 dias, R$ 547,80.');
    expect(fraseDoItem(fila[1])).toBe('A parcela venceu há 21 dias, R$ 120,88.');
    expect(fraseDoItem(fila[2])).toBe('A cobrança venceu há 11 dias, R$ 69,00.');
    expect(fraseDoItem({ contratoId: 'k', titulos: [{}], diasAtraso: 1, totalCentavos: 100 })).toBe('A parcela venceu há 1 dia, R$ 1,00.');
    expect(fraseDoItem({ contratoId: null, titulos: [{}, {}], diasAtraso: 3, totalCentavos: 100 })).toBe('2 cobranças vencidas, a mais antiga há 3 dias, R$ 1,00.');
  });
});

describe('a mensagem do Conversar', () => {
  const uma = { contratoId: 'k1', titulos: [{}], totalCentavos: 27390, maisAntigo: '2026-11-10' };
  const tres = { contratoId: 'k1', titulos: [{}, {}, {}], totalCentavos: 82170, maisAntigo: '2026-11-10' };
  const avulsa = { contratoId: null, descricao: 'Reavaliação física', titulos: [{}], totalCentavos: 6900, maisAntigo: '2026-11-20' };

  it('uma parcela e várias, como na spec', () => {
    expect(mensagemDeCobranca(uma, { primeiroNome: 'Carla', planoNome: 'Clube+ Flow' }))
      .toBe('Oi, Carla! Tudo bem? Passando para lembrar da parcela de R$ 273,90 do seu Clube+ Flow, que venceu em 10/11. Posso te ajudar a acertar?');
    expect(mensagemDeCobranca(tres, { primeiroNome: 'Carla', planoNome: 'Clube+ Flow' }))
      .toBe('Oi, Carla! Tudo bem? Passando para lembrar das 3 parcelas do seu Clube+ Flow, que somam R$ 821,70. A mais antiga venceu em 10/11. Posso te ajudar a acertar?');
  });

  it('na avulsa, a descrição no lugar do plano', () => {
    expect(mensagemDeCobranca(avulsa, { primeiroNome: 'Paula' }))
      .toBe('Oi, Paula! Tudo bem? Passando para lembrar da cobrança de R$ 69,00 (Reavaliação física), que venceu em 20/11. Posso te ajudar a acertar?');
    expect(mensagemDeCobranca({ ...avulsa, titulos: [{}, {}], totalCentavos: 13800 }, { primeiroNome: 'Paula' }))
      .toBe('Oi, Paula! Tudo bem? Passando para lembrar das 2 cobranças (Reavaliação física), que somam R$ 138,00. A mais antiga venceu em 20/11. Posso te ajudar a acertar?');
  });

  it('sem nome e sem plano, a frase continua inteira', () => {
    expect(mensagemDeCobranca(uma)).toBe('Oi! Tudo bem? Passando para lembrar da parcela de R$ 273,90, que venceu em 10/11. Posso te ajudar a acertar?');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: FAIL com "itensDaFila is not a function" (ou equivalente).

- [ ] **Passo 3: a implementação.** Acrescentar ao fim de `src/lib/financeiro/cobranca.js`:

```js
// ---- A fila de cobrança (aba Cobrar) ----

// Um item por cliente e contrato; as avulsas do cliente formam um item à parte.
export const chaveDoItem = (t) => `${t.leadId}:${t.contratoId || 'avulsa'}`;
const contratoDe = (contratosById, id) => {
  if (!id || !contratosById) return null;
  return (contratosById instanceof Map ? contratosById.get(id) : contratosById[id]) || null;
};

// `titulos`: os em aberto (a consulta das vencidas). `contratosById`: Map (ou
// objeto) id -> contrato, para o plano e quem vendeu. Devolve os itens do mais
// antigo para o mais novo e, no empate, do maior valor para o menor.
export function itensDaFila(titulos, { hoje, contratosById } = {}) {
  const grupos = new Map();
  for (const t of titulos || []) {
    if (t?.status !== STATUS_TITULO.ABERTO || !ISO_RE.test(t.vencimento || '') || t.vencimento >= hoje) continue;
    const chave = chaveDoItem(t);
    if (!grupos.has(chave)) grupos.set(chave, []);
    grupos.get(chave).push(t);
  }
  return [...grupos.entries()]
    .map(([chave, lista]) => {
      const ordenados = lista.slice().sort((a, b) => a.vencimento.localeCompare(b.vencimento) || (a.ordem ?? 0) - (b.ordem ?? 0));
      const primeiro = ordenados[0];
      return {
        chave,
        leadId: primeiro.leadId,
        contratoId: primeiro.contratoId || null,
        contrato: contratoDe(contratosById, primeiro.contratoId),
        descricao: primeiro.contratoId ? null : primeiro.descricao || null,
        titulos: ordenados,
        totalCentavos: somaDosTitulos(ordenados),
        maisAntigo: primeiro.vencimento,
        diasAtraso: diasDeAtraso(primeiro, hoje),
      };
    })
    .sort((a, b) => a.maisAntigo.localeCompare(b.maisAntigo) || b.totalCentavos - a.totalCentavos || a.chave.localeCompare(b.chave));
}

// "A parcela venceu há 21 dias, R$ 273,90." ou "3 parcelas vencidas, a mais
// antiga há 21 dias, R$ 821,70.". Na avulsa, "cobrança".
export function fraseDoItem(item) {
  const n = item.titulos.length;
  const dias = plural(item.diasAtraso, 'dia', 'dias');
  const avulsa = !item.contratoId;
  if (n === 1) return `${avulsa ? 'A cobrança' : 'A parcela'} venceu há ${dias}, ${brl(item.totalCentavos)}.`;
  return `${n} ${avulsa ? 'cobranças vencidas' : 'parcelas vencidas'}, a mais antiga há ${dias}, ${brl(item.totalCentavos)}.`;
}

// A mensagem pronta do Conversar (decisão 8 da spec). Entra na caixa e nunca é
// enviada sozinha. Na avulsa, a descrição entra entre parênteses (decisão 5 do
// plano: "do seu Reavaliação física" não funciona).
export function mensagemDeCobranca(item, { primeiroNome = '', planoNome = '' } = {}) {
  const oi = primeiroNome ? `Oi, ${primeiroNome}! Tudo bem?` : 'Oi! Tudo bem?';
  const n = item.titulos.length;
  const total = brl(item.totalCentavos);
  const quando = ddmm(item.maisAntigo);
  let corpo;
  if (!item.contratoId) {
    const desc = planoNome || item.descricao;
    const de = desc ? ` (${desc})` : '';
    corpo = n === 1
      ? `da cobrança de ${total}${de}, que venceu em ${quando}.`
      : `das ${n} cobranças${de}, que somam ${total}. A mais antiga venceu em ${quando}.`;
  } else {
    const doPlano = planoNome ? ` do seu ${planoNome}` : '';
    corpo = n === 1
      ? `da parcela de ${total}${doPlano}, que venceu em ${quando}.`
      : `das ${n} parcelas${doPlano}, que somam ${total}. A mais antiga venceu em ${quando}.`;
  }
  return `${oi} Passando para lembrar ${corpo} Posso te ajudar a acertar?`;
}
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: PASS.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/financeiro/cobranca.js src/lib/__tests__/cobranca.test.js
git commit -m "$(cat <<'EOF'
feat: fila de cobrança, frase do Agora e mensagem do Conversar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 3: o A receber por dia e o caixa do dia

**Files:**
- Modify: `src/lib/financeiro/cobranca.js`
- Test: `src/lib/__tests__/cobranca.test.js`

- [ ] **Passo 1: os testes que falham.** Acrescentar `agruparPorVencimento` e `caixaDoDia` ao import de `../financeiro/cobranca.js` e, no fim do arquivo:

```js
describe('o A receber por dia', () => {
  const lista = [
    { id: 'x1', status: 'aberto', valorCentavos: 10000, vencimento: '2026-12-01' },
    { id: 'x2', status: 'aberto', valorCentavos: 5000, vencimento: '2026-12-02' },
    { id: 'x3', status: 'aberto', valorCentavos: 20000, vencimento: '2026-12-01' },
    { id: 'x4', status: 'aberto', valorCentavos: 3000, vencimento: '2026-12-05' },
    { id: 'x5', status: 'pago', valorCentavos: 9000, vencimento: '2026-12-01' },
  ];

  it('agrupa por dia, com o total, e diz Hoje e Amanhã', () => {
    const dias = agruparPorVencimento(lista, '2026-12-01');
    expect(dias.map((d) => [d.dia, d.rotulo, d.totalCentavos])).toEqual([
      ['2026-12-01', 'Hoje, 01/12', 30000],
      ['2026-12-02', 'Amanhã, 02/12', 5000],
      ['2026-12-05', '05/12', 3000],
    ]);
    expect(dias[0].titulos.map((t) => t.id)).toEqual(['x3', 'x1']);
  });

  it('o amanhã vira o mês e o ano', () => {
    expect(agruparPorVencimento([{ id: 'y', status: 'aberto', valorCentavos: 1, vencimento: '2027-01-01' }], '2026-12-31')[0].rotulo).toBe('Amanhã, 01/01');
  });
});

describe('o caixa do dia', () => {
  const pagos = [
    { id: 'p1', status: 'pago', recebimento: { valorCentavos: 27390, forma: 'Pix', porId: 'c1', porNome: 'Bia', registradoEm: new Date(2026, 11, 1, 9, 0) } },
    { id: 'p2', status: 'pago', recebimento: { valorCentavos: 10000, forma: 'Dinheiro', porId: 'g1', porNome: 'Johnny', registradoEm: { toMillis: () => new Date(2026, 11, 1, 10, 30).getTime() } } },
    { id: 'p3', status: 'pago', recebimento: { valorCentavos: 5000, forma: 'Pix', porId: 'g1', porNome: 'Johnny', registradoEm: new Date(2026, 11, 1, 11, 0) } },
    // Desfeito: volta a aberto e sai do caixa.
    { id: 'p4', status: 'aberto' },
  ];

  it('soma o total, por forma e por pessoa, e lista os recebimentos do mais novo para o mais antigo', () => {
    const c = caixaDoDia(pagos);
    expect(c.totalCentavos).toBe(42390);
    expect(c.porForma).toEqual([{ forma: 'Pix', totalCentavos: 32390 }, { forma: 'Dinheiro', totalCentavos: 10000 }]);
    expect(c.porPessoa).toEqual([
      { porId: 'c1', porNome: 'Bia', totalCentavos: 27390 },
      { porId: 'g1', porNome: 'Johnny', totalCentavos: 15000 },
    ]);
    expect(c.recebimentos.map((t) => t.id)).toEqual(['p3', 'p2', 'p1']);
  });

  it('dia vazio', () => {
    expect(caixaDoDia([])).toEqual({ totalCentavos: 0, porForma: [], porPessoa: [], recebimentos: [] });
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: FAIL com "agruparPorVencimento is not a function".

- [ ] **Passo 3: a implementação.** Acrescentar ao fim de `cobranca.js`:

```js
// ---- A receber por dia (aba A receber) ----

const diaSeguinte = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};

// Os títulos em aberto agrupados pelo dia do vencimento, do mais cedo para o
// mais tarde, com o total do dia. Dentro do dia, do maior valor para o menor.
export function agruparPorVencimento(titulos, hoje) {
  const amanha = diaSeguinte(hoje);
  const dias = new Map();
  for (const t of titulos || []) {
    if (t?.status !== STATUS_TITULO.ABERTO || !ISO_RE.test(t.vencimento || '')) continue;
    if (!dias.has(t.vencimento)) dias.set(t.vencimento, []);
    dias.get(t.vencimento).push(t);
  }
  return [...dias.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dia, lista]) => ({
      dia,
      rotulo: dia === hoje ? `Hoje, ${ddmm(dia)}` : dia === amanha ? `Amanhã, ${ddmm(dia)}` : ddmm(dia),
      totalCentavos: somaDosTitulos(lista),
      titulos: lista.slice().sort((a, b) => (Number(b.valorCentavos) || 0) - (Number(a.valorCentavos) || 0)),
    }));
}

// ---- Caixa do dia ----

const msDe = (v) => {
  if (typeof v?.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (typeof v?.seconds === 'number') return v.seconds * 1000;
  return 0;
};

// Os títulos pagos no dia (a consulta `recebimento.data == dia`). O desfeito
// volta a aberto e fica fora. Só relatório: não há fechamento do dia.
export function caixaDoDia(titulosPagos) {
  const recebimentos = (titulosPagos || [])
    .filter((t) => t?.status === STATUS_TITULO.PAGO && t.recebimento)
    .sort((a, b) => msDe(b.recebimento.registradoEm) - msDe(a.recebimento.registradoEm));
  const porForma = new Map();
  const porPessoa = new Map();
  let totalCentavos = 0;
  for (const t of recebimentos) {
    const r = t.recebimento;
    const v = Number(r.valorCentavos) || 0;
    totalCentavos += v;
    porForma.set(r.forma, (porForma.get(r.forma) || 0) + v);
    const chave = r.porId || '';
    const p = porPessoa.get(chave) || { porId: r.porId ?? null, porNome: r.porNome || 'Sem nome', totalCentavos: 0 };
    p.totalCentavos += v;
    porPessoa.set(chave, p);
  }
  return {
    totalCentavos,
    porForma: [...porForma.entries()]
      .map(([forma, c]) => ({ forma, totalCentavos: c }))
      .sort((a, b) => b.totalCentavos - a.totalCentavos || FORMAS.indexOf(a.forma) - FORMAS.indexOf(b.forma)),
    porPessoa: [...porPessoa.values()].sort((a, b) => b.totalCentavos - a.totalCentavos || a.porNome.localeCompare(b.porNome)),
    recebimentos,
  };
}
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: PASS.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/financeiro/cobranca.js src/lib/__tests__/cobranca.test.js
git commit -m "$(cat <<'EOF'
feat: a receber por dia e caixa do dia

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 4: a validação das janelas, a renegociação e os textos da linha do tempo

**Files:**
- Modify: `src/lib/financeiro/cobranca.js`
- Test: `src/lib/__tests__/cobranca.test.js`

- [ ] **Passo 1: os testes que falham.** Acrescentar ao import de `../financeiro/cobranca.js`: `comNomeNaTela, descontoDaRenegociacao, parcelasDaRenegociacao, problemaNovaCobranca, problemaRenegociacao, problemaTrocaVencimento, textoDaCobranca, textoDaRenegociacao, textoDaTrocaDeVencimento, vezesTexto`. No fim do arquivo:

```js
describe('trocar vencimento', () => {
  const titulo = { status: 'aberto', vencimento: '2026-11-10' };
  const ok = { titulo, para: '2026-12-10', motivo: 'Recebe dia 10', hoje: HOJE };

  it('o que falta, na ordem', () => {
    expect(problemaTrocaVencimento({ ...ok, titulo: { ...titulo, status: 'pago' } })).toBe('Essa parcela não está mais em aberto.');
    expect(problemaTrocaVencimento({ ...ok, para: '' })).toBe('Escolha o novo vencimento.');
    expect(problemaTrocaVencimento({ ...ok, para: '2026-11-30' })).toBe('O novo vencimento é hoje ou depois.');
    expect(problemaTrocaVencimento({ ...ok, titulo: { ...titulo, vencimento: '2026-12-10' } })).toBe('O novo vencimento é igual ao atual.');
    expect(problemaTrocaVencimento({ ...ok, motivo: '  ' })).toBe('Escreva o motivo.');
    expect(problemaTrocaVencimento({ ...ok, motivo: 'x'.repeat(201) })).toBe('O motivo vai até 200 caracteres.');
    expect(problemaTrocaVencimento(ok)).toBe('');
    expect(problemaTrocaVencimento({ ...ok, para: HOJE })).toBe('');
  });

  it('o texto da linha do tempo', () => {
    expect(textoDaTrocaDeVencimento({ titulo: { contratoId: 'k1', rotulo: '3 de 10' }, de: '2026-11-10', para: '2026-12-10', motivo: 'Cliente recebe o salário dia 10.' }))
      .toBe('Vencimento da parcela 3 de 10 trocado de 10/11 para 10/12. Motivo: Cliente recebe o salário dia 10.');
    expect(textoDaTrocaDeVencimento({ titulo: { contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física' }, de: '2026-11-20', para: '2026-12-05', motivo: 'Pediu' }))
      .toBe('Vencimento de Reavaliação física trocado de 20/11 para 05/12. Motivo: Pediu.');
    expect(textoDaTrocaDeVencimento({ titulo: { contratoId: 'k1', rotulo: 'Entrada' }, de: '2026-09-05', para: '2026-12-10', motivo: 'x' }))
      .toBe('Vencimento de Entrada trocado de 05/09 para 10/12. Motivo: x.');
  });
});

describe('renegociar', () => {
  const r5 = { id: 'r5', contratoId: 'k1', status: 'aberto', valorCentavos: 12088, vencimento: '2026-11-15' };
  const r6 = { id: 'r6', contratoId: 'k1', status: 'aberto', valorCentavos: 12088, vencimento: '2026-12-15' };
  const ok = { titulos: [r5, r6], totalCentavos: 24176, vezes: 3, primeiroVencimento: '2026-12-05', motivo: 'Desemprego', hoje: HOJE };

  it('o que falta, na ordem', () => {
    expect(problemaRenegociacao({ ...ok, titulos: [] })).toBe('Marque ao menos uma parcela.');
    expect(problemaRenegociacao({ ...ok, titulos: [r5, r5] })).toBe('Uma parcela foi marcada duas vezes.');
    expect(problemaRenegociacao({ ...ok, titulos: [r5, { ...r6, status: 'pago' }] })).toBe('Só parcelas em aberto entram na renegociação.');
    expect(problemaRenegociacao({ ...ok, titulos: [r5, { ...r6, contratoId: 'k2' }] })).toBe('As parcelas precisam ser do mesmo contrato.');
    expect(problemaRenegociacao({ ...ok, titulos: [{ ...r5, contratoId: null }] })).toBe('As parcelas precisam ser do mesmo contrato.');
    const muitas = Array.from({ length: 25 }, (_, i) => ({ ...r5, id: `m${i}` }));
    expect(problemaRenegociacao({ ...ok, titulos: muitas })).toBe('Marque no máximo 24 parcelas.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: null })).toBe('Informe o novo total.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: 0 })).toBe('Informe o novo total.');
    expect(problemaRenegociacao({ ...ok, vezes: 25 })).toBe('Escolha de 1 a 24 parcelas.');
    expect(problemaRenegociacao({ ...ok, totalCentavos: 2, vezes: 3 })).toBe('Cada parcela precisa de pelo menos R$ 0,01.');
    expect(problemaRenegociacao({ ...ok, primeiroVencimento: '' })).toBe('Escolha o primeiro vencimento.');
    expect(problemaRenegociacao({ ...ok, primeiroVencimento: '2026-11-30' })).toBe('O primeiro vencimento é hoje ou depois.');
    expect(problemaRenegociacao({ ...ok, motivo: '' })).toBe('Escreva o motivo.');
    expect(problemaRenegociacao({ ...ok, motivo: 'x'.repeat(201) })).toBe('O motivo vai até 200 caracteres.');
    expect(problemaRenegociacao(ok)).toBe('');
    // Juros e desconto valem: o total é livre.
    expect(problemaRenegociacao({ ...ok, totalCentavos: 99999 })).toBe('');
  });

  it('as parcelas novas dividem como a venda, com o rótulo da renegociação', () => {
    expect(parcelasDaRenegociacao({ totalCentavos: 24176, vezes: 3, primeiroVencimento: '2026-12-05' })).toEqual([
      { ordem: 0, valorCentavos: 8060, vencimento: '2026-12-05', rotulo: 'Renegociação 1 de 3' },
      { ordem: 1, valorCentavos: 8058, vencimento: '2027-01-05', rotulo: 'Renegociação 2 de 3' },
      { ordem: 2, valorCentavos: 8058, vencimento: '2027-02-05', rotulo: 'Renegociação 3 de 3' },
    ]);
  });

  it('o texto das vezes e o desconto', () => {
    expect(vezesTexto(24000, 3)).toBe('3x de R$ 80,00');
    expect(vezesTexto(24176, 3)).toBe('3x (R$ 80,60 e 2x de R$ 80,58)');
    expect(vezesTexto(10000, 1)).toBe('1x de R$ 100,00');
    expect(descontoDaRenegociacao([r5, r6], 20000)).toBe(4176);
    expect(descontoDaRenegociacao([r5, r6], 30000)).toBe(0);
  });

  it('o texto da linha do tempo', () => {
    expect(textoDaRenegociacao({ titulos: [r5, r6], totalCentavos: 24176, vezes: 3, primeiroVencimento: '2026-12-05', motivo: 'Ficou desempregado em novembro' }))
      .toBe('Renegociação de 2 parcelas (R$ 241,76) em 3x (R$ 80,60 e 2x de R$ 80,58), a primeira em 05/12. Motivo: Ficou desempregado em novembro.');
    expect(textoDaRenegociacao({ titulos: [r5], totalCentavos: 10000, vezes: 1, primeiroVencimento: '2026-12-05', motivo: 'Acordo.' }))
      .toBe('Renegociação de 1 parcela (R$ 120,88) em 1x de R$ 100,00, vencendo em 05/12. Motivo: Acordo.');
  });
});

describe('nova cobrança', () => {
  const ok = { leadId: 'l1', contratoId: null, descricao: 'Reavaliação física', rotulo: '', valorCentavos: 6900, vencimento: HOJE };

  it('o que falta, na ordem', () => {
    expect(problemaNovaCobranca({ ...ok, leadId: null })).toBe('Escolha o cliente.');
    expect(problemaNovaCobranca({ ...ok, contratoId: undefined })).toBe('Escolha de qual contrato é a cobrança.');
    expect(problemaNovaCobranca({ ...ok, descricao: ' ' })).toBe('Escreva a descrição.');
    expect(problemaNovaCobranca({ ...ok, descricao: 'x'.repeat(81) })).toBe('A descrição vai até 80 caracteres.');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: '', rotulo: '' })).toBe('Escreva o rótulo.');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: '', rotulo: 'x'.repeat(41) })).toBe('O rótulo vai até 40 caracteres.');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: 'x'.repeat(81), rotulo: 'Diferença' })).toBe('A descrição vai até 80 caracteres.');
    expect(problemaNovaCobranca({ ...ok, valorCentavos: null })).toBe('Informe o valor.');
    expect(problemaNovaCobranca({ ...ok, valorCentavos: 0 })).toBe('Informe o valor.');
    expect(problemaNovaCobranca({ ...ok, vencimento: '' })).toBe('Escolha o vencimento.');
    expect(problemaNovaCobranca(ok)).toBe('');
    expect(problemaNovaCobranca({ ...ok, contratoId: 'k1', descricao: '', rotulo: 'Diferença' })).toBe('');
  });

  it('o texto da linha do tempo', () => {
    expect(textoDaCobranca({ contratoId: null, descricao: 'Reavaliação física', rotulo: 'Avulsa', valorCentavos: 6900, vencimento: '2026-12-01' }))
      .toBe('Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.');
    expect(textoDaCobranca({ contratoId: 'k1', rotulo: 'Diferença', valorCentavos: 5000, vencimento: '2026-12-10' }))
      .toBe('Cobrança lançada: Diferença, R$ 50,00, vence 10/12.');
    expect(textoDaCobranca({ contratoId: 'k1', rotulo: 'Diferença', descricao: 'Ajuste do plano', valorCentavos: 5000, vencimento: '2026-12-10' }))
      .toBe('Cobrança lançada: Diferença (Ajuste do plano), R$ 50,00, vence 10/12.');
  });

  it('na tela, a avulsa mostra a descrição no lugar do rótulo', () => {
    expect(comNomeNaTela({ id: 'a', contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta' }).rotulo).toBe('Camiseta');
    const doContrato = { id: 'b', contratoId: 'k1', rotulo: '2 de 10' };
    expect(comNomeNaTela(doContrato)).toBe(doContrato);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js`
Expected: FAIL com "problemaTrocaVencimento is not a function".

- [ ] **Passo 3: a implementação.** Acrescentar ao fim de `cobranca.js`:

```js
// ---- As três janelas ----
// Cada `problema*` devolve o texto do que falta, ou '' quando dá para gravar.
// A gravação (titulosWrites.js) confere de novo.

const MOTIVO_MAX = 200;
const problemaDoMotivo = (motivo) => {
  const m = String(motivo || '').trim();
  if (!m) return 'Escreva o motivo.';
  if (m.length > MOTIVO_MAX) return `O motivo vai até ${MOTIVO_MAX} caracteres.`;
  return '';
};

export function problemaTrocaVencimento({ titulo, para, motivo, hoje }) {
  if (titulo?.status !== STATUS_TITULO.ABERTO) return 'Essa parcela não está mais em aberto.';
  if (!ISO_RE.test(para || '')) return 'Escolha o novo vencimento.';
  if (para < hoje) return 'O novo vencimento é hoje ou depois.';
  if (para === titulo.vencimento) return 'O novo vencimento é igual ao atual.';
  return problemaDoMotivo(motivo);
}

export const RENEGOCIACAO_MAX = 24;

export function problemaRenegociacao({ titulos, totalCentavos, vezes, primeiroVencimento, motivo, hoje }) {
  const lista = titulos || [];
  if (!lista.length) return 'Marque ao menos uma parcela.';
  if (new Set(lista.map((t) => t.id)).size !== lista.length) return 'Uma parcela foi marcada duas vezes.';
  if (lista.some((t) => t.status !== STATUS_TITULO.ABERTO)) return 'Só parcelas em aberto entram na renegociação.';
  const contratoId = lista[0].contratoId;
  if (!contratoId || lista.some((t) => t.contratoId !== contratoId)) return 'As parcelas precisam ser do mesmo contrato.';
  if (lista.length > RENEGOCIACAO_MAX) return `Marque no máximo ${RENEGOCIACAO_MAX} parcelas.`;
  if (!Number.isInteger(totalCentavos) || totalCentavos <= 0) return 'Informe o novo total.';
  if (!(Number.isInteger(vezes) && vezes >= 1 && vezes <= RENEGOCIACAO_MAX)) return `Escolha de 1 a ${RENEGOCIACAO_MAX} parcelas.`;
  if (totalCentavos < vezes) return 'Cada parcela precisa de pelo menos R$ 0,01.';
  if (!ISO_RE.test(primeiroVencimento || '')) return 'Escolha o primeiro vencimento.';
  if (primeiroVencimento < hoje) return 'O primeiro vencimento é hoje ou depois.';
  return problemaDoMotivo(motivo);
}

// `contratoId` undefined: ainda não escolheu; null: avulsa.
export function problemaNovaCobranca({ leadId, contratoId, descricao, rotulo, valorCentavos, vencimento }) {
  if (!leadId) return 'Escolha o cliente.';
  if (contratoId === undefined) return 'Escolha de qual contrato é a cobrança.';
  const desc = String(descricao || '').trim();
  if (contratoId === null && !desc) return 'Escreva a descrição.';
  if (contratoId) {
    const r = String(rotulo || '').trim();
    if (!r) return 'Escreva o rótulo.';
    if (r.length > 40) return 'O rótulo vai até 40 caracteres.';
  }
  if (desc.length > 80) return 'A descrição vai até 80 caracteres.';
  if (!Number.isInteger(valorCentavos) || valorCentavos <= 0) return 'Informe o valor.';
  if (!ISO_RE.test(vencimento || '')) return 'Escolha o vencimento.';
  return '';
}

// ---- Renegociação ----

// As parcelas novas: a divisão da venda (gerarParcelas: partes iguais, o resto
// dos centavos na primeira, um mês entre elas), com o rótulo "Renegociação 1 de 3".
export function parcelasDaRenegociacao({ totalCentavos, vezes, primeiroVencimento }) {
  const parcelas = gerarParcelas({ totalCentavos, vezes, primeiroVencimento });
  return parcelas.map((p) => ({ ...p, rotulo: `Renegociação ${p.ordem + 1} de ${parcelas.length}` }));
}

// "3x de R$ 80,00", ou "3x (R$ 80,60 e 2x de R$ 80,58)" quando a primeira leva
// o resto dos centavos (decisão 4 do plano).
export function vezesTexto(totalCentavos, vezes) {
  // A data não entra no texto; gerarParcelas só precisa de uma.
  const p = gerarParcelas({ totalCentavos, vezes, primeiroVencimento: '2000-01-01' });
  if (p.length === 1 || p[0].valorCentavos === p[1].valorCentavos) return `${p.length}x de ${brl(p[0].valorCentavos)}`;
  return `${p.length}x (${brl(p[0].valorCentavos)} e ${p.length - 1}x de ${brl(p[1].valorCentavos)})`;
}

export const descontoDaRenegociacao = (titulos, totalCentavos) => Math.max(0, somaDosTitulos(titulos) - (Number(totalCentavos) || 0));

// ---- Textos da linha do tempo (tipo `financeiro`, balde Contrato) ----

const nomeDaCobranca = (t) => (t?.contratoId ? t.rotulo : t?.descricao || t?.rotulo || '');

export function textoDaTrocaDeVencimento({ titulo, de, para, motivo }) {
  const alvo = titulo?.contratoId && /^\d+ de \d+$/.test(titulo.rotulo || '') ? `da parcela ${titulo.rotulo}` : `de ${nomeDaCobranca(titulo)}`;
  return `Vencimento ${alvo} trocado de ${ddmm(de)} para ${ddmm(para)}. Motivo: ${motivoLimpo(motivo)}.`;
}

export function textoDaRenegociacao({ titulos, totalCentavos, vezes, primeiroVencimento, motivo }) {
  const n = (titulos || []).length;
  const quando = vezes === 1 ? 'vencendo' : 'a primeira';
  return `Renegociação de ${plural(n, 'parcela', 'parcelas')} (${brl(somaDosTitulos(titulos))}) em ${vezesTexto(totalCentavos, vezes)}, ${quando} em ${ddmm(primeiroVencimento)}. Motivo: ${motivoLimpo(motivo)}.`;
}

export function textoDaCobranca({ contratoId, descricao, rotulo, valorCentavos, vencimento }) {
  const nome = contratoId ? (descricao ? `${rotulo} (${descricao})` : rotulo) : descricao;
  return `Cobrança lançada: ${nome}, ${brl(valorCentavos)}, vence ${ddmm(vencimento)}.`;
}

// O título como a tela mostra: na avulsa, a descrição no lugar do rótulo
// "Avulsa". Só para a tela; a gravação relê o documento.
export const comNomeNaTela = (t) => (t?.contratoId || !t?.descricao ? t : { ...t, rotulo: t.descricao });
```

- [ ] **Passo 4: rodar e ver passar, mais o lint.**

Run: `npx vitest run src/lib/__tests__/cobranca.test.js && npx eslint src/lib/financeiro/cobranca.js`
Expected: PASS e lint sem erro.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/financeiro/cobranca.js src/lib/__tests__/cobranca.test.js
git commit -m "$(cat <<'EOF'
feat: validação das janelas, renegociação e textos da linha do tempo

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 5: a gravação da troca de vencimento

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js`
- Test: `src/lib/__tests__/titulosWrites.test.js`

- [ ] **Passo 1: o Firestore falso aprende a consultar.** No `vi.mock('firebase/firestore', …)` de `titulosWrites.test.js`, acrescentar ao objeto devolvido (ao lado de `runTransaction`):

```js
    query: (col, ...condicoes) => ({ col, condicoes }),
    where: (campo, op, valor) => ({ campo, op, valor }),
    getDocs: async (q) => {
      const prefixo = `${q.col.path}/`;
      const docs = [...m.store.entries()]
        .filter(([p, d]) => p.startsWith(prefixo) && !p.slice(prefixo.length).includes('/') && q.condicoes.every((c) => d[c.campo] === c.valor))
        .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
      return { docs };
    },
```

E trocar a linha do import:

```js
const { receberTitulo, receberTitulos, desfazerRecebimento, cancelarTitulo, trocarVencimento, renegociar, lancarCobranca } = await import('../financeiro/titulosWrites.js');
```

- [ ] **Passo 2: os testes que falham.** Acrescentar antes do `describe('commitContractPatch com as parcelas'`:

```js
// 01/12/2026 ao meio-dia de Brasília.
const AGORA = new Date(Date.UTC(2026, 11, 1, 15));
const MUDOU = 'Essa parcela mudou. Feche e abra de novo.';

describe('trocarVencimento', () => {
  const troca = (extra = {}) => trocarVencimento({ db: {}, lead, appUser, titulo: { id: 't1', vencimento: '2026-09-05' }, para: '2026-12-10', motivo: 'Cliente recebe dia 10', agora: AGORA, ...extra });

  it('troca o vencimento, guarda a troca e grava a linha do tempo', async () => {
    await troca();
    const t = m.store.get(T('t1'));
    expect(t.status).toBe('aberto');
    expect(t.vencimento).toBe('2026-12-10');
    expect(t.trocasVencimento).toHaveLength(1);
    expect(t.trocasVencimento[0]).toMatchObject({ de: '2026-09-05', para: '2026-12-10', motivo: 'Cliente recebe dia 10', porId: 'c1', porNome: 'Bia' });
    expect(t.trocasVencimento[0].em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({ type: 'financeiro', tituloId: 't1', text: 'Vencimento de Entrada trocado de 05/09 para 10/12. Motivo: Cliente recebe dia 10.' });
  });

  it('a segunda troca entra no fim da lista', async () => {
    await troca();
    await troca({ titulo: { id: 't1', vencimento: '2026-12-10' }, para: '2026-12-20', motivo: 'De novo' });
    expect(m.store.get(T('t1')).trocasVencimento.map((x) => [x.de, x.para])).toEqual([['2026-09-05', '2026-12-10'], ['2026-12-10', '2026-12-20']]);
  });

  it('recusa a parcela que não está em aberto ou cujo vencimento mudou, sem gravar nada', async () => {
    m.store.set(T('t1'), { ...entrada, status: 'pago' });
    await expect(troca()).rejects.toMatchObject({ code: 'nao-aberto', message: MUDOU });
    m.store.set(T('t1'), { ...entrada });
    await expect(troca({ titulo: { id: 't1', vencimento: '2026-09-01' } })).rejects.toMatchObject({ code: 'nao-aberto' });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa o vencimento no passado e o motivo vazio', async () => {
    await expect(troca({ para: '2026-11-30' })).rejects.toMatchObject({ code: 'invalido', message: 'O novo vencimento é hoje ou depois.' });
    await expect(troca({ motivo: ' ' })).rejects.toMatchObject({ code: 'invalido', message: 'Escreva o motivo.' });
    expect(m.writes).toHaveLength(0);
  });
});
```

- [ ] **Passo 3: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: FAIL com "trocarVencimento is not a function".

- [ ] **Passo 4: a implementação.** Em `src/lib/financeiro/titulosWrites.js`:

Trocar o comentário do topo e os imports:

```js
// As gravações do Financeiro depois da venda (spec
// 2026-11-29-financeiro-do-cliente, seções 3 a 5, e spec
// 2026-12-01-financeiro-contas-a-receber): receber, desfazer o recebimento,
// cancelar a parcela, trocar o vencimento, renegociar e lançar uma cobrança à
// mão. As que mexem em título existente são uma transação que relê o título e
// recusa quando ele mudou de situação (um recebimento em outra aba, por
// exemplo). As chaves gravadas são as que a regra de stronix_titulos aceita
// (titulosRules.test.js): mudou aqui, muda a regra e publica no console.
import { collection, deleteField, doc, getDocs, query, runTransaction, serverTimestamp, where, writeBatch } from 'firebase/firestore';
import { appId, INTERACTIONS_PATH, TITULOS_PATH } from '../firebase.js';
import { FINANCEIRO_TYPE, getInteractionSecurityFields } from '../leads.js';
import { BANDEIRAS, distribuirRecebimento, PASSA_DO_TOTAL } from './recebimento.js';
import { hojeEmBrasilia, STATUS_TITULO, textoDoEstorno, textoDoRecebimento } from './titulos.js';
import {
  parcelasDaRenegociacao, problemaNovaCobranca, problemaRenegociacao, problemaTrocaVencimento,
  textoDaCobranca, textoDaRenegociacao, textoDaTrocaDeVencimento,
} from './cobranca.js';
```

Depois de `const recusa = …`, acrescentar:

```js
// A recusa do título que mudou com a janela aberta (spec, "Erros").
export const MUDOU = 'Essa parcela mudou. Feche e abra de novo.';
```

E, no fim do arquivo:

```js
// Troca o vencimento de um título em aberto. Recusa quando o título não está
// mais em aberto ou quando o vencimento mudou depois de a janela abrir. A troca
// vai para o fim de `trocasVencimento`, com a hora em texto ISO, porque o
// Firestore não aceita a hora do servidor dentro de lista.
export async function trocarVencimento({ db, lead, appUser, titulo, para, motivo, agora = new Date() }) {
  const ref = tituloRef(db, titulo.id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const atual = snap.exists() ? snap.data() : null;
    if (!atual || atual.status !== STATUS_TITULO.ABERTO || atual.vencimento !== titulo.vencimento) throw recusa('nao-aberto', MUDOU);
    const problema = problemaTrocaVencimento({ titulo: atual, para, motivo, hoje: hojeEmBrasilia(agora) });
    if (problema) throw recusa('invalido', problema);
    const m = String(motivo).trim();
    tx.update(ref, {
      vencimento: para,
      trocasVencimento: [
        ...(atual.trocasVencimento || []),
        { de: atual.vencimento, para, motivo: m, porId: appUser?.id ?? null, porNome: appUser?.name ?? null, em: new Date().toISOString() },
      ],
    });
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead, appUser, tituloId: titulo.id, text: textoDaTrocaDeVencimento({ titulo: atual, de: atual.vencimento, para, motivo: m }),
    }));
  });
}
```

(`problemaNovaCobranca`, `problemaRenegociacao`, `parcelasDaRenegociacao`, `textoDaCobranca`, `textoDaRenegociacao`, `query`, `where`, `getDocs` e `writeBatch` ficam sem uso até as tarefas 6 e 7; não rode o lint antes da Tarefa 7.)

- [ ] **Passo 5: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: PASS.

- [ ] **Passo 6: commit.**

```bash
git add src/lib/financeiro/titulosWrites.js src/lib/__tests__/titulosWrites.test.js
git commit -m "$(cat <<'EOF'
feat: gravação da troca de vencimento

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 6: a gravação da renegociação

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js`
- Test: `src/lib/__tests__/titulosWrites.test.js`

- [ ] **Passo 1: os testes que falham.** Acrescentar, depois do `describe('trocarVencimento'`:

```js
describe('renegociar', () => {
  const t2 = { ...entrada, rotulo: '1 de 10', ordem: 1, valorCentavos: 27390, vencimento: '2026-10-05' };
  const pagoAlto = { ...entrada, rotulo: '7 de 10', ordem: 7, status: 'pago' };
  const escolhidos = [{ id: 't1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }, { id: 't2', contratoId: 'k1', status: 'aberto', valorCentavos: 27390 }];
  const pedido = (extra = {}) => renegociar({
    db: {}, lead, appUser, titulos: escolhidos, totalCentavos: 45000, vezes: 3, primeiroVencimento: '2026-12-05', motivo: 'Ficou desempregado', agora: AGORA, ...extra,
  });
  beforeEach(() => { m.store.set(T('t2'), { ...t2 }); m.store.set(T('t7'), { ...pagoAlto }); });

  it('cancela as escolhidas e cria as novas no mesmo contrato, a partir da maior ordem', async () => {
    const r = await pedido();
    // novo1 é o renegociacaoId; novo2 a novo4, as parcelas novas.
    expect(r).toEqual({ renegociacaoId: 'novo1', ids: ['novo2', 'novo3', 'novo4'] });
    expect(m.store.get(T('novo2'))).toEqual({
      tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Renegociação 1 de 3', ordem: 8, valorCentavos: 15000, vencimento: '2026-12-05',
      status: 'aberto', renegociacaoId: 'novo1', renegociadoDe: ['t1', 't2'], criadoPorId: 'c1', criadoPorNome: 'Bia', criadoEm: 'SERVIDOR',
    });
    expect(m.store.get(T('novo3'))).toMatchObject({ ordem: 9, vencimento: '2027-01-05', rotulo: 'Renegociação 2 de 3' });
    expect(m.store.get(T('novo4'))).toMatchObject({ ordem: 10, vencimento: '2027-02-05', rotulo: 'Renegociação 3 de 3' });
    for (const id of ['t1', 't2']) {
      expect(m.store.get(T(id))).toMatchObject({
        status: 'cancelado',
        cancelamento: { motivo: 'Renegociada: Ficou desempregado', porId: 'c1', porNome: 'Bia', em: 'SERVIDOR' },
        renegociacaoId: 'novo1',
        renegociadoPara: 'novo2',
      });
    }
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({
      type: 'financeiro', tituloId: 'novo2',
      text: 'Renegociação de 2 parcelas (R$ 522,90) em 3x de R$ 150,00, a primeira em 05/12. Motivo: Ficou desempregado.',
    });
  });

  it('o motivo com quebra de linha vira uma linha só no cancelamento', async () => {
    await pedido({ motivo: 'linha 1\nlinha 2' });
    expect(m.store.get(T('t1')).cancelamento.motivo).toBe('Renegociada: linha 1 linha 2');
  });

  it('recusa quando uma escolhida deixou de estar em aberto, sem gravar nada', async () => {
    m.store.set(T('t2'), { ...t2, status: 'pago' });
    await expect(pedido()).rejects.toMatchObject({ code: 'nao-aberto', message: MUDOU });
    expect(m.writes).toHaveLength(0);
  });

  it('recusa parcelas de contratos diferentes e o primeiro vencimento no passado', async () => {
    await expect(pedido({ titulos: [escolhidos[0], { ...escolhidos[1], contratoId: 'k2' }] })).rejects.toMatchObject({ code: 'invalido', message: 'As parcelas precisam ser do mesmo contrato.' });
    await expect(pedido({ primeiroVencimento: '2026-11-30' })).rejects.toMatchObject({ code: 'invalido' });
    expect(m.writes).toHaveLength(0);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: FAIL com "renegociar is not a function".

- [ ] **Passo 3: a implementação.** No fim de `titulosWrites.js`:

```js
// A ordem do próximo título do contrato: a maior ordem mais um. Sai de uma
// consulta fora da transação (transação no navegador não faz consulta); duas
// gravações no mesmo instante podem repetir a ordem, que só organiza a tabela.
async function proximaOrdem(db, contratoId) {
  const snap = await getDocs(query(colecao(db, TITULOS_PATH), where('contratoId', '==', contratoId)));
  return snap.docs.reduce((max, d) => Math.max(max, Number(d.data().ordem) || 0), -1) + 1;
}

// Renegocia parcelas em aberto de um mesmo contrato: cancela as escolhidas
// ("Renegociada: <motivo>") e cria as novas no mesmo contrato, ligadas pelo
// renegociacaoId. A regra confere o par pelo getAfter: a nova aponta para a
// primeira cancelada (renegociadoDe[0]) e a cancelada, para a primeira nova
// (renegociadoPara). Tudo numa transação que relê as escolhidas.
export async function renegociar({ db, lead, appUser, titulos, totalCentavos, vezes, primeiroVencimento, motivo, agora = new Date() }) {
  const problema = problemaRenegociacao({ titulos, totalCentavos, vezes, primeiroVencimento, motivo, hoje: hojeEmBrasilia(agora) });
  if (problema) throw recusa('invalido', problema);
  const contratoId = titulos[0].contratoId;
  const ids = titulos.map((t) => t.id);
  // A regra confere o motivo com matches('Renegociada: .+'), e o "." não pega quebra de linha.
  const m = String(motivo).trim().replace(/\s+/g, ' ');
  const ordem0 = await proximaOrdem(db, contratoId);
  const renegociacaoId = doc(colecao(db, TITULOS_PATH)).id;
  const parcelas = parcelasDaRenegociacao({ totalCentavos, vezes, primeiroVencimento });
  const novos = parcelas.map(() => doc(colecao(db, TITULOS_PATH)));
  await runTransaction(db, async (tx) => {
    const lidos = [];
    for (const id of ids) {
      const snap = await tx.get(tituloRef(db, id));
      const atual = snap.exists() ? snap.data() : null;
      if (!atual || atual.status !== STATUS_TITULO.ABERTO || atual.contratoId !== contratoId || (lead?.id && atual.leadId !== lead.id)) {
        throw recusa('nao-aberto', MUDOU);
      }
      lidos.push({ id, ...atual });
    }
    parcelas.forEach((p, i) => {
      tx.set(novos[i], {
        tenantId: appId,
        leadId: lead.id,
        contratoId,
        rotulo: p.rotulo,
        ordem: ordem0 + i,
        valorCentavos: p.valorCentavos,
        vencimento: p.vencimento,
        status: STATUS_TITULO.ABERTO,
        renegociacaoId,
        renegociadoDe: ids,
        criadoPorId: appUser?.id ?? null,
        criadoPorNome: appUser?.name ?? null,
        criadoEm: serverTimestamp(),
      });
    });
    for (const id of ids) {
      tx.update(tituloRef(db, id), {
        ...cancelamentoDoTitulo({ motivo: `Renegociada: ${m}`, appUser }),
        renegociacaoId,
        renegociadoPara: novos[0].id,
      });
    }
    tx.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({
      lead, appUser, tituloId: novos[0].id,
      text: textoDaRenegociacao({ titulos: lidos, totalCentavos, vezes, primeiroVencimento, motivo: m }),
    }));
  });
  return { renegociacaoId, ids: novos.map((r) => r.id) };
}
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: PASS.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/financeiro/titulosWrites.js src/lib/__tests__/titulosWrites.test.js
git commit -m "$(cat <<'EOF'
feat: gravação da renegociação de parcelas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 7: a gravação da nova cobrança e o recebimento da avulsa

**Files:**
- Modify: `src/lib/financeiro/titulosWrites.js`
- Test: `src/lib/__tests__/titulosWrites.test.js`

- [ ] **Passo 1: os testes que falham.** Acrescentar, depois do `describe('renegociar'`:

```js
describe('lancarCobranca', () => {
  it('a avulsa nasce sem contrato, com a descrição e a ordem 1', async () => {
    const r = await lancarCobranca({ db: {}, lead, appUser, contratoId: null, descricao: ' Reavaliação física ', rotulo: 'ignorado', valorCentavos: 6900, vencimento: '2026-12-01' });
    const gravado = {
      tenantId: 'acad', leadId: 'l1', contratoId: null, rotulo: 'Avulsa', ordem: 1, valorCentavos: 6900, vencimento: '2026-12-01',
      status: 'aberto', criadoPorId: 'c1', criadoPorNome: 'Bia', criadoEm: 'SERVIDOR', descricao: 'Reavaliação física',
    };
    expect(r).toEqual({ id: 'novo1', titulo: { id: 'novo1', ...gravado } });
    expect(m.store.get(T('novo1'))).toEqual(gravado);
    const [i] = escritasEm('stronix_interactions');
    expect(i.data).toMatchObject({ type: 'financeiro', tituloId: 'novo1', text: 'Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.' });
  });

  it('no contrato, o rótulo digitado, a ordem depois da maior e sem descrição quando ela fica vazia', async () => {
    await lancarCobranca({ db: {}, lead, appUser, contratoId: 'k1', descricao: '', rotulo: ' Diferença ', valorCentavos: 5000, vencimento: '2026-12-10' });
    const t = m.store.get(T('novo1'));
    expect(t).toMatchObject({ contratoId: 'k1', rotulo: 'Diferença', ordem: 1 });
    expect('descricao' in t).toBe(false);
  });

  it('recusa sem escolher o contrato e sem gravar nada', async () => {
    await expect(lancarCobranca({ db: {}, lead, appUser, contratoId: undefined, descricao: 'x', rotulo: '', valorCentavos: 100, vencimento: '2026-12-01' }))
      .rejects.toMatchObject({ code: 'invalido', message: 'Escolha de qual contrato é a cobrança.' });
    expect(m.writes).toHaveLength(0);
  });
});

describe('receber a avulsa', () => {
  const avulsa = { tenantId: 'acad', leadId: 'l1', contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física', ordem: 1, valorCentavos: 6900, vencimento: '2026-12-01', status: 'aberto' };

  it('a linha do tempo fala pela descrição, e o restante leva a descrição', async () => {
    m.store.set(T('a1'), { ...avulsa });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: pix(4000, { vencimentoRestante: '2026-12-10' }) });
    const restanteId = m.store.get(T('a1')).recebimento.restanteId;
    expect(m.store.get(T(restanteId))).toMatchObject({ contratoId: null, rotulo: 'Restante', descricao: 'Reavaliação física', valorCentavos: 2900 });
    expect(escritasEm('stronix_interactions')[0].data.text).toBe('Reavaliação física recebida: R$ 40,00 no Pix. Ficou um restante de R$ 29,00, vencendo em 10/12/2026.');
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js`
Expected: FAIL com "lancarCobranca is not a function" e no texto e na descrição do restante da avulsa.

- [ ] **Passo 3: a implementação.**

Em `receberTitulos`, no `tx.set(restanteRef, {…})`, acrescentar depois de `criadoEm: serverTimestamp(),`:

```js
          // A avulsa não tem contrato, e a regra exige a descrição sem contrato.
          ...(atual.descricao ? { descricao: atual.descricao } : {}),
```

E, no `textoDoRecebimento({…})` da mesma função, trocar `rotulo: atual.rotulo,` por:

```js
          rotulo: atual.contratoId ? atual.rotulo : atual.descricao || atual.rotulo,
```

No fim do arquivo:

```js
// Lança uma cobrança à mão: avulsa (contratoId null, rótulo "Avulsa", ordem 1 e
// a descrição obrigatória) ou num contrato do cliente (o rótulo digitado, a
// ordem depois da maior do contrato e a descrição opcional). Devolve o título,
// para o "Lançar e receber" abrir o Receber com ele.
export async function lancarCobranca({ db, lead, appUser, contratoId, descricao, rotulo, valorCentavos, vencimento }) {
  const problema = problemaNovaCobranca({ leadId: lead?.id, contratoId, descricao, rotulo, valorCentavos, vencimento });
  if (problema) throw recusa('invalido', problema);
  const ordem = contratoId ? await proximaOrdem(db, contratoId) : 1;
  const ref = doc(colecao(db, TITULOS_PATH));
  const desc = String(descricao || '').trim();
  const titulo = {
    tenantId: appId,
    leadId: lead.id,
    contratoId: contratoId || null,
    rotulo: contratoId ? String(rotulo).trim() : 'Avulsa',
    ordem,
    valorCentavos,
    vencimento,
    status: STATUS_TITULO.ABERTO,
    criadoPorId: appUser?.id ?? null,
    criadoPorNome: appUser?.name ?? null,
    criadoEm: serverTimestamp(),
    ...(desc ? { descricao: desc } : {}),
  };
  const lote = writeBatch(db);
  lote.set(ref, titulo);
  lote.set(doc(colecao(db, INTERACTIONS_PATH)), interacao({ lead, appUser, tituloId: ref.id, text: textoDaCobranca(titulo) }));
  await lote.commit();
  return { id: ref.id, titulo: { id: ref.id, ...titulo } };
}
```

- [ ] **Passo 4: rodar e ver passar, mais o lint.**

Run: `npx vitest run src/lib/__tests__/titulosWrites.test.js && npx eslint src/lib/financeiro/titulosWrites.js`
Expected: PASS e lint sem erro.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/financeiro/titulosWrites.js src/lib/__tests__/titulosWrites.test.js
git commit -m "$(cat <<'EOF'
feat: gravação da nova cobrança e recebimento da avulsa

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 8: a regra do Firestore

**Files:**
- Modify: `firestore.rules:627-748` (bloco `stronix_titulos`)
- Test: `src/lib/__tests__/titulosRules.test.js`

- [ ] **Passo 1: o Firestore falso do teste aprende a consultar.** No `vi.mock('firebase/firestore', …)` de `titulosRules.test.js`, acrescentar:

```js
  query: (col, ...condicoes) => ({ col, condicoes }),
  where: (campo, op, valor) => ({ campo, op, valor }),
  getDocs: async (q) => {
    const prefixo = `${q.col.path}/`;
    const docs = [...m.store.entries()]
      .filter(([p, d]) => p.startsWith(prefixo) && q.condicoes.every((c) => d[c.campo] === c.valor))
      .map(([p, d]) => ({ id: p.split('/').pop(), data: () => d }));
    return { docs };
  },
```

E trocar o import das gravações:

```js
const { receberTitulo, desfazerRecebimento, cancelarTitulo, trocarVencimento, renegociar, lancarCobranca } = await import('../financeiro/titulosWrites.js');
```

- [ ] **Passo 2: os testes que falham.**

No primeiro `it` (`'o hasOnly e o hasAll são a mesma lista…'`), trocar a linha

```js
    expect([...so].sort()).toEqual([...todas, 'restanteDe'].sort());
```

por

```js
    expect([...so].sort()).toEqual([...todas, 'restanteDe', 'descricao', 'renegociacaoId', 'renegociadoDe'].sort());
```

E acrescentar no fim do arquivo:

```js
describe('regra de stronix_titulos contra a cobrança, a troca de vencimento e a renegociação (Financeiro da academia)', () => {
  const T = (id) => `artifacts/acad/public/data/stronix_titulos/${id}`;
  const AGORA = new Date(Date.UTC(2026, 11, 1, 15));
  const entrada = { tenantId: 'acad', leadId: 'l1', contratoId: 'k1', rotulo: 'Entrada', ordem: 0, valorCentavos: 24900, vencimento: '2026-09-05', status: 'aberto' };
  const atualizacoes = () => m.writes.filter((w) => w.op === 'update' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const criados = () => m.writes.filter((w) => w.op === 'set' && w.path.startsWith('artifacts/acad/public/data/stronix_titulos/'));
  const dentroDaRegra = (w) => {
    expect(lista('hasOnly')).toEqual(expect.arrayContaining(Object.keys(w.data)));
    expect(Object.keys(w.data)).toEqual(expect.arrayContaining(lista('hasAll')));
  };

  it('a cobrança avulsa e a do contrato nascem com as chaves que a regra aceita', async () => {
    await lancarCobranca({ db: {}, lead, appUser, contratoId: null, descricao: 'Reavaliação física', rotulo: '', valorCentavos: 6900, vencimento: '2026-12-01' });
    await lancarCobranca({ db: {}, lead, appUser, contratoId: 'k1', descricao: '', rotulo: 'Diferença', valorCentavos: 5000, vencimento: '2026-12-10' });
    const [avulsa, doContrato] = criados();
    dentroDaRegra(avulsa);
    dentroDaRegra(doContrato);
    expect(avulsa.data).toMatchObject({ contratoId: null, descricao: 'Reavaliação física', rotulo: 'Avulsa' });
    const cria = regraDe('create');
    for (const trecho of [
      "(!('descricao' in request.resource.data) || descricaoOk())",
      'request.resource.data.contratoId is string',
      "request.resource.data.contratoId == null && 'descricao' in request.resource.data",
    ]) expect(cria, trecho).toContain(trecho);
    expect(funcao('descricaoOk')).toContain('request.resource.data.descricao.size() <= 80');
  });

  it('o restante da avulsa leva a descrição, que a regra exige sem contrato', async () => {
    m.store.set(T('a1'), { ...entrada, contratoId: null, rotulo: 'Avulsa', descricao: 'Camiseta', ordem: 1 });
    await receberTitulo({ db: {}, lead, appUser, titulo: { id: 'a1' }, recebimento: { valorCentavos: 10000, forma: 'Pix', vezesCartao: null, data: '2026-12-01', vencimentoRestante: '2026-12-10' } });
    const [restante] = criados();
    dentroDaRegra(restante);
    expect(restante.data).toMatchObject({ contratoId: null, descricao: 'Camiseta' });
  });

  it('a troca de vencimento grava só vencimento e trocasVencimento, com as chaves da regra', async () => {
    m.store.set(T('t1'), { ...entrada });
    await trocarVencimento({ db: {}, lead, appUser, titulo: { id: 't1', vencimento: '2026-09-05' }, para: '2026-12-10', motivo: 'Salário dia 10', agora: AGORA });
    const corpo = funcao('vencimentoTrocado');
    const [w] = atualizacoes();
    expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
    const ultima = w.data.trocasVencimento[w.data.trocasVencimento.length - 1];
    expect(Object.keys(ultima).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
    expect(chavesDe(corpo, 'hasOnly')).toEqual(chavesDe(corpo, 'hasAll'));
    expect(typeof ultima.em).toBe('string');
    for (const trecho of [
      "resource.data.status == 'aberto'",
      "request.resource.data.status == 'aberto'",
      "request.resource.data.trocasVencimento.size() == resource.data.get('trocasVencimento', []).size() + 1",
      '.de == resource.data.vencimento',
      '.para == request.resource.data.vencimento',
      '.motivo.size() <= 200',
    ]) expect(corpo, trecho).toContain(trecho);
    expect(regraDe('update')).toContain('vencimentoTrocado()');
  });

  it('a renegociação: as novas com renegociacaoId e renegociadoDe, as antigas canceladas com as chaves de tituloRenegociado', async () => {
    m.store.set(T('t1'), { ...entrada });
    m.store.set(T('t2'), { ...entrada, rotulo: '1 de 10', ordem: 1 });
    await renegociar({
      db: {}, lead, appUser, agora: AGORA, totalCentavos: 30000, vezes: 2, primeiroVencimento: '2026-12-05', motivo: 'Desemprego',
      titulos: [{ id: 't1', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }, { id: 't2', contratoId: 'k1', status: 'aberto', valorCentavos: 24900 }],
    });
    const novas = criados();
    expect(novas).toHaveLength(2);
    for (const w of novas) {
      dentroDaRegra(w);
      expect(w.data.renegociadoDe).toEqual(['t1', 't2']);
    }
    const corpo = funcao('tituloRenegociado');
    const canceladas = atualizacoes();
    expect(canceladas).toHaveLength(2);
    for (const w of canceladas) {
      expect(Object.keys(w.data).sort()).toEqual(afetadas(corpo));
      expect(Object.keys(w.data.cancelamento).sort()).toEqual(chavesDe(corpo, 'hasOnly'));
      expect(w.data.cancelamento.motivo).toMatch(/^Renegociada: .+$/);
      expect(w.data.renegociadoPara).toBe(novas[0].path.split('/').pop());
    }
    expect(corpo).toContain("request.resource.data.cancelamento.motivo.matches('Renegociada: .+')");
    expect(corpo).toContain("$(request.resource.data.renegociadoPara)).data.get('renegociacaoId', null) == request.resource.data.renegociacaoId");
    expect(bloco).toContain("(!(('renegociacaoId' in request.resource.data) || ('renegociadoDe' in request.resource.data)) || novaDaRenegociacao())");
    expect(bloco).toContain('request.resource.data.renegociadoDe.size() <= 24');
    expect(bloco).toContain("alvo.status == 'cancelado'");
    expect(regraDe('update')).toContain('tituloRenegociado()');
  });

  it('trocar o vencimento e renegociar são de quem vende, sem o isAdmin', () => {
    const update = regraDe('update');
    const semAdmin = update.slice(0, update.indexOf('isAdmin(appId)'));
    expect(semAdmin).toContain('vencimentoTrocado()');
    expect(semAdmin).toContain('tituloRenegociado()');
  });
});
```

- [ ] **Passo 3: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/titulosRules.test.js`
Expected: FAIL na lista do `hasOnly` e em "function vencimentoTrocado".

- [ ] **Passo 4: a regra.** Em `firestore.rules`, no bloco `match /artifacts/{appId}/public/data/stronix_titulos/{id}`:

(a) Trocar o comentário do topo do bloco (linhas 627 a 635) por:

```
    // Títulos do Financeiro do cliente (specs
    // docs/superpowers/specs/2026-11-29-financeiro-do-cliente-design.md e
    // 2026-12-01-financeiro-contas-a-receber-design.md), só com o Stronix 2.0.
    // Lê quem é da academia, menos o professor. Cria quem vende: no lote da
    // venda (commitMatricula), o restante do recebimento parcial, a cobrança
    // lançada à mão (avulsa, sem contrato e com descrição, ou num contrato) e as
    // parcelas da renegociação. As chaves são exatamente as que o app grava: o
    // src/lib/__tests__/titulosRules.test.js compara as duas listas. Ninguém
    // apaga título.
```

(b) Logo depois de `function restanteDoRecebimento() {…}` (antes de `allow read`), acrescentar:

```
      // A troca de vencimento, de aberto para aberto, por quem vende: só o
      // vencimento e a lista de trocas mudam, e a lista cresce uma troca com o
      // vencimento de antes e o novo.
      function vencimentoTrocado() {
        return resource.data.status == 'aberto'
          && request.resource.data.status == 'aberto'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['vencimento', 'trocasVencimento'])
          && request.resource.data.vencimento is string
          && request.resource.data.vencimento.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}')
          && request.resource.data.trocasVencimento is list
          && request.resource.data.trocasVencimento.size() == resource.data.get('trocasVencimento', []).size() + 1
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].keys().hasOnly(['de', 'para', 'motivo', 'porId', 'porNome', 'em'])
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].keys().hasAll(['de', 'para', 'motivo', 'porId', 'porNome', 'em'])
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].de == resource.data.vencimento
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].para == request.resource.data.vencimento
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].motivo is string
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].motivo.size() > 0
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].motivo.size() <= 200
          && request.resource.data.trocasVencimento[request.resource.data.trocasVencimento.size() - 1].em is string;
      }
      // A parcela cancelada pela renegociação, por quem vende: o cancelamento de
      // sempre com o motivo "Renegociada: …", mais o renegociacaoId e a primeira
      // parcela nova (renegociadoPara), que termina o lote com o mesmo id.
      function tituloRenegociado() {
        return resource.data.status == 'aberto'
          && request.resource.data.status == 'cancelado'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'cancelamento', 'renegociacaoId', 'renegociadoPara'])
          && request.resource.data.cancelamento.keys().hasOnly(['motivo', 'porId', 'porNome', 'em'])
          && request.resource.data.cancelamento.keys().hasAll(['motivo', 'porId', 'porNome', 'em'])
          && request.resource.data.cancelamento.motivo is string
          && request.resource.data.cancelamento.motivo.matches('Renegociada: .+')
          && request.resource.data.cancelamento.em == request.time
          && request.resource.data.renegociacaoId is string
          && request.resource.data.renegociadoPara is string
          && getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_titulos/$(request.resource.data.renegociadoPara)).data.get('renegociacaoId', null) == request.resource.data.renegociacaoId;
      }
      // A descrição da cobrança lançada à mão: obrigatória sem contrato.
      function descricaoOk() {
        return request.resource.data.descricao is string
          && request.resource.data.descricao.size() >= 1
          && request.resource.data.descricao.size() <= 80;
      }
      // A parcela nova da renegociação: a primeira parcela renegociada termina o
      // lote cancelada e com o mesmo renegociacaoId. A regra não percorre a
      // lista; a gravação (renegociar) garante as outras.
      function novaDaRenegociacao() {
        let alvo = getAfter(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_titulos/$(request.resource.data.renegociadoDe[0])).data;
        return request.resource.data.renegociacaoId is string
          && request.resource.data.renegociadoDe is list
          && request.resource.data.renegociadoDe.size() >= 1
          && request.resource.data.renegociadoDe.size() <= 24
          && request.resource.data.contratoId is string
          && alvo.get('renegociacaoId', null) == request.resource.data.renegociacaoId
          && alvo.status == 'cancelado';
      }
```

(c) Trocar o `allow create` inteiro por:

```
      allow create: if inTenant(appId) && tenantActive(appId)
        && hasModule(appId, 'faltosos')
        && !isProfessor(appId)
        && request.resource.data.keys().hasOnly(['tenantId', 'leadId', 'contratoId', 'rotulo', 'ordem', 'valorCentavos', 'vencimento', 'status', 'criadoPorId', 'criadoPorNome', 'criadoEm', 'restanteDe', 'descricao', 'renegociacaoId', 'renegociadoDe'])
        && request.resource.data.keys().hasAll(['tenantId', 'leadId', 'contratoId', 'rotulo', 'ordem', 'valorCentavos', 'vencimento', 'status', 'criadoPorId', 'criadoPorNome', 'criadoEm'])
        && (!('restanteDe' in request.resource.data) || restanteDoRecebimento())
        && (!('descricao' in request.resource.data) || descricaoOk())
        && (request.resource.data.contratoId is string
          || (request.resource.data.contratoId == null && 'descricao' in request.resource.data))
        && (!(('renegociacaoId' in request.resource.data) || ('renegociadoDe' in request.resource.data)) || novaDaRenegociacao())
        && request.resource.data.tenantId == appId
        && request.resource.data.status == 'aberto'
        && request.resource.data.valorCentavos is int
        && request.resource.data.valorCentavos > 0
        && request.resource.data.ordem is int
        && request.resource.data.vencimento is string
        && request.resource.data.vencimento.matches('[0-9]{4}-[0-9]{2}-[0-9]{2}')
        && request.resource.data.criadoEm == request.time;
```

(d) Trocar o `allow update` inteiro por:

```
      allow update: if inTenant(appId) && tenantActive(appId)
        && hasModule(appId, 'faltosos')
        && !isProfessor(appId)
        && (tituloRecebido()
          || vencimentoTrocado()
          || tituloRenegociado()
          || (isAdmin(appId) && (tituloEstornado() || tituloCancelado()))
          || (tituloCancelado()
            && request.resource.data.cancelamento.motivo == 'Contrato cancelado'
            && contratoCancelado()));
```

- [ ] **Passo 5: rodar e ver passar, e validar a sintaxe.**

Run: `npx vitest run src/lib/__tests__/titulosRules.test.js src/lib/__tests__/titulosWrites.test.js`
Expected: PASS.

Validar a sintaxe da regra (sem publicar): pelo plugin do Firebase, `firebase_validate_security_rules` com o arquivo `firestore.rules`, ou colando o bloco no Rules Playground do console sem publicar. Expected: sem erro de compilação.

- [ ] **Passo 6: commit.**

```bash
git add firestore.rules src/lib/__tests__/titulosRules.test.js
git commit -m "$(cat <<'EOF'
feat: regra de stronix_titulos para cobrança, troca de vencimento e renegociação

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 9: a janela Trocar vencimento

**Files:**
- Modify: `src/components/dailygoal/popup/popupKit.js`
- Create: `src/modals/TrocarVencimentoModal.jsx`
- Create: `src/lib/__tests__/cobrancaJanelas.behavior.test.js`

- [ ] **Passo 1: o teste que falha.** Criar `src/lib/__tests__/cobrancaJanelas.behavior.test.js`:

```js
// @vitest-environment jsdom
// As três janelas do Financeiro da academia (spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"), em jsdom: o rodapé
// diz o que falta, a gravação recebe o que foi digitado, a recusa aparece em
// role="alert" sem fechar a janela. As gravações e a busca de cliente são dublês.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContext } from '../../contexts/ToastContext.jsx';

vi.mock('../financeiro/titulosWrites.js', () => ({
  trocarVencimento: vi.fn(async () => {}),
  renegociar: vi.fn(async () => ({ renegociacaoId: 'r1', ids: ['n1'] })),
  lancarCobranca: vi.fn(async ({ contratoId, descricao, rotulo, valorCentavos, vencimento }) => ({
    id: 'novo',
    titulo: { id: 'novo', leadId: 'l1', contratoId: contratoId ?? null, rotulo: contratoId ? rotulo : 'Avulsa', descricao, ordem: 1, valorCentavos, vencimento, status: 'aberto' },
  })),
  receberTitulos: vi.fn(async () => {}),
}));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({
  ReferrerPicker: ({ onSelect }) => h('button', { type: 'button', onClick: () => onSelect({ id: 'l9', name: 'Paula Teixeira' }) }, 'Escolher Paula'),
}));

const writes = await import('../financeiro/titulosWrites.js');
const { TrocarVencimentoModal } = await import('../../modals/TrocarVencimentoModal.jsx');

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};

// 29/11/2026 às 15h de Brasília.
const AGORA = new Date(Date.UTC(2026, 10, 29, 18, 0));
const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() };
const lead = { id: 'l1', name: 'Carla Menezes' };
const appUser = { id: 'c1', name: 'Bia', role: 'consultant' };
const contrato = { id: 'k1', leadId: 'l1', planName: 'Clube+ Flow', status: 'ativo' };

let root = null;
async function montar(el) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(h(ToastContext.Provider, { value: toast }, el)); });
}
afterEach(async () => {
  await act(async () => { root?.unmount(); });
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

const dialogo = () => document.body.querySelector('[role="dialog"]');
const botao = (texto) => [...dialogo().querySelectorAll('button')].find((b) => b.textContent.trim() === texto) || null;
const status = () => dialogo().querySelector('[role="status"]').textContent;
const alerta = () => dialogo().querySelector('[role="alert"]')?.textContent || '';
const campo = (rotulo) => {
  const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
  return l ? document.getElementById(l.htmlFor) : null;
};
const clicar = async (el) => { await act(async () => { el.click(); }); };
const esperar = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 20)); }); };
async function escrever(el, valor) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
  await act(async () => {
    set.call(el, valor);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}

describe('Trocar vencimento', () => {
  const titulo = { id: 't3', contratoId: 'k1', rotulo: '3 de 10', valorCentavos: 27390, vencimento: '2026-11-10', status: 'aberto' };
  const abrir = (extra = {}) => montar(h(TrocarVencimentoModal, { db: {}, lead, appUser, titulo, contrato, agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));

  it('mostra o vencimento de hoje, pede a data e o motivo, e grava', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    expect(dialogo().textContent).toContain('Clube+ Flow · Parcela 3 de 10, R$ 273,90');
    expect(dialogo().textContent).toContain('10/11/2026');
    expect(status()).toBe('Escolha o novo vencimento.');
    expect(botao('Trocar').disabled).toBe(true);
    await escrever(campo('Passa a vencer em'), '2026-11-28');
    expect(status()).toBe('O novo vencimento é hoje ou depois.');
    await escrever(campo('Passa a vencer em'), '2026-12-10');
    expect(status()).toBe('Escreva o motivo.');
    await escrever(campo('Motivo'), 'Cliente recebe o salário dia 10');
    expect(status()).toBe('');
    await clicar(botao('Trocar'));
    expect(writes.trocarVencimento.mock.calls[0][0]).toMatchObject({ titulo: { id: 't3' }, para: '2026-12-10', motivo: 'Cliente recebe o salário dia 10' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('a recusa do título que mudou aparece em alerta e a janela fica aberta', async () => {
    writes.trocarVencimento.mockRejectedValueOnce(Object.assign(new Error('Essa parcela mudou. Feche e abra de novo.'), { code: 'nao-aberto' }));
    const onDone = vi.fn();
    await abrir({ onDone });
    await escrever(campo('Passa a vencer em'), '2026-12-10');
    await escrever(campo('Motivo'), 'x');
    await clicar(botao('Trocar'));
    await esperar();
    expect(alerta()).toBe('Essa parcela mudou. Feche e abra de novo.');
    expect(dialogo()).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();
    expect(botao('Trocar').disabled).toBe(false);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobrancaJanelas.behavior.test.js`
Expected: FAIL ao importar `../../modals/TrocarVencimentoModal.jsx` (arquivo não existe).

- [ ] **Passo 3: a janela.** Primeiro, acrescentar ao fim de `src/components/dailygoal/popup/popupKit.js` a classe da recusa, que as três janelas usam (fora do `.jsx` porque não é componente):

```js
// A recusa da gravação dentro do pop-up (role="alert"), sem fechar a janela.
export const POPUP_ALERT = 'text-[13px] leading-snug text-rose-700 dark:text-rose-300';
```

Depois, criar `src/modals/TrocarVencimentoModal.jsx`:

```jsx
// O "Trocar vencimento" de uma parcela em aberto (spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"): o vencimento de hoje,
// o novo (hoje ou depois) e o motivo. Aberto pelo menu ⋯ da aba Financeiro da
// ficha e, no PR 2, pela tela Financeiro.
import { useId, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT, POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL } from '../lib/format.js';
import { problemaTrocaVencimento } from '../lib/financeiro/cobranca.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { trocarVencimento } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

export function TrocarVencimentoModal({ db, lead, appUser, titulo, contrato, onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [para, setPara] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const paraId = useId();
  const motivoId = useId();
  const nome = titulo?.contratoId ? tituloLegivel(titulo.rotulo) : titulo?.descricao || 'Avulsa';
  const problema = problemaTrocaVencimento({ titulo, para, motivo, hoje });

  const confirmar = async () => {
    if (busy || problema) return;
    setBusy(true);
    setErro('');
    try {
      await trocarVencimento({ db, lead, appUser, titulo, para, motivo: motivo.trim(), ...(agora ? { agora } : {}) });
      toast.success('Vencimento trocado.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao trocar o vencimento:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Trocar vencimento"
      lead={lead}
      context={[contrato?.planName, `${nome}, ${brl(titulo?.valorCentavos)}`].filter(Boolean).join(' · ')}
      busy={busy}
      onClose={onClose}
      hint={problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Trocando...' : 'Trocar'}</PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel>Vence hoje em</PopupLabel>
        <p className="num text-[14px] text-muted-foreground">{ddmmaaaa(titulo?.vencimento)}</p>
      </div>
      <div>
        <PopupLabel htmlFor={paraId}>Passa a vencer em</PopupLabel>
        <input
          id={paraId}
          type="date"
          data-autofocus=""
          min={hoje}
          value={para}
          onChange={(e) => { setErro(''); setPara(e.target.value); }}
          className={cn(POPUP_FIELD, 'w-full')}
        />
      </div>
      <div>
        <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
        <textarea
          id={motivoId}
          rows={2}
          maxLength={200}
          value={motivo}
          onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Por que o vencimento muda"
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/cobrancaJanelas.behavior.test.js`
Expected: PASS.

- [ ] **Passo 5: commit.**

```bash
git add src/components/dailygoal/popup/popupKit.js src/modals/TrocarVencimentoModal.jsx src/lib/__tests__/cobrancaJanelas.behavior.test.js
git commit -m "$(cat <<'EOF'
feat: janela Trocar vencimento

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 10: a janela Renegociar

**Files:**
- Create: `src/modals/RenegociarModal.jsx`
- Test: `src/lib/__tests__/cobrancaJanelas.behavior.test.js`

- [ ] **Passo 1: os testes que falham.** No `cobrancaJanelas.behavior.test.js`, depois do import do `TrocarVencimentoModal`:

```js
const { RenegociarModal } = await import('../../modals/RenegociarModal.jsx');
```

E no fim do arquivo:

```js
describe('Renegociar', () => {
  const r5 = { id: 'r5', contratoId: 'k1', rotulo: '5 de 10', ordem: 5, valorCentavos: 12088, vencimento: '2026-11-15', status: 'aberto' };
  const r6 = { id: 'r6', contratoId: 'k1', rotulo: '6 de 10', ordem: 6, valorCentavos: 12088, vencimento: '2026-12-15', status: 'aberto' };
  const r7 = { id: 'r7', contratoId: 'k1', rotulo: '7 de 10', ordem: 7, valorCentavos: 12088, vencimento: '2027-01-15', status: 'aberto' };
  const abrir = (extra = {}) => montar(h(RenegociarModal, { db: {}, lead, appUser, contrato, titulos: [r7, r6, r5], marcados: ['r5', 'r6'], agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));

  it('lista as parcelas com as marcadas, e o total começa na soma e acompanha a seleção', async () => {
    await abrir();
    const caixa = (rotulo) => campo(rotulo).getAttribute('aria-checked');
    expect(caixa('Parcela 5 de 10')).toBe('true');
    expect(caixa('Parcela 6 de 10')).toBe('true');
    expect(caixa('Parcela 7 de 10')).toBe('false');
    expect(dialogo().textContent).toContain('Parcela 5 de 10 · venceu 15/11');
    expect(campo('Novo total').value).toBe('241,76');
    await clicar(campo('Parcela 7 de 10'));
    expect(campo('Novo total').value).toBe('362,64');
  });

  it('pede o motivo, mostra o desconto e grava', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    expect(status()).toBe('Escreva o motivo.');
    await escrever(campo('Motivo'), 'Ficou desempregado em novembro');
    expect(status()).toBe('');
    await escrever(campo('Novo total'), '200,00');
    expect(status()).toBe('Desconto de R$ 41,76 na renegociação.');
    await escrever(campo('Em quantas'), '3');
    expect(campo('Em quantas').selectedOptions[0].textContent).toBe('3x (R$ 66,68 e 2x de R$ 66,66)');
    await clicar(botao('Renegociar'));
    const pedido = writes.renegociar.mock.calls[0][0];
    expect(pedido).toMatchObject({ totalCentavos: 20000, vezes: 3, primeiroVencimento: '2026-11-29', motivo: 'Ficou desempregado em novembro' });
    expect(pedido.titulos.map((t) => t.id)).toEqual(['r5', 'r6']);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('sem nenhuma marcada, o botão fica desligado', async () => {
    await abrir({ marcados: [] });
    expect(status()).toBe('Marque ao menos uma parcela.');
    expect(botao('Renegociar').disabled).toBe(true);
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobrancaJanelas.behavior.test.js`
Expected: FAIL ao importar `../../modals/RenegociarModal.jsx`.

- [ ] **Passo 3: a janela.** Criar `src/modals/RenegociarModal.jsx`:

```jsx
// O "Renegociar" (spec 2026-12-01-financeiro-contas-a-receber, "As janelas"):
// as parcelas em aberto de um contrato, vencidas primeiro, com caixas de
// marcar; o novo total (começa na soma das marcadas e acompanha a seleção até
// a pessoa digitar), em quantas, o primeiro vencimento e o motivo. As escolhidas
// são canceladas como "Renegociada" e nascem as novas no mesmo contrato.
import { useId, useMemo, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT, POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL } from '../lib/format.js';
import { descontoDaRenegociacao, problemaRenegociacao, RENEGOCIACAO_MAX, somaDosTitulos, vezesTexto } from '../lib/financeiro/cobranca.js';
import { lerReais, maskReais } from '../lib/financeiro/recebimento.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { renegociar } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

export function RenegociarModal({ db, lead, appUser, contrato, titulos, marcados = [], onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const lista = useMemo(
    () => (titulos || []).filter((t) => t.status === 'aberto')
      .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || (a.ordem ?? 0) - (b.ordem ?? 0)),
    [titulos]
  );
  const [sel, setSel] = useState(() => marcados.filter((id) => lista.some((t) => t.id === id)));
  const [totalDigitado, setTotalDigitado] = useState(null);
  const [vezes, setVezes] = useState(1);
  const [primeiro, setPrimeiro] = useState(hoje);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const baseId = useId();
  const grupoId = useId();
  const totalId = useId();
  const vezesId = useId();
  const primeiroId = useId();
  const motivoId = useId();

  const escolhidos = lista.filter((t) => sel.includes(t.id));
  const soma = somaDosTitulos(escolhidos);
  const totalTexto = totalDigitado ?? maskReais(String(soma));
  const total = lerReais(totalTexto);
  const problema = problemaRenegociacao({ titulos: escolhidos, totalCentavos: total, vezes, primeiroVencimento: primeiro, motivo, hoje });
  const desconto = descontoDaRenegociacao(escolhidos, total ?? 0);
  const hint = problema || (desconto > 0 ? `Desconto de ${brl(desconto)} na renegociação.` : '');

  const alternar = (id, marcar) => {
    setErro('');
    setSel((atual) => (marcar ? [...atual, id] : atual.filter((x) => x !== id)));
  };

  const confirmar = async () => {
    if (busy || problema) return;
    setBusy(true);
    setErro('');
    try {
      await renegociar({ db, lead, appUser, titulos: escolhidos, totalCentavos: total, vezes, primeiroVencimento: primeiro, motivo: motivo.trim(), ...(agora ? { agora } : {}) });
      toast.success('Renegociação feita.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao renegociar:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Renegociar"
      lead={lead}
      context={contrato?.planName || ''}
      busy={busy}
      onClose={onClose}
      hint={hint}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Renegociando...' : 'Renegociar'}</PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel id={grupoId}>Parcelas que entram</PopupLabel>
        <div role="group" aria-labelledby={grupoId} className="grid gap-1.5">
          {lista.map((t) => {
            const id = `${baseId}-${t.id}`;
            return (
              <div key={t.id} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2">
                <Checkbox id={id} checked={sel.includes(t.id)} onCheckedChange={(v) => alternar(t.id, v === true)} />
                <label htmlFor={id} className="min-w-0 flex-1 text-[13.5px]">
                  {tituloLegivel(t.rotulo)} · {t.vencimento < hoje ? 'venceu' : 'vence'} {ddmm(t.vencimento)}
                </label>
                <span className="num text-[13.5px] font-semibold">{brl(t.valorCentavos)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <PopupLabel htmlFor={totalId}>Novo total</PopupLabel>
          <input
            id={totalId}
            inputMode="numeric"
            value={totalTexto}
            onChange={(e) => { setErro(''); setTotalDigitado(maskReais(e.target.value)); }}
            className={cn(POPUP_FIELD, 'num w-full')}
          />
        </div>
        <div>
          <PopupLabel htmlFor={vezesId}>Em quantas</PopupLabel>
          <select id={vezesId} value={vezes} onChange={(e) => setVezes(Number(e.target.value))} className={cn(POPUP_FIELD, 'w-full')}>
            {Array.from({ length: RENEGOCIACAO_MAX }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{total && total >= n ? vezesTexto(total, n) : `${n}x`}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <PopupLabel htmlFor={primeiroId}>Primeiro vencimento</PopupLabel>
        <input id={primeiroId} type="date" min={hoje} value={primeiro} onChange={(e) => setPrimeiro(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
      </div>
      <div>
        <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
        <textarea
          id={motivoId}
          data-autofocus=""
          rows={2}
          maxLength={200}
          value={motivo}
          onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Por que a dívida está sendo renegociada"
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
      {escolhidos.length > 0 && (
        <PopupNote>
          {escolhidos.length === 1 ? 'A parcela escolhida é cancelada' : `As ${escolhidos.length} parcelas escolhidas são canceladas`} como "Renegociada" e {vezes === 1 ? 'nasce 1 nova' : `nascem ${vezes} novas`} no mesmo contrato.
        </PopupNote>
      )}
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/cobrancaJanelas.behavior.test.js`
Expected: PASS. (Se o `select` do jsdom não disparar o `onChange` com o evento `change`, troque a ajuda `escrever` para disparar `input` e `change` no `select`; o React escuta os dois.)

- [ ] **Passo 5: commit.**

```bash
git add src/modals/RenegociarModal.jsx src/lib/__tests__/cobrancaJanelas.behavior.test.js
git commit -m "$(cat <<'EOF'
feat: janela Renegociar

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 11: a janela Nova cobrança

**Files:**
- Create: `src/modals/NovaCobrancaModal.jsx`
- Test: `src/lib/__tests__/cobrancaJanelas.behavior.test.js`

- [ ] **Passo 1: os testes que falham.** No `cobrancaJanelas.behavior.test.js`, depois do import do `RenegociarModal`:

```js
const { NovaCobrancaModal } = await import('../../modals/NovaCobrancaModal.jsx');
```

E no fim do arquivo:

```js
describe('Nova cobrança', () => {
  const contratos = [contrato, { id: 'k2', leadId: 'l1', planName: 'Flex antigo', status: 'cancelado' }, { id: 'k3', leadId: 'outro', planName: 'De outra pessoa', status: 'ativo' }];
  const abrir = (extra = {}) => montar(h(NovaCobrancaModal, { db: {}, lead, appUser, contratos, agora: AGORA, onClose: vi.fn(), onDone: vi.fn(), ...extra }));
  const opcao = (texto) => [...dialogo().querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === texto) || null;

  it('oferece os contratos do cliente que não estão cancelados, e a avulsa', async () => {
    await abrir();
    expect(opcao('Clube+ Flow')).not.toBeNull();
    expect(opcao('Avulsa, sem contrato')).not.toBeNull();
    expect(opcao('Flex antigo')).toBeNull();
    expect(opcao('De outra pessoa')).toBeNull();
    expect(status()).toBe('Escolha de qual contrato é a cobrança.');
  });

  it('a avulsa pede a descrição e lança', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    await clicar(opcao('Avulsa, sem contrato'));
    expect(status()).toBe('Escreva a descrição.');
    expect(campo('Rótulo')).toBeNull();
    await escrever(campo('Descrição'), 'Reavaliação física');
    expect(status()).toBe('Informe o valor.');
    await escrever(campo('Valor'), '6900');
    expect(campo('Valor').value).toBe('69,00');
    expect(status()).toBe('');
    await clicar(botao('Lançar'));
    expect(writes.lancarCobranca.mock.calls[0][0]).toMatchObject({ contratoId: null, descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-11-29', lead: { id: 'l1' } });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('no contrato, pede o rótulo', async () => {
    await abrir();
    await clicar(opcao('Clube+ Flow'));
    expect(status()).toBe('Escreva o rótulo.');
    await escrever(campo('Rótulo'), 'Diferença');
    await escrever(campo('Valor'), '5000');
    await clicar(botao('Lançar'));
    expect(writes.lancarCobranca.mock.calls[0][0]).toMatchObject({ contratoId: 'k1', rotulo: 'Diferença', valorCentavos: 5000 });
  });

  it('Lançar e receber abre o Receber com o título novo', async () => {
    const onDone = vi.fn();
    await abrir({ onDone });
    await clicar(opcao('Avulsa, sem contrato'));
    await escrever(campo('Descrição'), 'Camiseta');
    await escrever(campo('Valor'), '8000');
    await clicar(botao('Lançar e receber'));
    await esperar();
    expect(dialogo().textContent).toContain('Receber');
    expect(dialogo().textContent).toContain('Camiseta');
    expect(dialogo().textContent).toContain('R$ 80,00');
    expect(onDone).not.toHaveBeenCalled();
    await clicar(botao('Receber depois'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('sem cliente, começa pela busca do cliente', async () => {
    await abrir({ lead: null });
    expect(status()).toBe('Escolha o cliente.');
    await clicar(botao('Escolher Paula'));
    expect(dialogo().textContent).toContain('Paula Teixeira');
    // Os contratos de Paula (l9): nenhum, então só a avulsa.
    expect(opcao('Clube+ Flow')).toBeNull();
    expect(opcao('Avulsa, sem contrato')).not.toBeNull();
  });
});
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/cobrancaJanelas.behavior.test.js`
Expected: FAIL ao importar `../../modals/NovaCobrancaModal.jsx`.

- [ ] **Passo 3: a janela.** Criar `src/modals/NovaCobrancaModal.jsx`:

```jsx
// A "Nova cobrança" (spec 2026-12-01-financeiro-contas-a-receber, "As
// janelas"): dentro de um contrato do cliente (o rótulo digitado e a descrição
// opcional) ou avulsa, sem contrato (a descrição obrigatória). Com `lead` null
// (a tela Financeiro, no PR 2), começa pela busca do cliente. `contratos` pode
// ser a lista da academia inteira: a janela filtra os do cliente que não estão
// cancelados. "Lançar e receber" grava e troca a janela pelo Receber do título novo.
import { useId, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT, POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { ReferrerPicker } from '../components/profile/ReferrerPicker.jsx';
import { comNomeNaTela, problemaNovaCobranca } from '../lib/financeiro/cobranca.js';
import { lerReais, maskReais } from '../lib/financeiro/recebimento.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { lancarCobranca } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';

const AVULSA = 'avulsa';

export function NovaCobrancaModal({ db, lead = null, appUser, contratos = [], onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [cliente, setCliente] = useState(lead);
  // undefined: ainda não escolheu; null: avulsa.
  const [contratoId, setContratoId] = useState(undefined);
  const [descricao, setDescricao] = useState('');
  const [rotulo, setRotulo] = useState('');
  const [valor, setValor] = useState('');
  const [vencimento, setVencimento] = useState(hoje);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [receber, setReceber] = useState(null);
  const contratoLabel = useId();
  const descId = useId();
  const rotuloId = useId();
  const valorId = useId();
  const vencId = useId();

  const doCliente = cliente ? (contratos || []).filter((c) => c.leadId === cliente.id && c.status !== 'cancelado') : [];
  const valorCentavos = lerReais(valor);
  const problema = problemaNovaCobranca({ leadId: cliente?.id, contratoId, descricao, rotulo, valorCentavos, vencimento });
  const mexeu = (fn) => (v) => { setErro(''); fn(v); };

  if (receber) {
    return (
      <ReceberTitulosModal
        db={db}
        lead={cliente}
        appUser={appUser}
        titulo={receber.titulo}
        titulos={[receber.titulo]}
        contrato={receber.contrato}
        agora={agora}
        onClose={() => onDone?.()}
        onDone={() => onDone?.()}
      />
    );
  }

  const lancar = async (eReceber) => {
    if (busy || problema) return;
    setBusy(true);
    setErro('');
    try {
      const { titulo } = await lancarCobranca({ db, lead: cliente, appUser, contratoId, descricao, rotulo, valorCentavos, vencimento });
      toast.success('Cobrança lançada.');
      if (eReceber) {
        setReceber({ titulo: comNomeNaTela(titulo), contrato: doCliente.find((c) => c.id === contratoId) || null });
        setBusy(false);
      } else {
        onDone?.();
      }
    } catch (e) {
      if (!e?.code) console.error('Erro ao lançar a cobrança:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    }
  };

  const opcoes = [...doCliente.map((c) => ({ id: c.id, label: c.planName || 'Contrato' })), { id: AVULSA, label: 'Avulsa, sem contrato' }];
  const escolhido = contratoId === null ? AVULSA : contratoId || '';

  return (
    <PopupShell
      title="Nova cobrança"
      lead={cliente || { name: 'Escolha o cliente' }}
      context={cliente ? '' : 'Busque pelo nome, CPF ou telefone.'}
      busy={busy}
      onClose={onClose}
      hint={problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton kind="ghost" className="border border-border" onClick={() => lancar(false)} disabled={busy || Boolean(problema)}>Lançar</PopupButton>
          <PopupButton onClick={() => lancar(true)} disabled={busy || Boolean(problema)}>{busy ? 'Lançando...' : 'Lançar e receber'}</PopupButton>
        </>
      )}
    >
      {!lead && (
        <div>
          <PopupLabel>Cliente</PopupLabel>
          <ReferrerPicker
            db={db}
            value={cliente}
            onSelect={(l) => { setErro(''); setCliente(l); setContratoId(undefined); }}
            clientsOnly={false}
            autoFocus
            placeholder="Buscar cliente por nome, CPF ou telefone"
            emptyText="Ninguém encontrado"
            emptyHint="Confira o nome, o CPF ou o telefone."
          />
        </div>
      )}
      {cliente && (
        <>
          <div>
            <PopupLabel id={contratoLabel}>É de qual contrato?</PopupLabel>
            <ChoiceChips
              options={opcoes}
              value={escolhido}
              onChange={mexeu((id) => setContratoId(id === AVULSA ? null : id))}
              labelledBy={contratoLabel}
            />
          </div>
          {contratoId && (
            <div>
              <PopupLabel htmlFor={rotuloId}>Rótulo</PopupLabel>
              <input id={rotuloId} maxLength={40} value={rotulo} onChange={(e) => mexeu(setRotulo)(e.target.value)} placeholder="Diferença" className={cn(POPUP_FIELD, 'w-full')} />
            </div>
          )}
          {contratoId !== undefined && (
            <div>
              <PopupLabel htmlFor={descId}>
                Descrição{contratoId ? <span className="font-medium text-muted-foreground"> (opcional)</span> : null}
              </PopupLabel>
              <input id={descId} maxLength={80} value={descricao} onChange={(e) => mexeu(setDescricao)(e.target.value)} placeholder="Reavaliação física" className={cn(POPUP_FIELD, 'w-full')} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <PopupLabel htmlFor={valorId}>Valor</PopupLabel>
              <input id={valorId} inputMode="numeric" value={valor} onChange={(e) => mexeu(setValor)(maskReais(e.target.value))} placeholder="0,00" className={cn(POPUP_FIELD, 'num w-full')} />
            </div>
            <div>
              <PopupLabel htmlFor={vencId}>Vencimento</PopupLabel>
              <input id={vencId} type="date" value={vencimento} onChange={(e) => mexeu(setVencimento)(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
            </div>
          </div>
          {contratoId === null && (
            <PopupNote>A avulsa entra no caixa e na Receita da academia, mas não na parte de nenhum consultor nem na comissão.</PopupNote>
          )}
        </>
      )}
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
```

- [ ] **Passo 4: rodar e ver passar, mais o lint das três janelas.**

Run: `npx vitest run src/lib/__tests__/cobrancaJanelas.behavior.test.js && npx eslint src/modals/TrocarVencimentoModal.jsx src/modals/RenegociarModal.jsx src/modals/NovaCobrancaModal.jsx`
Expected: PASS e lint sem erro.

- [ ] **Passo 5: commit.**

```bash
git add src/modals/NovaCobrancaModal.jsx src/lib/__tests__/cobrancaJanelas.behavior.test.js
git commit -m "$(cat <<'EOF'
feat: janela Nova cobrança, com e sem cliente

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 12: a aba Financeiro da ficha

**Files:**
- Modify: `src/components/profile/financeiro/FinanceiroTab.jsx` (arquivo inteiro)
- Test: `src/lib/__tests__/financeiroTab.test.js`, `src/lib/__tests__/financeiroAcoes.behavior.test.js`

- [ ] **Passo 1: os testes que falham.**

Em `src/lib/__tests__/financeiroTab.test.js`, trocar `import { describe, it, expect } from 'vitest';` por:

```js
import { describe, it, expect, vi } from 'vitest';

// A Nova cobrança importa a busca de cliente, que lê o Firestore.
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
```

Trocar o teste `'o menu de cancelar parcela é só do gestor'` por:

```js
    it('o menu da parcela é de quem vende, só na parcela em aberto', () => {
      const html = render({ titulos, db: {}, lead, appUser: consultor });
      expect(linha(html, '2 de 10')).toContain('Mais ações da parcela 2 de 10');
      expect(linha(html, 'Entrada')).not.toContain('Mais ações');
      expect(render({ titulos })).not.toContain('Mais ações da parcela');
    });

    it('as avulsas ficam num bloco depois dos contratos, pela descrição', () => {
      const avulsa = { id: 'a1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-12-05', status: 'aberto' };
      const html = render({ titulos: [...titulos, avulsa], db: {}, lead, appUser: consultor });
      const t = texto(html);
      expect(t.indexOf('Avulsas')).toBeGreaterThan(t.indexOf('Clube+ Flow'));
      expect(linha(html, 'Reavaliação física')).toContain('Mais ações da parcela Reavaliação física');
    });

    it('Nova cobrança aparece com a ficha, também sem parcela', () => {
      expect(render({ titulos, db: {}, lead, appUser: consultor })).toContain('Nova cobrança');
      expect(render({ titulos: [], db: {}, lead, appUser: consultor })).toContain('Nova cobrança');
      expect(render({ titulos })).not.toContain('Nova cobrança');
    });
```

Em `src/lib/__tests__/financeiroAcoes.behavior.test.js`, trocar o `vi.mock('../financeiro/titulosWrites.js', …)` por:

```js
vi.mock('../financeiro/titulosWrites.js', () => ({
  receberTitulos: vi.fn(async () => {}),
  desfazerRecebimento: vi.fn(async () => {}),
  cancelarTitulo: vi.fn(async () => {}),
  trocarVencimento: vi.fn(async () => {}),
  renegociar: vi.fn(async () => ({})),
  lancarCobranca: vi.fn(async () => ({})),
}));
vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }));
```

E acrescentar, dentro do `describe('ações da aba Financeiro'`, no fim:

```js
  const abrirMenu = async (rotulo) => {
    const gatilho = document.body.querySelector(`[aria-label="Mais ações da parcela ${rotulo}"]`);
    await act(async () => { gatilho.focus(); gatilho.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  };
  const itens = () => [...document.body.querySelectorAll('[role="menuitem"]')].map((x) => x.textContent.trim());
  const item = (texto) => [...document.body.querySelectorAll('[role="menuitem"]')].find((x) => x.textContent.trim() === texto);

  it('o consultor tem Trocar vencimento e Renegociar, e o gestor também o Cancelar parcela', async () => {
    await montar(consultor);
    await abrirMenu('1 de 10');
    expect(itens()).toEqual(['Trocar vencimento', 'Renegociar']);
    await act(async () => { root?.unmount(); });
    document.body.innerHTML = '';
    await montar(gestor);
    await abrirMenu('1 de 10');
    expect(itens()).toEqual(['Trocar vencimento', 'Renegociar', 'Cancelar parcela']);
  });

  it('Trocar vencimento abre a janela da parcela', async () => {
    await montar(consultor);
    await abrirMenu('1 de 10');
    await clicar(item('Trocar vencimento'));
    await esperar();
    expect(dialogo().textContent).toContain('Trocar vencimento');
    expect(dialogo().textContent).toContain('10/12/2026');
  });

  it('Renegociar abre com a parcela clicada marcada e as outras em aberto do contrato', async () => {
    await montar(consultor);
    await abrirMenu('1 de 10');
    await clicar(item('Renegociar'));
    await esperar();
    expect(dialogo().textContent).toContain('Clube+ Flow');
    const caixa = (rotulo) => {
      const l = [...dialogo().querySelectorAll('label')].find((x) => x.textContent.trim().startsWith(rotulo));
      return l ? document.getElementById(l.htmlFor) : null;
    };
    expect(caixa('Parcela 1 de 10').getAttribute('aria-checked')).toBe('true');
    expect(caixa('Restante').getAttribute('aria-checked')).toBe('false');
  });

  it('a avulsa não tem Renegociar', async () => {
    const avulsa = { id: 'a1', contratoId: null, ordem: 1, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-12-01', status: 'aberto' };
    await montar(consultor, [pago, restante, aberta, avulsa]);
    expect(document.body.textContent).toContain('Avulsas');
    await abrirMenu('Reavaliação física');
    expect(itens()).toEqual(['Trocar vencimento']);
  });

  it('Nova cobrança abre a janela com o cliente da ficha e devolve o foco ao botão', async () => {
    await montar(consultor);
    await clicar(botao('Nova cobrança'));
    expect(dialogo().textContent).toContain('Nova cobrança');
    expect(dialogo().textContent).toContain('Mariana Souza');
    await clicar(botao('Cancelar', dialogo()));
    await esperar();
    expect(document.activeElement?.textContent.trim()).toBe('Nova cobrança');
  });
```

- [ ] **Passo 2: rodar e ver falhar.**

Run: `npx vitest run src/lib/__tests__/financeiroTab.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js`
Expected: FAIL nos testes novos (sem menu para o consultor, sem "Avulsas", sem "Nova cobrança").

- [ ] **Passo 3: a aba.** Substituir `src/components/profile/financeiro/FinanceiroTab.jsx` inteiro por:

```jsx
// A aba Financeiro da ficha (spec 2026-11-29-financeiro-do-cliente, seção 4;
// mockup 2026-11-28-financeiro.html, tela 3, lista A; e spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"): os totais no alto, o
// botão Nova cobrança, uma tabela por contrato que tem títulos, do mais novo
// para o mais antigo, e as avulsas num bloco no fim. Receber na aberta e na
// vencida, Ver recebimento na paga e o menu ⋯ na aberta, com Trocar vencimento,
// Renegociar (só no contrato) e, para o gestor, Cancelar parcela. A conta mora
// em src/lib/financeiro/titulos.js, e o "vencido" é do dia de Brasília.
import { useRef, useState } from 'react';
import { CalendarClock, MoreHorizontal, Plus, Repeat, XCircle } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtBRL } from '../../../lib/format.js';
import { isGestor } from '../../../lib/acesso.js';
import { getSafeDateOrNull, fromDateInputValue } from '../../../lib/dates.js';
import { comNomeNaTela } from '../../../lib/financeiro/cobranca.js';
import { diasDeAtraso, hojeEmBrasilia, situacaoDoTitulo, totaisDoCliente } from '../../../lib/financeiro/titulos.js';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui/dropdown-menu.jsx';
import { ReceberTitulosModal } from '../../../modals/ReceberTitulosModal.jsx';
import { VerRecebimentoModal } from '../../../modals/VerRecebimentoModal.jsx';
import { CancelarTituloModal } from '../../../modals/CancelarTituloModal.jsx';
import { TrocarVencimentoModal } from '../../../modals/TrocarVencimentoModal.jsx';
import { RenegociarModal } from '../../../modals/RenegociarModal.jsx';
import { NovaCobrancaModal } from '../../../modals/NovaCobrancaModal.jsx';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmm = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) || '';
const ddmmaaaa = (iso) => fromDateInputValue(iso)?.toLocaleDateString('pt-BR') || '';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
// A avulsa aparece pela descrição.
const nomeDaLinha = (t) => (t.contratoId ? t.rotulo : t.descricao || t.rotulo);

const SITUACAO = {
  aberto: { texto: 'Em aberto', classe: 'bg-yellow-500/15 text-yellow-800 dark:text-yellow-300' },
  pago: { texto: 'Paga', classe: 'bg-emerald-500/10 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  vencido: { texto: 'Vencida', classe: 'bg-rose-500/10 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  cancelado: { texto: 'Cancelada', classe: 'bg-slate-500/10 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300' },
};

const BOTAO = 'inline-flex h-8 items-center rounded-lg px-3 text-[12.5px] font-semibold whitespace-nowrap transition outline-none focus-visible:anel-foco';
const BOTAO_CHEIO = cn(BOTAO, 'bg-brand-600 text-white hover:bg-brand-700 focus-visible:ring-offset-2 focus-visible:ring-offset-background');
const BOTAO_CONTORNO = cn(BOTAO, 'border border-border bg-card text-foreground hover:border-brand-200 dark:hover:border-brand-500/45');
const BOTAO_FANTASMA = cn(BOTAO, 'text-muted-foreground hover:bg-muted hover:text-foreground');

function notaDe(t, situacao, hoje) {
  if (situacao === 'pago') {
    const r = t.recebimento || {};
    const parte = r.valorCentavos != null && r.valorCentavos < t.valorCentavos ? `${brl(r.valorCentavos)} de ${brl(t.valorCentavos)}` : null;
    return [r.data ? `Paga em ${ddmm(r.data)}` : 'Paga', r.forma, parte].filter(Boolean).join(' · ');
  }
  if (situacao === 'vencido') return `Venceu há ${plural(diasDeAtraso(t, hoje), 'dia', 'dias')}`;
  if (situacao === 'cancelado') {
    const em = getSafeDateOrNull(t.cancelamento?.em);
    return [em ? `Cancelada em ${em.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}` : null, t.cancelamento?.motivo].filter(Boolean).join(' · ');
  }
  return '';
}

// O restante vem logo depois do título de origem, que tem a mesma ordem.
const emOrdem = (a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)
  || (a.restanteDe ? 1 : 0) - (b.restanteDe ? 1 : 0)
  || String(a.vencimento).localeCompare(String(b.vencimento));

function Total({ titulo, valor, linha, tom }) {
  return (
    <div className="rounded-2xl border border-border bg-card px-[18px] py-4 shadow-card">
      <div className="text-[12.5px] text-muted-foreground">{titulo}</div>
      <div className={cn('num mt-1 font-display text-[26px] font-bold leading-tight', tom)}>{valor}</div>
      <div className="mt-0.5 text-[12.5px] text-muted-foreground">{linha}</div>
    </div>
  );
}

// O menu da linha em aberto, de quem vende. A janela abre depois de o menu
// fechar e devolver o foco ao botão (o MoreActionsMenu explica por quê).
function MenuDaParcela({ rotulo, gestor, podeRenegociar, onTrocar, onRenegociar, onCancelar }) {
  const depois = useRef(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Mais ações da parcela ${rotulo}`}
        className="grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco data-[state=open]:bg-muted"
      >
        <MoreHorizontal size={15} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="w-52 rounded-xl"
        onCloseAutoFocus={() => {
          const run = depois.current;
          depois.current = null;
          if (run) setTimeout(run, 0);
        }}
      >
        <DropdownMenuItem onSelect={() => { depois.current = onTrocar; }} className="cursor-pointer">
          <CalendarClock className="size-4" aria-hidden="true" /> Trocar vencimento
        </DropdownMenuItem>
        {podeRenegociar && (
          <DropdownMenuItem onSelect={() => { depois.current = onRenegociar; }} className="cursor-pointer">
            <Repeat className="size-4" aria-hidden="true" /> Renegociar
          </DropdownMenuItem>
        )}
        {gestor && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { depois.current = onCancelar; }} className="cursor-pointer text-rose-700 focus:text-rose-700 dark:text-rose-300 dark:focus:text-rose-300">
              <XCircle className="size-4 text-rose-600 dark:text-rose-300" aria-hidden="true" /> Cancelar parcela
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TabelaDeTitulos({ lista, hoje, comAcoes, gestor, primeiraColuna, registrar, abrir }) {
  return (
    <div className="mt-2.5 overflow-x-auto overscroll-x-contain">
      <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
        <thead>
          <tr className="text-left text-[12px] text-muted-foreground">
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">{primeiraColuna}</th>
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Vencimento</th>
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Valor</th>
            <th scope="col" className="border-b border-border px-2.5 py-2 font-semibold">Situação</th>
            {comAcoes && <th scope="col" className="border-b border-border px-2.5 py-2"><span className="sr-only">Ação</span></th>}
          </tr>
        </thead>
        <tbody>
          {lista.map((t) => {
            const s = situacaoDoTitulo(t, hoje);
            const nota = notaDe(t, s, hoje);
            const devendo = s === 'aberto' || s === 'vencido';
            const nome = nomeDaLinha(t);
            return (
              <tr key={t.id} data-situacao={s} className={cn('border-b border-border last:border-b-0', s === 'vencido' && 'bg-rose-500/[0.04]')}>
                <td className="px-2.5 py-[11px] font-medium">{nome}</td>
                <td className="num px-2.5 py-[11px]">{ddmmaaaa(t.vencimento)}</td>
                <td className="num px-2.5 py-[11px]">{brl(t.valorCentavos)}</td>
                <td className="px-2.5 py-[11px]">
                  <span className={cn('inline-flex h-[22px] items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap', SITUACAO[s].classe)}>
                    <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                    {SITUACAO[s].texto}
                  </span>
                  {nota && <span className="ml-2 text-[12.5px] text-muted-foreground">{nota}</span>}
                </td>
                {comAcoes && (
                  <td className="px-2.5 py-[7px] text-right">
                    <div ref={registrar(t.id)} tabIndex={-1} data-acao-titulo={t.id} className="inline-flex items-center justify-end gap-1 rounded-lg outline-none">
                      {devendo && (
                        <button type="button" onClick={() => abrir('receber', t.id)} className={s === 'vencido' ? BOTAO_CHEIO : BOTAO_CONTORNO}>
                          Receber<span className="sr-only"> a parcela {nome}</span>
                        </button>
                      )}
                      {devendo && (
                        <MenuDaParcela
                          rotulo={nome}
                          gestor={gestor}
                          podeRenegociar={Boolean(t.contratoId)}
                          onTrocar={() => abrir('trocar', t.id)}
                          onRenegociar={() => abrir('renegociar', t.id)}
                          onCancelar={() => abrir('cancelar', t.id)}
                        />
                      )}
                      {s === 'pago' && (
                        <button type="button" onClick={() => abrir('ver', t.id)} className={BOTAO_FANTASMA}>
                          Ver recebimento<span className="sr-only"> da parcela {nome}</span>
                        </button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// `titulos` é null enquanto carrega. `contratos` são os contratos do lead
// (leadContracts), de onde saem o plano, o valor, a data da venda e o limite
// do cartão. Sem `db`, a aba fica só de leitura.
export function FinanceiroTab({ titulos, contratos, db = null, lead = null, appUser = null, agora = new Date() }) {
  // A ação aberta: { tipo: 'receber' | 'ver' | 'cancelar' | 'trocar' | 'renegociar' | 'nova', id }.
  const [acao, setAcao] = useState(null);
  const celulas = useRef(new Map());
  const novaRef = useRef(null);

  if (titulos == null) return <p className="px-1 py-6 text-[13px] text-muted-foreground">Carregando as parcelas…</p>;

  const hoje = hojeEmBrasilia(agora);
  const gestor = isGestor(appUser);
  const comAcoes = Boolean(db && lead);
  const contratoDe = (id) => (contratos || []).find((c) => c.id === id) || null;
  const abrir = (tipo, id = null) => setAcao({ tipo, id });
  const registrar = (id) => (el) => { if (el) celulas.current.set(id, el); else celulas.current.delete(id); };
  // O pop-up não tem gatilho próprio: fechado, o foco volta à célula de ação da
  // linha (ou ao Nova cobrança), que continua na tela quando o botão dela troca.
  const fechar = () => {
    const id = acao?.id;
    setAcao(null);
    setTimeout(() => (id ? celulas.current.get(id) : novaRef.current)?.focus(), 0);
  };
  const aberto = acao?.id ? titulos.find((t) => t.id === acao.id) || null : null;
  const base = { db, lead, appUser, onClose: fechar, onDone: fechar };
  const props = aberto ? { ...base, titulo: aberto, contrato: contratoDe(aberto.contratoId) } : null;
  const emAbertoDoMesmo = aberto ? titulos.filter((t) => t.status === 'aberto' && t.contratoId === aberto.contratoId) : [];

  const botaoNova = comAcoes && (
    <div className="flex justify-end">
      <button ref={novaRef} type="button" onClick={() => abrir('nova')} className={BOTAO_CONTORNO}>
        <Plus size={14} aria-hidden="true" className="mr-1" />Nova cobrança
      </button>
    </div>
  );
  const janelas = (
    <>
      {acao?.tipo === 'receber' && aberto && <ReceberTitulosModal {...props} titulo={comNomeNaTela(aberto)} titulos={emAbertoDoMesmo.map(comNomeNaTela)} />}
      {acao?.tipo === 'ver' && aberto && <VerRecebimentoModal {...props} titulos={titulos} />}
      {acao?.tipo === 'cancelar' && aberto && <CancelarTituloModal {...props} />}
      {acao?.tipo === 'trocar' && aberto && <TrocarVencimentoModal {...props} agora={agora} />}
      {acao?.tipo === 'renegociar' && aberto && (
        <RenegociarModal {...base} contrato={contratoDe(aberto.contratoId)} titulos={emAbertoDoMesmo} marcados={[aberto.id]} agora={agora} />
      )}
      {acao?.tipo === 'nova' && <NovaCobrancaModal {...base} contratos={contratos} agora={agora} />}
    </>
  );

  if (titulos.length === 0) {
    return (
      <div className="flex flex-col gap-3.5">
        {botaoNova}
        <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-10 text-center text-[13.5px] text-muted-foreground">
          Nenhuma parcela lançada. As vendas feitas antes do Financeiro não aparecem aqui.
        </div>
        {janelas}
      </div>
    );
  }

  const tot = totaisDoCliente(titulos, hoje);
  const porContrato = new Map();
  const avulsas = [];
  for (const t of titulos) {
    if (!t.contratoId) { avulsas.push(t); continue; }
    if (!porContrato.has(t.contratoId)) porContrato.set(t.contratoId, []);
    porContrato.get(t.contratoId).push(t);
  }
  const vendaDe = (id) => getSafeDateOrNull(contratoDe(id)?.createdAt) || getSafeDateOrNull(contratoDe(id)?.startsAt);
  const grupos = [...porContrato.entries()]
    .map(([id, lista]) => ({ id, contrato: contratoDe(id), venda: vendaDe(id), lista: lista.slice().sort(emOrdem) }))
    .sort((a, b) => (b.venda?.getTime() || 0) - (a.venda?.getTime() || 0));
  const tabela = { hoje, comAcoes, gestor, registrar, abrir };

  return (
    <div className="flex flex-col gap-3.5">
      {botaoNova}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Total titulo="Em aberto" valor={brl(tot.aberto.centavos)} linha={plural(tot.aberto.qtd, 'parcela', 'parcelas')} />
        <Total
          titulo="Vencido"
          valor={brl(tot.vencido.centavos)}
          linha={tot.vencido.qtd ? `${plural(tot.vencido.qtd, 'parcela vencida', 'parcelas vencidas')}, desde ${ddmm(tot.vencido.desde)}` : 'Nada vencido'}
          tom={tot.vencido.qtd ? 'text-rose-700 dark:text-rose-300' : null}
        />
        <Total titulo="Pago" valor={brl(tot.pago.centavos)} linha={plural(tot.pago.qtd, 'parcela', 'parcelas')} tom="text-emerald-700 dark:text-emerald-300" />
      </div>

      {grupos.map((g) => {
        const parcelas = g.lista.filter((t) => !t.restanteDe).length;
        return (
          <section key={g.id} className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-card">
            <div className="flex flex-wrap items-baseline justify-between gap-2.5">
              <h3 className="font-display text-[16px] font-bold leading-tight">
                {g.contrato?.planName || 'Contrato'}
                {g.contrato?.value != null ? ` · ${fmtBRL(g.contrato.value)} em ${plural(parcelas, 'parcela', 'parcelas')}` : ''}
              </h3>
              {g.venda && <span className="text-[12.5px] text-muted-foreground">Vendido em {g.venda.toLocaleDateString('pt-BR')}</span>}
            </div>
            <TabelaDeTitulos lista={g.lista} primeiraColuna="Parcela" {...tabela} />
          </section>
        );
      })}

      {avulsas.length > 0 && (
        <section className="rounded-2xl border border-border bg-card px-5 py-[18px] shadow-card">
          <div className="flex flex-wrap items-baseline justify-between gap-2.5">
            <h3 className="font-display text-[16px] font-bold leading-tight">Avulsas</h3>
            <span className="text-[12.5px] text-muted-foreground">Cobranças sem contrato</span>
          </div>
          <TabelaDeTitulos lista={avulsas.slice().sort(emOrdem)} primeiraColuna="Cobrança" {...tabela} />
        </section>
      )}

      {janelas}
    </div>
  );
}
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/financeiroTab.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js src/lib/__tests__/receberTitulos.behavior.test.js src/lib/__tests__/profileLinks.test.js && npx eslint src/components/profile/financeiro/FinanceiroTab.jsx`
Expected: PASS e lint sem erro. O teste "o gestor cancela a parcela pelo menu da linha" continua passando (o item continua "Cancelar parcela").

- [ ] **Passo 5: commit.**

```bash
git add src/components/profile/financeiro/FinanceiroTab.jsx src/lib/__tests__/financeiroTab.test.js src/lib/__tests__/financeiroAcoes.behavior.test.js
git commit -m "$(cat <<'EOF'
feat: aba Financeiro com menu da parcela, Nova cobrança e bloco Avulsas

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 13: Meta de Receita, Comissões, aviso e linha do tempo

**Files:**
- Modify: `src/lib/inicio/avisosNovos.js:64-86`, `src/lib/metas/medir.js:11-12`, `src/lib/comissoes/calcular.js:10`
- Test: `src/lib/__tests__/avisosNovos.test.js`, `src/lib/__tests__/medir.test.js`, `src/lib/__tests__/comissoesCalcular.test.js`, `src/lib/__tests__/financeiroLinhaDoTempo.test.js`

- [ ] **Passo 1: os testes.**

Em `medir.test.js`, dentro de `describe('os tipos de meta'`, depois do teste `'receita: os títulos pagos do mês…'`:

```js
  it('receita: o título avulso pago entra no total da academia e em nenhuma pessoa', () => {
    const comAvulsa = [...titulos, { id: 't9', contratoId: null, status: 'pago', valorCentavos: 6900, recebimento: { valorCentavos: 6900, data: '2026-11-15' } }];
    const [m] = medirMetas({ metas: [{ id: 'r', tipo: 'receita', alvo: 100000, divisao: [{ userId: 'ana', alvo: 50000 }] }], mes: '2026-11', agora: AGORA, contratos, titulos: comAvulsa });
    expect(m.feito).toBe(86900);
    expect(m.feitoPorPessoa).toEqual({ ana: 60000, bruno: 20000 });
    expect(m.pessoas).toMatchObject([{ userId: 'ana', feito: 60000 }]);
  });
```

Em `comissoesCalcular.test.js`, dentro de `describe('no recebimento'`:

```js
  it('o título avulso (sem contrato) não vira linha', () => {
    const comAvulsa = [...titulos, { id: 't9', contratoId: null, rotulo: 'Avulsa', status: 'pago', recebimento: { valorCentavos: 6900, data: '2026-11-04' } }];
    const r = conta([regra('toda', { percentual: 10 })], { config: RECEBIMENTO, titulos: comAvulsa });
    expect(r.pessoas.flatMap((p) => p.vendas.map((v) => v.chave))).not.toContain('titulo:t9');
  });
```

Em `avisosNovos.test.js`, dentro de `describe('a parcela vencida'`:

```js
  it('a cobrança avulsa vencida avisa o gestor e só o consultor que a criou, pela descrição', () => {
    const avulsa = { id: 'a1', leadId: 'l3', contratoId: null, rotulo: 'Avulsa', descricao: 'Reavaliação física', valorCentavos: 6900, vencimento: '2026-11-15', status: 'aberto', criadoPorId: 'ana' };
    const lista = [...titulos, avulsa];
    expect(parcelasVencidas({ titulos: lista, contratos, appUser: gestor, hoje: HOJE }).map((p) => p.tituloId)).toContain('a1');
    expect(parcelasVencidas({ titulos: lista, contratos, appUser: ana, hoje: HOJE }).map((p) => p.tituloId)).toContain('a1');
    expect(parcelasVencidas({ titulos: lista, contratos, appUser: bruno, hoje: HOJE }).map((p) => p.tituloId)).not.toContain('a1');
    const [p] = parcelasVencidas({ titulos: [avulsa], contratos, appUser: gestor, hoje: HOJE });
    expect(p).toMatchObject({ id: 'parcela:a1', leadId: 'l3', rotulo: 'Reavaliação física', nome: 'Cliente' });
  });
```

Em `financeiroLinhaDoTempo.test.js`, dentro do `describe('a interação do Financeiro'`:

```js
  it('a cobrança lançada, a troca de vencimento e a renegociação também caem no balde Contrato e não são contato', () => {
    for (const text of [
      'Cobrança lançada: Reavaliação física, R$ 69,00, vence 01/12.',
      'Vencimento da parcela 3 de 10 trocado de 10/11 para 10/12. Motivo: x.',
      'Renegociação de 2 parcelas (R$ 241,76) em 3x (R$ 80,60 e 2x de R$ 80,58), a primeira em 05/12. Motivo: x.',
    ]) {
      const i = { ...recebimento, text };
      expect(classifyInteraction(i)).toBe('contract');
      expect(isContactInteraction(i)).toBe(false);
    }
  });
```

- [ ] **Passo 2: rodar.**

Run: `npx vitest run src/lib/__tests__/medir.test.js src/lib/__tests__/comissoesCalcular.test.js src/lib/__tests__/avisosNovos.test.js src/lib/__tests__/financeiroLinhaDoTempo.test.js`
Expected: só o teste do aviso falha (o consultor que criou a avulsa não recebe, e o rótulo sai "Avulsa"). Os de Meta, Comissões e linha do tempo já passam: o código de hoje deixa o título sem contrato fora das pessoas (`porId.get(null)` é `undefined`) e da comissão (`entra(undefined)` é falso). Eles ficam como teste de regressão.

- [ ] **Passo 3: a implementação.**

Em `src/lib/inicio/avisosNovos.js`, no comentário do topo, trocar o item da parcela vencida por:

```js
//   - Parcela vencida: título em aberto com o vencimento antes de hoje (dia de
//     Brasília). O gestor vê as de todos; o consultor, as dos contratos dele
//     (o consultantId do contrato, a regra da carteira do Início) e as avulsas
//     que ele criou (criadoPorId; spec 2026-12-01-financeiro-contas-a-receber).
//     O professor não vê, porque não lê títulos. Some quando a parcela é paga
//     ou cancelada.
```

E, dentro de `parcelasVencidas`, trocar o corpo do `.flatMap((t) => { … })` por:

```js
    .flatMap((t) => {
      const c = porId.get(t.contratoId);
      const dono = t.contratoId ? c?.consultantId : t.criadoPorId;
      if (!gestor && dono !== appUser.id) return [];
      return [{
        id: idParcela(t.id),
        tituloId: t.id,
        leadId: t.leadId,
        nome: c?.leadName || 'Cliente',
        rotulo: t.contratoId ? t.rotulo : t.descricao || t.rotulo,
        valorCentavos: t.valorCentavos,
        vencimento: t.vencimento,
        at: diaSeguinte(t.vencimento),
      }];
    })
```

Em `src/lib/metas/medir.js`, trocar as linhas 11 e 12 do comentário por:

```js
//   - Receita: o recebimento dos títulos pagos no mês, pelo vendedor do
//     contrato do título. O título sem contrato (a cobrança avulsa) entra no
//     total da academia e em nenhuma pessoa.
```

Em `src/lib/comissoes/calcular.js`, na linha 10 do comentário (`//   - No recebimento: cada título pago no mês. …`), acrescentar logo abaixo a linha:

```js
//     O título sem contrato (a cobrança avulsa) não vira linha.
```

- [ ] **Passo 4: rodar e ver passar.**

Run: `npx vitest run src/lib/__tests__/medir.test.js src/lib/__tests__/comissoesCalcular.test.js src/lib/__tests__/avisosNovos.test.js src/lib/__tests__/financeiroLinhaDoTempo.test.js`
Expected: PASS.

- [ ] **Passo 5: commit.**

```bash
git add src/lib/inicio/avisosNovos.js src/lib/metas/medir.js src/lib/comissoes/calcular.js src/lib/__tests__/avisosNovos.test.js src/lib/__tests__/medir.test.js src/lib/__tests__/comissoesCalcular.test.js src/lib/__tests__/financeiroLinhaDoTempo.test.js
git commit -m "$(cat <<'EOF'
feat: avulsa no aviso de parcela vencida, na Meta de Receita e nas Comissões

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 14: o CLAUDE.md do Stronilead

**Files:**
- Modify: `CLAUDE.md` (fim da seção "## Financeiro do cliente", logo antes de "## Lançar contrato (Stronix 2.0)")

- [ ] **Passo 1: o texto.** Acrescentar, no fim da seção "Financeiro do cliente" (antes da linha `## Lançar contrato (Stronix 2.0)`):

```markdown
- **Cobrança, troca de vencimento e renegociação** (projeto A do Financeiro, PR 1; spec `docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md`, plano `docs/superpowers/plans/2026-12-01-financeiro-01-dados-e-janelas.md`). A tela Financeiro (fila, A receber e Caixa) é o PR 2.
  - **Contas puras** em `src/lib/financeiro/cobranca.js` (só importa `./titulos.js` e `../format.js`): `itensDaFila`, `fraseDoItem`, `mensagemDeCobranca`, `agruparPorVencimento`, `caixaDoDia`, `problemaTrocaVencimento`, `problemaRenegociacao`, `problemaNovaCobranca` (devolvem o que falta ou `''`), `parcelasDaRenegociacao`, `vezesTexto`, `descontoDaRenegociacao`, `comNomeNaTela` e os três textos da linha do tempo.
  - **Título avulso:** `contratoId: null`, `rotulo: 'Avulsa'`, `ordem: 1` e `descricao` (1 a 80 caracteres, obrigatória sem contrato). O restante do recebimento parcial da avulsa copia a `descricao`. Na tela e nas frases, a avulsa aparece pela descrição.
  - **Cobrança no contrato:** o rótulo digitado (até 40), a `descricao` opcional e a `ordem` depois da maior do contrato (`proximaOrdem`, uma consulta por `contratoId` fora da transação; duas gravações juntas podem repetir a ordem, aceito).
  - **Troca de vencimento** (`trocarVencimento`, transação): só título em aberto e com o vencimento que a janela mostrou; o novo é hoje ou depois; a troca vai para o fim de `trocasVencimento` (`{ de, para, motivo, porId, porNome, em }`, `em` em texto ISO).
  - **Renegociação** (`renegociar`, transação): parcelas em aberto de um mesmo contrato (1 a 24), canceladas com o motivo "Renegociada: …" (espaços e quebras de linha juntados num espaço), `renegociacaoId` e `renegociadoPara` (a primeira nova); as novas nascem no mesmo contrato pela divisão da venda, com "Renegociação 1 de 3", `renegociacaoId` e `renegociadoDe`.
  - **Nova cobrança** (`lancarCobranca`, lote): devolve `{ id, titulo }`, para o "Lançar e receber" abrir o `ReceberTitulosModal` com o título novo.
  - **Recusa:** o título que mudou com a janela aberta dá `code: 'nao-aberto'` e "Essa parcela mudou. Feche e abra de novo."; a validação dá `code: 'invalido'`.
  - **Regra** (`firestore.rules`, publicada à mão antes do merge): o create aceita `descricao`, `renegociacaoId` e `renegociadoDe` (`descricaoOk`, `novaDaRenegociacao`, que confere só o `renegociadoDe[0]` pelo `getAfter`), e `contratoId` é texto ou `null` com descrição. O update ganha `vencimentoTrocado()` e `tituloRenegociado()`, os dois de quem vende. A regra não confere "hoje ou depois"; a gravação confere.
  - **Janelas** (`src/modals/`, sobre o `PopupShell`): `TrocarVencimentoModal`, `RenegociarModal` (as vencidas primeiro, o total acompanha a seleção até a pessoa digitar, o desconto aparece no rodapé) e `NovaCobrancaModal` (com `lead` null começa pela busca do cliente; filtra os contratos do cliente que não estão cancelados). O que falta vai no rodapé e a recusa num `role="alert"`, sem fechar.
  - **Aba Financeiro da ficha:** o botão Nova cobrança (também sem parcela), o menu ⋯ da parcela em aberto para quem vende (Trocar vencimento, Renegociar só no contrato e, para o gestor, Cancelar parcela) e o bloco "Avulsas" depois dos contratos.
  - **Em volta:** a avulsa paga entra na Meta de Receita da academia e em nenhuma pessoa, não vira linha de comissão no recebimento, e a vencida avisa o gestor e quem a criou (`criadoPorId`). Os três textos novos usam o tipo `financeiro` (balde Contrato, não é contato).
  - **Testes:** `cobranca.test.js`, `titulosWrites.test.js`, `titulosRules.test.js`, `cobrancaJanelas.behavior.test.js` e `financeiroAcoes.behavior.test.js` (jsdom), `financeiroTab.test.js`, `medir.test.js`, `comissoesCalcular.test.js`, `avisosNovos.test.js` e `financeiroLinhaDoTempo.test.js`.
```

- [ ] **Passo 2: commit.**

```bash
git add CLAUDE.md
git commit -m "$(cat <<'EOF'
docs: cobrança, troca de vencimento e renegociação no CLAUDE.md

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
)"
```

---

### Tarefa 15: verificação e publicação da regra

**Files:** nenhum arquivo novo.

- [ ] **Passo 1: a verificação do CI.**

Run: `npm run lint && npm test && npm run verificar:sentry && npm run build`
Expected: tudo verde. Se algum teste que monta a ficha (`LeadProfileView`) quebrar por import do `ReferrerPicker` ou do `firebase.js` pela `NovaCobrancaModal`, acrescente ao teste o mesmo `vi.mock('../../components/profile/ReferrerPicker.jsx', () => ({ ReferrerPicker: () => null }))` usado no `financeiroTab.test.js`.

- [ ] **Passo 2: o teste à mão no preview (antes do merge, com o Johnny).** Na STRONIX, numa ficha de cliente de teste:
  - Nova cobrança avulsa de R$ 1,00 e "Lançar e receber" no Pix (confere a regra do create com `descricao` e do restante, se receber em parte).
  - Trocar o vencimento de uma parcela.
  - Renegociar 2 parcelas em 3x e, depois, o caso maior que a tela permite (por exemplo 10 parcelas em 12x). **Atenção ao limite de 20 acessos a documento por lote nas regras do Firestore:** cada gravação do lote chama `getAfter` e as funções de academia e de papel; leituras do mesmo documento costumam ser reaproveitadas, mas isso não é garantido. Se o lote grande der permission-denied, limitar o máximo de parcelas marcadas e de vezes (constante `RENEGOCIACAO_MAX`) até passar, e registrar o novo limite aqui e no `CLAUDE.md`.

- [ ] **Passo 3 (antes do merge): publicar a regra.** Com o OK do Johnny, publicar o `firestore.rules` (pelo console ou pelo SDK de administrador, como nos PRs anteriores) e anotar no PR o ruleset novo e o anterior, para voltar.

- [ ] **Passo 4:** abrir o PR com o resumo das tarefas, os pontos em aberto abaixo e o lembrete de que a regra precisa estar publicada antes do merge.

---

## Pontos em aberto

- **Limite de acessos das regras no lote da renegociação** (Tarefa 15, passo 2): 24 canceladas mais 24 novas fazem até 48 gravações num lote, cada uma com um `getAfter`. A regra de 20 acessos por lote pode recusar o caso grande se o Firestore não reaproveitar as leituras do mesmo documento.
- **"Hoje ou depois"** do vencimento novo e do primeiro vencimento só é conferido no app; a regra não compara data.
- **A regra confere só o `renegociadoDe[0]`** (a regra não percorre lista); as outras ligações são garantidas pela gravação.
- **`ordem` repetida** em duas cobranças lançadas no mesmo instante no mesmo contrato (decisão 1).
- **Corrigir o contrato** continua sem refazer os títulos (projeto B).
- **Teste logado:** nada foi visto com dado real, só em jsdom.
