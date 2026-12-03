// O quadro da semana da Grade de horários (proposta A, mockup
// docs/superpowers/specs/mockups/2026-12-03-grade-de-horarios-a.html): sete
// colunas de dia, uma faixa por modalidade em cada dia e cada aula como um
// bloco na hora dela, na cor da modalidade. Só desenha: quem decide o que
// mostrar, o que fica aceso e o que o clique faz é a tela.
import { cn } from '../../lib/utils.js';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { duracaoDoHorario, estiloDaModalidade, faixaDoQuadro, inicioEmMinutos } from '../../lib/agenda/quadro.js';

const H = 32; // altura de uma hora, em px
const SEM_MODALIDADE = '';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// `grades` já vem com o rascunho no lugar da grade aberta. `editId` acende só
// ela e apaga as outras; `hoverId` faz o mesmo sem a gaveta. `previa` são as
// aulas do "Adicionar vários", tracejadas, na faixa da grade aberta.
export function QuadroSemana({ grades, modalities, editId = null, selId = null, hoverId = null, previa = [], onAula, vazio = false }) {
  const editada = editId ? grades.find((g) => g.id === editId) : null;
  const ids = new Set(modalities.map((m) => m.id));
  const faixaDe = (g) => (ids.has(g.modalidadeId) ? g.modalidadeId : SEM_MODALIDADE);
  const lanes = [...modalities.map((m) => m.id), SEM_MODALIDADE].filter((id) => grades.some((g) => faixaDe(g) === id));
  const todos = [...grades.flatMap((g) => g.horarios || []), ...previa];
  const { de, ate } = faixaDoQuadro(todos);
  const temAula = (dia) => todos.some((x) => Number(x.diaSemana) === dia);
  const colunas = DIAS_DA_SEMANA.map((d) => `minmax(0,${vazio || temAula(d.id) ? '1fr' : '.38fr'})`).join(' ');
  const vagasDoDia = (dia) => grades.filter((g) => g.ativo !== false).reduce((s, g) =>
    s + (g.horarios || []).filter((x) => Number(x.diaSemana) === dia).reduce((t, x) => t + (Number(x.vagas) || 0), 0), 0);
  const pos = (x) => {
    const ini = inicioEmMinutos(x.inicio) ?? de * 60;
    return { top: ((ini - de * 60) / 60) * H + 1, height: Math.max(14, (duracaoDoHorario(x) / 60) * H - 3) };
  };
  const horas = Array.from({ length: ate - de + 1 }, (_, i) => de + i);
  const grade = { gridTemplateColumns: `52px ${colunas}` };

  return (
    <div className="overflow-x-auto overscroll-x-contain">
      <div className="min-w-[640px]">
        <div className="grid border-b border-border pb-2.5" style={grade}>
          <span />
          {DIAS_DA_SEMANA.map((d) => {
            const v = vagasDoDia(d.id);
            return (
              <div key={d.id} className="px-1 text-center">
                <b className={cn('block font-display text-[14px] font-bold', !vazio && !temAula(d.id) && 'font-semibold text-muted-foreground')}>{d.curto}</b>
                <span className="num text-[12px] text-muted-foreground">{v ? plural(v, 'vaga', 'vagas') : (vazio ? '' : '–')}</span>
              </div>
            );
          })}
        </div>
        <div
          className="relative mt-2 grid"
          style={{
            ...grade,
            height: (ate - de) * H + 8,
            backgroundImage: `repeating-linear-gradient(to bottom, var(--color-border) 0 1px, transparent 1px ${H}px)`,
          }}
        >
          <div className="relative" aria-hidden="true">
            {horas.map((hr) => (
              <span key={hr} className="num absolute right-2.5 -translate-y-1/2 font-display text-[11.5px] font-medium text-muted-foreground" style={{ top: (hr - de) * H }}>
                {`${String(hr).padStart(2, '0')}:00`}
              </span>
            ))}
          </div>
          {DIAS_DA_SEMANA.map((d) => (
            <div key={d.id} className="flex gap-[3px] border-l border-border px-[3px]">
              {lanes.map((lane) => (
                <div key={lane || 'sem'} className="relative min-w-0 flex-1" style={estiloDaModalidade(lane, modalities)}>
                  {grades.filter((g) => faixaDe(g) === lane).flatMap((g) => (g.horarios || [])
                    .filter((x) => Number(x.diaSemana) === d.id)
                    .map((x) => {
                      const inativa = g.ativo === false;
                      const apagada = (editId && g.id !== editId) || (!editId && hoverId && g.id !== hoverId);
                      const vagas = Number(x.vagas) || 0;
                      return (
                        <button
                          key={`${g.id}-${x.id}`}
                          type="button"
                          disabled={Boolean(editId) && g.id !== editId}
                          // Com a gaveta aberta, o caminho do teclado é a lista de horários dela.
                          tabIndex={editId ? -1 : undefined}
                          aria-pressed={editId === g.id ? selId === x.id : undefined}
                          aria-label={`${g.name || 'Grade nova'}, ${d.nome.toLowerCase()} ${x.inicio}, ${plural(vagas, 'vaga', 'vagas')}`}
                          onClick={() => onAula?.(g, x)}
                          className={cn(
                            'absolute inset-x-0 flex items-center justify-between gap-1 overflow-hidden whitespace-nowrap rounded-[7px] px-1.5 font-display text-[11.5px] font-semibold',
                            'outline-none focus-visible:anel-foco motion-safe:transition-opacity hover:brightness-95 disabled:cursor-default',
                            inativa
                              ? 'bg-[repeating-linear-gradient(135deg,var(--mbg)_0_5px,transparent_5px_10px)] text-muted-foreground'
                              : cn('text-[var(--mt)] dark:text-[var(--mtd)]', vagas >= 8 ? 'bg-[var(--mbg2)]' : 'bg-[var(--mbg)]'),
                            apagada && 'opacity-20',
                            editId === g.id && selId === x.id && 'ring-2 ring-foreground'
                          )}
                          style={pos(x)}
                        >
                          <span className="num">{x.inicio}</span>
                          <i className="num font-medium not-italic opacity-85">{vagas}</i>
                        </button>
                      );
                    }))}
                  {editada && faixaDe(editada) === lane && previa.filter((x) => Number(x.diaSemana) === d.id).map((x, i) => (
                    <span
                      key={`p${i}`}
                      aria-hidden="true"
                      className="absolute inset-x-0 flex items-center justify-between gap-1 overflow-hidden whitespace-nowrap rounded-[7px] bg-card px-1.5 font-display text-[11.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]"
                      style={{ ...pos(x), outline: '1.5px dashed var(--m)', outlineOffset: '-1.5px' }}
                    >
                      <span className="num">{x.inicio}</span>
                      <i className="num font-medium not-italic">{x.vagas}</i>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
        {!vazio && (
          <div className="ml-[52px] mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-muted-foreground">
            <span>Cada bloco é uma aula. O número é quantas vagas ela tem.</span>
            <span className="inline-flex items-center gap-1.5" style={estiloDaModalidade(lanes[0], modalities)}>
              <i className="h-3 w-[18px] rounded bg-[var(--mbg2)]" />Aula com 8 vagas ou mais
            </span>
            <span className="inline-flex items-center gap-1.5" style={estiloDaModalidade(lanes[0], modalities)}>
              <i className="h-3 w-[18px] rounded bg-[repeating-linear-gradient(135deg,var(--mbg)_0_3px,transparent_3px_6px)]" />Grade inativa, fora da agenda
            </span>
            {editId && (
              <span className="inline-flex items-center gap-1.5" style={estiloDaModalidade(editada?.modalidadeId, modalities)}>
                <i className="h-3 w-[18px] rounded bg-card" style={{ outline: '1.5px dashed var(--m)', outlineOffset: '-1.5px' }} />Aula nova, ainda não salva
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
