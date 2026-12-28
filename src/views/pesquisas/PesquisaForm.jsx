import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { RadioGroup, RadioGroupItem } from '../../components/gestao/radio-group.jsx';
import { dayKeyOf } from '../../lib/operacional/month.js';
import {
  abreAPartirDe, fimPassou, MAX_PERGUNTAS, PERGUNTA_ACADEMIA, podeAbrir, problemaDaPesquisa, textoDaPergunta,
} from '../../lib/professor/pesquisas.js';
import { AREA, CAMPO } from '../crm/aparencia.js';
import { Dica, GavetaDoCrm, Pergunta, Rotulado } from '../crm/pecas.jsx';
import { Passos } from '../ficha/JanelaDaFicha.jsx';
import { diaTexto, periodoTexto } from '../professores/pesquisasTexto.js';

// A pesquisa em três passos, numa gaveta: nome e datas, perguntas, revisar e
// abrir. O rodapé diz o que falta e só deixa seguir com o passo certo. Salvar
// rascunho pede a pesquisa inteira certa: com a principal sugerida, isso já vale
// depois do primeiro passo.
const PASSOS = ['Nome e datas', 'Perguntas', 'Revisar e abrir'];
const CAMPOS_DO_PASSO = [['nome', 'inicio', 'fim'], null, null];
const NOMES = Object.fromEntries(PASSOS.map((n) => [n, n]));
const DATA = cn(CAMPO, 'dark:scheme-dark');

// O problema que trava o passo `passo` (0 a 2), ou null.
function problemaDoPasso(form, passo) {
  const p = problemaDaPesquisa(form);
  if (!p) return null;
  const campos = CAMPOS_DO_PASSO[0];
  if (passo === 0) return campos.includes(p.campo) ? p : null;
  return p;
}

export function PesquisaForm({ id, inicial, turmaHoje, semProfessorHoje = 0, hoje = dayKeyOf(new Date()), outraAberta, fraseDaAbertura, onSalvar, onAbrir, onExcluir, onVoltar }) {
  const [form, setForm] = useState(inicial);
  const [passo, setPasso] = useState(0);
  const [confirmar, setConfirmar] = useState(null); // 'abrir' | 'excluir'
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef(null);
  const ultimoDisparo = useRef(null);

  // O foco vai para o título do passo ao abrir o formulário e a cada troca.
  useEffect(() => { titulo.current?.focus(); }, [passo]);

  const mudar = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
  const mudarPergunta = (i, mudanca) => setForm((f) => ({ ...f, perguntas: f.perguntas.map((q, j) => (j === i ? { ...q, ...mudanca } : q)) }));
  const marcarPrincipal = (i) => setForm((f) => ({ ...f, perguntas: f.perguntas.map((q, j) => ({ ...q, principal: j === i })) }));
  const tirarPergunta = (i) => setForm((f) => {
    const perguntas = f.perguntas.filter((_, j) => j !== i);
    if (!perguntas.some((q) => q.principal) && perguntas[0]) perguntas[0] = { ...perguntas[0], principal: true };
    return { ...f, perguntas };
  });
  const novaPerguntaRef = useRef(false);
  const somarPergunta = () => {
    novaPerguntaRef.current = true;
    setForm((f) => ({ ...f, perguntas: [...f.perguntas, { texto: '', principal: false }] }));
  };
  const ultimaPergunta = useRef(null);
  useEffect(() => {
    if (!novaPerguntaRef.current) return;
    novaPerguntaRef.current = false;
    ultimaPergunta.current?.focus();
  }, [form.perguntas.length]);

  const travaPasso = problemaDoPasso(form, passo);
  const travaTudo = problemaDaPesquisa(form);
  const cedo = !travaTudo && !podeAbrir(form, hoje);
  const passou = !travaTudo && fimPassou(form, hoje);
  // Só o campo preenchido errado fica vermelho; o que falta, o rodapé diz.
  const invalido = (campo) => (travaPasso?.campo === campo && String(form[campo] ?? '').trim() !== '') || undefined;

  const executar = async (acao, disparo) => {
    if (ocupado) return;
    ultimoDisparo.current = disparo;
    setOcupado(true);
    try {
      await acao();
    } finally {
      setOcupado(false);
    }
  };
  const salvar = () => executar(() => onSalvar(form), 'salvar');
  const abrir = () => executar(() => onAbrir(form), 'abrir');
  const excluir = () => executar(() => onExcluir(), 'excluir');

  const principal = form.perguntas.find((q) => q.principal);
  const outras = form.perguntas.length - 1;

  const aviso = travaPasso?.texto ?? (passo === 2 && outraAberta ? `A pesquisa ${outraAberta.nome} está aberta. Encerre ela antes de abrir esta.`
    : passo === 2 && passou ? 'O fim desta pesquisa já passou. Volte ao primeiro passo e mude as datas.'
      : passo === 2 && cedo ? `Salve o rascunho e abra a partir de ${diaTexto(abreAPartirDe(form.inicio)).slice(0, 5)}, uma semana antes do início, para a turma ser a da época da pesquisa.` : '');

  return (
    <GavetaDoCrm
      titulo={id ? 'Editar pesquisa' : 'Nova pesquisa'} rascunho gravando={ocupado && !confirmar} onFechar={onVoltar} aoAbrir={() => titulo.current?.focus()}
      pe={(
        <>
          {id && <Button type="button" variant="ghost" size="lg" className="-ml-3 text-grave-texto hover:text-grave-texto" disabled={ocupado} onClick={() => setConfirmar('excluir')}>Excluir rascunho</Button>}
          <p role="status" className="min-w-0 flex-1 basis-full text-[14px] leading-5 text-atencao-texto empty:hidden">{aviso}</p>
          <span className="ml-auto flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="lg" disabled={Boolean(travaTudo) || ocupado} onClick={salvar}>{ocupado && ultimoDisparo.current === 'salvar' ? 'Salvando…' : 'Salvar rascunho'}</Button>
            {passo < 2
              ? <Button type="button" size="lg" disabled={Boolean(travaPasso) || ocupado} onClick={() => setPasso((p) => p + 1)}>Continuar</Button>
              : <Button type="button" size="lg" disabled={Boolean(travaTudo) || Boolean(outraAberta) || cedo || turmaHoje == null || ocupado} onClick={() => setConfirmar('abrir')}>Abrir pesquisa</Button>}
          </span>
        </>
      )}
    >
      <Passos passos={PASSOS} atual={PASSOS[passo]} nomes={NOMES} valores={{}} onIr={(p) => { if (!ocupado) setPasso(PASSOS.indexOf(p)); }} />
      <h3 ref={titulo} tabIndex={-1} className="-mb-3 text-[18px] leading-6 font-semibold outline-none">{PASSOS[passo]}</h3>

      {passo === 0 && (
        <>
          <Rotulado rotulo="Nome" htmlFor="pesq-nome"><Input id="pesq-nome" className={CAMPO} value={form.nome} placeholder="Junho de 2027" aria-invalid={invalido('nome')} onChange={(e) => mudar('nome', e.target.value)} /></Rotulado>
          <div className="grid gap-3 sm:grid-cols-2">
            <Rotulado rotulo="Começa em" htmlFor="pesq-inicio"><Input id="pesq-inicio" type="date" className={DATA} value={form.inicio} aria-invalid={invalido('inicio')} onChange={(e) => mudar('inicio', e.target.value)} /></Rotulado>
            <Rotulado rotulo="Termina em" htmlFor="pesq-fim"><Input id="pesq-fim" type="date" className={DATA} value={form.fim} min={form.inicio || undefined} aria-invalid={invalido('fim')} onChange={(e) => mudar('fim', e.target.value)} /></Rotulado>
          </div>
        </>
      )}

      {passo === 1 && (
        <>
          <RadioGroup value={String(form.perguntas.findIndex((q) => q.principal))} onValueChange={(i) => marcarPrincipal(Number(i))} aria-label="Perguntas e qual é a principal" className="gap-5">
            {form.perguntas.map((q, i) => (
              <div key={i}>
                <textarea
                  ref={i === form.perguntas.length - 1 ? ultimaPergunta : undefined} rows={2} aria-label={`Pergunta ${i + 1}`} placeholder="De 0 a 10, ..." value={q.texto}
                  onChange={(e) => mudarPergunta(i, { texto: e.target.value })} className={cn(AREA, 'resize-y')}
                />
                <div className="mt-1 flex min-h-9 items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-[14px]"><RadioGroupItem value={String(i)} />{q.principal ? 'É a principal' : 'Tornar a principal'}</label>
                  {form.perguntas.length > 1 && <Button type="button" variant="ghost" size="icon-lg" className="text-muted-foreground" aria-label={`Tirar a pergunta ${i + 1}`} onClick={() => tirarPergunta(i)}><Trash2 /></Button>}
                </div>
              </div>
            ))}
          </RadioGroup>
          <div className="flex items-center gap-1">
            <Button type="button" variant="secondary" size="lg" onClick={somarPergunta} disabled={form.perguntas.length >= MAX_PERGUNTAS}><Plus data-icon="inline-start" aria-hidden="true" />Adicionar pergunta</Button>
            <Dica sobre="perguntas">De 1 a 5 perguntas, todas de 0 a 10. Só a principal conta no plano de carreira. O [professor] vira o nome de quem dá a aula, como em “do professor Bruno” ou “da professora Ana”.</Dica>
          </div>
          <div className="rounded-2xl bg-muted px-4 py-3 text-[14px] leading-5">
            <p className="flex items-center gap-0.5 text-muted-foreground">Por último, a nota da academia<Dica sobre="nota da academia">Toda pesquisa termina com ela. A nota fica com a academia e não entra na avaliação de nenhum professor.</Dica></p>
            <p className="mt-0.5 text-[15px]">{PERGUNTA_ACADEMIA}</p>
          </div>
        </>
      )}

      {passo === 2 && (
        <dl className="text-[15px] leading-[22px]">
          {[
            ['Nome', form.nome], ['Período', periodoTexto(form.inicio, form.fim)],
            ['Turma ao abrir', turmaHoje == null ? 'Contando os alunos…' : `${turmaHoje} ${turmaHoje === 1 ? 'aluno' : 'alunos'} da carteira dos professores, hoje${semProfessorHoje > 0 ? `, e mais ${semProfessorHoje} sem professor, que avaliam só a academia pelo app` : ''}`],
            ['Principal', textoDaPergunta(principal?.texto, null)], ['Outras', outras === 0 ? 'nenhuma' : outras === 1 ? '1 pergunta' : `${outras} perguntas`], ['Academia', PERGUNTA_ACADEMIA],
          ].map(([nome, valor]) => <div key={nome} className="border-b border-border py-2.5 last:border-b-0 sm:grid sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-4"><dt className="text-muted-foreground">{nome}</dt><dd>{valor}</dd></div>)}
        </dl>
      )}

      <Pergunta
        aberta={Boolean(confirmar)} grave={confirmar === 'excluir'} gravando={ocupado} voltar="Voltar" onFechar={() => setConfirmar(null)}
        titulo={confirmar === 'excluir' ? 'Excluir este rascunho?' : 'Abrir a pesquisa agora?'}
        frase={confirmar === 'excluir' ? 'O rascunho sai da lista de pesquisas. Nenhum aluno respondeu a ele.' : fraseDaAbertura}
        botao={confirmar === 'excluir' ? 'Excluir' : 'Abrir'} fazendo={confirmar === 'excluir' ? 'Excluindo…' : 'Abrindo…'} onConfirmar={confirmar === 'excluir' ? excluir : abrir}
      />
    </GavetaDoCrm>
  );
}
