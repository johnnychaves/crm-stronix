import { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useLatestRef } from '../../hooks/useLatestRef.js';
import { npsLinkDe } from '../../lib/npsLink.js';
import { abrirPesquisa, encerrarPesquisa, excluirRascunho, gerarLinksQueFaltam, salvarRascunho } from '../../lib/npsWrites.js';
import { origemDosLinks } from '../../lib/produto.js';
import { abreAPartirDe, estadoDaPesquisa, fimPassou, notaDaAcademia, novaPesquisa, perguntasDoRascunho, pesquisaEmCurso, podeAbrir, progressoDaTurma, respostasDaPesquisa } from '../../lib/professor/pesquisas.js';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Pergunta, Quadro } from '../crm/pecas.jsx';
import { NOTA } from '../financeiro/aparencia.js';
import { Foto, Vazio } from '../financeiro/pecas.jsx';
import { sinal } from '../professores/npsTexto.js';
import { diaTexto, periodoTexto, prazoTexto } from '../professores/pesquisasTexto.js';
import { RespostasGaveta } from './NotaDaAcademia.jsx';
import { PesquisaForm } from './PesquisaForm.jsx';

// A aba Todas as pesquisas: a que está aberta, com o andamento de cada
// professor, e a lista de todas, onde o rascunho se edita e se abre. A nova e a
// edição abrem numa gaveta de três passos.
const listaDeNomes = (nomes) => (nomes.length < 2 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`);
const somaDe = (obj) => Object.values(obj || {}).reduce((a, n) => a + (Number(n) || 0), 0);
const doForm = (p) => ({ nome: p.nome || '', inicio: p.inicio || '', fim: p.fim || '', perguntas: perguntasDoRascunho(p.perguntas).map((q) => ({ texto: q.texto || '', principal: Boolean(q.principal) })) });
const daTurma = (n) => `A turma de cada professor fica gravada com os alunos de hoje (${n} ${n === 1 ? 'aluno' : 'alunos'}), e as perguntas não mudam mais. Quem ainda não tem link de NPS ganha um agora. Só uma pesquisa fica aberta por vez.`;

function LinhaDoProfessor({ prof, turma, respostas, onCopiar }) {
  const p = progressoDaTurma(turma, respostas);
  const nome = prof?.nome || 'Professor removido';
  return (
    <li className="flex min-h-[60px] items-center gap-3 border-b border-border py-2">
      <Foto lead={prof} nome={nome} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-3 text-[15px] leading-5">
          <b className="min-w-0 truncate font-medium">{nome}</b>
          <span className={cn('shrink-0 text-[13px] font-medium', p.vale ? 'text-tranquilo-texto' : 'text-atencao-texto')}>{p.vale ? 'Já vale' : p.nuncaVale ? 'Turma com menos de 10' : `Faltam ${p.faltam} ${p.faltam === 1 ? 'resposta' : 'respostas'}`}</span>
        </p>
        <div aria-hidden="true" className="relative mt-1.5 h-1.5 rounded-full bg-foreground/[.08]">
          <i className={cn('block h-full rounded-full', p.vale ? 'bg-tranquilo' : 'bg-marca')} style={{ width: `${Math.min(100, p.pct)}%` }} />
          <em className="absolute -inset-y-[3px] left-1/2 w-0.5 rounded-[1px] bg-foreground/35" />
        </div>
        <p className="mt-1 text-[13px] leading-[18px] text-muted-foreground tabular-nums">{respostas} de {turma} alunos responderam ({p.pct}%)</p>
      </div>
      {prof?.npsCode && onCopiar && <Button type="button" variant="ghost" size="icon-lg" className="text-muted-foreground" title="Copiar link" aria-label={`Copiar link de ${nome}`} onClick={() => onCopiar(prof)}><Link2 /></Button>}
    </li>
  );
}

// Professor da turma sem link: os alunos dele não têm onde responder. A
// abertura já gera os links; o aviso cobre a pesquisa aberta antes disso.
function SemLink({ profs, onGerar, onGerou }) {
  const [ocupado, setOcupado] = useState(false);
  const um = profs.length === 1;
  const gerar = async () => {
    setOcupado(true);
    try {
      if (await onGerar(profs.map((p) => p.id))) onGerou();
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div data-assunto="atencao" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-tinta px-4 py-3">
      <p className="min-w-0 flex-1 basis-[260px] text-[14px] leading-5">
        <b className="font-semibold text-assunto-texto">{listaDeNomes(profs.map((p) => String(p.nome || '').trim().split(/\s+/)[0]))} {um ? 'ainda está' : 'ainda estão'} sem o link da pesquisa.</b> Sem o link, os alunos não têm onde responder.
      </p>
      <Button type="button" variant="outline" disabled={ocupado} onClick={gerar}>{ocupado ? 'Gerando…' : um ? 'Gerar o link' : 'Gerar os links'}</Button>
    </div>
  );
}

function Destaque({ pesquisa, totais, totaisPorId, profsPorId, hoje, onEncerrar, onGerarLinks, onCopiarLink, onVerRespostas }) {
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef(null);
  if (!pesquisa) {
    return (
      <Quadro aria-labelledby="pesq-destaque" className="px-5 py-4">
        <h2 id="pesq-destaque" tabIndex={-1} className={cn(TITULO_DO_BLOCO, 'outline-none')}>Nenhuma pesquisa aberta</h2>
        <p className={NOTA}>Só uma pesquisa fica aberta por vez.</p>
      </Quadro>
    );
  }
  const linhas = Object.entries(pesquisa.turmas || {})
    .map(([id, turma]) => ({ id, prof: profsPorId.get(id), turma: Number(turma) || 0, respostas: Number(totaisPorId.get(`${pesquisa.id}_${id}`)?.respostas) || 0 }))
    .sort((a, b) => String(a.prof?.nome || '').localeCompare(String(b.prof?.nome || ''), 'pt-BR'));
  const semLink = linhas.filter((l) => l.prof && !l.prof.npsCode).map((l) => l.prof);
  const { respostas: respondidas, turma: turmaTotal } = respostasDaPesquisa(pesquisa, totais);
  const daAcademia = notaDaAcademia(pesquisa, totais);
  const encerrar = async () => {
    setOcupado(true);
    try {
      await onEncerrar(pesquisa);
      setConfirmar(false);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Quadro aria-labelledby="pesq-destaque" className="px-5 pt-5 pb-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h2 ref={titulo} tabIndex={-1} id="pesq-destaque" className={cn(TITULO_DO_BLOCO, 'outline-none')}>{pesquisa.nome} <span className="ml-1 text-[14px] font-medium text-tranquilo-texto">Aberta</span></h2>
          <p className={NOTA}>De {periodoTexto(pesquisa.inicio, pesquisa.fim)}, {prazoTexto(pesquisa, hoje)}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {daAcademia && <Button type="button" variant="outline" size="lg" onClick={() => onVerRespostas(pesquisa)}>Ver respostas</Button>}
          <Button type="button" variant="outline" size="lg" onClick={() => setConfirmar(true)}>Encerrar agora</Button>
        </div>
      </div>
      <p className="mt-3 flex items-baseline gap-2"><b className="text-[34px] leading-10 font-bold tracking-tight tabular-nums">{respondidas}</b> <span className="text-[15px] text-muted-foreground tabular-nums">de {turmaTotal} alunos já responderam</span></p>
      {semLink.length > 0 && <SemLink profs={semLink} onGerar={onGerarLinks} onGerou={() => titulo.current?.focus()} />}
      <ul className="mt-3 grid gap-x-10 border-t border-border @3xl:grid-cols-2">{linhas.map((l) => <LinhaDoProfessor key={l.id} prof={l.prof} turma={l.turma} respostas={l.respostas} onCopiar={onCopiarLink} />)}</ul>
      <Pergunta
        aberta={confirmar} grave titulo="Encerrar a pesquisa antes do fim?" frase="Os alunos param de conseguir responder agora. As respostas que já chegaram continuam valendo."
        botao="Encerrar" fazendo="Encerrando…" voltar="Voltar" gravando={ocupado} onConfirmar={encerrar} onFechar={() => setConfirmar(false)}
      />
    </Quadro>
  );
}

const SITUACAO = { aberta: ['Aberta', 'text-tranquilo-texto'], rascunho: ['Rascunho', 'text-atencao-texto'], encerrada: ['Encerrada', 'text-muted-foreground'] };

function LinhaDaPesquisa({ p, estado, totais, motivo, onEditar, onAbrir, onVerRespostas }) {
  const { respostas, turma } = respostasDaPesquisa(p, totais);
  const daAcademia = estado === 'rascunho' ? null : notaDaAcademia(p, totais);
  const [nome, cor] = SITUACAO[estado];
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-border py-3 last:border-b-0">
      <div className="min-w-[180px] flex-1">
        <p className="text-[15px] leading-5 font-semibold">{p.nome} <span className={cn('ml-1 text-[13px] font-medium', cor)}>{nome}</span></p>
        <p className={cn(NOTA, 'tabular-nums')}>{periodoTexto(p.inicio, p.fim)}{estado === 'rascunho' ? motivo && `. ${motivo}` : `, ${respostas} de ${turma} responderam`}</p>
      </div>
      {daAcademia?.nps != null && <p className="text-[14px] text-muted-foreground tabular-nums">NPS <b className="text-[17px] font-semibold text-foreground">{sinal(daAcademia.nps)}</b></p>}
      <div className="flex gap-2">
        {estado === 'rascunho' && <Button type="button" variant="secondary" size="lg" onClick={() => onEditar(p)}>Editar<span className="sr-only"> {p.nome}</span></Button>}
        {estado === 'rascunho' && <Button type="button" size="lg" disabled={Boolean(motivo)} onClick={() => onAbrir(p)}>Abrir pesquisa</Button>}
        {estado !== 'rascunho' && respostas > 0 && <Button type="button" variant="secondary" size="lg" onClick={() => onVerRespostas(p)}>Ver respostas<span className="sr-only"> de {p.nome}</span></Button>}
      </div>
    </li>
  );
}

export function TodasAsPesquisas({ db, appUser, tenantId, pesquisas, totais, professores, turmasHoje, semProfessorHoje = 0, turmasDoMomento, hoje, agora, listenersActive = true }) {
  const toast = useToast();
  const [editando, setEditando] = useState(null); // { id, form }
  const [verRespostas, setVerRespostas] = useState(null);
  const [paraAbrir, setParaAbrir] = useState(null);
  const [abrindo, setAbrindo] = useState(false);
  const novaRef = useRef(null);
  const voltouRef = useRef(false);

  const profsPorId = useMemo(() => new Map((professores || []).map((p) => [p.id, p])), [professores]);
  const totaisPorId = useMemo(() => new Map((totais || []).map((t) => [`${t.pesquisaId}_${t.professorId}`, t])), [totais]);
  const ordenadas = useMemo(() => [...(pesquisas || [])].sort((a, b) => String(b.inicio).localeCompare(String(a.inicio))), [pesquisas]);
  const emCurso = pesquisaEmCurso(pesquisas, hoje);
  const turmaHoje = turmasHoje ? somaDe(turmasHoje) : null;

  // Na volta do formulário, o foco vai para o "Nova pesquisa".
  useEffect(() => {
    if (editando || !voltouRef.current) return;
    voltouRef.current = false;
    novaRef.current?.focus();
  }, [editando]);
  const voltar = () => { voltouRef.current = true; setEditando(null); };

  // Depois de encerrar ou de abrir pela lista, o botão clicado some: o foco vai
  // para o título do destaque, que existe com e sem pesquisa aberta. Abrir é
  // transação, e a lista só muda quando o servidor responde: o foco espera o
  // destaque mostrar a pesquisa esperada (null é nenhuma aberta), senão o
  // título trocado logo depois o derrubaria.
  const emCursoId = emCurso?.id ?? null;
  const emCursoRef = useLatestRef(emCursoId);
  const focoPendente = useRef(undefined);
  const focar = () => requestAnimationFrame(() => document.getElementById('pesq-destaque')?.focus());
  useEffect(() => {
    if (focoPendente.current === undefined || focoPendente.current !== emCursoId) return;
    focoPendente.current = undefined;
    focar();
  }, [emCursoId]);
  const focarDestaque = (esperado) => {
    if (emCursoRef.current === esperado) focar();
    else focoPendente.current = esperado;
  };
  const falhou = (e, texto) => {
    console.error('pesquisas', e);
    toast.error(e?.paraTela ? e.message : texto);
  };
  const encerrar = async (p) => {
    try {
      await encerrarPesquisa(db, p.id);
      toast.success('Pesquisa encerrada.');
      focarDestaque(null);
    } catch (e) { falhou(e, 'Não deu para encerrar a pesquisa. Tente de novo.'); }
  };
  // A turma sai do instante do clique: a tela pode ter ficado aberta por dias.
  const abrir = async (id) => {
    const noClique = turmasDoMomento ? new Date() : agora;
    const doClique = turmasDoMomento ? turmasDoMomento(noClique) : { turmas: turmasHoje, semProfessor: semProfessorHoje };
    await abrirPesquisa(db, id, { ...doClique, conhecidas: pesquisas, agora: noClique });
    toast.success('Pesquisa aberta.');
  };
  const gerarLinks = async (ids) => {
    try {
      const n = await gerarLinksQueFaltam(db, ids);
      toast.success(n === 1 ? 'Link gerado. Ele fica no perfil do professor.' : 'Links gerados. Eles ficam no perfil de cada professor.');
      return true;
    } catch (e) {
      falhou(e, 'Não deu para gerar os links. Tente de novo.');
      return false;
    }
  };
  // Quem não tem acesso de professor recebe o link do gestor.
  const copiarLink = async (prof) => {
    const primeiro = String(prof.nome || '').trim().split(/\s+/)[0];
    try {
      await navigator.clipboard.writeText(npsLinkDe(origemDosLinks(appUser?.tenantModules, window.location.origin), tenantId, prof.npsCode));
      toast.success(`Link de ${primeiro} copiado.`);
    } catch {
      toast.error('Não deu para copiar. Abra o perfil do professor e copie de lá.');
    }
  };
  const abrirDaLista = async (p) => {
    try { await abrir(p.id); focarDestaque(p.id); } catch (e) { falhou(e, 'Não deu para abrir a pesquisa. Tente de novo.'); }
  };

  // Por que um rascunho ainda não abre, ou null.
  const motivoDe = (p) => (emCurso ? `Só abre depois que a ${emCurso.nome} encerrar.`
    : fimPassou(p, hoje) ? 'O fim desta pesquisa já passou. Edite as datas para abrir.'
      : !podeAbrir(p, hoje) ? `Abre a partir de ${diaTexto(abreAPartirDe(p.inicio)).slice(0, 5)}, uma semana antes do início, para a turma ser a da época da pesquisa.`
        : turmaHoje == null ? 'Contando os alunos de cada professor…' : null);
  const confirmarAbertura = async () => {
    setAbrindo(true);
    try {
      await abrirDaLista(paraAbrir);
      setParaAbrir(null);
    } finally {
      setAbrindo(false);
    }
  };
  const editar = (p) => setEditando({ id: p.id, form: doForm(p) });
  const demais = ordenadas.filter((p) => p.id !== emCurso?.id);

  return (
    <>
      <Destaque pesquisa={emCurso} totais={totais} totaisPorId={totaisPorId} profsPorId={profsPorId} hoje={hoje} onEncerrar={encerrar} onGerarLinks={gerarLinks} onCopiarLink={tenantId ? copiarLink : null} onVerRespostas={setVerRespostas} />
      <section aria-label="Todas as pesquisas">
        <div className="flex min-h-10 items-center justify-between gap-4">
          <h2 className={TITULO_DO_BLOCO}>{emCurso ? 'As outras' : 'Pesquisas'}</h2>
          <Button ref={novaRef} type="button" size="lg" onClick={() => setEditando({ id: null, form: novaPesquisa() })}><Plus data-icon="inline-start" aria-hidden="true" />Nova pesquisa</Button>
        </div>
        {demais.length === 0 ? <div className="mt-3"><Vazio>{emCurso ? 'Nenhuma outra pesquisa.' : 'Nenhuma pesquisa criada ainda. Crie uma e abra quando quiser que os alunos respondam.'}</Vazio></div> : (
          <ul className="mt-1">
            {demais.map((p) => <LinhaDaPesquisa key={p.id} p={p} estado={estadoDaPesquisa(p, hoje)} totais={totais} motivo={motivoDe(p)} onEditar={editar} onAbrir={setParaAbrir} onVerRespostas={setVerRespostas} />)}
          </ul>
        )}
      </section>
      <Pergunta aberta={Boolean(paraAbrir)} titulo="Abrir a pesquisa agora?" frase={daTurma(turmaHoje ?? 0)} botao="Abrir" fazendo="Abrindo…" voltar="Voltar" gravando={abrindo} onConfirmar={confirmarAbertura} onFechar={() => setParaAbrir(null)} />
      <RespostasGaveta db={db} pesquisa={verRespostas} totais={totais} profsPorId={profsPorId} listenersActive={listenersActive} onClose={() => setVerRespostas(null)} />
      {editando && (
        <PesquisaForm
          id={editando.id} inicial={editando.form} turmaHoje={turmaHoje} semProfessorHoje={semProfessorHoje} hoje={hoje} fraseDaAbertura={daTurma(turmaHoje ?? 0)}
          outraAberta={emCurso && emCurso.id !== editando.id ? emCurso : null} onVoltar={voltar}
          onSalvar={async (form) => {
            try {
              await salvarRascunho(db, editando.id, form, appUser?.id ?? null);
              toast.success('Rascunho salvo.');
              voltar();
            } catch (e) { falhou(e, 'Não deu para salvar o rascunho. Tente de novo.'); }
          }}
          onAbrir={async (form) => {
            try {
              const id = await salvarRascunho(db, editando.id, form, appUser?.id ?? null);
              setEditando((ed) => (ed ? { ...ed, id } : ed));
              await abrir(id);
              voltar();
            } catch (e) { falhou(e, 'Não deu para abrir a pesquisa. Tente de novo.'); }
          }}
          onExcluir={async () => {
            try {
              await excluirRascunho(db, editando.id);
              toast.success('Rascunho excluído.');
              voltar();
            } catch (e) { falhou(e, 'Não deu para excluir o rascunho. Tente de novo.'); }
          }}
        />
      )}
    </>
  );
}
