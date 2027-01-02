# Programa da catraca: instalação

> O STRONIX Catraca (`catraca/app`, com instalador e tela) faz tudo o que este programa faz e mais. Veja `catraca/app/LEIAME.md`. Quem instalar o novo desativa a tarefa "Stronilead Catraca" deste.

O programa lê o log do Controle de acesso da Next Fit e o `banco.db3`, só para leitura, e manda as passagens ao Stronilead. Ele não muda nada na Next Fit.

Todos os comandos abaixo rodam no PowerShell. O PowerShell não executa um programa da pasta atual sem o `.\` na frente, então use `.\stronilead-catraca.exe` de dentro da pasta ou o caminho completo. Caminho com espaço vai entre aspas.

## Antes de começar

1. Leia o contrato da Next Fit. A leitura do log pode estar fora do que eles permitem.
2. No Stronilead, abra Configurações → Conexões → Catraca e gere a chave. Copie na hora, porque ela não aparece de novo.
3. O Windows pode barrar o `.exe` (antivírus ou SmartScreen), porque ele não tem assinatura digital. Libere o arquivo na máquina da catraca.

## Instalar

1. Crie a pasta `C:\Stronilead\catraca` e copie para ela o `stronilead-catraca.exe`.
2. Crie ali o `config.json`, a partir do `config.exemplo.json`, com o identificador da academia e a chave. O `banco` normalmente é `C:\Program Files (x86)\Next Fit\Controle de acesso\banco.db3`. No JSON, cada barra invertida é escrita em dobro (`\\`), como no exemplo.
3. Deixe a pasta legível só pelo usuário que vai rodar o programa, pelo sistema e pelos administradores. Num PowerShell como administrador:

   ```powershell
   icacls C:\Stronilead\catraca /inheritance:r /grant:r "${env:USERNAME}:(OI)(CI)F" "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F"
   ```

   Os dois códigos com `*S-` são o sistema e o grupo dos administradores, e valem em Windows de qualquer idioma.

4. Teste sem enviar nada:

   ```powershell
   cd C:\Stronilead\catraca
   .\stronilead-catraca.exe --simular
   ```

   Ele mostra quantos logs leu, quantas passagens achou por dia e quantos clientes há no banco. Nenhum nome aparece.

## Deixar rodando

Num PowerShell como administrador, logado com o usuário da recepção:

```powershell
$acao = New-ScheduledTaskAction -Execute 'C:\Stronilead\catraca\stronilead-catraca.exe' -WorkingDirectory 'C:\Stronilead\catraca'
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$config = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'Stronilead Catraca' -Action $acao -Trigger $gatilho -Settings $config -User $env:USERNAME -RunLevel Limited
Start-ScheduledTask -TaskName 'Stronilead Catraca'
```

O programa começa quando o usuário entra no Windows e volta sozinho se cair. Na primeira vez, ele lê todos os logs que estiverem na pasta da Next Fit (na academia são uns 100 dias) e manda as passagens antigas, então o primeiro envio pode levar alguns minutos.

## Só uma cópia por pasta

O programa cria o `catraca.lock` na pasta e só deixa uma cópia rodar por vez, para duas não lerem o mesmo log nem brigarem pelo `estado.json`. Se a tarefa estiver rodando e você abrir `--simular` ou `--reprocessar`, o programa escreve "Outro programa da catraca já está rodando nesta pasta." no `catraca.log` e sai com código 3, sem fazer nada.

Por isso, antes de rodar `--simular` ou `--reprocessar`, pare a tarefa, e depois ligue de novo:

```powershell
Stop-ScheduledTask -TaskName 'Stronilead Catraca'
# ... rode o comando ...
Start-ScheduledTask -TaskName 'Stronilead Catraca'
```

Se o programa cair de vez (queda de energia, por exemplo), a trava velha é trocada sozinha na próxima partida.

## Conferir

- Na tela da catraca no Stronilead, a situação passa a "Conectada" em até 5 minutos.
- O `C:\Stronilead\catraca\catraca.log` mostra o que o programa fez, sem nomes.
- `.\stronilead-catraca.exe --versao` mostra a versão.
- Logo depois do primeiro envio de vínculos, as fotos começam a aparecer nas fichas, aos poucos (no máximo 60 por ciclo de 30 segundos). A tela da catraca mostra quantas foram gravadas no dia.

## Recuperar dias

Para reenviar as passagens de um intervalo (por exemplo, depois de ligar um aluno à mão), com a tarefa parada:

```powershell
cd C:\Stronilead\catraca
.\stronilead-catraca.exe --reprocessar 2026-11-01 2026-11-30
```

## Trocar a chave

Gere a chave nova na tela, troque no `config.json` e reinicie a tarefa:

```powershell
Stop-ScheduledTask -TaskName 'Stronilead Catraca'
Start-ScheduledTask -TaskName 'Stronilead Catraca'
```

O programa reenvia os vínculos sozinho.

## Desinstalar

```powershell
Unregister-ScheduledTask -TaskName 'Stronilead Catraca' -Confirm:$false
```

Depois apague a pasta `C:\Stronilead\catraca`.
