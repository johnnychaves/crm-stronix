// src/views/settings/financeiro/EmissaoDaNota.jsx
// A chave que liga e desliga a emissão das notas e a linha de situação do
// painel (Configurações → Financeiro → Nota fiscal de serviço). Quem grava é o
// servidor (nota-ligar), que confere a chave do emissor antes; o `ligada` novo
// chega pela leitura ao vivo da configuração. Só o gestor tem a chave, e os
// dois lados pedem confirmação: ligar passa a emitir nota de verdade, e o que
// for recebido com a emissão desligada fica sem nota.
import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';
import { Switch } from '../../../components/ui/switch.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { pedirNota } from '../../../lib/notaFiscalApi.js';
import { situacaoDaEmissao } from '../../../lib/notaFiscalTela.js';
import { cn } from '../../../lib/utils.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO } from '../../financeiro/estilos.js';

const TOM = {
  bom: 'text-emerald-700 dark:text-emerald-300',
  aviso: 'text-amber-700 dark:text-amber-300',
  neutro: 'text-foreground',
};

export function SituacaoDaNota({ cfg, emissor, children }) {
  const { tom, texto } = situacaoDaEmissao(cfg, emissor);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-muted px-3.5 py-2.5">
      <p data-slot="situacao-nota" role="status" className={cn('min-w-0 flex-1 basis-[260px] text-[13px] font-medium', TOM[tom])}>{texto}</p>
      {children}
    </div>
  );
}

const TEXTO_LIGAR = {
  producao: 'A partir de hoje, cada recebimento gera uma nota de verdade na prefeitura, nas formas de pagamento marcadas como Automática. O que foi recebido antes de hoje continua sem nota.',
  ensaio: 'Em ensaio, só o recebimento do cliente de teste gera nota, e ela não vale para o fisco.',
};

export function ChaveDaEmissao({ cfg, emissor }) {
  const toast = useToast();
  const [pedindo, setPedindo] = useState(null); // 'ligar' | 'desligar'
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const podeLigar = Boolean(situacaoDaEmissao(cfg, emissor).podeLigar);
  const ligar = pedindo === 'ligar';

  const abrir = (v) => { setErro(''); setPedindo(v ? 'ligar' : 'desligar'); };
  const fechar = () => { if (!gravando) setPedindo(null); };
  async function confirmar() {
    if (gravando) return;
    setGravando(true);
    setErro('');
    try {
      await pedirNota('nota-ligar', { ligar });
      toast.success(ligar ? 'Emissão de notas ligada.' : 'Emissão de notas desligada.');
      setPedindo(null);
    } catch (e) {
      setErro(e?.message || 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <label className="inline-flex items-center gap-2 text-[13px] font-semibold">
        <span className={cfg.ligada ? TOM.bom : 'text-muted-foreground'}>{cfg.ligada ? 'Ligada' : 'Desligada'}</span>
        <Switch checked={cfg.ligada} onCheckedChange={abrir} disabled={!cfg.ligada && !podeLigar} aria-label="Emitir nota fiscal ao receber" />
      </label>
      <Dialog open={Boolean(pedindo)} onOpenChange={(v) => { if (!v) fechar(); }}>
        <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-3 border-border bg-white px-6 py-5 dark:bg-ink-900 sm:max-w-[480px]">
          <DialogTitle className="font-display text-[19px] font-bold tracking-tight">{ligar ? 'Ligar a emissão de notas?' : 'Desligar a emissão de notas?'}</DialogTitle>
          <DialogDescription className="text-[13.5px] text-muted-foreground">
            {ligar
              ? TEXTO_LIGAR[emissor?.ambiente === 'producao' ? 'producao' : 'ensaio']
              : 'O que for recebido enquanto estiver desligada fica sem nota, e as notas agendadas do cartão esperam. As já emitidas não mudam.'}
          </DialogDescription>
          {erro && <p role="alert" className="text-[13px] font-medium text-rose-700 dark:text-rose-300">{erro}</p>}
          <div className="mt-2 flex justify-end gap-2.5">
            <button type="button" onClick={fechar} aria-disabled={gravando || undefined} className={BOTAO_CONTORNO}>Agora não</button>
            <button type="button" onClick={confirmar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>
              {gravando ? 'Salvando…' : ligar ? 'Ligar' : 'Desligar'}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
