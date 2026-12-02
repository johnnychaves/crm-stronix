# Perfis de acesso: visão geral dos PRs

Spec: `docs/superpowers/specs/2026-12-01-perfis-de-acesso-design.md` (aprovada pelo Johnny em 01/12/2026). Mockup: proposta C de `docs/superpowers/specs/mockups/2026-12-01-perfis-de-acesso.html`.

São seis PRs, nesta ordem. Cada um entra sozinho, com o app funcionando, e só com o OK do Johnny. Só o PR 1 tem plano detalhado (`2026-12-01-perfis-de-acesso-01-catalogo.md`). O plano detalhado de cada PR seguinte é escrito quando ele começar, a partir do código que o PR anterior deixou, para não planejar em cima de nomes que ainda vão mudar.

## PR 1: catálogo e `can` com perfil

Sem tela nova e sem mudança de comportamento. O `acesso.js` ganha o catálogo (áreas, telas, ações, alcance), os perfis de fábrica, `can` e `alcanceDe` lendo `user.acesso` (que ninguém grava ainda) e `problemaDoPerfil`. As decisões "é gestor?" que são permissão passam a perguntar a permissão; as ações de quem vende ganham a própria permissão; `SCREENS` troca a trava `gestor` por `perm` onde a tela é do catálogo. Um teste compara o perfil de fábrica com a tabela de antes, e a varredura reprova `isGestor` fora da lista do que continua do Gestor.

## PR 2: perfis no servidor

- Coleção `stronix_perfis` e a regra de leitura (só lê, com o módulo; ninguém grava pelo navegador).
- Ações `perfil-salvar`, `perfil-apagar` e `perfil-atribuir` no `api/admin-users.js`, todas só do Gestor e com o módulo. A troca de tipo reaproveita as recusas do `set-role`; a gravação de um perfil copia `acesso` para as pessoas dele, em lotes de 400, e revoga as sessões.
- `create` e `invite-create` aceitam o perfil.
- Regra: `acessoKept()` junto do `roleAndProfessorKept()`, para o navegador não gravar `acesso`.
- O login lê `acesso` do cadastro (já vem no `appUser`, porque o cadastro inteiro é lido).
- Publicar a regra no console antes do merge.
- Testes com o banco falso da `api/`.

## PR 3: a tela

- Seção `perfis` em Configurações → Equipe, desenho C, só para o Gestor e com o Stronix 2.0, selo Novo até 01/01/2027.
- O nível por área sai das permissões (`nivelDaArea`, em `acesso.js`); "Vê e mexe" liga todas as ações da área; o ajuste fino desliga uma a uma.
- Equipe & acessos: "Papel" vira "Perfil de acesso" no `EditarAcessoDialog`, e o passo Função da gaveta Cadastrar pessoa vira "Perfil".
- As seções de Configurações seguem as `cfg.*`, e a tela `settings` abre para quem tem alguma `cfg.*` (trava `perm` com lista).
- Conferir quem precisa da lista inteira da equipe (`usersList`, carregada hoje só para o Gestor no `App.jsx`): quem tem `meta.verOutros` ou `cfg.equipe`.
- Testes em jsdom.

## PR 4: as regras conferem as ações

- Funções `pode(appId, p)` e `podePadrao(appId, p)` no `firestore.rules`.
- Cada `isAdmin` de uma ação vira `pode` da permissão dela; as ações de quem vende passam a conferir a permissão quando há `acesso`.
- Um teste por coleção liga as gravações de verdade à permissão conferida, no molde do `titulosRules.test.js`.
- Publicar no console antes do merge.

## PR 5: "Só os dele", lead e parcelas

- `donoAuthUid` nas parcelas (os leads já têm `consultantAuthUid`), gravado na criação e acompanhando a troca de dono.
- Regras de leitura de leads e parcelas com `alcanceTudo` ou o dono.
- As consultas de Pipeline, Leads, Clientes e Financeiro com o filtro do dono para quem tem `'meu'`, com uma varredura que cobra o filtro.
- `scripts/backfill-dono-atual.js` (só grava com `--apply`).
- Publicar no console antes do merge.

## PR 6: "Só os dele", o resto

- `donoAuthUid` em contratos, interações, registros de aula e presenças, com o ajudante único que regrava o campo quando o dono do lead muda (Migrar leads, troca de responsável, desligar, ponte do Stronizap).
- Regras de leitura dessas coleções.
- A carga de contratos do `useGeneralConfig`, a Visão geral, os Relatórios e a Agenda de hoje passam a usar só os dados da pessoa quando o alcance é `'meu'`.
- O mesmo script de acerto.
- Publicar no console antes do merge.

## Depois dos seis

Teste logado na STRONIX com um perfil Estagiário de verdade e, só então, a decisão de liberar para todas as academias.
