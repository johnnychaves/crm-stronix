// A "Nova cobrança" (spec 2026-12-01-financeiro-contas-a-receber, "As
// janelas"): dentro de um contrato do cliente (o rótulo digitado e a descrição
// opcional) ou avulsa, sem contrato (a descrição obrigatória). Com `lead` null
// (a tela Financeiro, no PR 2), começa pela busca do cliente. `contratos` pode
// ser a lista da academia inteira: a janela filtra os do cliente que não estão
// cancelados. "Lançar e receber" grava e troca a janela pelo Receber do título novo.
import { useEffect, useId, useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_ALERT, POPUP_FIELD } from '../components/dailygoal/popup/popupKit.js';
import { ReferrerPicker } from '../components/profile/ReferrerPicker.jsx';
import { comNomeNaTela, problemaNovaCobranca } from '../lib/financeiro/cobranca.js';
import { lerReais } from '../lib/financeiro/recebimento.js';
import { digitarReais } from '../lib/digitarReais.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { lancarCobranca } from '../lib/financeiro/titulosWrites.js';
import { cn } from '../lib/utils.js';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';

const AVULSA = 'avulsa';

export function NovaCobrancaModal({ db, lead = null, appUser, contratos = [], onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [cliente, setCliente] = useState(lead);
  // undefined: ainda não escolheu; null: avulsa.
  const [contratoId, setContratoId] = useState(undefined);
  const [descricao, setDescricao] = useState('');
  const [rotulo, setRotulo] = useState('');
  const [valor, setValor] = useState('');
  const [vencimento, setVencimento] = useState(hoje);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [receber, setReceber] = useState(null);
  const enviando = useRef(false);
  const chipsRef = useRef(null);
  const contratoLabel = useId();
  const descId = useId();
  const rotuloId = useId();
  const valorId = useId();
  const vencId = useId();

  const doCliente = cliente ? (contratos || []).filter((c) => c.leadId === cliente.id && c.status !== 'cancelado') : [];
  const valorCentavos = lerReais(valor);
  const problema = problemaNovaCobranca({ leadId: cliente?.id, contratoId, descricao, rotulo, valorCentavos, vencimento });
  const mexeu = (fn) => (v) => { setErro(''); fn(v); };

  // Sem `lead`, a escolha do contrato aparece depois da busca: o foco vai para ela.
  useEffect(() => {
    if (!lead && cliente) chipsRef.current?.querySelector('[role="radio"]')?.focus();
  }, [lead, cliente]);

  if (receber) {
    return (
      <ReceberTitulosModal
        db={db}
        lead={cliente}
        appUser={appUser}
        titulo={receber.titulo}
        titulos={[receber.titulo]}
        contrato={receber.contrato}
        agora={agora}
        onClose={() => onDone?.()}
        onDone={() => onDone?.()}
      />
    );
  }

  const lancar = async (eReceber) => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      const { titulo } = await lancarCobranca({ db, lead: cliente, appUser, contratoId, descricao, rotulo, valorCentavos, vencimento });
      toast.success('Cobrança lançada.');
      if (eReceber) {
        setReceber({ titulo: comNomeNaTela(titulo), contrato: doCliente.find((c) => c.id === contratoId) || null });
        setBusy(false);
      } else {
        onDone?.();
      }
    } catch (e) {
      if (!e?.code) console.error('Erro ao lançar a cobrança:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    } finally {
      enviando.current = false;
    }
  };

  const opcoes = [...doCliente.map((c) => ({ id: c.id, label: c.planName || 'Contrato' })), { id: AVULSA, label: 'Avulsa, sem contrato' }];
  const escolhido = contratoId === null ? AVULSA : contratoId || '';

  return (
    <PopupShell
      title="Nova cobrança"
      lead={cliente || { name: 'Escolha o cliente' }}
      context={cliente ? '' : 'Busque pelo nome, CPF ou telefone.'}
      busy={busy}
      onClose={onClose}
      hint={problema}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Cancelar</PopupButton>
          <PopupButton kind="ghost" className="border border-border" onClick={() => lancar(false)} disabled={busy || Boolean(problema)}>Lançar</PopupButton>
          <PopupButton onClick={() => lancar(true)} disabled={busy || Boolean(problema)}>{busy ? 'Lançando...' : 'Lançar e receber'}</PopupButton>
        </>
      )}
    >
      {!lead && (
        <div>
          <PopupLabel>Cliente</PopupLabel>
          <ReferrerPicker
            db={db}
            value={cliente}
            onSelect={(l) => { setErro(''); setCliente(l); setContratoId(undefined); }}
            clientsOnly={false}
            papel="cliente"
            autoFocus
            placeholder="Buscar cliente por nome, CPF ou telefone"
            emptyText="Ninguém encontrado"
            emptyHint="Confira o nome, o CPF ou o telefone."
          />
        </div>
      )}
      {cliente && (
        <>
          <div ref={chipsRef}>
            <PopupLabel id={contratoLabel}>É de qual contrato?</PopupLabel>
            <ChoiceChips
              options={opcoes}
              value={escolhido}
              onChange={mexeu((id) => setContratoId(id === AVULSA ? null : id))}
              labelledBy={contratoLabel}
              autoFocusFirst={Boolean(lead)}
            />
          </div>
          {contratoId && (
            <div>
              <PopupLabel htmlFor={rotuloId}>Rótulo</PopupLabel>
              <input id={rotuloId} maxLength={40} value={rotulo} onChange={(e) => mexeu(setRotulo)(e.target.value)} placeholder="Diferença" className={cn(POPUP_FIELD, 'w-full')} />
            </div>
          )}
          {contratoId !== undefined && (
            <div>
              <PopupLabel htmlFor={descId}>
                Descrição{contratoId ? <span className="font-medium text-muted-foreground"> (opcional)</span> : null}
              </PopupLabel>
              <input id={descId} maxLength={80} value={descricao} onChange={(e) => mexeu(setDescricao)(e.target.value)} placeholder="Reavaliação física" className={cn(POPUP_FIELD, 'w-full')} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <PopupLabel htmlFor={valorId}>Valor</PopupLabel>
              <input id={valorId} inputMode="numeric" value={valor} onChange={(e) => mexeu(setValor)(digitarReais(e))} placeholder="0,00" className={cn(POPUP_FIELD, 'num w-full')} />
            </div>
            <div>
              <PopupLabel htmlFor={vencId}>Vencimento</PopupLabel>
              <input id={vencId} type="date" value={vencimento} onChange={(e) => mexeu(setVencimento)(e.target.value)} className={cn(POPUP_FIELD, 'w-full')} />
            </div>
          </div>
          {contratoId === null && (
            <PopupNote>A avulsa entra no caixa e na Receita da academia, mas não na parte de nenhum consultor nem na comissão.</PopupNote>
          )}
        </>
      )}
      {erro && <p role="alert" className={POPUP_ALERT}>{erro}</p>}
    </PopupShell>
  );
}
