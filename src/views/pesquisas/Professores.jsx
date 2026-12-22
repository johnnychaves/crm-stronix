import { Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { notaTexto } from '../professores/criterios.js';
import { BOTAO_PEQUENO } from './estilos.js';
import { NotaDoProfessor } from './partes.jsx';

// A aba Professores: a nota do atendimento de cada um nesta pesquisa e na
// anterior, quantos deram cada faixa de nota, quem respondeu e o link dele.
// `perfilDe` é null para quem não abre os perfis da Carreira.
const TH = 'px-3 py-3 font-medium';
const FAIXAS = [['promotores', 'bg-emerald-500'], ['neutros', 'bg-amber-400'], ['detratores', 'bg-rose-500']];

export function Professores({ linhas, anterior, onCopiarLink, perfilDe }) {
  if (!linhas.length) return <p className="m-0 rounded-[18px] border border-dashed border-border p-6 text-[13px] text-muted-foreground">Nenhum professor tinha turma nesta pesquisa.</p>;
  return (
    <section aria-label="Nota de cada professor" className="overflow-hidden rounded-[18px] border border-border bg-card shadow-card">
      <div className="relative overflow-x-auto overscroll-x-contain">
        <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
          <thead>
            <tr className="text-left text-[12.5px] text-muted-foreground">
              <th scope="col" className={cn(TH, 'pl-[22px]')}>Professor</th>
              <th scope="col" className={TH}>Atendimento</th>
              {anterior && <th scope="col" className={TH}>{anterior.nome}</th>}
              <th scope="col" className={cn(TH, 'w-[26%]')}>Notas dos alunos</th>
              <th scope="col" className={TH}>Responderam</th>
              <th scope="col" className={TH}><span className="sr-only">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const nome = l.prof?.nome || 'Professor removido';
              const perfil = l.prof ? perfilDe?.(l.id) : null;
              return (
                <tr key={l.id} className="border-t border-border">
                  <td className="py-3.5 pl-[22px] pr-3"><span className="flex items-center gap-3"><span aria-hidden="true"><Avatar name={nome} photoUrl={l.prof?.photoUrl ?? null} size={34} /></span><b className="font-semibold">{nome}</b></span></td>
                  <td className="px-3"><NotaDoProfessor linha={l} className="text-[20px]" /></td>
                  {anterior && <td className="num px-3 text-muted-foreground">{l.antes == null ? '–' : notaTexto(l.antes)}</td>}
                  <td className="px-3">
                    {l.respostas > 0 ? (
                      <>
                        <div aria-hidden="true" className="flex h-2 gap-0.5 overflow-hidden rounded-full">
                          {FAIXAS.filter(([k]) => l[k] > 0).map(([k, cor]) => <i key={k} className={cor} style={{ width: `${(l[k] / l.respostas) * 100}%` }} />)}
                        </div>
                        <small className="num mt-1 block text-[12px] text-muted-foreground">9 e 10: {l.promotores} · 7 e 8: {l.neutros} · 0 a 6: {l.detratores}</small>
                      </>
                    ) : <span className="text-[12.5px] text-muted-foreground">Nenhuma resposta ainda</span>}
                  </td>
                  <td className="num whitespace-nowrap px-3">{l.respostas} de {l.turma} <span className="text-muted-foreground">({l.progresso.pct}%)</span></td>
                  <td className="px-3 pr-[22px]">
                    <span className="flex justify-end gap-2">
                      {l.prof?.npsCode && <button type="button" onClick={() => onCopiarLink(l.prof)} aria-label={`Copiar o link de ${nome}`} className={BOTAO_PEQUENO}><Copy size={13} aria-hidden="true" />Link</button>}
                      {perfil && <AppLink to={perfil} aria-label={`Ver detalhes de ${nome}`} className={BOTAO_PEQUENO}>Ver detalhes</AppLink>}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="m-0 border-t border-border px-[22px] py-3 text-[12.5px] text-muted-foreground">A nota do professor vale com 10 respostas ou mais e metade da turma. Ela é a mesma que entra no plano de carreira.</p>
    </section>
  );
}
