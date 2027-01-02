// As regras do Contexto comercial da ficha, sem desenho nenhum: as listas de cada
// campo, o editor aberto, o que conta como mudança e quem fica com o foco.
// Usam as duas fichas, a do Stronilead (ContextCard) e a da STRONIX Gestão
// (SobreDaFicha): mexeu numa regra, ela muda nas duas.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { isSeller } from '../lib/acesso.js';
import { treinaSemProfessor } from '../lib/professorHistory.js';
import { perguntarNoNavegador } from '../lib/perguntar.js';

export const CELLS = [
  { key: 'dor', label: 'Dor', cls: '', emptyLabel: 'Sem dor' },
  { key: 'modalidade', label: 'Modalidade', cls: '', emptyLabel: 'Sem modalidade' },
  { key: 'source', label: 'Origem', cls: '' },
  { key: 'consultantId', label: 'Consultor', cls: '' },
  { key: 'professorId', label: 'Professor', cls: 'col-span-2 md:col-span-1', emptyLabel: 'Sem professor' },
  { key: 'tags', label: 'Etiquetas', cls: 'col-span-2', text: true },
  { key: 'observation', label: 'Observação', cls: 'col-span-2 md:col-span-3', text: true },
];

// O valor gravado entra na lista mesmo fora do catálogo, senão o campo abriria em
// branco e a primeira escolha apagaria um dado que a pessoa nem viu.
const withCurrent = (list, current, label = current) =>
  (current && !list.some((o) => o.value === current) ? [...list, { value: current, label }] : list);

// Cada abertura de editor ganha um número. A resposta de uma gravação lenta só
// fecha o editor que a pediu, nunca um aberto depois, nem o mesmo campo reaberto.
let openSeq = 0;

const perguntaDoCampo = (key) => `Descartar a alteração em ${CELLS.find((c) => c.key === key)?.label.toLowerCase()}?`;

export function useContexto({ lead, sources = [], usersList = [], canEdit = false, onSave, edit: editProp, setEdit: setEditProp, perguntar = perguntarNoNavegador }) {
  const { dores, modalities, professores } = useGeneralConfig();
  const [ownEdit, setOwnEdit] = useState(null);
  const edit = setEditProp ? editProp : ownEdit;
  const setEdit = setEditProp || setOwnEdit;

  // O editor aberto, para quem roda depois de um await ler o de agora.
  const latest = useRef(edit);
  useEffect(() => { latest.current = edit; });

  // O botão do campo some quando o editor abre, e o editor some ao fechar: sem
  // isto o foco cairia no body. Ao abrir, o foco vai para o campo de digitar,
  // com o cursor no fim do texto; ao fechar, volta ao campo. Só ao abrir pelo
  // clique: o editor que reaparece na volta de outra aba não rouba o foco.
  const areaRef = useRef(null);
  const cellRefs = useRef({});
  const focusOnOpen = useRef(null);
  const returnFocusTo = useRef(null);
  const editKey = edit?.key ?? null;
  useEffect(() => {
    if (editKey && focusOnOpen.current === editKey) {
      focusOnOpen.current = null;
      const field = areaRef.current?.querySelector('textarea, input');
      field?.focus();
      if (field?.tagName === 'TEXTAREA') field.setSelectionRange(field.value.length, field.value.length);
      return;
    }
    if (!editKey && returnFocusTo.current) {
      cellRefs.current[returnFocusTo.current]?.focus();
      returnFocusTo.current = null;
    }
  }, [editKey]);

  // Quem pode receber o lead: gente ativa, com login, que vende. Passar para quem
  // saiu deixaria o lead órfão, e para um cadastro sem login, sem ninguém que o
  // edite. O professor não é dono de lead (isSeller, em src/lib/acesso.js).
  const owners = useMemo(
    () => (usersList || []).filter((u) => u?.id && u.name && u.authUid && u.active !== false && !u.superAdminOnly && isSeller(u)),
    [usersList]
  );
  const options = {
    dor: withCurrent((dores || []).map((d) => ({ value: d.name, label: d.name })), lead.dor),
    modalidade: withCurrent((modalities || []).map((m) => ({ value: m.name, label: m.name })), lead.modalidade),
    source: withCurrent((sources || []).map((s) => ({ value: s.name, label: s.name })), lead.source),
    consultantId: withCurrent(owners.map((u) => ({ value: u.id, label: u.name })), lead.consultantId, lead.consultantName || 'Responsável atual'),
    professorId: withCurrent((professores || []).map((p) => ({ value: p.id, label: p.nome })), lead.professorId, lead.professorName || 'Professor atual'),
  };
  const current = {
    dor: lead.dor || '', modalidade: lead.modalidade || '', source: lead.source || '',
    consultantId: lead.consultantId || '', professorId: lead.professorId || '',
  };
  const shown = {
    dor: lead.dor, modalidade: lead.modalidade, source: lead.source,
    consultantId: lead.consultantName, professorId: treinaSemProfessor(lead) ? 'Sem professor' : lead.professorName,
  };

  // Campo vazio convida a adicionar só quem pode; para quem só lê (o professor)
  // seria um convite a uma ação que ele não tem.
  const emptyText = canEdit ? 'Adicionar' : 'Não informado';

  // A etiqueta digitada e ainda sem Enter entra no Salvar e conta como mudança.
  const withPending = (e, value) => {
    const p = e.key === 'tags' ? String(e.pending || '').trim() : '';
    return p && !value.includes(p) ? [...value, p] : value;
  };
  const sameAsOpened = (e, value) => (e.key === 'observation'
    ? String(value).trim() === String(e.opened).trim()
    : JSON.stringify(value) === JSON.stringify(e.opened));
  const focusField = () => areaRef.current?.querySelector('textarea, input')?.focus();

  const setDraft = (draft) => setEdit((cur) => (cur ? { ...cur, draft } : cur));
  const setPending = (pending) => setEdit((cur) => (cur ? { ...cur, pending } : cur));
  const abrir = (key) => {
    const opened = key === 'tags' ? [...(lead.tags || [])] : (lead.observation || '');
    focusOnOpen.current = key;
    setEdit({ key, id: ++openSeq, draft: opened, opened });
  };
  const open = (key) => {
    if (!canEdit) return;
    const cur = latest.current;
    // Trocar de campo com o rascunho mudado pergunta antes de descartar.
    if (cur && cur.key !== key && !sameAsOpened(cur, withPending(cur, cur.draft))) {
      perguntar(perguntaDoCampo(cur.key), () => abrir(key), focusField);
      return;
    }
    abrir(key);
  };
  const close = () => {
    returnFocusTo.current = latest.current?.key ?? null;
    setEdit(null);
  };
  // Esc e Cancelar com o rascunho mudado perguntam antes de descartar, como a
  // troca de campo: o Esc jogava fora um parágrafo digitado (review de 02/12/2026).
  const cancel = () => {
    const cur = latest.current;
    // Durante a gravação o texto já está indo: fechar não descarta nada.
    if (cur && !cur.saving && !sameAsOpened(cur, withPending(cur, cur.draft))) {
      perguntar(perguntaDoCampo(cur.key), close, focusField);
      return;
    }
    close();
  };
  const save = async (key) => {
    const cur = latest.current;
    if (!cur || cur.key !== key || cur.saving) return;
    const value = withPending(cur, cur.draft);
    if (sameAsOpened(cur, value)) { close(); return; }
    const mark = (saving) => setEdit((e) => (e?.id === cur.id ? { ...e, saving } : e));
    mark(true);
    const ok = await onSave(key, value, cur.opened);
    if (latest.current?.id !== cur.id) return;
    // Na falha, o editor fica aberto com o que foi digitado, e o foco volta a
    // ele: o Salvar desligado durante a gravação o tinha soltado.
    if (ok === false) { mark(false); focusField(); return; }
    close();
  };

  return { edit, options, current, shown, emptyText, areaRef, cellRefs, setDraft, setPending, open, cancel, save };
}
