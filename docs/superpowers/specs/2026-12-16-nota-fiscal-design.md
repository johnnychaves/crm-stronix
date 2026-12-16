# Nota fiscal de serviço automática (NFS-e) na STRONIX Gestão

Data: 16/12/2026. Pedido e decisões do Johnny no thread "Construir nota fiscal automática na Gestão". Passo a passo para ele (Claude Doc): https://claude.ai/artifact/2bnhgMHMvyxapNiGp6hx4Z. Proposta com as telas: https://claude.ai/artifact/8c6ZTatkHEVE8pe1FbP2iU.

## Decisões

- Por ora só a STRONIX emite. Simples Nacional, Porto Alegre/RS, NFS-e pelo Emissor Nacional.
- Emissor: Focus NFe (API `POST /v2/nfsen?ref=...`, cancelamento `DELETE /v2/nfsen/{ref}`, resposta assíncrona por consulta ou webhook).
- **A nota acompanha o que entra.** Pix, dinheiro, débito, boleto e transferência: uma nota no dia do recebimento. Cartão de crédito: uma nota por vez do cartão, no dia do repasse da maquininha (padrão: 30 dias depois e de 30 em 30, sábado e domingo para a segunda; feriado não conta). Nunca a nota cheia do plano na venda.
- **Só serviço leva nota de serviço.** O item do recebimento com `tipo: 'produto'` (estoque, no futuro) fica fora do valor; recebimento só de produto não gera nota (motivo `produto`). Produto leva NFC-e, outro documento, fora deste escopo.
- **Por forma de pagamento** (Johnny, 16/12/2026: "Estou exigindo que tu me dê a opção de escolher em quais formas de recebimento vou emitir nota fiscal."): cada forma é Automática (sai sozinha), À mão (fica `aguardando` até alguém clicar em Emitir) ou Não emitir (motivo `forma`). O recebimento sem nota continua no Caixa e nos relatórios, e a tela lembra que a nota de serviço é exigida em qualquer forma e que o contador confirma.
- Multa e juros entram na nota por padrão (`comAcrescimo`); o contador confirma.
- Cobrança avulsa sem contrato não leva nota por padrão (`avulsas`).
- Cliente de teste (`teste: true` no lead ou no contrato) não leva nota.
- O módulo "Nota fiscal" será cobrado das outras academias; preço não decidido.

## Dados

- **Configuração:** mapa `notaFiscal` em `stronix_config/financeiro` (regra geral de `stronix_config`, sem regra nova): `ligada`, `cnpj`, `inscricaoMunicipal`, `codigoMunicipio` (padrão 4314902), `codigoTributacao` (6 dígitos), `codigoNbs` (9), `descricao` (modelo com `{plano}`, `{parcela}`, `{vencimento}`, `{aluno}`, `{repasse}`), `comAcrescimo`, `avulsas`, `formas` (`{ <forma>: 'auto' | 'manual' | 'nao' }`, padrão `auto`) e `repasse { primeiroDias, intervaloDias }`. Leitura em `configNotaFiscal`, validação em `problemaDaNota`, gravação um campo por vez com merge (`gravarConfigNota`). O `ligada` não tem campo na tela: quem liga é o servidor quando o emissor estiver conectado (etapa 4).
- **Notas:** `stronix_notas/{comprovanteId}_{parte}`, chaves de `CHAVES_DA_NOTA`. Só o servidor grava; lê quem lê os comprovantes, com o mesmo "Só os dele". O documento guarda do tomador só nome, papel e os 4 últimos do CPF; o CPF inteiro vai só ao emissor.
- **Situações:** `aguardando`, `agendada`, `pendente`, `processando`, `autorizada`, `erro`, `cancelando`, `cancelada`, `dispensada` (caminhos em `podeMudar`).
- **Tomador:** o aluno; o responsável quando o aluno é menor (`isMinorNow`), com o `guardianCpf`.
- **Recebimento desfeito:** dispensa o que não saiu, pede o cancelamento do que saiu, espera o que está no emissor (`oQueFazerAoDesfazer`).

## Etapas

1. Regras puras (`src/lib/notaFiscal/`), coleção e regra de leitura, painel em Configurações → Financeiro, testes. Não emite nada. (este PR)
2. Ligação com a Focus em homologação: criação das notas a partir do comprovante, envio, conferência e webhook, pela `api/` (sem função nova).
3. Telas: a nota na ficha e no Ver recebimento, e a lista Notas fiscais com reenviar e cancelar. Mockup antes.
4. Ligar de verdade: token de produção, certificado A1 na Focus, `ligada: true` com o OK do Johnny.

Na virada ao Supabase, `stronix_notas` vira tabela do schema `gestao`.

## Perguntas ao contador

As 13 do passo a passo e mais uma: a forma de pagamento muda algo na emissão (por exemplo, nota no recebimento em dinheiro)?
