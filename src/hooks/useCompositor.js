// As regras do compositor da ficha, sem desenho nenhum: o rascunho de cada modo,
// por onde a mensagem sai, a dica do campo vazio, o foco e a trava de gravar
// duas vezes. Usam as duas fichas, a do Stronilead (ProfileComposer) e a da
// STRONIX Gestão (RegistrarDaFicha).
import { useEffect, useRef, useState } from 'react';
import { EMPTY_DRAFTS } from '../lib/quickTexts.js';
import { perguntarNoNavegador } from '../lib/perguntar.js';

export const TEXT_MODES = {
  note: { label: 'Anotação', keys: 'Ctrl e Enter registram', placeholder: () => 'O que aconteceu na conversa? Registre o que ajuda no próximo contato.', submit: 'Registrar anotação', empty: 'Escreva a anotação antes de registrar.' },
  // Menor de idade: a mensagem vai para o responsável (contactOf), então o
  // placeholder usa o nome dele (whatsappName), e não o do aluno.
  whatsapp: { label: 'Mensagem', keys: 'Ctrl e Enter enviam', placeholder: (first, waName) => `Mensagem para ${waName || first}`, submit: 'Enviar pelo WhatsApp', empty: 'Escreva a mensagem antes de enviar.' },
  call: { label: 'Ligação', keys: 'Ctrl e Enter registram', placeholder: () => 'Resumo da ligação e o que combinaram.', submit: 'Registrar ligação', empty: 'Resuma a ligação antes de registrar.' },
};

export function useCompositor({ open, mode, onClose, drafts = EMPTY_DRAFTS, onDrafts, stronizapOn = false, alwaysOpen = false, loading = false, onSubmitText, perguntar = perguntarNoNavegador }) {
  // Por onde a mensagem do Conversar sai. Sem o Stronizap conectado na
  // academia, a opção dele aparece apagada e o envio é sempre pelo WhatsApp.
  const [viaEscolhida, setVia] = useState('whatsapp');
  const via = stronizapOn ? viaEscolhida : 'whatsapp';

  // A dica de campo vazio é de um modo só: trocar de modo a esconde.
  const [hintState, setHintState] = useState({ mode: null, text: '' });
  const hint = hintState.mode === mode ? hintState.text : '';
  const setHint = (text) => setHintState({ mode, text });

  // Ao fechar (Cancelar, registro feito, assistente concluído ou cancelado), o
  // que tinha o foco sai da tela e ele cairia no body: volta para a linha
  // fechada. Com o foco em outro lugar da tela, ele fica onde está.
  const lineRef = useRef(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const a = document.activeElement;
    if (wasOpen.current && !open && (!a || a === document.body)) lineRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const textRef = useRef(null);
  const modoAntes = useRef(mode);
  useEffect(() => {
    if (alwaysOpen && modoAntes.current !== mode && TEXT_MODES[mode]) textRef.current?.focus();
    modoAntes.current = mode;
  }, [alwaysOpen, mode]);

  const textMode = TEXT_MODES[mode];
  const draft = drafts[mode] ?? '';
  const dirty = Object.values(drafts).some((v) => v.trim());

  // onDrafts aceita o valor ou uma função (é o setState da ficha), e a gravação
  // assíncrona usa a função para não regravar um rascunho velho.
  const setDraft = (value) => { onDrafts((d) => ({ ...d, [mode]: value })); setHint(''); };
  const tryClose = () => {
    if (loading) return;
    const descartar = () => {
      onDrafts(EMPTY_DRAFTS);
      setHint('');
      onClose();
    };
    if (dirty) perguntar('Descartar o texto digitado?', descartar);
    else descartar();
  };
  // Gravação em andamento neste compositor: o botão fica desligado pelo
  // `loading`, e esta trava segura o Ctrl e Enter repetido antes de a ficha
  // redesenhar.
  const sending = useRef(false);
  const submit = async () => {
    if (loading || sending.current) return;
    const sent = draft;
    const text = sent.trim();
    // O espaço invisível muda o texto, para o leitor de tela ler o aviso de novo
    // na segunda tentativa vazia.
    if (!text) { setHint(hint === textMode.empty ? `${textMode.empty}\u00a0` : textMode.empty); return; }
    sending.current = true;
    try {
      const ok = await (mode === 'whatsapp' ? onSubmitText(mode, text, { via }) : onSubmitText(mode, text));
      // Só esvazia o rascunho que ainda é o texto enviado: o que a pessoa
      // escreveu depois, com a rede lenta, fica.
      if (ok) { onDrafts((d) => (d[mode] === sent ? { ...d, [mode]: '' } : d)); setHint(''); }
    } finally {
      sending.current = false;
    }
  };

  return { via, setVia, hint, lineRef, textRef, textMode, draft, dirty, setDraft, tryClose, submit };
}
