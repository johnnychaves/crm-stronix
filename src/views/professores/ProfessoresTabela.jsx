import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { hrefFor } from '../../lib/routes.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { CAIXA, FOCO, NOTA } from '../financeiro/aparencia.js';
import { Foto } from '../financeiro/pecas.jsx';
import { valorTexto } from './criterios.js';

// A lista Carreira no visual novo da STRONIX Gestão: uma linha por pessoa, e a
// linha inteira é o link do perfil. O nome do link diz tudo o que a linha
// mostra. A lista quebra pela largura dela (@container), não pela da janela.
const COLUNAS = '@4xl:grid-cols-[minmax(220px,1.4fr)_minmax(150px,0.8fr)_minmax(180px,1fr)_minmax(190px,1fr)_20px]';

// O ponto de cada número na linha: verde na meta, amarelo abaixo, cinza sem
// dados, tracejado sem meta. A legenda e o texto ao lado dizem o mesmo.
const PONTO = {
  ok: ['tranquilo', 'bg-assunto'],
  baixo: ['atencao', 'bg-assunto'],
  sem: ['neutro', 'bg-foreground/20'],
  semMeta: ['neutro', 'border border-dashed border-foreground/45'],
};
const Ponto = ({ estado }) => <i aria-hidden="true" data-assunto={PONTO[estado][0]} className={cn('block size-2.5 rounded-full', PONTO[estado][1])} />;

// `nome` é o nome do nível na trilha (null é "Sem nível"); `desde` (dd/mm/aaaa)
// entra no perfil: "Júnior desde 01/12/2026".
export function SeloDoNivel({ nome, desde = null }) {
  return (
    <span
      data-assunto={nome ? 'laranja' : 'neutro'}
      className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap tabular-nums', nome ? 'bg-tinta-forte text-assunto-texto' : 'bg-foreground/[.08] text-muted-foreground')}
    >
      {nome ?? 'Sem nível'}
      {nome && desde && ` desde ${desde}`}
    </span>
  );
}

const resumoDasMetas = ({ placar }) => {
  if (!placar.nivel) return 'Sem nível';
  if (!placar.comMeta) return 'Sem metas definidas';
  return `${placar.naMeta} de ${placar.comMeta} na meta do ${placar.nivel.nome}`;
};

function rotuloDaLinha(linha) {
  const { prof, trilha, placar, tempo } = linha;
  const numeros = placar.itens.map((i) => `${i.nome} ${valorTexto(i.id, i.valor, { vendasEm: trilha?.ajustes?.vendasEm }) ?? 'sem dados'}`).join(', ');
  return [
    prof.nome || linha.semNome || 'Sem nome',
    trilha ? `trilha ${trilha.nome}` : 'sem trilha',
    placar.nivel ? placar.nivel.nome : 'sem nível',
    tempo ? (tempo.falta ?? tempo.texto) : null,
    resumoDasMetas(linha),
    numeros,
    'Abrir perfil',
  ].filter(Boolean).join('. ');
}

function Tempo({ tempo }) {
  if (!tempo) return <span className={NOTA}>Sem data do nível</span>;
  return (
    <span className="flex min-w-0 flex-col">
      <span className="text-[14px] leading-5">{tempo.texto}</span>
      {tempo.falta && <span className="text-[13px] leading-[18px] text-muted-foreground">{tempo.falta}</span>}
      {tempo.pct != null && (
        <span aria-hidden="true" data-assunto={tempo.pct >= 100 ? 'tranquilo' : 'laranja'} className="mt-1.5 h-1 w-full max-w-[150px] overflow-hidden rounded-full bg-foreground/10">
          <i className="block h-full rounded-full bg-assunto" style={{ width: `${Math.min(100, tempo.pct)}%` }} />
        </span>
      )}
    </span>
  );
}

export function ProfessoresTabela({ linhas, tenantId }) {
  return (
    <ul data-assunto="neutro" className={cn(CAIXA, 'overflow-hidden px-2 py-1.5')}>
      {linhas.map((linha) => {
        const { prof, trilha, placar, tempo, desde } = linha;
        return (
          <li key={linha.href ?? prof.id} className="border-b border-border last:border-b-0">
            <AppLink
              to={linha.href ?? hrefFor(tenantId, 'professorPerfil', { profId: prof.id })}
              aria-label={rotuloDaLinha(linha)}
              className={cn('group grid grid-cols-1 items-center gap-x-5 gap-y-3 rounded-2xl px-3 py-3.5 text-[15px] transition-colors hover:bg-foreground/[.04] focus-visible:ring-inset motion-reduce:transition-none @lg:grid-cols-2', FOCO, COLUNAS)}
            >
              <span className="flex min-w-0 items-center gap-3 @lg:col-span-2 @4xl:col-span-1">
                <span aria-hidden="true"><Foto lead={{ photoUrl: prof.photoUrl || null }} nome={prof.nome} className="size-11" /></span>
                <span className="min-w-0">
                  <b className="block truncate font-semibold">{prof.nome || linha.semNome || 'Sem nome'}</b>
                  <span className="block truncate text-[14px] leading-5 text-muted-foreground">{trilha ? trilha.nome : 'Sem trilha'}</span>
                </span>
                <ChevronRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-muted-foreground/60 @4xl:hidden" />
              </span>
              <span className="flex min-w-0 flex-col items-start gap-1">
                <SeloDoNivel nome={placar.nivel?.nome ?? null} />
                {desde && <span className="text-[13px] leading-[18px] text-muted-foreground tabular-nums">desde {desde}</span>}
                {!trilha && <span className="text-[13px] font-medium text-marca-texto">Definir trilha e nível</span>}
              </span>
              <Tempo tempo={tempo} />
              <span className="flex min-w-0 flex-col gap-1.5">
                <span className="text-[14px] leading-5">{resumoDasMetas(linha)}</span>
                <span className="flex gap-1.5">{placar.itens.map((i) => <Ponto key={i.id} estado={i.estado} />)}</span>
              </span>
              <ChevronRight aria-hidden="true" className="hidden size-4 text-muted-foreground/60 @4xl:block" />
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}

export function LegendaDosEstados() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 px-1 text-[13px] text-muted-foreground">
      {[['ok', 'Na meta'], ['baixo', 'Abaixo da meta'], ['sem', 'Sem dados no período'], ['semMeta', 'Sem meta definida']].map(([k, t]) => (
        <span key={k} className="inline-flex items-center gap-2"><Ponto estado={k} />{t}</span>
      ))}
    </div>
  );
}
