import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { ligarClube } from '../../lib/clubeWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO } from '../financeiro/estilos.js';

// A chave do Clube de recompensas, só do gestor, na Loja e no aviso da tela
// Clube. Ligar e desligar confirmam antes. Desligar tira o Clube do app sem
// apagar nada, e religar em até 30 dias continua a contagem de antes.
export function ChaveDoClube({ db, appUser, ligada }) {
  const toast = useToast();
  const [pedindo, setPedindo] = useState(null); // 'ligar' | 'desligar'
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const ligar = pedindo === 'ligar';

  const abrir = (v) => { setErro(''); setPedindo(v ? 'ligar' : 'desligar'); };
  const fechar = () => { if (!gravando) setPedindo(null); };
  async function confirmar() {
    if (gravando) return;
    setGravando(true);
    setErro('');
    try {
      await ligarClube({ db, ligar, appUser, hojeDia: hojeEmBrasilia() });
      toast.success(ligar ? 'Clube ligado.' : 'Clube desligado.');
      setPedindo(null);
    } catch (e) {
      console.error('ligarClube', e);
      setErro('Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <label className="inline-flex items-center gap-2 text-[13px] font-semibold">
        <span className={cn(ligada ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>{ligada ? 'Ligado' : 'Desligado'}</span>
        <Switch checked={ligada} onCheckedChange={abrir} aria-label="Clube de recompensas" />
      </label>
      <Dialog open={Boolean(pedindo)} onOpenChange={(v) => { if (!v) fechar(); }}>
        <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-3 border-border bg-white px-6 py-5 dark:bg-ink-900 sm:max-w-[480px]">
          <DialogTitle className="font-display text-[19px] font-bold tracking-tight">{ligar ? 'Ligar o Clube de recompensas?' : 'Desligar o Clube de recompensas?'}</DialogTitle>
          <DialogDescription className="text-[13.5px] text-muted-foreground">
            {ligar
              ? 'O Clube aparece no app dos alunos que já têm o acesso liberado, e os pontos começam a contar a partir de hoje. Confira antes os prêmios e os valores do Pix.'
              : 'O Clube some do app, e ninguém ganha pontos nem troca prêmios. Os pontos, os códigos e o Pix ficam guardados e voltam quando você ligar de novo.'}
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
