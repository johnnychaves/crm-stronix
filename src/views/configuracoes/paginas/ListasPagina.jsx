// Leads e alunos → Listas do cadastro: as quatro listas que a equipe escolhe na
// ficha. As abas são da casca: cada lista é uma seção com endereço próprio.
import { ItensDaLista } from './ItensDaLista.jsx';
import { MOMENTOS, MOTIVOS } from '../../../lib/motivos.js';

const LISTAS = {
  sources: { frase: 'De onde a pessoa veio. É a base dos relatórios por canal.', campo: { id: 'channel', rotulo: 'Canal', exemplo: 'Ex.: Orgânico, pago, na rua' }, exemplo: 'Ex.: Instagram', vazio: 'Nenhuma origem ainda.' },
  dores: { frase: 'O que a pessoa quer resolver treinando.', campo: { id: 'description', rotulo: 'O que ela procura', exemplo: 'Ex.: Perder peso e medidas' }, exemplo: 'Ex.: Emagrecer', vazio: 'Nenhum objetivo ainda.' },
  tags: { frase: 'Marcas livres para separar grupos de pessoas.', campo: { id: 'description', rotulo: 'Usada para', exemplo: 'Ex.: Quem quer contrato longo' }, comCor: true, exemplo: 'Ex.: Prioridade', vazio: 'Nenhuma etiqueta ainda.' },
};

// Os motivos são uma lista só no sistema inteiro (src/lib/motivos.js) e não se
// editam: a aba mostra quais são e em que pergunta cada um aparece.
const ONDE = {
  falta: 'Aluno faltando',
  cancelar: 'Quer cancelar',
  renovar: 'Não renovou',
  contrato: 'Contrato cancelado',
  lead: 'Lead perdido',
};
const ondeAparece = (id) => Object.keys(ONDE).filter((m) => MOMENTOS[m].ids.includes(id)).map((m) => ONDE[m]).join(', ');

function MotivosFixos() {
  return (
    <div>
      <p className="text-[15px] text-pretty text-muted-foreground">
        Por que a pessoa faltou, saiu ou não fechou. A lista é a mesma em todas as telas e não se edita, para os relatórios somarem certo.
      </p>
      <ul className="mt-4">
        {Object.entries(MOTIVOS).map(([id, nome]) => (
          <li key={id} className="border-b border-border py-3.5 last:border-0">
            <span className="block text-[16px]">{nome}</span>
            <span className="block text-[14px] text-muted-foreground">{ondeAparece(id)}{id === 'outro' && '. Pede uma frase.'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ListasPagina({ db, secao, leads, onLeadsChanged, sources, dores, tags }) {
  if (secao === 'loss') return <MotivosFixos />;
  const lista = LISTAS[secao];
  return (
    <ItensDaLista
      key={secao} contar db={db} leads={leads} onLeadsChanged={onLeadsChanged} qual={secao === 'dores' ? 'objetivo' : secao}
      itens={{ sources, dores, tags }[secao]}
      ajuda={lista.frase} campo={lista.campo} comCor={lista.comCor} exemplo={lista.exemplo} vazio={lista.vazio}
    />
  );
}
