// "Nome na Comunidade", em Mais ações da ficha (Johnny, 24/12/2026). No app, os
// colegas veem o nome curto de todos. Aqui a recepção tira o nome de quem pedir e
// guarda que o responsável do menor de 18 autorizou. O treino soma na meta da
// academia de qualquer jeito.
import { useRef, useState } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { chamarComunidade } from '../hooks/useComunidade.js';

const AVISO = Object.freeze({
  tirar: 'O nome saiu da Comunidade.',
  devolver: 'O nome voltou para a Comunidade.',
  autorizar: 'Autorização guardada. O nome já pode aparecer.',
  desautorizar: 'O nome saiu da Comunidade.',
});

export function ComunidadeNomeModal({ lead, menor, onClose }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const pediu = lead.comunidadeSemNome === true;
  const autorizado = lead.comunidadeResponsavelOk === true;
  // Quem pediu para sair vem antes: a autorização do responsável não devolve o nome.
  const fazer = pediu ? 'devolver' : !menor ? 'tirar' : autorizado ? 'desautorizar' : 'autorizar';
  const texto = {
    devolver: ['Hoje o nome não aparece.', 'Os colegas voltam a ver o nome curto, os dias de treino e as conquistas.', 'Devolver o nome'],
    tirar: ['Hoje o nome aparece para os colegas.', 'Sem o nome, a pessoa sai do ranking e das conquistas que os colegas veem. Os treinos dela continuam somando na meta da academia.', 'Tirar o nome'],
    autorizar: ['Menor de 18 anos: o nome não aparece.', 'Os treinos já somam na meta da academia. O nome curto só aparece para os colegas com a autorização do responsável.', 'O responsável autorizou'],
    desautorizar: ['O responsável autorizou, e o nome aparece.', 'Sem a autorização, o nome sai do ranking e das conquistas. Os treinos continuam somando na meta.', 'Tirar a autorização'],
  }[fazer];

  const confirmar = async () => {
    if (enviando.current) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await chamarComunidade('comunidade-nome', { leadId: lead.id, fazer });
      toast.success(AVISO[fazer]);
      onClose();
    } catch (e) {
      setErro(e.message);
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <PopupShell
      title="Nome na Comunidade"
      lead={lead}
      busy={busy}
      onClose={onClose}
      hint={erro}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy}>{busy ? 'Salvando...' : texto[2]}</PopupButton>
        </>
      )}
    >
      <p className="text-[14.5px] font-semibold leading-snug">{texto[0]}</p>
      <p className="text-[13.5px] leading-snug text-muted-foreground">{texto[1]}</p>
    </PopupShell>
  );
}
