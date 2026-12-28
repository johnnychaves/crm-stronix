// A curva de venda acumulada do Gerencial no visual novo da STRONIX Gestão: o
// mês em linha cheia e o comparado em tracejado cinza. As contas são as da
// SalesCurve do Stronilead (contasDaCurva).
import { contasDaCurva } from '../../../lib/gerencial/curva.js';
import { fmtMoneyShort } from '../../../lib/format.js';

const W = 590;
const H = 222;
const L = 44;
const R = 576;
const TOPO = 26;
const BASE = 192;

export function CurvaDaVenda({ days, cur, prev, prevAtCut = null, cutDay, curName, prevName }) {
  const { curVals, prevVals, prevAt, top, lastCur, lastPrev, dayTicks, closed, summary } = contasDaCurva({ days, cur, prev, prevAtCut, cutDay, curName, prevName });
  const x = (d) => L + ((d - 1) / Math.max(1, days - 1)) * (R - L);
  const y = (v) => BASE - (v / top) * (BASE - TOPO);
  const linha = (vals) => vals
    .map((v, i) => (v == null ? null : `${i === 0 || vals[i - 1] == null ? 'M' : 'L'}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`))
    .filter(Boolean).join(' ');
  const noFim = cutDay > days * 0.7;
  const ancora = noFim ? 'end' : 'start';
  const passo = noFim ? -12 : 12;
  const temAntes = prev && lastPrev != null;
  // O rótulo do mês que está mais alto fica em cima, e o do outro, embaixo.
  const acima = !temAntes || lastCur >= lastPrev;
  return (
    <figure data-assunto="ciano" className="min-w-0">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={summary} className="block overflow-visible">
        {[0, top / 2, top].map((v) => (
          <g key={v}>
            <line x1={L} x2={R} y1={y(v)} y2={y(v)} className="stroke-foreground/10" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground text-[13px]">{v === 0 ? '0' : `${v / 1000}k`}</text>
          </g>
        ))}
        {dayTicks.map((d) => <text key={d} x={x(d)} y={214} textAnchor="middle" className="fill-muted-foreground text-[13px]">{d}</text>)}
        {prev && <path d={linha(prevVals)} fill="none" strokeWidth="2" strokeDasharray="5 5" className="stroke-(--neutro)" />}
        <path d={`${linha(curVals)} L${x(cutDay).toFixed(1)} ${y(0)} L${x(1).toFixed(1)} ${y(0)} Z`} className="fill-assunto/10" />
        <path d={linha(curVals)} fill="none" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" className="stroke-assunto" />
        {!closed && <line x1={x(cutDay)} x2={x(cutDay)} y1={14} y2={BASE} className="stroke-foreground/15" />}
        {temAntes && <circle cx={x(prevAt + 1)} cy={y(lastPrev)} r="4.5" strokeWidth="2" className="fill-(--neutro) stroke-background" />}
        <circle cx={x(cutDay)} cy={y(lastCur)} r="5.5" strokeWidth="2" className="fill-assunto stroke-background" />
        <text x={x(cutDay) + passo} y={y(lastCur) + (acima ? -9 : 20)} textAnchor={ancora} className="fill-foreground text-[14px] font-semibold">{fmtMoneyShort(lastCur)}</text>
        {temAntes && (
          <text x={x(prevAt + 1) + passo} y={y(lastPrev) + (acima ? 20 : -9)} textAnchor={ancora} className="fill-muted-foreground text-[13px]">{`${fmtMoneyShort(lastPrev)} em ${prevName}`}</text>
        )}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 text-[13px] leading-[18px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="w-4 border-t-[3px] border-assunto" />{curName}</span>
        {prev && <span className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="w-4 border-t-2 border-dashed border-(--neutro)" />{prevName}</span>}
      </figcaption>
    </figure>
  );
}
