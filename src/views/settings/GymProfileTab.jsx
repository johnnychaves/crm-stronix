import { useMemo, useState } from 'react';
import { Building2, Check } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext.jsx';
import { usePerfilDaAcademia } from '../../hooks/usePerfilDaAcademia.js';
import { GymProfileFields } from '../../components/profile/GymProfileFields.jsx';
import { Btn } from '../../components/ui/Btn.jsx';
import { GymBrandingCard } from './GymBrandingCard.jsx';

// Página "Perfil da academia" (admin do tenant). Lê/grava via /api/asaas
// (handleTenantSelf: GET + POST action:'updateProfile'). Os campos + lookups
// vivem em GymProfileFields, a leitura e a gravação em hooks/usePerfilDaAcademia.js
// e o mapeamento form↔tenant em lib/gymProfile.js.

// Campos que contam para a completude (complemento e nome fantasia são opcionais).
const SCORED = [
  ['cnpjCpf', 'CNPJ'], ['legalName', 'razão social'],
  ['cep', 'CEP'], ['street', 'rua'], ['number', 'número'], ['neighborhood', 'bairro'],
  ['city', 'cidade'], ['state', 'UF'],
  ['responsibleName', 'responsável'], ['responsibleCpf', 'CPF'], ['responsibleBirth', 'nascimento'],
  ['whatsapp', 'WhatsApp'], ['email', 'e-mail comercial'], ['phone', 'telefone'],
];

function Ring({ pct }) {
  const r = 26, c = 2 * Math.PI * r, off = c * (1 - pct / 100);
  return (
    <div className="relative shrink-0" style={{ width: 60, height: 60 }} aria-label={`Perfil ${pct}% completo`}>
      <svg viewBox="0 0 60 60" width="60" height="60">
        <circle cx="30" cy="30" r={r} fill="none" stroke="currentColor" className="text-slate-200 dark:text-white/10" strokeWidth="6" />
        <circle cx="30" cy="30" r={r} fill="none" stroke="currentColor" className="text-brand-600" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={off} transform="rotate(-90 30 30)" style={{ transition: 'stroke-dashoffset .5s ease' }} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-[14px] font-bold text-brand-700 dark:text-brand-300 num">{pct}%</span>
    </div>
  );
}

function GymProfileTab() {
  const toast = useToast();
  const { form, trocar: onChange, displayName, branding, estado, saving, save: salvar } = usePerfilDaAcademia();
  const [cpfInvalid, setCpfInvalid] = useState(false);

  const pct = useMemo(() => {
    const filled = SCORED.filter(([k]) => String(form[k] || '').trim()).length;
    return Math.round((filled / SCORED.length) * 100);
  }, [form]);
  const missing = useMemo(() => SCORED.filter(([k]) => !String(form[k] || '').trim()).map(([, l]) => l), [form]);

  const save = () => {
    if (cpfInvalid) { toast.warning('O CPF do responsável é inválido. Corrija antes de salvar.'); return; }
    salvar();
  };

  if (estado === 'lendo') return <div className="text-center text-[13px] text-slate-400 py-12">Carregando o perfil…</div>;
  // Sem a leitura, o formulário viria em branco, e salvar apagaria os dados.
  if (estado === 'erro') return <p role="alert" className="text-center text-[13px] text-slate-400 py-12">Não deu para ler o perfil da academia. Recarregue a página.</p>;

  const cityUf = [form.city, form.state].filter(Boolean).join(' · ');
  return (
    // @container: os campos quebram pelo espaço da coluna, e não pela largura da janela. Dentro das Configurações o trilho ocupa a lateral.
    <div className="@container flex flex-col gap-5">
      <div className="rounded-2xl border border-border bg-card shadow-card overflow-hidden">
        <div className="h-1 bg-brand-600" />
        <div className="p-5 flex items-center gap-4">
          <div className="w-[58px] h-[58px] rounded-xl bg-slate-100 dark:bg-white/[0.06] grid place-items-center text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true">
            <Building2 className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[19px] font-bold tracking-tight truncate">{form.tradeName || displayName || 'Sua academia'}</h3>
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              <span className="num">{form.cnpjCpf ? `CNPJ ${form.cnpjCpf}` : 'CNPJ não informado'}</span>{cityUf ? ` · ${cityUf}` : ''}
            </p>
          </div>
          <Ring pct={pct} />
        </div>
        {missing.length > 0 && (
          <div className="px-5 pb-4 text-[11.5px] text-slate-400">
            Faltam: {missing.slice(0, 3).join(', ')}{missing.length > 3 ? ` e +${missing.length - 3}` : ''}.
          </div>
        )}
      </div>

      <GymBrandingCard initial={branding} name={form.tradeName || displayName || 'Sua academia'} />

      <GymProfileFields value={form} onChange={onChange} wrapInCards onValidityChange={setCpfInvalid} />

      <div className="flex justify-end">
        <Btn kind="brand" size="md" icon={<Check size={15} />} onClick={save} disabled={saving}>{saving ? 'Salvando…' : 'Salvar perfil'}</Btn>
      </div>
    </div>
  );
}

export { GymProfileTab };
