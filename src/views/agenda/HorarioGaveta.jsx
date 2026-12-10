// A gaveta de um horário de aula experimental ou de visita, na vista
// "Experimentais e visitas" da Agenda diária. Segue a gaveta das aulas
// (AulaGaveta), pela regra do Johnny para toda a agenda (10/12/2026): abre ao
// lado, cada pessoa com o círculo das iniciais, a barra de pesquisa já aberta
// para pôr alguém (sem botão embaixo) e o Cancelar para tirar a pessoa.
//
// Pôr alguém: escolher na busca e "Agendar <nome>" abre a ficha com o Agendar já
// no horário (state `encaixe` com o horarioId), onde se escolhe o professor e se
// confirma. Tirar: o Cancelar grava pelo tirarDoHorario (o Cancelou da Meta).
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { hrefFor } from '../../lib/routes.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { isClientLead } from '../../lib/leads.js';
import { searchPeople } from '../../lib/globalSearch.js';
import { MODULES, hasModule } from '../../lib/modules.js';
import { useLeadSearch } from '../../hooks/useLeadSearch.js';
import { DURACAO_DO_REGISTRO, horaDe, TIPOS_DE_HORARIO } from '../../lib/agenda/horariosExp.js';
import { diaPorExtenso, pedidoDoHorario } from '../../lib/agenda/encaixe.js';
import { REGISTRO_MUDOU, tirarDoHorario } from '../../lib/agenda/tirarDoHorarioWrites.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { SettingsBtn } from '../settings/settingsBits.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const STATUS = { agendada: 'Marcado', attended: 'Compareceu', no_show: 'Não veio' };
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const primeiroNome = (nome) => String(nome || 'Lead').trim().split(/\s+/)[0];
const BUSCA = 'block h-10 w-full rounded-[10px] border border-border bg-card px-3 text-[14px] text-foreground outline-none focus-visible:anel-foco';
const H4 = 'mb-2 font-display text-[14px] font-semibold text-foreground';
const dataDe = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);

export function HorarioGaveta({ aberto, appUser, db, agora, onClose }) {
  const navigate = useNavigate();
  const tituloRef = useRef(null);
  const corpoRef = useRef(null);
  const [busca, setBusca] = useState('');
  const [escolhido, setEscolhido] = useState(null);
  const [confirmando, setConfirmando] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState(null);
  const visita = aberto.tipo === TIPOS_DE_HORARIO.VISITA;
  // O pedido sai só do horário livre que não começou, para quem agenda (login vinculado).
  const pedido = appUser?.authUid ? pedidoDoHorario(aberto, agora) : null;
  const { candidates, loading } = useLeadSearch({ db, query: pedido ? busca : '', candidatePageSize: 60 });
  // Quem não abre Leads (o professor) acha só clientes, como na busca do topo.
  const soClientes = !can(appUser, ACTIONS.TELA_LEADS);
  const resultados = pedido && busca.trim()
    ? searchPeople(candidates, busca, { limit: 8, include: soClientes ? isClientLead : null }).results.map(({ lead }) => lead)
    : [];
  // Tirar é de quem marca na agenda, como o Cancelar da aula, enquanto o
  // compromisso não passou e não tem desfecho.
  const podeTirar = Boolean(appUser?.authUid) && can(appUser, ACTIONS.AGENDA_MARCAR);
  const tiravel = (r) => {
    const at = dataDe(r.scheduledFor);
    return podeTirar && r.status === 'agendada' && at && at.getTime() + DURACAO_DO_REGISTRO * 60_000 > agora.getTime();
  };
  const oQue = visita ? 'visita' : 'aula experimental';

  const focarTitulo = () => setTimeout(() => tituloRef.current?.focus(), 0);
  const levarParaAgendar = () => {
    if (!pedido || !escolhido) return;
    const destino = hrefFor(appUser?.tenantId, 'ficha', { leadId: escolhido.id });
    if (!destino) return;
    navigate(destino, { state: { encaixe: pedido } });
  };
  const manter = (id) => {
    setConfirmando(null);
    setTimeout(() => corpoRef.current?.querySelector(`[data-tirar="${id}"]`)?.focus(), 0);
  };
  async function tirar(r) {
    if (gravando) return;
    setGravando(true);
    setMsg(null);
    try {
      await tirarDoHorario({ db, appUser, registro: r, freepassOn: hasModule(appUser?.tenantModules, MODULES.FALTOSOS) });
      setConfirmando(null);
      setMsg({ texto: `${visita ? 'Visita' : 'Aula'} de ${primeiroNome(r.leadName)} cancelada. A vaga ficou livre.` });
      focarTitulo();
    } catch (err) {
      if (err?.code !== REGISTRO_MUDOU) console.error(err);
      setMsg({
        texto: err?.code === REGISTRO_MUDOU ? 'Esse agendamento mudou em outra tela. Confira a ficha.' : 'Não deu para gravar. Tente de novo.',
        erro: true,
      });
    } finally {
      setGravando(false);
    }
  }

  const status = msg?.texto ?? (escolhido && pedido
    ? `Abre a ficha de ${primeiroNome(escolhido.name)} com o Agendar já neste horário.${visita ? ' Lá é só confirmar.' : ' Lá você escolhe o professor e confirma.'}`
    : '');

  return (
    // A gaveta ao lado, como a das aulas (AulaGaveta): sem fundo escuro e
    // sem prender o foco, para o quadro continuar clicável (Johnny, 10/12/2026).
    <Sheet open modal={false} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onOpenAutoFocus={(e) => { e.preventDefault(); tituloRef.current?.focus(); }}
        className="z-[130] w-full gap-0 border-border bg-white p-0 sm:max-w-[520px] dark:bg-ink-900"
      >
        <header className="flex items-start justify-between gap-3 border-b border-border px-6 pb-3.5 pt-5">
          <div>
            <SheetTitle ref={tituloRef} tabIndex={-1} className="font-display text-[20px] font-bold leading-tight text-foreground outline-none">
              {aberto.titulo}
            </SheetTitle>
            <SheetDescription className="mt-1 text-[13px] text-muted-foreground">
              {`${diaPorExtenso(aberto.inicio, agora)}, ${horaDe(aberto.inicio)}`}
              {!aberto.encaixe && ` · ${aberto.ocupantes.length} de ${plural(aberto.vagas, 'vaga', 'vagas')}`}
            </SheetDescription>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-8 place-items-center rounded-[9px] text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco">
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div ref={corpoRef} className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-y-contain px-6 py-4">
          {pedido && (
            <div>
              <label htmlFor="exp-busca-pessoa" className="mb-1.5 block text-[12.5px] font-semibold text-foreground">Marcar pessoa</label>
              <input
                id="exp-busca-pessoa"
                type="search"
                autoComplete="off"
                placeholder={soClientes ? 'Buscar cliente' : 'Buscar lead ou cliente'}
                value={busca}
                onChange={(e) => { setBusca(e.target.value); setEscolhido(null); setMsg(null); }}
                aria-describedby="exp-busca-dica"
                className={BUSCA}
              />
              <p id="exp-busca-dica" className="mb-2 mt-1.5 text-[12px] text-muted-foreground">
                {soClientes ? 'Só aparecem clientes. ' : ''}Digite ao menos duas letras do nome ou o telefone.
              </p>
              {resultados.length > 0 ? (
                <ul aria-label="Resultados" className="flex flex-col gap-1">
                  {resultados.map((lead) => (
                    <li key={lead.id}>
                      <button
                        type="button"
                        aria-pressed={escolhido?.id === lead.id}
                        onClick={() => { setEscolhido(lead); setMsg(null); }}
                        className={cn(
                          'grid w-full grid-cols-[32px_minmax(0,1fr)] items-center gap-2.5 rounded-xl border-[1.5px] px-3 py-2.5 text-left text-[13.5px] outline-none focus-visible:anel-foco',
                          escolhido?.id === lead.id ? 'border-brand-600 bg-brand-50 dark:bg-brand-500/10' : 'border-transparent hover:bg-muted',
                        )}
                      >
                        <span className="grid size-8 place-items-center rounded-full bg-muted font-display text-[12px] font-semibold text-muted-foreground" aria-hidden="true">{iniciais(lead.name)}</span>
                        <span className="min-w-0">
                          <b className="block truncate font-semibold text-foreground">{lead.name || 'Sem nome'}</b>
                          <small className="block text-[12px] text-muted-foreground">{isClientLead(lead) ? 'Cliente' : lead.status === 'Perda' ? 'Lead perdido' : 'Lead'}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : busca.trim().length >= 2 && !loading ? (
                <p className="text-[12.5px] text-muted-foreground">Ninguém encontrado.</p>
              ) : null}
            </div>
          )}

          <section aria-label="Marcados">
            <h4 className={H4}>Marcados <small className="font-sans text-[12.5px] font-medium text-muted-foreground">{aberto.ocupantes.length}</small></h4>
            {aberto.ocupantes.length === 0 ? (
              <p className="rounded-xl border-[1.5px] border-dashed border-border px-3 py-2.5 text-[12.5px] text-muted-foreground">Ninguém marcado neste horário.</p>
            ) : (
              <ul className="flex flex-col">
                {aberto.ocupantes.map((r) => {
                  const at = dataDe(r.scheduledFor);
                  const profs = Array.isArray(r.professorNames) && r.professorNames.length ? r.professorNames.filter(Boolean) : [r.professorName].filter(Boolean);
                  const fora = aberto.horario && at && at.getTime() !== aberto.inicio.getTime();
                  const detalhe = [
                    at ? (fora ? `Encaixe às ${horaDe(at)}` : horaDe(at)) : null,
                    profs.length ? profs.join(', ') : r.soloTraining ? 'Treina sozinho' : null,
                  ].filter(Boolean).join(' · ');
                  const pode = tiravel(r);
                  return (
                    <li key={r.id} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-2.5 border-t border-border py-2 first:border-t-0">
                      <span className="grid size-8 place-items-center rounded-full bg-muted font-display text-[12px] font-semibold text-muted-foreground" aria-hidden="true">{iniciais(r.leadName)}</span>
                      <span className="min-w-0 text-[13.5px]">
                        {r.leadId
                          ? <LeadLink leadId={r.leadId} className="rounded font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">{r.leadName || 'Lead'}</LeadLink>
                          : <span className="font-semibold text-foreground">{r.leadName || 'Lead'}</span>}
                        {detalhe && <small className="num block text-[12px] text-muted-foreground">{detalhe}</small>}
                        {pode && confirmando === r.id && (
                          <span className="mt-2 block">
                            <b className="block font-semibold text-foreground">{`Cancelar a ${oQue} de ${primeiroNome(r.leadName)}?`}</b>
                            <small className="block text-[12px] text-muted-foreground">A vaga fica livre, e a ficha ganha uma anotação.</small>
                            <span className="mt-2 flex gap-2">
                              <SettingsBtn autoFocus onClick={() => manter(r.id)}>Manter</SettingsBtn>
                              <SettingsBtn kind="soft" aria-disabled={gravando || undefined} onClick={() => tirar(r)} className="text-rose-700 dark:text-rose-300">
                                {gravando ? 'Cancelando…' : visita ? 'Cancelar a visita' : 'Cancelar a aula'}
                              </SettingsBtn>
                            </span>
                          </span>
                        )}
                      </span>
                      {pode && confirmando !== r.id ? (
                        <SettingsBtn kind="soft" data-tirar={r.id} aria-label={`Cancelar ${r.leadName || 'Lead'}`} onClick={() => { setMsg(null); setConfirmando(r.id); }}>Cancelar</SettingsBtn>
                      ) : pode ? <span /> : (
                        <span className="text-[12px] font-semibold text-muted-foreground">{STATUS[r.status] || ''}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <footer className="flex items-center gap-2.5 border-t border-border px-6 py-3.5">
          <p role="status" className={cn('min-h-[18px] flex-1 text-[12.5px]', msg?.erro ? 'font-semibold text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>{status}</p>
          {escolhido && pedido ? (
            <>
              <SettingsBtn kind="soft" onClick={() => { setEscolhido(null); setBusca(''); }}>Cancelar</SettingsBtn>
              <SettingsBtn kind="primary" onClick={levarParaAgendar}>{`Agendar ${primeiroNome(escolhido.name)}`}</SettingsBtn>
            </>
          ) : (
            <SettingsBtn onClick={onClose}>Fechar</SettingsBtn>
          )}
        </footer>
      </SheetContent>
    </Sheet>
  );
}
