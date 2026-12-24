# STRONIX Catraca (programa com instalador)

O programa do computador da recepção e dos professores. Proposta aprovada pelo Johnny em 14/12/2026: https://claude.ai/artifact/RXfuUTn7L4NxvV2xCPystd. Fase 1: a Next Fit continua decidindo quem entra (caminho A).

## Dois modos, escolhidos na primeira tela

- **Recepção, com a catraca**: faz o que o programa antigo (`catraca/`) fazia, lendo o log do Controle de acesso da Next Fit e o `banco.db3` só para leitura, e mostra quem passou com a situação do contrato e os avisos (vencido, trancado, sem contrato, parcela em atraso, configurados em Configurações → Conexões → Catraca). Libera à mão (F2) com motivo, nome e PIN de quem libera, e tenta abrir pelo leitor facial Intelbras. Sem internet, guarda tudo e sobe quando a internet volta.
- **Só impressão de treinos**: busca do aluno, quem acabou de passar (vindo do servidor) e a impressão da ficha do STRONIX Coach, em cupom de 80 mm ou A4.

## A ficha impressa

Nos dois modos. A janela abre no treino da vez, e quem imprime pode escolher qualquer outro treino da semana; na folha A4 dá também para imprimir o programa inteiro (Johnny, 14/12/2026).

Um treino impresso conta como feito no STRONIX Coach (decisão 070 do Coach): o programa guarda cada impressão no computador (`impressoes.json`, com id próprio) e manda ao Gestão (`catraca-treinos-impressos`), que pede ao Coach para gravar. Sem internet, a impressão sai na hora e conta quando a internet volta; reenviar não conta duas vezes, e o mesmo treino impresso de novo no mesmo dia também não. O programa inteiro não conta. Os que ainda não subiram aparecem em Sincronização.

### Impressora térmica Epson (cupom de 80 mm)

O programa manda o cupom sem tamanho de papel, e o driver da Epson usa o papel dele. Pedir um tamanho sob medida fazia o driver imprimir a ficha no meio do papel, com metade em branco antes do treino (corrigido em 14/12/2026). No Windows, em Impressoras → a Epson → Preferências de impressão:

1. Tamanho do papel: o rolo de 80 mm mais comprido que o driver oferecer (por exemplo "Roll Paper 80 x 3276 mm"), para a ficha longa não quebrar em duas folhas.
2. Redução de papel (Paper Reduction): margem inferior, para o driver cortar o papel logo depois do treino.
3. Corte do papel: no fim do documento.

## Instalar

1. Baixe o instalador da última versão em https://github.com/johnnychaves/stronix-catraca-versoes/releases/latest (o arquivo `STRONIX-Catraca-<versão>.exe`). Também fica no GitHub Actions: "Instalador do STRONIX Catraca" → a última execução verde → `STRONIX-Catraca-instalador` (30 dias).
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

## Atualização sozinha

Instalado uma vez, o programa se atualiza sozinho (Johnny, 14/12/2026). Cada merge na `main` que mexe em `catraca/` gera uma versão nova (`1.0.<número do run>`), que o workflow publica nos releases do repositório público `johnnychaves/stronix-catraca-versoes` (só o instalador vai para lá; o código continua privado). O programa confere ao abrir e a cada 4 horas, baixa em silêncio e troca de versão quando ninguém mexe no computador há 5 minutos, quando o programa fecha ou pelo "Atualizar agora" (no rodapé do menu e no ícone perto do relógio). A troca leva uns segundos e o programa abre de novo sozinho; o que estava para subir fica guardado e sobe depois.

Para publicar, o crm-stronix precisa do segredo `CATRACA_VERSOES_TOKEN`: um token do GitHub (fine-grained) com acesso só ao `stronix-catraca-versoes` e permissão Contents de leitura e escrita. Sem ele, o workflow monta o instalador e avisa que não publicou. O repositório precisa ter ao menos um commit (criado com README), senão o GitHub não cria o release. A regra está em `main/atualizacao.js`.

## O que o programa baixa do Gestão

A lista de alunos fica guardada no computador. A cada 10 minutos o programa pergunta só o que mudou desde a última vez (contrato, parcela, bloqueio, código da catraca e última presença), e no modo Só impressão pergunta a cada 20 segundos quem chegou depois da última pergunta. A lista inteira vem uma vez por dia e pelo botão "Sincronizar agora". Troca de nome, foto ou professor e cadastro excluído só aparecem com ela. A regra está em `main/mudancas.js`.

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

- Certificado de assinatura (Johnny aprovou o custo).
- O Gestão decidir a entrada (fase 2) e a lista de clientes bloqueados por contrato não assinado.
