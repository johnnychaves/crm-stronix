import { GraduationCap } from 'lucide-react';
import { useMostrarMais } from '../../hooks/useMostrarMais.js';
import { FilterChip } from '../dashboard/DashFilterBar.jsx';
import { GRUPOS_DE_NOTA } from '../../lib/pesquisasTela.js';
import { BOTAO_PEQUENO } from './estilos.js';
import { Comentario } from './partes.jsx';

// A aba Comentários: o que cada aluno escreveu, com o nome e as notas. As
// pílulas filtram pela nota mais baixa que o aluno deu, e contam o que passa
// pelo filtro de professor.
export function Comentarios({ pesquisa, comentarios, carregando, erro, nota, prof, onFiltro, clientesPorId, profsPorId, appUser }) {
  const doProfessor = prof ? comentarios.filter((c) => c.professorId === prof) : comentarios;
  const visiveis = nota ? doProfessor.filter((c) => c.grupo === nota) : doProfessor;
  const [quantos, mostrarMais] = useMostrarMais(`${pesquisa.id}|${nota ?? ''}|${prof ?? ''}`);
  const quem = [...new Set(comentarios.map((c) => c.professorId).filter(Boolean))]
    .map((id) => ({ key: id, label: profsPorId.get(id)?.nome || 'Professor removido', note: String(comentarios.filter((c) => c.professorId === id).length) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));

  if (carregando) return <p className="text-[13px] text-muted-foreground">Carregando os comentários…</p>;
  if (erro) return <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-300">Não deu para ler os comentários. Recarregue a página.</p>;
  if (!comentarios.length) return <p className="m-0 rounded-[18px] border border-dashed border-border p-6 text-[13px] text-muted-foreground">Ninguém comentou nesta pesquisa ainda.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filtrar pela nota" className="flex flex-wrap gap-2">
          {[[null, 'Todos'], ...GRUPOS_DE_NOTA].map(([id, nome]) => (
            <button key={nome} type="button" aria-pressed={nota === id} onClick={() => onFiltro({ nota: id })} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-semibold text-foreground/80 outline-none hover:border-brand-200 focus-visible:anel-foco aria-pressed:border-brand-600 aria-pressed:bg-brand-600 aria-pressed:text-white aria-pressed:focus-visible:ring-offset-2 aria-pressed:focus-visible:ring-offset-background">
              {nome}<span className="num font-medium opacity-75">{id ? doProfessor.filter((c) => c.grupo === id).length : doProfessor.length}</span>
            </button>
          ))}
        </div>
        {quem.length > 0 && (
          <span className="sm:ml-auto">
            <FilterChip
              icon={GraduationCap}
              label="Professor"
              valueText={prof ? profsPorId.get(prof)?.nome || 'Professor removido' : 'Todos'}
              active={Boolean(prof)}
              options={[{ key: 'todos', label: 'Todos', note: String(comentarios.length) }, ...quem]}
              value={prof ?? 'todos'}
              onPick={(k) => onFiltro({ prof: k === 'todos' ? null : k })}
            />
          </span>
        )}
      </div>
      {visiveis.length === 0
        ? <p className="m-0 rounded-[18px] border border-dashed border-border p-6 text-[13px] text-muted-foreground">Nenhum comentário com esse filtro.</p>
        : (
          <ul className="m-0 list-none rounded-[18px] border border-border bg-card p-0 shadow-card">
            {visiveis.slice(0, quantos).map((c) => <Comentario key={c.id} item={c} professor={profsPorId.get(c.professorId)} cliente={clientesPorId.get(c.leadId)} comAcademia={Boolean(pesquisa.perguntaAcademia)} appUser={appUser} />)}
          </ul>
        )}
      {visiveis.length > quantos && <button type="button" onClick={mostrarMais} className={`${BOTAO_PEQUENO} self-center`}>Mostrar mais {Math.min(50, visiveis.length - quantos)}</button>}
      <p className="m-0 text-[12.5px] text-muted-foreground">Só quem cuida das pesquisas vê os nomes, as notas de cada aluno e os comentários. O professor não vê.</p>
    </div>
  );
}
