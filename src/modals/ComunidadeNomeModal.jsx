// "Nome e foto na Comunidade", em Mais ações da ficha (Johnny, 24/12/2026). No app, os
// colegas veem o nome curto e a foto do cadastro de todos. Aqui a recepção tira os
// dois de quem pedir e guarda que o responsável do menor de 18 autorizou. O treino soma na meta da
// academia de qualquer jeito.
import { useRef, useState } from 'react';
import { Users } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { chamarComunidade } from '../hooks/useComunidade.js';
import { JanelaDaFicha, Muda } from '../views/ficha/JanelaDaFicha.jsx';

const AVISO = Object.freeze({
  tirar: 'O nome e a foto saíram da Comunidade.',
  devolver: 'O nome e a foto voltaram para a Comunidade.',
  autorizar: 'Autorização guardada. O nome e a foto já podem aparecer.',
  desautorizar: 'O nome e a foto saíram da Comunidade.',
});

export function ComunidadeNomeModal({ lead, menor, onClose }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const pediu = lead.comunidadeSemNome === true;
  const autorizado = lead.comunidadeResponsavelOk === true;
  // Quem pediu para sair vem antes: a autorização do responsável não devolve o nome nem a foto.
  const fazer = pediu ? 'devolver' : !menor ? 'tirar' : autorizado ? 'desautorizar' : 'autorizar';
  const texto = {
    devolver: ['Hoje o nome e a foto não aparecem.', 'Os colegas voltam a ver o nome curto, a foto do cadastro, os dias de treino e as conquistas.', 'Devolver nome e foto'],
    tirar: ['Os colegas veem o nome curto e a foto do cadastro.', 'Sem eles, a pessoa sai do ranking e das conquistas que os colegas veem. Os treinos dela continuam somando na meta da academia.', 'Tirar nome e foto'],
    autorizar: ['Menor de 18 anos: o nome e a foto não aparecem.', 'Os treinos já somam na meta da academia. O nome curto e a foto do cadastro só aparecem para os colegas com a autorização do responsável.', 'O responsável autorizou'],
    desautorizar: ['O responsável autorizou o nome e a foto.', 'Sem a autorização, a pessoa sai do ranking e das conquistas. Os treinos continuam somando na meta.', 'Tirar a autorização'],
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
    <JanelaDaFicha
      titulo="Nome e foto na Comunidade"
      sub={lead.name}
      assunto="rosa"
      Icone={Users}
      botao={texto[2]}
      salvando={busy}
      salvandoTexto="Salvando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Muda nome={texto[0]}>{texto[1]}</Muda>
    </JanelaDaFicha>
  );
}
