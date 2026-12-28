// O Agendar de dentro do horário aberto: o freepass, os professores, a
// quantidade (sem o Stronix 2.0) e a gravação pelo gravarAgendamento, a mesma do
// Agendar da ficha. Dividido pelo painel do Stronilead (AgendarNoHorario) e pela
// janela da STRONIX Gestão. Remonta por pessoa (key).
import { useEffect, useRef, useState } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { ACTIONS, can } from '../lib/acesso.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { FREEPASS_KINDS } from '../lib/visitante.js';
import { SOLO_TRAINING } from '../lib/professores.js';
import { TIPOS_DE_HORARIO, horariosPara } from '../lib/agenda/horariosExp.js';
import { escolhaDoFreepass, gravarAgendamento } from '../lib/agendamentoWrites.js';
import { useLeadAoVivo } from './useLeadAoVivo.js';
import { useLeadFreepasses } from './useLeadFreepasses.js';
import { useLeadAulas } from './useLeadAulas.js';
import { agendamentoQueTroca, faltaParaAgendar, freepassJaMarcado, opcoesDeQuantidade, quantidadeInicial } from '../lib/agenda/agendarNoHorario.js';

const primeiroNome = (nome) => String(nome || 'Lead').trim().split(/\s+/)[0];

export function useAgendarNoHorario({ db, appUser, pessoa, aberto, pedido, fechado = null, ativo = true, agora, onFeito }) {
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

  return {
    professores, modalities, visita, setFp, profs, setProfs, setQtd, gravando, msg, setMsg, painelRef, nome, modalidade, carregando, semLead,
    semHorario, escolha, fp, porAulas, falta, troca, pedeQuantidade, qtdOpcoes, quantidade, agendar, status,
  };
}
