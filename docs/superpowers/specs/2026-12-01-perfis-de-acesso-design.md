---
status: revisão
---

# Perfis de acesso

Data: 01/12/2026. Pedido do Johnny: "preciso criar a configuração de perfil de acesso, muito importante para criar vários perfis como: consultor, professor, estagiário, gestor, coordenador, e com isso conseguir determinar onde e o que eles podem fazer dentro do Stronilead".

Mockup aprovado: proposta C de `docs/superpowers/specs/mockups/2026-12-01-perfis-de-acesso.html` (`#c`), escolhida pelo Johnny em 01/12/2026.

## O problema

Hoje os papéis são fixos no código: gestor (`admin`), consultor e professor. O que cada um pode está espalhado em umas 60 perguntas "é gestor?" no app, na tabela `PERMISSOES` de `src/lib/acesso.js` e em 45 `isAdmin` das regras do Firestore. Decisões como "o consultor troca o vencimento da parcela, mas só o gestor cancela" estão escritas no código, e a academia não tem como mudar.

O Johnny quer que essas decisões morem num perfil de acesso que a academia configura: quais telas a pessoa abre, o que ela pode fazer e se vê a academia toda ou só o que é dela.

## Decisões do Johnny (01/12/2026)

1. O perfil corta e dá poder, e as decisões que hoje estão fixas no código passam a ser permissões configuráveis (exemplo dele: o consultor alterar a data de vencimento, cancelar ou renegociar parcelas).
2. O perfil também decide quais dados a pessoa vê, por área: toda a academia ou só os dela.
3. Só o Gestor cria e edita perfis. Essa permissão não se dá a outro perfil.
4. Cada pessoa tem um perfil só.
5. Caminho B: o servidor copia o perfil para o cadastro da pessoa, e as regras do Firestore conferem a permissão e o alcance de verdade, não só a tela.
6. Perfis de fábrica: Gestor (fixo) e Consultor em toda academia, e Professor na academia com o Stronix 2.0. O resto a academia cria com "Duplicar".
7. Fica atrás do Stronix 2.0 (módulo `faltosos`) até ser testado na STRONIX.
8. A tela é a proposta C: cada área com três níveis e o ajuste fino das ações.
9. O "Só os dele" fecha todos os dados do aluno (lead, contrato, anotações, aulas e parcelas), em etapas.

## O que é um perfil

Um perfil tem:

- **Nome**, até 40 caracteres, sem repetir na academia.
- **O que a pessoa faz** (`tipo`): `vende` ou `aula`. É o papel de hoje por baixo e decide comportamento, não permissão:
  - `vende` grava `role: 'consultant'`. A pessoa é dona de lead, entra na Meta diária, ocupa vaga de consultor e aparece onde o código usa `isSeller` e `isMetaParticipant`.
  - `aula` grava `role: 'professor'`. Tem alunos, faltosos e NPS, não ocupa vaga e segue as travas de professor das regras (`professorLeadFields()` e as outras). Só existe com o Stronix 2.0, como o professor de hoje.
- **Permissões**: a lista das ações e telas liberadas, tiradas do catálogo abaixo.
- **Alcance** por área que tem alcance: `tudo` ou `meu`.

O **Gestor** é um perfil fixo (`id: 'gestor'`, `role: 'admin'`): pode tudo, vê tudo, é o único que abre Perfis de acesso e não se edita nem se apaga. A academia pode ter várias pessoas no perfil Gestor.

Fica para depois o tipo **Apoio** (recepção, financeiro, sem vender nem dar aula). Ele pede um papel novo nas regras e na conta de vagas, e nenhum dos perfis pedidos agora precisa dele.

## O catálogo

O catálogo mora em `src/lib/acesso.js`, puro e sem import, como hoje. Cada área tem um id, um nome, as telas ou ações dela e, quando tem, o alcance. O id de cada permissão nunca muda depois de publicado, porque fica gravado nos perfis. As que já existem em `ACTIONS` mantêm o nome.

| Área | Itens | Alcance |
|---|---|---|
| Visão geral | `tela.operacional`, `tela.crm`, `tela.gerencial` | sim |
| Pipeline e leads (Pipeline, Leads, Aulas, Visitas) | `tela.leads`, `lead.criar`, `ficha.mudarFase`, `lead.perda`, `lead.responsavel`, `lead.excluir` | sim |
| Clientes e ficha | `tela.clientes`, `cadastro.editar`, `indicacao.cadastrar`, `clientes.exportar` | sim |
| Contratos e freepass | `contrato.editar` (vender e renovar), `contrato.corrigir`, `contrato.trancar`, `contrato.trancarAcima`, `contrato.cancelar`, `contrato.responsavel`, `freepass.lancar`, `freepass.repetir` | não (segue o da ficha) |
| Financeiro (tela e aba da ficha) | `tela.financeiro`, `fin.receber`, `fin.vencimento`, `fin.renegociar`, `fin.cobranca`, `fin.cancelar`, `fin.desfazer` | sim |
| Meta diária e rotinas | `meta.verOutros`, `rotinas.montar` | não |
| Relatórios | `tela.relatorios`, `relatorios.exportar` | sim |
| Carreira | `carreira.equipe` (lista, metas e pesquisas), `faltosos.importar` | não |
| Configurações | `cfg.contratos`, `cfg.crm`, `cfg.metas`, `cfg.equipe`, `cfg.diaadia`, `cfg.conexoes`, `cfg.manutencao` | não |

Ficam fora do catálogo, sempre do Gestor: Perfis de acesso, Plano e faturas, Perfil da academia, a tela de academia bloqueada e a configuração inicial de funis no primeiro login. Ficam fora, sempre de todos: Início, a própria Meta diária e o sino das novidades. Ficam fora e seguem o tipo, como hoje: o Suporte e o grupo da equipe no sino (indicações e "passaram para você"), de quem vende e não do professor.

`leads.ver`, `sino.equipe` e `suporte.abrir` saem de `ACTIONS`: o primeiro vira `tela.leads`, e os outros dois passam a perguntar `isSeller`. O `acessoActionsRef.test.js` acompanha.

Os avisos do sino e do Início que separam "da academia" e "da sua carteira" (indicações, parcelas vencidas, metas batidas, aniversários, a catraca) continuam: o Gestor recebe os da academia e os outros os da própria carteira. Isso decide o que é relevante para a pessoa, não o que ela pode ver, e fica fora do alcance.

O perfil vale mesmo se a academia desligar o Stronix 2.0 depois: desligar o módulo esconde a tela de perfis, mas não apaga as cópias gravadas no cadastro.

`cfg.equipe` cadastra, desliga e dá acesso, mas nunca troca o perfil de ninguém: isso é do Gestor, para ninguém se dar mais poder pela Equipe.

### Os níveis da tela

O nível de uma área é tirado das permissões, não gravado:

- **Não entra**: sem a permissão de tela da área. As ações da área ficam desligadas.
- **Só vê**: com a tela e sem nenhuma ação da área.
- **Vê e mexe**: com a tela e pelo menos uma ação. "Pode tudo nesta área" ou "3 de 6 ações".

Escolher "Vê e mexe" liga todas as ações da área; o ajuste fino desliga uma a uma. Áreas sem tela própria (Contratos e freepass, Meta diária e rotinas, Carreira, Configurações) mostram só "Não pode" e "Pode", com o ajuste fino. A Visão geral mostra "Não entra" e "Entra", e o ajuste escolhe quais painéis.

Desligar Pipeline e leads ou Clientes e ficha não esconde a ficha de quem chega a ela pela Meta diária: a ficha abre se a pessoa entra em pelo menos uma das duas áreas, e no professor ela continua aberta como hoje.

## Os perfis de fábrica

As permissões dos perfis de fábrica são exatamente o que cada papel pode hoje, conferido por teste contra o código de antes (PR 1):

- **Consultor** (`vende`): tudo, menos `lead.excluir`, `contrato.trancarAcima`, `contrato.responsavel`, `freepass.repetir`, `fin.cancelar`, `fin.desfazer`, `meta.verOutros`, `rotinas.montar`, `carreira.equipe`, `faltosos.importar` e as `cfg.*`. Alcance `tudo` em todas as áreas.
- **Professor** (`aula`, só com o Stronix 2.0): `tela.clientes` e nada mais. Na ficha ele continua com anotação, WhatsApp, ligação e agendamento, que não passam pelo catálogo, e com as travas de professor das regras.

Os perfis de fábrica Consultor e Professor podem ser editados. O id deles é `consultor` e `professor`. "Voltar ao padrão" refaz as permissões de fábrica.

## Onde fica e quem grava

### A coleção `stronix_perfis`

Um documento por perfil: `{ nome, tipo, permissoes: [...], alcance: { visao, leads, clientes, financeiro, relatorios }, fabrica: true|false, atualizadoPorId, atualizadoEm }`. O Gestor não tem documento: é fixo no código. Os perfis de fábrica ganham documento só quando a academia os edita, e até lá valem os do código.

Regra: lê quem é da academia com o módulo. Ninguém grava pelo navegador. Quem grava é o servidor.

### A cópia no cadastro

O cadastro da pessoa em `stronix_users` ganha `acesso: { perfilId, permissoes: [...], alcance: {...}, versao }`, a cópia do perfil. O `role` continua sendo gravado e acompanha o tipo do perfil.

Sem `acesso` (toda academia sem o Stronix 2.0, e quem ainda não foi tocado), vale o perfil de fábrica do `role`. Por isso não há script de migração: a primeira gravação de perfil escreve a cópia de quem está nele.

A regra `roleAndProfessorKept()` passa a travar também o `acesso`: só o servidor grava.

### As ações do servidor

Três ações novas no `api/admin-users.js`, sem função nova (continuam 11 de 12), todas só do Gestor e só com o módulo:

- **`perfil-salvar`**: valida contra o catálogo (`problemaDoPerfil`, em `acesso.js`, que a tela também usa), grava o perfil e, numa transação por lote de 400, a cópia de cada pessoa do perfil. Trocar o tipo de um perfil com gente dentro é recusado: as pessoas passam antes para outro perfil.
- **`perfil-apagar`**: só perfil sem ninguém dentro. Perfil de fábrica não se apaga, só volta ao padrão.
- **`perfil-atribuir`**: troca o perfil de uma pessoa. Quando o tipo muda (vende para aula ou o contrário), roda as mesmas recusas e passos do `set-role` de hoje (carteira vazia, professor ligado, vaga, rotinas, tarefas delegadas). Ninguém troca o próprio perfil.

Toda troca de perfil, e toda gravação de um perfil com gente dentro, revoga as sessões das pessoas atingidas, como o `set-role` faz hoje. A tela avisa antes: "Vale para 3 pessoas. Elas vão precisar entrar de novo."

O convite e o cadastro de pessoa (`create`, `invite-create`) passam a receber o perfil em vez do papel. Quem escolhe o perfil no cadastro é só o Gestor; com `cfg.equipe`, o coordenador cadastra só no perfil Consultor.

## Como o sistema confere

### Na tela

`can(user, permissao)` lê `user.acesso.permissoes` e, sem `acesso`, o perfil de fábrica do papel. O Gestor sempre recebe `true`. O alcance sai de `alcanceDe(user, area)`, que devolve `'tudo'` ou `'meu'`.

As cerca de 60 perguntas "é gestor?" do app são classificadas no PR 1 em dois grupos: viram permissão do catálogo, ou continuam do Gestor (a lista acima, os avisos da academia e o filtro padrão do Pipeline, que abre na carteira de quem não é gestor). As ações que hoje são de quem vende (marcar perda, corrigir, trancar e cancelar contrato, receber, trocar vencimento, renegociar e nova cobrança) também passam a perguntar a própria permissão no PR 1, para o perfil ter efeito quando a tela chegar. O `acessoSweep.test.js` passa a reprovar `isGestor` fora de uma lista de arquivos permitidos.

`SCREENS` troca a trava `gestor` por `perm` (a permissão de tela) e o `canAccess` pergunta ao `can`. As seções de Configurações seguem as `cfg.*`, e Perfis de acesso segue o `isGestor`.

### Nas regras do Firestore

Duas funções novas, lendo o mesmo cadastro que `isAdmin` já lê (o `get` repetido no mesmo pedido não é cobrado de novo):

- `pode(appId, p)`: é gestor, ou tem `acesso` e `p` está em `acesso.permissoes`.
- `alcanceTudo(appId, area)`: é gestor, ou não tem `acesso`, ou o alcance da área não é `'meu'`.

Cada ponto que hoje confere `isAdmin` numa ação passa a conferir `pode` com a permissão dela (cancelar parcela, desfazer recebimento, excluir lead e os outros). Os pontos que hoje deixam quem vende fazer (trocar vencimento, renegociar, receber) passam a conferir "sem `acesso`, como hoje; com `acesso`, a permissão". As travas de professor ficam como estão.

As regras são publicadas à mão no console pelo Johnny, antes do merge de cada PR que as muda.

### "Só os dele"

Vale nas áreas com alcance. Quem tem `'meu'`:

- Lê só os documentos em que é o dono de hoje. Cada coleção com dado do aluno ganha o campo `donoAuthUid`, o `authUid` do dono de hoje do lead: os leads já têm (`consultantAuthUid`), e contratos, parcelas, interações, registros de aula e presenças ganham o campo novo.
- As telas pedem ao Firestore só os documentos dele (`where('donoAuthUid', '==', uid)`), porque a regra recusa a consulta da academia inteira.
- A Visão geral e os Relatórios mostram só os números dele.
- A Agenda de hoje da Meta diária mostra só os compromissos dele.

O `donoAuthUid` é o dono de hoje e muda junto com o dono do lead. Isso é outro campo: o dono da época (`leadConsultantId` e `leadConsultantAuthUid`, decisão de 06/10/2026) continua gravado e nunca é regravado. Quem troca o dono do lead (Migrar leads, troca de responsável, desligar consultor, cadastro pelo Stronizap) grava também o `donoAuthUid` dos documentos ligados, pelo mesmo ajudante. Os documentos antigos ganham o campo pelo `scripts/backfill-dono-atual.js`, que só grava com `--apply`.

Limite conhecido: a tarefa delegada (visita agendada ou contato recebido no lead de outro consultor) não aparece para quem tem `'meu'`, porque o lead é de outra pessoa. A academia que usa "Só os dele" para estagiário não deve delegar tarefa a ele.

### Ponte com o Stronizap

As ações da ponte já perguntam ao `can` com o cadastro de quem pede (`signupRefusal`, `scheduleRefusal`), então passam a seguir o perfil sem mudança no Stronizap. A recusa usa o texto que já existe para quem não pode.

## As telas

### Perfis de acesso (Configurações → Equipe)

O desenho C:

- A lista de perfis à esquerda: nome, tipo, quantas pessoas, "+ Novo perfil".
- À direita, o perfil escolhido: nome, "O que a pessoa faz", uma linha por área com os três níveis, o alcance quando a área tem e "Ajustar ações". Embaixo, as pessoas do perfil, cada uma com a troca de perfil.
- Duplicar, Apagar (desligado com o motivo quando há gente) e, nos de fábrica, Voltar ao padrão.
- O Gestor aparece na lista, fixo, com a explicação no lugar do editor.
- A barra de salvar aparece quando algo mudou e diz para quantas pessoas vale.

A seção só existe com o Stronix 2.0, só para o Gestor, com o selo Novo até 01/01/2027.

### Equipe & acessos

O campo "Papel" do `EditarAcessoDialog` vira "Perfil de acesso", e o passo Função da gaveta Cadastrar pessoa vira "Perfil". Sem o módulo, os dois ficam como hoje.

## Liberação e migração

- Sem o Stronix 2.0, nada muda: sem `acesso`, tudo vale o perfil de fábrica do papel, que é o comportamento de hoje.
- Com o Stronix 2.0, a seção aparece para o Gestor. Até ele salvar algum perfil, todos seguem como hoje.
- Liberar para todas as academias é outra decisão, com aviso por e-mail e tutorial, depois do teste na STRONIX.

## Os PRs

1. **Catálogo e `can` com perfil**: catálogo, perfis de fábrica no código, `can` e `alcanceDe` lendo `acesso`, `problemaDoPerfil`, a classificação dos `isGestor` e a trava `perm` em `SCREENS`. Comportamento idêntico ao de hoje, cobrado por teste que compara o perfil de fábrica com a tabela de antes.
2. **Perfis no servidor**: coleção `stronix_perfis`, ações `perfil-salvar`, `perfil-apagar` e `perfil-atribuir`, `acesso` no login e trava do `acesso` nas regras. Regra publicada antes do merge.
3. **A tela**: Perfis de acesso no desenho C e o perfil em Equipe & acessos e no Cadastrar pessoa, atrás do Stronix 2.0.
4. **As regras conferem as ações**: `pode` nos pontos de ação das regras. Regra publicada antes do merge.
5. **"Só os dele", lead e parcelas**: `donoAuthUid` nas parcelas, regras de leitura de leads e parcelas, as consultas de Pipeline, Leads, Clientes e Financeiro, o script de acerto.
6. **"Só os dele", o resto**: contratos, interações, registros de aula e presenças, a Visão geral, os Relatórios e a Agenda de hoje.

Cada PR entra sozinho e deixa o app funcionando. Até o PR 4, as permissões configuradas valem na tela e no servidor, mas as regras ainda deixam passar quem contorna a tela. Até o PR 6, o "Só os dele" fecha só o que o PR 5 cobriu. Os PRs 4, 5 e 6 fecham esses furos, e a STRONIX não deve usar perfis restritos para quem não é de confiança antes deles.

## Testes

- O perfil de fábrica de cada papel dá o mesmo resultado que o código de antes em toda permissão e toda tela (PR 1).
- `problemaDoPerfil` recusa permissão fora do catálogo, nome repetido e tipo `aula` sem o módulo.
- As ações do servidor com o banco falso da `api/` (recusas, cópia em lote, revogação de sessão, troca de tipo).
- As regras: um teste por coleção compara as permissões conferidas com as gravações de verdade, no molde do `titulosRules.test.js` e do `professorRules.test.js`.
- A tela em jsdom: os três níveis, o ajuste fino, o alcance, a barra de salvar e o Gestor fixo.
- O "Só os dele": as consultas de quem tem `'meu'` sempre levam o filtro do dono (varredura, como a `leadLinkSweep`).

## Fora do escopo

- O tipo Apoio.
- Mais de um perfil por pessoa.
- Dar a outro perfil o poder de editar perfis.
- Permissão por unidade ou por modalidade.
- Histórico de quem mudou qual permissão (fica a data e o autor da última gravação do perfil).
