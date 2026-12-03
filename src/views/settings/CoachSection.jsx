import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { Dumbbell } from 'lucide-react';
import { auth } from '../../lib/firebase.js';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { ESTADO_COACH, coachEstado } from '../../lib/coachIntegration.js';

// A ponte com o STRONIX Coach (spec coach-app
// docs/superpowers/specs/2026-12-03-ponte-stronilead-design.md). O gestor liga
// e desliga; a chave é gerada e entregue ao Coach de servidor para servidor e
// nunca aparece aqui. O estado vem de tenants/{id}.integrations.coach, e toda
// escrita passa pelo /api/zap.

const TEXTO = {
  [ESTADO_COACH.DESLIGADO]: 'Desligado',
  [ESTADO_COACH.LIGANDO]: 'Ligando…',
  [ESTADO_COACH.LIGADO]: 'Ligado',
  [ESTADO_COACH.ERRO]: 'Não deu para ligar',
};
const TOM = {
  [ESTADO_COACH.DESLIGADO]: 'bg-slate-400',
  [ESTADO_COACH.LIGANDO]: 'bg-amber-500',
  [ESTADO_COACH.LIGADO]: 'bg-emerald-500',
  [ESTADO_COACH.ERRO]: 'bg-rose-500',
};
const TOM_TEXTO = {
  [ESTADO_COACH.DESLIGADO]: 'text-muted-foreground',
  [ESTADO_COACH.LIGANDO]: 'text-amber-600 dark:text-amber-400',
  [ESTADO_COACH.LIGADO]: 'text-emerald-600 dark:text-emerald-400',
  [ESTADO_COACH.ERRO]: 'text-rose-600 dark:text-rose-400',
};

const paraData = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : null);
const quando = (v) => {
  const d = paraData(v);
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : null;
};

export function CoachSection({ db, appUser, listenersActive = true }) {
  const toast = useToast();
  const tenantId = appUser?.tenantId;
  const [integracao, setIntegracao] = useState(null);
  const [lido, setLido] = useState(false);
  // Leitura falhou: o estado é desconhecido, e a tela não oferece ligar nem desligar.
  const [falhou, setFalhou] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (!db || !tenantId || !listenersActive) return undefined;
    return onSnapshot(
      doc(db, 'tenants', tenantId),
      (snap) => {
        setIntegracao(snap.exists() ? snap.data()?.integrations?.coach || null : null);
        setFalhou(false);
        setLido(true);
      },
      (err) => { console.error('coach integration', err); setFalhou(true); setLido(true); },
    );
  }, [db, tenantId, listenersActive]);

  const chamar = async (acao) => {
    const res = await fetch('/api/zap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      body: JSON.stringify({ action: acao }),
    });
    const dados = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(dados?.message || 'Não foi possível falar com o STRONIX Coach.');
    return dados;
  };

  const executar = async (acao, sucesso) => {
    setOcupado(true);
    try {
      await chamar(acao);
      toast.success(sucesso);
    } catch (err) {
      console.error(err);
      toast.error(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const ligar = () => {
    if (!window.confirm(
      'Ligar o STRONIX Coach?\n\nO Coach passa a receber a lista dos alunos ativos. Nenhum aluno recebe convite, código ou e-mail agora: o acesso dos alunos ao app só é liberado depois, à parte.',
    )) return undefined;
    return executar('coach-ligar', 'STRONIX Coach ligado.');
  };

  const desligar = () => {
    if (!window.confirm(
      'Desligar o STRONIX Coach?\n\nO Coach para de receber atualizações na hora. Quem já entra no app continua entrando, só sem os dados novos.',
    )) return undefined;
    return executar('coach-desligar', 'STRONIX Coach desligado.');
  };

  if (!lido) return <div className="text-center text-[13px] text-muted-foreground py-12">Carregando o STRONIX Coach…</div>;
  if (falhou) {
    return (
      <div className="flex flex-col gap-5">
        <SettingsSectionHeader title="STRONIX Coach" hint="Não deu para ler o estado da ligação." />
        <p role="alert" className="text-[13px] text-muted-foreground">
          Recarregue a página. Enquanto isso, nada foi mudado na ligação.
        </p>
      </div>
    );
  }

  const estado = coachEstado(integracao);
  const ligadoEm = estado === ESTADO_COACH.LIGADO ? quando(integracao?.ligadoEm) : null;

  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="STRONIX Coach"
        hint="O app de treino da academia. Ligado, ele recebe todo dia a lista dos alunos ativos, com o plano e o professor."
      />
      <SettingsPanel icon={<Dumbbell size={16} />} title="Ligação" hint="A ligação é feita entre os dois sistemas. Não há chave para copiar.">
        <div className="px-5 pb-5 flex flex-col gap-3">
          <div className="flex items-center gap-2" role="status">
            <span className={cn('size-[7px] rounded-full shrink-0', TOM[estado])} />
            <span className={cn('text-[12.5px] font-semibold', TOM_TEXTO[estado])}>{TEXTO[estado]}</span>
            {ligadoEm && <span className="text-[12px] text-muted-foreground">desde {ligadoEm}</span>}
          </div>
          {estado === ESTADO_COACH.ERRO && (
            <p className="text-[12.5px] text-rose-600 dark:text-rose-400">
              O Coach não confirmou a ligação. Tente de novo em alguns minutos.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {estado === ESTADO_COACH.LIGADO ? (
              <SettingsBtn onClick={desligar} disabled={ocupado}>Desligar</SettingsBtn>
            ) : (
              <SettingsBtn kind="primary" onClick={ligar} disabled={ocupado || estado === ESTADO_COACH.LIGANDO}>
                {estado === ESTADO_COACH.ERRO ? 'Tentar de novo' : 'Ligar'}
              </SettingsBtn>
            )}
          </div>
        </div>
        <PanelNote>
          Ligar não manda convite, código nem e-mail a nenhum aluno. O acesso dos alunos ao app é liberado à parte, quando a academia decidir.
        </PanelNote>
      </SettingsPanel>
    </div>
  );
}
