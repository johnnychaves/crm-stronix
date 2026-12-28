// As regras do Novo lead, sem o desenho: os passos, o que falta, a conferência do número, a
// indicação, o menor de idade, o Cadastro obrigatório e a gravação. São duas gavetas em cima
// delas: a do Stronilead (AddLeadModal.jsx) e a da STRONIX Gestão (NovoLeadGestao.jsx).
import { useEffect, useRef, useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { useDuplicateLead, findDuplicateLeadRemote } from './useDuplicateLead.js';
import { useGuardianMatches } from './useGuardianMatches.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { logInteraction } from '../lib/interactions.js';
import { sameContactPhone } from '../lib/leadDerived.js';
import { buildNewLeadDoc, leadEntryFunnels } from '../lib/newLead.js';
import { formatPhone } from '../lib/masks.js';
import { guardianIssue, turnedAdult } from '../lib/guardian.js';
import { phoneNoticeLines } from '../lib/phoneNotice.js';
import { fromDateInputValue, toDateInputValue } from '../lib/dates.js';
import { getDefaultFunnel } from '../lib/funnels.js';
import { getReferralFunnel, getReferralEntryStage, referralSourceOf, REFERRAL_FUNNEL_NAME } from '../lib/referrals.js';
import { isRenewalFunnel } from '../lib/renewalFunnel.js';
import { isExpiredFunnel } from '../lib/expiredFunnel.js';
import { isUpgradeFunnel } from '../lib/upgradeFunnel.js';
import { commitReferralLink } from '../lib/referralsWrites.js';
import { signupFlow, firstOpenStep, missingText } from '../lib/leadSignupSteps.js';
import {
  campoDoCadastro, horarioTexto, listaDeCampos, pede, perguntasDoNovoLead, problemaDasPerguntas,
} from '../lib/cadastroObrigatorio.js';

const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
const byOrder = (a, b) => (a.order || 0) - (b.order || 0);

// `nomeDaDor` é como a tela chama o passo da dor (na Gestão, objetivo) na frase do que falta.
export function useNovoLead({ onClose, appUser, sources, statuses, db, funnels, selectedFunnelId, nomeDaDor = 'dor' }) {
  const toast = useToast();
  const { modalities = [], cadastro = null } = useGeneralConfig();
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [createdId, setCreatedId] = useState(null);
  const [more, setMore] = useState(false);
  const phoneRef = useRef(null);
  const submitRef = useRef(null);
  const submittingRef = useRef(false);

  const safeFunnels = Array.isArray(funnels) ? funnels : [];
  // Porta de entrada do cadastro: a aba de funil aberta na tela, mas só quando
  // ela é um funil em que o lead PODE nascer. Ficam de fora o de Renovações
  // (sem etapa nenhuma, o lead nasceria com etapa vazia), Vencidos e Upgrade
  // (projetam clientes por query, o lead nunca apareceria em board nenhum) e
  // o "Todos os funis" do dashboard, que é um sentinel e não um funil. Nos
  // casos acima o cadastro cai no funil padrão em vez de abrir travado num
  // funil sem fase.
  const entryFunnelId = safeFunnels.some((f) => f.id === selectedFunnelId && !isRenewalFunnel(f) && !isExpiredFunnel(f) && !isUpgradeFunnel(f))
    ? selectedFunnelId
    : null;
  const initialFunnelId = entryFunnelId || getDefaultFunnel(safeFunnels)?.id || null;
  const initialStatuses = (statuses || []).filter((s) => s.funnelId === initialFunnelId).sort(byOrder);

  // Indicação: funil de sistema + etapa de entrada fixa. Sem eles (o admin
  // ainda não logou para a migração rodar), a origem Indicação é uma origem
  // comum e o cadastro segue idêntico ao normal.
  const referralFunnel = getReferralFunnel(safeFunnels);
  const referralEntry = getReferralEntryStage(statuses, referralFunnel?.id);
  const canReferral = Boolean(referralFunnel && referralEntry);
  // A origem que liga o modo indicação (funil Indicações e "Quem indicou?"): só
  // uma do catálogo (referralSourceOf), as outras com "indica" no nome são comuns.
  const referralSource = referralSourceOf(sources);
  // O funil de indicações não aparece nas opções de funil: só entra pela origem
  // Indicação. Renovações, Vencidos e Upgrade projetam CLIENTES e não recebem
  // lead novo (ele sumiria de todo board).
  const pickerFunnels = leadEntryFunnels(safeFunnels);
  // Modal aberto já na aba do funil de indicações → modo indicação nasce ligado.
  const initialIsReferral = canReferral && initialFunnelId === referralFunnel.id;

  // A origem nasce vazia: ela alimenta os painéis por origem, então uma origem
  // pré-escolhida em silêncio vira dado errado quando ninguém repara.
  const blankForm = () => ({
    name: '',
    whatsapp: '',
    isMinor: false,
    guardianName: '',
    guardianPhone: '',
    guardianRelation: '',
    guardianLeadId: '',
    source: initialIsReferral ? 'Indicação' : '',
    funnelId: initialFunnelId,
    status: initialIsReferral ? referralEntry.name : (initialStatuses?.[0]?.name || ''),
    tags: [],
    dor: '',
    modalidade: '',
    birthDate: '',
    cpf: '',
    sexo: '',
    email: '',
    observation: '',
    melhorHorario: '',
    guardianCpf: '',
    cep: '', street: '', number: '', complement: '', neighborhood: '', city: '', state: '',
  });
  const [form, setForm] = useState(blankForm);
  const [isReferral, setIsReferral] = useState(initialIsReferral);
  const [referrer, setReferrer] = useState(null);
  // Passos de texto (número, nome, responsável) só contam como feitos depois do
  // Continuar. Os de escolha (origem, dor) se completam no próprio clique.
  const [confirmed, setConfirmed] = useState({});
  const [editing, setEditing] = useState(null);
  // Fechar com algo preenchido pede confirmação (clique fora, Esc e o X).
  const [askDiscard, setAskDiscard] = useState(false);
  const lastFocus = useRef(null);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const statusObj = (statuses || []).find((s) => s.name === form.status && s.funnelId === form.funnelId)
    || (statuses || []).find((s) => s.name === form.status);
  const funnel = safeFunnels.find((f) => f.id === form.funnelId);
  const stageList = (statuses || []).filter((s) => s.funnelId === form.funnelId).sort(byOrder);

  const handleFunnel = (id) => {
    const next = (statuses || []).filter((s) => s.funnelId === id).sort(byOrder);
    setForm((f) => ({ ...f, funnelId: id, status: next[0]?.name || '' }));
  };
  const toggleTag = (name) =>
    setForm((f) => ({ ...f, tags: f.tags.includes(name) ? f.tags.filter((x) => x !== name) : [...f.tags, name] }));

  // Liga/desliga o modo indicação. Ligado trava funil (Indicações) e etapa
  // (entrada fixa) e guarda a origem escolhida. Desligado volta pro funil da
  // tela (ou o padrão), com a origem em branco.
  const setReferralMode = (on, sourceName) => {
    setIsReferral(on);
    setConfirmed((c) => ({ ...c, funil: false }));
    if (on) {
      setForm((f) => ({ ...f, funnelId: referralFunnel.id, status: referralEntry.name, source: sourceName || 'Indicação' }));
      return;
    }
    setReferrer(null);
    const backId =
      (entryFunnelId && entryFunnelId !== referralFunnel?.id ? entryFunnelId : null) ||
      getDefaultFunnel(pickerFunnels)?.id || null;
    const next = (statuses || []).filter((s) => s.funnelId === backId).sort(byOrder);
    setForm((f) => ({ ...f, funnelId: backId, status: next[0]?.name || '', source: '' }));
  };
  // Indicação é uma origem como as outras: escolher ela liga o modo indicação, e
  // escolher outra desliga.
  // Origem comum completa o passo no clique, então encerra o "Editar" (a
  // indicação só completa depois do "Quem indicou?", em pickReferrer).
  const pickSource = (name) => {
    if (canReferral && name === referralSource) {
      if (isReferral) {
        set({ source: name });
        // Voltou pelo Editar com o indicador já escolhido: não há mais o que
        // responder, então o passo fecha (sem indicador, ele espera a busca).
        if (referrer) setEditing(null);
      } else {
        setReferralMode(true, name);
      }
      return;
    }
    if (isReferral) setReferralMode(false);
    set({ source: name });
    setEditing(null);
  };
  const pickReferrer = (r) => {
    setReferrer(r);
    if (r) setEditing(null);
  };

  // O número do passo 1 é o do lead; com "menor de idade", é o do responsável.
  // Trocar a chave troca os dois campos de lugar: o número que está no passo 1
  // continua nele, e o outro (o WhatsApp do aluno, ou o do responsável guardado
  // enquanto a chave está desligada) fica à espera. Ligar e desligar de novo
  // devolve cada número ao seu lugar, sem perder nenhum. Com a chave desligada o
  // responsável não é gravado (buildGuardianPatch), então o número guardado é inofensivo.
  const setMinor = (on) => {
    setForm((f) => ({ ...f, isMinor: on, whatsapp: f.guardianPhone, guardianPhone: f.whatsapp }));
    // Data já mostra 18+: abre "Mais detalhes" para o nascimento aparecer.
    if (on && turnedAdult({ isMinor: true, birthDate: fromDateInputValue(form.birthDate) })) setMore(true);
  };

  const phoneDigits = onlyDigits(form.whatsapp);
  const phoneTooShort = phoneDigits.length > 0 && phoneDigits.length < 10;
  // Dup-check remoto (G1-flip / PR F): query pela chave do telefone, cobre todos
  // os buckets (cliente/perda também) em vez de varrer o prop global 'ativo'.
  const { duplicate, loading: dupLoading } = useDuplicateLead({ db, phoneDigits });
  const guardianDigits = onlyDigits(form.guardianPhone);
  // O aluno não pode ter o mesmo número do responsável: recria o problema que
  // a feature resolve (whatsappDigits/zapMatchKey do menor viram os da mãe).
  const sameAsGuardian = form.isMinor && sameContactPhone(form.whatsapp, form.guardianPhone);
  // Avisos que nunca barram: número de um responsável no campo do lead (o dono
  // do número já é o useDuplicateLead quem acha, por isso withOwner: false) e
  // número de alguém, dono ou responsável, no campo do responsável.
  const ownMatches = useGuardianMatches({ db, phoneDigits, withOwner: false });
  const guardianMatches = useGuardianMatches({ db, phoneDigits: form.isMinor ? guardianDigits : '' });
  const ownNotice = duplicate ? [] : phoneNoticeLines({ field: 'own', ...ownMatches });
  const guardianNotice = phoneNoticeLines({ field: 'guardian', ...guardianMatches });
  const guardianError = guardianIssue({
    isMinor: form.isMinor,
    name: form.guardianName,
    phone: form.guardianPhone,
    birthDate: fromDateInputValue(form.birthDate),
  });
  // Mensagem de maioridade calculada direto da data, sem depender da ordem de
  // checagem nem da redação de guardianError (que pode voltar outro motivo
  // primeiro, como nome vazio).
  const adultByDate = form.isMinor && turnedAdult({ isMinor: true, birthDate: fromDateInputValue(form.birthDate) });
  // Com a chave ligada o WhatsApp do aluno é opcional, mas, preenchido, precisa
  // estar completo.
  const ownPhoneOk = form.isMinor ? (phoneDigits.length === 0 || phoneDigits.length >= 10) : phoneDigits.length >= 10;
  const contactDigits = form.isMinor ? guardianDigits : phoneDigits;
  const contactTooShort = contactDigits.length > 0 && contactDigits.length < 10;
  const contactChecking = form.isMinor ? guardianMatches.pending : (dupLoading || ownMatches.pending);
  const contactValid = contactDigits.length >= 10 && (form.isMinor || !duplicate);
  const nameOk = form.name.trim().length > 1;
  const guardianNameOk = form.guardianName.trim().length > 1;
  const dorOk = form.dor.trim().length > 0;
  const sourceOk = !!form.source && (!isReferral || !!referrer);

  // O Cadastro obrigatório da Gestão (src/lib/cadastroObrigatorio.js). A
  // marca diz também o que dá para pular: origem, dor e modalidade.
  const pedeNoLead = (id) => pede(cadastro, 'lead', id);
  const podePular = (id) => !!cadastro && !pedeNoLead(id);
  const hoje = toDateInputValue(new Date());
  const pedidos = perguntasDoNovoLead(cadastro);
  const faltaNosDados = problemaDasPerguntas(cadastro, 'lead', pedidos, form, hoje);
  const flow = signupFlow({
    isMinor: form.isMinor, withModality: modalities.length > 0, withHorario: pedeNoLead('horario'), withDados: pedidos.length > 0,
  });
  const stepDone = {
    contato: Boolean(confirmed.contato) && contactValid,
    nome: Boolean(confirmed.nome) && nameOk,
    responsavel: Boolean(confirmed.responsavel) && guardianNameOk,
    // Academia sem origem no catálogo cadastra sem origem, depois do "Continuar
    // sem origem": quem cadastra pode não ter acesso a Configurações para criá-la.
    // O mesmo vale para quem pulou a origem ou a dor que não é obrigatória.
    origem: (sources || []).length === 0 || (podePular('origem') && !form.source) ? Boolean(confirmed.origem) : sourceOk,
    dor: dorOk || (podePular('objetivo') && Boolean(confirmed.dor)),
    // Escolher a modalidade ou pular conta como feito: o valor pode ficar vazio.
    modalidade: Boolean(confirmed.modalidade) && (!pedeNoLead('modalidade') || Boolean(form.modalidade)),
    horario: Boolean(form.melhorHorario),
    dados: Boolean(confirmed.dados) && !faltaNosDados,
    // Na indicação o destino é fixo e já está feito. Nos outros casos a pessoa
    // confirma a etapa, mesmo com o funil padrão já marcado.
    funil: isReferral || (Boolean(confirmed.funil) && !!form.funnelId && !!form.status),
  };
  const pending = firstOpenStep(flow, stepDone);
  const active = editing && flow.includes(editing) ? editing : pending;
  const canSubmit = pending === null && ownPhoneOk && !duplicate && !sameAsGuardian && !guardianError && !!form.funnelId;

  const stepState = (id) => (id === active ? 'active' : stepDone[id] ? 'done' : 'locked');
  const confirmStep = (id, valid) => {
    if (!valid) return;
    setConfirmed((c) => ({ ...c, [id]: true }));
    setEditing(null);
  };
  // Modalidade é opcional: um chip escolhe, "Pular" deixa vazio, e os dois fecham o passo.
  const pickModalidade = (v) => {
    set({ modalidade: v });
    setConfirmed((c) => ({ ...c, modalidade: true }));
    setEditing(null);
  };
  // Enter num campo de texto continua o passo. Ctrl/⌘+Enter é do envio.
  const onEnter = (id, valid) => (e) => {
    if (e.key !== 'Enter' || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    confirmStep(id, valid);
  };

  // Terminou o último passo, ou voltou num passo pelo Editar e o fechou: o foco
  // vai para o botão de cadastrar.
  const idle = pending === null && !editing;
  const wasIdle = useRef(false);
  useEffect(() => {
    if (idle && !wasIdle.current) submitRef.current?.focus();
    wasIdle.current = idle;
  }, [idle]);

  // O que impede o envio, na ordem em que a pessoa resolve.
  const statusLine = (() => {
    if (duplicate) return { tone: 'bad', text: 'Esse número já tem cadastro.' };
    if (pending) {
      const falta = missingText(flow, stepDone, { dor: nomeDaDor });
      return { tone: 'wait', text: `Falta ${isReferral && !referrer ? falta.replace('origem', 'quem indicou') : falta}.` };
    }
    if (sameAsGuardian) return { tone: 'bad', text: 'O WhatsApp do aluno é o do responsável.' };
    if (!ownPhoneOk) return { tone: 'wait', text: 'O WhatsApp do aluno está incompleto.' };
    if (guardianError) return { tone: 'bad', text: guardianError };
    if (!form.funnelId) return { tone: 'bad', text: 'Escolha um funil.' };
    return { tone: 'ok', text: 'Tudo certo para cadastrar.' };
  })();

  // O campo obrigatório tem passo próprio e sai daqui.
  const maisDetalhes = `${['etiquetas', !pedeNoLead('nascimento') && 'nascimento', !pedeNoLead('cpf') && 'CPF', !pedeNoLead('email') && 'e-mail']
    .filter(Boolean).join(', ')} e observação`;

  // Problema que mora em "Mais detalhes" abre a seção sozinho.
  const moreOpen = more || (form.isMinor && (adultByDate || sameAsGuardian || Boolean(duplicate) || (phoneTooShort && !pending)));

  // Qualquer coisa já digitada ou escolhida conta. O cadastro salvo não pede nada.
  const dirty = !saved && Boolean(
    phoneDigits || guardianDigits || form.name.trim() || form.guardianName.trim() || form.source || form.dor
    || form.modalidade || form.tags.length || form.cpf || form.email || form.birthDate || form.observation.trim()
    || form.melhorHorario || form.cep || form.street || form.number || form.neighborhood || form.guardianCpf
  );
  const dismissDiscard = () => {
    setAskDiscard(false);
    // O foco volta para onde estava, senão ele se perde com o aviso que some.
    setTimeout(() => lastFocus.current?.focus?.(), 0);
  };
  const requestClose = () => {
    if (loading) return;
    if (askDiscard) { dismissDiscard(); return; }
    if (!dirty) { onClose(); return; }
    lastFocus.current = document.activeElement;
    setAskDiscard(true);
  };

  const reset = () => {
    setForm(blankForm());
    setMore(false);
    setIsReferral(initialIsReferral);
    setReferrer(null);
    setConfirmed({});
    setEditing(null);
    setSaved(false);
    setCreatedId(null);
    setTimeout(() => phoneRef.current?.focus(), 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    // canSubmit já exige funil, etapa e dor: os passos só fecham com eles.
    if (!canSubmit) return;
    const dup = await findDuplicateLeadRemote({ db, phoneDigits });
    if (dup) {
      const ownerLabel = dup.consultantName ? ` (consultor: ${dup.consultantName})` : '';
      const statusLabel = dup.status ? ` · etapa "${dup.status}"` : '';
      toast.warning(`Já existe um lead com este WhatsApp: ${dup.name}${ownerLabel}${statusLabel}.`);
      return;
    }

    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);

    try {
      const leadRef = await addDoc(
        collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH),
        {
          // O mesmo montador do cadastro pelo Stronizap (src/lib/newLead.js):
          // campo novo do lead entra lá e os dois cadastros gravam igual. As
          // datas do servidor ficam aqui, porque cada lado usa um SDK.
          ...buildNewLeadDoc(form, { owner: appUser, referrer: isReferral ? referrer : null }),
          createdAt: serverTimestamp(),
          statusEnteredAt: serverTimestamp(),
        }
      );

      // Eventos 🤝 dos dois lados + referredAt no indicado. Best-effort fora
      // do caminho crítico (padrão markConvertingAula): o vínculo em si já
      // está no doc criado acima.
      if (isReferral && referrer) {
        try {
          await commitReferralLink({
            db,
            lead: { id: leadRef.id, name: form.name.trim(), consultantId: appUser.id, consultantAuthUid: appUser.authUid },
            appUser,
            referrer
          });
        } catch (err) {
          console.error('commitReferralLink falhou', err);
        }
      }

      if (form.observation.trim()) {
        await logInteraction(
          db,
          { id: leadRef.id, consultantId: appUser.id, consultantAuthUid: appUser.authUid },
          appUser,
          {
            text: `OBSERVAÇÃO DO CADASTRO: ${form.observation}`,
            type: 'note',
          }
        );
      }

      setCreatedId(leadRef.id);
      setSaved(true);
    } catch (error) {
      console.error(error);
      toast.error?.('Erro ao cadastrar lead.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // O que dizer embaixo do número do primeiro passo.
  const numero = (() => {
    if (contactDigits.length === 0) return { tipo: 'vazio' };
    if (contactTooShort) return { tipo: 'curto' };
    if (!form.isMinor && duplicate) {
      return { tipo: 'repetido', onde: [duplicate.status, duplicate.consultantName && `responsável ${duplicate.consultantName}`].filter(Boolean).join(' · ') };
    }
    if (contactChecking) return { tipo: 'conferindo' };
    const linhas = form.isMinor ? guardianNotice : ownNotice;
    return linhas.length > 0 ? { tipo: 'aviso', linhas } : { tipo: 'livre' };
  })();
  // E embaixo do WhatsApp do aluno menor, em "Mais detalhes".
  const numeroDoAluno = duplicate ? 'repetido' : sameAsGuardian ? 'do-responsavel' : phoneTooShort ? 'curto' : ownNotice.length > 0 ? 'aviso' : null;

  // Ctrl/⌘+Enter cadastra de qualquer campo.
  const onFormKeyDown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (canSubmit && !loading) handleSubmit(e);
    }
  };

  const summaryOf = {
    contato: () => formatPhone(form.isMinor ? form.guardianPhone : form.whatsapp),
    nome: () => form.name.trim(),
    responsavel: () => `${form.guardianName.trim()}${form.guardianRelation ? ` (${form.guardianRelation})` : ''}`,
    origem: () => (!form.source ? 'Sem origem' : referrer ? `${form.source} · ${referrer.name}` : form.source),
    dor: () => form.dor || 'Ainda não sabe',
    modalidade: () => form.modalidade || 'Sem preferência',
    horario: () => horarioTexto(form.melhorHorario),
    dados: () => listaDeCampos(pedidos.filter(pedeNoLead).map(campoDoCadastro)),
    funil: () => (isReferral
      ? `${referralFunnel?.name || REFERRAL_FUNNEL_NAME} › ${referralEntry?.name}`
      : `${funnel?.name || ''} › ${form.status}`),
  };

  const stepNumber = Math.max(1, flow.indexOf(active) + 1);

  return {
    form, set, loading, saved, createdId, phoneRef, submitRef,
    // Passos
    flow, active, stepNumber, stepDone, stepState, summaryOf, setEditing, confirmStep, onEnter,
    // Número, responsável e menor
    contactValid: contactValid && !contactChecking, contactTooShort, duplicate, numero, numeroDoAluno, ownNotice,
    setMinor, adultByDate, nameOk, guardianNameOk,
    // Escolhas
    isReferral, referrer, pickSource, pickReferrer, pickModalidade, toggleTag, modalities,
    pickDor: (v) => { set({ dor: v }); setEditing(null); },
    pickHorario: (v) => { set({ melhorHorario: v }); setEditing(null); },
    pularOrigem: () => { set({ source: '' }); confirmStep('origem', true); },
    pularDor: () => { set({ dor: '' }); confirmStep('dor', true); },
    pickerFunnels, funnel, stageList, statusObj, handleFunnel,
    pickEtapa: (v) => { set({ status: v }); setConfirmed((c) => ({ ...c, funil: true })); setEditing(null); },
    // Cadastro obrigatório
    pedeNoLead, podePular, hoje, pedidos, faltaNosDados,
    // Mais detalhes, rodapé e fechar
    moreOpen, setMore, maisDetalhes, statusLine, canSubmit, handleSubmit, onFormKeyDown,
    askDiscard, dismissDiscard, requestClose, reset,
  };
}
