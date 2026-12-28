import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Switch } from '../../components/gestao/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { estoqueTexto } from '../../lib/clube/premios.js';
import { milhar, valorDosPontos } from '../../lib/clube/tela.js';
import { salvarPremio } from '../../lib/clubeWrites.js';
import { Vazio } from '../financeiro/pecas.jsx';
import { Desenho } from './desenhos.jsx';

// A vitrine dos prêmios, do mais barato para o mais caro. O toque no prêmio abre
// a gaveta; a chave "no app" grava na hora.
export function Premios({ db, appUser, premios, trocas, onEditar }) {
  const toast = useToast();
  const [mudando, setMudando] = useState(null);
  async function mostrar(p, ativo) {
    if (mudando) return;
    setMudando(p.id);
    try {
      await salvarPremio({ db, id: p.id, campos: { ativo }, appUser });
      toast.success(ativo ? `${p.nome} aparece no app.` : `${p.nome} saiu do app.`);
    } catch (e) {
      console.error('salvarPremio', e?.code);
      toast.error('Não deu para salvar. Tente de novo.');
    } finally {
      setMudando(null);
    }
  }
  if (!premios.length) return <Vazio>Nenhum prêmio no clube. Crie o primeiro em Novo prêmio.</Vazio>;
  return (
    <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,210px),1fr))] max-sm:grid-cols-2">
      {premios.map((p) => {
        const entregues = trocas ? (trocas[p.id] ?? 0) : null;
        return (
          <li key={p.id} data-assunto="neutro" className="relative flex min-w-0 flex-col overflow-hidden rounded-[22px] bg-tinta">
            <Desenho nome={p.desenho} className={cn('h-[104px] w-full max-sm:h-[84px]', !p.ativo && 'opacity-45 grayscale')} />
            <div className="flex flex-1 flex-col px-4 pt-3 pb-3.5">
              <button type="button" onClick={() => onEditar(p)} aria-label={`Editar ${p.nome}`} className="text-left outline-none after:absolute after:inset-0 after:rounded-[22px] focus-visible:after:anel-foco focus-visible:after:ring-inset">
                <span className={cn('block text-[15px] leading-5 font-semibold', !p.ativo && 'text-muted-foreground')}>{p.nome}</span>
                {p.sub && <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">{p.sub}</span>}
              </button>
              <p className="mt-2 text-[17px] leading-6 font-semibold tabular-nums">{milhar(p.pontos)} <span className="text-[13px] font-normal text-muted-foreground">pontos, <span className="whitespace-nowrap">vale {valorDosPontos(p.pontos)}</span></span></p>
              <div className="mt-auto flex items-end justify-between gap-3 pt-1.5">
                <p className="text-[13px] leading-[18px] text-muted-foreground">
                  {!p.ativo && <span className="block">Fora do app</span>}
                  {p.estoque != null && <span className={cn('block', p.estoque === 0 && 'font-semibold text-grave-texto')}>{estoqueTexto(p)}</span>}
                  {entregues > 0 && <span className="block tabular-nums">{entregues} {entregues === 1 ? 'entregue' : 'entregues'} no mês</span>}
                </p>
                <span title="Aparece no app" className="relative z-10"><Switch checked={p.ativo} onCheckedChange={(v) => mostrar(p, v)} aria-label={`${p.nome} no app`} /></span>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
