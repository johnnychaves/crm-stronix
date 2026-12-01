---
status: revisão
data: 2026-11-30
---

# Presenças e fotos pela catraca da Next Fit

Pedido do Johnny em 30/11/2026. Hoje as presenças chegam ao Stronilead só pela importação semanal dos relatórios da Next Fit, e a foto do aluno só entra quando alguém sobe uma por vez na ficha. Esta spec traz duas entregas sobre uma base comum:

1. **Presenças quase em tempo real**, lidas da passagem na catraca. O aluno que volta a treinar sai da lista de faltosos do professor na hora.
2. **Fotos dos alunos**, as que a Next Fit já tem e as futuras, no avatar da ficha, de Clientes e dos outros lugares onde o avatar aparece.

Sem API paga da Next Fit e sem escrever nada nela. Vale só com o Stronix 2.0 (módulo `faltosos`).

## O que foi medido em 30/11/2026

Tudo abaixo vem de uma cópia do `banco.db3`, do `Log_30112026.txt` e do relatório de Presenças das 11h28, lidos no computador da catraca e no Mac, sem exibir nome nem CPF. As cópias foram apagadas depois.

**Presenças**
- O `banco.db3` (SQLite do programa Controle de acesso) não guarda passagem. `ACESSODENTRO`, `CONTRATOSCLIENTEACESSOS` e `USUARIOACESSOS` estavam com 0 linhas numa cópia das 12h46, com a academia aberta desde as 6h.
- O programa grava um log de texto por dia em `C:\Program Files (x86)\Next Fit\Controle de acesso\Logs\Log_ddMMaaaa.txt`. O de 30/11 tinha 875 KB e 22.723 linhas às 12h18, o de 27/11, 1,9 MB.
- O log traz as notificações do leitor facial Intelbras (`Intelbras.Notification`), com `UserID`, `CardName`, `CardNo`, `UTC`, `RealUTC`, `Time`, `Method`, `Similarity`, `ErrorCode`, `Status` e `ReaderID`. Os eventos com `UserID` são de dois tipos: rosto reconhecido (`ErrorCode` 96, `DoorAction` falso, 111 até 12h24) e sucesso (`ErrorCode` 0, `Status` 1, com `FeatureId`, 96 até 12h24). Outros 7 eventos não têm `UserID` e todos trazem `ErrorCode` 16.
- `UserID` menos 10²⁹ é o `IDCLIENTE` do banco: 205 dos 207 eventos acharam o cliente.
- Todo sucesso tem um rosto reconhecido do mesmo usuário até 10 segundos antes (96 de 96).
- Contra o relatório de Presenças das 11h28: 65 linhas de "Acesso" (58 pessoas), e as 65 estão no log, mesma pessoa e mesmo minuto (diferença mediana de 18 s, máxima de 55 s). Nenhuma ficou só no relatório. O log tinha 19 pessoas a mais, que o relatório mostra só como "Agenda".
- O ciclo do programa (`ESTADO_POLLING` e `ESTADO_PING_ONLINE`) escreve uma linha a cada 5 segundos, o que explica o tamanho do arquivo.

**Fotos**
- `CLIENTES.URLIMAGEM` está preenchida em 803 dos 3.742 clientes. `CLIENTEFACIAL.URLIMAGEM` (ativas) cobre 1.291 clientes. Qualquer uma das duas: 1.321.
- Entre os 605 clientes com contrato de validade de 30/11 em diante: 471 têm foto de perfil, 594 têm foto facial, 595 têm alguma e 10 não têm nenhuma.
- Os endereços são `https` no armazenamento da Next Fit (Oracle Cloud, bucket `nextfitprod`), todos `.jpg`, sem assinatura nem validade. Uma consulta de cabeçalho a um deles respondeu 200, `image/jpeg`, 20.736 bytes.
- 3.351 dos 3.742 clientes têm CPF com 11 dígitos.

**O que não foi verificado**
- O que significam os status 1, 4 e 5 de `CONTRATOCLIENTE` (548, 22 e 57 contratos).
- O que é o `ErrorCode` 96 que não termina em sucesso (15 eventos hoje) e o 16 (7 eventos). A leitura de "barrado" e "rosto desconhecido" é hipótese.
- Se quem passa por outro meio que não o leitor facial (teclado, cartão) aparece no log. As 65 linhas de "Acesso" do relatório estavam todas no log, o que indica cobertura do que a Next Fit conta, mas não prova.
- Onde fica o `banco.db3` no computador da catraca (o caminho não foi anotado).
- Quanto tempo a Next Fit guarda os logs antigos. Os de 27 a 30/11 existiam.
- Se o computador da catraca fica ligado de madrugada. O log de 30/11 começa às 03h13 e tem menos linhas de ciclo do que o intervalo até 12h25 comportaria.

## Decisões

- **O programa lê e envia só o necessário.** Descartadas: copiar o log inteiro para a nuvem (leva nome, cartão e caminho de foto) e automatizar o relatório pelo navegador (um dia de atraso, quebra quando a tela muda).
- **Um `.exe` só, feito em Node**, na mesma linguagem do repositório. O Johnny resolve o bloqueio do Windows (antivírus e SmartScreen) na máquina dele. Quem escreve este código não mexe em configuração de segurança do Windows.
- **Foto do cadastro facial como reserva, ligada desde o início** (decisão do Johnny em 30/11/2026). Ele assume que o aviso de privacidade cobre o uso. Os modelos do reconhecimento nunca saem do computador.
- **As ações novas entram em `api/zap.js`**, que já tem a chave por academia, o limite de chamadas e `maxDuration` de 30 s. São 11 das 12 funções da Vercel e esta entrega não gasta a última.
- **Três PRs**, na ordem: servidor, programa, fotos.

## Fora do escopo

- Escrever na Next Fit, ler o tráfego de rede da catraca ou usar o SDK da Topdata.
- A API paga da Next Fit.
- Os modelos do reconhecimento facial e as fotos que o leitor tira a cada passagem (`SnapShotFilePath`), que ficam no aparelho.
- Hora de saída e tempo de permanência. A presença é por dia.
- Mais de uma catraca com programas diferentes por academia: o desenho aceita várias instâncias com a mesma chave, mas só uma é testada.
- Relatório de faltosos e treinos a vencer na Meta do professor.

## Arquitetura

```
Leitor facial Intelbras + catraca Topdata
        |   programa Controle de acesso da Next Fit (não muda)
        v
Log_ddMMaaaa.txt   +   banco.db3 (só leitura)
        |
Programa da catraca (.exe, no mesmo computador)
        |   HTTPS, cabeçalho x-catraca-key
        v
api/zap.js (ações catraca-*)  ->  Firestore  +  Storage
        |
stronix_presencas · stronix_faltosos · stronix_catraca_vinculos · avatar do aluno
```

## Programa da catraca

**Onde fica.** `06-sistemas/stronilead/catraca/`, com `package.json` próprio, Node 22, Vitest. Fica fora do pacote do Vite. O lint do app trata a pasta como código Node, e os testes dela rodam no `npm test` da raiz, sem passo novo no CI.

**Configuração.** Um `config.json` ao lado do `.exe`, com o endereço do Stronilead, o identificador da academia, a chave, a pasta do log (padrão: a da Next Fit) e o caminho do `banco.db3`. O arquivo é legível só pelo usuário do Windows que roda a tarefa.

**Leitura do log.**
- Segue o arquivo do dia e troca para o do dia seguinte na virada. Lê só até a última linha completa. Aceita BOM e bytes fora de UTF-8.
- Um bloco de notificação começa numa linha datada com `Intelbras.Notification = {` e vai até a próxima linha datada. Os campos saem por expressão regular, porque o bloco não é garantidamente JSON.
- Passagem é o evento com `ErrorCode` 0 e `Status` 1. O código do cliente é `BigInt(UserID) - 10n**29n`, e só vale se couber entre 1 e 2³¹. A hora vem do campo `UTC` (segundos desde 1970), convertida para Brasília.
- Por aluno e por dia, o programa envia só a menor hora vista.
- Conta as linhas de notificação que não entendeu. Se houver blocos e nenhum evento reconhecido, avisa `formatoMudou`.

**Leitura do banco.** SQLite em modo somente leitura pelo `node:sqlite` embutido, sem módulo nativo. Se o arquivo estiver travado, copia o `banco.db3` para a pasta temporária e lê a cópia. Lê `CLIENTES` (código, CPF, nome, `INATIVO`, `URLIMAGEM`), `CLIENTEFACIAL` (ativas) e `CONTRATOCLIENTE` (validade).

**Estado e fila.** `estado.json` guarda o arquivo e a posição lidos, os vínculos já enviados e o último endereço de foto enviado de cada cliente. `fila.jsonl` guarda o que não foi entregue. Sem internet, tenta de novo com espera crescente. Reiniciar não duplica nada, porque o servidor é idempotente.

**Comandos.**
- sem argumento: roda de forma contínua;
- `--simular`: lê e mostra o que enviaria, sem enviar nada;
- `--reprocessar AAAA-MM-DD AAAA-MM-DD`: relê os logs do intervalo e reenvia as passagens;
- `--versao`.

Na primeira execução, o programa lê todos os logs que existirem na pasta e envia as passagens, o que recupera as presenças desde o primeiro log guardado.

**Execução.** Tarefa agendada do Windows na inicialização do computador, que reinicia o programa se ele cair. O programa escreve um `catraca.log` próprio com rodízio, sem nome, CPF nem chave.

**Empacotamento.** Node SEA, gerando `stronilead-catraca.exe` com `npm run build:exe`, montado no Mac sobre o `node.exe` oficial. O primeiro passo do PR 2 é provar que o executável abre o banco e lê o log numa máquina Windows de verdade (a da catraca, com o OK do Johnny). Sem essa prova, o resto do PR não avança.

## Entrada no servidor

Autenticação como a do Zap: cabeçalho `x-catraca-key`, valor `ctk_` mais 48 caracteres hexadecimais, guardado só como hash em `tenants/{id}.integrations.catraca.keyHash`. A rota confere a academia (não bloqueada), o módulo `faltosos` ligado e a chave não revogada. Os limites por hora e por academia usam o `checkRateLimit`, com chaves próprias por ação e valores definidos no plano.

Ações de `POST /api/zap`, todas com `tenant` no corpo:

| Ação | Quem chama | Corpo | Resposta |
|---|---|---|---|
| `catraca-status` | programa, a cada 5 min | versão, última leitura, última passagem, linhas não entendidas, `formatoMudou` | `usarFotoFacial` |
| `catraca-vinculos` | programa, uma vez por dia | todos os clientes num pedido só, até 5.000 (a regra "único nos dois lados" precisa ver todos de uma vez): `idCliente`, CPF e nome embaralhados, `ativo` | ids vinculados, ids sem vínculo que têm contrato valendo e ids em conflito |
| `catraca-rotulos` | programa, depois dos vínculos | nome em claro só dos ids sem vínculo e ativos | quantos guardados |
| `catraca-presencas` | programa | até 500 passagens: `idCliente`, `dia`, `hora` | gravadas, já existiam, sem vínculo, voltaram |
| `catraca-fotos` | programa | até 10 itens: `idCliente`, `url`, `origem` | gravadas, iguais, ignoradas com o motivo |
| `catraca-generate` e `catraca-revoke` | gestor, com token | nenhum | a chave (só na geração) |
| `catraca-config` | gestor, com token | `usarFotoFacial` e `funcionamento`, juntos ou um só | ok (o navegador não escreve em `tenants`) |
| `catraca-vincular` | gestor, com token | `idCliente`, `leadId` | ok |
| `catraca-remover-fotos-faciais` | gestor, com token | nenhum | quantas removidas |

Cada ação mora em `api/_catraca*.js`, com a regra em arquivos puros testáveis, no molde de `_zapSchedule.js`. O `api/zap.js` só roteia. Erro inesperado sobe ao Sentry pelo `scrubbedError`, sem dado pessoal.

## Dados

- `tenants/{id}.integrations.catraca`: `keyHash`, `keyPrefix`, `createdAt`, `createdBy`, `revokedAt`, `lastSeenAt`, `lastPassAt`, `version`, `unparsed`, `formatChanged`, `usarFotoFacial` (padrão ligado), `funcionamento` (dias e faixa de horas, padrão segunda a sábado das 6h às 22h, editável na tela) e `contagens.<AAAA-MM-DD>` (`pessoas`, `semVinculo`, `fotosGravadas`, `fotosPuladas`, somadas com `FieldValue.increment`).
- `stronix_catraca_vinculos/{idCliente}`: `idCliente`, `leadId` (ou nulo), `por` (`cpf`, `nome` ou `manual`), `ativo`, `semVinculo` (verdadeiro quando ativo e sem aluno), `nome` (só quando sem vínculo e ativo) e `atualizadoEm`. O campo `semVinculo` existe para a lista da tela ler com um filtro de um campo só, sem índice composto.
- `stronix_presencas/{leadId}_{AAAA-MM}` e `stronix_faltosos/{leadId}`: os que já existem, no mesmo formato da importação.
- No lead: `photoSource` (`nextfit-perfil`, `nextfit-facial` ou `manual`) e `photoSourceUrl`, ao lado de `photoUrl`, `photoPath` e `photoUpdatedAt`.
- **Regra do Firestore:** `stronix_catraca_vinculos` é lida só pelo gestor com o módulo ligado, e o navegador não grava. Quem grava é a `api/` com o Admin SDK. A regra é publicada no console antes do merge, com o OK do Johnny, e um teste (`catracaRules.test.js`) a cobra.

## Vínculo entre o código da Next Fit e o aluno

- O CPF vira `HMAC-SHA256(chave, "cpf:" + 11 dígitos)` em hexadecimal. O nome vira `HMAC-SHA256(chave, "nome:" + nomeChave)`, com a mesma `nomeChave` da importação (sem acento, minúscula, espaço único). A chave é a da própria integração: o servidor a recebe a cada chamada e embaralha o CPF e o nome dos alunos do mesmo jeito. O programa e o servidor têm cada um uma cópia pequena dessa função, e um teste compara as duas contra os mesmos casos, como já se faz com `api/_referral.js`.
- Casa pelo CPF quando o CPF do cliente e o de um aluno do Stronilead são iguais e únicos dos dois lados. Cliente com CPF repetido ou aluno com CPF repetido não é ligado e entra numa lista de conflito.
- Casa pelo nome exato só quando o cliente ou o aluno não tem CPF, e o nome é único nos dois lados.
- Os candidatos são todos os leads da academia, e não só os clientes, porque quem faz freepass também passa na catraca.
- Quem não casa e tem contrato valendo vai para a lista "Sem vínculo" com o nome em claro, enviado em segundo passo (`catraca-rotulos`). Quem não casa e não tem contrato não é guardado.
- O gestor liga à mão pela tela (`catraca-vincular`). Vínculo manual nunca é sobrescrito pelo automático.
- Todo dia o programa reenvia os vínculos. Quem foi cadastrado no Stronilead depois passa a casar no dia seguinte. Ao trocar a chave, os embaralhados mudam e o programa reenvia a tabela inteira.
- Se o aluno ligado for apagado no Stronilead, a passagem seguinte é descartada e o vínculo volta a `leadId` nulo.

## Presenças

Para cada passagem recebida, o servidor resolve o aluno pelo vínculo. Sem vínculo, descarta e conta. Com vínculo:

1. Numa transação, lê `stronix_presencas/{leadId}_{AAAA-MM}` e grava o dia com a menor hora, as origens somadas a `catraca` e as modalidades como estavam. É o formato da importação (`conferirPresenca`), então a aba Presenças da ficha e a faixa "Sem vir" mostram sem mudar nada.
2. Se o estado do aluno em `stronix_faltosos/{leadId}` está `faltando` e o dia da passagem é depois da última presença e não é futuro, grava o estado como `voltou` com `voltouEm` igual ao dia, `ultimaPresenca` igual ao dia, `urgente` falso e a tarefa pendente fechada como `voltou`. É a mesma regra do `fecharComoVolta` do plano da importação, que hoje é interna ao arquivo e precisa ser exportada.
3. Grava a linha "Voltou a treinar" em `interactions/volta_{leadId}_{inicioFalta}`, com o mesmo id que a importação usa (`idDaVolta`) e o texto de `textoDaVolta`. A importação semanal grava o mesmo documento, então não duplica. A linha leva `via: 'catraca'`. A linha é montada pelo próprio `montarVolta` da importação: a `api/` pode importar `leads.js` (o `api/_zapSignal.js` já importa), então não há cópia nem extração.

Como a Meta do professor lê `stronix_faltosos` ao vivo, o aluno que passou na catraca some da fila dele sem recarregar.

**Convivência com a importação semanal**
- A importação soma as origens, fica com a hora menor e usa a última presença guardada no estado, que já inclui a que a catraca gravou. Importar o Faltantes depois de a catraca ter fechado a volta não reabre o período e não duplica a linha. Um teste cobre esse caso.
- Os 19 alunos que o relatório conta só como "Agenda" passam a ter também `catraca` no dia. É uma diferença esperada, que a ficha mostra como "ambos".
- Passagem de dia anterior a `inicioFalta` ou igual à última presença não fecha volta. Isso vale para o reprocessamento de logs antigos.

## Fotos

**O que o programa envia.** Depois de enviar os vínculos, o programa recebe a lista de quem tem aluno ligado e só manda foto desses. A foto de perfil é `CLIENTES.URLIMAGEM`. Na falta dela, e com `usarFotoFacial` ligado, é a ativa mais recente de `CLIENTEFACIAL`. A carga inicial vai em lotes de 10, ritmada, em cerca de 5 minutos. Depois, a cada 30 minutos, o programa compara os endereços com o `estado.json` e manda só o que mudou.

**O que o servidor faz com cada item.**
1. Resolve o aluno pelo vínculo.
2. Pula quando a foto foi decidida à mão (`photoSource` igual a `manual`, ou foto sem `photoSource`, de antes desta entrega) ou quando `photoSourceUrl` já é igual ao endereço recebido.
3. Baixa o endereço. Só aceita `https` num host `*.compat.objectstorage.sa-saopaulo-1.oraclecloud.com` do bucket `nextfitprod`, sem seguir redirecionamento, com 5 segundos de limite e até 2 MB, e só se os primeiros bytes forem de JPEG. Isso impede que uma chave vazada aponte o servidor para um endereço interno.
4. Grava sem redimensionar em `tenants/{academia}/leads/{leadId}/avatar-nextfit.jpg`, um objeto próprio que nunca sobrescreve o `avatar.jpg` da foto posta à mão, com a URL de download com token. Depois confere de novo a decisão numa transação e preenche `photoUrl`, `photoPath`, `photoUpdatedAt`, `photoSource` e `photoSourceUrl`.

Se depois aparecer a foto de perfil de quem só tinha a facial, a de perfil troca a outra. O upload e a remoção manuais da ficha (`LeadProfileView`) passam a gravar `photoSource: 'manual'`, para o programa nunca sobrescrever nem recolocar uma foto decidida à mão.

**Storage.** O Admin SDK hoje não conhece o bucket. A inicialização passa a receber `storageBucket` de uma variável de ambiente nova (`FIREBASE_STORAGE_BUCKET`), que o Johnny cadastra na Vercel antes do PR de fotos entrar. O Admin ignora as regras do Storage, e o leitor continua usando a URL com token.

**Reversão.** Se o Johnny desligar a reserva, `catraca-remover-fotos-faciais` apaga as fotos com `photoSource` igual a `nextfit-facial` (objeto e campos do aluno), sem tocar nas de perfil nem nas postas à mão.

## Status e avisos

- O programa avisa a cada 5 minutos pelo `catraca-status`. O servidor grava `lastSeenAt`, `lastPassAt`, `version`, `unparsed` e `formatChanged` em `integrations.catraca`.
- **Tela:** Configurações → Conexões → Catraca, como item novo do grupo Conexões, só com o Stronix 2.0 (campo `modulo` do item, como o Plano de carreira). Mostra a chave (gerar aparece uma vez, revogar), a situação (sem chave, aguardando o programa, conectada, sem sinal, formato não entendido), as contagens do dia (passagens recebidas, sem vínculo, fotos gravadas e puladas), a chave `usarFotoFacial`, o horário de funcionamento, a lista "Sem vínculo" com busca de aluno para ligar e o botão de remover as fotos faciais.
- **Aviso ao gestor** no sino e no Início, calculado no navegador a partir de `lastSeenAt` (sem cron): sem sinal há mais de 15 minutos dentro do horário de funcionamento, ou `formatChanged`. O id é `catraca-sem-sinal:<AAAA-MM-DD>`, com o "já li" de sempre. Só aparece com o app aberto, e essa é uma limitação conhecida.

## Segurança e privacidade

- O programa só lê. Não escreve na Next Fit nem mexe em nada do Controle de acesso.
- Sai do computador da recepção: o código do cliente, o CPF e o nome embaralhados, a hora da passagem, os endereços das fotos e, só para quem tem contrato valendo e não casou, o nome em claro. Nunca saem cartão, caminho de foto de passagem nem modelo do reconhecimento.
- A chave `ctk_` fica no `config.json`, com acesso restrito ao usuário do Windows. Pode ser revogada e trocada pela tela.
- O Sentry passa a mascarar o formato `ctk_` mais 48 hexadecimais, em `api/_sentry.js` e em `src/lib/sentryScrub.js`, e o `verificar:sentry` planta essa chave para provar que ela não sai.
- **LGPD.** Foto de rosto é dado pessoal. A do cadastro facial é a mesma usada no reconhecimento, que a LGPD trata como dado biométrico sensível. O Johnny decidiu ligar a reserva e assumiu que o aviso de privacidade cobre o novo uso. A chave `usarFotoFacial` e a remoção em massa existem para ele poder voltar atrás.
- A Next Fit pode considerar a leitura do log fora do contrato. O Johnny lê o contrato antes de instalar em produção.

## Erros e idempotência

- Passagem repetida é ignorada pelo par aluno e dia (a hora menor vence). Foto repetida é pulada pelo endereço igual.
- Lote com um item inválido não derruba os outros. A resposta diz quais foram ignorados e por quê.
- Sem internet, o programa enfileira. Servidor fora do ar ou 5xx: nova tentativa com espera crescente. 429: espera o tempo da resposta. 403 de academia bloqueada: guarda na fila e tenta mais tarde.
- Formato do log desconhecido: o programa continua rodando, avisa `formatoMudou` e não envia lixo.

## Testes

- **Parser:** log montado no desenho do log real, com dados falsos, cobrindo sucesso, rosto reconhecido sem sucesso, evento sem `UserID`, virada de dia, linha cortada no fim, BOM e bytes inválidos, e o cálculo do `UserID` com `BigInt`. O log real passa pelo programa só no `--simular` da máquina da catraca, sem sair de lá.
- **Banco:** leitura com um `banco.db3` falso gerado no teste, com as tabelas e colunas usadas.
- **Servidor:** testes das regras puras (vínculo por CPF e por nome, conflitos, soma dos dias, volta, trava de endereço da foto, decisão de sobrescrever), rota com banco falso no molde do `zapRoute.test.js` e a regra do Firestore no `catracaRules.test.js`.
- **Espelho:** o embaralhamento do programa e do servidor contra os mesmos casos.
- **Convivência:** importar o Faltantes depois da volta da catraca.
- **Tela:** o item novo do trilho e os estados da seção em jsdom.
- **Sentry:** `verificar:sentry` com a chave planta.
- **Windows:** o executável rodando na máquina da catraca em `--simular`, com o OK do Johnny.

## Divisão em PRs e implantação

1. **PR 1, servidor.** Chave, vínculo, presenças, volta, status, tela de Conexões, regra do Firestore, máscara no Sentry e a exportação do `fecharComoVolta`.
2. **PR 2, programa.** O `.exe`, o parser, o envio, a fila, o `--simular`, o `--reprocessar`, o empacotamento e o guia de instalação. Começa pelo teste do executável no Windows.
3. **PR 3, fotos.** A ação no servidor, o envio no programa, o `photoSource` no upload manual, a chave da reserva e a remoção em massa, mais a variável do Storage.

Implantação, sempre com o OK do Johnny em cada passo: o PR 1 entra com a regra publicada no console antes do merge. Ele gera a chave, instala o `.exe` e roda `--simular`. Depois liga os vínculos e confere a lista "Sem vínculo". Depois liga as presenças, com a leitura dos logs que existirem. As fotos só entram depois do PR 3 e da variável do Storage.

## Riscos

- O antivírus ou o SmartScreen barram o `.exe`. O Johnny cuida disso na máquina dele. O plano B, se não resolver, é uma pasta com o Node e o script rodando pela mesma tarefa agendada.
- A Next Fit muda o formato do log numa atualização. O aviso de formato existe para isso, e a fixture do parser é versionada.
- O `node:sqlite` é experimental no Node 22. O PR 2 confirma que ele funciona dentro do executável antes de seguir. O plano B é ler o banco por uma cópia exportada em CSV.
- O Controle de acesso trava o `banco.db3`. A cópia para a pasta temporária cobre isso.
- Vínculo errado grava presença na pessoa errada. Por isso só liga quando o CPF ou o nome é único dos dois lados, e a tela mostra os conflitos.
- O aviso de "sem sinal" só aparece com o app aberto, porque não há cron no plano atual da Vercel.
- A reserva com a foto facial depende do aviso de privacidade. A remoção em massa é a saída.

## Perguntas em aberto

- Quais dos status 1, 4 e 5 de `CONTRATOCLIENTE` contam como contrato valendo para o campo `ativo`. A primeira versão usa só a validade a partir de hoje. A lista "Sem vínculo" mostra o que isso deixa passar.
- O que são os 15 reconhecimentos sem sucesso e os 7 eventos de `ErrorCode` 16.
- Se o log cobre quem passa por teclado ou cartão. O PR 2 mede isso numa semana inteira de logs antes de ligar.
- O nome exato do bucket do Storage, para a variável de ambiente.
- Se o computador da catraca fica ligado de madrugada, o que decide se a tarefa agendada precisa de um aviso de reinício.
