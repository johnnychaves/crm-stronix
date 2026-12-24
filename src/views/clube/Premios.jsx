import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { estoqueTexto } from '../../lib/clube/premios.js';
import { milhar, valorDosPontos } from '../../lib/clube/tela.js';
import { salvarPremio } from '../../lib/clubeWrites.js';
import { BOTAO_PEQUENO } from '../financeiro/estilos.js';
import { CARTAO } from './estilos.js';
import { Mini } from './partes.jsx';

const TH = 'px-4 py-3.5 text-[12.5px] font-medium text-muted-foreground';

// A lista dos prêmios, do mais barato para o mais caro. A chave "No app" grava
// na hora; o resto se muda na gaveta.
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
  return (
    <section className={cn(CARTAO, 'overflow-hidden')}>
      <div className="overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[820px] border-collapse text-left text-[14px]">
          <thead>
            <tr>
              <th scope="col" className={cn(TH, 'pl-6')}>Prêmio</th>
              <th scope="col" className={cn(TH, 'text-right')}>Pontos</th>
              <th scope="col" className={cn(TH, 'text-right')}>Vale para o aluno</th>
              <th scope="col" className={cn(TH, 'text-right')}>Estoque</th>
              <th scope="col" className={cn(TH, 'text-right')}>Entregues no mês</th>
              <th scope="col" className={TH}>No app</th>
              <th scope="col" className={TH}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {premios.map((p) => (
              <tr key={p.id} className="border-t border-border [&>td]:px-4 [&>td]:py-3">
                <td className="!pl-6">
                  <div className="flex items-center gap-3.5">
                    <Mini desenho={p.desenho} className={cn(!p.ativo && 'opacity-50')} />
                    <div className="min-w-0">
                      <p className={cn('m-0 font-semibold', !p.ativo && 'text-muted-foreground')}>{p.nome}</p>
                      {p.sub && <p className="m-0 text-[13px] text-muted-foreground">{p.sub}</p>}
                    </div>
                  </div>
                </td>
                <td className="text-right font-display text-[18px] font-bold tabular-nums">{milhar(p.pontos)}</td>
                <td className="text-right tabular-nums">{valorDosPontos(p.pontos)}</td>
                <td className={cn('text-right tabular-nums', p.estoque === 0 ? 'font-semibold text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{estoqueTexto(p)}</td>
                <td className="text-right tabular-nums">{trocas ? (trocas[p.id] ?? 0) : '—'}</td>
                <td><Switch checked={p.ativo} onCheckedChange={(v) => mostrar(p, v)} aria-label={`${p.nome} no app`} /></td>
                <td className="!pr-6 text-right"><button type="button" onClick={() => onEditar(p)} aria-label={`Editar ${p.nome}`} className={BOTAO_PEQUENO}>Editar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!premios.length && <p className="m-0 border-t border-border px-6 py-8 text-center text-[13.5px] text-muted-foreground">Nenhum prêmio no clube. Crie o primeiro em Novo prêmio.</p>}
    </section>
  );
}
