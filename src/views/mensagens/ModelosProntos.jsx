// Os modelos prontos das automações: a primeira abertura, com os recomendados
// já marcados, e a janela Nova automação. Tudo entra desligado.
import { useState } from 'react';
import { Check, ChevronRight, Plus } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { GRUPOS, gatilhoDe } from '../../lib/mensagens/catalogo.js';
import { MODELOS, MODELOS_RECOMENDADOS } from '../../lib/mensagens/modelos.js';
import { quandoTexto } from '../../lib/mensagens/automacoes.js';
import { comecar } from '../../lib/mensagens/mensagensWrites.js';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Quadro } from '../crm/pecas.jsx';
import { FOCO, NOTA } from '../financeiro/aparencia.js';
import { Canais } from './partes.jsx';

const modelosPorGrupo = () => GRUPOS
  .map((g) => ({ ...g, itens: MODELOS.filter((m) => gatilhoDe(m.gatilho)?.grupo === g.id) }))
  .filter((g) => g.itens.length);

const LINHA = cn('flex min-h-[58px] w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-foreground/[.05] focus-visible:ring-inset motion-reduce:transition-none', FOCO);

// Com `marcados`, cada modelo é uma caixa de marcar; com `onEscolher`, um botão.
function Lista({ marcados = null, onAlternar, onEscolher, emUso = new Set() }) {
  return (
    <div className="grid items-start gap-x-3 gap-y-5 @2xl:grid-cols-2">
      {modelosPorGrupo().map((g) => (
        <Quadro key={g.id} className="p-2">
          <h3 className="px-3 pt-2 pb-1 text-[14px] font-semibold text-muted-foreground">{g.nome}</h3>
          <ul>
            {g.itens.map((m) => {
              const on = Boolean(marcados?.includes(m.id));
              const corpo = (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-5 font-medium">{m.nome}{emUso.has(m.id) && <span className="ml-2 text-[13px] text-tranquilo-texto">Já em uso</span>}</span>
                    <span className="block text-[13px] leading-[18px] text-muted-foreground">{quandoTexto(m)}</span>
                  </span>
                  <Canais canais={m.canais} />
                  {marcados
                    ? <span aria-hidden="true" className={cn('grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] border-foreground/25', on && 'border-transparent bg-primary text-primary-foreground')}>{on && <Check className="size-3.5" strokeWidth={3} />}</span>
                    : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                </>
              );
              return (
                <li key={m.id}>
                  {marcados
                    ? <button type="button" role="checkbox" aria-checked={on} onClick={() => onAlternar(m.id)} className={LINHA}>{corpo}</button>
                    : <button type="button" onClick={() => onEscolher(m)} className={LINHA}>{corpo}</button>}
                </li>
              );
            })}
          </ul>
        </Quadro>
      ))}
    </div>
  );
}

export function Comecar({ db, appUser, ajustes }) {
  const toast = useToast();
  const [marcados, setMarcados] = useState(() => [...MODELOS_RECOMENDADOS]);
  const [gravando, setGravando] = useState(false);
  const alternar = (id) => setMarcados((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  const ir = async (ids) => {
    if (gravando) return;
    setGravando(true);
    try {
      const n = await comecar({ db, appUser, modeloIds: ids, ajustes });
      toast.success(n ? `${n} ${n === 1 ? 'automação criada' : 'automações criadas'}, todas desligadas para você revisar.` : 'Pronto. Crie a primeira automação em "Nova automação".');
    } catch (e) {
      console.error('mensagens: começar', e);
      toast.error('Não deu para começar. Tente de novo.');
      setGravando(false);
    }
  };

  return (
    <section aria-labelledby="msg-comecar" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 max-w-[56ch]">
          <h2 id="msg-comecar" className="text-[22px] leading-7 font-bold tracking-tight">Mande mensagens sozinhas aos seus alunos</h2>
          <p className="mt-1 text-[15px] leading-[22px] text-muted-foreground">Marque os modelos que quer usar. Todos entram desligados para você revisar.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" size="lg" aria-disabled={gravando || undefined} onClick={() => ir([])}>Começar em branco</Button>
          <Button type="button" size="lg" aria-disabled={gravando || !marcados.length || undefined} onClick={() => (marcados.length ? ir(marcados) : null)}>
            {gravando ? 'Criando…' : `Usar ${marcados.length === 1 ? 'o modelo' : `os ${marcados.length} modelos`}`}
          </Button>
        </div>
      </div>
      <div inert={gravando || undefined}><Lista marcados={marcados} onAlternar={alternar} /></div>
    </section>
  );
}

export function NovaDialogo({ open, onClose, onEscolher, emUso }) {
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-32px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[820px]">
        <DialogHeader className="px-6 pt-6 pr-16 pb-4">
          <DialogTitle className="text-[22px] leading-7 font-bold tracking-tight">Nova automação</DialogTitle>
          <DialogDescription className="text-[15px]">Comece por um modelo pronto ou em branco. Ela nasce desligada.</DialogDescription>
        </DialogHeader>
        <div className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6">
          <button type="button" onClick={() => onEscolher(null)} className={cn(LINHA, 'mb-5 bg-muted px-4 py-3')}>
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className={cn(TITULO_DO_BLOCO, 'block')}>Começar em branco</span><span className={cn(NOTA, 'block')}>Você escolhe quando sai, para quem, por onde e o texto.</span></span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
          <Lista onEscolher={onEscolher} emUso={emUso} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
