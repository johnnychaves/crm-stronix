import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { ligarPesquisas } from '../../lib/pesquisasLojaWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO } from '../financeiro/estilos.js';

// A chave das Pesquisas na Loja, só do gestor. Ligar e desligar confirmam
// antes. Desligar tira o menu e a pesquisa do app e do link, sem apagar nada.
export function ChaveDasPesquisas({ db, appUser, ligada }) {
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
      await ligarPesquisas({ db, ligar, appUser });
      toast.success(ligar ? 'Pesquisas ligadas.' : 'Pesquisas desligadas.');
      setPedindo(null);
    } catch (e) {
      console.error('ligarPesquisas', e);
      setErro('Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <label className="inline-flex items-center gap-2 text-[13px] font-semibold">
        <span className={cn(ligada ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>{ligada ? 'Ligada' : 'Desligada'}</span>
        <Switch checked={ligada} onCheckedChange={abrir} aria-label="Pesquisas dos alunos" />
      </label>
      <Dialog open={Boolean(pedindo)} onOpenChange={(v) => { if (!v) fechar(); }}>
        <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-3 border-border bg-white px-6 py-5 dark:bg-ink-900 sm:max-w-[480px]">
          <DialogTitle className="font-display text-[19px] font-bold tracking-tight">{ligar ? 'Ligar as Pesquisas?' : 'Desligar as Pesquisas?'}</DialogTitle>
          <DialogDescription className="text-[13.5px] text-muted-foreground">
            {ligar
              ? 'O menu Pesquisas aparece para a gestão. Nenhum aluno recebe nada só por ligar: a pesquisa vai para o app quando está aberta e no prazo dela.'
              : 'O menu Pesquisas some, e a pesquisa sai do app dos alunos e do link. As notas e os comentários ficam guardados e voltam quando você ligar de novo.'}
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
