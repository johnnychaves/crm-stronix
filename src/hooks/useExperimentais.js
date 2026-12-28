// A vista "Experimentais e visitas" da Agenda diária: os horários da semana com
// quem ocupa cada um, o encaixe que vem da ficha e a mudança de horário.
// Dividido pela tela do Stronilead (AgendaExperimentais) e pela da STRONIX Gestão.
import { useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ACTIONS, can } from '../lib/acesso.js';
import { MODULES, hasModule } from '../lib/modules.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { MOVER_RECUSA, avisoDaMudanca, moverNoHorario } from '../lib/agenda/moverHorarioWrites.js';
import { hrefFor } from '../lib/routes.js';
import { diasDaSemana, segundaDe } from '../lib/agenda/semana.js';
import { horaDe, nomeCurto, TIPOS_DE_HORARIO } from '../lib/agenda/horariosExp.js';
import { somarDias } from '../lib/faltosos/dias.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useRegistrosDosHorarios } from './useRegistrosDosHorarios.js';
import { passosDaAgenda } from '../lib/agendaTutorial.js';
import { useTutorialDaAgenda } from './useTutorialDaAgenda.js';
import { ENCAIXE_PASSO_MIN, diaPorExtenso, encaixeDoState, instanteDoEncaixe, planoDoEncaixe, quadroDosHorarios, semEncaixe, textoDoEncaixe } from '../lib/agenda/encaixe.js';

const dataLocal = (dia) => new Date(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10)));

export function useExperimentais({ appUser, db, modalities = [], units = [], agora, hoje, f, setF, listenersActive, soExp = false }) {
  const { horariosExperimental, horariosVisita } = useGeneralConfig();
  const location = useLocation();
  const navigate = useNavigate();
  const segunda = f.semana || segundaDe(hoje);
  const { registros, erro } = useRegistrosDosHorarios({ db, enabled: listenersActive, desde: segunda, dias: 7 });
  const encaixe = encaixeDoState(location.state);
  const toast = useToast();
  const [sobreSt, setSobre] = useState(null); // { dia, minuto } enquanto arrasta
  const [soltouSt, setSoltou] = useState(null); // { dia, minuto } da confirmação
  // Mudar o horário (proposta de 18/12/2026): o agendamento que está sendo
  // mudado. `arrastando` é o arrasto direto do bloco (sem a bandeja).
  const [movendoSt, setMovendo] = useState(null);
  const soltouRef = useRef(null);
  const faixaRef = useRef(null);
  const [gravando, setGravando] = useState(false);
  const gravandoRef = useRef(false);
  const formId = useId();
  const origem = useRef(null);
  const tituloRef = useRef(null);
  const [formDia, setFormDia] = useState('');
  const [formHora, setFormHora] = useState('');

  const dias = diasDaSemana(segunda).map((x) => x.dia);
  const dataDoReg = (r) => (r?.scheduledFor?.toDate ? r.scheduledFor.toDate() : r?.scheduledFor instanceof Date ? r.scheduledFor : null);
  const podeMover = Boolean(appUser?.authUid) && can(appUser, ACTIONS.AGENDA_MARCAR);
  // Muda quem está marcado e ainda não começou.
  const movivel = (r) => podeMover && r?.status === 'agendada' && (dataDoReg(r)?.getTime() ?? 0) > agora.getTime();
  const movendoDe = (r, deId, arrastando = false) => ({
    registro: r, deId, arrastando, nome: r.leadName || 'Lead',
    tipo: r.type === 'visita' ? TIPOS_DE_HORARIO.VISITA : TIPOS_DE_HORARIO.AULA,
    modalidade: r.type === 'visita' ? null : r.modality, unidade: r.type === 'visita' ? r.unit : null, de: dataDoReg(r),
  });
  const movendo = movendoSt;
  const sobre = sobreSt;
  const soltou = soltouSt;
  // O que está sendo posto no quadro: o encaixe que veio da ficha ou o agendamento que muda.
  const alvo = encaixe || (movendo ? { tipo: movendo.tipo, modalidade: movendo.modalidade, unidade: movendo.unidade, ignorarIds: [movendo.registro.id] } : null);
  const datas = dias.map(dataLocal);
  const quadro = quadroDosHorarios({
    horariosExperimental, horariosVisita, datas, registros: registros || [], modalities, units, agora,
  });

  const planoEm = (dia, minuto) => (alvo ? planoDoEncaixe({
    horarios: alvo.tipo === TIPOS_DE_HORARIO.VISITA ? horariosVisita : horariosExperimental,
    tipo: alvo.tipo, at: instanteDoEncaixe(datas[dia - 1], minuto),
    modalidade: alvo.modalidade, unidade: alvo.unidade, registros: registros || [], agora,
    modalities, units, ignorarIds: alvo.ignorarIds,
  }) : null);
  const planoSobre = sobre ? planoEm(sobre.dia, sobre.minuto) : null;
  const planoSoltou = soltou ? planoEm(soltou.dia, soltou.minuto) : null;
  const textoSobre = planoSobre ? textoDoEncaixe(planoSobre, agora) : null;

  // O passeio (agendaTutorial.js) não abre no meio de um encaixe nem com a
  // gaveta de um horário aberta.
  const comQuadro = Boolean(registros) && !erro && !quadro.semHorario;
  const tutorial = useTutorialDaAgenda({ db, appUser, pronta: comQuadro && !encaixe && !movendo && !f.bloco, tituloRef });
  const passos = passosDaAgenda({
    vista: 'exp', trocaVista: !soExp,
  });

  const naSemanaDeHoje = segunda === segundaDe(hoje);
  const linhaAgora = naSemanaDeHoje ? { diaSemana: dias.indexOf(hoje) + 1, minutos: agora.getHours() * 60 + agora.getMinutes() } : null;
  const podeIr = (s) => s >= somarDias(hoje, -366) && s <= somarDias(hoje, 366);
  const irPara = (s) => setF({ semana: s, bloco: null });

  const desistir = () => {
    // A entrada de agora (caminho e query) com o state sem o encaixe.
    navigate(location, { replace: true, state: semEncaixe(location.state) });
  };
  const confirmar = () => {
    if (!encaixe || !planoSoltou || planoSoltou.passou) return;
    const destino = hrefFor(appUser?.tenantId, 'ficha', { leadId: encaixe.leadId });
    if (!destino) return;
    navigate(destino, {
      state: {
        encaixe: {
          tipo: encaixe.tipo, modalidade: encaixe.modalidade, unidade: encaixe.unidade,
          at: planoSoltou.at.toISOString(), aceitos: planoSoltou.cheios.map((c) => c.horario.id),
        },
      },
    });
  };

  const pararDeMover = () => { setMovendo(null); setSobre(null); setSoltou(null); soltouRef.current = null; };
  // Grava pelo moverNoHorario (moverHorarioWrites.js): relê o lead e o
  // registro, confere as vagas do horário novo e grava num lote. O horário
  // cheio que a pessoa viu na janela vai como aceito ("Mudar assim mesmo").
  const confirmarMudanca = async () => {
    if (!movendo || !planoSoltou || planoSoltou.passou || gravandoRef.current) return;
    if (movendo.de && planoSoltou.at.getTime() === movendo.de.getTime()) return;
    // O relógio da tela anda por minuto e para na pausa: confere no clique.
    if (planoSoltou.at.getTime() <= Date.now()) { toast.warning('Esse horário já passou. Escolha outro.'); return; }
    gravandoRef.current = true;
    setGravando(true);
    try {
      await moverNoHorario({
        db, appUser, registro: movendo.registro, at: planoSoltou.at,
        aceitos: planoSoltou.cheios.map((c) => c.horario.id),
        freepassOn: hasModule(appUser?.tenantModules, MODULES.FALTOSOS),
        config: { horariosExperimental, horariosVisita, modalities, units },
      });
      toast.success(`Horário de ${nomeCurto(movendo.nome).split(' ')[0]} mudado para ${diaPorExtenso(planoSoltou.at, agora).toLowerCase()}, ${horaDe(planoSoltou.at)}.`);
      pararDeMover();
    } catch (e) {
      if (!Object.values(MOVER_RECUSA).includes(e?.code) && e?.code !== 'permission-denied') console.error(e);
      toast.error(avisoDaMudanca(e));
    } finally {
      gravandoRef.current = false;
      setGravando(false);
    }
  };

  // Os horários que o encaixe arrastado cruza ganham o contorno.
  const realce = new Map((planoSobre?.cruzados || []).map((c) => [c.horario.id, c.cheio ? 'aviso' : 'ok']));
  const infoDaAula = (g, x) => {
    const i = quadro.info.get(x.id);
    if (!i) return null;
    return realce.has(x.id) && x.id !== movendo?.deId ? { ...i, realce: realce.get(x.id) } : i;
  };
  const aberto = f.bloco ? quadro.info.get(f.bloco) ?? null : null;
  const fecharBloco = () => {
    // Sem effect: o fechar navega e devolve o foco ao bloco de onde veio.
    const el = origem.current;
    setF({ bloco: null });
    setTimeout(() => { if (el?.isConnected) el.focus(); }, 0);
  };
  const nomeDoLead = encaixe?.nome ? nomeCurto(encaixe.nome) : movendo ? nomeCurto(movendo.nome) : 'Lead';
  const oQue = encaixe?.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita · ${encaixe.unidade}` : `Aula experimental · ${encaixe?.modalidade}`;
  const diasFuturos = dias.map((d, i) => ({ dia: d, i })).filter(({ dia }) => dia >= hoje);
  const verPeloForm = (e) => {
    e.preventDefault();
    const i = dias.indexOf(formDia);
    const m = /^(\d{2}):(\d{2})$/.exec(formHora);
    if (i < 0 || !m) return;
    const minuto = Number(m[1]) * 60 + Number(m[2]);
    // Mudar o horário anda de 15 em 15 minutos, como o arrasto.
    setSoltou({ dia: i + 1, minuto: movendo ? Math.round(minuto / ENCAIXE_PASSO_MIN) * ENCAIXE_PASSO_MIN : minuto });
  };
  const oQueMove = movendo ? (movendo.tipo === TIPOS_DE_HORARIO.VISITA ? `Visita · ${movendo.unidade}` : `Aula experimental · ${movendo.modalidade}`) : '';
  const toque = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
  const deTexto = movendo?.de ? `${diaPorExtenso(movendo.de, agora)}, ${horaDe(movendo.de)}` : '';

  // Clicar no bloco abre a gaveta dele, e no que já está aberto, fecha. Sem o
  // módulo a vista vem sem `vista=exp` no endereço, e o `bloco` só vale com ela
  // (screenParams): o clique grava as duas.
  const abrirBloco = (id) => {
    if (f.bloco !== id) origem.current = document.activeElement;
    setF({ ...(soExp ? { vista: 'exp' } : {}), bloco: f.bloco === id ? null : id });
  };
  // O arrasto direto de um bloco de uma pessoa só, e onde ele (ou a bandeja) cai.
  const podeArrastar = (info) => !encaixe && info?.ocupantes.length === 1 && movivel(info.ocupantes[0]);
  const pegar = (info, id) => { setSoltou(null); soltouRef.current = null; setMovendo(movendoDe(info.ocupantes[0], id, true)); };
  const sobrevoar = (dia, minuto) => { if (sobre?.dia !== dia || sobre?.minuto !== minuto) setSobre({ dia, minuto }); };
  const pararDeSobrevoar = () => setSobre(null);
  const soltarEm = (dia, minuto) => { setSobre(null); soltouRef.current = { dia, minuto }; setSoltou({ dia, minuto }); };
  const largar = () => { setSobre(null); if (!soltouRef.current) setMovendo(null); };
  // Desistir da janela de confirmar: o arrasto direto acaba, e a faixa continua.
  const naoConfirmar = () => { setSoltou(null); soltouRef.current = null; if (movendo?.arrastando) setMovendo(null); };
  // O "Mudar horário" da gaveta: ela fecha, e o foco vai para a faixa, que tem o formulário.
  const mudarPelaGaveta = (r) => {
    setF({ bloco: null });
    setFormDia(''); setFormHora('');
    setMovendo(movendoDe(r, aberto.ocupantes.length === 1 ? f.bloco : null, false));
    setTimeout(() => faixaRef.current?.focus(), 0);
  };

  return {
    segunda, registros, erro, encaixe, faixaRef, gravando, formId, tituloRef, formDia, setFormDia,
    formHora, setFormHora, dias, movivel, movendo, sobre, soltou, alvo, quadro, planoSobre, planoSoltou, textoSobre,
    comQuadro, tutorial, passos, naSemanaDeHoje, linhaAgora, podeIr, irPara, desistir, confirmar, pararDeMover, confirmarMudanca, infoDaAula, aberto,
    fecharBloco, nomeDoLead, oQue, diasFuturos, verPeloForm, oQueMove, toque, deTexto,
    abrirBloco, podeArrastar, pegar, sobrevoar, pararDeSobrevoar, soltarEm, largar, naoConfirmar, mudarPelaGaveta,
  };
}
