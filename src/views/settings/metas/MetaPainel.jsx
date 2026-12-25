// O painel escuro da meta escolhida (proposta B do mockup
// 2026-11-29-metas-da-academia-v2): o anel grande, o número que sobe contando,
// a pílula do ritmo, o ranking dos consultores da divisão, os níveis, a curva
// do mês (faturamento e receita) e o prêmio da equipe. A ordem é a do layout de
// 30/11/2026 (opção B): o que o gestor consulta todo dia, o ranking, vem logo
// abaixo do número, e o prêmio, que é assunto de comissão, fica por último.
// Quem troca de meta remonta o painel pela key, e os efeitos rodam de novo. A
// meta batida ganha o anel verde e o reflexo.
// Com mais de um nível (spec 2026-11-29-niveis-de-meta, seção 3): o anel mede o
// caminho até o próximo nível, a trilha marca os níveis com um ✓ nos batidos,
// a curva ganha uma linha por nível e o ranking mostra a barra com os níveis da
// parte de cada um e a etiqueta do nível que ele bateu.
import { Gift, Pencil } from 'lucide-react';
import { MarcaDoFit } from '../../../components/financeiro/MarcaDoFit.jsx';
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

// A trilha dos níveis: a escala vai de zero até um pouco depois do último nível,
// a mesma do que o anel mede, e a barra não contradiz o anel. Cada marca leva a
// cor do nível, e os nomes e valores ficam numa grade embaixo, uma coluna por
// nível: rótulo posicionado na barra se sobrepunha quando dois níveis ficavam
// perto (Supermeta e Hipermeta).
function Trilha({ m, fmt, indiceDe }) {
  const fim = m.trilha[m.trilha.length - 1].alvo * 1.06;
  const pos = (v) => `${Math.max(0, Math.min(100, (v / fim) * 100))}%`;
  // Na trilha o dinheiro vai sem centavos, para os valores caberem lado a lado.
  const curto = (v) => (ehDinheiro(m.tipo) ? fmtMoney(v / 100) : fmt(v));
  const descricao = `${fmt(m.feito)} feito. ${m.trilha.map((n) => `${n.nome} de ${fmt(n.alvo)}${n.batido ? ' batida' : ''}`).join(', ')}.`;
  const corDe = (n) => (n.batido ? '#6EE7B7' : corDoNivel(indiceDe(n.id), true));
  return (
    <div role="img" aria-label={descricao}>
      <div className="relative h-3 rounded-full bg-white/15">
        <div className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,#34D399,#8FB0FF)]" style={{ width: pos(m.feito) }} />
        {m.trilha.map((n) => <span key={n.id} className="absolute -top-1.5 h-6 w-0.5 rounded-full" style={{ left: pos(n.alvo), background: corDe(n) }} />)}
      </div>
      <div className="mt-3 grid gap-3 text-[12.5px]" style={{ gridTemplateColumns: `repeat(${m.trilha.length}, minmax(0, 1fr))` }}>
        {m.trilha.map((n) => (
          <span key={n.id} className="min-w-0 text-white/70">
            <b className="block font-semibold" style={{ color: corDe(n) }}>{n.batido ? '✓ ' : ''}{n.nome}</b>
            <span className="num">{curto(n.alvo)}</span>
          </span>
        ))}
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
    <Secao titulo="Prêmio da equipe" icone={<Gift size={16} strokeWidth={1.7} aria-hidden="true" />}>
      <ul aria-label="Prêmio da equipe por nível" className="flex flex-col gap-1.5">
        {premios.niveis.map((n) => (
          <li
            key={n.id}
            className={cn(
              'flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-xl border px-3.5 py-2.5 text-[13px]',
              n.paga ? 'border-amber-300/50 bg-amber-300/10' : n.batido ? 'border-emerald-300/40 bg-white/[0.06]' : n === proximo ? 'border-white/30 bg-white/[0.06]' : 'border-white/12 bg-white/[0.04]'
            )}
          >
            <small className="text-[13px] text-white/75">{n.nome} · {fmt(n.alvo)}</small>
            <span className="num">
              <b className="font-display text-[15px] font-bold">{fmtBRL(n.premio / 100)}</b>
              <span className={cn('ml-2.5 text-[12px]', n.paga ? 'font-semibold text-amber-200' : n.batido ? 'text-emerald-300' : 'text-white/70')}>{estado(n)}</span>
            </span>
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
    </Secao>
  );
}

// Um bloco do painel: o título pequeno e uma régua em cima. Todos os blocos
// depois do número têm o mesmo desenho.
function Secao({ titulo, icone, children }) {
  return (
    <div className="mt-6 border-t border-white/15 pt-4">
      <h4 className="mb-3 flex items-center gap-2 text-[12.5px] font-semibold text-white/65">{icone}{titulo}</h4>
      {children}
    </div>
  );
}

// `premios` é o premiosDaMeta da meta (null sem regra de prêmio), e `alto`, se a
// academia paga só o nível mais alto.
export function MetaPainel({ medida: m, janela: j, planos, nomeDe, niveis, premios = null, alto = true, onEditar = null }) {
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
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[20px] font-bold leading-tight">{nome}</h3>
          {sub && <p className="mt-1 text-[13px] text-white/60">{sub}</p>}
        </div>
        {onEditar && (
          <button
            type="button"
            onClick={onEditar}
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-[10px] border border-white/20 bg-white/10 px-3 text-[12.5px] font-semibold text-white outline-none transition hover:bg-white/15 focus-visible:anel-foco"
          >
            <Pencil size={13} aria-hidden="true" />
            Editar meta<span className="sr-only"> {nome}</span>
          </button>
        )}
      </div>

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

      {m.pessoas.length > 0 && (
        <Secao titulo="Por consultor">
          <ol className="flex flex-col gap-2.5">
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
          {m.fit > 0 && (
            <div className="mt-4 grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-white/[0.08] px-3.5 py-3 text-[13px]">
              <MarcaDoFit className="h-6" />
              <span className="min-w-0">
                <b className="block text-[13.5px] font-semibold">STRONIX Fit</b>
                <span className="text-white/70">Conta só para a academia, em nenhum consultor</span>
              </span>
              <b className="num whitespace-nowrap font-display text-[16px] font-bold">{fmt(m.fit)}</b>
            </div>
          )}
        </Secao>
      )}

      {emNiveis && (
        <Secao titulo="Níveis">
          <Trilha m={m} fmt={fmt} indiceDe={indiceDe} />
        </Secao>
      )}

      {m.porDia && m.porDia.length > 0 && (
        <Secao titulo={`${nome} do mês, dia a dia`}>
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
        </Secao>
      )}

      {premios && <PremiosDaEquipe premios={premios} fmt={fmt} nomeDe={nomeDe} alto={alto} />}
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
