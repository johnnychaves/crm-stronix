---
status: revisão
---

# Link universal de indicação

Um endereço só por academia, `stronilead.com.br/i/<academia>`, que qualquer aluno ativo abre no celular, confirma quem é com CPF e data de nascimento e indica amigos. A indicação cai direto na ficha dele, no funil Indicações, com o consultor dele como responsável. Desenho aprovado pelo Johnny em 11/11/2026, opção F ("passo a passo com passe"), em `mockups/2026-11-11-link-indicacao-f-passo-a-passo-com-passe.html`.

## Por que

O link de indicação de hoje é pessoal: o consultor copia da ficha do cliente (`/i/<academia>?ref=<id>`) e manda um a um. Indicar depende de o consultor lembrar de mandar. Com um endereço único, a recepção pode colar o link no mural, no grupo e no QR da catraca, e o aluno se identifica sozinho.

## O que muda e o que fica

| Hoje | Depois |
|---|---|
| `/i/<academia>?ref=<id>` abre o formulário já com o nome de quem indicou | Continua igual. Nada muda para quem já mandou esse link |
| `/i/<academia>` sem `ref` abre o formulário sem personalização e o envio é recusado com 403 | Com o módulo ligado, abre o passo a passo do link universal. Com o módulo desligado, continua como hoje |
| Só o consultor distribui o link | O link é o mesmo para todos, e o aluno se identifica |

Nenhuma função nova na Vercel (hoje são 11 de 12). As ações novas moram no `api/tenant-resolve.js`, ao lado de `referral-info` e `referral-signup`.

## Quem o link reconhece

Cliente da academia com:

1. `cpfDigits` igual ao CPF digitado;
2. `birthDate` no mesmo dia de calendário que a data digitada, lido em UTC (ver "A data de nascimento", abaixo);
3. `lifecycleBucket` igual a `cliente`;
4. contrato ativo ou a vencer, pela mesma conta do cartão do Stronizap (`deriveLeadContractStatus`, em `src/lib/contracts.js`). Como só esses dois estados entram, o limite de "a vencer" da academia não muda o resultado.

Trancado, vencido, cancelado, sem contrato e lead que não virou cliente ficam de fora. **Trancado fora** é a decisão que assumi, porque o acesso está pausado. Está numa constante (`LINK_ELIGIBLE_STATUSES`), então trocar é uma linha.

Entre os cadastros que casam o CPF, só contam os que passam nas quatro regras. Se sobrar exatamente um, é ele. Se sobrar zero ou mais de um, o link não reconhece ninguém. Dois cadastros elegíveis com o mesmo CPF é dado a corrigir na recepção, e indicar no nome errado é pior que não indicar.

### A data de nascimento

Fica gravada como instante, à meia-noite do fuso de quem gravou (`fromDateInputValue` no app e `parseImportDate` no motor da Next Fit, os dois em hora local). Em Brasília isso é 03:00 UTC, ou 02:00 UTC nas datas do horário de verão antigo, e nos dois casos o **dia em UTC é o dia certo**. O mesmo vale para uma data gravada à meia-noite UTC. Por isso a comparação lê o dia de calendário do instante em UTC e o compara com a data digitada em `AAAA-MM-DD`. Ler o dia em Brasília erraria justamente a data gravada à meia-noite UTC, que cairia na véspera.

O plano inclui teste com datas de antes de 2019 e com meia-noite UTC. A contagem de cobertura (ver "Pré-requisitos") também lista as fichas cujo nascimento não está em nenhum desses dois horários, porque esse dado precisa de conferência antes de o link ligar.

## Fluxo da pessoa

Telas e textos são os do mockup F. Estados, na ordem:

| Estado | O que a pessoa vê |
|---|---|
| `s1` CPF | Pergunta do CPF, máscara `000.000.000-00`, teclado numérico. Dica: "Usamos só para achar o seu cadastro de aluno." |
| `s2` Nascimento | Máscara `dd/mm/aaaa`. Ao confirmar, a página chama `referral-identify` |
| `erro` | "Não encontramos um cadastro de aluno ativo com esses dados. Confira o CPF e a data de nascimento ou fale com a recepção." |
| `limite` | "Muitas tentativas. Espere alguns minutos e tente de novo." |
| `s3` Nome do amigo | Linha "Maria, aluno confirmado" com "Não sou eu". Os dois primeiros passos somem |
| `s4` WhatsApp do amigo | Máscara de telefone |
| `s5` Modalidade | Fichas vindas do catálogo da academia, mais "Pular" |
| `s6` Conferência | "Tudo certo, Maria?" com o resumo e o botão "Emitir passe" |
| `enviado` | "Passe emitido, Maria.", o passe com o nome do amigo, o selo EMITIDO, "Indicar outro amigo" e "Terminar" |

O passe laranja no topo é o indicador de progresso: nome, telefone, modalidade e "indicação de Maria" se preenchem conforme a pessoa avança. Não promete prêmio, desconto nem brinde.

- O primeiro nome só aparece depois que CPF e nascimento conferem.
- "Não sou eu" e o retorno ao passo 1 ou 2 apagam o nome do amigo, o telefone e a modalidade da memória da página.
- "Indicar outro amigo" volta ao `s3` com a pessoa ainda identificada. "Terminar" descarta o passe e volta ao `s1`.
- Se o passe vencer no meio (30 minutos), a página mostra "Sua sessão acabou. Confirme seus dados de novo." e volta ao `s1`.
- A página se apresenta pela marca da academia (`displayName`, `logoUrl`), que o `referral-info` já devolve.
- Movimento: carimbo ao entrar, tique ao avançar, tremida no erro, selo e batida ao emitir. Tudo desligado com `prefers-reduced-motion`.
- Acessibilidade: cada campo com rótulo, `inputmode` numérico, `autocomplete="off"` (é o CPF de uma pessoa, e o navegador preencheria com o de outra), alvos de toque de 44 px ou mais, erro em `role="alert"`, passo novo anunciado em região viva educada e foco no primeiro campo do passo (depois do primeiro desenho, para o teclado não pular).

## Servidor

Duas ações no `POST /api/tenant-resolve`, mais um ramo no `referral-signup`. O corpo vai sempre em JSON, e nada vai na URL.

### `referral-identify`

Entrada: `{ action, slug, cpf, birthDate, website }`, com `birthDate` em `AAAA-MM-DD` e `website` como honeypot.

| Resposta | Quando |
|---|---|
| `200 { ok, token, firstName, expiresInSec }` | Reconheceu exatamente um aluno elegível |
| `404 { error: 'nao_encontrado', message }` | **Qualquer** outra causa: CPF desconhecido, nascimento diferente, aluno inelegível, CPF duplicado, honeypot preenchido. Mesmo corpo e mesmo status em todas |
| `400 { error: 'dados_invalidos', field }` | CPF com dígito verificador errado ou data impossível. Não revela nada sobre a base |
| `415 { error: 'formato' }` | Corpo que não é JSON. Sai antes de qualquer limite, como no "Esqueci a senha": um formulário de outro site não gasta a cota de quem o abriu |
| `429 { error: 'limite', message }` | Limitador |
| `403` / `404` | Academia suspensa, arquivada ou inexistente, pelo `loadPublicTenant` de hoje. Slug de academia já é público |

Para o tempo da resposta não dizer se o CPF existe, toda resposta que passa do limitador demora no mínimo `IDENTIFY_MIN_MS` (proposta: 1200 ms), como a troca de senha faz com os 2500 ms dela. O log guarda quanto o trabalho levou.

O motivo real da recusa vai só para o log, em uma palavra (`cpf_nao_achado`, `nascimento`, `inelegivel`, `duplicado`), junto da academia. Nunca o CPF nem a data.

### O passe (token)

Assinado com HMAC-SHA256, sem estado no banco: `base64url({ v: 1, t: <academia>, r: <id da ficha>, e: <expira em s> }) + '.' + assinatura`.

- A chave é derivada da `FIREBASE_ADMIN_PRIVATE_KEY` com um rótulo próprio (`stronilead:referral-pass`), no mesmo molde da chave do "Esqueci a senha". Trocar a chave privada invalida os passes, e tudo bem: duram 30 minutos.
- A conferência usa `timingSafeEqual`.
- O passe só leva o id da ficha, que é aleatório. Sem nome, CPF ou telefone.
- Mora na memória da página, nunca no `localStorage`, na URL nem no título.

### `referral-signup` com `token`

O corpo ganha `token` como alternativa ao `ref`. Se vier `token`, ele manda; sem `token`, vale o `ref` como hoje.

1. Confere assinatura, validade e se `t` é a academia do `slug`. Falha: `401 { error: 'passe_expirado', message: 'Sua sessão acabou. Confirme seus dados de novo.' }`.
2. Cota por aluno: no máximo 10 indicações por dia (`referral-signup:ref:<id>`). Passou: `429` com "Você já indicou muitos amigos hoje. Fale com a recepção." Vem antes da leitura da ficha, porque a chave sai do próprio passe e a cota protege as leituras do banco.
3. Relê a ficha de `r` e confere de novo que ainda é aluno elegível. Se o contrato foi cancelado entre a identificação e o envio, o mesmo 401. Se a leitura falhar, é erro do servidor (500), e não "sessão acabou".
4. Daí em diante é o código de hoje, sem tocar nele: honeypot, validação de nome e telefone, dedupe silencioso por telefone e CPF, funil Indicações, etapa de entrada, consultor herdado, eventos `referral` no amigo e no aluno.

O amigo entra com os mesmos campos do link pessoal. Nenhum campo novo no lead, e `referralVia` continua `'link'`, que é o que o sino lê.

### `referral-info` sem `ref`

Ganha `universal: true | false`, vindo do módulo da academia. A página escolhe o fluxo por ele. Marca, logo e modalidades já vêm na resposta de hoje.

## Limites contra abuso

A identificação por CPF e nascimento é uma conferência de conhecimento, não um login. Quem sabe os dois dados de um aluno consegue passar por ele. O pior caso é cadastrar leads falsos no nome dele, e isso aparece na linha do tempo da ficha ("Indicou fulano"), com a cota de 10 por dia. Não lê nenhum dado do aluno além do primeiro nome. Se a academia quiser mais, o passo seguinte é um código no WhatsApp do aluno, fora deste spec.

| Chave | Limite | Observação |
|---|---|---|
| IP no `referral-identify` | 30 a cada 15 min e 200 por dia | Folgado de propósito: o wifi da academia põe vários alunos atrás do mesmo IP. Quem barra o chute de verdade é a chave do CPF |
| CPF no `referral-identify` | 8 por dia por academia | A chave é o HMAC do CPF, nunca o CPF. Chute de data de nascimento exige uns 20 mil palpites por CPF. Efeito colateral aceito: alguém pode gastar as 8 tentativas de um aluno, que então fala com a recepção |
| Academia no `referral-identify` | 400 por hora | Teto para ataque distribuído. Só conta o pedido que vai ler o banco (passou do IP, do módulo e do formato), senão um IP só esgotaria a cota com pedidos de lixo. Quem tem vários IPs ainda consegue esgotá-la e deixar o link fora do ar por até uma hora: o efeito é indisponibilidade, nunca vazamento |
| IP no `referral-signup` | 8 a cada 10 min | Já existe |
| Academia no `referral-signup` | 120 por hora | Já existe |
| Aluno no `referral-signup` | 10 por dia | Novo |

Os limites de IP são conferidos primeiro e em sequência (o do dia só conta se o da janela passou); o do CPF vem depois da validação do formato e o da academia, por último. A chave da academia usa o endereço normalizado (sem espaços nas pontas e em minúsculas), senão cada variante de caixa ganharia uma cota nova.

O limitador do projeto falha aberto, como hoje, com uma exceção: o limite do CPF falha **fechado**, porque é a única defesa real contra o chute da data de nascimento. Se a contagem der erro, o pedido é recusado com o 429. Honeypot `website`, igual ao do signup.

CPF e nascimento nunca entram em log, em chave de limitador, em evento do Sentry, em URL nem em título de aba. O `npm run verificar:sentry` ganha um CPF e uma data plantados nos pedidos e nos erros simulados.

## Módulo por academia

Novo módulo `indicacao_universal` em `src/lib/modules.js`, ligado só pelo super-admin no cartão Módulos do console, como o `faltosos`. Ele nasce **desligado**, e só a STRONIX liga no começo. Motivo: o link só presta com a base reconciliada, e as outras academias ainda não passaram pelo motor. O `api/` lê `tenant.modules` pelo `loadPublicTenant`, que já carrega o documento da academia. Falha na leitura fecha o link (lista vazia). Como o `api/` não toca nas regras do Firestore, não há mudança nas `firestore.rules`.

## De onde o gestor pega o link

Um botão no cabeçalho do app, o "Link de indicação universal", ao lado do "Cadastrar lead", visível só com o módulo ligado e só para quem cria lead. No primeiro clique de cada pessoa abre um pop-up que explica o que é o link e como funciona, com "Copiar link" e "Agora não", e a marca de que já viu fica no cadastro da pessoa. Nos cliques seguintes, um clique copia o endereço `https://stronilead.com.br/i/<academia>`, igual para todos, e um aviso confirma que o link está pronto para mandar ao aluno. Se a cópia falhar, o aviso mostra o link para copiar à mão. Em 01/12/2026, a pedido do Johnny, o botão tomou o lugar do cartão que ficava em Configurações → Perfil da academia. Sem QR, cartaz nem impressão neste spec.

## Pré-requisitos para ligar na STRONIX

1. **Cobertura medida.** Um script só de leitura conta quantos clientes ativos têm `cpfDigits` e `birthDate` juntos, e quantos têm `cpf` sem `cpfDigits`. O motor de 11/11/2026 deixou a base perto de 560 clientes ativos com 5 CPFs divergentes e 1 caso ambíguo (Isabella Vitória Pereira Rodrigues) sem tocar. Quem fica sem `cpfDigits` se corrige com o `scripts/backfill-scale-fields.js`, primeiro com `--dry-run`. O número da cobertura vai para o Johnny antes de ligar.
2. **Donos corrigidos.** O lead indicado herda o consultor do aluno. Hoje 9 clientes continuam no nome do Johnny, e a Next Fit os atribui à Ana Júlia ou ao Hosiel. Sem acertar, essas indicações caem na carteira errada.
3. **Cadastro completo na matrícula.** Cliente novo sem CPF ou nascimento não usa o link. A recepção completa na matrícula, e o motor pode rodar de novo quando houver exportação nova (ele é idempotente).

## Testes

- **Passe:** assinatura válida, adulterada, expirada, de outra academia e de outra versão.
- **Elegibilidade:** puro, na `api/_referralIdentify.js`. Cobre ativo, a vencer, trancado, vencido, cancelado, sem contrato, lead não cliente, CPF duplicado (um elegível e outro não, dois elegíveis) e nascimento gravado à meia-noite de Brasília (inclusive datas de antes de 2019) e à meia-noite UTC.
- **Paridade das recusas:** todas as causas devolvem corpo e status idênticos, e o piso de tempo vale em todas.
- **Rota:** limites por IP, por CPF (a chave nunca contém o CPF) e por academia, honeypot, módulo desligado, token no signup (expirado, de outra academia, aluno cancelado depois, cota de 10) e o caminho antigo com `ref` sem mudança de comportamento.
- **Tela, em jsdom:** a sequência dos estados, as máscaras, o reset em "Não sou eu", a ausência de CPF e passe na URL e no título, o foco por passo e o comportamento com movimento reduzido.
- **Sentry:** `verificar:sentry` com CPF e data plantados.
- **Conferência manual no preview** da Vercel com uma academia de teste, antes de ligar na STRONIX: reconhecimento, erro, limite, expiração e indicação repetida do mesmo amigo (mesma tela de sucesso, evento na ficha do amigo já existente).

## Fora deste spec

Prêmio, ranking ou desconto por indicação. Histórico das indicações do aluno na página. Login ou código por WhatsApp. QR code e cartaz. Cores próprias de cada academia no passe. Várias indicações no mesmo envio. Aviso no Stronizap.

## Arquivos previstos

| Arquivo | Mudança |
|---|---|
| `api/_referralPass.js` | Novo. Assina e confere o passe |
| `api/_referralIdentify.js` | Novo. Elegibilidade e comparação do dia de nascimento |
| `api/tenant-resolve.js` | Ação `referral-identify`, ramo `token` no signup, `universal` no info |
| `src/lib/modules.js` | Módulo `indicacao_universal` |
| `src/views/public/ReferralLandingScreen.jsx` | Escolhe o fluxo por `universal` |
| `src/views/public/UniversalReferralFlow.jsx` e filhos | Novos. O passo a passo do mockup F |
| `src/components/layout/` (cabeçalho, ao lado do Cadastrar lead) | Botão que copia o endereço |
| `scripts/` | Contagem de cobertura, somente leitura |
| `docs/indicacoes.md`, `CLAUDE.md` | Regras novas |

## Decisões assumidas

Mude se discordar, nenhuma trava o resto.

1. A vencer entra, trancado não (constante `LINK_ELIGIBLE_STATUSES`).
2. Cota de 10 indicações por aluno por dia.
3. Módulo desligado por padrão, ligado só na STRONIX.
4. Passe de 30 minutos e piso de resposta de 1200 ms.
