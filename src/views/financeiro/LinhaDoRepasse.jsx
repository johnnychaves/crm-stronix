// Um pagamento dentro de um repasse ou de um dia da previsão: quem pagou, o quê,
// por onde veio e quanto fica com a academia.
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { dinheiro, nomeDaVia, oQuePagou, quemPagou, situacaoDaLinha } from '../../lib/pay/conta.js';
import { Pessoa } from './pecas.jsx';

export function LinhasDoRepasse({ itens, mapas }) {
  return (
    <ul>
      {itens.map((l) => {
        const tipo = l.tipo === 'pagamento' ? l.forma : situacaoDaLinha(l).texto;
        return (
          <li key={l.id} className="flex items-center gap-3 border-b border-border py-2.5 last:border-b-0">
            <Pessoa lead={mapas.leadsById.get(l.leadId)} leadId={l.leadId} nome={quemPagou(l, mapas)} marca={l.via === 'fit' && !l.leadId ? <MarcaDoFit /> : null}>{oQuePagou(l, mapas)}</Pessoa>
            <span className="ml-auto flex shrink-0 items-center gap-5">
              <span className="text-[14px] text-muted-foreground @max-xl:hidden">{l.via && l.via !== 'outro' ? `${nomeDaVia(l.via)} · ${tipo}` : tipo}</span>
              <span className="w-[88px] text-right text-[15px] font-semibold tabular-nums">{dinheiro(l.liquidoCentavos)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
