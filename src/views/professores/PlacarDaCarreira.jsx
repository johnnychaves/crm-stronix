import { CalendarCheck2, CircleDollarSign, Gauge, RefreshCw, Star, UserPlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { posicaoNaRegua as posicao, rotulosDaRegua } from '../../lib/carreira/regua.js';
import { Parte, Quadro } from '../dashboard/gestao/pecas.jsx';
import { NOTA, TITULO } from '../financeiro/aparencia.js';
import { Vazio } from '../financeiro/pecas.jsx';
import { estadoTexto, metaTexto, proximaTexto, valorTexto } from './criterios.js';
import { PeriodoControl } from './pecas.jsx';
import { desenhoDe } from './placarDesenho.js';

// O placar do perfil: um quadro por número ligado na trilha, com o resultado,
// se está na meta do nível e a régua. O toque abre a gaveta com a régua
// inteira, a meta do próximo nível e de onde sai a conta.
const COLUNAS = { 1: '', 2: '@2xl:grid-cols-2', 3: '@2xl:grid-cols-3', 4: '@2xl:grid-cols-2 @4xl:grid-cols-4' };
const ICONES = {
  renovacao: RefreshCw, conversao: UserPlus, nps: Star, aderencia: CalendarCheck2,
  vendas: CircleDollarSign, consultorConversao: UserPlus, consultorRenovacao: RefreshCw, metaDiaria: CalendarCheck2,
};

// A altura de um rótulo de duas linhas, quando ele desce para não cobrir outro.
const LINHA_PX = 34;

const TRACO = {
  atual: 'ml-[-1.5px] w-[3px] rounded-[1px] bg-assunto',
  proxima: 'ml-[-1px] w-0 border-l-2 border-dashed border-foreground/60',
  ref: 'ml-[-1px] w-0.5 rounded-[1px] bg-foreground/30',
};
const corDoPonto = (estado) => (estado === 'ok' ? 'bg-tranquilo' : 'bg-foreground');

// marcas: { v, texto, rotulo, tipo: 'atual' | 'proxima' | 'ref' }.
function Regua({ lo, hi, rotulo, marcas = [], ponto = null, estado, pontas = null }) {
  const vazia = ponto == null;
  const desenho = rotulosDaRegua({ marcas, lo, hi, pontas });
  return (
    <div role="img" aria-label={rotulo} className="relative mt-6" style={{ height: 62 + (desenho.linhas - 1) * LINHA_PX }}>
      <div className={cn('absolute inset-x-0 top-[14px] h-1.5 rounded-full', vazia ? 'border border-dashed border-foreground/25' : 'bg-foreground/[.09]')} />
      {marcas.map((m) => <div key={`${m.tipo}-${m.texto}`} className={cn('absolute top-[8px] h-[18px]', TRACO[m.tipo])} style={{ left: `${posicao(m.v, lo, hi)}%` }} />)}
      {desenho.rotulos.map((m) => (
        <div
          key={`rotulo-${m.tipo}-${m.texto}`}
          className={cn('absolute -translate-x-1/2 text-center text-[13px] leading-4 whitespace-nowrap', m.tipo === 'atual' ? 'font-semibold text-assunto-texto' : 'text-muted-foreground')}
          style={{ left: `${m.pos}%`, top: 31 + m.linha * LINHA_PX }}
        >
          {m.texto}<br />{m.rotulo}
        </div>
      ))}
      {!vazia && <div className={cn('absolute top-[8px] ml-[-9px] size-[18px] rounded-full border-[3px] border-background', corDoPonto(estado))} style={{ left: `${posicao(ponto, lo, hi)}%` }} />}
      {desenho.pontas?.[0] && <div className="absolute top-[31px] left-0 text-[13px] text-muted-foreground">{desenho.pontas[0]}</div>}
      {desenho.pontas?.[1] && <div className="absolute top-[31px] right-0 text-[13px] text-muted-foreground">{desenho.pontas[1]}</div>}
    </div>
  );
}

// A régua do quadro: só a linha, a meta de agora e o resultado.
function MiniRegua({ d, item }) {
  const atual = d.marcas.find((m) => m.tipo === 'atual');
  return (
    <div aria-hidden="true" className="relative mt-4 h-4">
      <div className={cn('absolute inset-x-0 top-[5px] h-1.5 rounded-full', item.valor == null ? 'border border-dashed border-foreground/25' : 'bg-foreground/[.09]')} />
      {item.valor != null && <div className={cn('absolute top-[5px] left-0 h-1.5 rounded-full', item.estado === 'ok' ? 'bg-tranquilo' : 'bg-foreground/45')} style={{ width: `${posicao(item.valor, d.lo, d.hi)}%` }} />}
      {atual && <div className={cn('absolute top-0 h-4', TRACO.atual)} style={{ left: `${posicao(atual.v, d.lo, d.hi)}%` }} />}
    </div>
  );
}

const corDoEstado = (estado) => (estado === 'ok' ? 'font-medium text-tranquilo-texto' : estado === 'baixo' ? 'font-medium text-atencao-texto' : 'text-muted-foreground');

// O que a gaveta do número diz.
export function DetalheDoNumero({ item, nivel, proximo, detalhes }) {
  const d = desenhoDe(item, nivel, proximo, detalhes);
  const opts = { vendasEm: detalhes.vendasEm };
  const valor = valorTexto(item.id, item.valor, opts);
  const estado = estadoTexto(item, nivel);
  const prox = proximaTexto(item, proximo, opts);
  return (
    <Parte titulo={item.nome}>
      {valor != null && <p className="text-[40px] leading-[1.1] font-semibold tracking-tight tabular-nums">{valor}</p>}
      {d.linha && <p className={valor != null ? NOTA : 'text-[20px] leading-7 font-semibold tracking-tight'}>{d.linha}</p>}
      {estado && <p className={cn('mt-1 text-[15px]', corDoEstado(item.estado))}>{estado}</p>}
      <Regua
        lo={d.lo} hi={d.hi} marcas={d.marcas} ponto={item.valor} estado={item.estado} pontas={d.pontas}
        rotulo={`${valor ?? 'Sem resultado'}. ${item.meta == null ? 'Sem meta' : `Meta ${metaTexto(item.id, item.meta, item.academia, opts)}`}.${prox ? ` ${prox}.` : ''}`}
      />
      <div aria-hidden="true" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-muted-foreground">
        <span className="inline-flex items-center gap-2"><i className="block h-3.5 w-[3px] rounded-[1px] bg-assunto" />Meta do nível atual</span>
        {proximo && <span className="inline-flex items-center gap-2"><i className="block h-3.5 w-0 border-l-2 border-dashed border-foreground/60" />Meta do {proximo.nome}</span>}
        <span className="inline-flex items-center gap-2"><i className={cn('block size-3 rounded-full', corDoPonto(item.estado))} />Resultado</span>
      </div>
      {prox && <p className="mt-6 text-[15px] font-medium">{prox}</p>}
      <p className={cn('mt-2', NOTA)}>{d.rodape}</p>
    </Parte>
  );
}

function QuadroDoNumero({ item, nivel, proximo, detalhes }) {
  const d = desenhoDe(item, nivel, proximo, detalhes);
  const valor = valorTexto(item.id, item.valor, { vendasEm: detalhes.vendasEm });
  return (
    <Quadro
      titulo={item.nome} icone={ICONES[item.id] ?? Gauge}
      className="[&>div:first-child]:min-h-10"
      detalhe={<DetalheDoNumero item={item} nivel={nivel} proximo={proximo} detalhes={detalhes} />}
    >
      {valor != null
        ? <p className="mt-3 text-[30px] leading-9 font-semibold tracking-tight tabular-nums">{valor}</p>
        : <p className="mt-3 text-[17px] leading-9 font-medium text-muted-foreground">{d.linha}</p>}
      <p className={cn('text-[14px] leading-5', corDoEstado(item.estado))}>{estadoTexto(item, nivel)}</p>
      <div className="mt-auto"><MiniRegua d={d} item={item} /></div>
    </Quadro>
  );
}

export function PlacarDaCarreira({ titulo, trilha, periodo, agora, onChave, placar, detalhes }) {
  const { nivel, proximo, itens } = placar;
  return (
    <section aria-label="Números do plano de carreira" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className={TITULO}>{titulo}</h2>
          <p className={NOTA}>Trilha {trilha.nome}{nivel ? `, ${nivel.nome}` : ', sem nível'}</p>
        </div>
        <PeriodoControl trilha={trilha} periodo={periodo} agora={agora} onChave={onChave} />
      </div>
      {itens.length === 0 ? <Vazio titulo="Nenhum número ligado nesta trilha." /> : (
        <div className={cn('grid grid-cols-1 gap-3', COLUNAS[Math.min(4, itens.length)])}>
          {itens.map((item) => <QuadroDoNumero key={item.id} item={item} nivel={nivel} proximo={proximo} detalhes={detalhes} />)}
        </div>
      )}
    </section>
  );
}
