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
import { Check, UserRound } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { isClientLead } from '../../lib/leads.js';
import { SOLO_TRAINING, SOLO_TRAINING_LABEL, professorsForModality } from '../../lib/professores.js';
import { nomesJuntos } from '../../lib/agenda/horariosExp.js';
import { FreepassStep } from '../../components/profile/FreepassStep.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';
import { useAgendarNoHorario } from '../../hooks/useAgendarNoHorario.js';

// O tom dos passos na cor do horário (a da modalidade no quadro, pelas
// variáveis que a gaveta põe), no formato dos tons do Agendar (wizardTones.js).
const TOM_DO_HORARIO = {
  text: 'text-[var(--mt)]', soft: 'bg-[var(--mbg)]', strong: 'bg-[var(--mt)]', ring: 'ring-[var(--mt)]',
  darkText: 'dark:text-[var(--mtd)]', darkSoft: 'dark:bg-[var(--mbg)]', darkRing: 'dark:ring-[var(--mtd)]',
};
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

// `fechado`: o horário encheu ('cheio') ou começou ('comecou') depois que a
// pessoa foi escolhida; o painel fica, com o motivo, e não agenda.
// `ativo`: o portão de ociosidade (listenersActive), para as leituras pararem na pausa.
export function AgendarNoHorario({ db, appUser, pessoa, aberto, pedido, fechado = null, ativo = true, agora, onFeito, onCancelar, onTrocar, onIrParaFicha }) {
  const {
    professores, modalities, visita, setFp, profs, setProfs, setQtd, gravando, msg, setMsg, painelRef, nome, modalidade, carregando, semLead,
    semHorario, escolha, fp, porAulas, falta, troca, pedeQuantidade, qtdOpcoes, quantidade, agendar, status,
  } = useAgendarNoHorario({ db, appUser, pessoa, aberto, pedido, fechado, ativo, agora, onFeito });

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
            <FreepassStep choice={escolha} values={{ modalidade, freepass: fp }} set={(_, v) => { setFp(v); setMsg(null); }} tone={TOM_DO_HORARIO} firstName={nome} />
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
