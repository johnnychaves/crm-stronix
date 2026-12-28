import { useRef, useState } from 'react';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { appId, LEADS_PATH } from '../lib/firebase.js';
import { useDuplicateLead, findDuplicateLeadRemote } from './useDuplicateLead.js';
import { buildNewLeadDoc } from '../lib/newLead.js';
import { quickReferralForm, quickReferralIssue } from '../lib/referrals.js';
import { commitReferralLink } from '../lib/referralsWrites.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';

// O cadastro de indicações à mão, um atrás do outro: grava, limpa os campos, volta o
// cursor ao Nome e guarda a lista do que entrou nesta abertura. Usado pelo
// QuickReferralModal e pela janela da Gestão (IndicacaoDaFicha).
// O lead sai do mesmo montador do Novo lead (buildNewLeadDoc), no funil
// Indicações, com quem cadastra de dono (as rules só deixam o consultor criar
// lead em nome dele mesmo). O vínculo com o cliente sai do commitReferralLink,
// que grava referredAt e o 🤝 nas duas linhas do tempo. `referrer` é o doc do
// cliente inteiro: o commitReferralLink tira dele os campos de segurança da
// interação que vai para a linha do tempo do cliente.

const EMPTY = { name: '', whatsapp: '', modalidade: '', dor: '' };
const onlyDigits = (s) => String(s || '').replace(/\D/g, '');

export function useIndicacaoRapida({ db, appUser, referrer, referralFunnelId, entryStageName, onCreated }) {
  const toast = useToast();
  const { modalities = [], dores = [] } = useGeneralConfig();
  const [form, setForm] = useState(EMPTY);
  const [created, setCreated] = useState([]);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const nameRef = useRef(null);
  // Quem abriu a janela (o botão Indicações ou o Cadastrar da aba). A janela não
  // tem gatilho próprio, e sem isto o Radix não teria a quem devolver o foco,
  // que caía no body ao fechar.
  const [openedFrom] = useState(() => document.activeElement);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const firstName = String(referrer?.name || '').trim().split(/\s+/)[0] || 'o cliente';

  const digits = onlyDigits(form.whatsapp);
  const { duplicate } = useDuplicateLead({ db, phoneDigits: digits });
  const issue = quickReferralIssue(form);
  const canSubmit = !issue && !duplicate && !saving;
  // Diz o que falta quando o Cadastrar está desligado com o campo já começado.
  const hint = issue === 'name' && form.name.trim()
    ? 'Digite o nome com 2 letras ou mais.'
    : issue === 'whatsapp' && digits
      ? 'Digite o WhatsApp com DDD.'
      : null;

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!canSubmit || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      // O aviso ao vivo tem espera de 300 ms: digitar e apertar Enter rápido
      // passaria por ele, então confere de novo na hora de gravar.
      const dup = await findDuplicateLeadRemote({ db, phoneDigits: digits });
      if (dup) {
        toast.warning(`Já existe um cadastro com este WhatsApp: ${dup.name}.`);
        return;
      }
      const leadForm = quickReferralForm(form, { funnelId: referralFunnelId, entryStageName });
      const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', LEADS_PATH), {
        ...buildNewLeadDoc(leadForm, { owner: appUser, referrer }),
        createdAt: serverTimestamp(),
        statusEnteredAt: serverTimestamp(),
      });
      // Best-effort, como no Novo lead: o vínculo já está no doc criado acima.
      try {
        await commitReferralLink({
          db,
          lead: { id: ref.id, name: leadForm.name, consultantId: appUser.id, consultantAuthUid: appUser.authUid },
          appUser,
          referrer,
        });
      } catch (err) {
        console.error('commitReferralLink falhou', err);
      }
      setCreated((list) => [{ id: ref.id, name: leadForm.name, whatsapp: form.whatsapp, modalidade: leadForm.modalidade }, ...list]);
      setForm(EMPTY);
      if (onCreated) onCreated();
      setTimeout(() => nameRef.current?.focus(), 0);
    } catch (err) {
      console.error('QuickReferralModal', err);
      toast.error('Não foi possível cadastrar a indicação. Tente novamente.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return { modalities, dores, form, set, created, saving, nameRef, openedFrom, firstName, duplicate, issue, canSubmit, hint, handleSubmit };
}
