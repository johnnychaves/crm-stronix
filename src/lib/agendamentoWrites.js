// A gravação do Agendar (visita, aula experimental, mensagem e ligação). Mora
// fora da ficha porque dois caminhos agendam com a mesma regra: o Agendar da
// ficha (ScheduleWizard) e a gaveta do horário da Agenda diária, que marca a
// pessoa no horário sem abrir a ficha (Johnny, 11/12/2026).
//
// `gravarAgendamento` não mostra aviso nem mexe em tela: devolve o que
// aconteceu, e quem chama decide como dizer. { ok: true, mensagem } quando
// gravou; { ok: false, aviso } quando recusou antes de gravar (dados mudaram,
// horário ocupado), { ok: false, negado: true } sem permissão e
// { ok: false, erro } quando a gravação falhou.
import { conferirVaga, gravarVagaNoLote } from './agenda/horariosExpWrites.js';
import { planoDoEncaixe, vagasDoEncaixe } from './agenda/encaixe.js';
import { TIPOS_DE_HORARIO, nomesJuntos } from './agenda/horariosExp.js';
import { freepassChoiceFor, freepassPickMatches, leadPointsTo } from './visitante.js';
import { extraAulaRecords, freepassLaunchParts, freepassScheduleWrites, readLeadAulas } from './freepassAgendaWrites.js';
import { slotPatchFor } from './slotPatch.js';
import { AULA_STATUS, recordPlanFor } from './aulas.js';
import { normalizeAppointmentType } from './dates.js';
import { professorNameById } from './professores.js';
import { rescheduleRecordWrites } from './aulasWrites.js';
import { buildSchedulePatch, appointmentTaskOwnerFor, taskOwnerText } from './schedulePatch.js';
import { logInteractions } from './interactions.js';

// O freepass da aula pendente do lead (currentAulaId 'agendada'): o Agendar a
// move, então ela não conta como vaga ocupada nesse freepass.
export function freepassQueMove(lead, leadAulas) {
  const pendente = (lead?.currentAulaId && (leadAulas || []).find((r) => r.id === lead.currentAulaId && r.status === AULA_STATUS.AGENDADA)) || null;
  return pendente?.freepassId || null;
}

// O passo Freepass do Agendar: o que a aula da modalidade faz com o freepass
// (visitante.js). Enquanto os freepass, ou o registro da aula pendente, não
// chegaram, o passo espera. `freshId` (o "Agendar" do cartão do freepass)
// cria uma aula a mais nesse freepass, sem remarcar a pendente: a escolha só
// olha para ele, e outra modalidade não tem freepass.
export function escolhaDoFreepass({ lead, freepasses, leadAulas, freepassTypes, modalities, canLaunch }, modalidadeName, freshId = null) {
  if (freepasses === null || (lead.currentAulaId && leadAulas === null)) return { kind: 'loading' };
  const modalidadeId = (modalities || []).find((m) => m.name === modalidadeName)?.id || null;
  const freshFp = freshId ? freepasses.find((fp) => fp.id === freshId) : null;
  if (freshId && (!freshFp || freshFp.modalidadeId !== modalidadeId)) return { kind: 'avulsa', reason: 'noType' };
  return freepassChoiceFor({
    lead, freepasses: freshFp ? [freshFp] : freepasses, types: freepassTypes, modalidadeId,
    movingFreepassId: freshId ? null : freepassQueMove(lead, leadAulas),
    canLaunch: canLaunch && lead.status !== 'Perda',
  });
}

// `freepass` vem do passo Freepass do assistente (null sem o módulo): a aula
// entra no freepass que corre ('use'), nasce com um freepass novo ('launch')
// ou fica avulsa ('avulsa'). Com `fresh` (o "Agendar" do cartão do freepass,
// ou o lançamento da aba Contratos que não reaproveita a pendente), a aula é
// uma a mais: nasce no lote e não remarca a pendente. Com o módulo, o
// agendamento do lead segue o leadSlotFor (visitante.js): aponta para o
// compromisso pendente mais cedo, com ou sem freepass, e o avanço do dia põe
// os outros na Agenda no dia deles. Com `via: 'contratos'`, é o lançamento por
// aulas da aba Contratos, que já conferiu o launchCheck.
//
// `ctx`: { db, lead, appUser, canTimeline, canFreepass, freepassOn, freepasses,
// leadAulas, freepassTypes, professores, modalities, units,
// horariosExperimental, horariosVisita }.
export async function gravarAgendamento(ctx, { typeLabel, date, modalidade, professorId, soloTraining, quantidade, unidade, note: wizNote, contactOwnerId: wizOwnerId, contactOwnerName: wizOwnerName, freepass: fpPick = null, professorIds = null, horario = null, encaixe = null }) {
  const { db, lead, appUser, canTimeline, canFreepass, freepassOn, freepasses, leadAulas, freepassTypes, professores, modalities, units, horariosExperimental, horariosVisita } = ctx;
  if (!canTimeline) return { ok: false, aviso: 'Você não tem permissão para agendar neste lead.' };
  if (!(date instanceof Date) || isNaN(date.getTime())) return { ok: false, aviso: 'Selecione o dia e o horário.' };
  const appointmentType = normalizeAppointmentType(typeLabel); // 'visita' | 'aula_experimental' | null
  const isAula = appointmentType === 'aula_experimental';
  const isVisita = appointmentType === 'visita';
  // Com o freepass, a gravação reconta o freepass pelos registros. Sem os
  // dados (a aula, ou a visita que move ou fecha a aula pendente), espera.
  if (freepassOn && (isAula || isVisita) && (freepasses === null || leadAulas === null)) {
    return { ok: false, aviso: 'Ainda carregando os dados do freepass. Tente de novo em instantes.' };
  }
  // A escolha do passo é conferida com os dados de agora: outra aba pode ter
  // lançado o freepass, ou ele encheu ou foi encerrado.
  // O "Agendar" do cartão só grava a aula a mais no freepass dele ('use').
  const fresh = Boolean(fpPick?.fresh) && isAula;
  const contratos = fpPick?.via === 'contratos';
  if (fresh && !contratos && fpPick.kind !== 'use') {
    return { ok: false, aviso: 'O freepass mudou enquanto você agendava. Confira o passo Freepass.' };
  }
  const escolha = (mod, freshId) => escolhaDoFreepass({ lead, freepasses, leadAulas, freepassTypes, modalities, canLaunch: canFreepass }, mod, freshId);
  if (fpPick && !contratos && !freepassPickMatches(fpPick, escolha(modalidade, fresh ? fpPick.freepassId : null))) {
    return { ok: false, aviso: 'O freepass mudou enquanto você agendava. Confira o passo Freepass.' };
  }
  // Lançar freepass é do consultor e do gestor (canFreepass), nunca em lead perdido.
  const launchType = fpPick?.kind === 'launch' ? (freepassTypes || []).find((t) => t.id === fpPick.typeId) || null : null;
  if (fpPick?.kind === 'launch' && (!canFreepass || lead.status === 'Perda')) return { ok: false, negado: true };
  if (fpPick?.kind === 'launch' && (!launchType || launchType.ativo === false)) return { ok: false, aviso: 'Esse freepass não está mais cadastrado. Escolha de novo.' };
  const movingFreepassId = freepassQueMove(lead, leadAulas);
  try {
    const profName = (id) => (id ? professorNameById(professores, id) : null);

    let extra = '';
    if (isAula) {
      // Com o freepass, a quantidade sai do texto: quem diz quantas aulas são é o freepass.
      const q = quantidade || 1;
      extra = fpPick
        ? (modalidade ? ` (${modalidade})` : '')
        : ` (${modalidade ? modalidade + ' · ' : ''}${q} ${q === 1 ? 'aula' : 'aulas'})`;
      // Com mais de um professor (horário de experimental), o texto leva todos.
      if (professorIds?.length > 1) extra += ` · ${nomesJuntos(professorIds.map((id) => professorNameById(professores, id)))}`;
      else if (professorId) extra += ` · ${professorNameById(professores, professorId)}`;
      else if (soloTraining) extra += ' · Treina sozinho';
    } else if (isVisita && unidade) {
      extra = ` (Unidade ${unidade})`;
    }
    // Inclui o ANO: sem ele, parseAppointment assume o ano corrente e um
    // agendamento dez→jan aparece na data errada até virar o ano.
    const dateStr = date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const noteStr = (wizNote || '').trim();
    // Dono da TAREFA do dia. No contato, quem foi escolhido no passo
    // "Responsável". Na visita e na aula, quem está agendando, quando é
    // consultor e não é o dono do lead (appointmentTaskOwnerFor, em
    // lib/schedulePatch.js, a mesma regra do agendamento pelo Stronizap).
    // Gestor, professor e o dono do lead deixam a tarefa com o dono.
    const apptOwner = appointmentType ? appointmentTaskOwnerFor({ scheduler: appUser, lead }) : null;
    // Rastro do dono da TAREFA: quando ela vai para outra pessoa, só essa
    // pessoa a vê na Meta (decisão de produto). A nota é como o dono do lead
    // fica sabendo que outra pessoa vai cuidar do contato ou do compromisso.
    const contatoDelegado = !appointmentType && wizOwnerId && wizOwnerId !== lead.consultantId;
    const delegado = apptOwner ? taskOwnerText(apptOwner.name) : contatoDelegado ? taskOwnerText(wizOwnerName) : '';
    const text = `🔔 ${typeLabel} agendada${extra} p/ ${dateStr}${delegado}.` + (noteStr ? ` Obs: ${noteStr}` : '');

    // O histórico de aulas (stronix_aulas) segue a regra do Remarcar da Meta
    // Diária (recordPlanFor, em lib/aulas.js): o registro do agendamento que o
    // lead tinha fecha quando ele não vai mais acontecer (com o "Compareceu" ou
    // o "Não veio" que o lead tem, ou cancelado na troca de tipo), e o do tipo
    // novo muda de data ou nasce. Mensagem e ligação não têm registro.
    // Freepass: o lançamento reserva o id do freepass antes, para a aula 1
    // nascer nele; as aulas 2..N vão no mesmo lote da interação. A aula a
    // mais (fresh) também vai no lote, com o id reservado.
    const launch = launchType
      ? freepassLaunchParts({
          db, lead, appUser, type: launchType, modalidadeName: modalidade, via: fpPick.via, fresh,
          aulas: (fpPick.aulas || [{ date, professorId, soloTraining, professorIds }]).map((a) => ({
            scheduledFor: a.date, professorId: a.professorId || null, professorName: profName(a.professorId),
            soloTraining: Boolean(a.soloTraining), modality: modalidade || null,
            ...(Array.isArray(a.professorIds) && { professorIds: a.professorIds, professorNames: a.professorIds.map(profName) }),
          })),
        })
      : null;
    const targetId = fpPick?.kind === 'use' ? fpPick.freepassId : launch?.ref.id || null;
    const recordFields = isAula
      ? {
          professorId: professorId || null,
          professorName: profName(professorId),
          soloTraining: Boolean(soloTraining),
          modality: modalidade || null,
          scheduledFor: date,
          // Com o módulo, a aula avulsa movida sai do freepass (null).
          ...(fpPick && { freepassId: targetId }),
          // A lista vem do passo Professores (horário de experimental).
          ...(Array.isArray(professorIds) && { professorIds, professorNames: professorIds.map(profName) }),
        }
      : { unit: unidade || null, scheduledFor: date };
    const freshAula = fresh && !launch ? extraAulaRecords({ db, lead, freepassId: targetId, aulas: [recordFields] }) : [];
    // O registro do agendamento novo (fechar o que não vai acontecer, mover ou
    // abrir o do tipo novo) vai no mesmo lote do lead, como no Remarcar da
    // Meta (rescheduleRecordWrites): antes eram gravações soltas, e uma falha
    // no lote deixava o registro antigo fechado com o lead apontando para ele.
    const recordSide = !fresh && (isAula || isVisita)
      ? rescheduleRecordWrites({
          db, lead,
          plan: recordPlanFor(lead, { type: appointmentType, at: date }),
          records: await readLeadAulas(db, lead.id),
          aula: isAula ? recordFields : null,
          visita: isVisita ? recordFields : null,
        })
      : null;
    const currentAulaId = fresh
      ? (launch ? launch.extras[0] : freshAula[0]).ref.id
      : recordSide ? recordSide.currentAulaId : (lead.currentAulaId || null);

    // Horário de experimental ou de visita: a vaga é conferida de novo com os
    // dados de agora e gravada no mesmo lote. Se outra pessoa levou a vaga
    // no meio, a regra recusa o lote e nada é gravado.
    const comVaga = Boolean(horario || encaixe);
    const registroDoHorario = !comVaga ? null
      : isAula ? currentAulaId
        : recordSide?.visitaId || recordSide?.records?.find((r) => r.type === 'visita' && r.status === AULA_STATUS.AGENDADA)?.id || null;
    const tipoDoHorario = isAula ? TIPOS_DE_HORARIO.AULA : TIPOS_DE_HORARIO.VISITA;
    const vagas = [];
    if (horario) {
      const conferida = registroDoHorario
        ? await conferirVaga({ db, horario, inicio: date, aulaId: registroDoHorario, tipo: tipoDoHorario, modalities, units })
        : null;
      if (!conferida) return { ok: false, aviso: 'Esse horário acabou de ser ocupado. Escolha outro.' };
      if (conferida.n) vagas.push({ horario, n: conferida.n, inicio: date, aulaId: registroDoHorario });
    } else if (encaixe && registroDoHorario) {
      // O encaixe da Agenda (encaixe.js, opção A): uma vaga de cada horário
      // que ele cruza. O horário cheio que a pessoa confirmou fica sem vaga;
      // o que encheu depois da confirmação barra tudo.
      const plano = planoDoEncaixe({
        horarios: isAula ? horariosExperimental : horariosVisita, tipo: tipoDoHorario, at: date,
        modalidade, unidade, modalities, units,
      });
      const conferencias = await Promise.all((plano?.cruzados || []).map(async (c) => ({
        horario: c.horario, inicio: c.inicio,
        conferida: await conferirVaga({ db, horario: c.horario, inicio: c.inicio, inicioDoRegistro: date, aulaId: registroDoHorario, tipo: tipoDoHorario, modalities, units }),
      })));
      const { vagas: doEncaixe, encheu } = vagasDoEncaixe(conferencias, encaixe.aceitos);
      if (encheu.length) return { ok: false, aviso: `O horário das ${encheu[0].inicio} encheu enquanto você encaixava. Volte à Agenda e confira.` };
      vagas.push(...doEncaixe.map((v) => ({ ...v, inicio: date, aulaId: registroDoHorario })));
    } else if (encaixe) {
      return { ok: false, aviso: 'Não deu para conferir as vagas do encaixe. Tente de novo.' };
    }
    // O freepass por aulas com horários: cada aula escolheu um horário da
    // lista, e cada uma grava a vaga dela no mesmo lote. A primeira é o
    // registro do agendamento (currentAulaId), as outras nascem no lote; no
    // lançamento que não remarca a pendente (fresh), todas nascem no lote.
    const aulasComHorario = launch && (fpPick.aulas || []).some((a) => a.horarioId) ? fpPick.aulas : [];
    if (aulasComHorario.length) {
      const ids = fresh ? launch.extras.map((e) => e.ref.id) : [currentAulaId, ...launch.extras.map((e) => e.ref.id)];
      for (const [i, a] of aulasComHorario.entries()) {
        if (!a.horarioId) continue;
        const h = (horariosExperimental || []).find((x) => x.id === a.horarioId);
        const conferida = h && ids[i]
          ? await conferirVaga({ db, horario: h, inicio: a.date, aulaId: ids[i], tipo: TIPOS_DE_HORARIO.AULA, modalities, units })
          : null;
        if (!conferida) return { ok: false, aviso: `O horário da aula ${i + 1} acabou de ser ocupado. Escolha outro.` };
        if (conferida.n) vagas.push({ horario: h, n: conferida.n, inicio: a.date, aulaId: ids[i] });
      }
    }

    // A aula pendente que saiu de um freepass (para outro, para avulsa, ou
    // cancelada pela troca por visita) devolve a vaga: o freepass recalcula.
    const leftId = !fresh && (isAula || isVisita) && movingFreepassId !== targetId ? movingFreepassId : null;
    // Patch em src/lib/schedulePatch.js: mensagem e ligação mexem SÓ no
    // próximo contato; visita e aula mexem no contato E no compromisso. Vive
    // fora da view porque foi solto aqui dentro que o bug de 18/08/2026
    // nasceu, sem teste possível.
    const up = buildSchedulePatch({
      typeLabel, date, modalidade, professorId, professorName: profName(professorId), soloTraining, currentAulaId,
      quantidade, unidade, note: noteStr,
      contactOwnerId: wizOwnerId || null, contactOwnerName: wizOwnerName || null,
      appointmentOwnerId: apptOwner?.id || null, appointmentOwnerName: apptOwner?.name || null,
    });
    // Com o módulo, o freepass reconta pelos registros e o lead aponta para o
    // compromisso pendente mais cedo (leadSlotFor). O Agendar que remarca
    // parte do lead com o agendamento pedido; a aula a mais (fresh) parte do
    // lead como está, e não tira dele um agendamento mais cedo nem a aula de
    // hoje com desfecho. Quando o mais cedo é outro, a anotação fica só no
    // texto da interação.
    const leadAfter = fresh ? lead : { ...lead, ...up };
    const fpSide = freepassOn && (isAula || isVisita)
      ? await freepassScheduleWrites({ db, lead, leadAfter, freepasses, targetId, leftId, launch, extras: freshAula, currentAulaId, records: recordSide?.records })
      : null;
    // O lead que já aponta para o mais cedo não tem o agendamento mexido.
    const slot = fpSide?.slot;
    const leadAppt = !slot ? (fresh ? {} : up)
      : slot.id === currentAulaId && isAula ? up
        : leadPointsTo(lead, slot) ? {}
          : slotPatchFor({ lead: leadAfter, record: { ...slot, professorName: profName(slot.professorId) }, taskOwner: apptOwner });
    // O resumo do freepass no lead (freepassSummaryPatch), quando a gravação mexe no freepass.
    const freepassLead = fpSide ? fpSide.leadPatch : {};

    // Um lote só: a interação do agendamento (e a do lançamento), o patch do
    // lead e, pelo gancho, o registro da aula ou da visita, o freepass e as aulas 2..N.
    await logInteractions(db, lead, appUser,
      [
        {
          text,
          type: 'note',
          // Meta por VOLUME: todo agendamento criado pelo wizard conta como ação
          // de pipeline (visita/aula/mensagem/ligação) — ver lib/dailyGoal.js.
          volumeKind: appointmentType || (/liga/i.test(typeLabel) ? 'ligacao' : 'mensagem')
        },
        ...(fpSide?.notes || []),
      ],
      { ...leadAppt, ...freepassLead },
      recordSide || fpSide?.extra || vagas.length ? (batch) => {
        recordSide?.apply(batch);
        fpSide?.extra?.(batch);
        for (const v of vagas) gravarVagaNoLote(batch, { db, horario: v.horario, inicio: v.inicio, n: v.n, aulaId: v.aulaId, appUser });
      } : null
    );

    return {
      ok: true,
      dateStr,
      mensagem: launch ? `Freepass lançado. ${launch.extras.length ? 'Primeira aula' : 'Aula'} em ${dateStr}.` : `Agendamento criado para ${dateStr}.`,
    };
  } catch (e) {
    console.error(e);
    // Com o horário, a recusa da regra quase sempre é a vaga que outra pessoa levou.
    if ((horario || encaixe || fpPick?.aulas?.some((a) => a.horarioId)) && e?.code === 'permission-denied') {
      return { ok: false, aviso: encaixe ? 'Um horário que o encaixe cruza acabou de ser ocupado. Volte à Agenda e confira.' : 'Esse horário acabou de ser ocupado. Escolha outro.' };
    }
    return { ok: false, erro: 'Não foi possível salvar o agendamento.' };
  }
}
