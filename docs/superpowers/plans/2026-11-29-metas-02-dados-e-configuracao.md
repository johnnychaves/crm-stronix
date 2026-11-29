# Metas da academia, PR 2: dados e configuração

> **Para quem executa:** OBRIGATÓRIO usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Os passos usam checkbox (`- [ ]`).

**Objetivo:** com o Stronix 2.0, o gestor abre Configurações → Administrativo → Metas da academia, escolhe o mês e monta as metas dele: cria, edita em três passos e copia as do mês anterior. As metas ficam em `stronix_metas`, um documento por mês.

**Arquitetura:**
- **Conta:** pura, em `src/lib/metas/metas.js`: os tipos, o nome de cada meta, a validação do rascunho, a divisão igual, o que se grava e a cópia do mês anterior.
- **Gravação:** `src/lib/metas/metasWrites.js`, uma transação por gravação, que lê o documento do mês e regrava a lista inteira. Duas abas salvando juntas não perdem meta.
- **Leitura:** o hook `useMetasDoMes`, que assina o documento do mês, preso ao portão de ociosidade.
- **Tela:** `src/views/settings/metas/MetasSection.jsx` (o mês, as setas, a lista simples e o "Configurar metas") e `ConfigurarMetas.jsx` (um diálogo só, que mostra a lista do mês ou o editor em três passos).
- **Regra do Firestore:** o bloco de `stronix_metas`, com o teste que compara as chaves gravadas com as da regra.

**Spec:** `docs/superpowers/specs/2026-11-29-comissao-no-contrato-e-metas-design.md`, Parte 2 (onde fica, os dados e configurar as metas). Visão geral e decisões entre os PRs em `2026-11-29-metas-00-visao-geral.md`.

---

## Decisões deste plano

1. **O documento do mês:**
   - `{ tenantId, mes, metas, atualizadoPorId, atualizadoEm }`, com o id igual ao `mes`;
   - cada meta é `{ id, tipo, alvo, divisao }`, mais o `planoId` só em `vendas_contrato`;
   - a `divisao` sempre vai, vazia quando a meta não é dividida, e só leva quem tem alvo maior que zero.
2. **Meta repetida é recusada:** o mesmo tipo duas vezes no mês ou, em Vendas de um contrato, o mesmo contrato. A frase é "Já existe uma meta de Faturamento em novembro.".
3. **O "Copiar de outubro":**
   - copia as metas com os mesmos ids;
   - tira da divisão quem não vende mais;
   - só aparece com o mês aberto vazio e o anterior com metas;
   - a transação recusa se, enquanto isso, o mês ganhou metas em outra aba.
4. **O mês no endereço:**
   - `mes=AAAA-MM`, na tabela `settings` (campo `mesMetas`), e ausente é o mês atual;
   - vale de 12 meses para trás a 12 para a frente, porque a meta do mês seguinte se monta antes de ele começar.
5. **"Dividir igual"** reparte o alvo em partes iguais entre os consultores, com o resto na primeira pessoa, em centavos ou em unidades.
6. **Sem remover meta:** a spec não pede, e fica em aberto para o Johnny.
7. **Ficam para o PR 3** (ver a visão geral): os atalhos de comparação do passo 2 e o anel de cada meta.

---

## Mapa dos arquivos

| Arquivo | O que muda |
|---|---|
| `src/lib/metas/metas.js` (novo) | `TIPOS_META`, `ehDinheiro`, `nomeDaMeta`, `alvoTexto`, `vendedoresDaDivisao`, `rascunhoDaMeta`, `dividirIgual`, `somaDaDivisao`, `problemaDaMeta`, `metaParaGravar`, `aplicarMeta`, `copiarMetas` e `novoIdDeMeta` |
| `src/lib/metas/metasWrites.js` (novo) | `salvarMeta` e `copiarMesAnterior`, com o `METAS_PATH` |
| `src/lib/firebase.js` | `METAS_PATH = 'stronix_metas'` |
| `src/hooks/useMetasDoMes.js` (novo) | o documento do mês, ao vivo |
| `firestore.rules` | o bloco de `stronix_metas` |
| `src/lib/settingsRail.js`, `src/lib/routes.js`, `src/views/settings/settingsRailIcons.js` | o item `metas` no Administrativo e o segmento `metas` |
| `src/lib/screenParams.js` | `mes` na tabela `settings` |
| `src/views/settings/metas/MetasSection.jsx` e `ConfigurarMetas.jsx` (novos) | a tela e o diálogo |
| `src/views/settings/SettingsView.jsx` | a seção `metas` |
| testes | `metas.test.js`, `metasRules.test.js`, `metasSection.behavior.test.js`, `settingsRail.test.js` e `screenParams.test.js` |
| `CLAUDE.md` | a seção "Metas da academia" e o trilho do Stronix 2.0 |

O código completo fica no commit do PR. Abaixo vão o contrato de cada parte e os casos de teste.

---

### Tarefa 1: a conta (`metas.js`)

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/metas.test.js`):
  - **`TIPOS_META`:** faturamento, receita, alunos e vendas_contrato, com o rótulo e a descrição do mockup. `ehDinheiro` vale para faturamento e receita.
  - **`nomeDaMeta(meta, planos)`:** "Faturamento", "Receita", "Alunos ativos", "Vendas Clube+ Start" e "Vendas de um contrato excluído" quando o plano sumiu.
  - **`alvoTexto(meta)`:** "R$ 60.000,00", "600 alunos" e "20 vendas".
  - **`dividirIgual(alvo, ids)`:** 60000 entre 3 dá 20000 cada; 100 entre 3 dá 34, 33 e 33; sem ninguém, vazio.
  - **`somaDaDivisao`:** a soma dos alvos.
  - **`problemaDaMeta(rascunho, { metas, planos, mes })`**, nesta ordem:
    - sem tipo: "Escolha o que medir.";
    - vendas sem contrato: "Escolha o contrato.";
    - repetida: "Já existe uma meta de Faturamento em novembro.";
    - alvo vazio, zero ou não inteiro: "Informe a meta.";
    - divisão com valor negativo ou não inteiro: "Confira os valores da divisão.";
    - divisão que passa do alvo: "A divisão passa da meta.";
    - a meta que está sendo editada não conta como repetida.
  - **`metaParaGravar(rascunho)`:** o `planoId` só em vendas e a divisão só com quem tem alvo maior que zero, em `{ userId, alvo }`.
  - **`aplicarMeta(metas, meta)`:** troca pelo id ou acrescenta no fim.
  - **`copiarMetas(metas, idsQueVendem)`:** as mesmas metas, sem quem saiu da divisão.
  - **`novoIdDeMeta()`:** `meta-` mais 6 letras ou números.
- [ ] **Passo 2:** `npx vitest run src/lib/__tests__/metas.test.js` falha.
- [ ] **Passo 3:** implementar. **Passo 4:** passa.

### Tarefa 2: gravação, leitura e regra

- [ ] **Passo 1: testes que falham** (`src/lib/__tests__/metasRules.test.js`, com o Firestore falso):
  - **`salvarMeta({ db, mes, meta, appUser })`:**
    - cria o documento do mês com `tenantId`, `mes`, `metas`, `atualizadoPorId` e `atualizadoEm` do servidor;
    - na segunda meta, acrescenta;
    - ao editar, troca pelo id.
  - **`copiarMesAnterior({ db, mes, metas, appUser })`:** grava o mês vazio e recusa (`code: 'mes-com-metas'`) o mês que já tem metas.
  - **A regra:**
    - as chaves do `hasOnly` e do `hasAll` são as gravadas;
    - `tenantId == appId`, `mes == id`, `metas is list` e `atualizadoEm == request.time`;
    - o gestor grava (`isAdmin`);
    - quem lê é da academia com o módulo, menos o professor;
    - ninguém apaga.
- [ ] **Passo 2:** falha. **Passo 3:** escrever `metasWrites.js`, `METAS_PATH`, `useMetasDoMes` e o bloco do `firestore.rules`. **Passo 4:** passa. **A regra não é publicada aqui.**

### Tarefa 3: trilho, endereço e a seção

- [ ] **Passo 1: testes que falham:**
  - `settingsRail.test.js`: o `metas` no Administrativo, depois de Modalidades e unidades, só com o módulo, e sem o módulo `/configuracoes/metas` cai na seção padrão.
  - `screenParams.test.js`:
    - o `mes` das Metas é lido dentro da janela, e ausente é o mês atual;
    - o mês atual não se escreve;
    - fora da janela cai no mês atual.
- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.

### Tarefa 4: a tela e o diálogo

- **`MetasSection`:**
  - o cabeçalho "Metas da academia", com o mês ("Novembro de 2026"), as setas e o "Configurar metas";
  - abaixo, a lista simples das metas do mês (nome, alvo e "Dividida entre 3 consultores");
  - sem metas, "Nenhuma meta em novembro de 2026.";
  - a leitura falha com aviso.
- **`ConfigurarMetas`**, um Dialog só:
  - **Lista:** "Metas de novembro", com o nome, o alvo e o Editar de cada meta, o "+ Nova meta" e o "Copiar de outubro", quando cabe.
  - **Editor:** a barra dos três passos, "Passo N de 3" e uma pergunta por tela:
    1. "O que você quer medir?": quatro cartões (grupo de rádio), e com Vendas de um contrato aparece a lista "Qual contrato?" com os contratos à venda;
    2. "Qual a meta de faturamento em novembro?" (ou de receita, "Quantos alunos ativos no fim de novembro?" e "Quantas vendas do Clube+ Start em novembro?"): o campo grande, com "R$" no dinheiro;
    3. "Quer dividir entre os consultores?": o "Dividir igual", o "Não dividir", um campo por consultor e a soma conferida ("igual à meta", "faltam R$ X para a meta" ou "passa R$ X da meta").
  - **Rodapé:** diz o que falta (`role="status"`), com Cancelar ou Voltar e Continuar ou Salvar meta. O Cancelar volta à lista.
  - **Editar** abre o editor preenchido. Salvar volta à lista.

- [ ] **Passo 1: testes que falham** (`metasSection.behavior.test.js`, jsdom, com as gravações dublês):
  - o mês do endereço e as setas;
  - o "Configurar metas" abre a lista;
  - a Nova meta de Faturamento nos três passos, com a divisão igual e a soma;
  - a divisão que passa da meta trava o Salvar;
  - Vendas de um contrato pede o contrato;
  - o Editar abre preenchido;
  - o "Copiar de outubro" só com o mês vazio;
  - nada aparece sem o módulo.
- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** passa.

### Tarefa 5: verificação, harness, CLAUDE.md e commit

- [ ] `npm run lint && npm test && npm run verificar:sentry && npm run build`.
- [ ] Harness: `/configuracoes/metas` com e sem o módulo, a lista, os três passos, no claro e no escuro.
- [ ] `CLAUDE.md`: a seção "Metas da academia" e o item no trilho do Stronix 2.0.
- [ ] Commit em português (`feat: metas da academia, dados e configuração (Stronix 2.0)`), sem push. A regra de `stronix_metas` precisa ser publicada antes do merge.
