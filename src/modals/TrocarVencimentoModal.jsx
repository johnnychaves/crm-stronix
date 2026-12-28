// O "Trocar vencimento" de uma parcela em aberto (spec
// 2026-12-01-financeiro-contas-a-receber, "As janelas"): o vencimento de hoje,
// o novo (hoje ou depois) e o motivo. Aberto pela aba Financeiro da ficha e
// pela tela Financeiro.
import { useId, useRef, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { fmtBRL } from '../lib/format.js';
import { problemaTrocaVencimento } from '../lib/financeiro/cobranca.js';
import { somaDias } from '../lib/financeiro/receberTela.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { trocarVencimento } from '../lib/financeiro/titulosWrites.js';
import { CampoDaJanela, DiaDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Linha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const DIAS_A_MAIS = [3, 7, 10, 15];

export function TrocarVencimentoModal({ db, lead, appUser, titulo, contrato, onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [para, setPara] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const paraId = useId();
  const atualId = useId();
  const enviando = useRef(false);

  const vence = titulo?.vencimento || '';
  const vencida = vence < hoje;
  // Os dias a mais contam de hoje na parcela vencida, senão o dia novo já nasceria passado.
  const base = vencida ? hoje : vence;
  const problema = problemaTrocaVencimento({ titulo, para, motivo, hoje });
  const diaServe = Boolean(para) && para >= hoje && para !== vence;
  const mudarDia = (dia) => { setErro(''); setPara(dia); };

  const confirmar = async () => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await trocarVencimento({ db, lead, appUser, titulo, para, motivo: motivo.trim(), ...(agora ? { agora } : {}) });
      toast.success('Vencimento trocado.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao trocar o vencimento:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    } finally {
      enviando.current = false;
    }
  };

  return (
    <JanelaDaFicha
      titulo="Trocar vencimento"
      sub={[lead?.name, contrato?.planName, `${tituloLegivel(titulo?.rotulo)}, ${brl(titulo?.valorCentavos)}`].filter(Boolean).join(' · ')}
      assunto="azul"
      Icone={CalendarClock}
      botao="Trocar"
      falta={problema}
      salvando={busy}
      salvandoTexto="Trocando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Grupo falta={!diaServe}>
        <Linha nome={vencida ? 'Venceu em' : 'Vence em'}>
          <span id={atualId} className="shrink-0 tabular-nums text-muted-foreground"><span className="sr-only">{vencida ? 'Venceu em ' : 'Vence em '}</span>{ddmmaaaa(vence)}</span>
        </Linha>
        <div className="px-4 py-3">
          <p className="pb-2 text-[15px]">Quantos dias a mais?</p>
          <Pilulas
            nome="Quantos dias a mais?"
            itens={DIAS_A_MAIS.map((n) => [somaDias(base, n), `${n} dias`])}
            valor={para}
            onMudar={mudarDia}
          />
        </div>
        <Linha nome={<label htmlFor={paraId}>Passa a vencer em</label>}>
          <DiaDaJanela id={paraId} nome="Passa a vencer em" valor={para} onMudar={mudarDia} hoje={hoje} min={hoje} descrito={atualId} />
        </Linha>
      </Grupo>
      {diaServe && (
        <Muda nome="Vencimento" de={ddmmaaaa(vence)} para={ddmmaaaa(para)}>
          {vencida ? 'Ela sai do atraso, e a multa e os juros passam a contar do dia novo.' : 'As outras parcelas ficam como estão.'}
        </Muda>
      )}
      <div data-falta={!motivo.trim() || undefined}>
        <CampoDaJanela nome="Motivo" maxLength={200} value={motivo} onChange={(e) => { setErro(''); setMotivo(e.target.value); }} placeholder="Por que o vencimento mudou" />
      </div>
    </JanelaDaFicha>
  );
}
