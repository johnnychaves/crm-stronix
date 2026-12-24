import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../components/ui/dialog.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { ligarComunidade } from '../../lib/comunidadeWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO } from '../financeiro/estilos.js';

// A chave da Comunidade, só do gestor, na vitrine e na página da Loja. Ligar e
// desligar confirmam antes. Desligar tira a Comunidade do app sem apagar nada.
export function ChaveDaComunidade({ db, appUser, ligada }) {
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
      await ligarComunidade({ db, ligar, appUser });
      toast.success(ligar ? 'Comunidade ligada.' : 'Comunidade desligada.');
      setPedindo(null);
    } catch (e) {
      console.error('ligarComunidade', e);
      setErro('Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }

  return (
    <>
      <label className="inline-flex items-center gap-2 text-[13px] font-semibold">
        <span className={cn(ligada ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>{ligada ? 'Ligada' : 'Desligada'}</span>
        <Switch checked={ligada} onCheckedChange={abrir} aria-label="Comunidade" />
      </label>
      <Dialog open={Boolean(pedindo)} onOpenChange={(v) => { if (!v) fechar(); }}>
        <DialogContent showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-3 border-border bg-white px-6 py-5 dark:bg-ink-900 sm:max-w-[480px]">
          <DialogTitle className="font-display text-[19px] font-bold tracking-tight">{ligar ? 'Ligar a Comunidade?' : 'Desligar a Comunidade?'}</DialogTitle>
          <DialogDescription className="text-[13.5px] text-muted-foreground">
            {ligar
              ? 'A meta do mês, o ranking e as conquistas aparecem no app dos alunos que já têm o acesso liberado. Todos os alunos entram na conta. Confira antes a meta e o prêmio.'
              : 'A Comunidade some do app. As metas que você escreveu e os nomes tirados ficam guardados.'}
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
