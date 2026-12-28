// Os detalhes de uma meta, dentro da gaveta das Metas: o número que sobe
// contando, a barra, a pílula do ritmo, o ranking dos consultores da divisão, os
// níveis, a curva do mês (faturamento e receita) e o prêmio da equipe. O ranking
// vem logo abaixo do número, porque é o que o gestor consulta todo dia, e o
// prêmio, que é assunto de comissão, fica por último. Quem troca de meta remonta
// pela key, e os efeitos rodam de novo.
// Com mais de um nível (spec 2026-11-29-niveis-de-meta, seção 3), a barra mede o
// caminho até o próximo nível, a trilha marca os níveis com um ✓ nos batidos, a
// curva ganha uma linha por nível e o ranking mostra os níveis de cada um.
// As cores saem do tema (gestao.css): verde é batida, amarelo é abaixo do ritmo.
import { MarcaDoFit } from '../../../components/financeiro/MarcaDoFit.jsx';
import { cn } from '@/lib/utils';
import { getKanbanInitials } from '../../../lib/kanban.js';
import { fmtBRL, fmtMoney } from '../../../lib/format.js';
import { alvoTexto, ehDinheiro, nomeDaMeta, valorTexto } from '../../../lib/metas/metas.js';
import { nivelTexto, pilulaDaMeta } from '../../../lib/metas/medir.js';
import { useContagem } from '../../../hooks/useContagem.js';
import { CurvaDoMes } from './metasGraficos.jsx';
import { pctTexto } from './metasVisual.js';

const TOM_DA_PILULA = {
  ok: 'bg-tranquilo/15 dark:bg-foreground/[.12] text-tranquilo-texto',
  baixo: 'bg-atencao/20 dark:bg-foreground/[.12] text-atencao-texto',
  neutro: 'bg-muted text-muted-foreground',
};

// A barra do quanto foi feito. Verde só quando já bateu.
export function Barra({ pct, cheia = false, className }) {
  return (
    <span aria-hidden="true" className={cn('block h-1.5 overflow-hidden rounded-full bg-border', className)}>
      <span className={cn('block h-full rounded-full', cheia ? 'bg-tranquilo' : 'bg-assunto')} style={{ width: `${Math.max(0, Math.min(100, (Number(pct) || 0) * 100))}%` }} />
    </span>
  );
}

function Iniciais({ nome }) {
  return (
    <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-secondary text-[13px] font-semibold">
      {getKanbanInitials(nome)}
    </span>
  );
}

// Uma pessoa do ranking ou da divisão do prêmio: nome e valor numa linha, a
// barra embaixo.
function Pessoa({ nome, valor, children }) {
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-3">
      <Iniciais nome={nome} />
      <span className="min-w-0">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="truncate text-[15px] font-medium">{nome}</span>
          <span className="text-[14px] text-muted-foreground tabular-nums">{valor}</span>
        </span>
        {children}
      </span>
    </li>
  );
}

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
function Trilha({ m, fmt }) {
  const fim = m.trilha[m.trilha.length - 1].alvo * 1.06;
  const pos = (v) => `${Math.max(0, Math.min(100, (v / fim) * 100))}%`;
  // Na trilha o dinheiro vai sem centavos, para os valores caberem lado a lado.
  const curto = (v) => (ehDinheiro(m.tipo) ? fmtMoney(v / 100) : fmt(v));
  const descricao = `${fmt(m.feito)} feito. ${m.trilha.map((n) => `${n.nome} de ${fmt(n.alvo)}${n.batido ? ' batida' : ''}`).join(', ')}.`;
  return (
    <div role="img" aria-label={descricao}>
      <div className="relative h-2.5 rounded-full bg-border">
        <div className="absolute inset-y-0 left-0 rounded-full bg-assunto" style={{ width: pos(m.feito) }} />
        {m.trilha.map((n) => <span key={n.id} className={cn('absolute -top-1.5 h-[22px] w-0.5 rounded-full', n.batido ? 'bg-tranquilo' : 'bg-muted-foreground')} style={{ left: pos(n.alvo) }} />)}
      </div>
      <div className="mt-3 grid gap-3 text-[13px]" style={{ gridTemplateColumns: `repeat(${m.trilha.length}, minmax(0, 1fr))` }}>
        {m.trilha.map((n) => (
          <span key={n.id} className="min-w-0 text-muted-foreground">
            <b className={cn('block font-semibold', n.batido ? 'text-tranquilo-texto' : 'text-foreground')}>{n.batido ? '✓ ' : ''}{n.nome}</b>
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
    <Secao titulo="Prêmio da equipe">
      <ul aria-label="Prêmio da equipe por nível" className="divide-y divide-border">
        {premios.niveis.map((n) => (
          <li
            key={n.id}
            className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5"
          >
            <span className="text-[14px] text-muted-foreground">{n.nome} · {fmt(n.alvo)}</span>
            <span className="num">
              <b className="text-[15px] font-semibold">{fmtBRL(n.premio / 100)}</b>
              <span className={cn('ml-2.5 text-[13px]', n.paga ? 'font-semibold text-tranquilo-texto' : n.batido ? 'text-tranquilo-texto' : 'text-muted-foreground')}>{estado(n)}</span>
            </span>
          </li>
        ))}
      </ul>
      {d && (
        <div className="mt-4">
          <p className="text-[14px] text-muted-foreground">
            Como os {fmtBRL(d.total / 100)}{d.niveis.length === 1 ? ` da ${d.niveis[0]}` : ''} se dividem hoje
          </p>
          <ul aria-label="Divisão do prêmio da equipe" className="mt-3 flex flex-col gap-3.5">
            {d.pessoas.map((p) => {
              const pct = p.feitoEquipe > 0 ? p.feito / p.feitoEquipe : 0;
              const nome = nomeDe(p.userId) || 'Fora da equipe';
              return (
                <Pessoa key={p.userId} nome={nome} valor={<>{fmtBRL(p.valor / 100)} · {Math.round(pct * 100)}%</>}>
                  <Barra pct={pct} className="mt-1.5" />
                </Pessoa>
              );
            })}
          </ul>
        </div>
      )}
    </Secao>
  );
}

function Secao({ titulo, children }) {
  return (
    <div className="mt-8">
      <h4 className="mb-3 text-[17px] font-semibold tracking-[-.01em]">{titulo}</h4>
      {children}
    </div>
  );
}

// `premios` é o premiosDaMeta da meta (null sem regra de prêmio), e `alto`, se a
// academia paga só o nível mais alto.
export function MetaDetalhe({ medida: m, janela: j, planos, nomeDe, premios = null, alto = true }) {
  const nome = nomeDaMeta(m, planos);
  const contado = useContagem(m.feito);
  const pilula = pilulaDaMeta(m, j);
  const fmt = (v) => valorTexto(m.tipo, v);
  const sub = subtitulo(m, j);
  const emNiveis = m.trilha.length > 1;
  const ultimo = m.trilha[m.trilha.length - 1];
  const de = !emNiveis ? `de ${alvoTexto(m)}` : m.proximo ? `Rumo à ${m.proximo.nome}, de ${fmt(m.proximo.alvo)}` : `${ultimo.nome} de ${fmt(ultimo.alvo)}`;

  return (
    <section aria-label={`${nome}, ${pctTexto(m.pct)} da meta`}>
      <p className="mt-2 flex items-baseline justify-between gap-3 text-[34px] font-bold leading-tight tracking-[-.02em] tabular-nums">
        <span aria-hidden="true">{fmt(contado)}</span>
        <span className="sr-only">{fmt(m.feito)}</span>
        <span className="text-[17px] font-semibold tracking-normal text-muted-foreground">{pctTexto(m.pctProximo)}</span>
      </p>
      <p className="text-[15px] text-muted-foreground">{de}</p>
      <Barra pct={m.pctProximo} cheia={m.todosBatidos} className="mt-3 h-2" />
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={cn('inline-flex min-h-7 items-center rounded-full px-3 py-1 text-[13px] font-semibold', TOM_DA_PILULA[pilula.tom])}>
          {m.nivelBatido && <span aria-hidden="true">✓&nbsp;</span>}{pilula.texto}
        </span>
        {sub && <span className="text-[13px] text-muted-foreground">{sub}</span>}
      </p>

      {m.pessoas.length > 0 && (
        <Secao titulo="Por consultor">
          <ol className="flex flex-col gap-3.5">
            {m.pessoas.map((p) => {
              const nomeDaPessoa = nomeDe(p.userId) || 'Fora da equipe';
              if (emNiveis) return <PessoaNosNiveis key={p.userId} p={p} nome={nomeDaPessoa} tipo={m.tipo} fmt={fmt} />;
              const pct = p.alvo > 0 ? p.feito / p.alvo : 0;
              return (
                <Pessoa key={p.userId} nome={nomeDaPessoa} valor={<>{fmt(p.feito)} de {fmt(p.alvo)} · {pctTexto(pct)}</>}>
                  <Barra pct={pct} cheia={pct >= 1} className="mt-1.5" />
                </Pessoa>
              );
            })}
          </ol>
          {m.fit > 0 && (
            <div className="mt-5 grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3">
              <MarcaDoFit className="mx-auto h-6" />
              <span className="min-w-0">
                <b className="block text-[15px] font-medium">STRONIX Fit</b>
                <span className="text-[13px] text-muted-foreground">Conta só para a academia, em nenhum consultor</span>
              </span>
              <span className="whitespace-nowrap text-[15px] font-medium tabular-nums">{fmt(m.fit)}</span>
            </div>
          )}
        </Secao>
      )}

      {emNiveis && (
        <Secao titulo="Níveis">
          <Trilha m={m} fmt={fmt} />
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
// parte dela e o nível mais alto que bateu, ou quanto falta.
function PessoaNosNiveis({ p, nome, tipo, fmt }) {
  const ate = (p.trilha[p.trilha.length - 1]?.alvo || 1) * 1.04;
  const pos = (v) => `${Math.min(100, (v / ate) * 100)}%`;
  const valor = (
    <>
      <span aria-hidden="true">
        {p.nivelBatido
          ? <span className="font-semibold text-tranquilo-texto">✓ {p.nivelBatido.nome}</span>
          : p.proximo ? <>{p.falta === 1 ? 'falta' : 'faltam'} {fmt(p.falta)} para a {p.proximo.nome}</> : null}
      </span>
      <span className="sr-only">{fmt(p.feito)}. {nivelTexto(p, tipo)}</span>
    </>
  );
  return (
    <Pessoa nome={nome} valor={valor}>
      <span aria-hidden="true" className="relative mt-2 block h-1.5 rounded-full bg-border">
        <span className={cn('absolute inset-y-0 left-0 rounded-full', p.nivelBatido ? 'bg-tranquilo' : 'bg-assunto')} style={{ width: pos(p.feito) }} />
        {p.trilha.map((n) => <span key={n.id} className="absolute -top-[3px] h-3 w-0.5 bg-muted-foreground" style={{ left: pos(n.alvo) }} />)}
      </span>
    </Pessoa>
  );
}
