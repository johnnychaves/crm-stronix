// O Receber de um título (spec 2026-11-29-financeiro-do-cliente, seção 3;
// mockup 2026-11-28-financeiro.html, tela 2). Abre pela aba Financeiro e pelo
// "Confirmar e receber agora" da venda. O valor recebido vem com o da parcela;
// recebendo menos, o restante vira um título novo. A conta é o
// planoDoRecebimento, e a gravação, uma transação (receberTitulo).
import { useId, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { fmtBRL, parseValorBRL, valorToInput } from '../lib/format.js';
import { FORMAS, hojeEmBrasilia, limiteDoCartao, planoDoRecebimento, tituloLegivel } from '../lib/financeiro/titulos.js';
import { receberTitulo } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const CREDITO = 'Cartão de crédito';
const OPCOES = FORMAS.map((f) => ({ id: f, label: f }));
const AVISO = 'rounded-xl bg-amber-50 px-3 py-2.5 text-[13px] leading-snug text-amber-800 dark:bg-amber-500/10 dark:text-amber-200';

// `contrato` dá o plano e o limite do cartão (parcelasRegra). `agora` só para
// teste.
export function ReceberTituloModal({ db, lead, appUser, titulo, contrato, onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const limite = limiteDoCartao(contrato);
  const [texto, setTexto] = useState(valorToInput((Number(titulo?.valorCentavos) || 0) / 100));
  const [forma, setForma] = useState(null);
  const [vezes, setVezes] = useState(1);
  const [data, setData] = useState(hoje);
  const [vencRestante, setVencRestante] = useState(titulo?.vencimento || hoje);
  const [trocarVenc, setTrocarVenc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const ids = { recebido: useId(), parcela: useId(), forma: useId(), vezes: useId(), data: useId(), venc: useId() };

  const lido = parseValorBRL(texto);
  const recebidoCentavos = lido == null ? null : Math.round(lido * 100);
  const plano = planoDoRecebimento({
    titulo, recebidoCentavos, forma, vezesCartao: vezes, data, hoje, vencimentoRestante: vencRestante, limiteCartao: limite,
  });
  const contexto = [contrato?.planName, `${tituloLegivel(titulo?.rotulo)}, vence ${ddmmaaaa(titulo?.vencimento)}`].filter(Boolean).join(' · ');

  // Qualquer mudança no formulário tira o erro da gravação anterior.
  const mudar = (fn) => (v) => { setErro(''); fn(v); };

  const confirmar = async () => {
    if (busy || plano.problema) return;
    setBusy(true);
    setErro('');
    try {
      await receberTitulo({
        db, lead, appUser, titulo,
        recebimento: {
          valorCentavos: recebidoCentavos,
          forma,
          vezesCartao: plano.vezesCartao,
          data,
          vencimentoRestante: plano.restanteCentavos > 0 ? vencRestante : null,
        },
      });
      toast.success('Parcela recebida.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao receber o título:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Receber parcela"
      lead={lead}
      context={contexto}
      busy={busy}
      onClose={onClose}
      hint={erro || plano.problema || ''}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(plano.problema)}>
            {busy ? 'Recebendo...' : recebidoCentavos > 0 ? `Receber ${brl(recebidoCentavos)}` : 'Receber'}
          </PopupButton>
        </>
      )}
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <PopupLabel htmlFor={ids.parcela}>Valor da parcela</PopupLabel>
          <input id={ids.parcela} readOnly tabIndex={-1} value={brl(titulo?.valorCentavos)} className={cn(POPUP_FIELD, 'num w-full text-muted-foreground')} />
        </div>
        <div>
          <PopupLabel htmlFor={ids.recebido}>Valor recebido</PopupLabel>
          <input
            id={ids.recebido}
            data-autofocus=""
            inputMode="decimal"
            autoComplete="off"
            value={texto}
            onChange={(e) => mudar(setTexto)(e.target.value)}
            className={cn(POPUP_FIELD, 'num w-full')}
          />
        </div>
      </div>

      {plano.restanteCentavos > 0 && (
        <div className={AVISO}>
          <p>
            Faltam <b className="num">{brl(plano.restanteCentavos)}</b>. Será gerado um novo título de <b className="num">{brl(plano.restanteCentavos)}</b> com
            o restante, vencendo em <b className="num">{ddmmaaaa(vencRestante)}</b>.
            {!trocarVenc && (
              <>
                {' '}
                <button type="button" onClick={() => setTrocarVenc(true)} className="rounded font-semibold underline underline-offset-2 outline-none focus-visible:anel-foco">
                  Trocar
                </button>
              </>
            )}
          </p>
          {trocarVenc && (
            <div className="mt-2.5">
              <PopupLabel htmlFor={ids.venc}>Vencimento do restante</PopupLabel>
              <input id={ids.venc} type="date" autoFocus value={vencRestante} onChange={(e) => mudar(setVencRestante)(e.target.value)} className={cn(POPUP_FIELD, 'num w-[190px]')} />
            </div>
          )}
        </div>
      )}

      <div>
        <PopupLabel id={ids.forma}>Forma de pagamento</PopupLabel>
        <ChoiceChips options={OPCOES} value={forma} onChange={mudar(setForma)} labelledBy={ids.forma} />
        {forma === CREDITO && (
          <div className="mt-3">
            <PopupLabel htmlFor={ids.vezes}>Em quantas vezes no cartão</PopupLabel>
            <select id={ids.vezes} value={vezes} onChange={(e) => mudar(setVezes)(Number(e.target.value))} className={cn(POPUP_FIELD, 'w-[160px]')}>
              {Array.from({ length: limite }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}x</option>)}
            </select>
            <p className="mt-1.5 text-[12.5px] text-muted-foreground">
              {limite === 1 ? 'Este contrato é só à vista no cartão.' : `Este contrato parcela no cartão em até ${limite}x.`}
            </p>
          </div>
        )}
      </div>

      <div>
        <PopupLabel htmlFor={ids.data}>Data do recebimento</PopupLabel>
        <input id={ids.data} type="date" max={hoje} value={data} onChange={(e) => mudar(setData)(e.target.value)} className={cn(POPUP_FIELD, 'num w-[190px]')} />
      </div>
    </PopupShell>
  );
}
