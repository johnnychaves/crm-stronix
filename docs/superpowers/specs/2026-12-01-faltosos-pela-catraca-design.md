---
status: revisão
---

# Faltosos pela catraca

Pedido do Johnny em 01/12/2026: com as presenças chegando em tempo real pela catraca, os faltosos deixam de depender da importação semanal do relatório Faltantes da Next Fit e passam a ser calculados todo dia. É a base do risco de abandono, que vem depois.

## Decisões do Johnny

- Na academia com a catraca conectada, a catraca **substitui** o Faltantes. A academia sem catraca continua com a importação semanal, sem mudança (o Stronilead é produto, não cópia da STRONIX).
- A conta roda **no servidor, todo dia às 6h** de Brasília, por uma tarefa agendada da Vercel. O plano Hobby inclui tarefas agendadas uma vez por dia, com precisão de uma hora (roda entre 6h e 6h59), sem custo além da cota normal das funções (docs da Vercel, conferido em 01/12/2026).
- O professor responsável vem do **cadastro do Stronilead** (`lead.professorId`), e não dos nomes da Next Fit.

## 1. Quem entra na conta

Toda academia com a integração da catraca conectada (`tenants/{id}.integrations.catraca` com `keyHash` e sem `revokedAt`) e com o módulo `faltosos` (Stronix 2.0). Para cada uma:

- os clientes da academia, com a mesma consulta de Clientes (`lifecycleBucket` de cliente), e o contrato pela regra de sempre (`situacaoDoContrato`, em `src/lib/faltosos/urgente.js`);
- todos os estados de `stronix_faltosos`;
- a configuração `stronix_config/faltosos` (marcos e janela do urgente, as mesmas das Configurações).

## 2. A conta do dia (pura, `src/lib/faltosos/planoDiario.js`)

Para cada cliente, no dia de hoje em Brasília (`hojeDia`):

- **A última presença** é a maior entre o `lead.presenca.ultimoDia` (o resumo que a catraca grava) e a `ultimaPresenca` do estado guardado. Quem nunca passou na catraca conta do início do contrato atual, mas nunca de antes do primeiro dia do histórico da catraca (`inicioHistorico`, a menor chave de `integrations.catraca.contagens`, que na STRONIX é 03/08/2026). Sem nenhum dos dois, o cliente fica de fora.
- **Contrato ativo** (ativo ou a vencer): o período de falta começa na última presença (`inicioFalta`, igual à importação). Quando os dias sem vir passam de um marco desde a última conta, nasce ou sobe a tarefa, pela mesma `tarefaDoPeriodo` da importação, e o urgente segue o `urgenteDe` de sempre. A conta anterior é o `ultimaContaCatraca` da configuração; na primeira, vale ontem.
- **Abaixo do menor marco**, nada abre. O estado guardado como "voltou" ou "encerrado" continua como está.
- **Período aberto com presença depois do início**: a passagem já fecha o período na hora pela catraca. Se o resumo mostra uma presença depois do `inicioFalta` e o estado ainda está aberto (passagem de antes do deploy, por exemplo), a conta fecha como volta pela `fecharComoVolta`, com o primeiro dia do resumo depois do início, e abre outro período se for o caso.
- **Contrato vencido, cancelado, sem contrato ou trancado**: o período aberto fecha como encerrado (`fecharComoEncerrado`). Trancado não gera falta.
- **Professor**: o `professorId` do estado é o do lead, quando aponta para um professor ativo. Senão é `null`, e o aluno entra na lista "sem professor" do bloco Faltosos.
- O estado ganha `fonte: 'catraca'` e `atualizadoNaContaDe: hojeDia` (no lugar do `atualizadoNaImportacao`).
- Só volta o que mudou (`iguais`). Rodar duas vezes no mesmo dia não muda nada.

As funções `tarefaDoPeriodo`, `fecharComoEncerrado` e `iguais` saem de `planoImportacao.js` como exportações, sem mudar o comportamento da importação.

## 3. A gravação e o disparo

- `api/_faltososDiario.js` faz a leitura, roda o plano e grava em lotes de 400 (`stronix_faltosos/{leadId}`, o documento inteiro, como a importação). Por último grava `ultimaContaCatraca: hojeDia` em `stronix_config/faltosos` com `merge`.
- O `vercel.json` ganha `"crons": [{ "path": "/api/zap?acao=faltosos-diario", "schedule": "0 9 * * *" }]` (9h UTC é 6h de Brasília).
- O `api/zap.js`, no GET, entrega `acao=faltosos-diario` ao novo módulo antes do caminho do cartão. Ele só aceita o cabeçalho `Authorization: Bearer <CRON_SECRET>` (comparação de tempo constante). Sem a variável `CRON_SECRET`, responde 503. Continuam 11 das 12 funções.
- Erro de uma academia não derruba as outras: vai ao Sentry pelo `captureError`, sem nome de aluno, e a resposta lista quantas academias rodaram e quantas falharam.

## 4. A tela

- **Bloco Faltosos (Configurações → Metas & ritmo)**: com `ultimaContaCatraca` na configuração, o botão "Importar planilhas" e o "como exportar da Next Fit" dão lugar a "Os faltosos vêm da catraca, todo dia às 6h. Última conta: <dia>". Marcos, janela do urgente e a lista "sem professor" continuam. A ligação de professores da Next Fit (`professorLinks`) some nesse modo, porque o professor vem do cadastro.
- **Meta do professor**: "Feitos nesta semana" conta desde a segunda-feira da semana no modo catraca, no lugar da última importação.
- **Faltosos que já existem** continuam e seguem pela conta nova. Ninguém perde tarefa.

## 5. O que o Johnny faz

- Cadastrar na Vercel (Production) a variável `CRON_SECRET`, com um texto aleatório longo. A Vercel manda esse valor sozinha no cabeçalho da tarefa agendada.

## 6. Testes

- `planoDiario.test.js`: abre no marco, sobe de marco, urgente, abaixo do marco, volta pelo resumo, encerrado por vencido, cancelado e trancado, sem presença (início do contrato e início do histórico), professor inativo vira `null`, segunda rodada do dia sem mudança, conta pulada (dois dias de uma vez).
- A rota: sem o segredo 401, sem a variável 503, com o segredo roda só nas academias com catraca e módulo, e a falha de uma não para as outras.
- O bloco Faltosos no modo catraca e a semana do professor.

## Fora desta entrega

- O risco de abandono.
- Tirar a importação de vez do código (ela continua para quem não tem catraca).
