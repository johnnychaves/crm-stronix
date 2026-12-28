// Cancelar um contrato recorrente (Johnny, 24/12/2026): o aviso prévio de 30
// dias mora aqui, e o encerramento pode ficar programado para outro dia. Até
// lá o contrato segue valendo e cobrando; no dia seguinte, o servidor cancela
// sozinho (api/_payRenovacao.js). O "Hoje, sem aviso prévio" segue para a
// janela de cancelar de sempre (`onNaHora`).
import { useId, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { RadioGroup, RadioGroupOption } from '../components/ui/radio-group.jsx';
import { cn } from '../lib/utils.js';
import { fmtBRL } from '../lib/format.js';
import { motivoJaDito } from '../lib/coordenacao.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../lib/motivos.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { AVISO_PREVIO_DIAS, abertasDoContrato, parcelasDepoisDaSaida, saidaNova, somarDias } from '../lib/pay/recorrencia.js';

const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const MOTIVOS = opcoesDe('contrato');
const parcelas = (lista) => (lista.length
  ? `${lista.length === 1 ? '1 parcela' : `${lista.length} parcelas`}, ${fmtBRL(lista.reduce((s, t) => s + t.valorCentavos, 0) / 100)}` : 'Nada');

export function EncerrarRecorrenteModal({ lead, contract, titulos = null, titulosErro = false, fimDia, onNaHora, onClose, onDone }) {
  const toast = useToast();
  const [hoje] = useState(() => hojeEmBrasilia());
  const semAviso = saidaNova({ contrato: contract, fimDia, hoje }).problema;
  const [quando, setQuando] = useState(semAviso ? 'hoje' : 'aviso');
  const [dia, setDia] = useState('');
  const [dito] = useState(() => motivoJaDito(lead));
  const [motivo, setMotivo] = useState(dito?.motivo || '');
  const [frase, setFrase] = useState(dito?.frase || '');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const ids = { quando: useId(), dia: useId(), motivo: useId(), frase: useId() };
  const minimo = somarDias(hoje, AVISO_PREVIO_DIAS);
  const conta = saidaNova({ contrato: contract, fimDia, hoje, ate: quando === 'data' ? dia : undefined, motivo });
  const ate = quando !== 'hoje' && conta.saida ? conta.saida.ate : '';
  const naHora = quando === 'hoje';
  const falta = naHora ? '' : conta.problema || (!motivo ? 'Escolha o motivo.' : faltaFrase(motivo, frase) ? OUTRO_PEDE_FRASE : '');
  const lidas = titulos || [];
  const texto = (lista) => (titulosErro ? 'Não deu para ler' : titulos ? parcelas(lista) : 'Lendo…');

  const opcoes = [
    ...(semAviso ? [] : [
      { id: 'aviso', nome: `Com aviso prévio de ${AVISO_PREVIO_DIAS} dias`, apoio: `Último dia em ${data(minimo)}` },
      { id: 'data', nome: 'Programar outra data', apoio: `A partir de ${data(minimo)}` },
    ]),
    { id: 'hoje', nome: 'Hoje, sem aviso prévio', apoio: 'Para contrato lançado por engano ou combinado com o gestor' },
  ];
  const escolher = (id) => { setErro(''); setQuando(id); };

  const confirmar = async () => {
    if (naHora) { onNaHora(); return; }
    if (enviando.current || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await chamarPay('pay-rec-sair', { contratoId: contract.id, sair: true, ate, motivo, frase: motivo === 'outro' ? frase.trim() : '' });
      toast.success(`Encerramento programado para ${data(ate)}. Dá para desfazer até lá.`);
      onDone?.();
    } catch (e) {
      setErro(e?.message || 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Cancelar contrato"
      lead={lead}
      context={contract.planName || null}
      busy={busy}
      onClose={onClose}
      hint={erro || falta}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(falta)}>
            {busy ? 'Programando...' : naHora ? 'Continuar' : 'Programar encerramento'}
          </PopupButton>
        </>
      )}
    >
      {semAviso && <PopupNote>{semAviso}</PopupNote>}
      <div>
        <PopupLabel id={ids.quando}>Quando termina</PopupLabel>
        <RadioGroup value={quando} onValueChange={escolher} aria-labelledby={ids.quando} className="grid gap-0 divide-y divide-border overflow-hidden rounded-[14px] border border-border">
          {opcoes.map(({ id, nome, apoio }) => (
            <RadioGroupOption key={id} value={id} data-autofocus={id === quando ? '' : undefined} className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition hover:bg-muted/60 focus-visible:ring-inset first:rounded-t-[13px] last:rounded-b-[13px]">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold leading-tight text-foreground">{nome}</span>
                <span className="num mt-0.5 block text-[12.5px] leading-snug text-muted-foreground">{apoio}</span>
              </span>
              <Check size={17} strokeWidth={2.6} aria-hidden="true" className={cn('shrink-0 text-brand-600 dark:text-[#9FBCFF]', id !== quando && 'invisible')} />
            </RadioGroupOption>
          ))}
        </RadioGroup>
        {quando === 'data' && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <label htmlFor={ids.dia} className="text-[13.5px] font-medium">Último dia do contrato</label>
            <input
              id={ids.dia} type="date" min={minimo} max={fimDia ? somarDias(fimDia, -1) : undefined} value={dia}
              onChange={(e) => { setErro(''); setDia(e.target.value); }} className={cn(POPUP_FIELD, 'num w-44')}
            />
          </div>
        )}
      </div>
      {naHora ? (
        <p className="text-[13.5px] leading-snug text-muted-foreground">O contrato é cancelado agora e o cartão deixa de ser cobrado. Na próxima tela você confirma o motivo e as parcelas em aberto.</p>
      ) : (
        <>
          <dl className="divide-y divide-border rounded-[14px] border border-border">
            {[
              ['Último dia', ate ? data(ate) : 'Escolha a data'],
              ['Ainda será cobrado', ate ? texto(abertasDoContrato(contract.id, lidas).filter((t) => t.vencimento <= ate)) : '—'],
              ['Deixa de ser cobrado', ate ? texto(parcelasDepoisDaSaida(contract.id, lidas, ate)) : '—'],
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="flex items-baseline justify-between gap-3 px-3.5 py-2.5 text-[13.5px]">
                <dt className="text-muted-foreground">{rotulo}</dt><dd className="num text-right font-semibold">{valor}</dd>
              </div>
            ))}
          </dl>
          <div>
            <PopupLabel id={ids.motivo}>{MOMENTOS.contrato.pergunta}</PopupLabel>
            <ChoiceChips options={MOTIVOS} value={motivo} onChange={(v) => { setErro(''); setMotivo(v); }} labelledBy={ids.motivo} />
            {motivo === 'outro' && (
              <input
                aria-label={OUTRO_PEDE_FRASE}
                placeholder={OUTRO_PEDE_FRASE}
                maxLength={300}
                value={frase}
                onChange={(e) => { setErro(''); setFrase(e.target.value); }}
                className={cn(POPUP_FIELD, 'mt-2.5 w-full')}
              />
            )}
          </div>
        </>
      )}
    </PopupShell>
  );
}
