// As regras do ritmo da equipe (dias de meta, lead parado, prospecção de cada
// consultor, marcos de renovação e prazo dos vencidos), para as duas telas que
// as editam: Metas & ritmo do Stronilead (PaceSection) e as páginas Ritmo do
// atendimento e Renovação da Gestão. Cada gravação avisa a falha e devolve
// false quando nada foi gravado, para o campo voltar ao valor de antes.
import { doc, setDoc, updateDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { appId, CONFIG_PATH, CONFIG_GENERAL_ID, USERS_PATH } from '../lib/firebase.js';
import { normalizeRenewalCheckpoints } from '../lib/leadStatus.js';
import { normalizeRenewalGraceDays, DEFAULT_RENEWAL_GRACE_DAYS } from '../lib/renewalGoal.js';
import { isSeller } from '../lib/acesso.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';

export function useRitmo({ db, usersList, metaWeekdays }) {
  const toast = useToast();
  const { slaOverdueDays, renewalCheckpoints = [90, 60, 30], renewalGraceDays } = useGeneralConfig();
  // A meta de prospecção é de quem vende: gestor e consultor. O professor não
  // prospecta e fica fora da lista.
  const sellers = (usersList || []).filter(isSeller);

  // A ref é montada na hora de gravar, não no render: render não deve tocar
  // no SDK do Firestore.
  const gravar = async (data, falha) => {
    try {
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_GENERAL_ID),
        { ...data, updatedAt: serverTimestamp() },
        { merge: true }
      );
      return true;
    } catch (err) {
      console.error(err);
      toast.error(falha);
      return false;
    }
  };

  // 0=dom..6=sáb. Dia desligado = folga: não cobra meta nem quebra a sequência.
  const toggleWeekday = async (dow) => {
    const set = new Set(Array.isArray(metaWeekdays) ? metaWeekdays : [1, 2, 3, 4, 5]);
    if (set.has(dow)) {
      // Zerar todos os dias faria a Meta Diária nunca disparar e travaria o
      // ritmo do mês inteiro.
      if (set.size === 1) { toast.warning('Mantenha ao menos um dia ativo na meta.'); return false; }
      set.delete(dow);
    } else set.add(dow);
    return gravar({ metaWeekdays: Array.from(set).sort((a, b) => a - b) }, 'Não foi possível salvar os dias da meta.');
  };

  const saveSla = async (n) => {
    if (!Number.isFinite(n) || n < 1 || n > 30) { toast.warning('Informe um número de dias entre 1 e 30.'); return false; }
    return gravar({ slaOverdueDays: n }, 'Não foi possível salvar o alerta de lead crítico.');
  };

  // Alvo INDIVIDUAL de prospecção (doc do consultor): vazio ou 0 = desabilitado.
  const saveUserTarget = async (u, texto) => {
    const raw = String(texto).trim();
    const cur = u.dailyVolumeTarget ?? null;
    const parsed = raw === '' ? 0 : Math.floor(Number(raw));
    if (raw !== '' && !Number.isFinite(parsed)) return null;
    const next = parsed > 0 ? Math.min(500, parsed) : null;
    if (next === cur) return null;
    try {
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', USERS_PATH, u.id),
        { dailyVolumeTarget: next === null ? deleteField() : next }
      );
      toast.success(`Prospecção de ${u.name}: ${next === null ? 'desabilitada' : `${next} ações/dia`}.`);
      return true;
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível salvar o alvo individual.');
      return false;
    }
  };

  const persistGraceDays = async (n) => {
    const ok = await gravar({ renewalGraceDays: normalizeRenewalGraceDays(n) }, 'Não foi possível salvar o período de vencidos.');
    if (ok) toast.success(`Vencidos ficam ${n} dias na Meta Diária.`);
    return ok;
  };

  const persistCheckpoints = (next) => gravar(
    { renewalCheckpoints: normalizeRenewalCheckpoints(next) }, 'Não foi possível salvar os marcos de renovação.');

  // 'invalido' e 'repetido' não gravam nada, e o aviso já disse o motivo.
  const addCheckpoint = async (texto) => {
    const n = Math.floor(Number(texto));
    if (!Number.isFinite(n) || n < 1 || n > 365) { toast.warning('Informe um número de dias entre 1 e 365.'); return 'invalido'; }
    if ((renewalCheckpoints || []).includes(n)) { toast.warning(`O marco de ${n} dias já existe.`); return 'repetido'; }
    return persistCheckpoints([...(renewalCheckpoints || []), n]);
  };

  const removeCheckpoint = async (n) => {
    const next = (renewalCheckpoints || []).filter((x) => x !== n);
    if (next.length === 0) { toast.warning('Mantenha ao menos um marco de renovação.'); return false; }
    return persistCheckpoints(next);
  };

  // Troca um marco por outro número, numa gravação só.
  const changeCheckpoint = async (antigo, texto) => {
    const n = Math.floor(Number(texto));
    if (!Number.isFinite(n) || n < 1 || n > 365) { toast.warning('Informe um número de dias entre 1 e 365.'); return false; }
    if ((renewalCheckpoints || []).includes(n)) { toast.warning(`O marco de ${n} dias já existe.`); return false; }
    return persistCheckpoints([...(renewalCheckpoints || []).filter((x) => x !== antigo), n]);
  };

  return {
    slaOverdueDays,
    sellers,
    activeDays: Array.isArray(metaWeekdays) ? metaWeekdays : [],
    checkpoints: normalizeRenewalCheckpoints(renewalCheckpoints || []),
    graceDays: renewalGraceDays == null ? DEFAULT_RENEWAL_GRACE_DAYS : normalizeRenewalGraceDays(renewalGraceDays),
    toggleWeekday, saveSla, saveUserTarget, persistGraceDays, addCheckpoint, changeCheckpoint, removeCheckpoint,
  };
}
