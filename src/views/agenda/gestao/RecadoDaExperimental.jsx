// O recado de quem deu a aula experimental: se a pessoa veio e como foi. Vai para
// a ficha do lead, e quem marca o desfecho e a fase continua sendo quem vende.
import { useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { mandarRecado } from '../../../lib/agenda/aulaDaEquipeApi.js';
import { erroConhecido, fraseDoErro } from '../../../lib/agenda/errosDaAgenda.js';
import { CampoDaJanela } from '../../ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Opcao } from '../../ficha/JanelaDaFicha.jsx';

const COMO_MAX = 500;

export function RecadoDaExperimental({ registro, quando, assunto, onFeito, onFechar }) {
  const antes = registro.professorDiz;
  const nome = registro.leadName || 'Lead';
  const primeiro = nome.trim().split(/\s+/)[0];
  const [veio, setVeio] = useState(antes?.veio ?? null);
  const [como, setComo] = useState(antes?.como ?? '');
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const mudou = !antes || veio !== antes.veio || como.trim() !== (antes.como ?? '');

  async function gravar() {
    if (gravando) return;
    setGravando(true);
    setErro('');
    try {
      await mandarRecado({ id: registro.id, veio, como: como.trim() });
      onFeito(antes ? 'Recado atualizado.' : 'Recado enviado.');
    } catch (e) {
      if (!erroConhecido(e)) console.error(e);
      setErro(fraseDoErro(e));
      setGravando(false);
    }
  }

  return (
    <JanelaDaFicha
      titulo="Contar como foi" sub={`${nome}, ${quando}`} assunto={assunto} Icone={MessageSquareText}
      botao={antes ? 'Salvar mudança' : 'Enviar recado'} falta={veio === null ? `Diga se ${primeiro} veio` : mudou ? '' : 'Nada mudou'} salvando={gravando} salvandoTexto="Enviando…" erro={erro}
      voltar="Cancelar" onVoltar={onFechar} onFechar={onFechar} onConfirmar={gravar} acima
    >
      <Grupo titulo={`${primeiro} veio à aula?`} falta={veio === null}>
        <Opcao fica nome="Veio" ligada={veio === true} onClick={() => { setVeio(true); setErro(''); }} />
        <Opcao fica nome="Não veio" ligada={veio === false} onClick={() => { setVeio(false); setErro(''); }} />
      </Grupo>
      <CampoDaJanela
        Como="textarea" nome="Como foi" maxLength={COMO_MAX} value={como} onChange={(e) => { setComo(e.target.value); setErro(''); }}
        placeholder="O que gostou, alguma dor, se quer voltar" nota="Quem atende o lead lê na ficha. A fase não muda sozinha."
      />
    </JanelaDaFicha>
  );
}
