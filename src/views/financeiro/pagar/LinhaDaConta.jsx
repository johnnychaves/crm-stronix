// Uma conta na lista ao lado do calendário. O clique na linha abre os dados
// dela e o que dá para fazer; a caixinha marca várias para pagar de uma vez.
import { useState } from 'react';
import { ChevronDown, Copy } from 'lucide-react';
import { Checkbox } from '../../../components/ui/checkbox.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { brl, ddmm, ddmmaaaa } from '../../../lib/financeiro/telaFinanceiro.js';
import { SITUACOES, estaAberta, estaPaga, mesDoDia, mesPorExtenso, nomeDaCategoria, rotuloDaParcela, saiuDaConta, situacaoDaConta } from '../../../lib/contasPagar/contas.js';
import { ehDaComissao, textoDaOrigem } from '../../../lib/contasPagar/comissao.js';
import { ehRecorrente } from '../../../lib/contasPagar/recorrentes.js';
import { BOTAO_PEQUENO } from '../estilos.js';
import { Selo } from '../payPartes.jsx';
import { AnexosDaConta } from './Anexos.jsx';

const primeiroNome = (nome) => String(nome || '').split(' ')[0];

function Dado({ nome, children }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="flex-none text-muted-foreground">{nome}</dt>
      <dd className="num min-w-0 text-right [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Codigo({ nome, valor }) {
  const toast = useToast();
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor);
      toast.success(`${nome}: copiado.`);
    } catch {
      toast.error('Não deu para copiar. Selecione o texto e copie.');
    }
  };
  return (
    <div className="flex items-center gap-3 rounded-lg bg-muted py-1.5 pl-3 pr-1.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] text-muted-foreground">{nome}</span>
        <span className="num block text-[12.5px] [overflow-wrap:anywhere]">{valor}</span>
      </span>
      <button type="button" onClick={copiar} aria-label={`Copiar ${nome.toLowerCase()}`} className={cn(BOTAO_PEQUENO, 'flex-none gap-1.5')}><Copy className="size-3.5" aria-hidden="true" />Copiar</button>
    </div>
  );
}

// O pagamento em uma frase: "26/12/2026 por Pix, marcado por Ana".
const fraseDoPagamento = (p) => [`${ddmmaaaa(p.data)}, ${p.forma}`, p.porNome && `por ${primeiroNome(p.porNome)}`].filter(Boolean).join(', ');

function Detalhes({ conta, pode, onAcao }) {
  const p = conta.pagamento;
  const ultimoEstorno = conta.estornos?.[conta.estornos.length - 1];
  const confirmar = estaAberta(conta) && conta.valorEstimado && pode.lancar;
  const editar = estaAberta(conta) && pode.lancar;
  const cancelar = estaAberta(conta) && pode.cancelar;
  const desfazer = estaPaga(conta) && pode.cancelar;
  return (
    <div className="flex flex-col gap-3 px-5 pb-4 pl-[52px] text-[13px]">
      <dl className="flex flex-col gap-1.5">
        <Dado nome="Vencimento">{ddmmaaaa(conta.vencimento)}</Dado>
        {conta.competencia !== mesDoDia(conta.vencimento) && <Dado nome="Conta de">{mesPorExtenso(conta.competencia)}</Dado>}
        {p && <Dado nome="Paga em">{fraseDoPagamento(p)}</Dado>}
        {p?.jurosCentavos > 0 && <Dado nome="Juros ou multa">{brl(p.jurosCentavos)}</Dado>}
        {p?.descontoCentavos > 0 && <Dado nome="Desconto">{brl(p.descontoCentavos)}</Dado>}
        {conta.cancelamento && <Dado nome="Cancelada">{[conta.cancelamento.motivo, conta.cancelamento.porNome && `por ${primeiroNome(conta.cancelamento.porNome)}`].filter(Boolean).join(', ')}</Dado>}
        {ultimoEstorno && <Dado nome="Pagamento desfeito">{ultimoEstorno.motivo}</Dado>}
        {conta.criadoPorNome && <Dado nome="Lançada por">{primeiroNome(conta.criadoPorNome)}</Dado>}
      </dl>
      {conta.obs && <p className="whitespace-pre-line [overflow-wrap:anywhere]">{conta.obs}</p>}
      {conta.codigoBarras && <Codigo nome="Código de barras" valor={conta.codigoBarras} />}
      {conta.pix && <Codigo nome="Chave Pix" valor={conta.pix} />}
      {conta.valorEstimado && estaAberta(conta) && <p className="text-muted-foreground">O valor é uma estimativa. Confirme quando a conta chegar.</p>}
      <AnexosDaConta conta={conta} pode={pode} onAcao={onAcao} />
      {(editar || cancelar || desfazer) && (
        <div className="flex flex-wrap gap-2">
          {confirmar && <button type="button" onClick={() => onAcao({ tipo: 'confirmar', conta })} className={BOTAO_PEQUENO}>Confirmar o valor</button>}
          {editar && <button type="button" onClick={() => onAcao({ tipo: 'editar', conta })} className={BOTAO_PEQUENO}>Editar</button>}
          {cancelar && <button type="button" onClick={() => onAcao({ tipo: 'cancelar', conta })} className={BOTAO_PEQUENO}>Cancelar conta</button>}
          {desfazer && <button type="button" onClick={() => onAcao({ tipo: 'desfazer', conta })} className={BOTAO_PEQUENO}>Desfazer pagamento</button>}
        </div>
      )}
    </div>
  );
}

// `comData` diz quando venceu ou vence, nas listas que juntam vários dias.
export function LinhaDaConta({ conta, hoje, categorias, comData = false, pode, marcada = false, onMarcar, onAcao }) {
  const [aberta, setAberta] = useState(false);
  const sit = situacaoDaConta(conta, hoje);
  const paraPagar = estaAberta(conta);
  const quando = sit === 'atrasada' ? `Venceu ${ddmm(conta.vencimento)}` : sit === 'hoje' ? 'Vence hoje' : `Vence ${ddmm(conta.vencimento)}`;
  const parcela = rotuloDaParcela(conta);
  // A da comissão já diz o nome da pessoa na descrição; aqui vai o mês dela.
  const apoio = [ehDaComissao(conta) ? textoDaOrigem(conta) : conta.fornecedorNome, nomeDaCategoria(conta.categoriaId, categorias), parcela && `parcela ${parcela}`, ehRecorrente(conta) && 'todo mês'].filter(Boolean).join(' · ');
  return (
    <li className="border-t border-border first:border-t-0">
      <div className="flex items-start gap-3 px-5 py-3">
        {paraPagar && pode.pagar
          ? <Checkbox checked={marcada} onCheckedChange={(v) => onMarcar(conta.id, v === true)} aria-label={`Marcar ${conta.descricao}`} className="mt-0.5 size-5 rounded-md after:absolute after:-inset-3 relative" />
          : <span aria-hidden="true" className="size-5 flex-none" />}
        <button type="button" aria-expanded={aberta} onClick={() => setAberta((v) => !v)} className="group/linha min-w-0 flex-1 rounded-md text-left outline-none focus-visible:anel-foco">
          <span className="flex items-center gap-1">
            <span className="truncate text-[14px] font-semibold">{conta.descricao}</span>
            <ChevronDown aria-hidden="true" className={cn('size-3.5 flex-none text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} />
          </span>
          {comData && paraPagar && <span className={cn('block text-[12.5px] font-medium', sit === 'atrasada' ? 'text-rose-700 dark:text-rose-300' : sit === 'hoje' ? 'text-amber-800 dark:text-amber-300' : 'text-foreground')}>{quando}</span>}
          <span className="block text-[12.5px] text-muted-foreground">{apoio}</span>
        </button>
        <span className="flex flex-none flex-col items-end gap-1.5">
          <span className="text-right">
            <span className={cn('num block text-[14px] font-semibold', sit === 'cancelada' && 'text-muted-foreground line-through')}>{brl(saiuDaConta(conta))}</span>
            {conta.valorEstimado && paraPagar && <span className="block text-[12px] text-muted-foreground">estimado</span>}
          </span>
          {paraPagar && pode.pagar
            ? <button type="button" onClick={() => onAcao({ tipo: 'pagar', contas: [conta] })} aria-label={`Pagar ${conta.descricao}`} className={BOTAO_PEQUENO}>Pagar</button>
            : <Selo tom={SITUACOES[sit].tom}>{SITUACOES[sit].nome}</Selo>}
        </span>
      </div>
      {aberta && <Detalhes conta={conta} pode={pode} onAcao={onAcao} />}
    </li>
  );
}
