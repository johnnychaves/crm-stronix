// Leads e alunos → Listas do cadastro: as quatro listas que a equipe escolhe na
// ficha. As abas são da casca: cada lista é uma seção com endereço próprio.
import { ItensDaLista } from './ItensDaLista.jsx';

const LISTAS = {
  sources: { frase: 'De onde a pessoa veio. É a base dos relatórios por canal.', campo: { id: 'channel', rotulo: 'Canal', exemplo: 'Ex.: Orgânico, pago, na rua' }, exemplo: 'Ex.: Instagram', vazio: 'Nenhuma origem ainda.' },
  dores: { frase: 'O que a pessoa quer resolver treinando.', campo: { id: 'description', rotulo: 'O que ela procura', exemplo: 'Ex.: Perder peso e medidas' }, exemplo: 'Ex.: Emagrecer', vazio: 'Nenhum objetivo ainda.' },
  tags: { frase: 'Marcas livres para separar grupos de pessoas.', campo: { id: 'description', rotulo: 'Usada para', exemplo: 'Ex.: Quem quer contrato longo' }, comCor: true, exemplo: 'Ex.: Prioridade', vazio: 'Nenhuma etiqueta ainda.' },
  loss: { frase: 'Por que a pessoa não fechou. Sem eles, o relatório de perdas não diz nada.', campo: { id: 'note', rotulo: 'Observação', exemplo: 'Ex.: Achou caro' }, exemplo: 'Ex.: Preço', vazio: 'Nenhum motivo ainda.' },
};

export function ListasPagina({ db, secao, leads, onLeadsChanged, sources, dores, tags, lossReasons }) {
  const lista = LISTAS[secao];
  return (
    <ItensDaLista
      key={secao} contar db={db} leads={leads} onLeadsChanged={onLeadsChanged} qual={secao}
      itens={{ sources, dores, tags, loss: lossReasons }[secao]}
      ajuda={lista.frase} campo={lista.campo} comCor={lista.comCor} exemplo={lista.exemplo} vazio={lista.vazio}
    />
  );
}
