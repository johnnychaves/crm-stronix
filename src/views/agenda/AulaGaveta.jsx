// A gaveta de uma aula da Agenda (proposta A do mockup
// docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html), pela direita
// (o Sheet, como a da Grade de horários), sem fundo escuro e sem prender o foco:
// o quadro continua ao lado. Mostra os assentos, os marcados e os cancelados, e
// tem duas telas: a da aula e a do "Marcar aluno". O que ela grava volta pela
// leitura ao vivo da Agenda (useAulasDaSemana e useFixos), sem cópia local.
// Plano: docs/superpowers/plans/2026-12-03-agendas-02-agenda.md, Tarefa 9.
import { useRef, useState } from 'react';
import { ChevronLeft, Plus, TriangleAlert, X } from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { cn } from '../../lib/utils.js';
import { appId, AGENDA_AULAS_PATH } from '../../lib/firebase.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { isClientLead } from '../../lib/leads.js';
import { searchPeople } from '../../lib/globalSearch.js';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { horarioDaAula, instanteDaAula } from '../../lib/agenda/semana.js';
import { avisoDePrazo, situacaoParaFixo, situacaoParaMarcar } from '../../lib/agenda/aluno.js';
import { cancelarReserva, marcarAluno, porFixo } from '../../lib/agenda/agendaWrites.js';
import { ddmm, diaEmBrasilia } from '../../lib/faltosos/dias.js';
import { horaDeBrasilia } from '../../../api/_horarioDeBrasilia.js';
import { useLeadSearch } from '../../hooks/useLeadSearch.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/ui/radio-group.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const OCUPA = new Set(['marcada', 'presente', 'faltou']);
const primeiroNome = (nome) => String(nome || 'Aluno').trim().split(/\s+/)[0];
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const H4 = 'mb-2.5 flex items-center justify-between font-display text-[14px] font-bold text-foreground';
const SECAO = 'border-b border-border py-4 last:border-b-0';
const CHIP = 'ml-1.5 inline-flex h-5 items-center rounded-md px-1.5 align-[1px] text-[11.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]';
const AVISO = 'mt-3 flex gap-2.5 rounded-xl bg-amber-500/12 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:text-amber-300';

// Os erros da gravação viram frase. Nunca a mensagem crua do Firestore.
const FRASES = {
  JA_MARCADO: 'Este aluno já está nesta aula.',
  LOTADA: 'A aula lotou enquanto a gaveta estava aberta.',
  NAO_MARCADO: 'Este aluno já não estava marcado nesta aula.',
  JA_FIXO: 'Este aluno já é fixo neste horário.',
  SEM_VAGA_DE_FIXO: 'As vagas de horário fixo acabaram enquanto a gaveta estava aberta.',
  LEAD_SUMIU: 'O cadastro deste aluno foi excluído.',
  NAO_FIXO: 'Este aluno já não era fixo neste horário.',
  AULA_FECHADA: 'Esta aula foi fechada e não aceita mais mudanças.',
  ACIMA_DAS_VAGAS: 'A aula tem mais alunos que vagas. Ajuste as vagas na Grade de horários.',
  DESDE_INVALIDO: 'A data de início do horário fixo não vale.',
};
function fraseDoErro(err) {
  if (err?.code === 'AULA_LOTADA') return `A aula de ${ddmm(err.dia)} já está lotada. Comece o horário fixo em ${ddmm(err.proximoDia)}.`;
  return FRASES[err?.code] ?? 'Não deu para gravar. Tente de novo.';
}

function quandoCancelou(r) {
  const t = r.canceladaEm ? new Date(r.canceladaEm) : null;
  const ok = t && Number.isFinite(t.getTime());
  const quando = ok ? `Cancelou em ${ddmm(diaEmBrasilia(t))} às ${horaDeBrasilia(t)}` : 'Cancelou';
  return `${quando}, ${r.canceladaNoPrazo === false ? 'fora do prazo' : 'no prazo'}.`;
}

function Assentos({ vagas, fixas, avulsas }) {
  return (
    <span className="inline-flex flex-wrap gap-[3px]" aria-hidden="true">
      {Array.from({ length: vagas }, (_, i) => (
        <i key={i} className={cn('size-[22px] rounded-md border-2 border-[var(--m)]', i < fixas ? 'bg-[var(--m)]' : i < fixas + avulsas ? 'bg-[var(--mbg2)]' : 'bg-card')} />
      ))}
    </span>
  );
}

function Pessoa({ nome, children, acao }) {
  return (
    <li className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-border py-2 first:border-t-0">
      <span className="grid size-8 place-items-center rounded-full bg-muted font-display text-[12px] font-semibold text-muted-foreground" aria-hidden="true">{iniciais(nome)}</span>
      <span className="min-w-0 text-[13.5px]">{children}</span>
      {acao ?? <span />}
    </li>
  );
}

// `grades` e `agora` vêm da AgendaView: as grades para o limite de horários fixos
// e o relógio dela, que para com a pausa por inatividade.
export function AulaGaveta({ aula, grade, grades = [], aulas, fixos, contratos, planos, modalities, appUser, db, agora, onClose }) {
  const tituloRef = useRef(null);
  const corpoRef = useRef(null);
  const [tela, setTela] = useState('aula');
  const [busca, setBusca] = useState('');
  const [escolhido, setEscolhido] = useState(null);
  const [como, setComo] = useState('uma');
  const [desdeFixo, setDesdeFixo] = useState(aula.dia);
  const [confirmando, setConfirmando] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState(null);
  const { candidates, loading } = useLeadSearch({ db, query: tela === 'marcar' ? busca : '', candidatePageSize: 60 });
  // 60 porque a busca recorta só clientes depois da leitura: com 20, um cliente
  // de nome comum podia ficar de fora entre os leads.

  const agoraT = (agora ?? new Date()).getTime();
  const modalidade = modalities.find((m) => m.id === aula.modalidadeId)?.name || 'Sem modalidade';
  const diaNome = DIAS_DA_SEMANA.find((d) => d.id === aula.diaSemana)?.nome || '';
  const quando = `${diaNome}, ${ddmm(aula.dia)} às ${aula.inicio}`;
  const toda = `${aula.diaSemana >= 6 ? 'Todo' : 'Toda'} ${diaNome.toLowerCase()} às ${aula.inicio}`;
  const marcados = aula.reservas.filter((r) => OCUPA.has(r?.status));
  const cancelados = aula.reservas.filter((r) => r?.status === 'cancelada');
  const fixas = marcados.filter((r) => r.origem === 'fixo').length;
  const vagas = Number(aula.vagas) || 0;
  const livres = Math.max(0, vagas - marcados.length);
  const inicio = instanteDaAula(aula.dia, aula.inicio);
  const passou = inicio ? inicio.getTime() + (Number(aula.duracaoMin) || 60) * 60_000 <= agoraT : false;
  const fechada = Boolean(aula.status) && aula.status !== 'aberta';
  const podeMarcar = can(appUser, ACTIONS.AGENDA_MARCAR) && !passou && !fechada;
  const horario = horarioDaAula(grade, aula.dia, aula.chave);

  const situacao = (leadId) => situacaoParaMarcar({ aula, aluno: { leadId }, contratos, planos, aulas, modalities });
  // Quem já fez todas as aulas da semana não entra nem como fixo, de propósito:
  // o fixo começa nesta aula e passaria do limite. A frase diz o caminho.
  const textoDaSituacao = (sit) => (sit.motivo === 'limite'
    ? `Já fez ${sit.uso} de ${sit.limite} nesta semana. Comece o fixo numa aula da semana que vem.`
    : sit.texto);
  const resultados = tela === 'marcar'
    ? searchPeople(candidates, busca, { limit: 8, include: isClientLead }).results.map(({ lead }) => ({ lead, sit: situacao(lead.id) }))
    : [];
  const sitEsc = escolhido ? situacao(escolhido.id) : null;
  const sitFixo = escolhido && horario
    ? situacaoParaFixo({ aluno: { leadId: escolhido.id }, grade, horario, fixos, grades, contratos, planos, desde: desdeFixo, modalities })
    : null;
  const fixoMotivo = !can(appUser, ACTIONS.AGENDA_FIXO) ? 'Seu acesso não põe horário fixo.'
    : !horario ? 'Este horário não está mais na grade.'
      : sitFixo && !sitFixo.pode ? sitFixo.texto : null;
  // A escolha não muda sozinha: se o fixo deixou de valer com ela marcada, ela
  // fica, o motivo aparece e o botão de gravar recusa.
  const fixoBarrado = como === 'fixo' && Boolean(fixoMotivo);
  // O relógio da tela anda por minuto: só serve para mostrar. Quem grava
  // recalcula o prazo no instante do clique.
  const avisoMarcar = avisoDePrazo({ aula, agora: agoraT, acao: 'marcar' }).texto;
  const avisoCancelar = avisoDePrazo({ aula, agora: agoraT, acao: 'cancelar' });
  const nomeEsc = primeiroNome(escolhido?.name);
  const alunoPode = Boolean(escolhido && sitEsc?.pode);
  const prontoParaMarcar = alunoPode && !fixoBarrado;

  const focarTitulo = () => setTimeout(() => tituloRef.current?.focus(), 0);
  const voltarParaAula = (texto = null) => {
    setTela('aula');
    setBusca('');
    setEscolhido(null);
    setComo('uma');
    setDesdeFixo(aula.dia);
    setMsg(texto ? { texto } : null);
    focarTitulo();
  };

  async function gravar(fn, ok) {
    if (gravando) return;
    setGravando(true);
    setMsg(null);
    try {
      await fn();
      ok();
    } catch (err) {
      if (!FRASES[err?.code] && err?.code !== 'AULA_LOTADA') console.error(err);
      if (err?.code === 'AULA_LOTADA') setDesdeFixo(err.proximoDia);
      setMsg({ texto: fraseDoErro(err), erro: true });
    } finally {
      setGravando(false);
    }
  }

  function marcar() {
    if (gravando || !prontoParaMarcar) return;
    const aluno = { leadId: escolhido.id, nome: escolhido.name ?? null };
    if (como === 'fixo') {
      const desde = desdeFixo;
      gravar(async () => {
        // Decisão 4 do plano: as aulas já gravadas deste horário a partir do início,
        // que o porFixo relê na transação para conferir a vaga.
        const snap = await getDocs(query(collection(db, 'artifacts', appId, 'public', 'data', AGENDA_AULAS_PATH), where('gradeId', '==', grade.id)));
        const aulasGravadas = snap.docs
          .filter((d) => { const x = d.data(); return x.horarioId === horario.id && x.dia >= desde; })
          .map((d) => d.id);
        await porFixo({ db, appUser, grade, horario, aluno, desde, aulasGravadas, modalidadeNome: modalidade });
      }, () => voltarParaAula(`Horário fixo de ${nomeEsc}: ${toda.toLowerCase()}${desde !== aula.dia ? `, a partir de ${ddmm(desde)}` : ''}.`));
    } else {
      gravar(
        () => marcarAluno({ db, appUser, aula, grade, aluno, contractId: sitEsc.contrato?.id ?? null, agora: new Date() }),
        () => voltarParaAula(`Aula marcada para ${nomeEsc}.`),
      );
    }
  }

  function cancelar(r) {
    if (gravando) return;
    const instante = new Date();
    const { noPrazo } = avisoDePrazo({ aula, agora: instante, acao: 'cancelar' });
    gravar(
      () => cancelarReserva({ db, appUser, aula, grade, leadId: r.leadId, noPrazo, agora: instante }),
      () => { setConfirmando(null); setMsg({ texto: `Aula de ${primeiroNome(r.nome)} cancelada.` }); focarTitulo(); },
    );
  }

  const manter = (leadId) => {
    setConfirmando(null);
    setTimeout(() => corpoRef.current?.querySelector(`[data-cancelar="${leadId}"]`)?.focus(), 0);
  };

  const status = msg?.texto
    ?? (tela === 'marcar'
      ? (!escolhido ? 'Escolha um aluno para marcar.'
        : !sitEsc?.pode ? textoDaSituacao(sitEsc)
          : fixoBarrado ? fixoMotivo
            : como === 'fixo' ? `Horário fixo para ${nomeEsc}: ${toda.toLowerCase()}.` : `${nomeEsc} entra só nesta aula.`)
      : (passou || fechada ? '' : livres ? `${plural(livres, 'vaga livre', 'vagas livres')}.` : 'Aula lotada.'));

  return (
    <Sheet open modal={false} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
        style={estiloDaModalidade(aula.modalidadeId, modalities)}
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-6 pb-3.5 pt-5">
          <div>
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]">
              <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />
              {[modalidade, aula.professorName, aula.gradeName && aula.gradeName !== modalidade ? aula.gradeName : null].filter(Boolean).join(' · ')}
            </span>
            <SheetTitle ref={tituloRef} tabIndex={-1} className="mt-1 font-display text-[20px] font-bold leading-tight text-foreground outline-none">
              {tela === 'marcar' ? 'Marcar aluno' : quando}
            </SheetTitle>
            <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
              {tela === 'marcar'
                ? `${quando} · ${plural(livres, 'vaga livre', 'vagas livres')}`
                : `${marcados.length} de ${plural(vagas, 'vaga', 'vagas')}. ${plural(Number(aula.duracaoMin) || 60, 'minuto', 'minutos')}.`}
            </SheetDescription>
          </div>
          <button type="button" aria-label="Fechar" onClick={onClose} className="grid size-8 place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div ref={corpoRef} className="flex-1 overflow-y-auto overscroll-y-contain px-6 pb-6">
          {tela === 'aula' ? (
            <>
              <div className={SECAO}>
                <div className="flex items-center justify-between gap-3">
                  <p className="num font-display text-[28px] font-bold leading-none text-foreground">
                    {marcados.length}<small className="ml-1 font-sans text-[13px] font-medium text-muted-foreground">{`de ${plural(vagas, 'vaga', 'vagas')}`}</small>
                  </p>
                  <Assentos vagas={vagas} fixas={fixas} avulsas={marcados.length - fixas} />
                </div>
                <div className="mt-2 flex flex-wrap gap-3.5 text-[12px] text-muted-foreground" aria-hidden="true">
                  <span className="inline-flex items-center gap-1.5"><i className="size-[11px] rounded-[3px] border-[1.5px] border-[var(--m)] bg-[var(--m)]" />Horário fixo</span>
                  <span className="inline-flex items-center gap-1.5"><i className="size-[11px] rounded-[3px] border-[1.5px] border-[var(--m)] bg-[var(--mbg2)]" />Aula avulsa</span>
                  <span className="inline-flex items-center gap-1.5"><i className="size-[11px] rounded-[3px] border-[1.5px] border-[var(--m)] bg-card" />Livre</span>
                </div>
                {fechada ? (
                  <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">Esta aula foi fechada.</p>
                ) : passou && (
                  <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">As aulas que passaram ganham a presença numa próxima versão.</p>
                )}
              </div>

              <section className={SECAO} aria-label="Marcados">
                <h4 className={H4}>Marcados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{marcados.length}</small></h4>
                {marcados.length ? (
                  <ul className="flex flex-col">
                    {marcados.map((r) => (
                      <Pessoa
                        key={r.leadId}
                        nome={r.nome}
                        acao={podeMarcar && confirmando !== r.leadId ? (
                          <SettingsBtn kind="soft" data-cancelar={r.leadId} onClick={() => { setMsg(null); setConfirmando(r.leadId); }}>Cancelar</SettingsBtn>
                        ) : null}
                      >
                        <LeadLink leadId={r.leadId} className="rounded font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">{r.nome || 'Aluno'}</LeadLink>
                        <span className={cn(CHIP, r.origem === 'fixo' ? 'bg-[var(--mbg2)]' : 'bg-[var(--mbg)]')}>{r.origem === 'fixo' ? 'Fixo' : 'Avulso'}</span>
                        {podeMarcar && confirmando === r.leadId && (
                          <span className="mt-2 block">
                            <b className="block font-semibold text-foreground">{`Cancelar a aula de ${primeiroNome(r.nome)}?`}</b>
                            {r.origem === 'fixo' && <small className="block text-[12px] text-muted-foreground">O horário fixo continua nas outras semanas.</small>}
                            {!avisoCancelar.noPrazo && (
                              <span className={AVISO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{avisoCancelar.texto}</span>
                            )}
                            <span className="mt-2 flex gap-2">
                              <SettingsBtn autoFocus onClick={() => manter(r.leadId)}>Manter</SettingsBtn>
                              <SettingsBtn
                                kind="soft"
                               
                                aria-disabled={gravando || undefined}
                                onClick={() => cancelar(r)}
                                className="text-rose-700 dark:text-rose-300"
                              >
                                {gravando ? 'Cancelando…' : 'Cancelar a aula'}
                              </SettingsBtn>
                            </span>
                          </span>
                        )}
                      </Pessoa>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border-[1.5px] border-dashed border-border px-3 py-2.5 text-[12.5px] text-muted-foreground">Ninguém marcado nesta aula.</p>
                )}
              </section>

              {cancelados.length > 0 && (
                <section className={SECAO} aria-label="Cancelados">
                  <h4 className={H4}>Cancelados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{cancelados.length}</small></h4>
                  <ul className="flex flex-col">
                    {cancelados.map((r, i) => (
                      <Pessoa key={`${r.leadId}_${i}`} nome={r.nome}>
                        <LeadLink leadId={r.leadId} className="rounded font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">{r.nome || 'Aluno'}</LeadLink>
                        <span className={cn(CHIP, r.origem === 'fixo' ? 'bg-[var(--mbg2)]' : 'bg-[var(--mbg)]')}>{r.origem === 'fixo' ? 'Fixo' : 'Avulso'}</span>
                        <small className="block text-[12px] text-muted-foreground">{quandoCancelou(r)}</small>
                      </Pessoa>
                    ))}
                  </ul>
                </section>
              )}
            </>
          ) : (
            <>
              <button type="button" onClick={() => voltarParaAula()} className="mt-3 inline-flex items-center gap-1.5 rounded text-[13px] font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
                <ChevronLeft size={16} aria-hidden="true" />Voltar para a aula
              </button>
              <div className={SECAO}>
                <label htmlFor="agenda-busca-aluno" className="mb-1.5 block text-[12.5px] font-semibold text-foreground">Aluno</label>
                <input
                  id="agenda-busca-aluno"
                  type="search"
                  autoFocus
                  autoComplete="off"
                  value={busca}
                  onChange={(e) => { setBusca(e.target.value); setEscolhido(null); setMsg(null); }}
                  aria-describedby="agenda-busca-dica"
                  className="block h-10 w-full rounded-[10px] border border-border bg-card px-3 text-[14px] text-foreground outline-none focus-visible:anel-foco"
                />
                <p id="agenda-busca-dica" className="mb-2 mt-1.5 text-[12px] text-muted-foreground">Só aparecem clientes. Digite ao menos duas letras do nome.</p>
                {resultados.length > 0 ? (
                  <ul aria-label="Resultados" className="flex flex-col gap-1">
                    {resultados.map(({ lead, sit }) => {
                      const conteudo = (
                        <>
                          <span className="grid size-8 place-items-center rounded-full bg-muted font-display text-[12px] font-semibold text-muted-foreground" aria-hidden="true">{iniciais(lead.name)}</span>
                          <span className="min-w-0">
                            <b className={cn('block font-semibold', sit.pode ? 'text-foreground' : 'text-muted-foreground')}>{lead.name || 'Sem nome'}</b>
                            <small className="block text-[12px] text-muted-foreground">{textoDaSituacao(sit)}</small>
                          </span>
                        </>
                      );
                      const caixa = 'grid w-full grid-cols-[32px_minmax(0,1fr)] items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2.5 text-left text-[13.5px]';
                      return (
                        <li key={lead.id}>
                          {sit.pode ? (
                            <button
                              type="button"
                              aria-pressed={escolhido?.id === lead.id}
                              onClick={() => { setEscolhido(lead); setComo('uma'); setDesdeFixo(aula.dia); setMsg(null); }}
                              className={cn(caixa, 'outline-none focus-visible:anel-foco', escolhido?.id === lead.id ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-transparent hover:bg-muted')}
                            >
                              {conteudo}
                            </button>
                          ) : (
                            <div className={cn(caixa, 'border-transparent')}>{conteudo}</div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : busca.trim().length >= 2 && !loading ? (
                  <p className="text-[12.5px] text-muted-foreground">Nenhum cliente encontrado.</p>
                ) : null}
              </div>

              {alunoPode && (
                <div className={SECAO}>
                  <h4 className={H4}>{`Como ${nomeEsc} entra`}</h4>
                  <RadioGroup value={como} onValueChange={setComo} aria-label={`Como ${nomeEsc} entra`} className="gap-2">
                    {[
                      { v: 'uma', titulo: 'Só nesta aula', texto: `${quando}. Fica com ${sitEsc.uso + 1} de ${sitEsc.limite} aulas de ${modalidade} nesta semana.` },
                      { v: 'fixo', titulo: toda, texto: fixoMotivo ?? `Vira horário fixo a partir de ${ddmm(desdeFixo)}, sem precisar marcar toda semana.`, off: Boolean(fixoMotivo) && como !== 'fixo' },
                    ].map((o) => (
                      <RadioGroupOption
                        key={o.v}
                        value={o.v}
                        disabled={o.off}
                        className={cn('flex w-full items-start gap-3 rounded-xl border-[1.5px] px-3.5 py-3 text-left', como === o.v ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-border bg-card')}
                      >
                        <i className={cn('mt-px size-[18px] shrink-0 rounded-full', como === o.v ? 'border-[5px] border-brand-600' : 'border-2 border-slate-400')} aria-hidden="true" />
                        <span>
                          <b className="block text-[13.5px] font-semibold text-foreground">{o.titulo}</b>
                          <small className="block text-[12.5px] text-muted-foreground">{o.texto}</small>
                        </span>
                      </RadioGroupOption>
                    ))}
                  </RadioGroup>
                  {avisoMarcar && (
                    <p className={AVISO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{avisoMarcar}</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <footer className="flex items-center gap-2.5 border-t border-border px-6 py-3.5">
          <p role="status" className={cn('min-h-[18px] flex-1 text-[12.5px]', msg?.erro ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{status}</p>
          {tela === 'marcar' ? (
            <>
              <SettingsBtn kind="soft" onClick={() => voltarParaAula()}>Cancelar</SettingsBtn>
              <SettingsBtn kind="primary" aria-disabled={gravando || !prontoParaMarcar || undefined} onClick={marcar} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
                {gravando ? 'Marcando…' : escolhido ? `Marcar ${nomeEsc}` : 'Marcar'}
              </SettingsBtn>
            </>
          ) : podeMarcar && livres > 0 ? (
            <>
              <SettingsBtn onClick={onClose}>Fechar</SettingsBtn>
              <SettingsBtn kind="primary" icon={<Plus size={16} aria-hidden="true" />} onClick={() => { setMsg(null); setConfirmando(null); setTela('marcar'); }}>Marcar aluno</SettingsBtn>
            </>
          ) : (
            <SettingsBtn onClick={onClose}>Fechar</SettingsBtn>
          )}
        </footer>
      </SheetContent>
    </Sheet>
  );
}
