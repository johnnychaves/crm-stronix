import { useState } from 'react';
import { ArrowRight, Check, ExternalLink, Loader2, PlugZap } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useToast } from '../../contexts/ToastContext.jsx';
import { abrirStronizap, chamarLoja } from '../../hooks/useLoja.js';
import { GerenciarAssinatura } from './CancelarStronizap.jsx';
import {
  ENTRA_NO_STRONIZAP, ESTADO_DA_LOJA, diasDeTesteDe, estadoDaLoja, notaDoEstado, precoTexto, usuariosTexto,
} from '../../lib/loja.js';

// O botão do Stronizap na Loja, nos lugares da página (topo, chamada final e
// cartão da vitrine). O que ele faz depende da situação da academia
// (estadoDaLoja): testar, abrir, ligar de novo ou só avisar.

const TOM = {
  verde: 'bg-[#25D366] text-[#0B2E1A] hover:bg-[#20bd5b] shadow-[0_8px_20px_-8px_rgba(37,211,102,.7)]',
  claro: 'bg-white text-ink-900 hover:bg-white/90',
  azul: 'bg-brand-600 text-white hover:bg-brand-700 shadow-[0_6px_16px_-6px_rgba(43,89,255,.65)]',
};

const BOTAO = 'inline-flex items-center gap-2 rounded-xl font-semibold transition focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

export function StronizapAcao({ loja, tom = 'verde', grande = false, nota = true, notaClara = false, gerenciar = false }) {
  const toast = useToast();
  const estado = estadoDaLoja(loja.dados, { carregando: loja.carregando, erro: loja.erro });
  const [testarAberto, setTestarAberto] = useState(false);
  const [abrindo, setAbrindo] = useState(false);
  const [ligando, setLigando] = useState(false);
  const dias = diasDeTesteDe(loja.dados);
  const tamanho = grande ? 'h-12 px-6 text-[15px]' : 'h-11 px-5 text-[14px]';

  const abrir = async () => {
    if (abrindo) return;
    setAbrindo(true);
    try {
      await abrirStronizap();
    } catch (e) {
      toast.error(e.message);
      loja.recarregar();
    } finally {
      setAbrindo(false);
    }
  };

  const ligar = async () => {
    if (ligando) return;
    setLigando(true);
    try {
      const { conta } = await chamarLoja('loja-ligar');
      loja.comConta(conta, { conectado: true });
      toast.success('O Stronizap está ligado ao Stronilead de novo.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLigando(false);
    }
  };

  let botao = null;
  if (estado === ESTADO_DA_LOJA.TESTAR || estado === ESTADO_DA_LOJA.PEDIR_AO_GESTOR) {
    const pode = estado === ESTADO_DA_LOJA.TESTAR;
    botao = (
      <button
        type="button"
        className={cn(BOTAO, tamanho, TOM[tom])}
        aria-disabled={!pode || undefined}
        onClick={() => { if (pode) setTestarAberto(true); }}
      >
        Testar {dias} dias grátis <ArrowRight className="size-4" />
      </button>
    );
  } else if (ENTRA_NO_STRONIZAP.has(estado)) {
    botao = (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={cn(BOTAO, tamanho, TOM[tom])} aria-disabled={abrindo || undefined} onClick={abrir}>
          {abrindo ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
          {abrindo ? 'Abrindo…' : 'Abrir o Stronizap'}
        </button>
        {estado === ESTADO_DA_LOJA.DESLIGADA && loja.dados?.podeAtivar && (
          <button
            type="button"
            className={cn(BOTAO, tamanho, 'border border-border bg-card text-foreground hover:bg-muted/60')}
            aria-disabled={ligando || undefined}
            onClick={ligar}
          >
            {ligando ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
            Ligar ao Stronilead
          </button>
        )}
      </div>
    );
  } else if (estado === ESTADO_DA_LOJA.CARREGANDO) {
    botao = (
      <span className={cn(BOTAO, tamanho, TOM[tom], 'opacity-60')} aria-busy="true">
        <Loader2 className="size-4 animate-spin" /> Carregando…
      </span>
    );
  }

  const texto = nota ? notaDoEstado(estado, loja.dados) : null;
  return (
    <div className="flex flex-col items-start gap-2.5">
      {botao}
      {texto && (
        <p className={cn('text-[13px]', notaClara ? 'text-white/65' : 'text-muted-foreground')} role="status">{texto}</p>
      )}
      {gerenciar && <GerenciarAssinatura loja={loja} estado={estado} clara={notaClara} />}
      {testarAberto && (
        <TestarDialog
          loja={loja}
          onOpenChange={setTestarAberto}
          onAbrir={abrir}
          abrindo={abrindo}
        />
      )}
    </div>
  );
}

// Ativar o teste: diz o que vai acontecer antes de criar a conta. Depois de
// criar, oferece abrir o Stronizap, onde a primeira entrada é guiada.
function TestarDialog({ loja, onOpenChange, onAbrir, abrindo }) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);
  const [pronto, setPronto] = useState(false);
  const dias = diasDeTesteDe(loja.dados);
  const plano = loja.dados?.oferta?.plano;
  const preco = plano ? precoTexto(plano.precoMensalCentavos) : null;

  const ativar = async () => {
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const { conta } = await chamarLoja('loja-testar');
      loja.comConta(conta, { conectado: true });
      setPronto(true);
    } catch (e) {
      // A conta já existia (criada em outra aba, por exemplo): a tela se acerta.
      if (e.code === 'ja_existe') {
        loja.comConta(e.dados?.conta);
        onOpenChange(false);
        return;
      }
      setErro(e.message);
    } finally {
      setEnviando(false);
    }
  };

  const fechar = (aberto) => {
    // Durante a criação, a janela não fecha: a resposta muda a tela.
    if (!aberto && enviando) return;
    onOpenChange(aberto);
  };

  return (
    <Dialog open onOpenChange={fechar}>
      <DialogContent className="sm:max-w-[520px]">
        {pronto ? (
          <div className="flex flex-col gap-4">
            <span className="grid size-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Check className="size-5" />
            </span>
            <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Pronto. O Stronizap da sua academia está criado.</DialogTitle>
            <DialogDescription className="text-[14px] leading-relaxed text-muted-foreground">
              Ele já nasce ligado ao Stronilead. Na primeira entrada, um passo a passo mostra como conectar o WhatsApp pelo QR Code, chamar a equipe e deixar as mensagens automáticas prontas.
            </DialogDescription>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" autoFocus className={cn(BOTAO, 'h-11 px-5 text-[14px]', TOM.verde)} aria-disabled={abrindo || undefined} onClick={onAbrir}>
                {abrindo ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
                Abrir o Stronizap
              </button>
              <button type="button" className={cn(BOTAO, 'h-11 px-5 text-[14px] border border-border bg-card hover:bg-muted/60')} onClick={() => onOpenChange(false)}>
                Depois
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Testar o Stronizap por {dias} dias</DialogTitle>
            <DialogDescription className="sr-only">O que acontece quando você ativa o teste.</DialogDescription>
            <ul className="flex flex-col gap-2.5 text-[14px] leading-relaxed" inert={enviando || undefined}>
              <Item>A conta da sua academia é criada no Stronizap, já ligada ao Stronilead. Não tem chave para copiar nem nada para configurar.</Item>
              <Item>Você entra como administrador, com o mesmo e-mail do Stronilead, pelo botão "Abrir o Stronizap".</Item>
              <Item>
                São {dias} dias grátis, sem cartão.
                {preco && <> Depois, o plano {plano.nome} custa {preco} por mês{usuariosTexto(plano) ? ` ${usuariosTexto(plano)}` : ''}.</>}
              </Item>
              <Item>No fim do teste, o Stronizap entra sozinho na mensalidade do Stronilead, no mesmo boleto. Se não quiser continuar, cancele aqui na Loja antes do fim do teste e nada é cobrado.</Item>
            </ul>
            {erro && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{erro}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" autoFocus className={cn(BOTAO, 'h-11 px-5 text-[14px]', TOM.verde)} aria-disabled={enviando || undefined} onClick={ativar}>
                {enviando ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                {enviando ? 'Criando a conta…' : 'Ativar o teste'}
              </button>
              <button type="button" className={cn(BOTAO, 'h-11 px-5 text-[14px] border border-border bg-card hover:bg-muted/60')} aria-disabled={enviando || undefined} onClick={() => fechar(false)}>
                Agora não
              </button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Item({ children }) {
  return (
    <li className="flex gap-2.5">
      <Check className="mt-1 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      <span>{children}</span>
    </li>
  );
}
