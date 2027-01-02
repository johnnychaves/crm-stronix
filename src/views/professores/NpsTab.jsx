import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { carteiraAt } from '../../lib/professor/carteira.js';
import { RESPOSTAS_MINIMAS } from '../../lib/professor/nps.js';
import { principalDe, progressoDaTurma, textoDaPergunta } from '../../lib/professor/pesquisas.js';
import { useNpsRespostas } from '../../hooks/useNpsDados.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { usePaginas } from '../../hooks/usePaginas.js';
import { FOCO, LINHA_DA_TABELA, NOTA, TD, TH } from '../financeiro/aparencia.js';
import { Foto, Pilulas, Selo, Tabela, Vazio } from '../financeiro/pecas.jsx';
import { NotaDoPeriodo, Quadro, TituloDoQuadro } from './PerfilNumeros.jsx';
import { notaTexto } from './criterios.js';
import { sinal, tomDaNota } from './npsTexto.js';
import { Paginas } from './pecas.jsx';
import { periodoTexto } from './pesquisasTexto.js';

// A aba NPS do perfil: a nota do ano, a escolha da pesquisa, a pergunta
// principal com o histograma, as respostas contra a turma e as outras
// perguntas. Só quem cuida das pesquisas (`pode`, a permissão pesquisas.montar)
// vê quem respondeu, com as notas e o comentário, e quem ainda não respondeu; o
// professor vê só os totais.
const NOME = cn('rounded font-semibold hover:underline', FOCO);
// De 9 a 10 é verde, 7 e 8 amarelo, até 6 vermelho.
const ASSUNTO = { p: 'tranquilo', n: 'atencao', x: 'grave' };
const diaCurto = (ts) => getSafeDateOrNull(ts)?.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) ?? null;

const SeloDaMeta = ({ nota, meta }) => (nota == null ? null : nota >= meta ? <Selo tom="bom">Nota de promotor</Selo> : <Selo tom="aberto">Abaixo da meta</Selo>);

function NotaNaTabela({ valor }) {
  if (!Number.isInteger(valor)) return <span className="text-muted-foreground">–</span>;
  return <span data-assunto={ASSUNTO[tomDaNota(valor)]} className="inline-grid size-7 place-items-center rounded-full bg-tinta-forte font-semibold text-assunto-texto tabular-nums">{valor}</span>;
}

function Histograma({ porNota }) {
  const contagem = Array.from({ length: 11 }, (_, i) => Number(porNota?.[i]) || 0);
  const maior = Math.max(1, ...contagem);
  const rotulo = contagem.map((k, i) => (k ? `${k} ${k === 1 ? 'deu' : 'deram'} ${i}` : '')).filter(Boolean).join(', ');
  return (
    <div role="img" aria-label={rotulo || 'Sem notas'} className="mt-4 grid h-[108px] grid-cols-11 items-end gap-1.5 text-[13px] leading-[18px] text-muted-foreground tabular-nums">
      {contagem.map((k, i) => (
        <div key={i} className="flex flex-col items-center justify-end gap-1">
          <span>{k || ''}</span>
          <span data-assunto={ASSUNTO[tomDaNota(i)]} className={cn('block w-full max-w-8 rounded-t-md', k ? 'bg-assunto' : 'bg-foreground/15')} style={{ height: k ? Math.max(8, (k / maior) * 60) : 2 }} />
          <span>{i}</span>
        </div>
      ))}
    </div>
  );
}

function Barras({ p }) {
  const total = (p?.promotores || 0) + (p?.neutros || 0) + (p?.detratores || 0);
  if (!total) return null;
  return (
    <div aria-hidden="true" className="col-span-full flex h-1.5 gap-0.5 overflow-hidden rounded-full">
      {[['tranquilo', p.promotores], ['atencao', p.neutros], ['grave', p.detratores]].map(([assunto, n]) => (n
        ? <span key={assunto} data-assunto={assunto} className="block bg-assunto" style={{ width: `${(n / total) * 100}%` }} />
        : null))}
    </div>
  );
}

export function NpsTab({ nps, metaNps, semestral = false, pode, professorLogado, primeiroNome, db, prof, clientes, contratos, planos, listenersActive }) {
  const itens = nps.itens;
  const [escolhidaId, setEscolhidaId] = useState(null);
  const item = itens.find((i) => i.pesquisa.id === escolhidaId) ?? itens[itens.length - 1] ?? null;
  const pesquisa = item?.pesquisa ?? null;
  const { respostas: todas, carregando: lendo } = useNpsRespostas({ db, pesquisaId: pesquisa?.id, enabled: pode && listenersActive });
  const respostas = useMemo(
    () => todas.filter((r) => r.professorId === prof.id).sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')),
    [todas, prof.id],
  );
  // Quem ainda não respondeu: a carteira ativa no dia em que a pesquisa abriu.
  const naoResponderam = useMemo(() => {
    if (!pode || !pesquisa) return [];
    // Quem respondeu quando ainda não tinha professor também já respondeu.
    const ja = new Set(todas.map((r) => r.leadId));
    const dia = getSafeDateOrNull(pesquisa.abertaEm) ?? new Date();
    return carteiraAt({ leads: clientes, contratos, planos, professor: prof, data: dia })
      .filter((a) => a.estado === 'vigente' && !ja.has(a.lead.id))
      .map((a) => a.lead)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [pode, pesquisa, todas, clientes, contratos, planos, prof]);
  const { visiveis: respostasNaTela, listaRef: respostasRef, pe: peRespostas } = usePaginas(respostas, pesquisa?.id);
  const { visiveis: faltamNaTela, listaRef: faltamRef, pe: peFaltam } = usePaginas(naoResponderam, pesquisa?.id);

  if (!itens.length) {
    return <Vazio>Nenhuma pesquisa deste período teve {professorLogado ? 'a sua turma' : `a turma de ${primeiroNome}`}. A nota aparece quando a primeira pesquisa abrir.</Vazio>;
  }

  const r = item.resultado;
  const perguntas = pesquisa.perguntas || [];
  const principal = principalDe(pesquisa);
  const outras = perguntas.filter((q) => !q.principal);
  const totaisPrincipal = item.totais?.porPergunta?.[principal?.id];
  const prog = progressoDaTurma(r.turma, r.respostas);
  const precisa = Math.max(RESPOSTAS_MINIMAS, Math.ceil(r.turma / 2));
  const media = r.perguntas[principal?.id]?.media ?? null;
  const abriu = diaCurto(pesquisa.abertaEm);
  const nomeCurto = (n) => String(n || '').trim();

  return (
    <div className="flex flex-col gap-4">
      <NotaDoPeriodo
        rotulo={semestral ? 'Nota do período' : 'Nota do ano'}
        selo={metaNps != null && <SeloDaMeta nota={nps.nota} meta={metaNps} />}
        valor={nps.nota == null ? null : notaTexto(nps.nota)}
        vazio="Sem nota válida"
        frase={(
          <>
            {nps.pesquisas >= 2 ? `Média das ${nps.pesquisas} pesquisas do período.` : nps.pesquisas === 1 ? `Só uma pesquisa valeu, então a nota ${semestral ? 'do período' : 'do ano'} é a dela.` : 'Nenhuma pesquisa do período valeu.'}{metaNps != null && ` Meta: ${metaNps} ou mais.`}
          </>
        )}
        partes={itens.map((i) => ({
          id: i.pesquisa.id,
          nome: i.pesquisa.nome,
          valor: i.resultado.valida ? notaTexto(i.resultado.nota) : 'Sem nota válida',
          fraco: !i.resultado.valida,
          sub: `${i.resultado.respostas} de ${i.resultado.turma} responderam`,
        }))}
      />

      {itens.length > 1 && (
        <Pilulas
          rotulo="Pesquisa"
          className="self-start"
          opcoes={[...itens].reverse().map((i) => ({ id: i.pesquisa.id, nome: i.pesquisa.nome }))}
          valor={pesquisa.id}
          onValor={setEscolhidaId}
        />
      )}

      <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Quadro rotulo="Pergunta principal">
          <p className={NOTA}>Pergunta principal, conta no plano de carreira</p>
          <p className="mt-1 text-[17px] leading-6 font-semibold tracking-tight">{textoDaPergunta(principal?.texto, prof)}</p>
          {r.valida ? (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-[34px] leading-10 font-semibold tracking-tight tabular-nums">{notaTexto(media)}</span>
                {metaNps != null && <SeloDaMeta nota={media} meta={metaNps} />}
              </div>
              <p className={NOTA}>Média das notas de 0 a 10.{metaNps != null && ` Meta: ${metaNps} ou mais.`}</p>
              {totaisPrincipal?.porNota && <Histograma porNota={totaisPrincipal.porNota} />}
              <p className={cn('mt-3 tabular-nums', NOTA)}>
                {r.perguntas[principal.id].promotores}% deram 9 ou 10. NPS clássico {sinal(r.perguntas[principal.id].nps)}, só como informação.
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 text-[22px] leading-9 font-semibold tracking-tight text-muted-foreground">Sem nota válida</p>
              <p className={cn('mt-1', NOTA)}>
                Responderam {r.respostas} dos {r.turma} alunos da turma. Para a nota valer, {prog.nuncaVale ? 'a turma precisaria de 10 alunos ou mais' : `precisa de ${precisa} respostas`}. Sem isso, esta pesquisa não entra na nota do ano.
              </p>
            </>
          )}
        </Quadro>

        <Quadro rotulo="Respostas">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-[14px] text-muted-foreground">Respostas</span>
            {r.valida ? <Selo tom="bom">A nota vale</Selo> : <Selo tom="aberto">Sem nota válida</Selo>}
          </div>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2.5 tabular-nums">
            <span className="text-[34px] leading-10 font-semibold tracking-tight">{r.respostas} de {r.turma}</span>
            <span className={NOTA}>{prog.pct}% da turma</span>
          </p>
          <div role="img" aria-label={`${prog.pct}% da turma respondeu. O mínimo é metade.`} data-assunto="laranja" className="relative mt-4 mb-7 h-2.5 rounded-full bg-foreground/[.08]">
            <span className="block h-full rounded-full bg-assunto" style={{ width: `${Math.min(100, prog.pct)}%` }} />
            <span className="absolute -top-1 left-1/2 h-[18px] w-0.5 bg-foreground" />
            <span className="absolute top-4 left-1/2 -translate-x-1/2 text-[13px] whitespace-nowrap text-muted-foreground">metade da turma</span>
          </div>
          <ul className={cn('grid gap-1', NOTA)}>
            <li>A nota vale com pelo menos 10 respostas e metade da turma.</li>
            <li>Turma: {professorLogado ? `os seus ${r.turma} alunos ativos` : `os ${r.turma} alunos ativos de ${primeiroNome}`}{abriu ? ` em ${abriu}` : ''}.</li>
            <li>Período de {periodoTexto(pesquisa.inicio, pesquisa.fim)}.</li>
          </ul>
        </Quadro>
      </div>

      {outras.length > 0 && (
        <Quadro id="nps-outras">
          <TituloDoQuadro id="nps-outras">Outras perguntas</TituloDoQuadro>
          <p className={NOTA}>Não entram no plano de carreira.</p>
          {r.valida ? (
            <ul className="mt-2">
              {outras.map((q) => {
                const res = r.perguntas[q.id];
                return (
                  <li key={q.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-border py-3 last:border-b-0 last:pb-0">
                    <span className="text-[15px] leading-5">{textoDaPergunta(q.texto, prof)}</span>
                    <span className="text-right tabular-nums"><b className="block text-[17px] font-semibold">{res?.media == null ? '–' : notaTexto(res.media)}</b><span className="text-[13px] text-muted-foreground">{res?.promotores ?? 0}% deram 9 ou 10</span></span>
                    <Barras p={item.totais?.porPergunta?.[q.id]} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={cn('mt-2', NOTA)}>Também ficam sem nota, porque a pesquisa não teve respostas suficientes.</p>
          )}
        </Quadro>
      )}

      {pode && (
        <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Quadro id="nps-quem" listaRef={respostasRef} className="scroll-mt-4">
            <TituloDoQuadro id="nps-quem" qtd={respostas.length}>Quem respondeu</TituloDoQuadro>
            {lendo ? <p className={cn('mt-2', NOTA)}>Carregando as respostas…</p>
              : respostas.length === 0 ? <p className={cn('mt-2', NOTA)}>Ninguém respondeu ainda.</p>
                : (
                  <Tabela legenda="Quem respondeu" minimo="min-w-[520px]" className="mt-1">
                    <thead>
                      <tr>
                        <th scope="col" className={TH}>Aluno</th>
                        {perguntas.map((q, i) => <th key={q.id} scope="col" className={cn(TH, 'text-center')} title={textoDaPergunta(q.texto, prof)}>{q.principal ? 'Principal' : `P${i + 1}`}</th>)}
                        {pesquisa.perguntaAcademia && <th scope="col" className={cn(TH, 'text-center')} title={pesquisa.perguntaAcademia}>Academia</th>}
                        <th scope="col" className={TH}>Comentário</th>
                      </tr>
                    </thead>
                    <tbody>
                      {respostasNaTela.map((resposta) => (
                        <tr key={resposta.id} className={LINHA_DA_TABELA}>
                          <td className={TD}><LeadLink leadId={resposta.leadId} className={cn(NOME, 'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center')}>{nomeCurto(resposta.nome)}</LeadLink></td>
                          {perguntas.map((q) => <td key={q.id} className={cn(TD, 'text-center')}><NotaNaTabela valor={resposta.notas?.[q.id]} /></td>)}
                          {pesquisa.perguntaAcademia && <td className={cn(TD, 'text-center')}><NotaNaTabela valor={resposta.notaAcademia} /></td>}
                          <td className={cn(TD, 'min-w-[180px]')}>{resposta.comentario || <span className="text-muted-foreground">Sem comentário</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </Tabela>
                )}
            {!lendo && <Paginas {...peRespostas} />}
          </Quadro>
          <Quadro id="nps-nao" listaRef={faltamRef} className="scroll-mt-4">
            <TituloDoQuadro id="nps-nao" qtd={naoResponderam.length}>Não responderam</TituloDoQuadro>
            {naoResponderam.length === 0 ? <p className={cn('mt-2', NOTA)}>Toda a turma respondeu.</p> : (
              <ul className="mt-1">
                {faltamNaTela.map((lead) => (
                  <li key={lead.id} className="flex items-center gap-2.5 border-b border-border py-2 text-[14px] last:border-b-0 pointer-coarse:min-h-11">
                    <Foto lead={lead} nome={lead.name} className="size-7" />
                    <LeadLink leadId={lead.id} className={cn('min-w-0 truncate', NOME)}>{nomeCurto(lead.name)}</LeadLink>
                    {!String(lead.cpfDigits || '').trim() && <Selo tom="aberto" className="ml-auto">Sem CPF</Selo>}
                  </li>
                ))}
              </ul>
            )}
            <Paginas {...peFaltam} />
          </Quadro>
        </div>
      )}

      <p className={NOTA}>
        {professorLogado
          ? 'Você vê só o resultado da turma. Os nomes, as notas de cada aluno e os comentários ficam com a gestão.'
          : `Só a gestão vê os nomes, as notas de cada aluno e os comentários. Na tela de ${primeiroNome}, esta aba mostra só os totais.`}
      </p>
    </div>
  );
}
