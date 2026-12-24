import { useMemo } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { usePaginas } from '../../hooks/usePaginas.js';
import { useNpsRespostas } from '../../hooks/useNpsDados.js';
import { pct } from '../../lib/crm/stats.js';
import { notaDaAcademia, principalDe } from '../../lib/professor/pesquisas.js';
import { notaTexto } from './criterios.js';
import { Paginas } from './Paginas.jsx';
import { COR_TEXTO, sinal, tomDaNota } from './npsTexto.js';

// A nota da academia numa pesquisa (Johnny, 22/12/2026) e a lista de quem
// respondeu. Só quem cuida da carreira da equipe chega aqui: o professor não vê
// a nota da academia nem as respostas.
const GRUPOS = [
  { id: 'promotores', nome: 'Recomendariam', notas: '9 e 10', cor: 'bg-emerald-500', escuro: 'bg-emerald-400' },
  { id: 'neutros', nome: 'Neutros', notas: '7 e 8', cor: 'bg-amber-400', escuro: 'bg-white/40' },
  { id: 'detratores', nome: 'Não recomendariam', notas: '0 a 6', cor: 'bg-rose-500', escuro: 'bg-rose-400' },
];

export function NotaDaAcademia({ nota, escuro = false, className, children }) {
  const apagado = escuro ? 'text-white/75' : 'text-muted-foreground';
  const titulo = <h3 className={cn('m-0 text-[13px] font-semibold', apagado)}>A academia</h3>;
  const caixa = cn('@container rounded-2xl border px-5 py-5 md:px-6', escuro ? 'border-white/12 bg-white/[0.06]' : 'border-border bg-muted/40', className);
  if (!nota.respostas) {
    return (
      <section aria-label="A academia" className={caixa}>
        {titulo}
        <p className={cn('m-0 mt-1 text-[13px]', apagado)}>Nenhum aluno respondeu ainda.</p>
      </section>
    );
  }
  return (
    <section aria-label="A academia" className={caixa}>
      <div className="grid items-center gap-x-8 gap-y-4 @[620px]:grid-cols-[auto_minmax(0,1fr)]">
        <div>
          {titulo}
          <p className="m-0 mt-1 flex items-baseline gap-2">
            <b className="num font-display text-[44px] font-bold leading-none tracking-[-0.03em]">{sinal(nota.nps)}</b>
            <span className={cn('text-[13px]', apagado)}>de NPS</span>
          </p>
          <p className={cn('num m-0 mt-2 text-[12.5px]', apagado)}>Média {notaTexto(nota.media)} em {nota.respostas} {nota.respostas === 1 ? 'resposta' : 'respostas'}</p>
          {children}
        </div>
        <div className="min-w-0">
          <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {GRUPOS.filter((g) => nota[g.id] > 0).map((g) => <i key={g.id} className={escuro ? g.escuro : g.cor} style={{ width: `${(nota[g.id] / nota.respostas) * 100}%` }} />)}
          </div>
          <dl className="m-0 mt-3 grid grid-cols-1 gap-x-4 gap-y-2 @[420px]:grid-cols-3">
            {GRUPOS.map((g) => (
              <div key={g.id} className={cn('text-[12.5px]', apagado)}>
                <dt className="flex items-center gap-1.5"><i aria-hidden="true" className={cn('size-2 flex-none rounded-full', escuro ? g.escuro : g.cor)} />{g.nome} ({g.notas})</dt>
                <dd className={cn('num m-0 mt-0.5 font-display text-[18px] font-bold', escuro ? 'text-white' : 'text-foreground')}>
                  {nota[g.id]} <span className={cn('text-[13px] font-medium', apagado)}>{pct(nota[g.id], nota.respostas)}%</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

export function Nota({ valor }) {
  if (!Number.isInteger(valor)) return <span className="text-muted-foreground">–</span>;
  return <span className={cn('num inline-grid size-7 place-items-center rounded-lg font-bold', COR_TEXTO[tomDaNota(valor)])}>{valor}</span>;
}

// Todas as respostas de uma pesquisa, com o nome, as notas e o comentário. É o
// único lugar que mostra a resposta de quem não tem professor.
export function RespostasDialog({ db, pesquisa, totais, profsPorId, listenersActive = true, onClose }) {
  const { respostas, carregando, erro } = useNpsRespostas({ db, pesquisaId: pesquisa?.id, enabled: Boolean(pesquisa) && listenersActive });
  const principalId = principalDe(pesquisa)?.id;
  const nota = pesquisa ? notaDaAcademia(pesquisa, totais) : null;
  const linhas = useMemo(() => {
    const peso = (r) => (Number.isInteger(r.notaAcademia) ? r.notaAcademia : r.notas?.[principalId] ?? 11);
    return [...respostas].sort((a, b) => peso(a) - peso(b) || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
  }, [respostas, principalId]);
  const { visiveis, listaRef, pe } = usePaginas(linhas, pesquisa?.id);
  return (
    <Dialog open={Boolean(pesquisa)} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] max-h-[88vh] w-full gap-0 overflow-y-auto border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[860px]">
        <div className="flex items-start justify-between gap-3 px-6 pt-5">
          <div>
            <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Respostas de {pesquisa?.nome}</DialogTitle>
            <DialogDescription className="mt-1 text-[13px]">Das notas mais baixas para as mais altas. Só a gestão vê esta lista.</DialogDescription>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-2 grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X size={18} aria-hidden="true" /></button>
        </div>
        <div className="px-6 pb-6 pt-4">
          {nota && <NotaDaAcademia nota={nota} className="mb-4" />}
          {carregando ? <p className="m-0 text-[13px] text-muted-foreground">Carregando as respostas…</p>
            : erro ? <p role="alert" className="m-0 text-[13px] text-rose-700 dark:text-rose-300">Não deu para carregar as respostas. Feche e abra de novo.</p>
              : linhas.length === 0 ? <p className="m-0 text-[13px] text-muted-foreground">Ninguém respondeu ainda.</p> : (
                <div ref={listaRef} className="scroll-mt-4 overflow-x-auto overscroll-x-contain">
                  <table className="w-full border-collapse text-[13px]">
                    <thead>
                      <tr className="text-left text-[12.5px] text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Aluno</th>
                        <th className="px-3 py-2 font-medium">Professor</th>
                        <th className="px-1.5 py-2 text-center font-medium">Atendimento</th>
                        {nota && <th className="px-1.5 py-2 text-center font-medium">Academia</th>}
                        <th className="py-2 pl-3 font-medium">Comentário</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visiveis.map((r) => (
                        <tr key={r.id} className="border-t border-border align-top">
                          <td className="py-2.5 pr-3"><LeadLink leadId={r.leadId} className="rounded font-semibold outline-none hover:text-brand-700 hover:underline focus-visible:anel-foco dark:hover:text-brand-300">{r.nome || 'Aluno'}</LeadLink></td>
                          <td className="px-3 py-2.5 text-foreground/80">{r.professorId ? profsPorId.get(r.professorId)?.nome || 'Professor removido' : <span className="text-muted-foreground">Sem professor</span>}</td>
                          <td className="px-1.5 py-2 text-center"><Nota valor={r.notas?.[principalId]} /></td>
                          {nota && <td className="px-1.5 py-2 text-center"><Nota valor={r.notaAcademia} /></td>}
                          <td className="min-w-[200px] py-2.5 pl-3 text-foreground/80 [overflow-wrap:anywhere]">{r.comentario || <span className="text-muted-foreground">Sem comentário</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
          {!carregando && !erro && <Paginas {...pe} className="px-0 pb-0 md:px-0" />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
