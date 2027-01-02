// Um horário de aula experimental ou de visita aberto na Agenda diária: a busca
// para marcar alguém, quem está marcado e o Cancelar. Dividido pela gaveta do
// Stronilead (HorarioGaveta) e pela da STRONIX Gestão.
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { hrefFor } from '../lib/routes.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { registroDoProfessor } from '../lib/aulas.js';
import { diaEmBrasilia, diasEntre, hojeEmBrasilia } from '../lib/faltosos/dias.js';
import { isClientLead } from '../lib/leads.js';
import { searchPeople } from '../lib/globalSearch.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { useLeadSearch } from './useLeadSearch.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { estiloDaModalidade } from '../lib/agenda/quadro.js';
import { DURACAO_DO_REGISTRO, TIPOS_DE_HORARIO } from '../lib/agenda/horariosExp.js';
import { pedidoDoHorario } from '../lib/agenda/encaixe.js';
import { REGISTRO_MUDOU, tirarDoHorario } from '../lib/agenda/tirarDoHorarioWrites.js';

// Até quantos dias depois da aula o recado ainda entra (o mesmo de api/_coachAulasRegras.js).
const RECADO_DIAS = 7;
const primeiroNome = (nome) => String(nome || 'Lead').trim().split(/\s+/)[0];
const dataDe = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);

export function useHorarioAberto({ aberto, appUser, db, agora }) {
  const navigate = useNavigate();
  const tituloRef = useRef(null);
  const corpoRef = useRef(null);
  const [busca, setBusca] = useState('');
  // A pessoa escolhida e o pedido do horário naquele instante: o painel do
  // Agendar fica aberto mesmo que o horário encha ou comece depois, e diz por quê.
  const [escolha, setEscolha] = useState(null);
  const escolhido = escolha?.lead || null;
  const [confirmando, setConfirmando] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [msg, setMsg] = useState(null);
  const visita = aberto.tipo === TIPOS_DE_HORARIO.VISITA;
  const { modalities } = useGeneralConfig();
  // A cor do horário é a do quadro: a da modalidade, e cinza na visita.
  const cor = estiloDaModalidade(visita ? null : (modalities || []).find((m) => m.name === aberto.modalidade)?.id, modalities);
  const livres = Math.max(0, aberto.vagas - aberto.ocupantes.length);
  // O pedido sai só do horário livre que não começou, para quem agenda (login vinculado).
  const pedido = appUser?.authUid ? pedidoDoHorario(aberto, agora) : null;
  const setEscolhido = (lead) => setEscolha(lead ? { lead, pedido } : null);
  const { candidates, loading } = useLeadSearch({ db, query: pedido ? busca : '', candidatePageSize: 60 });
  // Quem não abre Leads (o professor) acha só clientes, como na busca do topo.
  const soClientes = !can(appUser, ACTIONS.TELA_LEADS);
  const resultados = pedido && busca.trim()
    ? searchPeople(candidates, busca, { limit: 8, include: soClientes ? isClientLead : null }).results.map(({ lead }) => lead)
    : [];
  // Quem já está neste horário aparece, mas não se marca de novo (duplicaria
  // a anotação e o volume na Meta).
  const jaMarcados = new Set(aberto.ocupantes.filter((r) => r.status !== 'cancelled').map((r) => r.leadId).filter(Boolean));
  const fechado = escolha && !pedido ? (aberto.inicio.getTime() <= agora.getTime() ? 'comecou' : 'cheio') : null;
  // Tirar é de quem marca na agenda, como o Cancelar da aula, enquanto o
  // compromisso não passou e não tem desfecho.
  const podeTirar = Boolean(appUser?.authUid) && can(appUser, ACTIONS.AGENDA_MARCAR);
  const tiravel = (r) => {
    const at = dataDe(r.scheduledFor);
    return podeTirar && r.status === 'agendada' && at && at.getTime() + DURACAO_DO_REGISTRO * 60_000 > agora.getTime();
  };
  // O recado da experimental (só a Gestão mostra): de quem deu a aula ou de quem
  // marca na agenda, do começo dela até RECADO_DIAS depois. O servidor confere de novo.
  const [recado, setRecado] = useState(null);
  const contavel = (r) => {
    const at = dataDe(r.scheduledFor);
    if (!appUser?.authUid || visita || !r.leadId || r.status === 'cancelled' || !at || at > agora) return false;
    if (diasEntre(diaEmBrasilia(at), hojeEmBrasilia(agora)) > RECADO_DIAS) return false;
    if (can(appUser, ACTIONS.AGENDA_MARCAR)) return true;
    return can(appUser, ACTIONS.TELA_AGENDA) && registroDoProfessor(r, appUser.professorId);
  };
  const oQue = visita ? 'visita' : 'aula experimental';

  const focarTitulo = () => setTimeout(() => tituloRef.current?.focus(), 0);
  const levarParaAgendar = () => {
    if (!escolhido) return;
    const destino = hrefFor(appUser?.tenantId, 'ficha', { leadId: escolhido.id });
    if (!destino) return;
    // O horário que começou ou encheu depois da escolha não vai junto: a ficha
    // abre sem ele, e lá se escolhe outro (code review de 11/12/2026).
    navigate(destino, pedido ? { state: { encaixe: pedido } } : undefined);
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

  const status = msg?.texto ?? '';
  const desistir = () => {
    setEscolhido(null);
    // Com o horário fechado a busca some: o foco volta ao título.
    if (!pedido) { focarTitulo(); return; }
    setTimeout(() => document.getElementById('exp-busca-pessoa')?.focus(), 0);
  };
  const contou = (texto) => {
    setRecado(null);
    setMsg({ texto });
    focarTitulo();
  };
  const agendou = (texto) => {
    setEscolhido(null);
    setBusca('');
    setMsg({ texto });
    focarTitulo();
  };

  return {
    tituloRef, corpoRef, busca, setBusca, escolha, escolhido, confirmando, setConfirmando, gravando, msg, setMsg, visita, cor, livres, pedido,
    setEscolhido, loading, soClientes, resultados, jaMarcados, fechado, tiravel, oQue, levarParaAgendar, manter, tirar, status, desistir, agendou, contavel, recado, setRecado, contou,
  };
}
