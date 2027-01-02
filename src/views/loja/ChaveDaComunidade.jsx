import { ligarComunidade } from '../../lib/comunidadeWrites.js';
import { ChaveDeLigar } from './ChaveDeLigar.jsx';

const TEXTOS = {
  ligar: { titulo: 'Ligar a Comunidade?', feito: 'Comunidade ligada.', frase: 'A meta do mês, o ranking e as conquistas aparecem no app dos alunos que já têm o acesso liberado. Todos os alunos entram na conta. Confira antes a meta e o prêmio.' },
  desligar: { titulo: 'Desligar a Comunidade?', feito: 'Comunidade desligada.', frase: 'A Comunidade some do app. As metas que você escreveu e os nomes tirados ficam guardados.' },
};

// A chave da Comunidade, só do gestor, na vitrine e na página da Loja. Ligar e
// desligar confirmam antes. Desligar tira a Comunidade do app sem apagar nada.
export function ChaveDaComunidade({ db, appUser, ligada }) {
  return <ChaveDeLigar nome="Comunidade" ligada={ligada} textos={TEXTOS} gravar={(ligar) => ligarComunidade({ db, ligar, appUser })} />;
}
