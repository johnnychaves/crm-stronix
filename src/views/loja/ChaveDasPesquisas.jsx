import { ligarPesquisas } from '../../lib/pesquisasLojaWrites.js';
import { ChaveDeLigar } from './ChaveDeLigar.jsx';

const TEXTOS = {
  ligar: { titulo: 'Ligar as Pesquisas?', feito: 'Pesquisas ligadas.', frase: 'O menu Pesquisas aparece para a gestão. Nenhum aluno recebe nada só por ligar: a pesquisa vai para o app quando está aberta e no prazo dela.' },
  desligar: { titulo: 'Desligar as Pesquisas?', feito: 'Pesquisas desligadas.', frase: 'O menu Pesquisas some, e a pesquisa sai do app dos alunos e do link. As notas e os comentários ficam guardados e voltam quando você ligar de novo.' },
};

// A chave das Pesquisas na Loja, só do gestor. Ligar e desligar confirmam
// antes. Desligar tira o menu e a pesquisa do app e do link, sem apagar nada.
export function ChaveDasPesquisas({ db, appUser, ligada }) {
  return <ChaveDeLigar nome="Pesquisas dos alunos" ligada={ligada} estados={['Ligadas', 'Desligadas']} textos={TEXTOS} gravar={(ligar) => ligarPesquisas({ db, ligar, appUser })} />;
}
