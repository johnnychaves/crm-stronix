---
status: revisão
data: 2026-11-29
---

# Responsável pela venda

Pedido do Johnny em 29/11/2026, desenhado com ele pela sessão do plano de carreira. Só com o Stronix 2.0 (módulo `faltosos`). Sem o módulo, nada muda.

## Hoje

O `buildMatriculaWrites` (`src/lib/contracts.js`) grava no contrato o dono do lead (`consultantId`, `consultantName` e `consultantAuthUid`). Quem vende não fica sabendo disso: quando a Ana vende para um lead do Bruno, a venda vai para a meta do Bruno sem aviso.

## O que muda

1. **O aviso.**
   - No modal da venda (`ContractModal`), quando quem vende não é o dono do lead, aparece acima do Confirmar: "Esta venda vai para a meta de Ana Souza, responsável pelo lead."
   - O texto não diz "dona" nem "dono", porque o sistema não sabe o gênero da pessoa.
2. **O campo "Responsável pela venda"**, só para o gestor (`isGestor`).
   - Ele vem com o dono do lead, e a lista é a de quem vende e está ativo (`isSeller`).
   - Ao trocar, aparece em âmbar "Você está trocando o responsável pela venda: ela sai da meta de Ana Souza e vai para Bruno Lima.", e o motivo fica obrigatório.
   - O consultor só vê o aviso do item 1, sem o campo.
3. **A gravação.**
   - O contrato grava o responsável escolhido em `consultantId`, `consultantName` e `consultantAuthUid`.
   - Com a troca, grava também `responsavelTrocado: { deId, deNome, motivo, porId, porNome }`.
   - A linha do tempo do cliente registra a troca com o motivo, na mesma linha da matrícula ou da renovação: "Responsável pela venda: Bruno Lima, no lugar de Ana Souza. Motivo: …".
   - **O dono do lead não muda** (decisão do Johnny): só a venda muda de responsável, e o cliente continua na carteira de quem é dono.
4. **O sino.**
   - O antigo responsável recebe "A venda de Mariana Souza foi registrada para Bruno Lima", com o motivo.
   - O aviso sai dos contratos que o app já carrega (`responsavelTrocado.deId` igual ao da pessoa, nos últimos 30 dias).
   - O id é estável, `venda-trocada:<contratoId>`, com o mesmo "já li" do sino e do Início. O clique abre a aba Contratos da ficha.

A renovação usa o mesmo modal e segue a mesma regra.

## As regras do Firestore

A criação de contrato (`stronix_contratos`) só exige que a pessoa seja da academia, que a academia esteja ativa e que não seja professor. Ela não confere o `consultantAuthUid`, então o gestor já grava outro responsável. **Nenhuma regra muda.** A atualização continua exigindo o mesmo `consultantAuthUid` ou o gestor, e as ações depois da venda (trancar, cancelar, corrigir) não trocam esse campo.

## Testes

- **A gravação:** com e sem troca, o motivo obrigatório e o lead que não muda de dono.
- **O modal (jsdom):** o aviso para o consultor e o campo só para o gestor.
- **A notificação:** quem recebe, o id estável e a janela de 30 dias.
