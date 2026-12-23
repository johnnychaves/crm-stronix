# Nota fiscal de serviço automática (NFS-e) na STRONIX Gestão

Data: 16/12/2026. Pedido e decisões do Johnny no thread "Construir nota fiscal automática na Gestão". Passo a passo para ele (Claude Doc): https://claude.ai/artifact/2bnhgMHMvyxapNiGp6hx4Z. Proposta com as telas: https://claude.ai/artifact/8c6ZTatkHEVE8pe1FbP2iU.

## Decisões

- Por ora só a STRONIX emite. Simples Nacional, Porto Alegre/RS, NFS-e pelo Emissor Nacional.
- Emissor: Focus NFe (API `POST /v2/nfsen?ref=...`, cancelamento `DELETE /v2/nfsen/{ref}`, resposta assíncrona por consulta ou webhook).
- **A nota acompanha o que entra.** Pix, dinheiro, débito, boleto e transferência: uma nota no dia do recebimento. Cartão de crédito: uma nota por vez do cartão, no dia do repasse da maquininha (padrão: 30 dias depois e de 30 em 30, sábado e domingo para a segunda; feriado não conta). Nunca a nota cheia do plano na venda.
- **Só serviço leva nota de serviço.** O item do recebimento com `tipo: 'produto'` (estoque, no futuro) fica fora do valor; recebimento só de produto não gera nota (motivo `produto`). Produto leva NFC-e, outro documento, fora deste escopo.
- **Por forma de pagamento** (Johnny, 16/12/2026: "Estou exigindo que tu me dê a opção de escolher em quais formas de recebimento vou emitir nota fiscal."): cada forma é Automática (sai sozinha), À mão (fica `aguardando` até alguém clicar em Emitir) ou Não emitir (motivo `forma`). O recebimento sem nota continua no Caixa e nos relatórios, e a tela lembra que a nota de serviço é exigida em qualquer forma e que o contador confirma.
- Multa e juros ficam fora da nota por padrão (`comAcrescimo` false), como o contador pediu em 23/12/2026. Até então entravam.
- Cobrança avulsa sem contrato não leva nota por padrão (`avulsas`).
- Cliente de teste (`teste: true` no lead ou no contrato) não leva nota em produção. No ensaio é o contrário: só ele gera nota.
- Construir tudo antes da conta na Focus (Johnny, 22/12/2026): as etapas 2 e 3 usam respostas simuladas pela documentação, e a conta fica por último.
- O módulo "Nota fiscal" será cobrado das outras academias; preço não decidido.

## Dados

- **Configuração:** mapa `notaFiscal` em `stronix_config/financeiro` (regra geral de `stronix_config`, sem regra nova): `ligada`, `cnpj`, `inscricaoMunicipal`, `codigoMunicipio` (padrão 4314902), `codigoTributacao` (6 dígitos), `codigoNbs` (9), `descricao` (modelo com `{plano}`, `{parcela}`, `{vencimento}`, `{aluno}`, `{repasse}`), `comAcrescimo`, `avulsas`, `formas` (`{ <forma>: 'auto' | 'manual' | 'nao' }`, padrão `auto`) e `repasse { primeiroDias, intervaloDias }`. Leitura em `configNotaFiscal`, validação em `problemaDaNota`, gravação um campo por vez com merge (`gravarConfigNota`). O `ligada` e o `desde` são gravados pela ação `nota-ligar`. `opcaoSimples` e `regimeSimples` têm padrão da STRONIX e ainda não têm campo na tela. O `codigoNbs` é obrigatório para ligar.
- **Notas:** `stronix_notas/{comprovanteId}_{parte}`, chaves de `CHAVES_DA_NOTA`. Só o servidor grava; lê quem lê os comprovantes, com o mesmo "Só os dele". O documento guarda do tomador só nome, papel e os 4 últimos do CPF; o CPF inteiro, o endereço e o telefone vão só ao emissor.
- **Situações:** `aguardando`, `agendada`, `pendente`, `processando`, `autorizada`, `erro`, `cancelando`, `cancelada`, `dispensada` (caminhos em `podeMudar`).
- **Tomador:** o aluno; o responsável quando o aluno é menor (`isMinorNow`), com o `guardianCpf` e o nome do aluno no texto da nota. O endereço completo do cadastro é obrigatório; o telefone vai quando existe.
- **Recebimento desfeito:** dispensa o que não saiu, pede o cancelamento do que saiu, espera o que está no emissor (`oQueFazerAoDesfazer`).
- **Contrato cancelado** (Johnny, 22/12/2026): a janela de cancelar pergunta se a academia vai devolver o que falta no cartão. Com o sim, as notas dos repasses seguintes param de uma vez (`nota-parar-contrato`); com o não, seguem saindo com o dinheiro. As já emitidas continuam valendo. O contador ainda não respondeu essa.

## Etapas

1. Regras puras (`src/lib/notaFiscal/`), coleção e regra de leitura, painel em Configurações → Financeiro, testes. Não emite nada. (feita)
2. A emissão no servidor, pela `api/` e sem função nova: criação das notas a partir do comprovante, envio, conferência, cancelamento, aviso (webhook) e as ações da equipe. (feita, com a Focus simulada nos testes; ver a seção Emissão)
3. Telas: a aba Notas fiscais no Financeiro, a nota na ficha, no Ver recebimento e no comprovante, e a chave de ligar no painel. (feita em 22/12/2026, pelo mockup aprovado https://claude.ai/artifact/Lt8zHJJZm623BX9R6aadR8; ver "As telas" no `CLAUDE.md`). No mesmo dia o Johnny pediu a chave e a configuração dentro da Loja: o painel saiu de Configurações → Financeiro e virou a página `/loja/nota-fiscal`
4. Conta na Focus (30 dias grátis), ensaio com o cliente de teste e depois produção: certificado A1, token, `nota-ligar` com o OK do Johnny.

## Emissão (etapa 2)

Documentação lida em 22/12/2026: doc.focusnfe.com.br (NFSe Nacional). Como funciona e os limites estão na seção "Nota fiscal de serviço" do `CLAUDE.md`.

**Ordem para ligar (etapa 4):**

1. Publicar o bloco `stronix_notas` do `firestore.rules` e os índices (status, emitirEm) e (donoAuthUid, emitirEm) do `firestore.indexes.json`.
2. O Johnny cola na Vercel, só em Production: `FOCUS_NFE_TOKEN` (de homologação), `FOCUS_NFE_ACADEMIA` e `FOCUS_NFE_AVISO_SEGREDO`. Sem `FOCUS_NFE_AMBIENTE`, é o ensaio.
3. Ligar, receber uma parcela do cliente de teste e conferir a nota, o cancelamento, o aviso e se o PDF e o XML abrem pelo link fora da conta da Focus. Conferir também a numeração da DPS e os campos do IBS e da CBS com o contador.
4. **Desligar**, trocar o token pelo de produção com `FOCUS_NFE_AMBIENTE=producao`, fazer novo deploy e ligar de novo. Ligar regrava o `desde`, então nenhum recebimento do período do ensaio leva nota por engano.

Na virada ao Supabase, `stronix_notas` vira tabela do schema `gestao`.

## Perguntas ao contador

As 13 do passo a passo foram respondidas em 23/12/2026:

| Pergunta | Resposta do contador | No sistema |
|---|---|---|
| Códigos do serviço | 06.04.01 e NBS 1.2602.30.00 | campos do painel; o NBS passou a ser obrigatório |
| Simples | ISS no DAS, 2,7511%, sem retenção | campo do painel; o percentual pedido pela nota é o total do Simples, a confirmar |
| Plano no cartão em 10x | uma nota por mês; o Simples apura por competência | como já era |
| Data da nota | o dia em que o aluno pagou | como já era fora do cartão |
| Multa e juros | ficam fora | padrão mudou |
| Aluno menor | pode ser no nome do menor; no do responsável, dizer que o serviço é do menor | frase no texto da nota |
| Endereço | completo e, se possível, telefone | obrigatório o endereço |
| IBS e CBS | 0,1% e 0,9%, só informativo, até março de 2027 | ver abaixo |
| Desconto | a nota leva o valor final da venda | as parcelas já nascem com o desconto |
| Prazo para cancelar | até o último dia do mês da nota | aviso na janela (`avisoDoPrazo`), sem barrar |
| Parcelas de antes de ligar | não entendeu | nada de antes do `desde` leva nota |
| Texto obrigatório | o que a academia já usava | falta receber o texto |
| XML | por ZIP, todo mês | "Notas para o contador" |

**IBS e CBS.** No Simples, os campos passam a ser exigidos pela competência de janeiro de 2027. Eles dizem só como o serviço é tributado (`CAMPOS_DA_REFORMA`); a conta é do sistema nacional, e a alíquota não vai no pedido. Conferir no ensaio, com o contador, os códigos (`030101`, `000`, `000001`) e se a prefeitura pede mais algum campo do Simples (`regApIBSCBSSN` e `cAtvSN`, que a lista de campos da Focus não trazia em 23/12/2026).

**Ainda sem resposta:** o percentual total do Simples; a inscrição municipal; o texto que a academia já usava; se a nota do menor sai no nome dele ou do responsável; o que fazer com as notas futuras quando o cartão é devolvido; e se a forma de pagamento muda algo na emissão.

**No ensaio, conferir também:** se a consulta de CEP da Focus vem no plano (sem ela vale o ViaCEP) e se a prefeitura recusa a nota quando o município do cadastro é diferente do que a Receita tem para o CPF.
