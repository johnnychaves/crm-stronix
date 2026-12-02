import { useRef, useState } from 'react';
import { ThumbsDown } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';

// Modal Global de Motivo de Perda
function LossReasonModal({ lossReasons, onClose, onConfirm }) {
  const toast = useToast();
  const options = lossReasons?.length > 0 ? lossReasons : [{id: 'default', name: 'Sem motivo configurado'}];
  const [reason, setReason] = useState(options[0].name);
  // Trava do Confirmar enquanto a perda grava: o clique duplo gravava duas
  // vezes. O ref vale no mesmo instante; o estado só desenha o botão.
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);

  const confirmar = async () => {
    if (savingRef.current) return;
    if (!reason) { toast.warning('Selecione um motivo!'); return; }
    savingRef.current = true;
    setSaving(true);
    try {
      await onConfirm(reason);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-[200] p-4 animate-fade-in font-sans">
      <div className="bg-white dark:bg-neutral-900 border border-red-500/30 w-full max-w-md rounded-[2rem] p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-2">
          <ThumbsDown className="w-6 h-6 text-red-500" />
          <h3 className="text-xl font-bold text-red-500 uppercase tracking-tighter">Sinalizar Perda</h3>
        </div>
        <p className="text-xs text-gray-500 dark:text-neutral-400 font-bold mb-6">Diga por que esse lead foi perdido.</p>
        {/* autoFocus: a janela não é um Dialog e não leva o foco para dentro sozinha. */}
        <select autoFocus value={reason} onChange={e=>setReason(e.target.value)} className="w-full bg-paper-50 dark:bg-neutral-950 p-4 rounded-xl text-gray-900 dark:text-white outline-none border border-gray-200 dark:border-neutral-800 focus:border-red-500 text-xs font-bold mb-6 appearance-none">
           {options.map(r => <option key={r.id || r.name} value={r.name}>{r.name}</option>)}
        </select>
        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 py-4 bg-gray-100 dark:bg-neutral-800 rounded-xl font-bold text-[10px] uppercase text-gray-500 dark:text-neutral-400 hover:bg-gray-200 dark:hover:bg-neutral-700 dark:bg-neutral-700 transition-all">Cancelar</button>
          <button aria-disabled={saving || undefined} onClick={confirmar} className="flex-1 py-4 bg-red-600 rounded-xl font-bold text-[10px] uppercase text-gray-900 dark:text-white shadow-xl shadow-red-500/20 active:scale-95 transition-all aria-disabled:opacity-60 aria-disabled:cursor-wait">{saving ? 'Gravando…' : 'Confirmar Perda'}</button>
        </div>
      </div>
    </div>
  );
}
export { LossReasonModal };
