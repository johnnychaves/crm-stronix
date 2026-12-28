// O mês, o Atualizar e o Exportar do cabeçalho do STRONIX Pay, nas abas da conta
// da Stripe. A conta não é ao vivo: o Atualizar diz a hora da última leitura.
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { cn } from '../../lib/utils.js';
import { PRIMEIRO_MES, diaDoInstante, somarMes } from '../../lib/pay/conta.js';
import { nomeDoMes } from '../../lib/pay/recorrentesTela.js';
import { Passador } from './filtros.jsx';

const horaDe = (iso) => new Date(Date.parse(iso) - 3 * 3600000).toISOString().slice(11, 16);

// Só o mês: é o cabeçalho inteiro da aba STRONIX Fit.
export function MesDoPay({ mes, hoje, onMes }) {
  return (
    <Passador
      rotulo="Mês"
      texto={`${nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase())} de ${mes.slice(0, 4)}`}
      antes={{ nome: 'Mês anterior', vai: mes > PRIMEIRO_MES ? () => onMes(somarMes(mes, -1)) : null }}
      depois={{ nome: 'Próximo mês', vai: mes < hoje.slice(0, 7) ? () => onMes(somarMes(mes, 1)) : null }}
    />
  );
}

export function ControlesDaConta({ mes, hoje, onMes, conta, carregando, onAtualizar, onExportar }) {
  const lidoHoje = conta && diaDoInstante(Date.parse(conta.lidoEm) / 1000) === hoje;
  return (
    <>
      <MesDoPay mes={mes} hoje={hoje} onMes={onMes} />
      <Button size="lg" variant="secondary" aria-disabled={carregando || undefined} onClick={() => { if (!carregando) onAtualizar(); }} title={conta ? `Lido na Stripe às ${horaDe(conta.lidoEm)}` : undefined}>
        <RefreshCw data-icon="inline-start" aria-hidden="true" className={cn(carregando && 'animate-spin motion-reduce:animate-none')} />
        {carregando ? 'Lendo a Stripe' : lidoHoje ? `Atualizado às ${horaDe(conta.lidoEm)}` : 'Atualizar'}
      </Button>
      {conta && (conta.pagamentos.length > 0 || conta.movimentos.length > 0) && (
        <Button size="lg" variant="secondary" onClick={onExportar}><Download data-icon="inline-start" aria-hidden="true" />Exportar</Button>
      )}
    </>
  );
}
