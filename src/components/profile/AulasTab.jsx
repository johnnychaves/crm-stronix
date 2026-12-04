// A aba Aulas da ficha do cliente (Tarefa 10 do plano do PR 2 das Agendas;
// desenho "Aba Aulas da ficha" do mockup
// docs/superpowers/specs/mockups/2026-12-03-agenda-da-semana.html). À esquerda,
// os horários fixos por modalidade do contrato, com o Tirar e o "Pôr horário
// fixo"; à direita, a semana, as próximas aulas (14 dias) e o histórico das aulas
// gravadas. A ficha só monta a aba com o Stronix 2.0, para cliente com contrato
// que tem regra de agenda, e o Radix só a monta aberta: as três leituras rodam
// só com a aba aberta e param com a pausa por inatividade.
import { useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { canAccess, hrefFor } from '../../lib/routes.js';
import { DIAS_DA_SEMANA } from '../../lib/agenda/grades.js';
import { estiloDaModalidade } from '../../lib/agenda/quadro.js';
import { aulasDaSemana, fixosVigentes, instanteDaAula, segundaDe } from '../../lib/agenda/semana.js';
import {
  avisoDePrazo, contratoDoDia, contratosDaAgenda, fixosDoAluno, foraDaAgenda, PERMITE_POR_FIXO, proximasAulasDoAluno, proximoDiaDoHorario,
  situacaoParaFixo, usoNaSemana, vagasDeFixo,
} from '../../lib/agenda/aluno.js';
import { FILA_FALHOU, filaAberta, quemSobe } from '../../lib/agenda/fila.js';
import { contaNaSemana, saldoDeReposicao, textoDoCredito, textoDoSaldo } from '../../lib/agenda/reposicao.js';
import { CONTRACT_STATUS } from '../../lib/contracts.js';
import { cancelarReserva, porFixo, tirarFixo } from '../../lib/agenda/agendaWrites.js';
import { aulasDoAluno, aulasGravadasDaSemana, aulasGravadasDoHorario } from '../../lib/agenda/aulasGravadas.js';
import { erroConhecido, fraseDoErro } from '../../lib/agenda/errosDaAgenda.js';
import { ddmm, diaEmBrasilia, diasEntre, hojeEmBrasilia, somarDias } from '../../lib/faltosos/dias.js';
import { useGrades } from '../../hooks/useGrades.js';
import { useFixos } from '../../hooks/useFixos.js';
import { useAulasDoAluno } from '../../hooks/useAulasDoAluno.js';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { AppLink } from '../nav/AppLink.jsx';
import { Skeleton } from '../ui/Skeleton.jsx';
import { SettingsBtn } from '../../views/settings/settingsBits.jsx';

const lista = (v) => (Array.isArray(v) ? v : []);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const CARD = 'rounded-2xl border border-border bg-card p-5 shadow-card sm:px-6';
const H3 = 'font-display text-[16px] font-bold text-foreground outline-none';
const LINHA = 'flex items-center justify-between gap-3 border-t border-border py-2.5 first:border-t-0';
const CHIP = 'rounded-full bg-muted px-2 py-0.5 text-[11.5px] font-semibold text-foreground';
const AVISO = 'mt-2 flex gap-2 rounded-xl bg-amber-500/12 px-3 py-2 text-[12.5px] text-amber-800 dark:text-amber-300';
const DIA_NOME = (ds) => DIAS_DA_SEMANA.find((d) => d.id === Number(ds))?.nome ?? '';
const diaSemanaDe = (dia) => (diasEntre(segundaDe(dia), dia) ?? 0) + 1;
const quando = (dia, inicio) => `${DIA_NOME(diaSemanaDe(dia))}, ${ddmm(dia)} às ${inicio}`;
// "segunda, 30/11", e com o artigo: "a quarta, 02/12", "o sábado, 05/12".
const diaCurto = (dia) => `${DIA_NOME(diaSemanaDe(dia)).toLowerCase()}, ${ddmm(dia)}`;
const comArtigo = (dia) => `${diaSemanaDe(dia) >= 6 ? 'o' : 'a'} ${diaCurto(dia)}`;
const ehDoAluno = (leadId) => (r) => r?.leadId === leadId;

function estadoDoHistorico(aula, r) {
  if (r.status === 'presente') return 'Presente';
  if (r.status === 'faltou') return 'Faltou';
  if (r.canceladaComo === 'academia' || (aula.status === 'cancelada' && !r.canceladaComo)) return 'Cancelada pela academia';
  if (r.canceladaComo === 'trancado') return 'Contrato trancado';
  if (r.canceladaComo === 'sem-contrato' || r.canceladaComo === 'contrato') return 'Sem contrato';
  if (aula.status === 'cancelada') return 'Cancelada pela academia';
  if (r.status === 'cancelada') return r.canceladaNoPrazo === false ? 'Cancelada fora do prazo' : r.canceladaNoPrazo === true ? 'Cancelada no prazo' : 'Cancelada';
  return 'Marcada';
}

// A aula da semana do crédito que tomou o lugar dele: a primeira que conta e não
// é reposição depois do dia do crédito (ou, sem ela, a última da semana).
function quemOcupou({ c, leadId, modalidadeId, grades, fixos, docs, foraDe }) {
  const segunda = segundaDe(c.dia);
  const daSemana = aulasDaSemana({ grades, fixos, docs: docs.filter((d) => segundaDe(d?.dia) === segunda), segunda, foraDe, foraNoPassado: true })
    .filter((a) => a.modalidadeId === modalidadeId && a.status !== 'cancelada'
      && a.reservas.some((r) => ehDoAluno(leadId)(r) && !r.fora && r.origem !== 'reposicao' && contaNaSemana(r)));
  const depois = daSemana.find((a) => a.dia > c.dia || (a.dia === c.dia && String(a.inicio) > String(c.inicio)));
  return depois ?? daSemana[daSemana.length - 1] ?? null;
}

export function AulasTab({ db, appUser, lead, contratos, planos, modalities = [], listenersActive = true }) {
  const leadId = lead.id;
  const agora = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const agoraT = agora.getTime();
  const hoje = hojeEmBrasilia(agora);
  const { grades, erro: erroGrades } = useGrades({ db, active: listenersActive });
  const { fixos, erro: erroFixos } = useFixos({ db, active: listenersActive });
  const { aulas: docs, erro: erroAulas } = useAulasDoAluno({ db, leadId, active: listenersActive });

  const [msg, setMsg] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [porEm, setPorEm] = useState(null); // modalidade com a escolha aberta
  const [diaEsc, setDiaEsc] = useState(null);
  const [horaEsc, setHoraEsc] = useState(null); // `${gradeId}|${horarioId}`
  const [desdeLotada, setDesdeLotada] = useState({}); // a data seguinte depois do AULA_LOTADA
  const [tirando, setTirando] = useState(null);
  const [cancelando, setCancelando] = useState(null);
  const raiz = useRef(null);

  const podeFixo = can(appUser, ACTIONS.AGENDA_FIXO);
  const podeMarcar = can(appUser, ACTIONS.AGENDA_MARCAR);
  const podeContratos = can(appUser, ACTIONS.CFG_CONTRATOS) && canAccess('settings', appUser);
  const nomeMod = (id) => modalities.find((m) => m.id === id)?.name || 'Sem modalidade';
  // A ficha só abre com os contratos da academia carregados, então o foraDe vale aqui.
  const foraDe = foraDaAgenda({ contratos, planos });

  if (erroGrades || erroFixos || erroAulas) {
    return <p className={cn(CARD, 'text-[13.5px] font-semibold text-foreground')}>Não deu para carregar as aulas. Recarregue a página.</p>;
  }
  if (grades === null || fixos === null || docs === null) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]" aria-busy="true">
        <Skeleton className="h-64 w-full" rounded="rounded-2xl" />
        <Skeleton className="h-64 w-full" rounded="rounded-2xl" />
      </div>
    );
  }

  // A regra de cada modalidade vem do primeiro contrato que a tem (o que vale
  // hoje, depois o trancado, o agendado e os que acabaram). O fixo de uma
  // modalidade que saiu do contrato também aparece, para poder ser tirado.
  const doContrato = contratosDaAgenda({ contratos, planos, leadId, agora });
  const regras = new Map();
  doContrato.forEach(({ contrato, situacao, regras: r }) => Object.entries(r).forEach(([id, regra]) => { if (!regras.has(id)) regras.set(id, { regra, contrato, situacao }); }));
  const semRegra = doContrato
    .filter((x) => Object.keys(x.regras).length === 0 && (PERMITE_POR_FIXO.has(x.situacao) || x.situacao === CONTRACT_STATUS.TRANCADO))
    .map((x) => x.contrato);
  const meusFixos = fixosDoAluno({ fixos, grades, leadId });
  const mods = [...regras.keys(), ...Object.keys(meusFixos).filter((id) => !regras.has(id))];

  const segunda = segundaDe(hoje);
  const semanas = [0, 7, 14].flatMap((n) => aulasDaSemana({ grades, fixos, docs, segunda: somarDias(segunda, n), agora, foraDe }));
  const porChave = new Map(semanas.map((a) => [a.chave, a]));
  const daSemana = semanas.filter((a) => segundaDe(a.dia) === segunda);
  const proximas = proximasAulasDoAluno({ leadId, fixos, grades, docs, hoje, dias: 14, agora, foraDe });
  // Decisão 17: o histórico só mostra aulas gravadas.
  const historico = docs
    .filter((d) => (instanteDaAula(d.dia, d.inicio)?.getTime() ?? Infinity) <= agoraT)
    .map((d) => ({ d, r: lista(d.reservas).find((x) => x?.leadId === leadId) }))
    .filter((x) => x.r)
    .sort((a, b) => b.d.dia.localeCompare(a.d.dia) || String(b.d.inicio).localeCompare(String(a.d.inicio)));

  const gradeDe = (id) => grades.find((g) => g.id === id) ?? null;
  const trancadoHoje = (mod) => foraDe(leadId, mod, hoje) === 'trancado';
  // O saldo de reposição de hoje, por modalidade com contrato valendo hoje.
  const saldos = mods
    .map((mod) => ({ mod, s: saldoDeReposicao({ leadId, modalidadeId: mod, dia: hoje, contratos, planos, docs, grades, fixos }) }))
    .filter((x) => x.s);
  // O fixo sem contrato no início não segura a vaga de fixo (decisão 8), como na gaveta.
  const semContratoNo = (g, h, desde) => fixosVigentes(fixos.find((f) => f.gradeId === g.id && f.horarioId === h.id))
    .filter((a) => foraDe(a.leadId, g.modalidadeId, desde) === 'sem-contrato').map((a) => a.leadId);
  const foraDaAula = (aula) => Object.fromEntries(aula.reservas.filter((r) => r?.status === 'marcada' && r.fora).map((r) => [r.leadId, r.fora]));
  const focar = (sel) => setTimeout(() => raiz.current?.querySelector(sel)?.focus(), 0);

  async function gravar(fn, ok, onErr) {
    if (gravando) return;
    setGravando(true);
    setMsg(null);
    try {
      await fn();
      ok();
    } catch (err) {
      if (!erroConhecido(err)) console.error(err);
      onErr?.(err);
      setMsg({ texto: fraseDoErro(err), erro: true });
    } finally {
      setGravando(false);
    }
  }

  // O `desde` do Pôr: a próxima aula do horário a partir de hoje ou, com o
  // contrato agendado, a partir do início dele.
  const desdeDe = (mod, h, instante) => {
    const r = regras.get(mod);
    const aPartirDe = r?.situacao === CONTRACT_STATUS.AGENDADO ? diaEmBrasilia(r.contrato.startsAt) : null;
    return proximoDiaDoHorario({ horario: h, hoje: hojeEmBrasilia(instante), agora: instante, aPartirDe });
  };
  const maior = (a, b) => (a && b && a > b ? a : b || a);

  const fecharEscolha = () => { setPorEm(null); setDiaEsc(null); setHoraEsc(null); setDesdeLotada({}); };

  function opcoesDe(mod, dia) {
    return grades
      .filter((g) => g.ativo !== false && g.modalidadeId === mod)
      .flatMap((g, _i, todas) => lista(g.horarios).filter((h) => Number(h?.diaSemana) === dia).map((h) => {
        const key = `${g.id}|${h.id}`;
        const desde = maior(desdeLotada[key], desdeDe(mod, h, agora));
        const sit = situacaoParaFixo({ aluno: { leadId }, grade: g, horario: h, fixos, grades, contratos, planos, desde, modalities, foraDe });
        const vagas = vagasDeFixo({ horario: h, fixosDoc: fixos.find((f) => f.gradeId === g.id && f.horarioId === h.id), semContrato: semContratoNo(g, h, desde) });
        const texto = sit.pode ? plural(vagas, 'vaga de fixo', 'vagas de fixo') : sit.motivo === 'sem-vaga' ? 'Sem vaga de fixo' : sit.texto;
        return { key, g, h, desde, sit, texto, nomeGrade: todas.length > 1 ? g.name : null };
      }))
      .sort((a, b) => String(a.h.inicio).localeCompare(String(b.h.inicio)));
  }

  function por(mod, o) {
    if (!o?.sit.pode || gravando) return;
    // O `desde` e a situação são refeitos no clique: a tela pode ter ficado
    // aberta até a aula do horário começar.
    const desde = maior(desdeLotada[o.key], desdeDe(mod, o.h, new Date()));
    if (desde !== o.desde) {
      const sit = situacaoParaFixo({ aluno: { leadId }, grade: o.g, horario: o.h, fixos, grades, contratos, planos, desde, modalities, foraDe });
      if (!sit.pode) { setMsg({ texto: `${sit.texto}.`, erro: true }); return; }
    }
    gravar(async () => {
      const aulasGravadas = await aulasGravadasDoHorario({ db, gradeId: o.g.id, horarioId: o.h.id, desde });
      await porFixo({ db, appUser, grade: o.g, horario: o.h, aluno: { leadId, nome: lead.name ?? null }, desde, aulasGravadas, modalidadeNome: nomeMod(mod), semContrato: semContratoNo(o.g, o.h, desde) });
    }, () => {
      fecharEscolha();
      setMsg({ texto: `Horário fixo posto: ${DIA_NOME(o.h.diaSemana).toLowerCase()} às ${o.h.inicio}, a partir de ${ddmm(desde)}.` });
      focar('[data-foco="fixos"]');
    }, (err) => {
      if (err?.code === 'AULA_LOTADA') setDesdeLotada((m) => ({ ...m, [o.key]: err.proximoDia }));
    });
  }

  function tirar(f) {
    const grade = gradeDe(f.gradeId);
    const horario = lista(grade?.horarios).find((h) => h?.id === f.horarioId);
    if (!grade || !horario) return;
    gravar(
      () => tirarFixo({ db, appUser, grade, horario, leadId, modalidadeNome: nomeMod(f.modalidadeId) }),
      () => {
        setTirando(null);
        setMsg({ texto: `Horário fixo retirado: ${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}.` });
        focar('[data-foco="fixos"]');
      },
    );
  }

  function cancelar(p) {
    const aula = porChave.get(p.chave);
    if (!aula || gravando) return;
    // O prazo é conferido no instante do clique; o relógio do minuto só exibe.
    const instante = new Date();
    const { noPrazo } = avisoDePrazo({ aula, agora: instante, acao: 'cancelar' });
    let subiu = null;
    let filaFalhou = false;
    gravar(
      async () => {
        // Com fila, quem sobe sai da mesma conta da gaveta, sobre as aulas da
        // semana da aula (lidas agora, porque a aba só tem as do aluno).
        let promover = [];
        if (aula.fila.length > 0 && filaAberta({ aula, agora: instante })) {
          const daSemana = aulasDaSemana({ grades, fixos, docs: await aulasGravadasDaSemana({ db, segunda: segundaDe(aula.dia) }), segunda: segundaDe(aula.dia), agora: instante, foraDe });
          ({ promover, falhou: filaFalhou } = await quemSobe({
            aula, contratos, planos, aulas: daSemana, modalities, sai: leadId,
            lerSaldo: async (id) => saldoDeReposicao({ leadId: id, modalidadeId: aula.modalidadeId, dia: aula.dia, contratos, planos, docs: await aulasDoAluno({ db, leadId: id }), grades, fixos }),
          }));
        }
        subiu = (await cancelarReserva({ db, appUser, aula, grade: gradeDe(aula.gradeId), leadId, noPrazo, agora: instante, promover, fora: foraDaAula(aula) }))?.subiu ?? null;
      },
      () => {
        setCancelando(null);
        const daFila = subiu ? ` ${String(subiu.nome || 'Um aluno').trim().split(/\s+/)[0]} saiu da fila e entrou na aula.`
          : filaFalhou ? ` ${FILA_FALHOU}` : '';
        setMsg({ texto: `Aula de ${quando(p.dia, p.inicio)} cancelada.${daFila}` });
        focar('[data-foco="proximas"]');
      },
    );
  }

  const ocupado = gravando || undefined;

  return (
    <div ref={raiz} className="flex flex-col gap-3">
      <p role="status" className={cn('min-h-[18px] text-[12.5px]', msg?.erro ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{msg?.texto ?? ''}</p>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <section className={CARD} aria-label="Horários fixos">
          <h3 data-foco="fixos" tabIndex={-1} className={H3}>Horários fixos</h3>
          <p className="mt-0.5 text-[13px] text-muted-foreground">A vaga é do aluno toda semana, sem precisar marcar.</p>

          {mods.map((mod) => {
            const r = regras.get(mod);
            const meus = lista(meusFixos[mod]);
            const ativos = meus.filter((f) => f.ativa).length;
            const falta = r ? r.regra.aulasSemana - ativos : 0;
            const podePor = podeFixo && PERMITE_POR_FIXO.has(r?.situacao);
            const aberto = podePor && porEm === mod;
            const opcoes = aberto && diaEsc ? opcoesDe(mod, diaEsc) : [];
            const escolhida = opcoes.find((o) => o.key === horaEsc && o.sit.pode) ?? null;
            const diasComHorario = aberto
              ? DIAS_DA_SEMANA.filter((d) => grades.some((g) => g.ativo !== false && g.modalidadeId === mod && lista(g.horarios).some((h) => Number(h?.diaSemana) === d.id)))
              : [];
            return (
              <div key={mod} data-modalidade={mod} className="mt-4 border-t border-border pt-3.5" style={estiloDaModalidade(mod, modalities)}>
                <div className="flex items-center justify-between gap-3">
                  <b className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
                    <span className="size-2 rounded-full bg-[var(--m)]" aria-hidden="true" />
                    {r ? `${nomeMod(mod)} · ${plural(r.regra.aulasSemana, 'aula', 'aulas')} por semana` : nomeMod(mod)}
                  </b>
                  <small className="text-[12.5px] text-muted-foreground">{r ? r.contrato.planName || '' : 'Sem regra de agenda no contrato'}</small>
                </div>

                <ul className="mt-2 flex flex-col gap-2">
                  {meus.map((f) => {
                    const k = `${f.gradeId}|${f.horarioId}`;
                    const g = gradeDe(f.gradeId);
                    return (
                      <li key={k} className="rounded-xl bg-muted/60 px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0">
                            <span className="flex items-center gap-2 font-display text-[15px] font-bold text-[var(--mt)] dark:text-[var(--mtd)]">
                              {`${DIA_NOME(f.diaSemana)} ${f.inicio}`}
                              {trancadoHoje(mod) && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-sans text-[11.5px] font-semibold text-amber-800 dark:text-amber-300">Trancado</span>}
                            </span>
                            <small className="block text-[12.5px] text-muted-foreground">
                              {[g?.professorName, f.desde ? `desde ${ddmm(f.desde)}` : null, f.ativa ? null : 'grade desligada'].filter(Boolean).join(' · ') || nomeMod(mod)}
                            </small>
                          </span>
                          {podeFixo && tirando !== k && (
                            <SettingsBtn kind="soft" data-tirar={k} onClick={() => { setMsg(null); setTirando(k); }}>Tirar</SettingsBtn>
                          )}
                        </div>
                        {podeFixo && tirando === k && (
                          <div className="mt-2">
                            <b className="block text-[13px] font-semibold text-foreground">{`Tirar o horário fixo de ${DIA_NOME(f.diaSemana).toLowerCase()} às ${f.inicio}?`}</b>
                            <small className="block text-[12px] text-muted-foreground">O aluno sai das próximas aulas deste horário.</small>
                            <span className="mt-2 flex gap-2">
                              <SettingsBtn autoFocus onClick={() => { setTirando(null); focar(`[data-tirar="${k}"]`); }}>Manter</SettingsBtn>
                              <SettingsBtn kind="soft" aria-disabled={ocupado} onClick={() => tirar(f)} className="text-rose-700 dark:text-rose-300">
                                {gravando ? 'Tirando…' : 'Tirar o horário'}
                              </SettingsBtn>
                            </span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>

                {r?.situacao === CONTRACT_STATUS.TRANCADO && (
                  <p className="mt-2 text-[12.5px] text-muted-foreground">Contrato trancado. O horário fixo volta a ser possível quando ele for reativado.</p>
                )}
                {r?.situacao === CONTRACT_STATUS.VENCIDO && (
                  <p className="mt-2 text-[12.5px] text-muted-foreground">{`Contrato vencido em ${ddmm(diaEmBrasilia(r.contrato.endsAt))}.`}</p>
                )}
                {r?.situacao === CONTRACT_STATUS.CANCELADO && (
                  <p className="mt-2 text-[12.5px] text-muted-foreground">Contrato cancelado.</p>
                )}
                {r?.situacao === CONTRACT_STATUS.AGENDADO && (
                  <p className="mt-2 text-[12.5px] text-muted-foreground">{`O contrato começa em ${ddmm(diaEmBrasilia(r.contrato.startsAt))}.`}</p>
                )}

                {podePor && !aberto && (
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <small className="text-[12.5px] text-muted-foreground">
                      {falta > 0 ? `Falta ${plural(falta, 'horário fixo', 'horários fixos')} para chegar às ${plural(r.regra.aulasSemana, 'aula', 'aulas')} do contrato.` : ''}
                    </small>
                    <SettingsBtn onClick={() => { setMsg(null); fecharEscolha(); setPorEm(mod); }}>Pôr horário fixo</SettingsBtn>
                  </div>
                )}

                {aberto && (
                  <div className="mt-2 rounded-xl border-[1.5px] border-dashed border-border px-3.5 py-3">
                    {diasComHorario.length === 0 ? (
                      <p className="text-[12.5px] text-muted-foreground">Nenhuma grade ativa desta modalidade.</p>
                    ) : (
                      <>
                        <div role="group" aria-label="Dia" className="flex flex-wrap gap-1.5">
                          {diasComHorario.map((d) => (
                            <button
                              key={d.id}
                              type="button"
                              aria-pressed={diaEsc === d.id}
                              onClick={() => { setDiaEsc(d.id); setHoraEsc(null); }}
                              className={cn('h-8 min-w-[46px] rounded-[9px] border px-2 text-[12.5px] font-semibold outline-none focus-visible:anel-foco', diaEsc === d.id ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'border-border bg-card text-foreground')}
                            >
                              {d.curto}
                            </button>
                          ))}
                        </div>
                        {opcoes.length > 0 && (
                          <div role="group" aria-label="Horário" className="mt-3 flex flex-wrap gap-2">
                            {opcoes.map((o) => (
                              <button
                                key={o.key}
                                type="button"
                                disabled={!o.sit.pode}
                                aria-pressed={horaEsc === o.key}
                                onClick={() => setHoraEsc(o.key)}
                                className={cn('flex min-w-[110px] flex-col items-start rounded-xl border-[1.5px] px-3 py-2 text-left outline-none focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-50', horaEsc === o.key ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-border bg-card')}
                              >
                                <b className="font-display text-[14px] font-bold text-foreground">{o.h.inicio}</b>
                                {o.nomeGrade && <small className="text-[11.5px] text-muted-foreground">{o.nomeGrade}</small>}
                                <small className="text-[12px] text-muted-foreground">{o.texto}</small>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
                      <small className="min-w-0 flex-1 text-[12.5px] text-muted-foreground">
                        {escolhida
                          ? `Fica com ${DIA_NOME(escolhida.h.diaSemana).toLowerCase()} às ${escolhida.h.inicio} toda semana, a partir de ${ddmm(escolhida.desde)}.`
                          : 'Escolha o dia e o horário. Sem vaga de fixo quer dizer que todas as vagas já são de alunos fixos.'}
                      </small>
                      <span className="flex gap-2">
                        <SettingsBtn kind="soft" onClick={fecharEscolha}>Cancelar</SettingsBtn>
                        <SettingsBtn
                          kind="primary"
                          aria-disabled={gravando || !escolhida || undefined}
                          onClick={() => por(mod, escolhida)}
                          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                        >
                          {gravando ? 'Gravando…' : 'Pôr horário fixo'}
                        </SettingsBtn>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {semRegra.map((c) => (
            <div key={c.id} className="mt-4 border-t border-border pt-3.5 text-[13px] text-muted-foreground">
              {c.planName && <b className="mr-1.5 font-semibold text-foreground">{c.planName}</b>}
              Este contrato não tem regra de agenda.
              {podeContratos && (
                <>
                  {' '}
                  <AppLink to={hrefFor(appUser?.tenantId, 'settings', { sub: 'contratos' })} className="rounded font-semibold text-brand-700 underline-offset-2 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
                    Abrir Contratos
                  </AppLink>
                </>
              )}
            </div>
          ))}
        </section>

        <div className="grid gap-4">
          <section className={CARD} aria-label="Esta semana">
            <h3 className={H3}>Esta semana</h3>
            <ul className="mt-2 flex flex-col">
              {mods.map((mod) => {
                // A regra é a do contrato que vale hoje na modalidade, como no marcar.
                const limite = contratoDoDia({ contratos, planos, leadId, modalidadeId: mod, dia: hoje })?.regra.aulasSemana;
                const uso = usoNaSemana({ aulas: daSemana, leadId, modalidadeId: mod });
                return (
                  <li key={mod} className={LINHA}>
                    <span className="text-[13.5px] text-foreground">{nomeMod(mod)}</span>
                    <span className="font-display text-[20px] font-bold text-foreground">
                      {trancadoHoje(mod) ? 'Trancado' : limite ? `${uso} de ${limite}` : plural(uso, 'aula', 'aulas')}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[12.5px] text-muted-foreground">De segunda a domingo. Conta o horário fixo e a aula avulsa. Aula cancelada no prazo não conta.</p>
          </section>

          {saldos.length > 0 && (
            <section className={CARD} aria-label="Reposição">
              <h3 className={H3}>Reposição</h3>
              {saldos.map(({ mod, s }) => (
                <div key={mod} data-reposicao={mod} className="mt-3 border-t border-border pt-3 first-of-type:border-t-0">
                  {saldos.length > 1 && <b className="block text-[13.5px] font-semibold text-foreground">{nomeMod(mod)}</b>}
                  <p className="text-[13.5px] text-foreground">{textoDoSaldo(s)}</p>
                  {s.livres.length > 0 && (
                    <ul className="mt-1.5 flex flex-col gap-1">
                      {s.livres.map((c) => (
                        <li key={`${c.chave}-${c.tipo}`} className="text-[12.5px] text-muted-foreground">
                          {textoDoCredito(c)}
                          {c.tipo === 'academia' && <small className="block text-[12px]">Não conta nas reposições do período.</small>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {s.futuros.length > 0 && (
                    <p className="mt-1.5 text-[12.5px] text-muted-foreground">
                      {`Mais ${s.futuros.length === 1 ? '1 crédito' : `${s.futuros.length} créditos`} a partir de ${ddmm(s.futuros[0].dia)}.`}
                    </p>
                  )}
                  {s.perdidos.map((c) => {
                    const a = quemOcupou({ c, leadId, modalidadeId: mod, grades, fixos, docs, foraDe });
                    return (
                      <p key={`p-${c.chave}-${c.tipo}`} className="mt-1.5 text-[12.5px] text-muted-foreground">
                        {a
                          ? `O crédito de ${diaCurto(c.dia)} não ficou: marcou ${comArtigo(a.dia)} na mesma semana, então só usou as aulas que tinha.`
                          : `O crédito de ${diaCurto(c.dia)} não ficou: a semana já tinha as aulas do contrato.`}
                      </p>
                    );
                  })}
                </div>
              ))}
            </section>
          )}

          <section className={CARD} aria-label="Próximas aulas">
            <h3 data-foco="proximas" tabIndex={-1} className={H3}>Próximas aulas</h3>
            {proximas.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">Nenhuma aula marcada nos próximos 14 dias.</p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {proximas.map((p) => {
                  const aula = porChave.get(p.chave);
                  const aviso = aula ? avisoDePrazo({ aula, agora: agoraT, acao: 'cancelar' }) : { noPrazo: true, texto: null };
                  return (
                    <li key={p.chave} className="border-t border-border py-2.5 first:border-t-0">
                      <div className="flex items-center justify-between gap-3">
                        <span className="min-w-0 text-[13.5px] text-foreground">
                          {quando(p.dia, p.inicio)}
                          <small className="block text-[12px] text-muted-foreground">{`${nomeMod(p.modalidadeId)} · ${p.origem === 'fixo' ? 'horário fixo' : p.origem === 'reposicao' ? 'reposição' : 'aula avulsa'}`}</small>
                        </span>
                        {p.cancelada && <span className="shrink-0 text-[12.5px] font-semibold text-rose-700 dark:text-rose-300">Cancelada pela academia</span>}
                        {podeMarcar && aula && !p.cancelada && cancelando !== p.chave && (
                          <SettingsBtn kind="soft" data-cancelar={p.chave} onClick={() => { setMsg(null); setCancelando(p.chave); }}>Cancelar</SettingsBtn>
                        )}
                      </div>
                      {podeMarcar && cancelando === p.chave && (
                        <div className="mt-2">
                          <b className="block text-[13px] font-semibold text-foreground">{`Cancelar a aula de ${quando(p.dia, p.inicio)}?`}</b>
                          {p.origem === 'fixo' && <small className="block text-[12px] text-muted-foreground">O horário fixo continua nas outras semanas.</small>}
                          {!aviso.noPrazo && (
                            <span className={AVISO}><TriangleAlert className="mt-px size-4 shrink-0" aria-hidden="true" />{aviso.texto}</span>
                          )}
                          <span className="mt-2 flex gap-2">
                            <SettingsBtn autoFocus onClick={() => { setCancelando(null); focar(`[data-cancelar="${p.chave}"]`); }}>Manter</SettingsBtn>
                            <SettingsBtn kind="soft" aria-disabled={ocupado} onClick={() => cancelar(p)} className="text-rose-700 dark:text-rose-300">
                              {gravando ? 'Cancelando…' : 'Cancelar a aula'}
                            </SettingsBtn>
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={CARD} aria-label="Histórico">
            <h3 className={H3}>Histórico</h3>
            {historico.length === 0 ? (
              <p className="mt-2 text-[13px] text-muted-foreground">Nenhuma aula registrada ainda.</p>
            ) : (
              <ul className="mt-2 flex flex-col">
                {historico.map(({ d, r }) => (
                  <li key={d.id} className={LINHA}>
                    <span className="min-w-0 text-[13.5px] text-foreground">
                      {quando(d.dia, d.inicio)}
                      <small className="block text-[12px] text-muted-foreground">{`${nomeMod(d.modalidadeId)} · ${r.origem === 'fixo' ? 'horário fixo' : r.origem === 'reposicao' ? 'reposição' : 'aula avulsa'}`}</small>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[12.5px] text-muted-foreground">
                      {r.origem === 'reposicao' && <span className={CHIP}>Reposição</span>}
                      {r.excecao && <span className={CHIP}>Exceção</span>}
                      {estadoDoHistorico(d, r)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
