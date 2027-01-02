// Um bloco com uma lista do cadastro (modalidades, origens, etiquetas...): cada
// linha diz quantas pessoas usam e abre a gaveta para mudar ou excluir.
import { Plus } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { useAbrir } from '../../../hooks/useAbrir.js';
import { useItensDoCadastro } from '../../../hooks/useItensDoCadastro.js';
import { ITENS_DO_CADASTRO, quantosUsam } from '../../../lib/itensDoCadastro.js';
import { useConfirmar } from '../confirmar.jsx';
import { Bolinha, EditorDoItem } from '../EditorDoItem.jsx';
import { Bloco, LinhaQueAbre } from '../pecas.jsx';

const pessoas = (n) => (n === 0 ? 'ninguém usa' : `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`);

export function ItensDaLista({ db, qual, itens, leads, onLeadsChanged, nome, ajuda, comCor = false, campo, exemplo, vazio, contar = false }) {
  const cfg = ITENS_DO_CADASTRO[qual];
  const { confirmar, pergunta } = useConfirmar();
  const { salvar, excluir, saving } = useItensDoCadastro({ db, confirmar, onLeadsChanged });
  const { aberto, abrir, fechar } = useAbrir();
  const item = aberto?.item || null;
  const novo = `${cfg.genero === 'f' ? 'Nova' : 'Novo'} ${cfg.singular}`;
  const lista = Array.isArray(itens) ? itens : [];

  return (
    <Bloco
      nome={nome} ajuda={ajuda}
      acao={<Button size="lg" variant={nome ? 'secondary' : 'default'} onClick={() => abrir({ item: null })}><Plus data-icon="inline-start" aria-hidden="true" />{novo}</Button>}
    >
      {lista.length === 0 && <p className="py-5 text-[15px] text-muted-foreground">{vazio}</p>}
      <ul>
        {lista.map((r) => (
          <LinhaQueAbre
            key={r.id}
            nome={r.name} sub={r[campo?.id] || null} valor={contar && leads ? pessoas(quantosUsam(cfg, r.name, leads)) : null}
            antes={comCor ? <Bolinha cor={r.color} /> : null} onClick={() => abrir({ item: r })}
          />
        ))}
      </ul>
      <EditorDoItem
        aberto={aberto} item={item} fechar={fechar} salvando={saving} comCor={comCor} exemplo={exemplo}
        titulo={item ? item.name : novo}
        frase={item ? 'O nome novo vale também para quem já usa.' : null}
        campos={campo ? [campo] : []}
        salvar={({ nome: name, cor, ...campos }) => salvar(cfg, lista, {
          id: item?.id || null, nome: name,
          campos: { ...(campo ? { [campo.id]: campos[campo.id].trim() } : {}), ...(comCor ? { color: cor } : {}) },
        })}
        excluir={() => excluir(cfg, item)}
      />
      {pergunta}
    </Bloco>
  );
}
