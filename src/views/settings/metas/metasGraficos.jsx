// Os desenhos do acompanhamento das Metas da academia (spec 2026-11-29-
// comissao-no-contrato-e-metas, "O acompanhamento" e "Os efeitos visuais"): o
// anel e a curva do mês (o número que sobe contando é o useContagem). Os efeitos são classes do
// index.css (metas-enche, metas-desenha, metas-aparece, metas-pulsa), que o
// bloco do movimento reduzido desliga.
import { useId } from 'react';
import { cn } from '@/lib/utils';

// O anel, cheio até o percentual. O valor final fica no próprio círculo, e a
// animação parte do vazio até ele.
export function Anel({ pct, cor, size = 44, stroke = 6, trilho = 'stroke-border', children, className }) {
  const r = (size - stroke) / 2;
  const cheio = Math.min(100, Math.max(0, (Number(pct) || 0) * 100));
  return (
    <span className={cn('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className={trilho} />
        {cheio > 0 && (
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none" stroke={cor} strokeWidth={stroke} strokeLinecap="round"
            pathLength={100} strokeDasharray="100 100" style={{ strokeDashoffset: 100 - cheio }} className="metas-enche"
          />
        )}
      </svg>
      {children && <span className="absolute inset-0 grid place-items-center">{children}</span>}
    </span>
  );
}

const W = 430;
const H = 190;
const ESQ = 8;
const DIR = 12;
const TOPO = 24;
const BASE = 24;

// A curva do mês, com as cores do tema da Gestão: o acumulado até hoje, a linha da meta, o
// caminho para bater (do zero até a meta no último dia) e, no mês em
// andamento, o tracejado para onde o ritmo leva e o ponto de hoje pulsando.
//   porDia      acumulado por dia, do dia 1 até hoje (ou até o fim do mês)
//   projecao    para onde o ritmo leva no fim do mês, ou null
//   fmt         valor → texto ("R$ 60.000,00")
//   niveis      os níveis da meta ({ nome, alvo }), uma linha tracejada cada;
//               sem eles, só a Meta (spec 2026-11-29-niveis-de-meta, seção 3)
export function CurvaDoMes({ porDia, alvo, diasDoMes, projecao, corrente, rotulo, fmt, niveis }) {
  const id = useId().replace(/:/g, '');
  const hoje = porDia.length;
  const feito = porDia[hoje - 1] || 0;
  const linhas = niveis?.length ? niveis : [{ nome: 'Meta', alvo }];
  const teto = Math.max(alvo, projecao || 0, feito, ...linhas.map((n) => n.alvo)) * 1.08 || 1;
  const X = (d) => ESQ + (d / diasDoMes) * (W - ESQ - DIR);
  const Y = (v) => TOPO + (H - TOPO - BASE) * (1 - v / teto);
  const pontos = [[0, 0], ...porDia.map((v, i) => [i + 1, v])].map(([d, v]) => `${X(d)},${Y(v)}`);
  const area = `M${pontos.join(' L')} L${X(hoje)},${Y(0)} Z`;
  const dias = [...new Set([1, 10, 20, diasDoMes])];
  const descricao = `${rotulo} do mês dia a dia: ${fmt(feito)} até o dia ${hoje}, `
    + (linhas.length > 1 ? linhas.map((n) => `${n.nome} de ${fmt(n.alvo)}`).join(', ') : `meta de ${fmt(alvo)}`)
    + (projecao != null ? `, no ritmo fecha em ${fmt(projecao)}` : '');
  // Com mais de um nível, os rótulos ficam à esquerda, onde a curva ainda está
  // baixa e não há o valor da projeção; o que ficaria colado no de baixo vai
  // para a direita. Só a Meta fica à direita, como sempre.
  const rotulos = linhas.map((n, i) => ({
    ...n,
    esquerda: linhas.length > 1 && !(i > 0 && Math.abs(Y(n.alvo) - Y(linhas[i - 1].alvo)) < 14),
  }));

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={descricao} className="block overflow-visible">
        <defs>
          <linearGradient id={`area${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--assunto)" stopOpacity=".2" />
            <stop offset="1" stopColor="var(--assunto)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {rotulos.map((n) => (
          <g key={n.nome}>
            <line x1={ESQ} x2={W - DIR} y1={Y(n.alvo)} y2={Y(n.alvo)} strokeDasharray="4 4" className="stroke-muted-foreground/50" />
            <text x={n.esquerda ? ESQ : W - DIR} y={Y(n.alvo) - 7} textAnchor={n.esquerda ? 'start' : 'end'} className="fill-muted-foreground text-[13px]">{n.nome} {fmt(n.alvo)}</text>
          </g>
        ))}
        <line x1={X(0)} y1={Y(0)} x2={X(diasDoMes)} y2={Y(alvo)} className="stroke-input" />
        <path d={area} fill={`url(#area${id})`} className="metas-aparece" />
        <polyline points={pontos.join(' ')} pathLength={1} fill="none" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" className="metas-desenha stroke-assunto" />
        {projecao != null && (
          <g className="metas-aparece">
            <line x1={X(hoje)} y1={Y(feito)} x2={X(diasDoMes)} y2={Y(projecao)} strokeWidth={2.5} strokeDasharray="6 5" className="stroke-atencao" />
            <text x={X(diasDoMes)} y={Y(projecao) + 17} textAnchor="end" className="fill-atencao-texto text-[13px] font-semibold">{fmt(projecao)}</text>
          </g>
        )}
        {corrente && (
          <g>
            <circle cx={X(hoje)} cy={Y(feito)} r={6} className="metas-pulsa fill-assunto" />
            <circle cx={X(hoje)} cy={Y(feito)} r={5.5} strokeWidth={3} className="fill-background stroke-assunto" />
          </g>
        )}
        {dias.map((d) => (
          <text key={d} x={X(d)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[13px]">{d}</text>
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted-foreground">
        <span><b className="text-assunto-texto" aria-hidden="true">━</b> feito até {corrente ? 'hoje' : 'o fim do mês'}</span>
        {projecao != null && <span><b className="text-atencao" aria-hidden="true">┅</b> para onde o ritmo leva</span>}
        <span><b className="text-input" aria-hidden="true">━</b> o caminho para bater</span>
      </figcaption>
    </figure>
  );
}
