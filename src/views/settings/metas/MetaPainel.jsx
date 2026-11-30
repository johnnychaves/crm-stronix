// O painel escuro da meta escolhida (proposta B do mockup
// 2026-11-29-metas-da-academia-v2): o anel grande, o número que sobe contando,
// a pílula do ritmo, a curva do mês (faturamento e receita) e o ranking dos
// consultores da divisão. Quem troca de meta remonta o painel pela key, e os
// efeitos rodam de novo. A meta batida ganha o anel verde e o reflexo.
// Com mais de um nível (spec 2026-11-29-niveis-de-meta, seção 3): o anel mede o
// caminho até o próximo nível, a trilha embaixo marca os níveis com um ✓ nos
// batidos, a curva ganha uma linha por nível e o ranking mostra a barra com os
// níveis da parte de cada um e a etiqueta do nível que ele bateu.
import { Gift } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getKanbanInitials } from '../../../lib/kanban.js';
import { fmtBRL, fmtMoney } from '../../../lib/format.js';
import { alvoTexto, ehDinheiro, nomeDaMeta, valorTexto } from '../../../lib/metas/metas.js';
import { nivelTexto, pilulaDaMeta } from '../../../lib/metas/medir.js';
import { useContagem } from '../../../hooks/useContagem.js';
import { Anel, CurvaDoMes } from './metasGraficos.jsx';
import { COR_BATIDA_NO_ESCURO, corDoAnel, corDoNivel, pctTexto } from './metasVisual.js';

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

// A posição de cada nível na trilha: começa em 60% do primeiro, para os níveis
// não ficarem colados, e termina um pouco depois do último.
function Trilha({ m, fmt, indiceDe }) {
  const ini = m.trilha[0].alvo * 0.6;
  const fim = m.trilha[m.trilha.length - 1].alvo * 1.06;
  const pct = (v) => Math.max(0, Math.min(100, ((v - ini) / (fim - ini)) * 100));
  const pos = (v) => `${pct(v)}%`;
  // Na trilha o dinheiro vai sem centavos, para os rótulos caberem lado a lado.
  const curto = (v) => (ehDinheiro(m.tipo) ? fmtMoney(v / 100) : fmt(v));
  const descricao = `${fmt(m.feito)} feito. ${m.trilha.map((n) => `${n.nome} de ${fmt(n.alvo)}${n.batido ? ' batida' : ''}`).join(', ')}.`;
  return (
    <div role="img" aria-label={descricao} className="mt-5">
      <div className="relative h-3 rounded-full bg-white/15">
        <div className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,#34D399,#8FB0FF)]" style={{ width: pos(m.feito) }} />
        {m.trilha.map((n) => <span key={n.id} className="absolute -top-1.5 h-6 w-0.5 bg-white/55" style={{ left: pos(n.alvo) }} />)}
      </div>
      <div className="relative mt-2 h-10 text-[12px]">
        {m.trilha.map((n) => {
          const p = pct(n.alvo);
          // O rótulo da ponta direita encosta no fim, para não sair do painel.
          const lado = p > 85 ? '-translate-x-full text-right' : '-translate-x-1/2 text-center';
          return (
            <span key={n.id} className={cn('absolute whitespace-nowrap text-white/70', lado)} style={{ left: `${p}%` }}>
              <b className={cn('block font-semibold', n.batido && 'text-emerald-300')} style={n.batido ? undefined : { color: corDoNivel(indiceDe(n.id), true) }}>
                {n.batido ? '✓ ' : ''}{n.nome}
              </b>
              <span className="num">{curto(n.alvo)}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

// O prêmio da equipe da meta (spec 2026-11-29-premio-da-equipe, seção 4): um
// cartão por nível que tem prêmio (batido, "vale este, o mais alto" ou quanto
// falta) e, quando algum prêmio paga, como ele se divide agora.
function PremiosDaEquipe({ premios, fmt, nomeDe, alto }) {
  const proximo = premios.niveis.find((n) => !n.batido);
  const algumBatidoSemPagar = premios.niveis.some((n) => n.batido && !n.paga);
  const estado = (n) => {
    if (n.paga) return alto && algumBatidoSemPagar ? '✓ Vale este, o mais alto' : '✓ Batida, vale';
    if (n.batido) return '✓ Batida';
    return n === proximo ? `Faltam ${fmt(n.falta)}` : 'Ainda longe';
  };
  const d = premios.divisao;
  return (
    <div className="mt-6">
      <p className="flex items-center gap-2 text-[12.5px] font-semibold text-white/70">
        <Gift size={16} strokeWidth={1.7} aria-hidden="true" />
        Prêmio da equipe
      </p>
      <ul aria-label="Prêmio da equipe por nível" className="mt-2.5 grid gap-2 sm:grid-cols-3">
        {premios.niveis.map((n) => (
          <li
            key={n.id}
            className={cn(
              'rounded-[14px] border px-3.5 py-3',
              n.paga ? 'border-amber-300/50 bg-amber-300/10' : n.batido ? 'border-emerald-300/40 bg-white/[0.06]' : n === proximo ? 'border-white/30 bg-white/[0.06]' : 'border-white/12 bg-white/[0.04]'
            )}
          >
            <small className="block text-[12px] text-white/65">{n.nome} · {fmt(n.alvo)}</small>
            <b className="num mt-0.5 block font-display text-[18px] font-bold">{fmtBRL(n.premio / 100)}</b>
            <span className={cn('mt-0.5 block text-[12px]', n.paga ? 'font-semibold text-amber-200' : n.batido ? 'text-emerald-300' : 'text-white/70')}>{estado(n)}</span>
          </li>
        ))}
      </ul>
      {d && (
        <div className="mt-4">
          <p className="text-[12.5px] font-semibold text-white/70">
            Como os {fmtBRL(d.total / 100)}{d.niveis.length === 1 ? ` da ${d.niveis[0]}` : ''} se dividem hoje
          </p>
          <ul aria-label="Divisão do prêmio da equipe" className="mt-2.5 flex flex-col gap-2">
            {d.pessoas.map((p) => {
              const pct = p.feitoEquipe > 0 ? p.feito / p.feitoEquipe : 0;
              const nome = nomeDe(p.userId) || 'Fora da equipe';
              return (
                <li key={p.userId} className="grid grid-cols-[28px_minmax(72px,140px)_minmax(0,1fr)_auto] items-center gap-3 text-[13px]">
                  <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-white/15 font-display text-[11px] font-bold">
                    {getKanbanInitials(nome)}
                  </span>
                  <span className="truncate">{nome}</span>
                  <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-white/15">
                    <span className="block h-full rounded-full bg-amber-300" style={{ width: `${Math.min(100, pct * 100)}%` }} />
                  </span>
                  <span className="num whitespace-nowrap text-right">
                    {fmtBRL(p.valor / 100)} <span className="text-white/60">· {Math.round(pct * 100)}%</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

// `premios` é o premiosDaMeta da meta (null sem regra de prêmio), e `alto`, se a
// academia paga só o nível mais alto.
export function MetaPainel({ medida: m, janela: j, planos, nomeDe, niveis, premios = null, alto = true }) {
  const nome = nomeDaMeta(m, planos);
  const cor = corDoAnel(m, niveis, true);
  const contado = useContagem(m.feito);
  const pilula = pilulaDaMeta(m, j);
  const fmt = (v) => valorTexto(m.tipo, v);
  const sub = subtitulo(m, j);
  const indiceDe = (id) => Math.max(0, (niveis || []).findIndex((n) => n.id === id));
  const emNiveis = m.trilha.length > 1;
  const ultimo = m.trilha[m.trilha.length - 1];
  const de = !emNiveis ? `de ${alvoTexto(m)}` : m.proximo ? `Rumo à ${m.proximo.nome}, de ${fmt(m.proximo.alvo)}` : `${ultimo.nome} de ${fmt(ultimo.alvo)}`;

  return (
    <section
      aria-label={`${nome}, ${pctTexto(m.pct)} da meta`}
      className={cn(
        'relative min-w-0 overflow-hidden rounded-[22px] bg-ink-900 bg-[radial-gradient(900px_340px_at_85%_-20%,#22357a_0,transparent_60%)] px-6 py-7 text-white md:px-8',
        m.todosBatidos && 'metas-brilho'
      )}
    >
      <h3 className="font-display text-[20px] font-bold leading-tight">{nome}</h3>
      {sub && <p className="mt-1 text-[13px] text-white/60">{sub}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-6">
        <Anel pct={m.pctProximo} cor={cor} size={110} stroke={12} trilho="stroke-white/15">
          <span className="num font-display text-[22px] font-bold">{pctTexto(m.pctProximo)}</span>
        </Anel>
        <div className="min-w-0">
          <p className="num font-display text-[30px] font-bold leading-none tracking-[-0.02em] sm:text-[34px]">
            <span aria-hidden="true">{fmt(contado)}</span>
            <span className="sr-only">{fmt(m.feito)}</span>
          </p>
          <p className="mt-1.5 text-[14px] text-white/70">{de}</p>
          <span className={cn('mt-3.5 inline-flex min-h-7 items-center rounded-full px-3 py-1 text-[12.5px] font-semibold', TOM_DA_PILULA[pilula.tom])}>
            {m.nivelBatido && <span aria-hidden="true">✓&nbsp;</span>}{pilula.texto}
          </span>
        </div>
      </div>

      {emNiveis && <Trilha m={m} fmt={fmt} indiceDe={indiceDe} />}
      {premios && <PremiosDaEquipe premios={premios} fmt={fmt} nomeDe={nomeDe} alto={alto} />}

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
            niveis={m.trilha}
          />
        </div>
      )}

      {m.pessoas.length > 0 && (
        <div className="mt-6 border-t border-white/15 pt-4">
          <p className="text-[12.5px] font-semibold text-white/60">Por consultor</p>
          <ol className="mt-3 flex flex-col gap-2.5">
            {m.pessoas.map((p) => {
              const nomeDaPessoa = nomeDe(p.userId) || 'Fora da equipe';
              if (emNiveis) return <PessoaNosNiveis key={p.userId} p={p} nome={nomeDaPessoa} tipo={m.tipo} fmt={fmt} indiceDe={indiceDe} />;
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

// Uma pessoa do ranking quando a meta tem níveis: a barra com os níveis da
// parte dela e a etiqueta do nível mais alto que bateu, ou quanto falta.
function PessoaNosNiveis({ p, nome, tipo, fmt, indiceDe }) {
  const ate = (p.trilha[p.trilha.length - 1]?.alvo || 1) * 1.04;
  const pos = (v) => `${Math.min(100, (v / ate) * 100)}%`;
  return (
    <li className="grid grid-cols-[28px_minmax(72px,140px)_minmax(0,1fr)_auto] items-center gap-3 text-[13px]">
      <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-white/15 font-display text-[11px] font-bold">
        {getKanbanInitials(nome)}
      </span>
      <span className="truncate">{nome}</span>
      <span aria-hidden="true" className="relative h-2 rounded-full bg-white/15">
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: pos(p.feito), background: p.nivelBatido ? COR_BATIDA_NO_ESCURO : '#8FB0FF' }} />
        {p.trilha.map((n) => <span key={n.id} className="absolute -top-[3px] h-3.5 w-0.5 bg-white/50" style={{ left: pos(n.alvo) }} />)}
      </span>
      <span className="whitespace-nowrap text-right">
        <span aria-hidden="true">
          {p.nivelBatido ? (
            <span className="inline-flex h-[22px] items-center rounded-full px-2.5 text-[11.5px] font-semibold text-white" style={{ background: `${corDoNivel(indiceDe(p.nivelBatido.id), true)}55` }}>
              ✓ {p.nivelBatido.nome}
            </span>
          ) : p.proximo ? (
            <span className="num text-white/75">{p.falta === 1 ? 'falta' : 'faltam'} {fmt(p.falta)} para a {p.proximo.nome}</span>
          ) : null}
        </span>
        <span className="sr-only">{fmt(p.feito)}. {nivelTexto(p, tipo)}</span>
      </span>
    </li>
  );
}
