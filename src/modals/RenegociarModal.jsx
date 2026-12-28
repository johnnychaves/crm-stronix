// O "Renegociar" (spec 2026-12-01-financeiro-contas-a-receber, "As janelas"):
// as parcelas em aberto de um contrato, vencidas primeiro, com caixas de
// marcar; o novo total (começa na soma das marcadas e acompanha a seleção até
// a pessoa digitar), em quantas, o primeiro vencimento e o motivo. As escolhidas
// são canceladas como "Renegociada" e nascem as novas no mesmo contrato.
import { useId, useMemo, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { Checkbox } from '../components/ui/checkbox.jsx';
import { PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT, POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL } from '../lib/format.js';
import { descontoDaRenegociacao, problemaRenegociacao, RENEGOCIACAO_MAX, somaDosTitulos, vezesTexto } from '../lib/financeiro/cobranca.js';
import { lerReais, maskReais } from '../lib/financeiro/recebimento.js';
import { digitarReais } from '../lib/digitarReais.js';
import { hojeEmBrasilia, tituloLegivel } from '../lib/financeiro/titulos.js';
import { renegociar } from '../lib/financeiro/titulosWrites.js';
import { diaCurto } from '../lib/financeiro/telaFinanceiro.js';
import { cn } from '../lib/utils.js';
import { ACTIONS, can } from '../lib/acesso.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);

export function RenegociarModal({ db, lead, appUser, contrato, titulos, marcados = [], onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const lista = useMemo(
    () => (titulos || []).filter((t) => t.status === 'aberto')
      .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)) || (a.ordem ?? 0) - (b.ordem ?? 0)),
    [titulos]
  );
  const [sel, setSel] = useState(() => marcados.filter((id) => lista.some((t) => t.id === id)));
  const [totalDigitado, setTotalDigitado] = useState(null);
  const [vezes, setVezes] = useState(1);
  const [primeiro, setPrimeiro] = useState(hoje);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const baseId = useId();
  const grupoId = useId();
  const totalId = useId();
  const vezesId = useId();
  const primeiroId = useId();
  const motivoId = useId();

  const escolhidos = lista.filter((t) => sel.includes(t.id));
  const soma = somaDosTitulos(escolhidos);
  const totalTexto = totalDigitado ?? maskReais(String(soma));
  const total = lerReais(totalTexto);
  // Desconto na renegociação é de quem cancela parcela (o gestor, no perfil de fábrica): o aviso vem antes de gravar.
  const problema = problemaRenegociacao({ titulos: escolhidos, totalCentavos: total, vezes, primeiroVencimento: primeiro, motivo, hoje, podeDesconto: can(appUser, ACTIONS.FIN_CANCELAR) });
  const desconto = descontoDaRenegociacao(escolhidos, total ?? 0);
  const hint = problema || (desconto > 0 ? `Desconto de ${brl(desconto)} na renegociação.` : '');

  const alternar = (id, marcar) => {
    setErro('');
    setSel((atual) => (marcar ? [...atual, id] : atual.filter((x) => x !== id)));
  };

  const confirmar = async () => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await renegociar({ db, lead, appUser, titulos: escolhidos, totalCentavos: total, vezes, primeiroVencimento: primeiro, motivo: motivo.trim(), ...(agora ? { agora } : {}) });
      toast.success('Renegociação feita.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao renegociar:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    } finally {
      enviando.current = false;
    }
  };

  return (
    <PopupShell
      title="Renegociar"
      lead={lead}
      context={contrato?.planName || ''}
      busy={busy}
      onClose={onClose}
      hint={hint}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Renegociando...' : 'Renegociar'}</PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel id={grupoId}>Parcelas que entram</PopupLabel>
        <div role="group" aria-labelledby={grupoId} className="grid gap-1.5">
          {lista.map((t) => {
            const id = `${baseId}-${t.id}`;
            return (
              <div key={t.id} className="flex items-center gap-2.5 rounded-xl border border-border px-3 py-2">
                <Checkbox id={id} checked={sel.includes(t.id)} onCheckedChange={(v) => alternar(t.id, v === true)} />
                <label htmlFor={id} className="min-w-0 flex-1 text-[13.5px]">
                  {tituloLegivel(t.rotulo)} · {t.vencimento < hoje ? 'venceu' : 'vence'} {diaCurto(t.vencimento, hoje)}
                </label>
                <span className="num text-[13.5px] font-semibold">{brl(t.valorCentavos)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <PopupLabel htmlFor={totalId}>Novo total</PopupLabel>
          <input
            id={totalId}
            inputMode="numeric"
            value={totalTexto}
            onChange={(e) => { setErro(''); setTotalDigitado(digitarReais(e)); }}
            className={cn(POPUP_FIELD, 'num w-full')}
          />
        </div>
        <div>
          <PopupLabel htmlFor={vezesId}>Em quantas</PopupLabel>
          <select id={vezesId} value={vezes} onChange={(e) => { setErro(''); setVezes(Number(e.target.value)); }} className={cn(POPUP_FIELD, 'w-full')}>
            {Array.from({ length: RENEGOCIACAO_MAX }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{total && total >= n ? vezesTexto(total, n) : `${n}x`}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <PopupLabel htmlFor={primeiroId}>Primeiro vencimento</PopupLabel>
        <input id={primeiroId} type="date" min={hoje} value={primeiro} onChange={(e) => { setErro(''); setPrimeiro(e.target.value); }} className={cn(POPUP_FIELD, 'w-full')} />
      </div>
      <div>
        <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
        <textarea
          id={motivoId}
          data-autofocus=""
          rows={2}
          maxLength={200}
          value={motivo}
          onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
          placeholder="Por que a dívida está sendo renegociada"
          className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
        />
      </div>
      {escolhidos.length > 0 && (
        <PopupNote>
          {escolhidos.length === 1 ? 'A parcela escolhida é cancelada' : `As ${escolhidos.length} parcelas escolhidas são canceladas`} como "Renegociada" e {vezes === 1 ? 'nasce 1 nova' : `nascem ${vezes} novas`} no mesmo contrato.
        </PopupNote>
      )}
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
