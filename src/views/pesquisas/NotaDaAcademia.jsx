import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { usePaginas } from '../../hooks/usePaginas.js';
import { useNpsRespostas } from '../../hooks/useNpsDados.js';
import { pct } from '../../lib/crm/stats.js';
import { notaDaAcademia, principalDe } from '../../lib/professor/pesquisas.js';
import { GavetaDoCrm, Quadro } from '../crm/pecas.jsx';
import { NOME, TD, TH } from '../financeiro/aparencia.js';
import { Aviso, Tabela } from '../financeiro/pecas.jsx';
import { notaTexto } from '../professores/criterios.js';
import { Paginas } from '../professores/pecas.jsx';
import { sinal } from '../professores/npsTexto.js';
import { Nota } from './partes.jsx';

// A nota da academia numa pesquisa (Johnny, 22/12/2026) e a lista de quem
// respondeu. Só quem cuida das pesquisas chega aqui: o professor não vê a nota
// da academia nem as respostas.
const GRUPOS = [
  { id: 'promotores', curto: 'Recomendam', notas: '9 e 10', cor: 'bg-tranquilo' },
  { id: 'neutros', curto: 'Neutros', notas: '7 e 8', cor: 'bg-atencao' },
  { id: 'detratores', curto: 'Não recomendam', notas: '0 a 6', cor: 'bg-grave' },
];

export function NotaDaAcademia({ nota, className }) {
  return (
    <Quadro aria-label="A academia" className={cn('@container p-5', className)}>
      <h2 className="text-[14px] leading-5 font-medium text-muted-foreground">A academia</h2>
      {!nota.respostas ? <p className="mt-1 text-[15px]">Nenhum aluno respondeu ainda.</p> : (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5">
            <b className="text-[44px] leading-[48px] font-bold tracking-[-.03em] tabular-nums">{sinal(nota.nps)}</b>
            <span className="text-[14px] text-muted-foreground tabular-nums">de NPS. Média {notaTexto(nota.media)} em {nota.respostas} {nota.respostas === 1 ? 'resposta' : 'respostas'}</span>
          </p>
          <div aria-hidden="true" className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full">
            {GRUPOS.filter((g) => nota[g.id] > 0).map((g) => <i key={g.id} className={g.cor} style={{ width: `${(nota[g.id] / nota.respostas) * 100}%` }} />)}
          </div>
          <dl className="mt-3 grid gap-x-4 gap-y-2 @[340px]:grid-cols-[auto_auto_auto] @[340px]:justify-between">
            {GRUPOS.map((g) => (
              <div key={g.id} className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px] text-muted-foreground @[340px]:block">
                <dt className="flex items-start gap-1.5"><i aria-hidden="true" className={cn('mt-[5px] size-2 flex-none rounded-full', g.cor)} /><span>{g.curto}<span className="sr-only">,</span><span className="@[340px]:block"><span aria-hidden="true" className="@[340px]:hidden"> </span>nota {g.notas}</span></span></dt>
                <dd className="mt-0.5 text-[17px] font-semibold text-foreground tabular-nums">{nota[g.id]} <span className="text-[13px] font-normal text-muted-foreground">{pct(nota[g.id], nota.respostas)}%</span></dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </Quadro>
  );
}

// Todas as respostas de uma pesquisa, com o nome, as notas e o comentário. É o
// único lugar que mostra a resposta de quem não tem professor.
export function RespostasGaveta({ db, pesquisa, totais, profsPorId, listenersActive = true, onClose }) {
  const { respostas, carregando, erro } = useNpsRespostas({ db, pesquisaId: pesquisa?.id, enabled: Boolean(pesquisa) && listenersActive });
  const principalId = principalDe(pesquisa)?.id;
  const nota = pesquisa ? notaDaAcademia(pesquisa, totais) : null;
  const linhas = useMemo(() => {
    const peso = (r) => (Number.isInteger(r.notaAcademia) ? r.notaAcademia : r.notas?.[principalId] ?? 11);
    return [...respostas].sort((a, b) => peso(a) - peso(b) || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
  }, [respostas, principalId]);
  const { visiveis, listaRef, pe } = usePaginas(linhas, pesquisa?.id);
  return (
    <GavetaDoCrm larga aberta={Boolean(pesquisa)} titulo={`Respostas de ${pesquisa?.nome}`} sub="Das notas mais baixas para as mais altas. Só a gestão vê esta lista." onFechar={onClose}>
      {nota && <NotaDaAcademia nota={nota} />}
      {carregando ? <Aviso>Carregando as respostas…</Aviso>
        : erro ? <Aviso erro>Não deu para carregar as respostas. Feche e abra de novo.</Aviso>
          : linhas.length === 0 ? <Aviso>Ninguém respondeu ainda.</Aviso> : (
            <div ref={listaRef} className="scroll-mt-4">
              <Tabela legenda="Respostas da pesquisa" minimo="min-w-[680px]">
                <thead><tr><th className={TH}>Aluno</th><th className={TH}>Professor</th><th className={cn(TH, 'text-center')}>Atendimento</th>{nota && <th className={cn(TH, 'text-center')}>Academia</th>}<th className={TH}>Comentário</th></tr></thead>
                <tbody>
                  {visiveis.map((r) => (
                    <tr key={r.id} className="border-b border-border align-top last:border-b-0">
                      <td className={TD}><LeadLink leadId={r.leadId} className={NOME}>{r.nome || 'Aluno'}</LeadLink></td>
                      <td className={TD}>{r.professorId ? profsPorId.get(r.professorId)?.nome || 'Professor removido' : <span className="text-muted-foreground">Sem professor</span>}</td>
                      <td className={cn(TD, 'text-center')}><Nota valor={r.notas?.[principalId]} /></td>
                      {nota && <td className={cn(TD, 'text-center')}><Nota valor={r.notaAcademia} /></td>}
                      <td className={cn(TD, 'min-w-[200px] [overflow-wrap:anywhere]')}>{r.comentario || <span className="text-muted-foreground">Sem comentário</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </Tabela>
              <Paginas {...pe} />
            </div>
          )}
    </GavetaDoCrm>
  );
}
