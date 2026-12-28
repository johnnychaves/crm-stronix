// As janelas de uma conta: marcar como paga (uma ou várias de uma vez), confirmar
// o valor que era estimado, cancelar e desfazer o pagamento. O sistema só
// registra: ninguém paga por aqui.
import { useId, useState } from 'react';
import { Receipt } from 'lucide-react';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../../../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../../../components/dailygoal/popup/popupKit.js';
import { DiaCampo, LinhaDoValor } from '../../../components/financeiro/receberPartes.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { lerReais } from '../../../lib/financeiro/recebimento.js';
import { digitarReais } from '../../../lib/digitarReais.js';
import { brl, ddmmaaaa, plural } from '../../../lib/financeiro/telaFinanceiro.js';
import { FORMAS_DE_PAGAR, LIMITES_DA_CONTA, emReais, problemaDoPagamento, rascunhoDaConta, rotuloDaParcela, somaDasContas, textoDaDiferenca } from '../../../lib/contasPagar/contas.js';
import { cancelarContas, desfazerPagamento, editarConta, pagarContas } from '../../../lib/contasPagar/contasWrites.js';
import { problemaDeAnexar } from '../../../lib/contasPagar/anexos.js';
import { anexarOuAvisar } from '../../../lib/contasPagar/anexosWrites.js';
import { CampoDoArquivo } from './Anexos.jsx';
import { useGravar } from './useGravar.js';

const OPCOES_DE_FORMA = FORMAS_DE_PAGAR.map((f) => ({ id: f, label: f }));

const contextoDa = (c) => [`Vence em ${ddmmaaaa(c.vencimento)}`, rotuloDaParcela(c) && `parcela ${rotuloDaParcela(c)}`, `${c.valorEstimado ? 'cerca de ' : ''}${brl(c.valorCentavos)}`].filter(Boolean).join(' · ');

function ValorNaLinha({ id, valor, onChange, ...props }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="text-[14px] text-muted-foreground">R$</span>
      <input {...props} id={id} inputMode="numeric" value={valor} placeholder="0,00" autoComplete="off" onChange={(e) => onChange(digitarReais(e))} className={cn(POPUP_FIELD, 'num w-[124px] text-right font-semibold')} />
    </span>
  );
}

export function PagarContaModal({ db, appUser, contas, hoje, onPagas, onClose }) {
  const toast = useToast();
  const uma = contas.length === 1 ? contas[0] : null;
  const [valor, setValor] = useState(uma && !uma.valorEstimado ? emReais(uma.valorCentavos) : '');
  const [forma, setForma] = useState('');
  const [data, setData] = useState(hoje);
  const [arquivo, setArquivo] = useState(null);
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const formaId = useId();
  const valorId = useId();
  const dataId = useId();
  const total = uma ? lerReais(valor) || 0 : somaDasContas(contas);
  const problema = problemaDoPagamento({ contas, pagoCentavos: total, forma, data, hoje });
  const diferenca = uma ? textoDaDiferenca(uma.valorCentavos, total, uma.valorEstimado) : '';
  const confirmar = () => gravar(async () => {
    await pagarContas({ db, appUser, contas, pagoCentavos: total, forma, data, hoje });
    // O pagamento já está gravado: o comprovante que não subiu só avisa.
    if (arquivo) await anexarOuAvisar({ db, appUser, conta: uma, arquivo, tipo: 'comprovante', toast, aviso: 'O pagamento foi registrado, mas o comprovante não subiu. Abra a conta e anexe de novo.' });
    onPagas?.(contas);
    toast.success(uma ? 'Conta marcada como paga.' : `${contas.length} contas marcadas como pagas.`);
  });
  return (
    <PopupShell
      title={uma ? 'Marcar como paga' : `Marcar ${contas.length} contas como pagas`}
      icone={Receipt}
      lead={{ name: uma ? uma.descricao : `${brl(total)} no total` }}
      context={uma ? contextoDa(uma) : 'Cada uma fica paga pelo valor dela.'}
      busy={busy}
      onClose={onClose}
      hint={erro || problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Gravando…' : `Confirmar ${brl(total)}`}</PopupButton>
        </>
      )}
    >
      <div>
        <PopupLabel id={formaId}>Como foi pago?</PopupLabel>
        <ChoiceChips options={OPCOES_DE_FORMA} value={forma} onChange={(v) => { limparErro(); setForma(v); }} labelledBy={formaId} autoFocusFirst />
      </div>
      {!uma && (
        <ul className="max-h-44 divide-y divide-border overflow-y-auto rounded-xl border border-border text-[13.5px]">
          {contas.map((c) => (
            <li key={c.id} className="flex justify-between gap-3 px-4 py-2.5"><span className="min-w-0 truncate">{c.descricao}</span><span className="num flex-none font-medium">{brl(c.valorCentavos)}</span></li>
          ))}
        </ul>
      )}
      <div className="divide-y divide-border rounded-xl border border-border">
        {uma && (
          <LinhaDoValor id={valorId} rotulo="Valor pago" apoio={diferenca}>
            <ValorNaLinha id={valorId} valor={valor} onChange={(v) => { limparErro(); setValor(v); }} />
          </LinhaDoValor>
        )}
        <LinhaDoValor id={dataId} rotulo="Dia do pagamento">
          <DiaCampo id={dataId} valor={data} onChange={(v) => { limparErro(); setData(v); }} hoje={hoje} max={hoje} />
        </LinhaDoValor>
      </div>
      {uma && !problemaDeAnexar(uma) && <CampoDoArquivo rotulo="Comprovante" opcional arquivo={arquivo} onChange={setArquivo} />}
      <PopupNote>Aqui você só registra. O pagamento é feito no seu banco.</PopupNote>
    </PopupShell>
  );
}

// A conta que muda todo mês nasce com um valor aproximado. Quando ela chega,
// aqui entra o valor certo, e ela passa a poder ser paga junto com as outras.
export function ConfirmarValorModal({ db, appUser, conta, onClose }) {
  const toast = useToast();
  const [valor, setValor] = useState('');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const valorId = useId();
  const centavos = lerReais(valor) || 0;
  const problema = centavos ? '' : 'Digite o valor da conta que chegou.';
  const confirmar = () => gravar(async () => {
    await editarConta({ db, appUser, conta, rascunho: { ...rascunhoDaConta(conta), valor, estimado: false } });
    toast.success('Valor confirmado.');
  });
  return (
    <PopupShell
      title="Confirmar o valor"
      icone={Receipt}
      lead={{ name: conta.descricao }}
      context={contextoDa(conta)}
      busy={busy}
      onClose={onClose}
      hint={erro || problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || Boolean(problema)}>{busy ? 'Gravando…' : 'Confirmar'}</PopupButton>
        </>
      )}
    >
      <div className="rounded-xl border border-border">
        <LinhaDoValor id={valorId} rotulo="Valor da conta" apoio={`A estimativa era ${brl(conta.valorCentavos)}.`}>
          <ValorNaLinha id={valorId} valor={valor} data-autofocus="" onChange={(v) => { limparErro(); setValor(v); }} />
        </LinhaDoValor>
      </div>
    </PopupShell>
  );
}

function Motivo({ id, valor, onChange, exemplo }) {
  return (
    <div>
      <PopupLabel htmlFor={id}>Motivo</PopupLabel>
      <input id={id} data-autofocus value={valor} maxLength={LIMITES_DA_CONTA.motivo} placeholder={exemplo} autoComplete="off" onChange={(e) => onChange(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
    </div>
  );
}

export function CancelarContaModal({ db, appUser, conta, proximas, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [quais, setQuais] = useState('esta');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const motivoId = useId();
  const quaisId = useId();
  const todas = quais === 'todas';
  const confirmar = () => gravar(async () => {
    const n = await cancelarContas({ db, appUser, conta, proximas: todas ? proximas : [], motivo });
    toast.success(n > 1 ? `${n} parcelas canceladas.` : 'Conta cancelada.');
  });
  return (
    <PopupShell
      title="Cancelar conta"
      icone={Receipt}
      lead={{ name: conta.descricao }}
      context={contextoDa(conta)}
      busy={busy}
      onClose={onClose}
      hint={erro || (motivo.trim() ? '' : 'Diga o motivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton kind="danger" onClick={confirmar} disabled={busy || !motivo.trim()}>{busy ? 'Cancelando…' : todas ? `Cancelar ${proximas.length + 1} parcelas` : 'Cancelar conta'}</PopupButton>
        </>
      )}
    >
      {proximas.length > 0 && (
        <div>
          <PopupLabel id={quaisId}>O que cancelar?</PopupLabel>
          <ChoiceChips
            options={[{ id: 'esta', label: 'Só esta parcela' }, { id: 'todas', label: `Esta e ${plural(proximas.length, 'próxima', 'próximas')}` }]}
            value={quais}
            onChange={(v) => { limparErro(); setQuais(v); }}
            labelledBy={quaisId}
          />
        </div>
      )}
      <Motivo id={motivoId} valor={motivo} onChange={(v) => { limparErro(); setMotivo(v); }} exemplo="Lançada em dobro" />
      <PopupNote>A conta sai dos totais, mas não se apaga: ela aparece no filtro Canceladas.{conta.recorrenciaId ? ' Os outros meses continuam.' : ''}</PopupNote>
    </PopupShell>
  );
}

export function DesfazerPagamentoModal({ db, appUser, conta, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const motivoId = useId();
  const confirmar = () => gravar(async () => {
    await desfazerPagamento({ db, appUser, conta, motivo });
    toast.success('Pagamento desfeito. A conta voltou para em aberto.');
  });
  return (
    <PopupShell
      title="Desfazer pagamento"
      icone={Receipt}
      lead={{ name: conta.descricao }}
      context={`Paga em ${ddmmaaaa(conta.pagamento?.data)} · ${brl(conta.pagamento?.valorCentavos)}`}
      busy={busy}
      onClose={onClose}
      hint={erro || (motivo.trim() ? '' : 'Diga o motivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || !motivo.trim()}>{busy ? 'Gravando…' : 'Desfazer pagamento'}</PopupButton>
        </>
      )}
    >
      <Motivo id={motivoId} valor={motivo} onChange={(v) => { limparErro(); setMotivo(v); }} exemplo="Marquei a conta errada" />
      <PopupNote>A conta volta para em aberto. O dinheiro não volta: isso é com o banco ou com quem recebeu.</PopupNote>
    </PopupShell>
  );
}
