import { useId, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../components/gestao/tabs.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { problemaDaTrilha } from '../../../lib/carreira/validacao.js';
import { com, metasEmBranco, MOTIVO_DO_ARQUIVAR, MOTIVO_DO_ARQUIVAR_COM_MUDANCA, mudou, totalDePessoas } from '../../../lib/carreira/rascunho.js';
import { FOCO, TITULO } from '../../configuracoes/estilos.js';
import { maiuscula, paraQuemTexto, pessoasTexto, quandoTexto } from './carreiraTexto.js';
import { TrilhaGrade } from './TrilhaGrade.jsx';
import { TrilhaPessoas } from './TrilhaPessoas.jsx';
import { TrilhaRegras } from './TrilhaRegras.jsx';

const ABA = 'flex-none rounded-full px-3.5 text-[14px]';

// A trilha aberta: o cabeçalho com o nome editável, as
// etiquetas e o Arquivar, as duas abas e a barra de salvar presa embaixo. O
// rascunho é da trilha, e não da aba: trocar de aba (o `aba` vem do endereço)
// não perde o que foi digitado. As duas abas ficam montadas (forceMount com
// hidden, como a aba Cadastro da ficha), para o texto que não é número ("4o")
// continuar no campo e o aviso da barra apontar para ele. `gravada` é a trilha como está no banco (null
// na trilha nova), e `pessoas` conta quem está em cada nível dela. Quem grava é
// o `onSalvar`, que devolve a promessa do salvarTrilha.
// `equipe` (o pessoasDaTrilha da gravada), `onGravarPessoa` e `onTirarPessoa`
// são da aba Pessoas, que só existe com a trilha salva.
export function TrilhaEditor({ inicial, gravada, outras, pessoas, aba, onAba, voltarHref, modalities, onSalvar, onArquivar, onDescartarNova, equipe = null, podeMudarPessoa, onGravarPessoa, onTirarPessoa }) {
  const toast = useToast();
  const motivoId = useId();
  const [rascunho, setRascunho] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const nova = !gravada;
  const total = totalDePessoas(pessoas);
  const problema = problemaDaTrilha(rascunho, { gravada, outras, pessoasPorNivel: pessoas });
  const temMudanca = mudou(rascunho, gravada);
  const brancas = metasEmBranco(rascunho);
  const arquivarTravado = total > 0 ? MOTIVO_DO_ARQUIVAR : temMudanca ? MOTIVO_DO_ARQUIVAR_COM_MUDANCA : null;

  let status = 'Nenhuma mudança ainda.';
  if (problema) status = problema.texto;
  else if (brancas > 0) status = `${brancas} ${brancas === 1 ? 'meta em branco' : 'metas em branco'}. A trilha salva assim.`;
  else if (temMudanca) status = 'Tudo certo para salvar.';

  async function salvar() {
    setSalvando(true);
    try {
      await onSalvar(rascunho);
      toast.success('Trilha salva.');
    } catch (err) {
      console.error('salvar trilha', err);
      toast.error(err?.paraTela ? err.message : 'Não deu para salvar a trilha. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Tabs value={aba} onValueChange={onAba} className="gap-6">
      <header>
        <AppLink to={voltarHref} className={cn('-ml-2 inline-flex h-9 items-center gap-1 rounded-full px-2 text-[15px] text-muted-foreground hover:text-foreground pointer-coarse:h-11', FOCO)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
          Plano de carreira
        </AppLink>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="sr-only">{rascunho.nome || 'Trilha nova'}</h1>
            <input
              value={rascunho.nome}
              onChange={(e) => setRascunho((t) => com(t, { nome: e.target.value }))}
              placeholder="Nome da trilha"
              aria-label="Nome da trilha"
              autoFocus={nova}
              className={cn(TITULO, '-mx-2 w-[calc(100%+1rem)] text-[34px] max-sm:text-[28px] rounded-2xl bg-transparent px-2 placeholder:text-muted-foreground/60 hover:bg-muted', FOCO)}
            />
            <p className="mt-1 text-[16px] text-muted-foreground">
              {`${paraQuemTexto(rascunho)}. ${maiuscula(pessoasTexto(total))} nesta trilha. ${quandoTexto(rascunho)}.`}
            </p>
          </div>
          {!nova && (
            <>
              <Button
                variant="ghost"
                size="lg"
                className="text-muted-foreground aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                aria-disabled={arquivarTravado ? 'true' : undefined}
                aria-describedby={arquivarTravado ? motivoId : undefined}
                title={arquivarTravado ?? undefined}
                onClick={() => (arquivarTravado ? toast.warning(arquivarTravado) : onArquivar())}
              >
                Arquivar trilha
              </Button>
              {arquivarTravado && <span id={motivoId} className="sr-only">{arquivarTravado}</span>}
            </>
          )}
        </div>
        <TabsList aria-label="Partes da trilha" className="mt-5 max-w-full justify-start overflow-x-auto overflow-y-hidden rounded-full overscroll-x-contain p-[3px] group-data-[orientation=horizontal]/tabs:h-[38px] pointer-coarse:group-data-[orientation=horizontal]/tabs:h-[50px]">
          <TabsTrigger value="metas" className={ABA}>Níveis e metas</TabsTrigger>
          <TabsTrigger value="regras" className={ABA}>Regras da trilha</TabsTrigger>
          {!nova && equipe && <TabsTrigger value="pessoas" className={ABA}>Pessoas</TabsTrigger>}
        </TabsList>
      </header>

      <TabsContent value="metas" forceMount hidden={aba !== 'metas'} tabIndex={-1}>
        <TrilhaGrade trilha={rascunho} pessoas={pessoas} onMudar={setRascunho} onRegras={() => onAba('regras')} avisar={(m) => toast.warning(m)} />
      </TabsContent>
      <TabsContent value="regras" forceMount hidden={aba !== 'regras'} tabIndex={-1}>
        <TrilhaRegras
          trilha={rascunho}
          onMudar={setRascunho}
          totalDePessoas={total}
          modalities={modalities}
        />
      </TabsContent>
      {!nova && equipe && (
        <TabsContent value="pessoas" tabIndex={-1}>
          <TrilhaPessoas trilha={gravada} trilhas={[gravada, ...(outras || [])]} equipe={equipe} podeMudar={podeMudarPessoa} onGravar={onGravarPessoa} onTirar={onTirarPessoa} />
        </TabsContent>
      )}

      {/* Na aba Pessoas cada mudança grava na hora: a barra só fica com rascunho mudado. */}
      <div className={cn('sticky -bottom-4 z-10 -mx-3 md:-bottom-8 flex flex-wrap items-center gap-2.5 border-t border-border bg-background px-3 py-3', aba === 'pessoas' && !temMudanca && 'hidden')}>
        <span role="status" className={cn('mr-auto text-[14px]', problema ? 'font-medium text-grave-texto' : 'text-muted-foreground')}>
          {status}
        </span>
        <Button variant="ghost" size="lg" onClick={() => (nova ? onDescartarNova() : setRascunho(gravada))} disabled={salvando || (!nova && !temMudanca)}>
          Descartar
        </Button>
        <Button size="lg" onClick={salvar} disabled={salvando || Boolean(problema) || !temMudanca}>
          {salvando ? 'Salvando…' : 'Salvar trilha'}
        </Button>
      </div>
    </Tabs>
  );
}
