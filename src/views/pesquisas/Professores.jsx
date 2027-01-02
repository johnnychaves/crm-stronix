import { useState } from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Dica, GavetaDoCrm } from '../crm/pecas.jsx';
import { FOCO } from '../financeiro/aparencia.js';
import { Foto } from '../financeiro/pecas.jsx';
import { notaTexto } from '../professores/criterios.js';
import { NotaDoProfessor } from './partes.jsx';

// Os professores no Resultado: a nota do atendimento de cada um. O toque abre
// quem respondeu, a nota da pesquisa anterior, quantos deram cada faixa e o link
// dele. `perfilDe` é null para quem não abre os perfis da Carreira.
const FAIXAS = [['promotores', '9 e 10', 'bg-tranquilo'], ['neutros', '7 e 8', 'bg-atencao'], ['detratores', '0 a 6', 'bg-grave']];

export function Professores({ linhas, anterior, onCopiarLink, perfilDe }) {
  const [aberto, setAberto] = useState(null);
  const l = linhas.find((x) => x.id === aberto);
  return (
    <section aria-labelledby="pesq-profs" className="min-w-0">
      <h2 id="pesq-profs" className={cn(TITULO_DO_BLOCO, 'flex items-center gap-0.5')}>Atendimento dos professores<Dica sobre="nota do professor">A nota do professor vale com 10 respostas ou mais e metade da turma. Ela é a mesma que entra no plano de carreira.</Dica></h2>
      {linhas.length === 0 ? <p className="mt-2 text-[15px] text-muted-foreground">Nenhum professor tinha turma nesta pesquisa.</p> : (
        <ul className="mt-1">
          {linhas.map((x) => (
            <li key={x.id} className="border-b border-border last:border-b-0">
              <button type="button" onClick={() => setAberto(x.id)} className={cn('-mx-3 flex min-h-[58px] w-[calc(100%+24px)] items-center gap-3 rounded-2xl px-3 text-left transition-colors hover:bg-muted focus-visible:ring-inset motion-reduce:transition-none', FOCO)}>
                <Foto lead={x.prof} nome={x.prof?.nome || '?'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] leading-5 font-medium">{x.prof?.nome || 'Professor removido'}</span>
                  <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{x.respostas} de {x.turma} {x.turma === 1 ? 'aluno' : 'alunos'}</span>
                </span>
                <NotaDoProfessor linha={x} />
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {l && <DetalheDoProfessor linha={l} anterior={anterior} onCopiarLink={onCopiarLink} perfil={l.prof ? perfilDe?.(l.id) : null} onFechar={() => setAberto(null)} />}
    </section>
  );
}

const Dado = ({ nome, children }) => <div className="flex min-h-11 items-center justify-between gap-4 border-b border-border text-[15px] last:border-b-0"><dt className="text-muted-foreground">{nome}</dt><dd className="font-medium tabular-nums">{children}</dd></div>;

function DetalheDoProfessor({ linha: l, anterior, onCopiarLink, perfil, onFechar }) {
  const nome = l.prof?.nome || 'Professor removido';
  return (
    <GavetaDoCrm titulo={nome} sub="A nota do atendimento nesta pesquisa." onFechar={onFechar}>
      <div>
        <p><NotaDoProfessor linha={l} className="text-[44px] leading-[52px] font-bold tracking-[-.03em]" /></p>
        <dl className="mt-3">
          <Dado nome="Responderam">{l.respostas} de {l.turma} ({l.progresso.pct}%)</Dado>
          {anterior && <Dado nome={anterior.nome}>{l.antes == null ? 'Sem nota' : notaTexto(l.antes)}</Dado>}
        </dl>
      </div>
      <section aria-label="Notas dos alunos">
        <h3 className="text-[14px] font-semibold">Notas dos alunos</h3>
        {l.respostas > 0 ? (
          <>
            <div aria-hidden="true" className="mt-2.5 flex h-2 gap-0.5 overflow-hidden rounded-full">{FAIXAS.filter(([k]) => l[k] > 0).map(([k, , cor]) => <i key={k} className={cor} style={{ width: `${(l[k] / l.respostas) * 100}%` }} />)}</div>
            <dl className="mt-1">{FAIXAS.map(([k, faixa, cor]) => <Dado key={k} nome={<span className="flex items-center gap-2"><i aria-hidden="true" className={cn('size-2 rounded-full', cor)} />{faixa}</span>}>{l[k]}</Dado>)}</dl>
          </>
        ) : <p className="mt-1 text-[15px] text-muted-foreground">Nenhuma resposta ainda.</p>}
      </section>
      {(l.prof?.npsCode || perfil) && (
        <div className="flex flex-wrap gap-2">
          {l.prof?.npsCode && <Button type="button" variant="secondary" size="lg" aria-label={`Copiar o link de ${nome}`} onClick={() => onCopiarLink(l.prof)}><Copy data-icon="inline-start" aria-hidden="true" />Copiar o link</Button>}
          {perfil && <Button asChild variant="secondary" size="lg"><AppLink to={perfil} aria-label={`Ver detalhes de ${nome}`}>Ver o perfil</AppLink></Button>}
        </div>
      )}
    </GavetaDoCrm>
  );
}
