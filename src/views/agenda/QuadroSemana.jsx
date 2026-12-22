// O quadro da semana da Grade de horários (proposta A, mockup
// docs/superpowers/specs/mockups/2026-12-03-grade-de-horarios-a.html): sete
// colunas de dia, uma faixa por modalidade em cada dia e cada aula como um
// bloco na hora dela, na cor da modalidade. Só desenha: quem decide o que
// mostrar, o que fica aceso e o que o clique faz é a tela.
import { cn } from '../../lib/utils.js';
import { DIAS_DA_SEMANA, NOMES_DOS_TIPOS, TIPOS_DE_GRADE, tipoDaGrade } from '../../lib/agenda/grades.js';
import { duracaoDoHorario, estiloDaModalidade, faixaDoQuadro, inicioEmMinutos } from '../../lib/agenda/quadro.js';
import { ALTURA_DA_HORA, horaDoMinuto, minutoDoPonto } from '../../lib/agenda/encaixe.js';

const H = ALTURA_DA_HORA; // altura de uma hora, em px (32)
const SEM_MODALIDADE = '';
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
// As cores dos blocos da Agenda (com infoDaAula): o ocupacaoContraste.test.js
// lê estas linhas e confere 4,5:1 em cada modalidade, no claro e no escuro.
const AULA_LIVRE = 'bg-[var(--mbg)] text-[var(--mt)] dark:text-[var(--mtd)]';
const AULA_CHEIA = 'bg-[var(--mt)] text-white';
const AULA_PASSOU = 'border border-[var(--mbg2)] bg-card text-muted-foreground';
// A cancelada pela academia: listrada, com a hora riscada. No claro, o texto apagado
// sobre a listra fica abaixo de 4,5:1 (3,95 no Funcional): o texto é o da página.
const AULA_CANCELADA = 'border border-border bg-[repeating-linear-gradient(135deg,var(--mbg)_0_6px,transparent_6px_10px)] text-foreground dark:text-muted-foreground';
const DIA_CANCELADO = 'bg-[repeating-linear-gradient(135deg,var(--color-muted)_0_6px,transparent_6px_12px)]';
// As da Grade de horários, conferidas no mesmo teste: menos de 8 vagas e 8 ou mais.
const GRADE_POUCAS = 'bg-[var(--mbg)] text-[var(--mt)] dark:text-[var(--mtd)]';
// No claro, o fundo de 30% da cor deixa o texto da modalidade abaixo de 4,5:1 (3,98 no âmbar): o texto é o da página.
const GRADE_MUITAS = 'bg-[var(--mbg2)] text-foreground dark:text-[var(--mtd)]';

// `grades` já vem com o rascunho no lugar da grade aberta. `editId` acende só
// ela e apaga as outras; `hoverId` faz o mesmo sem a gaveta. `previa` são as
// aulas do "Adicionar vários", tracejadas, na faixa da grade aberta.
// A Agenda passa também `datas` (o dia de cada coluna, AAAA-MM-DD),
// `infoDaAula(g, x, dia)` ({ texto, curto, estado, rotulo, fracao }, com estado livre,
// cheia ou passou), `agora` ({ diaSemana, minutos }, a linha azul) e `chaveSel`
// (o `id` do horário aberto). Sem elas, o quadro é o da Grade de horários.
// `info.estado` pode ser também `cancelada`, e `info.fila` é o selo "+N" da lotada.
// `acaoDoDia(diaSemana)` devolve o botão do cabeçalho do dia, ou null.
// `legenda={false}` tira a legenda da Agenda (a Frequência da ficha usa o quadro
// para o horário fixo e desenha a dela). `info.selecionada` marca a aula como
// escolhida (contorno e aria-pressed), para a escolha de várias de uma vez.
// O encaixe da Agenda (vista "Experimentais e visitas"): `soltar` ({ duracaoMin,
// onSobre(diaSemana, minuto), onSoltar(diaSemana, minuto), onSair() }) deixa
// soltar o lead arrastado numa coluna de dia, no minuto arredondado
// (minutoDoPonto); `fantasma` ({ diaSemana, minuto, duracaoMin, texto, aviso })
// desenha onde ele vai cair, e `info.realce` ('ok' ou 'aviso') contorna os
// horários que ele cruza. `tutorial` (texto, ou função que recebe o `info` do
// bloco) vai no data-tutorial do bloco: o passeio da Agenda acende o primeiro.
export function QuadroSemana({ grades, modalities, editId = null, selId = null, hoverId = null, previa = [], onAula, vazio = false, datas = null, infoDaAula = null, agora = null, chaveSel = null, acaoDoDia = null, legenda = true, soltar = null, fantasma = null, tutorial = null, arrastar = null }) {
  const editada = editId ? grades.find((g) => g.id === editId) : null;
  const ids = new Set(modalities.map((m) => m.id));
  // A grade de aula experimental tem a faixa dela ao lado da faixa das aulas da
  // modalidade, e a de visita uma faixa só: os horários delas não se sobrepõem às turmas.
  const modDaFaixa = (g) => (ids.has(g.modalidadeId) ? g.modalidadeId : SEM_MODALIDADE);
  const faixaDe = (g) => {
    const tipo = tipoDaGrade(g);
    if (tipo === TIPOS_DE_GRADE.VISITA) return 'visita';
    return tipo === TIPOS_DE_GRADE.EXPERIMENTAL ? `exp:${modDaFaixa(g)}` : modDaFaixa(g);
  };
  const corDaFaixa = (lane) => (lane === 'visita' ? SEM_MODALIDADE : lane.replace(/^exp:/, ''));
  const lanes = [...modalities.flatMap((m) => [m.id, `exp:${m.id}`]), SEM_MODALIDADE, `exp:${SEM_MODALIDADE}`, 'visita']
    .filter((id) => grades.some((g) => faixaDe(g) === id));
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
  const linhaAgora = agora && agora.minutos >= de * 60 && agora.minutos <= ate * 60 ? ((agora.minutos - de * 60) / 60) * H : null;
  const ddmm = (dia) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}` : '');
  const grade = { gridTemplateColumns: `52px ${colunas}` };
  const minutoNaColuna = (e) => minutoDoPonto({
    y: e.clientY - e.currentTarget.getBoundingClientRect().top, de, ate, duracaoMin: soltar?.duracaoMin,
  });
  // O dia em que toda aula foi cancelada pela academia ganha a coluna listrada.
  const diaCancelado = (dia) => {
    if (!infoDaAula) return false;
    const doDia = grades.flatMap((g) => (g.horarios || []).filter((x) => Number(x.diaSemana) === dia).map((x) => infoDaAula(g, x, dia)));
    return doDia.length > 0 && doDia.every((i) => i?.estado === 'cancelada');
  };

  return (
    <div>
      <div className="overflow-x-auto overscroll-x-contain">
        <div className="min-w-[640px]">
          <div className="grid border-b border-border pb-2.5" style={grade}>
            <span />
            {DIAS_DA_SEMANA.map((d) => {
              const v = vagasDoDia(d.id);
              const hoje = agora?.diaSemana === d.id;
              const acao = acaoDoDia?.(d.id) ?? null;
              const dataTexto = datas ? `${hoje ? 'Hoje · ' : ''}${ddmm(datas[d.id - 1])}${diaCancelado(d.id) ? ' · Cancelado' : ''}` : '';
              return (
                <div key={d.id} className={cn('relative px-1 text-center', acao && 'pr-7')}>
                  <b className={cn('block font-display text-[14px] font-bold', !vazio && !temAula(d.id) && 'font-semibold text-muted-foreground', hoje && 'text-brand-600 dark:text-brand-400')}>{d.curto}</b>
                  {datas
                    ? <span title={dataTexto} className={cn('num block truncate text-[12px] text-muted-foreground', hoje && 'font-semibold text-brand-700 dark:text-brand-300')}>{dataTexto}</span>
                    : <span className="num text-[12px] text-muted-foreground">{v ? plural(v, 'vaga', 'vagas') : (vazio ? '' : '–')}</span>}
                  {acao && <span className="absolute right-0 top-1/2 -translate-y-1/2">{acao}</span>}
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
              <div
                key={d.id}
                className={cn('relative flex gap-[3px] border-l border-border px-[3px]', agora?.diaSemana === d.id && 'bg-brand-500/[0.04]', diaCancelado(d.id) && DIA_CANCELADO)}
                {...(soltar && {
                  onDragOver: (e) => { e.preventDefault(); soltar.onSobre?.(d.id, minutoNaColuna(e)); },
                  onDrop: (e) => { e.preventDefault(); soltar.onSoltar?.(d.id, minutoNaColuna(e)); },
                  onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) soltar.onSair?.(); },
                })}
              >
                {fantasma && fantasma.diaSemana === d.id && (
                  <span
                    aria-hidden="true"
                    className={cn('pointer-events-none absolute inset-x-[-4px] z-20 flex items-center gap-1 overflow-hidden whitespace-nowrap rounded-[7px] bg-white px-1.5 dark:bg-ink-900 font-display text-[11.5px] font-semibold shadow-lg ring-2',
                      fantasma.aviso ? 'text-amber-800 ring-amber-500 dark:text-amber-200' : fantasma.mover ? 'text-brand-700 ring-brand-500 dark:text-brand-300' : 'text-violet-700 ring-violet-500 dark:text-violet-300')}
                    style={{ top: ((fantasma.minuto - de * 60) / 60) * H + 1, height: Math.max(14, ((fantasma.duracaoMin || 60) / 60) * H - 3) }}
                  >
                    <span className="num">{horaDoMinuto(fantasma.minuto)}</span>
                    {fantasma.texto && <span className="truncate font-medium">{fantasma.texto}</span>}
                  </span>
                )}
                {/* A linha fica atrás dos blocos (cada bloco tem um fundo opaco por baixo) e só a bolinha fica por cima. */}
                {linhaAgora !== null && agora.diaSemana === d.id && (
                  <>
                    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-0.5 bg-brand-600" style={{ top: linhaAgora }} />
                    <span aria-hidden="true" className="pointer-events-none absolute -left-1 z-[1] size-2 rounded-full bg-brand-600" style={{ top: linhaAgora - 3 }} />
                  </>
                )}
                {lanes.map((lane) => (
                  <div key={lane || 'sem'} className="relative min-w-0 flex-1" style={estiloDaModalidade(corDaFaixa(lane), modalities)}>
                    {grades.filter((g) => faixaDe(g) === lane).flatMap((g) => (g.horarios || [])
                      .filter((x) => Number(x.diaSemana) === d.id)
                      .flatMap((x) => {
                        const inativa = g.ativo === false;
                        const apagada = (editId && g.id !== editId) || (!editId && hoverId && g.id !== hoverId);
                        const vagas = Number(x.vagas) || 0;
                        const doAgendar = tipoDaGrade(g) !== TIPOS_DE_GRADE.AULA;
                        const info = infoDaAula ? infoDaAula(g, x, d.id) : null;
                        const curto = info?.curto ?? info?.texto;
                        // Mudar o horário arrastando: o bloco de uma pessoa só se pega e se solta noutro dia e hora.
                        const pega = Boolean(arrastar && info && arrastar.pode?.(info));
                        const saiu = Boolean(arrastar?.origemId && arrastar.origemId === x.id);
                        return [
                          // O fundo do cartão por baixo do bloco da Agenda, que é translúcido: a linha de agora não aparece através dele.
                          info && <span key={`f-${g.id}-${x.id}`} aria-hidden="true" className="pointer-events-none absolute inset-x-0 rounded-[7px] bg-page before:absolute before:inset-0 before:rounded-[inherit] before:bg-card" style={pos(x)} />,
                          <button
                            key={`${g.id}-${x.id}`}
                            type="button"
                            data-tutorial={(typeof tutorial === 'function' ? tutorial(info) : tutorial) || undefined}
                            disabled={Boolean(editId) && g.id !== editId}
                            // Com a gaveta aberta, o caminho do teclado é a lista de horários dela.
                            tabIndex={editId ? -1 : undefined}
                            aria-pressed={editId === g.id ? selId === x.id : info && 'selecionada' in info ? Boolean(info.selecionada) : undefined}
                            aria-label={info?.rotulo ?? `${g.name || 'Grade nova'}${doAgendar ? ` (${NOMES_DOS_TIPOS[tipoDaGrade(g)].toLowerCase()})` : ''}, ${d.nome.toLowerCase()} ${x.inicio}, ${plural(vagas, 'vaga', 'vagas')}`}
                            onClick={() => onAula?.(g, x)}
                            draggable={pega || undefined}
                            onDragStart={pega ? (e) => { e.dataTransfer.setData('text/plain', x.id); e.dataTransfer.effectAllowed = 'move'; arrastar.onInicio?.(info, x); } : undefined}
                            onDragEnd={pega ? () => arrastar.onFim?.() : undefined}
                            title={pega ? 'Arraste para mudar o horário' : undefined}
                            className={cn(
                              'absolute inset-x-0 flex items-center justify-between gap-1 overflow-hidden whitespace-nowrap rounded-[7px] px-1.5 font-display text-[11.5px] font-semibold',
                              info && '@container',
                              'outline-none focus-visible:anel-foco motion-safe:transition-opacity hover:brightness-95 disabled:cursor-default',
                              // Na Agenda, as cores dos blocos passam no ocupacaoContraste.test.js.
                              info && 'focus-visible:ring-offset-1 focus-visible:ring-offset-card',
                              info
                                ? (info.estado === 'cancelada' ? AULA_CANCELADA : info.estado === 'passou' ? AULA_PASSOU : info.estado === 'cheia' ? AULA_CHEIA : AULA_LIVRE)
                                : inativa
                                  ? 'bg-[repeating-linear-gradient(135deg,var(--mbg)_0_5px,transparent_5px_10px)] text-muted-foreground'
                                  : vagas >= 8 ? GRADE_MUITAS : GRADE_POUCAS,
                              // Experimental e visita: tracejadas, para não se confundirem com as turmas.
                              !info && doAgendar && 'border border-dashed border-[var(--mt)] dark:border-[var(--mtd)]',
                              apagada && 'opacity-20',
                              ((editId === g.id && selId === x.id) || (chaveSel && chaveSel === x.id) || info?.selecionada) && 'ring-2 ring-foreground',
                              info?.realce === 'ok' && 'ring-2 ring-teal-500 ring-offset-1 ring-offset-card',
                              info?.realce === 'aviso' && 'ring-2 ring-amber-500 ring-offset-1 ring-offset-card',
                              info?.selecionada && 'animate-in zoom-in-95 duration-150',
                              pega && 'cursor-grab active:cursor-grabbing',
                              saiu && 'opacity-35 outline-dashed outline-[1.5px] outline-offset-[-1.5px] outline-[var(--mt)]'
                            )}
                            style={pos(x)}
                          >
                            {info ? (
                              // Estreito, só a ocupação; mais estreito, só "3/4". A hora já está no eixo.
                              <>
                                <span className={cn('num hidden', info.texto === curto ? '@[70px]:inline' : '@[92px]:inline', info.estado === 'cancelada' && 'line-through')}>{x.inicio}</span>
                                {info.texto !== curto && <i className="num hidden font-medium not-italic @[58px]:inline">{info.texto}</i>}
                                <i className={cn('num font-medium not-italic', info.texto !== curto && '@[58px]:hidden')}>{curto}</i>
                                {info.fila > 0 && <span aria-hidden="true" className="num ml-auto shrink-0 rounded bg-white/25 px-1 text-[10.5px] font-bold">{`+${info.fila}`}</span>}
                              </>
                            ) : (
                              <>
                                <span className="num">{x.inicio}</span>
                                <i className="num font-medium not-italic">{vagas}</i>
                              </>
                            )}
                            {info && info.estado !== 'cheia' && info.estado !== 'cancelada' && info.fracao > 0 && (
                              <span aria-hidden="true" className="absolute bottom-0 left-0 h-[3px] rounded-tr bg-[var(--m)]" style={{ width: `${Math.min(1, info.fracao) * 100}%` }} />
                            )}
                          </button>,
                        ];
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
          {!vazio && !infoDaAula && (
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
      {infoDaAula && !vazio && legenda && (
        <div className="ml-[52px] mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px] text-muted-foreground">
          <span>Cada bloco é uma aula, com quantos estão marcados e as vagas.</span>
          <span className="inline-flex items-center gap-1.5" style={estiloDaModalidade(lanes[0], modalities)}>
            <i className={cn('h-3 w-[18px] rounded', AULA_CHEIA)} />Lotada, +N é a fila
          </span>
          <span className="inline-flex items-center gap-1.5" style={estiloDaModalidade(lanes[0], modalities)}>
            <i className={cn('h-3 w-[18px] rounded', AULA_CANCELADA)} />Cancelada pela academia
          </span>
          <span className="inline-flex items-center gap-1.5" style={estiloDaModalidade(lanes[0], modalities)}>
            <i className={cn('h-3 w-[18px] rounded', AULA_PASSOU)} />Já passou
          </span>
          {agora && (
            <span className="inline-flex items-center gap-1.5">
              <i className="h-0.5 w-[18px] bg-brand-600" />Agora
            </span>
          )}
        </div>
      )}
    </div>
  );
}
