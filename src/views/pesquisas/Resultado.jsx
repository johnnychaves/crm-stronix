import { Button } from '../../components/gestao/button.jsx';
import { pct } from '../../lib/crm/stats.js';
import { notaDaAcademia, respostasDaPesquisa } from '../../lib/professor/pesquisas.js';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Quadro } from '../crm/pecas.jsx';
import { sinal } from '../professores/npsTexto.js';
import { NotaDaAcademia } from './NotaDaAcademia.jsx';
import { Professores } from './Professores.jsx';
import { Comentario } from './partes.jsx';

// A aba Resultado: a nota da academia, quantos responderam, a academia nas
// últimas pesquisas, os professores e os comentários mais novos.
export function Resultado({ pesquisa, prazo, totais, evolucao, aberta, linhas, anterior, onCopiarLink, perfilDe, comentarios, carregandoComentarios, erroComentarios, clientesPorId, profsPorId, appUser, onAba }) {
  const nota = notaDaAcademia(pesquisa, totais);
  const { respostas, turma } = respostasDaPesquisa(pesquisa, totais);
  const parte = Math.min(100, pct(respostas, turma) ?? 0);
  return (
    <>
      <div className={nota ? 'grid gap-3 @3xl:grid-cols-2 @5xl:grid-cols-[minmax(0,1.5fr)_minmax(0,.8fr)_minmax(0,1.1fr)]' : 'grid gap-3 @3xl:grid-cols-2'}>
        {nota && <NotaDaAcademia nota={nota} className="@3xl:max-@5xl:col-span-2" />}
        <Quadro aria-label="Participação" className="p-5">
          <h2 className="text-[14px] leading-5 font-medium text-muted-foreground">Participação</h2>
          <p className="mt-1 text-[44px] leading-[48px] font-bold tracking-[-.03em] tabular-nums">{parte}%</p>
          <div aria-hidden="true" className="mt-4 h-2 overflow-hidden rounded-full bg-foreground/[.08]"><i className="block h-full rounded-full bg-marca" style={{ width: `${parte}%` }} /></div>
          <p className="mt-3 text-[14px] leading-5 tabular-nums">{respostas} de {turma} {turma === 1 ? 'aluno respondeu' : 'alunos responderam'}</p>
          <p className="text-[14px] leading-5 text-muted-foreground first-letter:uppercase">{prazo}</p>
        </Quadro>
        {nota ? <Evolucao pontos={evolucao} aberta={aberta ? pesquisa.nome : null} />
          : <Quadro as="p" className="p-5 text-[15px] leading-[22px] text-muted-foreground">Esta pesquisa não perguntou da academia. As notas dos professores estão abaixo.</Quadro>}
      </div>

      <div className="grid items-start gap-x-12 gap-y-8 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Professores linhas={linhas} anterior={anterior} onCopiarLink={onCopiarLink} perfilDe={perfilDe} />
        <section aria-labelledby="pesq-coments" className="min-w-0">
          <div className="flex items-center justify-between gap-3">
            <h2 id="pesq-coments" className={TITULO_DO_BLOCO}>O que os alunos comentaram</h2>
            {comentarios.length > 3 && <Button type="button" variant="link" className="h-auto px-0" onClick={() => onAba('comentarios')}>Ver os {comentarios.length}</Button>}
          </div>
          {carregandoComentarios ? <p className="mt-2 text-[15px] text-muted-foreground">Carregando os comentários…</p>
            : erroComentarios ? <p role="alert" className="mt-2 text-[15px] text-grave-texto">Não deu para ler os comentários. Recarregue a página.</p>
              : comentarios.length === 0 ? <p className="mt-2 text-[15px] text-muted-foreground">Ninguém comentou ainda.</p> : (
                <ul className="mt-1">
                  {comentarios.slice(0, 3).map((c) => <Comentario key={c.id} item={c} curto professor={profsPorId.get(c.professorId)} cliente={clientesPorId.get(c.leadId)} comAcademia={Boolean(nota)} appUser={appUser} />)}
                </ul>
              )}
        </section>
      </div>
    </>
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
    <Quadro aria-label="Evolução da nota da academia" className="p-5">
      <h2 className="text-[14px] leading-5 font-medium text-muted-foreground">Nas últimas pesquisas</h2>
      {pontos.length < 2 ? <p className="mt-1 text-[15px] leading-[22px]">A comparação aparece a partir da segunda pesquisa.</p> : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 block w-full" role="img" aria-label={pontos.map((p) => `${p.nome}: ${sinal(p.nps)}`).join(', ')}>
            <line x1="12" x2={W - 12} y1="118" y2="118" className="stroke-foreground/15" />
            <polyline fill="none" strokeWidth="2.5" strokeLinejoin="round" className="stroke-marca" points={pontos.map((p, i) => `${x(i)},${y(p.nps)}`).join(' ')} />
            {pontos.map((p, i) => (
              <g key={p.id} textAnchor="middle">
                <title>{`${p.nome}: ${sinal(p.nps)} de NPS`}</title>
                <circle cx={x(i)} cy={y(p.nps)} r="5" className="fill-marca" />
                <text x={x(i)} y={y(p.nps) - 13} className="fill-foreground text-[17px] font-semibold tabular-nums">{sinal(p.nps)}</text>
                <text x={i === 0 ? 8 : i === pontos.length - 1 ? W - 8 : x(i)} y="138" textAnchor={i === 0 ? 'start' : i === pontos.length - 1 ? 'end' : 'middle'} className="fill-muted-foreground text-[14px]">{curto(p.nome)}</text>
              </g>
            ))}
          </svg>
          {aberta && <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground">{aberta} ainda está aberta e pode mudar.</p>}
        </>
      )}
    </Quadro>
  );
}
