// O Agendar dentro da gaveta do horário (HorarioGaveta), na Agenda diária
// (Johnny, 11/12/2026: "a escolha do prof fica na mesma tela sem ir pra tela do
// perfil do cliente"). Depois de escolher a pessoa na busca, a aula pede o
// freepass (quando há o que escolher), os professores e, sem o Stronix 2.0, a
// quantidade de aulas (o passe livre do lead); a visita só a
// confirmação. Grava pelo gravarAgendamento, o mesmo do Agendar da ficha.
//
// Remonta por pessoa (key), porque os hooks do lead, dos freepass e dos
// registros não resetam. O freepass por aulas com mais de uma aula marca todas
// juntas, o que só o Agendar da ficha faz: aí o caminho é "Continuar na ficha".
import { useEffect, useRef, useState } from 'react';
import { Check, UserRound } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { isClientLead } from '../../lib/leads.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { ACTIONS, can } from '../../lib/acesso.js';
import { MODULES, hasModule } from '../../lib/modules.js';
import { FREEPASS_KINDS } from '../../lib/visitante.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorsForModality } from '../../lib/professores.js';
import { TIPOS_DE_HORARIO, horariosPara, nomesJuntos } from '../../lib/agenda/horariosExp.js';
import { escolhaDoFreepass, gravarAgendamento } from '../../lib/agendamentoWrites.js';
import { useLeadAoVivo } from '../../hooks/useLeadAoVivo.js';
import { useLeadFreepasses } from '../../hooks/useLeadFreepasses.js';
import { useLeadAulas } from '../../hooks/useLeadAulas.js';
import { FreepassStep } from '../../components/profile/FreepassStep.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { agendamentoQueTroca, faltaParaAgendar, freepassJaMarcado, opcoesDeQuantidade, quantidadeInicial } from '../../lib/agenda/agendarNoHorario.js';

// O tom dos passos na cor do horário (a da modalidade no quadro, pelas
// variáveis que a gaveta põe), no formato dos tons do Agendar (wizardTones.js).
const TOM_DO_HORARIO = {
  text: 'text-[var(--mt)]', soft: 'bg-[var(--mbg)]', strong: 'bg-[var(--mt)]', ring: 'ring-[var(--mt)]',
  darkText: 'dark:text-[var(--mtd)]', darkSoft: 'dark:bg-[var(--mbg)]', darkRing: 'dark:ring-[var(--mtd)]',
};
const primeiroNome = (nome) => String(nome || 'Lead').trim().split(/\s+/)[0];
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

// `fechado`: o horário encheu ('cheio') ou começou ('comecou') depois que a
// pessoa foi escolhida; o painel fica, com o motivo, e não agenda.
// `ativo`: o portão de ociosidade (listenersActive), para as leituras pararem na pausa.
export function AgendarNoHorario({ db, appUser, pessoa, aberto, pedido, fechado = null, ativo = true, agora, onFeito, onCancelar, onTrocar, onIrParaFicha }) {
  const { professores, modalities, units, freepassTypes, horariosExperimental, horariosVisita, trialClassOptions } = useGeneralConfig();
  const visita = aberto.tipo === TIPOS_DE_HORARIO.VISITA;
  const freepassOn = hasModule(appUser?.tenantModules, MODULES.FALTOSOS);
  const canFreepass = freepassOn && can(appUser, ACTIONS.FREEPASS_LANCAR);
  const lead = useLeadAoVivo({ db, leadId: pessoa.id, active: ativo });
  const freepasses = useLeadFreepasses({ db, leadId: pessoa.id, active: freepassOn && ativo });
  const leadAulas = useLeadAulas({ db, leadId: pessoa.id, active: freepassOn && ativo });
  const [fpEscolhido, setFp] = useState(null);
  const [profs, setProfs] = useState([]);
  const [qtdEscolhida, setQtd] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState(null);
  const gravandoRef = useRef(false);
  const painelRef = useRef(null);
  // A pessoa escolhida na busca: o botão dela some, e o foco vem para o painel.
  useEffect(() => { painelRef.current?.focus(); }, []);

  const nome = primeiroNome(pessoa.name);
  const modalidade = pedido.modalidade;
  // O horário da lista, como o Agendar da ficha o recebe (horariosPara).
  const horario = horariosPara({
    horarios: visita ? horariosVisita : horariosExperimental, tipo: aberto.tipo,
    modalidade, unidade: pedido.unidade, modalities, units,
  }).find((h) => h.id === pedido.horarioId) || null;
  const carregando = lead === undefined || (freepassOn && (freepasses === null || leadAulas === null));
  const semLead = lead === null;
  const semHorario = !horario;
  // Lead em Perda não vira Visitante: sem o passo Freepass, a aula é avulsa.
  const ctxEscolha = lead ? { lead, freepasses, leadAulas, freepassTypes, modalities, canLaunch: canFreepass } : null;
  const escolha = !visita && freepassOn && lead && lead.status !== 'Perda' && !carregando
    ? escolhaDoFreepass(ctxEscolha, modalidade) : null;
  const fp = fpEscolhido ?? freepassJaMarcado(escolha);
  const porAulas = fp?.kind === 'launch' && fp.typeKind === FREEPASS_KINDS.AULAS && (fp.quantity || 1) > 1;
  const falta = faltaParaAgendar({ visita, carregando, semLead, semHorario, fechado, escolha, fp, profs, porAulas });
  const troca = lead && !carregando ? agendamentoQueTroca(lead, { visita, inicio: aberto.inicio, nome, agora }) : null;
  const tone = TOM_DO_HORARIO;
  // Sem o módulo, a aula leva a quantidade (o passe livre do lead).
  const pedeQuantidade = !visita && !freepassOn;
  const qtdOpcoes = opcoesDeQuantidade(trialClassOptions, lead);
  const quantidade = pedeQuantidade ? (qtdEscolhida ?? quantidadeInicial(lead, trialClassOptions)) : null;

  async function agendar() {
    if (falta || gravandoRef.current) return;
    // O relógio da tela anda por minuto e para na pausa: confere a hora no
    // clique, como o Agendar da ficha (ScheduleWizard).
    if (aberto.inicio.getTime() <= Date.now()) {
      setMsg('Esse horário já começou. Escolha outro.');
      return;
    }
    gravandoRef.current = true;
    setGravando(true);
    setMsg(null);
    const comProfs = profs.filter((id) => id !== SOLO_TRAINING);
    const sozinho = profs.includes(SOLO_TRAINING);
    // Sem o passo (lead em Perda), a aula do módulo é avulsa, como no Agendar da ficha.
    const fpDoPedido = !visita && freepassOn ? (fp || { kind: 'avulsa' }) : null;
    const r = await gravarAgendamento({
      db, lead, appUser, canTimeline: Boolean(appUser?.authUid), canFreepass, freepassOn, freepasses, leadAulas, freepassTypes,
      professores, modalities, units, horariosExperimental, horariosVisita,
    }, {
      typeLabel: visita ? 'Visita' : 'Aula Experimental',
      date: aberto.inicio,
      modalidade: visita ? null : modalidade,
      professorId: visita ? null : comProfs[0] || null,
      soloTraining: !visita && sozinho,
      professorIds: visita ? null : comProfs,
      horario: { ...horario, tipo: aberto.tipo },
      encaixe: null,
      quantidade,
      unidade: visita ? pedido.unidade : null,
      note: '',
      contactOwnerId: null,
      contactOwnerName: null,
      freepass: fpDoPedido && {
        kind: fpDoPedido.kind,
        ...(fpDoPedido.kind === 'use' && { freepassId: fpDoPedido.freepassId, moving: fpDoPedido.moving }),
        ...(fpDoPedido.kind === 'launch' && { typeId: fpDoPedido.typeId }),
        // O freepass por aulas de uma aula nasce com esta aula marcada.
        ...(fpDoPedido.kind === 'launch' && fpDoPedido.typeKind === FREEPASS_KINDS.AULAS && {
          aulas: [{ date: aberto.inicio, professorId: comProfs[0] || null, soloTraining: sozinho, professorIds: comProfs }],
        }),
      },
    });
    gravandoRef.current = false;
    setGravando(false);
    if (r.ok) {
      const lancou = fpDoPedido?.kind === 'launch' ? ` Freepass ${fpDoPedido.label} lançado.` : '';
      onFeito(`${visita ? 'Visita' : 'Aula'} de ${nome} marcada.${lancou}`);
      return;
    }
    setMsg(r.negado ? 'Essa ação não está liberada para o seu acesso.' : r.aviso || r.erro);
  }

  const status = msg || falta || (visita ? `Marca a visita de ${nome} neste horário.` : `Marca a aula de ${nome} neste horário.`);

  return (
    <section ref={painelRef} tabIndex={-1} aria-label={`Agendar ${pessoa.name || 'Lead'}`} className="overflow-hidden rounded-2xl border border-border bg-card outline-none focus-visible:anel-foco">
      <div className="flex items-center gap-2.5 border-b border-border bg-[var(--mbg)] px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card font-display text-[12.5px] font-semibold text-[var(--mt)] dark:text-[var(--mtd)]" aria-hidden="true">{iniciais(pessoa.name)}</span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[14px] font-semibold text-foreground">{pessoa.name || 'Sem nome'}</b>
          <small className="block text-[12px] text-muted-foreground">{isClientLead(pessoa) ? 'Cliente' : pessoa.status === 'Perda' ? 'Lead perdido' : 'Lead'}</small>
        </span>
        <SettingsBtn kind="soft" onClick={onTrocar} aria-label={`Trocar ${pessoa.name || 'a pessoa'}`}>Trocar</SettingsBtn>
      </div>

      <div className="flex flex-col gap-5 px-4 py-4">
        {!visita && escolha && (
          <div>
            <FreepassStep choice={escolha} values={{ modalidade, freepass: fp }} set={(_, v) => { setFp(v); setMsg(null); }} tone={tone} firstName={nome} />
            {porAulas && (
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                {`O freepass ${fp.label} tem ${fp.quantity} aulas, que se marcam juntas na ficha.`}
              </p>
            )}
          </div>
        )}
        {!visita && !carregando && !semLead && !semHorario && !porAulas && (
          <div>
            <h3 className="text-[15px] font-semibold">Professores</h3>
            <p className="mb-3 mt-px text-[13px] text-muted-foreground">Quem vai acompanhar a aula? Pode marcar mais de um.</p>
            <EscolhaDeProfessores lista={professorsForModality(professores, modalities, modalidade)} valor={profs}
              onMudar={(v) => { setProfs(v); setMsg(null); }} modalidade={modalidade} />
          </div>
        )}
        {pedeQuantidade && !carregando && !semLead && !semHorario && (
          <div>
            <h3 className="text-[15px] font-semibold">Quantas aulas</h3>
            <p className="mb-3 mt-px text-[13px] text-muted-foreground">O que foi combinado com o aluno.</p>
            <div role="group" aria-label="Quantas aulas" className="flex flex-wrap gap-2">
              {qtdOpcoes.map((n) => {
                const on = quantidade === n;
                return (
                  <button key={n} type="button" aria-pressed={on} onClick={() => { setQtd(n); setMsg(null); }}
                    className={cn(
                      'inline-flex h-10 items-center rounded-full border-[1.5px] px-4 text-[13.5px] font-semibold outline-none transition-colors focus-visible:anel-foco',
                      on ? 'border-[var(--mt)] bg-[var(--mbg)] text-foreground dark:border-[var(--mtd)]' : 'border-border bg-card text-foreground hover:bg-muted',
                    )}>
                    {`${n} ${n === 1 ? 'aula' : 'aulas'}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {troca && !fechado && (
          <p className="rounded-xl border border-border bg-muted px-3 py-2.5 text-[12.5px] text-foreground">{troca.texto}</p>
        )}
        {visita && !carregando && !semLead && !semHorario && (
          <p className="text-[13px] text-muted-foreground">{`A visita de ${nome} fica marcada na unidade ${pedido.unidade}.`}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2.5 border-t border-border px-4 py-3">
        <p role="status" className={cn('min-h-[18px] flex-1 text-[12.5px]', msg || fechado ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{status}</p>
        <SettingsBtn kind="soft" onClick={onCancelar}>Cancelar</SettingsBtn>
        {porAulas ? (
          <SettingsBtn kind="primary" onClick={onIrParaFicha}>Continuar na ficha</SettingsBtn>
        ) : (
          <SettingsBtn kind="primary" aria-disabled={Boolean(falta) || gravando || undefined} onClick={agendar}>
            {gravando ? 'Agendando…' : troca ? `Remarcar ${nome}` : `Agendar ${nome}`}
          </SettingsBtn>
        )}
      </div>
    </section>
  );
}

// Os professores em pílulas, que cabem na gaveta (o passo da ficha tem
// cartões em três colunas). "Treina sozinho" não junta com professor.
function EscolhaDeProfessores({ lista, valor, onMudar, modalidade }) {
  const sel = Array.isArray(valor) ? valor : [];
  const sozinho = sel.includes(SOLO_TRAINING);
  const alternar = (id) => {
    if (id === SOLO_TRAINING) { onMudar(sozinho ? [] : [SOLO_TRAINING]); return; }
    const sem = sel.filter((x) => x !== SOLO_TRAINING);
    onMudar(sem.includes(id) ? sem.filter((x) => x !== id) : [...sem, id]);
  };
  const nomes = sozinho ? [SOLO_TRAINING_LABEL] : sel.map((id) => lista.find((p) => p.id === id)?.nome).filter(Boolean);
  const pilula = (id, rotulo, sigla) => {
    const on = sel.includes(id);
    return (
      <button key={id} type="button" role="checkbox" aria-checked={on} onClick={() => alternar(id)}
        className={cn(
          'inline-flex h-10 items-center gap-2 rounded-full border-[1.5px] pl-1.5 pr-3.5 text-[13.5px] font-semibold outline-none transition-colors focus-visible:anel-foco',
          on ? 'border-[var(--mt)] bg-[var(--mbg)] text-foreground dark:border-[var(--mtd)]' : 'border-border bg-card text-foreground hover:bg-muted',
        )}>
        <span className={cn('grid size-7 place-items-center rounded-full font-display text-[11px]',
          on ? 'bg-[var(--mt)] text-white dark:bg-[var(--mtd)] dark:text-ink-950' : 'bg-muted text-muted-foreground')} aria-hidden="true">
          {on ? <Check size={14} /> : sigla}
        </span>
        {rotulo}
      </button>
    );
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div role="group" aria-label="Professores" className="flex flex-wrap gap-2">
        {lista.map((p) => pilula(p.id, p.nome, iniciais(p.nome)))}
        {pilula(SOLO_TRAINING, SOLO_TRAINING_LABEL, <UserRound size={14} />)}
      </div>
      {lista.length === 0 && (
        <p className="text-[12.5px] text-muted-foreground">{`Nenhum professor cadastrado para ${modalidade}. Marque "Treina sozinho" ou cadastre um em Configurações, Equipe.`}</p>
      )}
      {nomes.length > 0 && (
        <p className="text-[12.5px] text-muted-foreground">Fica com <span className="font-semibold text-foreground">{nomesJuntos(nomes)}</span>.</p>
      )}
    </div>
  );
}
