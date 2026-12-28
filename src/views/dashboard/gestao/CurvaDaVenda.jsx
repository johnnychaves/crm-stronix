// A curva de venda acumulada do Gerencial no visual novo da STRONIX Gestão: o
// mês em linha cheia e o comparado em tracejado cinza. As contas são as da
// SalesCurve do Stronilead (contasDaCurva).
import { contasDaCurva } from '../../../lib/gerencial/curva.js';
import { fmtMoneyShort } from '../../../lib/format.js';
import { TEXTO_DO_DESENHO } from './pecas.jsx';

// Na tela o desenho é mais largo e baixo do que na gaveta.
const L = 48;
const TOPO = 14;

export function CurvaDaVenda({ days, cur, prev, prevAtCut = null, cutDay, curName, prevName, soDesenho = false }) {
  const { curVals, prevVals, prevAt, top, lastCur, lastPrev, dayTicks, closed, summary } = contasDaCurva({ days, cur, prev, prevAtCut, cutDay, curName, prevName });
  const W = soDesenho ? 720 : 590;
  const R = W - 14;
  const BASE = soDesenho ? 158 : 192;
  const x = (d) => L + ((d - 1) / Math.max(1, days - 1)) * (R - L);
  const y = (v) => BASE - (v / top) * (BASE - TOPO);
  const linha = (vals) => vals
    .map((v, i) => (v == null ? null : `${i === 0 || vals[i - 1] == null ? 'M' : 'L'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`))
    .filter(Boolean).join(' ');
  const temAntes = prev && lastPrev != null;
  return (
    <figure data-assunto="ciano" className="min-w-0">
      <svg viewBox={`0 0 ${W} ${BASE + 28}`} width="100%" role="img" aria-label={summary} className="block overflow-visible">
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={L} x2={R} y1={y(v)} y2={y(v)} className="stroke-foreground/10" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className={`fill-muted-foreground ${TEXTO_DO_DESENHO}`}>{v === 0 ? '0' : `${v / 1000}k`}</text>
          </g>
        ))}
        {dayTicks.map((d) => <text key={d} x={x(d)} y={BASE + 22} textAnchor="middle" className={`fill-muted-foreground ${TEXTO_DO_DESENHO}`}>{d}</text>)}
        {prev && <path d={linha(prevVals)} fill="none" strokeWidth="2" strokeDasharray="5 5" className="stroke-(--neutro)" />}
        <path d={`${linha(curVals)} L${x(cutDay).toFixed(1)} ${y(0)} L${x(1).toFixed(1)} ${y(0)} Z`} className="fill-assunto/10" />
        <path d={linha(curVals)} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-assunto" />
        {!closed && <line x1={x(cutDay)} x2={x(cutDay)} y1={TOPO} y2={BASE} className="stroke-foreground/15" />}
        {temAntes && <circle cx={x(prevAt + 1)} cy={y(lastPrev)} r="4.5" strokeWidth="2" className="fill-(--neutro) stroke-background" />}
        <circle cx={x(cutDay)} cy={y(lastCur)} r="5.5" strokeWidth="2" className="fill-assunto stroke-background" />
      </svg>
      {!soDesenho && <figcaption className="mt-1 flex flex-wrap gap-x-4 text-[13px] leading-[18px] text-muted-foreground tabular-nums">
        <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="w-4 border-t-[3px] border-assunto" />{`${fmtMoneyShort(lastCur)} em ${curName}`}</span>
        {temAntes && <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="w-4 border-t-2 border-dashed border-(--neutro)" />{`${fmtMoneyShort(lastPrev)} em ${prevName}`}</span>}
      </figcaption>}
    </figure>
  );
}
