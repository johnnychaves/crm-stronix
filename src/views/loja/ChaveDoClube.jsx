import { ligarClube } from '../../lib/clubeWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { ChaveDeLigar } from './ChaveDeLigar.jsx';

const TEXTOS = {
  ligar: { titulo: 'Ligar o Clube de recompensas?', feito: 'Clube ligado.', frase: 'O Clube aparece no app dos alunos que já têm o acesso liberado, e os pontos começam a contar a partir de hoje. Confira antes os prêmios e os valores do Pix.' },
  desligar: { titulo: 'Desligar o Clube de recompensas?', feito: 'Clube desligado.', frase: 'O Clube some do app, e ninguém ganha pontos nem troca prêmios. Os pontos, os códigos e o Pix ficam guardados e voltam quando você ligar de novo.' },
};

// A chave do Clube de recompensas, só do gestor, na Loja e no aviso da tela
// Clube. Ligar e desligar confirmam antes. Desligar tira o Clube do app sem
// apagar nada, e religar em até 30 dias continua a contagem de antes.
export function ChaveDoClube({ db, appUser, ligada }) {
  return <ChaveDeLigar nome="Clube de recompensas" ligada={ligada} estados={['Ligado', 'Desligado']} textos={TEXTOS} gravar={(ligar) => ligarClube({ db, ligar, appUser, hojeDia: hojeEmBrasilia() })} />;
}
