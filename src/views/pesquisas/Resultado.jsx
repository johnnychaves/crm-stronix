import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { pct } from '../../lib/crm/stats.js';
import { notaDaAcademia, respostasDaPesquisa } from '../../lib/professor/pesquisas.js';
import { NotaDaAcademia } from '../professores/NotaDaAcademia.jsx';
import { sinal } from '../professores/npsTexto.js';
import { CARTAO, LINK, TITULO } from './estilos.js';
import { Comentario, NotaDoProfessor } from './partes.jsx';

// A aba Resultado: a nota da academia, quantos responderam, a academia nas
// últimas pesquisas, os professores e os comentários mais novos.
export function Resultado({ pesquisa, prazo, totais, evolucao, aberta, linhas, comentarios, carregandoComentarios, erroComentarios, clientesPorId, profsPorId, appUser, onAba }) {
  const nota = notaDaAcademia(pesquisa, totais);
  const { respostas, turma } = respostasDaPesquisa(pesquisa, totais);
  const parte = pct(respostas, turma) ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <div className={cn('grid gap-4', nota && 'lg:grid-cols-[minmax(0,2.35fr)_minmax(0,1fr)]')}>
        <div className="flex min-w-0 flex-col gap-4">
          {nota
            ? <NotaDaAcademia nota={nota} className="flex-1 bg-card shadow-card [&>div]:h-full" />
            : <p className={cn(CARTAO, 'm-0 text-[13px] text-muted-foreground')}>Esta pesquisa não perguntou da academia. As notas dos professores estão abaixo.</p>}
          <section aria-label="Participação" className={cn(CARTAO, 'flex flex-wrap items-center gap-x-5 gap-y-2')}>
            <p className="num m-0 text-[13.5px]">
              <b className="font-display text-[20px] font-bold">{respostas}</b> <span className="text-muted-foreground">de {turma} {turma === 1 ? 'aluno respondeu' : 'alunos responderam'}</span>
            </p>
            <div aria-hidden="true" className="h-2.5 min-w-[140px] flex-1 overflow-hidden rounded-full bg-muted"><i className="block h-full rounded-full bg-brand-600" style={{ width: `${Math.min(100, parte)}%` }} /></div>
            <b className="num text-[13.5px]">{parte}%</b>
            <span className="text-[13px] text-muted-foreground">{prazo}</span>
          </section>
        </div>
        {nota && <Evolucao pontos={evolucao} aberta={aberta ? pesquisa.nome : null} />}
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <section aria-labelledby="pesq-profs" className={cn(CARTAO, 'min-w-0')}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h3 id="pesq-profs" className={TITULO}>Atendimento dos professores</h3>
            {linhas.length > 0 && <button type="button" onClick={() => onAba('professores')} className={LINK}>Ver todos <ArrowRight size={14} aria-hidden="true" /></button>}
          </div>
          {linhas.length === 0 ? <p className="m-0 mt-2 text-[13px] text-muted-foreground">Nenhum professor tinha turma nesta pesquisa.</p> : (
            <ul className="m-0 list-none p-0">
              {linhas.slice(0, 6).map((l) => (
                <li key={l.id} className="flex min-h-[58px] items-center gap-3 border-t border-border first:border-t-0">
                  <span aria-hidden="true"><Avatar name={l.prof?.nome || '?'} photoUrl={l.prof?.photoUrl ?? null} size={32} /></span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13.5px] font-semibold">{l.prof?.nome || 'Professor removido'}</b>
                    <small className="num text-[12px] text-muted-foreground">{l.respostas} de {l.turma} {l.turma === 1 ? 'aluno' : 'alunos'}</small>
                  </span>
                  <NotaDoProfessor linha={l} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="pesq-coments" className={cn(CARTAO, 'min-w-0')}>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <h3 id="pesq-coments" className={TITULO}>O que os alunos comentaram</h3>
            {comentarios.length > 3 && <button type="button" onClick={() => onAba('comentarios')} className={LINK}>Ver os {comentarios.length} <ArrowRight size={14} aria-hidden="true" /></button>}
          </div>
          {carregandoComentarios ? <p className="m-0 mt-2 text-[13px] text-muted-foreground">Carregando os comentários…</p>
            : erroComentarios ? <p role="alert" className="m-0 mt-2 text-[13px] text-rose-700 dark:text-rose-300">Não deu para ler os comentários. Recarregue a página.</p>
              : comentarios.length === 0 ? <p className="m-0 mt-2 text-[13px] text-muted-foreground">Ninguém comentou ainda.</p> : (
                <ul className="m-0 list-none p-0">
                  {comentarios.slice(0, 3).map((c) => <Comentario key={c.id} item={c} curto professor={profsPorId.get(c.professorId)} cliente={clientesPorId.get(c.leadId)} comAcademia={Boolean(nota)} appUser={appUser} />)}
                </ul>
              )}
        </section>
      </div>
    </div>
  );
}

// A nota da academia nas pesquisas: uma linha só, com o valor em cada ponto. A
// escala vai da menor à maior nota do desenho, com folga.
function Evolucao({ pontos, aberta }) {
  const W = 360;
  const H = 150;
  const valores = pontos.map((p) => p.nps);
  const menor = Math.min(...valores) - 6;
  const maior = Math.max(...valores) + 6;
  const x = (i) => 44 + (i * (W - 88)) / (pontos.length - 1);
  const y = (v) => 108 - ((v - menor) / (maior - menor)) * 76;
  const curto = (nome) => { const t = nome.replace(' de ', ' '); return pontos.length > 3 && t.length > 9 ? `${t.slice(0, 8)}…` : t.length > 16 ? `${t.slice(0, 15)}…` : t; };
  return (
    <section aria-label="Evolução da nota da academia" className={cn(CARTAO, 'min-w-0')}>
      <h3 className={TITULO}>A academia nas últimas pesquisas</h3>
      {pontos.length < 2 ? <p className="m-0 mt-2 text-[13px] text-muted-foreground">A comparação aparece a partir da segunda pesquisa.</p> : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 block w-full" role="img" aria-label={pontos.map((p) => `${p.nome}: ${sinal(p.nps)}`).join(', ')}>
            <line x1="12" x2={W - 12} y1="118" y2="118" className="stroke-border" />
            <polyline fill="none" strokeWidth="2" strokeLinejoin="round" className="stroke-brand-600 dark:stroke-brand-400" points={pontos.map((p, i) => `${x(i)},${y(p.nps)}`).join(' ')} />
            {pontos.map((p, i) => (
              <g key={p.id} textAnchor="middle">
                <title>{`${p.nome}: ${sinal(p.nps)} de NPS`}</title>
                <circle cx={x(i)} cy={y(p.nps)} r="5" strokeWidth="2" className="fill-brand-600 stroke-white dark:fill-brand-400 dark:stroke-ink-900" />
                <text x={x(i)} y={y(p.nps) - 13} className="num fill-foreground font-display text-[16px] font-bold">{sinal(p.nps)}</text>
                <text x={x(i)} y="138" className="fill-muted-foreground text-[11.5px]">{curto(p.nome)}</text>
              </g>
            ))}
          </svg>
          {aberta && <p className="m-0 text-[12.5px] text-muted-foreground">{aberta} ainda está aberta e pode mudar.</p>}
        </>
      )}
    </section>
  );
}
