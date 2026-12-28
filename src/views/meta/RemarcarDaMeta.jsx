// O Remarcar da Meta diária na STRONIX Gestão, e o "Agendar próxima tentativa"
// depois do Não compareceu: a janela em passos do Agendar da ficha, que já abre
// no dia e horário. O resto (tipo, modalidade e professor) vem do agendamento e
// se muda pelos passos. Quem grava é o handleReschedule do useMetaDiaria, com as
// regras do RescheduleModal: um professor só, e o freepass decidido sozinho.
import { useEffect, useRef, useState } from 'react';
import { CalendarDays, Dumbbell, MapPin } from 'lucide-react';
import { Textarea } from '../../components/gestao/textarea.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useRegistrosDosHorarios } from '../../hooks/useRegistrosDosHorarios.js';
import { TIPOS_DE_HORARIO, chaveDoDia, horariosDoDia, horariosPara, livresNoDia } from '../../lib/agenda/horariosExp.js';
import { dataDe, faltaNoQuando, horasLivresDo, instanteDe } from '../../lib/agendarGestao.js';
import { AULA_STATUS } from '../../lib/aulas.js';
import { calendarDaysBetween, getSafeDateOrNull } from '../../lib/dates.js';
import { metaFreepassChoice, readMetaFreepassData } from '../../lib/freepassMetaWrites.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorNameById, professorsForModality } from '../../lib/professores.js';
import { freepassChoiceText } from '../../lib/visitante.js';
import { dayRefText } from '../../lib/whenPicker.js';
import { Calendario, Horarios } from '../ficha/DiaEHora.jsx';
import { Aviso, Grupo, JanelaDaFicha, Linha, Opcao, Passos, TituloDoPasso } from '../ficha/JanelaDaFicha.jsx';

const NENHUM = [];
const NOMES = { tipo: 'O quê', mod: 'Modalidade', quando: 'Dia e horário', prof: 'Professor', fim: 'Conferir' };
const DIAS_LIDOS = 60;

export function RemarcarDaMeta({ lead, tipoAtual, dataAtual, depoisDaFalta = false, onConfirm, onFechar, db, appUser, freepassOn }) {
  const { modalities, professores, freepassTypes, units, horariosExperimental, horariosVisita } = useGeneralConfig();
  const mods = modalities || NENHUM;
  const agora = new Date();
  const hoje = chaveDoDia(agora);
  const [tipo, setTipo] = useState(tipoAtual === 'aula_experimental' ? 'aula' : 'visita');
  const [mod, setMod] = useState(lead.appointmentModality || '');
  const [prof, setProf] = useState(lead.appointmentSoloTraining ? SOLO_TRAINING : lead.appointmentProfessorId || '');
  const [dia, setDia] = useState(null);
  const [hora, setHora] = useState(null);
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(false);
  const aula = tipo === 'aula';
  const unidade = lead.appointmentUnit || null;

  // ── Os passos ──
  const passos = aula ? ['tipo', 'mod', 'quando', 'prof', 'fim'] : ['tipo', 'quando', 'fim'];
  const [passo, setPasso] = useState('quando');
  const atual = passos.includes(passo) ? passo : 'quando';
  const topoRef = useRef(null);
  const andou = useRef(false);
  useEffect(() => { if (andou.current) topoRef.current?.focus(); }, [atual]);
  const ir = (p) => { andou.current = true; setPasso(p); };

  // ── Os horários cadastrados da modalidade ou da unidade ──
  const tipoDoHorario = aula ? TIPOS_DE_HORARIO.AULA : TIPOS_DE_HORARIO.VISITA;
  const horarios = horariosPara({ horarios: (aula ? horariosExperimental : horariosVisita) || NENHUM, tipo: tipoDoHorario, modalidade: mod.trim(), unidade, modalities: mods, units });
  const daLista = horarios.length > 0;
  const [diasLidos, setDiasLidos] = useState(DIAS_LIDOS);
  const lerAte = (d) => setDiasLidos((n) => Math.max(n, calendarDaysBetween(new Date(), dataDe(d)) + 1));
  const { registros, erro } = useRegistrosDosHorarios({ db, enabled: daLista, dias: diasLidos });
  // O agendamento que sai não ocupa o horário novo.
  const ignorarIds = (registros || NENHUM).filter((r) => r.leadId === lead.id && r.status === AULA_STATUS.AGENDADA).map((r) => r.id);
  const linhasDe = (d) => horariosDoDia({ horarios, dia: dataDe(d), registros: registros || NENHUM, agora, tipo: tipoDoHorario, modalities: mods, units, ignorarIds });
  const linhaEscolhida = daLista && dia && hora ? linhasDe(dia).find((l) => l.horario.inicio === hora) : null;
  const faltaQuando = (em) => faltaNoQuando({ aulas: [{ d: dia, h: hora }], linhasDe: daLista ? linhasDe : null, lendo: registros === null, erro: Boolean(erro), agora: em });
  const fechado = (d) => daLista && (registros === null ? !linhasDe(d).some((l) => l.estado !== 'passou') : !livresNoDia(linhasDe(d)));
  const escolherDia = (d) => {
    lerAte(d);
    setDia(d);
    const serve = hora && (daLista ? linhasDe(d).some((l) => l.horario.inicio === hora && l.estado === 'livre') : instanteDe(d, hora) > agora);
    if (!serve) setHora(null);
  };
  const trocar = (mudar, proximo) => { mudar(); setDia(null); setHora(null); ir(proximo); };

  // ── O freepass, lido uma vez; a gravação lê de novo ──
  const [fp, setFp] = useState(null);
  useEffect(() => {
    if (!freepassOn) return undefined;
    let vivo = true;
    readMetaFreepassData(db, lead.id)
      .then((d) => { if (vivo) setFp(d); })
      .catch((err) => { console.error('readMetaFreepassData', err); if (vivo) setFp({ error: true }); });
    return () => { vivo = false; };
  }, [freepassOn, db, lead.id]);
  const freepassTexto = () => {
    if (!fp) return 'Conferindo o freepass…';
    if (fp.error) return 'Não deu para conferir o freepass. A remarcação confere de novo ao gravar.';
    const { choice } = metaFreepassChoice({
      lead, freepasses: fp.freepasses, records: fp.records, types: freepassTypes, modalities: mods, modalidadeName: mod.trim() || null,
      appUser, at: instanteDe(dia, hora), afterNoShow: depoisDaFalta, now: agora,
    });
    return freepassChoiceText(choice, mod.trim() || 'a modalidade');
  };

  // ── Gravar ──
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  const gravar = async () => {
    if (faltaQuando(new Date())) { ir('quando'); return; }
    const sozinho = prof === SOLO_TRAINING;
    const professorId = aula && !sozinho && prof ? prof : null;
    setSalvando(true);
    await onConfirm(
      instanteDe(dia, hora), obs, aula ? 'aula_experimental' : 'visita', aula ? mod.trim() : null, null,
      professorId, professorId ? professorNameById(professores, professorId) : null, aula && sozinho, linhaEscolhida?.horario || null,
    );
    if (vivo.current) setSalvando(false);
  };

  // ── Os textos ──
  const falta = atual === 'quando' || atual === 'fim' ? faltaQuando(agora) : '';
  const em = getSafeDateOrNull(dataAtual);
  const contexto = depoisDaFalta ? `Não compareceu${em ? ` ${dayRefText(em, agora)}` : ''}.` : em ? `${tipoAtual === 'aula_experimental' ? 'Aula' : 'Visita'} marcada para ${dayRefText(em, agora)}.` : 'Sem horário marcado.';
  const nomeDoProf = prof === SOLO_TRAINING ? SOLO_TRAINING_LABEL : prof ? professorNameById(professores, prof) || 'Professor' : 'Sem professor';
  const dm = dia ? `${dia.slice(8)}/${dia.slice(5, 7)}` : '';
  const valores = { tipo: aula ? 'Aula' : 'Visita', mod: mod || 'Sem modalidade', quando: hora ? `${dm}, ${hora}` : '', prof: nomeDoProf };
  const i = passos.indexOf(atual);
  // Do dia e horário vai direto a conferir; o professor já vem do agendamento.
  const seguinte = atual === 'quando' ? (aula && !prof ? 'prof' : 'fim') : passos[i + 1];
  const lista = professorsForModality(professores, mods, mod);
  const opcoesDeProf = [...lista.map((p) => [p.id, p.nome]), [SOLO_TRAINING, SOLO_TRAINING_LABEL]];

  return (
    <JanelaDaFicha
      titulo={depoisDaFalta ? 'Agendar próxima tentativa' : `Remarcar ${aula ? 'aula experimental' : 'visita'}`} sub={`${lead.name || 'Lead sem nome'}. ${contexto}`}
      assunto={aula ? 'laranja' : 'azul'} Icone={aula ? Dumbbell : MapPin} tamanho="larga"
      botao={atual !== 'fim' ? 'Continuar' : depoisDaFalta ? 'Agendar tentativa' : 'Remarcar'} falta={falta} salvando={salvando}
      voltar={atual === 'fim' ? 'Voltar' : depoisDaFalta ? 'Agora não' : 'Cancelar'} onVoltar={() => (atual === 'fim' ? ir('quando') : onFechar())} onFechar={onFechar}
      onConfirmar={() => (atual === 'fim' ? gravar() : ir(seguinte))}
    >
      <Passos passos={passos} atual={atual} nomes={NOMES} valores={valores} onIr={ir} />
      <div key={atual} data-falta={falta ? '' : undefined} className="flex animate-in flex-col gap-4 duration-200 fade-in-0 slide-in-from-right-2 sm:min-h-[min(400px,calc(100dvh-300px))]">
        {atual === 'tipo' && (
          <>
            <TituloDoPasso ref={topoRef}>O que marcar?</TituloDoPasso>
            <Grupo>
              <Opcao nome="Aula experimental" Icone={Dumbbell} assunto="laranja" ligada={aula} onClick={() => (aula ? ir('mod') : trocar(() => setTipo('aula'), 'mod'))} />
              <Opcao nome="Visita" nota={unidade} Icone={MapPin} assunto="azul" ligada={!aula} onClick={() => (aula ? trocar(() => setTipo('visita'), 'quando') : ir('quando'))} />
            </Grupo>
          </>
        )}
        {atual === 'mod' && (
          <>
            <TituloDoPasso ref={topoRef}>Aula de qual modalidade?</TituloDoPasso>
            {mods.length ? <Grupo>{mods.map((m) => <Opcao key={m.id} nome={m.name} ligada={mod === m.name} onClick={() => (mod === m.name ? ir('quando') : trocar(() => { setMod(m.name); setProf(''); }, 'quando'))} />)}</Grupo>
              : <Aviso>Nenhuma modalidade cadastrada. Cadastre em Configurações, Academia, Modalidades e unidades.</Aviso>}
          </>
        )}
        {atual === 'quando' && (
          <>
            <TituloDoPasso ref={topoRef} nota={daLista ? `Só aparecem os horários de ${aula ? `aula experimental de ${mod}` : `visita da unidade ${unidade}`}. Fora da lista, encaixe pela Agenda diária.` : null}>Que dia e horário?</TituloDoPasso>
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <Calendario valor={dia} min={hoje} hoje={hoje} fechado={fechado} onEscolher={escolherDia} onMes={lerAte} />
              <Horarios dia={dia} hora={hora} onEscolher={setHora} linhas={daLista && dia ? linhasDe(dia) : null} horas={dia && !daLista ? horasLivresDo(dia, agora) : NENHUM} lendo={registros === null} erro={Boolean(erro)} />
            </div>
          </>
        )}
        {atual === 'prof' && (
          <>
            <TituloDoPasso ref={topoRef}>Quem dá a aula?</TituloDoPasso>
            <Grupo>{opcoesDeProf.map(([id, nome]) => <Opcao key={id} nome={nome} ligada={prof === id} onClick={() => { setProf(id); ir('fim'); }} />)}</Grupo>
          </>
        )}
        {atual === 'fim' && (
          <>
            <TituloDoPasso ref={topoRef}>Está tudo certo?</TituloDoPasso>
            <Grupo>
              <Linha nome={aula ? 'Aula' : 'Unidade'}>{aula ? mod || 'Sem modalidade' : unidade || 'Sem unidade'}</Linha>
              <Linha nome="Quando"><span className="font-semibold">{dia && <span className="inline-block first-letter:uppercase">{dataDe(dia).toLocaleDateString('pt-BR', { weekday: 'long' })}</span>}, {dm}, às {hora}</span></Linha>
              {aula && <Linha nome="Professor">{nomeDoProf}</Linha>}
            </Grupo>
            {aula && freepassOn && <p data-slot="freepass-line" className="flex items-start gap-2 px-1 text-[14px] leading-5 text-muted-foreground"><CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{freepassTexto()}</p>}
            <Textarea aria-label="Observação" placeholder="Observação, se quiser" rows={2} value={obs} onChange={(e) => setObs(e.target.value)} className="min-h-0 resize-none rounded-[20px] border-0 bg-muted px-4 py-3 text-[16px] shadow-none md:text-[15px] dark:bg-muted" />
          </>
        )}
      </div>
    </JanelaDaFicha>
  );
}
