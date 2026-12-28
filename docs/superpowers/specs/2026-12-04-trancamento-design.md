# Trancamento com data de volta

Data: 04/12/2026. Só com o Stronix 2.0. Mockups: https://claude.ai/artifact/UZvidpbLQCh4tUwW9xfLpj

## Pedido

Antes da transferência de contrato (fase 2 do Registro geral), o Johnny pediu para melhorar o trancamento com três regras:

1. O trancamento respeita as regras do contrato.
2. O trancamento tem data de volta ou fica sem data até o limite que resta para trancar.
3. Só tranca cliente adimplente: pode ter parcela em aberto, mas nenhuma vencida.

Decidido em 04/12: o gestor (quem tem `contrato.trancarAcima`) passa do limite de dias ou de vezes com um motivo, como antes. A parcela vencida barra todo mundo, gestor incluído.

## Como era

- A regra do plano (`permite`, `maxDias`, `maxVezes`) já era copiada na venda (`trancamentoRegra`).
- Não havia data de volta: o contrato ficava trancado até alguém reativar.
- A data futura trancava na hora.
- Reativar antes do dia do trancamento virava 0 dias, sem aviso.
- Não havia desfazer.
- As parcelas seguiam vencendo durante o trancamento.

## O que muda

### A janela Trancar (`TrancamentoModal`)

- Dia do trancamento, motivo em chips e a volta: **Com data de volta** (atalhos de 15, 30 e 60 dias e "Até o limite (N dias)") ou **Sem data, até o limite** (volta sozinho no fim dos dias que restam). O contrato sem limite de dias oferece "Sem data de volta".
- Caixa do limite: o limite do contrato, a vez ("2ª vez de 2"), a régua dos dias usados e o que sobra depois.
- Parcela vencida: aviso vermelho com a lista e "Receber parcela" (abre o Receber de sempre). O botão de confirmar fica desligado.
- Acima do limite: o consultor vê "Passa N dias do limite. A volta pode ser até DD/MM/AAAA." e o botão desligado. O gestor ganha o campo do motivo.
- "Adiar as parcelas em aberto em N dias", marcado por padrão, para quem troca vencimento.
- Prévia do que acontece: volta, novo término, parcelas e, no contrato em uso, a renovação marcada.
- O dia futuro vira **trancamento marcado**: nada muda até o dia.

### O card do contrato

- Trancado com volta: "Volta em N dias" (ou "Volta hoje"), com o dia e desde quando.
- Ações do trancado: Reativar agora, Mudar a volta, Corrigir, Desfazer (só o gestor) e Cancelar.
- Trancamento marcado: faixa amarela com as datas e o término novo, e o botão Desmarcar. O Trancar some.

### Volta automática

Na tarefa da manhã (5h de Brasília, a mesma dos faltosos), em cada academia com o Stronix 2.0:

1. O trancamento marcado para hoje, ou para um dia que a tarefa perdeu, começa com o trancamento na meia-noite do dia marcado.
2. O contrato com a volta até hoje é reativado na meia-noite do dia da volta. As parcelas adiadas andam a diferença para os dias reais.

Cada contrato numa transação que relê contrato, lead e parcelas. A linha do tempo e o Registro geral ficam no nome "Sistema". A falha de uma academia não para as outras nem os faltosos.

### Contato da volta

No dia da volta, às 9h, o dono do lead tem "Contato hoje" na Meta com a nota "Volta do trancamento", quando o lead não tem outro próximo contato. Mudar a volta move o contato; desfazer, desmarcar e reativar antes tiram o que ainda não chegou.

### Desfazer

Para o trancamento lançado por engano. Pede motivo e a permissão nova `contrato.desfazerTrancamento` (só o gestor de fábrica). O contrato volta a ativo como se nada tivesse acontecido: os dias e a vez não contam, o término não anda e as parcelas voltam à data de antes.

## Dados

Contrato (`stronix_contratos`), campos novos:

- `voltaDia` (AAAA-MM-DD ou null) e `voltaTipo` (`data` ou `limite`).
- `pauseNote`: a observação.
- `adiamento { dias, ids }`: quantos dias e quais parcelas foram adiadas.
- `trancaMarcadaDia` e `trancaMarcada { voltaDia, voltaTipo, motivo, obs, acimaMotivo, porId, porNome }`.

Parcelas: a troca vai para `trocasVencimento` com o motivo "Trancamento do contrato", a mesma forma do Trocar vencimento.

Registro geral, tipos novos: `trancamento_marcado`, `trancamento_desmarcado`, `trancamento_desfeito`, `volta_mudada` e `parcelas_adiadas`.

Regras do Firestore: nenhuma mudança. A atualização do contrato não restringe chaves, a troca de vencimento cabe no `vencimentoTrocado()`, e o servidor grava pelo SDK de administrador.

## Limites

- A parcela vencida é conferida só na hora de trancar. Uma parcela que vence durante o trancamento não destranca o contrato.
- Com "Só os dele" no Financeiro, a parcela de outro dono pode não ser lida.
- A volta automática roda uma vez por dia, às 5h. Quem reativa antes pela tela não espera.
- Nada foi visto logado com dado real.

## Plano agendado (28/12/2026)

O Johnny perguntou se o plano já agendado muda de data quando o contrato em uso é trancado. Não mudava: pela regra de 30/09, os dois corriam juntos e o aluno perdia os dias. A decisão dele: "As parcelas não, mas a data de início sim. Acho que é o certo".

- O próximo contrato começa no dia seguinte ao fim previsto do trancado, nunca antes da data que já tinha. O fim dele anda junto, e as parcelas dele ficam como estão, sem opção de levá-las.
- Vale ao trancar, marcar, mudar a volta, reativar, desfazer e desmarcar. Voltar antes devolve os dias.
- Sem data de volta e sem limite, a tarefa da manhã empurra o próximo quando ele começaria hoje ou amanhã.
- Só o primeiro próximo anda. O contrato que começa antes do fim do trancado não muda.
- Contas em `src/lib/proximoDoTrancado.js`. Sem regra nova do Firestore.
