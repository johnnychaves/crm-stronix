import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { zapMatchKey } from '../../../../api/_zapPhone.js';
import { LOCKED_HINT, capFirst, headlineOf, isComplete, missingOf, readSectionForm, sectionIssue, shortcutFieldOf } from '../../../lib/cadastroSections.js';
import { avisoDaFicha } from '../../../lib/cadastroObrigatorio.js';
import { computeCompleteness, readClientRegistration } from '../../../lib/clientRegistration.js';
import { firstName } from '../../../lib/guardian.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { findDuplicateLeadRemote } from '../../../hooks/useDuplicateLead.js';
import { CadastroSection } from './CadastroSection.jsx';
import { SectionForm } from './CadastroForms.jsx';
import { CompletenessRing } from './CompletenessRing.jsx';

// A aba Cadastro da ficha. Abre na leitura: anel com a porcentagem, os itens
// que faltam como atalhos e os cartões das seções. Uma seção abre por vez; cada uma lê
// o lead quando abre e entrega o formulário dela ao onSave(sectionId, form), que
// grava só as chaves da seção (cadastroWrites.js). O onSave devolve false quando
// não gravou, e a seção continua aberta com o que foi digitado.
//
// `gestao` põe a seção Rotina de treino, e `obrigatorio` ({ config, quem, hoje,
// catalogos }) é o Cadastro obrigatório da academia: aqui ele só avisa.
//
// `request` ({ sectionId, field, at }) abre a seção e o campo pedidos ("Fez 18
// anos"). A aba fica montada quando escondida, para o texto digitado não sumir
// na troca de aba, então o pedido novo (outro `at`) é lido no render, sem
// remontar. Com outra seção aberta, ela fica como está e recebe o foco: o pedido
// não descarta o que foi digitado.
//
// Foco: abrir uma seção leva o cursor ao campo pedido (ou ao primeiro da seção),
// e fechar devolve o foco ao Editar dela. Os dois botões que abriram somem com a
// abertura, e sem isto o foco cairia no body.
//
// Gravação que demora: sem internet, com o cache persistente do Firestore, a
// gravação só termina quando o servidor confirma. O Fechar continua ligado
// durante o envio e fecha a seção sem desfazer nada: a gravação segue na fila.
// Cada abertura tem uma marca própria (`open.n`), e a resposta que chega depois só mexe
// na seção que a pediu, se ela ainda estiver aberta. A falha que chega depois
// aparece no aviso, sem reabrir a seção.
let openSeq = 0;
export function CadastroTab({ lead, db, request = null, gestao = false, obrigatorio = null, onSave }) {
  const toast = useToast();
  const [open, setOpenState] = useState(() => (request?.sectionId ? { id: request.sectionId, n: `pedido-${request.at}` } : null));
  const [form, setForm] = useState(() => (request?.sectionId ? readSectionForm(lead, request.sectionId) : null));
  const [savingN, setSavingN] = useState(null);
  const editing = open?.id ?? null;
  const saving = savingN !== null && savingN === open?.n;
  // A seção aberta de agora, para quem roda depois de um await, e se a aba ainda
  // está na tela.
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; });
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  // Para onde o foco vai depois do commit: { id, field } é um campo da seção
  // (ou o primeiro, sem field), e { id, edit: true } é o Editar dela. Cada pedido
  // é um objeto novo, então o mesmo alvo pedido duas vezes também move o foco.
  const sectionEls = useRef({});
  const [focusReq, setFocusReq] = useState(() => (request?.sectionId ? { id: request.sectionId, field: request.field ?? null } : null));
  const moveFocus = (target) => setFocusReq({ ...target });
  useEffect(() => {
    const root = focusReq && sectionEls.current[focusReq.id];
    if (!root) return;
    const target = focusReq.edit
      ? root.querySelector('[data-cadastro-edit]')
      : (focusReq.field && root.querySelector(`[name="${focusReq.field}"]`)) || root.querySelector('input, select, textarea');
    target?.focus();
  }, [focusReq]);

  const whole = useMemo(() => readClientRegistration(lead), [lead]);
  const pct = computeCompleteness(whole);
  const missing = missingOf(whole);
  const aviso = obrigatorio ? avisoDaFicha(obrigatorio.config, obrigatorio.quem, whole, obrigatorio) : null;
  const busy = editing !== null;

  // Pedido novo do cabeçalho, lido no render (sem effect e sem remontar a aba).
  const [seenAt, setSeenAt] = useState(request?.at ?? null);
  if (request?.sectionId && request.at !== seenAt) {
    setSeenAt(request.at);
    if (busy) {
      setFocusReq({ id: editing, field: editing === request.sectionId ? request.field ?? null : null });
    } else {
      setForm(readSectionForm(lead, request.sectionId));
      setOpenState({ id: request.sectionId, n: `pedido-${request.at}` });
      setFocusReq({ id: request.sectionId, field: request.field ?? null });
    }
  }

  // `preset` liga já ao abrir o que o atalho promete ("Adicionar responsável"
  // abre a Identidade com a chave de menor ligada).
  const startEdit = (sectionId, field = null, preset = null) => {
    if (busy) return;
    setForm({ ...readSectionForm(lead, sectionId), ...preset });
    setOpenState({ id: sectionId, n: ++openSeq });
    moveFocus({ id: sectionId, field });
  };
  const close = () => {
    const id = openRef.current?.id;
    setOpenState(null);
    setForm(null);
    if (id) moveFocus({ id, edit: true });
  };

  const save = async () => {
    const mine = open;
    const id = mine.id;
    const issue = sectionIssue(id, form);
    if (issue) { toast.warning(issue); return; }
    setSavingN(mine.n);
    // Sem gravar, a seção fica aberta e o foco volta a ela: o Salvar desligado
    // durante a gravação o tinha soltado.
    let after = { id, field: null };
    let saved = false;
    try {
      if (id === 'identidade' && zapMatchKey(form.whatsapp) !== zapMatchKey(lead.whatsapp)) {
        // Conferência fresca: o aviso do campo tem debounce, e o número pode ter
        // virado de outro lead com a seção aberta.
        const dup = await findDuplicateLeadRemote({ db, phoneDigits: String(form.whatsapp || '').replace(/\D/g, ''), excludeId: lead.id });
        if (dup) {
          const ownerLabel = dup.consultantName ? ` (consultor: ${dup.consultantName})` : '';
          toast.warning(`Esse WhatsApp já é de outro lead: ${dup.name}${ownerLabel}.`);
          after = { id, field: 'whatsapp' };
          return;
        }
      }
      saved = (await onSave(id, form)) !== false;
    } catch (e) {
      console.error(e);
      toast.error('Erro ao salvar o cadastro. Tente novamente.');
    } finally {
      setSavingN((n) => (n === mine.n ? null : n));
      // Fechada durante o envio, ou outra seção aberta depois: nada aqui mexe
      // na seção de agora.
      if (mountedRef.current && openRef.current?.n === mine.n) {
        if (saved) close(); else moveFocus(after);
      }
    }
  };

  const card = (id) => (
    <CadastroSection
      id={id}
      whole={whole}
      editing={editing === id}
      locked={busy && editing !== id}
      saving={saving}
      canSave={id !== 'identidade' || Boolean(String(form?.name ?? '').trim())}
      onEdit={() => startEdit(id)}
      onAdd={(field, preset) => startEdit(id, field, preset)}
      onCancel={close}
      onSave={save}
      sectionRef={(el) => { sectionEls.current[id] = el; }}
    >
      {editing === id && form && (
        <SectionForm sectionId={id} form={form} setForm={setForm} lead={lead} db={db} />
      )}
    </CadastroSection>
  );

  return (
    <div className="@container flex flex-col gap-4">
      <section aria-label="Resumo do cadastro" className="flex items-center gap-5 rounded-2xl border border-border bg-card px-6 py-5 shadow-card">
        <CompletenessRing pct={pct} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] font-semibold tracking-tight">{headlineOf(whole)}</h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {isComplete(whole)
              ? `${firstName(lead.name) || 'O cadastro'} tem todos os dados que a academia pede.`
              : missing.length
                ? 'Clique em um item para preencher agora.'
                : 'Preencha o dado que falta na seção Identidade.'}
          </p>
          {aviso && (
            <p data-slot="obrigatorios-que-faltam" className="mt-1.5 text-[13px] text-amber-700 dark:text-amber-300">
              {aviso.texto}{aviso.onde && ` ${aviso.onde}`}
            </p>
          )}
          {missing.length > 0 && (
            <div role="group" aria-label="Dados que faltam" className="mt-3 flex flex-wrap gap-1.5">
              {missing.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={busy}
                  onClick={() => startEdit(m.section, shortcutFieldOf(m, whole))}
                  title={busy ? LOCKED_HINT : undefined}
                  className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-brand-300 px-2.5 text-[12.5px] font-semibold text-brand-700 transition hover:bg-brand-50 focus-visible:outline-none focus-visible:anel-foco disabled:cursor-not-allowed disabled:opacity-50 dark:border-brand-500/40 dark:text-brand-300 dark:hover:bg-brand-500/10"
                >
                  <Plus size={12} aria-hidden="true" />
                  {capFirst(m.label)}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Duas colunas explícitas: a identidade é longa e o resto se reparte, sem
          vão no meio. A quebra é pelo espaço da aba, e não pela janela. */}
      <div className="grid grid-cols-1 items-start gap-4 @3xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">{card('identidade')}{card('emergencia')}</div>
        <div className="flex min-w-0 flex-col gap-4">{card('endereco')}{gestao && card('rotina')}{card('pessoais')}</div>
      </div>
    </div>
  );
}
