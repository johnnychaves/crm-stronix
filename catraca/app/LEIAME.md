# STRONIX Catraca (programa com instalador)

O programa do computador da recepção e dos professores. Proposta aprovada pelo Johnny em 14/12/2026: https://claude.ai/artifact/RXfuUTn7L4NxvV2xCPystd. Fase 1: a Next Fit continua decidindo quem entra (caminho A).

## Dois modos, escolhidos na primeira tela

- **Recepção, com a catraca**: faz o que o programa antigo (`catraca/`) fazia, lendo o log do Controle de acesso da Next Fit e o `banco.db3` só para leitura, e mostra quem passou com a situação do contrato e os avisos (vencido, trancado, sem contrato, parcela em atraso, configurados em Configurações → Conexões → Catraca). Libera à mão (F2) com motivo, nome e PIN de quem libera, e tenta abrir pelo leitor facial Intelbras. Sem internet, guarda tudo e sobe quando a internet volta.
- **Só impressão de treinos**: busca do aluno, quem acabou de passar (vindo do servidor) e a impressão da ficha do STRONIX Coach, em cupom de 80 mm ou A4.

## Instalar

1. Baixe o instalador do GitHub: Actions → "Instalador do STRONIX Catraca" → a última execução verde → o arquivo `stronix-catraca-instalador` (fica 30 dias).
2. Rode o instalador no computador. Ele instala só para o usuário do Windows, sem pedir administrador, e o programa abre sozinho quando o Windows liga.
3. O Windows pode avisar que o programa é desconhecido (SmartScreen), porque ainda não tem certificado de assinatura. Clique em "Mais informações" e "Executar assim mesmo". A compra do certificado fica para antes de instalar em todos os computadores.
4. Na primeira tela, escolha o modo, dê um nome ao computador e entre com o login de um gestor. O computador ganha a própria chave, que nunca aparece. Para tirar um computador, use Desligar em Configurações → Conexões → Catraca, no Gestão.
5. Em Configurações do programa (login de gestor de novo), cadastre quem libera à mão (nome e PIN de 4 números), a impressora e, na recepção, o leitor facial (IP, porta, usuário e senha) e as pastas da Next Fit.

## Na recepção, troque o programa antigo pelo novo

Os dois não podem ler o mesmo log ao mesmo tempo.

1. Instale e ligue o STRONIX Catraca no modo Recepção.
2. No Agendador de Tarefas do Windows, desative a tarefa "Stronilead Catraca".
3. Confira em Configurações → Conexões → Catraca, no Gestão, que o computador aparece como "Ligado agora" e que as passagens continuam chegando.
4. Para voltar atrás, feche o STRONIX Catraca pelo ícone perto do relógio e reative a tarefa antiga.

## Teste de bancada do leitor facial

A abertura pela liberação à mão usa a API HTTP do Intelbras (`accessControl.cgi?action=openDoor`), que não foi testada no aparelho da academia. Antes de contar com ela:

1. Em Configurações do programa, preencha o leitor e clique em "Testar conexão". O programa mostra o modelo do aparelho.
2. Com alguém na catraca, clique em "Testar abertura". Se a catraca da Topdata não liberar, a liberação à mão continua só registrando, e a recepção abre pela Next Fit como hoje.

## Desenvolver

```sh
cd catraca/app
npm ci              # na raiz do repositório também, para o Tailwind achar os tokens
npm run tela        # a tela no navegador com dados de exemplo: vite --mode teste
npm run montar      # monta a tela e o processo principal
npm run instalador  # gera o instalador (só no Windows; o GitHub Actions roda isto)
npx vitest run catraca/app/test   # da raiz
```

A ponte de teste (`tela/ponteDeTeste.js`) só entra no `--mode teste` e nunca no instalador. Cenas por endereço: `?cena=ligar`, `?cena=impressao`, `?cena=offline`, `&config=aberta`, `&tema=escuro`.

## Ainda não tem

- Atualização automática (falta decidir onde o instalador novo fica guardado). Hoje, instala-se o novo por cima.
- Certificado de assinatura (Johnny aprovou o custo).
- O Gestão decidir a entrada (fase 2) e a lista de clientes bloqueados por contrato não assinado.
