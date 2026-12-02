// O "Ver recebimento" de uma parcela paga (spec
// 2026-11-29-financeiro-do-cliente, seção 4): o valor, a forma, as vezes, a
// data e quem recebeu. O gestor desfaz o recebimento com o motivo: o título
// volta a aberto, e o restante ainda em aberto é cancelado junto. Com o
// restante já pago, o desfazer espera o recebimento do restante ser desfeito.
import { useEffect, useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { ACTIONS, can } from '../lib/acesso.js';
import { fmtBRL } from '../lib/format.js';
import { cpfFinal } from '../lib/financeiro/recebimento.js';
import { restanteDe, tituloLegivel, totalRecebidoCentavos } from '../lib/financeiro/titulos.js';
import { desfazerRecebimento } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';

const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmmaaaa = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const SITUACAO = { aberto: 'em aberto', pago: 'paga', cancelado: 'cancelada' };

function Linha({ rotulo, children }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-2 last:border-b-0">
      <dt className="text-[13px] text-muted-foreground">{rotulo}</dt>
      <dd className="num text-right text-[13.5px] font-medium">{children}</dd>
    </div>
  );
}

export function VerRecebimentoModal({ db, lead, appUser, titulo, titulos, contrato, onClose, onDone }) {
  const toast = useToast();
  const gestor = can(appUser, ACTIONS.FIN_DESFAZER); // quem desfaz o recebimento
  const r = titulo?.recebimento || {};
  const acrescimo = (Number(r.multaCentavos) || 0) + (Number(r.jurosCentavos) || 0);
  const dispensa = r.acrescimoDispensado || null;
  const restante = restanteDe(titulo, titulos);
  const restantePago = restante?.status === 'pago';
  const [desfazendo, setDesfazendo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const motivoId = useId();
  const enviando = useRef(false);
  // O Voltar some junto com o campo do motivo: o foco vai ao "Desfazer
  // recebimento" que abriu o motivo, e não cai no body.
  const abrirRef = useRef(null);
  const voltou = useRef(false);
  useEffect(() => {
    if (!desfazendo && voltou.current) { voltou.current = false; abrirRef.current?.focus(); }
  }, [desfazendo]);

  const contexto = [contrato?.planName, `${tituloLegivel(titulo?.rotulo)}, vence ${ddmmaaaa(titulo?.vencimento)}`].filter(Boolean).join(' · ');
  const hint = erro
    || (gestor && restantePago ? 'Desfaça antes o recebimento do restante.' : '')
    || (desfazendo && !motivo.trim() ? 'Escreva o motivo.' : '');

  const confirmar = async () => {
    if (enviando.current || busy || restantePago || !motivo.trim()) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await desfazerRecebimento({ db, lead, appUser, titulo, motivo: motivo.trim() });
      toast.success('Recebimento desfeito.');
      onDone?.();
    } catch (e) {
      if (!e?.code) console.error('Erro ao desfazer o recebimento:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title={desfazendo ? 'Desfazer recebimento' : 'Recebimento'}
      lead={lead}
      context={contexto}
      busy={busy}
      onClose={onClose}
      hint={hint}
      actions={desfazendo ? (
        <>
          <PopupButton kind="ghost" onClick={() => { voltou.current = true; setDesfazendo(false); setErro(''); }} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind="danger" onClick={confirmar} disabled={busy || restantePago || !motivo.trim()}>
            {busy ? 'Desfazendo...' : 'Desfazer recebimento'}
          </PopupButton>
        </>
      ) : (
        <>
          <PopupButton kind="ghost" onClick={onClose}>Fechar</PopupButton>
          {gestor && (
            <PopupButton ref={abrirRef} kind="danger" onClick={() => setDesfazendo(true)} disabled={restantePago}>Desfazer recebimento</PopupButton>
          )}
        </>
      )}
    >
      <dl>
        <Linha rotulo="Valor recebido">
          {brl(r.valorCentavos)}
          {r.valorCentavos < titulo?.valorCentavos ? <span className="font-normal text-muted-foreground"> de {brl(titulo.valorCentavos)}</span> : null}
        </Linha>
        {r.multaCentavos > 0 && <Linha rotulo="Multa">{brl(r.multaCentavos)}</Linha>}
        {r.jurosCentavos > 0 && <Linha rotulo="Juros">{brl(r.jurosCentavos)}</Linha>}
        {acrescimo > 0 && <Linha rotulo="Total recebido">{brl(totalRecebidoCentavos(r))}</Linha>}
        {dispensa && (
          <Linha rotulo="Multa e juros">Dispensados: {dispensa.motivo} ({brl((Number(dispensa.multaCentavos) || 0) + (Number(dispensa.jurosCentavos) || 0))})</Linha>
        )}
        <Linha rotulo="Forma">{[r.forma, r.vezesCartao > 1 ? `em ${r.vezesCartao}x` : null].filter(Boolean).join(' ') || 'Não informada'}</Linha>
        <Linha rotulo="Data do recebimento">{ddmmaaaa(r.data) || 'Não informada'}</Linha>
        {r.bandeira && <Linha rotulo="Bandeira">{r.bandeira}</Linha>}
        {r.autorizacao && <Linha rotulo="Autorização">{r.autorizacao}</Linha>}
        {r.nsu && <Linha rotulo="NSU">{r.nsu}</Linha>}
        {r.detalhe && <Linha rotulo="Detalhe">{r.detalhe}</Linha>}
        {r.titularNome && (
          <Linha rotulo="Cartão de">{[r.titularNome, cpfFinal(r.titularCpf) && `CPF ${cpfFinal(r.titularCpf)}`].filter(Boolean).join(', ')}</Linha>
        )}
        {r.obs && <Linha rotulo="Observação">{r.obs}</Linha>}
        <Linha rotulo="Recebido por">{r.porNome || 'Não informado'}</Linha>
        {restante && (
          <Linha rotulo="Restante">{brl(restante.valorCentavos)}, vence {ddmmaaaa(restante.vencimento)}, {SITUACAO[restante.status] || restante.status}</Linha>
        )}
      </dl>

      {desfazendo && (
        <>
          {restante?.status === 'aberto' && (
            <PopupNote>O restante de {brl(restante.valorCentavos)}, ainda em aberto, é cancelado junto.</PopupNote>
          )}
          <div>
            <PopupLabel htmlFor={motivoId}>Motivo</PopupLabel>
            <textarea
              id={motivoId}
              autoFocus
              rows={2}
              value={motivo}
              onChange={(e) => { setErro(''); setMotivo(e.target.value); }}
              placeholder="Por que o recebimento está sendo desfeito"
              className={cn(POPUP_FIELD, 'h-auto w-full resize-none py-2.5 leading-[1.45]')}
            />
          </div>
        </>
      )}
    </PopupShell>
  );
}
