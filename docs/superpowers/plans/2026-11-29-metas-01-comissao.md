# Metas da academia, PR 1: comissão no contrato

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, cada contrato à venda diz se gera comissão, quanto paga por venda e quanto do valor entra para a meta de faturamento, e o contrato vendido guarda uma cópia disso (`comissaoRegra`).

**Arquitetura:**
- **A leitura** fica em `src/lib/contratosRegras.js`, puro, no molde do `regraDeTrancamento`: `regraDeComissao` (o plano), `comissaoDoContrato` (o contrato vendido) e `comissaoTexto` (a coluna).
- **A gaveta** (`ContratoGaveta`) ganha o bloco "Comissão e meta", e a tabela (`ContratosSection`) ganha a coluna Comissão.
- **A venda** (`ContractModal`) copia a regra no `contractExtra`, como já copia o `trancamentoRegra` e o `parcelasRegra`.

**Spec:** `docs/superpowers/specs/2026-11-29-comissao-no-contrato-e-metas-design.md`, Parte 1. Visão geral em `2026-11-29-metas-00-visao-geral.md`, que entra no #345.

**Regras do Firestore:** não mudam. `stronix_planos` só o gestor grava, sem limite de chaves, e `stronix_contratos` aceita na criação qualquer chave de quem não é professor.

---

## Decisões deste plano

1. **Os campos no plano:** `geraComissao` (ausente é true), `comissaoPorVendaCentavos` (ausente é 0) e `percentualMeta` (ausente é 100, inteiro de 0 a 100). Fora da faixa vale o padrão.
2. **"Só no tipo Sem recorrência":** hoje a gaveta só cria contrato sem recorrência ("Com recorrência" está em breve), então o bloco aparece em todo contrato. O freepass não tem o bloco.
3. **Com "Gera comissão" desligado,** o campo da comissão por venda some e grava 0. O percentual da meta continua: ele vale para a meta de faturamento, não para a comissão.
4. **A coluna Comissão:**
   - "R$ 30 + 50% na meta", com os centavos só quando há;
   - "100% na meta" sem comissão por venda;
   - "Não gera", com ", 50% na meta" quando o percentual não é 100;
   - no freepass, "Não se aplica".
5. **O contrato sem `comissaoRegra`** (os de antes, os importados e os das academias sem o módulo) lê os padrões: gera comissão, sem valor por venda e 100% na meta.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/contratosRegras.js` | `regraDeComissao`, `comissaoDoContrato`, `comissaoTexto`, e os três campos no `rascunhoDoPlano`, no `problemaDoContrato` e no `planoDoRascunho` |
| `src/views/settings/contratos/ContratoGaveta.jsx` | o bloco "Comissão e meta" |
| `src/views/settings/contratos/ContratosSection.jsx` | a coluna Comissão |
| `src/modals/ContractModal.jsx` | `comissaoRegra` no `contractExtra`, com o módulo |
| testes | `contratosRegras.test.js`, `contratosSection.behavior.test.js` e `contratosVenda.behavior.test.js` |
| `CLAUDE.md` | a tela Contratos e a venda |

---

### Tarefa 1: a leitura (`contratosRegras.js`)

- [ ] **Passo 1: testes que falham** (`contratosRegras.test.js`):
  - **`regraDeComissao`:**
    - o plano vazio dá `{ geraComissao: true, comissaoPorVendaCentavos: 0, percentualMeta: 100 }`;
    - `{ geraComissao: false, comissaoPorVendaCentavos: 3000, percentualMeta: 50 }` é lido como está;
    - o percentual 0 vale;
    - o percentual 120, a comissão negativa e a comissão quebrada (12.5) voltam ao padrão.
  - **`comissaoDoContrato`:** sem `comissaoRegra`, os padrões; com ela, a dela.
  - **`comissaoTexto`:**
    - "R$ 30 + 50% na meta";
    - "R$ 30,50 + 100% na meta";
    - "100% na meta";
    - "Não gera";
    - "Não gera, 50% na meta".
  - **Rascunho:**
    - o rascunho traz `geraComissao`, `comissao` (texto) e `percentualMeta` (texto);
    - o `problemaDoContrato` recusa a comissão inválida ("Informe a comissão em reais, ou deixe vazio.") e o percentual fora de 0 a 100 ("O percentual da meta vai de 0 a 100.");
    - o `planoDoRascunho` grava os três, com a comissão em centavos e 0 quando não gera.
- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.

### Tarefa 2: a gaveta e a coluna

- [ ] **Passo 1: testes que falham** (`contratosSection.behavior.test.js`):
  - a tabela tem a coluna Comissão, com o texto de cada contrato, e o freepass mostra "Não se aplica";
  - o contrato novo grava os três campos, e desligar "Gera comissão" esconde o campo e grava 0.
- [ ] **Passo 2:** falha.
- [ ] **Passo 3:** implementar o bloco "Comissão e meta":
  - a chave "Gera comissão" no título;
  - "Comissão por venda (R$)", opcional;
  - "Entra para a meta (%)";
  - a frase de exemplo com o valor do contrato: "Com 50%, uma venda de R$ 2.988,00 soma R$ 1.494,00 para a meta.".
  - Na tabela, a coluna Comissão vem depois de Parcelamento.
- [ ] **Passo 4:** passa.

### Tarefa 3: a cópia na venda

- [ ] **Passo 1: teste que falha** (`contratosVenda.behavior.test.js`):
  - com o módulo, a matrícula e a renovação gravam a `comissaoRegra` do plano;
  - o plano sem os campos grava os padrões;
  - sem o módulo, nada.
- [ ] **Passo 2:** falha. **Passo 3:** `comissaoRegra: regraDeComissao(plan)` no `contractExtra` do `ContractModal`, ao lado do `trancamentoRegra`. **Passo 4:** passa.

### Tarefa 4: verificação, harness, CLAUDE.md e commit

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] Harness: a tabela com a coluna e a gaveta com o bloco, no claro e no escuro.
- [ ] `CLAUDE.md`: a tela Contratos (os três campos e a coluna) e a cópia na venda.
- [ ] Commit (`feat: comissão no contrato (Stronix 2.0)`), sem push.
