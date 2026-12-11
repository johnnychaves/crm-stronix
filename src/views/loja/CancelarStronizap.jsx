import { useEffect, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { useToast } from '../../contexts/ToastContext.jsx';
import { chamarLoja } from '../../hooks/useLoja.js';
import {
  DETALHES_MAX, MOTIVOS_DO_CANCELAMENTO, diaTexto, noBoleto, podeCancelarNaLoja, podeDesfazerNaLoja, textoDaPrevia,
} from '../../lib/loja.js';

// Cancelar e desfazer o cancelamento do Stronizap pela Loja (Johnny,
// 11/12/2026: "Cancelar direto pela Loja"). Só o gestor vê. As regras são as
// do Plano e pagamento do Stronizap: o servidor de lá decide até quando vai o
// acesso, e a janela mostra isso antes de confirmar. A conta da Loja é paga no
// boleto do Stronilead: aí quem decide o último dia é o Stronilead, e o
// cancelamento tira o Stronizap da mensalidade.

const BOTAO = 'inline-flex items-center gap-2 rounded-xl font-semibold transition focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

function resultadoTexto(resultado) {
  if (resultado?.tipo === 'boleto') {
    const ate = diaTexto(resultado.ultimoDia);
    if (resultado.noTeste) return ate ? `Teste cancelado. Nada será cobrado, e o Stronizap funciona até ${ate}.` : 'Teste cancelado. Nada será cobrado.';
    return ate ? `Stronizap cancelado. Ele funciona até ${ate} e sai da mensalidade do Stronilead.` : 'Stronizap cancelado.';
  }
  if (resultado?.tipo === 'desfazer_ativacao') return 'Assinatura desfeita. Nada foi cobrado.';
  if (resultado?.tipo === 'atrasada') return 'Assinatura cancelada. O acesso ao Stronizap acabou.';
  const ate = diaTexto(resultado?.ultimoDia);
  return ate ? `Assinatura cancelada. O Stronizap funciona até ${ate}.` : 'Assinatura cancelada.';
}

export function GerenciarAssinatura({ loja, estado, clara = false }) {
  const toast = useToast();
  const [aberto, setAberto] = useState(false);
  const [desfazendo, setDesfazendo] = useState(false);
  const link = cn(
    'text-[13px] font-medium underline underline-offset-4 transition focus-visible:anel-foco rounded-sm',
    clara ? 'text-white/70 hover:text-white' : 'text-muted-foreground hover:text-foreground',
  );

  const desfazer = async () => {
    if (desfazendo) return;
    setDesfazendo(true);
    try {
      const { conta } = await chamarLoja('loja-desfazer-cancelamento');
      loja.comConta(conta);
      toast.success('Pronto. O Stronizap continua.');
    } catch (e) {
      toast.error(e.message);
      loja.recarregar();
    } finally {
      setDesfazendo(false);
    }
  };

  if (podeDesfazerNaLoja(estado, loja.dados)) {
    return (
      <button type="button" className={cn(link, 'inline-flex items-center gap-1.5')} aria-disabled={desfazendo || undefined} onClick={desfazer}>
        {desfazendo ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
        {desfazendo ? 'Desfazendo…' : 'Desfazer o cancelamento'}
      </button>
    );
  }
  if (!podeCancelarNaLoja(estado, loja.dados)) return null;
  return (
    <>
      <button type="button" className={link} onClick={() => setAberto(true)}>{rotuloDoCancelar(loja.dados)}</button>
      {aberto && <CancelarDialog loja={loja} onOpenChange={setAberto} />}
    </>
  );
}

const rotuloDoCancelar = (dados) => (noBoleto(dados) ? 'Cancelar o Stronizap' : 'Cancelar a assinatura');

function CancelarDialog({ loja, onOpenChange }) {
  const toast = useToast();
  const [previa, setPrevia] = useState({ carregando: true, dados: null, erro: null });
  const [motivo, setMotivo] = useState('');
  const [detalhes, setDetalhes] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState(null);

  useEffect(() => {
    let vivo = true;
    chamarLoja('loja-cancelamento')
      .then((dados) => { if (vivo) setPrevia({ carregando: false, dados, erro: null }); })
      .catch((e) => { if (vivo) setPrevia({ carregando: false, dados: null, erro: e.message }); });
    return () => { vivo = false; };
  }, []);

  const textoPrevia = textoDaPrevia(previa.dados?.previa);
  const semAssinatura = previa.dados && !previa.dados.assinante && !previa.dados.previa;
  const pronto = Boolean(textoPrevia) && Boolean(motivo);

  const fechar = (abrir) => {
    if (!abrir && enviando) return;
    onOpenChange(abrir);
  };

  const confirmar = async () => {
    if (!pronto || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const { conta, resultado } = await chamarLoja('loja-cancelar', { motivo, detalhes: detalhes.trim() });
      loja.comConta(conta);
      toast.success(resultadoTexto(resultado));
      onOpenChange(false);
    } catch (e) {
      setErro(e.message);
      if (e.code === 'ja_cancelada') loja.recarregar();
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open onOpenChange={fechar}>
      <DialogContent className="sm:max-w-[520px]">
        <div className="flex flex-col gap-4">
          <DialogTitle className="font-display text-[20px] font-bold tracking-tight">Cancelar o Stronizap</DialogTitle>
          <DialogDescription asChild>
            <div className="text-[14px] leading-relaxed text-muted-foreground" role="status">
              {previa.carregando && <span className="inline-flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Conferindo a assinatura…</span>}
              {semAssinatura && 'No teste não há assinatura para cancelar. Se não escolher um plano até o fim do teste, o Stronizap pausa e nada é cobrado.'}
              {textoPrevia}
            </div>
          </DialogDescription>
          {previa.erro && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{previa.erro}</p>}

          {textoPrevia && (
            <div className="flex flex-col gap-4" inert={enviando || undefined}>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-[13px] font-semibold">Por que vai cancelar?</legend>
                <RadioGroup value={motivo} onValueChange={setMotivo} className="gap-2">
                  {MOTIVOS_DO_CANCELAMENTO.map((m) => (
                    <label key={m.id} className="flex cursor-pointer items-center gap-2.5 text-[14px]">
                      <RadioGroupItem value={m.id} />
                      {m.rotulo}
                    </label>
                  ))}
                </RadioGroup>
              </fieldset>
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                Quer contar mais? (opcional)
                <textarea
                  value={detalhes}
                  onChange={(e) => setDetalhes(e.target.value.slice(0, DETALHES_MAX))}
                  rows={3}
                  autoComplete="off"
                  className="rounded-xl border border-border bg-background px-3 py-2 text-[14px] font-normal focus-visible:anel-foco"
                />
              </label>
            </div>
          )}

          {erro && <p role="alert" className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{erro}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            {textoPrevia && (
              <button
                type="button"
                className={cn(BOTAO, 'h-11 px-5 text-[14px] bg-rose-600 text-white hover:bg-rose-700')}
                aria-disabled={!pronto || enviando || undefined}
                onClick={confirmar}
              >
                {enviando && <Loader2 className="size-4 animate-spin" />}
                {enviando ? 'Cancelando…' : rotuloDoCancelar(loja.dados)}
              </button>
            )}
            <button
              type="button"
              autoFocus
              className={cn(BOTAO, 'h-11 px-5 text-[14px] border border-border bg-card hover:bg-muted/60')}
              aria-disabled={enviando || undefined}
              onClick={() => fechar(false)}
            >
              Voltar
            </button>
          </div>
          {textoPrevia && !motivo && <p className="text-[12.5px] text-muted-foreground">Escolha o motivo para cancelar.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
