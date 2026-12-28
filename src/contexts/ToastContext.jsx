/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle, AlertCircle, CircleAlert, CircleCheck, CircleX, Info, X } from 'lucide-react';
import { telaDaStronix } from '../lib/marca.js';

// --- TOAST NOTIFICATIONS ---
const ToastContext = createContext(null);

const TOAST_DEFAULT_DURATION = 4000;

function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  // O visual da STRONIX Gestão. Antes do login vale o endereço; depois, o App diz.
  const [gestao, vestirGestao] = useState(() => telaDaStronix());

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const showToast = useCallback((message, options = {}) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const toast = {
      id,
      message,
      type: options.type || 'info',
      duration: options.duration === 0 ? 0 : (options.duration || TOAST_DEFAULT_DURATION),
      title: options.title || null
    };
    setToasts(prev => [...prev, toast]);
    if (toast.duration > 0) {
      setTimeout(() => removeToast(id), toast.duration);
    }
    return id;
  }, [removeToast]);

  const api = useMemo(() => ({
    show: showToast,
    success: (msg, opts = {}) => showToast(msg, { ...opts, type: 'success' }),
    error: (msg, opts = {}) => showToast(msg, { ...opts, type: 'error' }),
    info: (msg, opts = {}) => showToast(msg, { ...opts, type: 'info' }),
    warning: (msg, opts = {}) => showToast(msg, { ...opts, type: 'warning' }),
    dismiss: removeToast,
    vestirGestao,
  }), [showToast, removeToast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {gestao ? <AvisosDaGestao toasts={toasts} onDismiss={removeToast} /> : <ToastContainer toasts={toasts} onDismiss={removeToast} />}
    </ToastContext.Provider>
  );
}

function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    // Fallback seguro: caso algum componente seja renderizado fora do Provider
    return {
      show: (msg) => { console.warn('Toast fora do Provider:', msg); },
      success: (msg) => { console.warn('Toast fora do Provider:', msg); },
      error: (msg) => { console.warn('Toast fora do Provider:', msg); window.alert(msg); },
      info: (msg) => { console.warn('Toast fora do Provider:', msg); },
      warning: (msg) => { console.warn('Toast fora do Provider:', msg); },
      dismiss: () => {},
      vestirGestao: () => {},
    };
  }
  return ctx;
}


function ToastContainer({ toasts, onDismiss }) {
  return (
    <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-3 pointer-events-none max-w-md w-[calc(100%-3rem)]">
      {toasts.map(t => (
        <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }) {
  const config = {
    success: {
      Icon: CheckCircle,
      iconClass: 'text-green-500',
      bar: 'from-green-500 to-emerald-400'
    },
    error: {
      Icon: AlertCircle,
      iconClass: 'text-red-500',
      bar: 'from-red-500 to-pink-500'
    },
    warning: {
      Icon: AlertCircle,
      iconClass: 'text-yellow-500',
      bar: 'from-yellow-500 to-amber-400'
    },
    info: {
      Icon: Info,
      iconClass: 'text-brand-500',
      bar: 'from-brand-500 to-brand-400'
    }
  };
  const { Icon, iconClass, bar } = config[toast.type] || config.info;

  return (
    <div
      role="status"
      className="pointer-events-auto bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden animate-fade-in"
    >
      <div className={`h-1 bg-gradient-to-r ${bar}`} />
      <div className="flex items-start gap-3 p-4">
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconClass}`} />
        <div className="flex-1 min-w-0">
          {toast.title && (
            <p className="text-sm font-bold text-gray-900 dark:text-white mb-0.5">{toast.title}</p>
          )}
          <p className="text-sm text-gray-700 dark:text-neutral-300 font-medium leading-snug break-words">
            {toast.message}
          </p>
        </div>
        <button
          onClick={() => onDismiss(toast.id)}
          className="text-gray-400 dark:text-neutral-500 hover:text-gray-700 dark:hover:text-neutral-200 transition-colors shrink-0"
          aria-label="Fechar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

// Os mesmos avisos na STRONIX Gestão: uma pílula cinza no pé da tela, e só o ícone
// leva a cor da gravidade.
const DA_GESTAO = {
  success: { Icon: CircleCheck, assunto: 'tranquilo' },
  error: { Icon: CircleX, assunto: 'grave' },
  warning: { Icon: CircleAlert, assunto: 'atencao' },
  info: { Icon: Info, assunto: 'neutro' },
};

function AvisosDaGestao({ toasts, onDismiss }) {
  return (
    <div className="gestao pointer-events-none fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[9999] flex flex-col items-center gap-2 bg-transparent">
      {toasts.map((t) => {
        const { Icon, assunto } = DA_GESTAO[t.type] || DA_GESTAO.info;
        return (
          <div
            key={t.id}
            role="status"
            data-assunto={assunto}
            className="pointer-events-auto flex max-w-[440px] animate-in items-center gap-2.5 rounded-[22px] bg-popover py-1 pr-1 pl-4 text-[15px] leading-5 text-popover-foreground shadow-[0_8px_30px_rgb(0_0_0/.18)] ring-1 ring-foreground/10 duration-200 fade-in-0 slide-in-from-bottom-2 dark:bg-[#2c2c2e]"
          >
            <Icon className="size-5 shrink-0 text-assunto-texto" aria-hidden="true" />
            <div className="min-w-0 flex-1 py-2.5 break-words">
              {t.title && <p className="font-semibold">{t.title}</p>}
              <p>{t.message}</p>
            </div>
            <button type="button" onClick={() => onDismiss(t.id)} aria-label="Fechar" className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:anel-foco pointer-coarse:size-11">
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export { ToastContext, ToastProvider, useToast, ToastContainer, ToastItem };
