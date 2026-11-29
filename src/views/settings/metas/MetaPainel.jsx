// O painel escuro da meta escolhida (proposta B do mockup
// 2026-11-29-metas-da-academia-v2): o anel grande, o número que sobe contando,
// a pílula do ritmo, a curva do mês (faturamento e receita) e o ranking dos
// consultores da divisão. Quem troca de meta remonta o painel pela key, e os
// efeitos rodam de novo. A meta batida ganha o anel verde e o reflexo.
import { cn } from '@/lib/utils';
import { getKanbanInitials } from '../../../lib/kanban.js';
import { alvoTexto, nomeDaMeta, valorTexto } from '../../../lib/metas/metas.js';
import { pilulaDaMeta } from '../../../lib/metas/medir.js';
import { useContagem } from '../../../hooks/useContagem.js';
import { Anel, CurvaDoMes } from './metasGraficos.jsx';
import { COR_BATIDA_NO_ESCURO, COR_NO_ESCURO, pctTexto } from './metasVisual.js';

const TOM_DA_PILULA = {
  ok: 'bg-emerald-400/20 text-emerald-200',
  baixo: 'bg-amber-300/20 text-amber-200',
  neutro: 'bg-white/10 text-white/75',
};

function subtitulo(m, j) {
  if (m.tipo === 'alunos') return j.corrente ? 'Clientes ativos agora' : j.fechado ? 'Clientes ativos no fim do mês' : '';
  if (j.corrente) return `Até o dia ${j.diaDeHoje} de ${j.diasDoMes}`;
  return j.fechado ? 'Mês fechado' : '';
}

export function MetaPainel({ medida: m, janela: j, planos, nomeDe }) {
  const nome = nomeDaMeta(m, planos);
  const cor = m.batida ? COR_BATIDA_NO_ESCURO : COR_NO_ESCURO[m.tipo];
  const contado = useContagem(m.feito);
  const pilula = pilulaDaMeta(m, j);
  const fmt = (v) => valorTexto(m.tipo, v);
  const sub = subtitulo(m, j);

  return (
    <section
      aria-label={`${nome}, ${pctTexto(m.pct)} da meta`}
      className={cn(
        'relative min-w-0 overflow-hidden rounded-[22px] bg-ink-900 bg-[radial-gradient(900px_340px_at_85%_-20%,#22357a_0,transparent_60%)] px-6 py-7 text-white md:px-8',
        m.batida && 'metas-brilho'
      )}
    >
      <h3 className="font-display text-[20px] font-bold leading-tight">{nome}</h3>
      {sub && <p className="mt-1 text-[13px] text-white/60">{sub}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-6">
        <Anel pct={m.pct} cor={cor} size={110} stroke={12} trilho="stroke-white/15">
          <span className="num font-display text-[22px] font-bold">{pctTexto(m.pct)}</span>
        </Anel>
        <div className="min-w-0">
          <p className="num font-display text-[30px] font-bold leading-none tracking-[-0.02em] sm:text-[34px]">
            <span aria-hidden="true">{fmt(contado)}</span>
            <span className="sr-only">{fmt(m.feito)}</span>
          </p>
          <p className="mt-1.5 text-[14px] text-white/70">de {alvoTexto(m)}</p>
          <span className={cn('mt-3.5 inline-flex h-7 items-center rounded-full px-3 text-[12.5px] font-semibold', TOM_DA_PILULA[pilula.tom])}>
            {pilula.texto}
          </span>
        </div>
      </div>

      {m.porDia && m.porDia.length > 0 && (
        <div className="mt-6">
          <CurvaDoMes
            porDia={m.porDia}
            alvo={m.alvo}
            diasDoMes={j.diasDoMes}
            projecao={m.ritmo?.projecao ?? null}
            corrente={j.corrente}
            cor={cor}
            rotulo={nome}
            fmt={fmt}
          />
        </div>
      )}

      {m.pessoas.length > 0 && (
        <div className="mt-6 border-t border-white/15 pt-4">
          <p className="text-[12.5px] font-semibold text-white/60">Por consultor</p>
          <ol className="mt-3 flex flex-col gap-2.5">
            {m.pessoas.map((p) => {
              const nomeDaPessoa = nomeDe(p.userId) || 'Fora da equipe';
              const pct = p.alvo > 0 ? p.feito / p.alvo : 0;
              return (
                <li key={p.userId} className="grid grid-cols-[28px_minmax(72px,140px)_minmax(0,1fr)_auto] items-center gap-3 text-[13px]">
                  <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-white/15 font-display text-[11px] font-bold">
                    {getKanbanInitials(nomeDaPessoa)}
                  </span>
                  <span className="truncate">{nomeDaPessoa}</span>
                  <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-white/15">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${Math.min(100, pct * 100)}%`, background: pct >= 1 ? COR_BATIDA_NO_ESCURO : '#8FB0FF' }}
                    />
                  </span>
                  <span className="num whitespace-nowrap text-white/75">
                    {pctTexto(pct)}
                    <span className="sr-only">, {fmt(p.feito)} de {fmt(p.alvo)}</span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
