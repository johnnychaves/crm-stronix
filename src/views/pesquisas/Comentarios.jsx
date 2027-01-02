import { usePaginas } from '../../hooks/usePaginas.js';
import { GRUPOS_DE_NOTA } from '../../lib/pesquisasTela.js';
import { Dica } from '../crm/pecas.jsx';
import { UmFiltro } from '../financeiro/filtros.jsx';
import { Aviso, Pilulas, Vazio } from '../financeiro/pecas.jsx';
import { Paginas } from '../professores/pecas.jsx';
import { Comentario } from './partes.jsx';

// A aba Comentários: o que cada aluno escreveu, com o nome e as notas. As
// pílulas filtram pela nota mais baixa que o aluno deu, e contam o que passa
// pelo filtro de professor.
export function Comentarios({ pesquisa, comentarios, carregando, erro, nota, prof, onFiltro, clientesPorId, profsPorId, appUser }) {
  const doProfessor = prof ? comentarios.filter((c) => c.professorId === prof) : comentarios;
  const filtrados = nota ? doProfessor.filter((c) => c.grupo === nota) : doProfessor;
  const { visiveis, listaRef, pe } = usePaginas(filtrados, `${pesquisa.id}|${nota ?? ''}|${prof ?? ''}`);
  const quem = [...new Set(comentarios.map((c) => c.professorId).filter(Boolean))]
    .map((id) => ({ id, nome: profsPorId.get(id)?.nome || 'Professor removido', nota: comentarios.filter((c) => c.professorId === id).length }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  if (carregando) return <Aviso>Carregando os comentários…</Aviso>;
  if (erro) return <Aviso erro>Não deu para ler os comentários. Recarregue a página.</Aviso>;
  if (!comentarios.length) return <Vazio>Ninguém comentou nesta pesquisa ainda.</Vazio>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <Pilulas
          rotulo="Filtrar pela nota" valor={nota ?? 'todos'} onValor={(id) => onFiltro({ nota: id === 'todos' ? null : id })}
          opcoes={[['todos', 'Todos'], ...GRUPOS_DE_NOTA].map(([id, nome]) => ({ id, nome, qtd: id === 'todos' ? doProfessor.length : doProfessor.filter((c) => c.grupo === id).length }))}
        />
        {quem.length > 0 && <UmFiltro rotulo="Professor" valor={prof ?? 'todos'} padrao="todos" onValor={(k) => onFiltro({ prof: k === 'todos' ? null : k })} opcoes={[{ id: 'todos', nome: 'Todos', nota: comentarios.length }, ...quem]} />}
        <Dica sobre="quem vê os comentários">Só quem cuida das pesquisas vê os nomes, as notas de cada aluno e os comentários. O professor não vê.</Dica>
      </div>
      {filtrados.length === 0 ? <div className="mt-4"><Vazio>Nenhum comentário com esse filtro.</Vazio></div> : (
        <>
          <ul ref={listaRef} className="mt-2 scroll-mt-20">
            {visiveis.map((c) => <Comentario key={c.id} item={c} professor={profsPorId.get(c.professorId)} cliente={clientesPorId.get(c.leadId)} comAcademia={Boolean(pesquisa.perguntaAcademia)} appUser={appUser} />)}
          </ul>
          <Paginas {...pe} />
        </>
      )}
    </div>
  );
}
