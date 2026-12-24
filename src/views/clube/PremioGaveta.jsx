import { useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { RadioGroup, RadioGroupOption } from '../../components/ui/radio-group.jsx';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../components/ui/sheet.jsx';
import { Switch } from '../../components/ui/switch.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { camposDoPremio, DESENHOS, NOME_MAX, problemaDoPremio, RASCUNHO_NOVO, rascunhoDe, RETIRAR_MAX, PREMIO_PONTOS_MAX, SUB_MAX } from '../../lib/clube/premios.js';
import { lerInteiro, valorDosPontos } from '../../lib/clube/tela.js';
import { excluirPremio, salvarPremio } from '../../lib/clubeWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, SETA } from '../financeiro/estilos.js';
import { Desenho } from './desenhos.jsx';
import { CAMPO, ERRO } from './estilos.js';

function Rotulado({ id, rotulo, dica, erro, children }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold">{rotulo}</label>
      {children}
      {erro ? <p id={`${id}-dica`} className={ERRO}>{erro}</p> : dica && <p id={`${id}-dica`} className="m-0 text-[12.5px] text-muted-foreground">{dica}</p>}
    </div>
  );
}

// O prêmio novo e o que se edita. A gaveta guarda o prêmio como estava quando
// abriu: a gravação leva só o que mudou, e o estoque anda sozinho a cada troca.
export function PremioGaveta({ db, appUser, premio, premios, onClose }) {
  const toast = useToast();
  const [antes] = useState(premio);
  const [r, setR] = useState(() => (premio ? rascunhoDe(premio) : { ...RASCUNHO_NOVO }));
  const [tentou, setTentou] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [tirando, setTirando] = useState(false);
  const [falha, setFalha] = useState('');
  const corpo = useRef(null);

  const outros = premios.filter((p) => p.id !== antes?.id);
  const problema = problemaDoPremio(r, outros);
  const erroDe = (campo) => (tentou && problema?.campo === campo ? problema.texto : null);
  const muda = (campo) => (e) => setR((v) => ({ ...v, [campo]: e.target.value }));
  const props = (campo) => ({
    id: `premio-${campo}`, name: `premio-${campo}`, value: r[campo], onChange: muda(campo), autoComplete: 'off', className: CAMPO,
    'aria-invalid': Boolean(erroDe(campo)) || undefined, 'aria-describedby': `premio-${campo}-dica`,
  });
  const pontos = lerInteiro(r.pontos, [1, PREMIO_PONTOS_MAX]);

  async function gravar(fazer, aviso) {
    if (gravando) return;
    setGravando(true);
    setFalha('');
    try {
      await fazer();
      toast.success(aviso);
      onClose();
    } catch (e) {
      console.error('PremioGaveta', e?.code);
      setFalha('Não deu para salvar. Tente de novo.');
      setGravando(false);
    }
  }
  function salvar() {
    setTentou(true);
    if (problema) {
      corpo.current?.querySelector(`#premio-${problema.campo}`)?.focus();
      return;
    }
    const campos = camposDoPremio(r, antes);
    if (!Object.keys(campos).length) { onClose(); return; }
    gravar(() => salvarPremio({ db, id: antes?.id ?? null, campos, appUser }), antes ? 'Prêmio salvo.' : 'Prêmio criado.');
  }

  return (
    <Sheet open onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <SheetContent side="right" showCloseButton={false} overlayClassName="z-[130] bg-ink-950/35" className="z-[130] w-full gap-0 border-border bg-white p-0 dark:bg-ink-900 sm:max-w-[520px]">
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-5">
          <div>
            <SheetTitle className="font-display text-[20px] font-bold tracking-tight">{antes ? 'Editar prêmio' : 'Novo prêmio'}</SheetTitle>
            <SheetDescription className="text-[13px]">{antes ? 'O código que já foi trocado não muda.' : r.ativo ? 'Aparece no app assim que você salvar.' : 'Fica guardado aqui, e o aluno não vê.'}</SheetDescription>
          </div>
          <button type="button" onClick={() => { if (!gravando) onClose(); }} aria-label="Fechar" className={SETA}><X className="size-4" aria-hidden="true" /></button>
        </div>

        <div ref={corpo} inert={gravando} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
          <div className="flex items-center gap-4 rounded-[18px] border border-border p-3">
            <Desenho nome={r.desenho} className="h-[86px] w-[96px] flex-none rounded-[14px]" />
            <div className="min-w-0">
              <p className="m-0 truncate text-[15px] font-semibold">{r.nome.trim() || 'Nome do prêmio'}</p>
              {r.sub.trim() && <p className="m-0 truncate text-[13px] text-muted-foreground">{r.sub}</p>}
              <p className="m-0 mt-1.5 font-display text-[17px] font-bold tabular-nums">{pontos ? `${pontos.toLocaleString('pt-BR')} pontos` : 'Pontos'}</p>
            </div>
          </div>

          <Rotulado id="premio-nome" rotulo="Nome" erro={erroDe('nome')}><input {...props('nome')} maxLength={NOME_MAX} /></Rotulado>
          <Rotulado id="premio-sub" rotulo="Descrição curta" dica="Opcional. Ex.: garrafa de 500 ml." erro={erroDe('sub')}><input {...props('sub')} maxLength={SUB_MAX} /></Rotulado>
          <div className="grid grid-cols-2 gap-4">
            <Rotulado id="premio-pontos" rotulo="Pontos" dica={pontos ? `Vale ${valorDosPontos(pontos)} para o aluno.` : '10 pontos valem R$ 1.'} erro={erroDe('pontos')}><input {...props('pontos')} inputMode="numeric" /></Rotulado>
            <Rotulado id="premio-estoque" rotulo="Estoque" dica="Vazio é sem limite. Cada troca tira um." erro={erroDe('estoque')}><input {...props('estoque')} inputMode="numeric" placeholder="Sem limite" /></Rotulado>
          </div>
          <Rotulado id="premio-retirar" rotulo="Como o aluno retira" erro={erroDe('retirar')}>
            <textarea {...props('retirar')} rows={2} maxLength={RETIRAR_MAX} className={cn(CAMPO, 'h-auto resize-none py-2 leading-relaxed')} />
          </Rotulado>

          <div>
            <p id="premio-desenhos" className="m-0 mb-2 text-[13px] font-semibold">Desenho</p>
            <RadioGroup value={r.desenho} onValueChange={(desenho) => setR((v) => ({ ...v, desenho }))} aria-labelledby="premio-desenhos" className="grid grid-cols-4 gap-2">
              {DESENHOS.map((d) => (
                <RadioGroupOption key={d.id} value={d.id} aria-label={d.nome} className={cn('overflow-hidden rounded-xl border-2 p-0 outline-none focus-visible:anel-foco', r.desenho === d.id ? 'border-brand-600 dark:border-brand-400' : 'border-transparent')}>
                  <Desenho nome={d.id} className="aspect-[160/130] w-full" />
                </RadioGroupOption>
              ))}
            </RadioGroup>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
            <div>
              <label htmlFor="premio-ativo" className="text-[14px] font-semibold">Aparece no app</label>
              <p className="m-0 text-[12.5px] text-muted-foreground">Desligado, ele fica guardado aqui e o aluno não vê.</p>
            </div>
            <Switch id="premio-ativo" checked={r.ativo} onCheckedChange={(ativo) => setR((v) => ({ ...v, ativo }))} />
          </div>
        </div>

        <div className="border-t border-border px-6 py-4">
          {falha && <p role="alert" className={cn(ERRO, 'mb-3')}>{falha}</p>}
          {tirando ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="m-0 min-w-0 flex-1 text-[13px]">Tirar do clube? Quem já trocou ainda retira o prêmio.</p>
              <div className="flex gap-2.5">
                <button type="button" onClick={() => setTirando(false)} aria-disabled={gravando || undefined} className={BOTAO_CONTORNO}>Não</button>
                <button type="button" onClick={() => gravar(() => excluirPremio({ db, id: antes.id, appUser }), `${antes.nome} saiu do clube.`)} aria-disabled={gravando || undefined} className={cn(BOTAO_CHEIO, 'bg-rose-600 hover:bg-rose-700')}>Tirar</button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              {antes ? <button type="button" onClick={() => setTirando(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold text-rose-700 outline-none hover:bg-rose-50 focus-visible:anel-foco dark:text-rose-300 dark:hover:bg-rose-500/10"><Trash2 className="size-4" aria-hidden="true" />Tirar do clube</button> : <span />}
              <div className="flex gap-2.5">
                <button type="button" onClick={() => { if (!gravando) onClose(); }} aria-disabled={gravando || undefined} className={BOTAO_CONTORNO}>Cancelar</button>
                <button type="button" onClick={salvar} aria-disabled={gravando || undefined} className={BOTAO_CHEIO}>{gravando ? 'Salvando…' : antes ? 'Salvar' : 'Criar prêmio'}</button>
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
