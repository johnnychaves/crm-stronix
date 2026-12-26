// Lançar uma conta ou editar a que está em aberto. Uma página só, sem passos:
// o que é, quanto e quando, e o que é opcional no fim. O rodapé diz o que falta
// e, com tudo preenchido, o que vai ser lançado. As contas são do contas.js.
import { useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../../../components/ui/sheet.jsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select.jsx';
import { ChoiceChips } from '../../../components/dailygoal/popup/PopupShell.jsx';
import { POPUP_FIELD } from '../../../components/dailygoal/popup/popupKit.js';
import { Campo } from '../../../components/financeiro/receberPartes.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { maskReais } from '../../../lib/financeiro/recebimento.js';
import { diaValido } from '../../../lib/financeiro/telaFinanceiro.js';
import { addMonthsToKey } from '../../../lib/operacional/month.js';
import { CATEGORIAS, LIMITES_DA_CONTA, contaVazia, mesDoDia, mesPorExtenso, problemaDaConta, rascunhoDaConta, resumoDaConta, rotuloDaParcela } from '../../../lib/contasPagar/contas.js';
import { editarConta, lancarConta } from '../../../lib/contasPagar/contasWrites.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, BOTAO_FANTASMA } from '../estilos.js';

const REPETE = [{ id: 'uma', label: 'Uma vez' }, { id: 'parcelas', label: 'Em parcelas' }];
const OPCOES_DE_CATEGORIA = CATEGORIAS.map((c) => ({ id: c.id, label: c.nome }));
const CAMPO = cn(POPUP_FIELD, 'w-full');
const MES_DO_VENCIMENTO = 'mesmo';

// O mês da conta: até um ano antes e dois meses depois do vencimento.
function mesesDaConta(vencimento, escolhido) {
  const base = mesDoDia(vencimento);
  const meses = Array.from({ length: 15 }, (_, i) => addMonthsToKey(base, 2 - i)).filter((m) => m !== base);
  return escolhido && escolhido !== base && !meses.includes(escolhido) ? [escolhido, ...meses] : meses;
}

function Grupo({ titulo, children }) {
  return (
    <fieldset className="flex flex-col gap-4 border-t border-border px-6 py-5 first:border-t-0">
      <legend className="sr-only">{titulo}</legend>
      <h3 aria-hidden="true" className="text-[15px] font-semibold">{titulo}</h3>
      {children}
    </fieldset>
  );
}

export function ContaGaveta({ db, appUser, conta = null, vencimento = '', podePagar = false, onPagar, onClose }) {
  const toast = useToast();
  const [r, setR] = useState(() => (conta ? rascunhoDaConta(conta) : contaVazia({ vencimento })));
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const corpo = useRef(null);
  const base = useId();
  const id = (campo) => `${base}-${campo}`;
  const muda = (patch) => { setErro(''); setR((antes) => ({ ...antes, ...patch })); };
  const problema = problemaDaConta(r);
  const parcelada = r.repete === 'parcelas';
  const dica = CATEGORIAS.find((c) => c.id === r.categoriaId)?.dica;

  const irPara = (campo) => {
    const alvo = corpo.current?.querySelector(`[data-campo="${campo}"]`);
    (alvo?.matches('input, button') ? alvo : alvo?.querySelector('input, button'))?.focus();
  };
  const gravar = async (depois) => {
    if (enviando.current) return;
    if (problema) { irPara(problema.campo); return; }
    enviando.current = true;
    setGravando(true);
    setErro('');
    try {
      if (conta) {
        await editarConta({ db, appUser, conta, rascunho: r });
        toast.success('Conta salva.');
        onClose();
        return;
      }
      const lancadas = await lancarConta({ db, appUser, rascunho: r });
      toast.success(lancadas.length > 1 ? `${lancadas.length} contas lançadas.` : 'Conta lançada.');
      if (depois === 'pagar') onPagar(lancadas);
      else onClose();
    } catch (e) {
      setErro(e?.code === 'invalido' || e?.code === 'mudou' ? e.message : 'Não deu para gravar. Confira a internet e tente de novo.');
      enviando.current = false;
      setGravando(false);
    }
  };

  const parcela = rotuloDaParcela(conta);
  return (
    <Sheet open onOpenChange={(v) => { if (!v && !gravando) onClose(); }}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onOpenAutoFocus={(e) => { e.preventDefault(); irPara('descricao'); }}
        overlayClassName="z-[130] bg-ink-950/35"
        className="z-[130] w-full gap-0 border-border bg-white p-0 shadow-[0_0_60px_-20px_rgba(8,13,34,.55)] dark:bg-ink-900 sm:max-w-[520px]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-6 py-4">
          <div>
            <SheetTitle className="font-display text-[20px] font-bold">{conta ? 'Editar conta' : 'Nova conta'}</SheetTitle>
            <SheetDescription className="text-[13px]">
              {parcela ? `Parcela ${parcela}. As outras parcelas não mudam.` : conta ? 'Só a conta em aberto pode ser editada.' : 'O que a academia tem para pagar.'}
            </SheetDescription>
          </div>
          <button type="button" onClick={() => { if (!gravando) onClose(); }} aria-label="Fechar" className="grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted focus-visible:anel-foco"><X className="size-5" /></button>
        </div>

        <div ref={corpo} inert={gravando || undefined} className="min-h-0 flex-1 overflow-y-auto">
          <Grupo titulo="O que é">
            <Campo id={id('descricao')} rotulo="Descrição">
              <input id={id('descricao')} data-campo="descricao" value={r.descricao} maxLength={LIMITES_DA_CONTA.descricao} placeholder="Aluguel de janeiro" autoComplete="off" onChange={(e) => muda({ descricao: e.target.value })} className={CAMPO} />
            </Campo>
            <Campo id={id('fornecedor')} rotulo="Para quem" opcional>
              <input id={id('fornecedor')} value={r.fornecedorNome} maxLength={LIMITES_DA_CONTA.fornecedor} placeholder="Imobiliária, companhia de luz, loja" autoComplete="off" onChange={(e) => muda({ fornecedorNome: e.target.value })} className={CAMPO} />
            </Campo>
            <div data-campo="categoria">
              <span id={id('categoria')} className="mb-2 block text-[13px] font-medium text-muted-foreground">Categoria</span>
              <ChoiceChips options={OPCOES_DE_CATEGORIA} value={r.categoriaId} onChange={(v) => muda({ categoriaId: v })} labelledBy={id('categoria')} />
              <p aria-live="polite" className="mt-2 min-h-[18px] text-[12.5px] text-muted-foreground">{dica}</p>
            </div>
          </Grupo>

          <Grupo titulo="Quanto e quando">
            {!conta && (
              <div>
                <span id={id('repete')} className="sr-only">Quantas vezes</span>
                <ChoiceChips options={REPETE} value={r.repete} onChange={(v) => muda({ repete: v })} labelledBy={id('repete')} />
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Campo id={id('valor')} rotulo={parcelada ? 'Valor total' : 'Valor'}>
                <span className="relative block">
                  <span aria-hidden="true" className="absolute inset-y-0 left-3 grid place-items-center text-[14px] text-muted-foreground">R$</span>
                  <input id={id('valor')} data-campo="valor" inputMode="numeric" value={r.valor} placeholder="0,00" autoComplete="off" onChange={(e) => muda({ valor: maskReais(e.target.value) })} className={cn(CAMPO, 'num pl-10')} />
                </span>
              </Campo>
              {parcelada && (
                <Campo id={id('vezes')} rotulo="Em quantas parcelas">
                  <input id={id('vezes')} data-campo="vezes" inputMode="numeric" value={r.vezes} placeholder="10" autoComplete="off" onChange={(e) => muda({ vezes: e.target.value.replace(/\D/g, '').slice(0, 2) })} className={cn(CAMPO, 'num')} />
                </Campo>
              )}
              <Campo id={id('vencimento')} rotulo={parcelada ? 'Vencimento da primeira' : 'Vencimento'}>
                <input id={id('vencimento')} data-campo="vencimento" type="date" value={r.vencimento} onChange={(e) => muda({ vencimento: e.target.value })} className={cn(CAMPO, 'num')} />
              </Campo>
              {!parcelada && diaValido(r.vencimento) && (
                <div data-campo="competencia">
                  <span id={id('competencia')} className="mb-1.5 block text-[13px] font-medium text-muted-foreground">É a conta de qual mês?</span>
                  <Select value={r.competencia || MES_DO_VENCIMENTO} onValueChange={(v) => muda({ competencia: v === MES_DO_VENCIMENTO ? '' : v })}>
                    <SelectTrigger aria-labelledby={id('competencia')} className="w-full rounded-xl border-border bg-card text-[14px] data-[size=default]:h-10"><SelectValue /></SelectTrigger>
                    <SelectContent className="z-[140] max-h-72 border-border">
                      <SelectItem value={MES_DO_VENCIMENTO}>{mesPorExtenso(mesDoDia(r.vencimento))}</SelectItem>
                      {mesesDaConta(r.vencimento, r.competencia).map((m) => <SelectItem key={m} value={m}>{mesPorExtenso(m)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          </Grupo>

          <Grupo titulo="Para pagar depois">
            <Campo id={id('barras')} rotulo="Código de barras do boleto" opcional>
              <input id={id('barras')} value={r.codigoBarras} maxLength={LIMITES_DA_CONTA.codigoBarras} autoComplete="off" onChange={(e) => muda({ codigoBarras: e.target.value })} className={cn(CAMPO, 'num')} />
            </Campo>
            <Campo id={id('pix')} rotulo="Chave Pix" opcional>
              <input id={id('pix')} value={r.pix} maxLength={LIMITES_DA_CONTA.pix} autoComplete="off" onChange={(e) => muda({ pix: e.target.value })} className={CAMPO} />
            </Campo>
            <Campo id={id('obs')} rotulo="Observação" opcional>
              <textarea id={id('obs')} rows={3} value={r.obs} maxLength={LIMITES_DA_CONTA.obs} onChange={(e) => muda({ obs: e.target.value })} className={cn(CAMPO, 'h-auto resize-none py-2')} />
            </Campo>
          </Grupo>
        </div>

        <div className="flex flex-col gap-3 border-t border-border px-6 py-4">
          <p role="status" className={cn('min-h-[18px] text-[13px]', erro ? 'text-rose-700 dark:text-rose-300' : problema ? 'text-muted-foreground' : 'font-medium text-foreground')}>
            {erro || problema?.texto || resumoDaConta(r)}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" aria-disabled={gravando} onClick={() => { if (!gravando) onClose(); }} className={BOTAO_FANTASMA}>Voltar</button>
            {!conta && !parcelada && podePagar && <button type="button" aria-disabled={gravando} onClick={() => gravar('pagar')} className={cn(BOTAO_CONTORNO, 'aria-disabled:opacity-60')}>Lançar e pagar</button>}
            <button type="button" aria-disabled={gravando} onClick={() => gravar()} className={cn(BOTAO_CHEIO, 'aria-disabled:opacity-60')}>{gravando ? 'Gravando…' : conta ? 'Salvar' : parcelada ? 'Lançar parcelas' : 'Lançar conta'}</button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
