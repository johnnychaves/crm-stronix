// As regras do Mudar fase, as mesmas na ficha do Stronilead (PhaseChanger) e na
// da STRONIX Gestão (MudarFaseDaFicha): o funil, a fase de destino e, na ida para o
// funil de Indicações, quem indicou. Quem grava é o handlePhaseConfirm da ficha.
import { useState } from 'react';
import { isReferralFunnel } from '../lib/referrals.js';

// Os dois fins do funil têm nome fixo.
export const VENDA = 'Venda';
export const PERDA = 'Perda';

const etapas = (n) => `${n} ${n === 1 ? 'etapa' : 'etapas'}`;

export function useMudarFase({ lead, funnels = [], statuses = [], onConfirm }) {
  const originalFunnelId = lead?.funnelId || funnels[0]?.id || '';
  const originalFunnel = funnels.find((f) => f.id === originalFunnelId) || funnels[0];
  const originalStage = lead?.status || '';
  const firstName = (lead?.name || '').split(' ')[0] || 'o lead';

  const [funnelId, setFunnelId] = useState(originalFunnelId);
  const [target, setTarget] = useState(''); // nome da fase
  const [note, setNote] = useState('');
  const [referrer, setReferrer] = useState(null); // cliente indicador (funil de Indicações)

  const funnel = funnels.find((f) => f.id === funnelId) || funnels[0];
  const fases = statuses
    .filter((s) => s.funnelId === funnelId)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const sameFunnel = funnelId === originalFunnelId;
  const curIdx = sameFunnel ? fases.findIndex((s) => s.name === originalStage) : -1;
  const targetIdx = target ? fases.findIndex((s) => s.name === target) : -1;
  const encerra = target === VENDA || target === PERDA;
  const changed = Boolean(target) && !(sameFunnel && target === originalStage);

  // Mover PRO funil de Indicações sem vínculo exige escolher o indicador —
  // mantém o coorte do funil 100% rastreável. Venda/Perda ficam de fora:
  // esses alvos caem nos fluxos próprios sem trocar o funil.
  const movingToReferral = Boolean(funnel && isReferralFunnel(funnel) && funnelId !== originalFunnelId);
  const needsReferrer = movingToReferral && !lead?.referredById && Boolean(target) && !encerra;
  const ready = changed && !(needsReferrer && !referrer);

  const ehAtual = (nome) => sameFunnel && nome === originalStage;
  // Quanto a fase da posição `i` anda a partir da de agora.
  const anda = (i) => (curIdx < 0 ? `Etapa ${i + 1}` : `${i > curIdx ? 'Avança' : 'Volta'} ${etapas(Math.abs(i - curIdx))}`);

  let resumo = '';
  if (changed) {
    if (encerra) resumo = 'Encerra o ciclo.';
    else if (!sameFunnel) resumo = `${originalFunnel?.name} para ${funnel?.name}.`;
    else if (curIdx >= 0 && targetIdx >= 0) resumo = `${anda(targetIdx)}.`;
  }

  return {
    originalFunnelId, originalStage, firstName, funnel, funnelId, fases, sameFunnel, target, encerra, changed,
    needsReferrer, ready, ehAtual, anda, resumo, note, setNote, referrer, setReferrer,
    pickFunnel: (id) => { setFunnelId(id); setTarget(''); setReferrer(null); },
    pickTarget: setTarget,
    limpar: () => { setTarget(''); setFunnelId(originalFunnelId); setNote(''); setReferrer(null); },
    confirmar: () => { if (ready) onConfirm?.({ funnelId, targetStatus: target, note, referrer }); },
  };
}
