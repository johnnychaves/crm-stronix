# Comissões: visão geral

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a academia monta as próprias regras de comissão, e o Stronilead calcula, mostra e fecha a comissão de cada consultor.

**Architecture:**
- As regras moram em `stronix_comissao_regras`, uma por documento. A configuração ("quando a venda conta", "cancelada depois do fechamento" e a marca da migração) mora em `stronix_config/comissoes`.
- As contas são puras e ficam em `src/lib/comissoes/`. A tela mora em `src/views/settings/comissoes/`, como as Metas da academia.
- Tudo fica atrás do Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda.

**Tech Stack:** React 19, Vite, Tailwind v4, Firebase (Firestore), Vitest com jsdom.

Spec: `docs/superpowers/specs/2026-11-29-comissoes-design.md`. Mockup aprovado: `docs/superpowers/specs/mockups/2026-11-29-comissoes.html`, com as telas Regras, Prévia do consultor e Fechamento do gestor e os ícones de traço sem cor.

**Regra do Johnny:** as Comissões são produto, configurável por academia. O sistema Comissão STRONIX e o jeito como a STRONIX paga comissão hoje não são o modelo.

---

## Os PRs

1. **Regras e configuração** (`2026-11-29-comissoes-01-regras.md`):
   - o item Comissões no grupo Administrativo, só para o gestor e só com o módulo;
   - o "quando a venda conta" e o "cancelada depois do fechamento";
   - a lista de regras e a gaveta "por venda" e "por meta batida", com os filtros;
   - o aviso de regras que se sobrepõem;
   - a migração única da "Comissão por venda" dos contratos para regras, e o campo saindo da gaveta do contrato;
   - as regras do Firestore de `stronix_comissao_regras` e de `stronix_config/comissoes`, publicadas antes do merge.
2. **A conta e a prévia:**
   - o `src/lib/comissoes/calcular.js`, com os filtros, a soma, o recebimento proporcional e a meta batida pela divisão;
   - a prévia "Sua comissão de <mês>" no Início do consultor;
   - a visão do mês da equipe para o gestor, em Comissões.
3. **O fechamento:**
   - fechar e reabrir o mês (`stronix_comissao_fechamentos/AAAA-MM`, com um documento por pessoa);
   - os descontos do mês seguinte, lidos do fechamento congelado;
   - o extrato em PDF por consultor, pelo caminho de impressão dos Relatórios.

## Decisões do PR 1 (29/11/2026)

- **A migração não mexe nos contratos.** Ela cria uma regra "Venda de <contrato>" por contrato com "Comissão por venda" e grava a marca `migrado` na mesma transação. O valor antigo fica no documento do plano, sem tela e sem conta que o leia. Assim o gestor pode editar um contrato antes de abrir Comissões sem perder o valor, porque a gaveta deixa de gravar esse campo e grava com `merge`.
- **A coluna Comissão da tela Contratos** passa a mostrar só "Gera" ou "Não gera" e o percentual da meta. O valor por venda mora na regra.
- **Os contratos com "Gera comissão" desligado também viram regra** quando têm valor. A regra não paga enquanto o contrato não gera comissão, e volta a pagar se o gestor religar a chave.
- **A regra "por meta batida" não tem filtro de pessoa nem de contrato.** Ela paga quem bate a parte dele na divisão da meta do mês. A meta "vendas de um contrato" escolhe o contrato.
- **O aviso da meta sem divisão** usa as metas do mês aberto: a regra cuja meta existe no mês sem divisão ganha o aviso, e a que não tem meta no mês diz isso.
- **`stronix_config/comissoes` tem regra própria.** As regras do Firestore somam as permissões de todo `match` que pega o caminho, então a regra geral de `stronix_config` passa a deixar de fora o id `comissoes`. Nenhum código lista a coleção `stronix_config`.
