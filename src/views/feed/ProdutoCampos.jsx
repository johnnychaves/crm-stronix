// Os campos que só o Produto tem na gaveta do Feed: nome e preço, e o que o
// botão do cartão faz. As fotos e a descrição são as da postagem.
import { Check, Link2, MessageCircle, ShoppingBag } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { formatPhone } from '../../lib/masks.js';
import { valorToInput } from '../../lib/format.js';
import { BOTOES_DO_PRODUTO, lerPrecoDoProduto, PRODUTO_NOME_MAX, SEM_PRECO } from '../../lib/feed/produto.js';
import { CAMPO } from './partes.jsx';
import { CampoDoWhatsapp } from './PedidosDoFeed.jsx';

const Erro = ({ id, children }) => (children ? <p id={id} className="text-[12.5px] text-red-700 dark:text-red-400">{children}</p> : null);

export function NomeEPreco({ produto, muda, erroDoCampo }) {
  const erroNome = erroDoCampo('nome');
  const erroPreco = erroDoCampo('preco');
  const arruma = () => {
    const c = lerPrecoDoProduto(produto.preco);
    if (c) muda({ preco: valorToInput(c / 100) });
  };
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_170px]">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="feed-produto-nome" className="text-[13px] font-semibold">Nome do produto</label>
        <input
          id="feed-produto-nome"
          value={produto.nome}
          onChange={(e) => muda({ nome: e.target.value })}
          maxLength={PRODUTO_NOME_MAX}
          autoComplete="off"
          placeholder="Camiseta STRONIX"
          aria-invalid={erroNome ? true : undefined}
          aria-describedby={erroNome ? 'feed-produto-nome-erro' : undefined}
          className={cn(CAMPO, 'w-full')}
        />
        <Erro id="feed-produto-nome-erro">{erroNome}</Erro>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="feed-produto-preco" className="text-[13px] font-semibold">Preço <span className="font-normal text-muted-foreground">(opcional)</span></label>
        <div className={cn(CAMPO, 'flex items-center gap-1.5 focus-within:anel-foco')}>
          <span className="text-muted-foreground" aria-hidden="true">R$</span>
          <input
            id="feed-produto-preco"
            value={produto.preco}
            onChange={(e) => muda({ preco: e.target.value })}
            onBlur={arruma}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            aria-invalid={erroPreco ? true : undefined}
            aria-describedby={erroPreco ? 'feed-produto-preco-erro' : 'feed-produto-preco-dica'}
            className="num min-w-0 flex-1 bg-transparent outline-none"
          />
        </div>
        {erroPreco
          ? <Erro id="feed-produto-preco-erro">{erroPreco}</Erro>
          : <p id="feed-produto-preco-dica" className="text-[12px] text-muted-foreground">{produto.preco.trim() ? 'Aparece ao lado do nome.' : `Vazio: “${SEM_PRECO}”.`}</p>}
      </div>
    </div>
  );
}

const ICONES = { whatsapp: MessageCircle, link: ShoppingBag };

// `zap` é a situação do número dos pedidos: { estado, numero, digitando, valor,
// muda, trocar, manter }.
export function BotaoDoProduto({ produto, muda, erroDoCampo, zap }) {
  const erroLink = erroDoCampo('link');
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[13px] font-semibold">O botão do cartão</span>
      <div className="grid gap-2.5 sm:grid-cols-2" role="group" aria-label="O botão do cartão">
        {BOTOES_DO_PRODUTO.map((b) => {
          const on = produto.botao === b.id;
          const Icone = ICONES[b.id];
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => muda({ botao: b.id })}
              aria-pressed={on}
              className={cn('flex items-start gap-3 rounded-2xl border p-3.5 text-left outline-none focus-visible:anel-foco', on
                ? 'border-brand-600 bg-brand-50 dark:border-brand-400 dark:bg-brand-500/15'
                : 'border-border hover:border-brand-200 dark:hover:border-brand-500/45')}
            >
              <Icone className={cn('mt-0.5 size-4 shrink-0', on ? 'text-brand-700 dark:text-brand-200' : 'text-muted-foreground')} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-[14px] font-semibold', on && 'text-brand-700 dark:text-brand-200')}>{b.rotulo}</span>
                <span className="block text-[12.5px] text-muted-foreground">{b.dica}</span>
              </span>
              <Check className={cn('mt-0.5 size-4 shrink-0 text-brand-700 dark:text-brand-200', !on && 'invisible')} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {produto.botao === 'whatsapp' && (
        <div className="rounded-2xl bg-slate-50 px-4 py-3.5 dark:bg-white/[0.04]">
          {zap.estado === 'lendo' && <p className="text-[13px] text-muted-foreground" role="status">Lendo o WhatsApp dos pedidos…</p>}
          {zap.estado === 'erro' && <p className="text-[13px] text-red-700 dark:text-red-400" role="alert">Não deu para ler o WhatsApp dos pedidos. Recarregue a página.</p>}
          {zap.estado === 'pronto' && !zap.digitando && (
            <p className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span>Os pedidos chegam em <b className="num font-semibold">{formatPhone(zap.numero)}</b>.</span>
              <button type="button" onClick={zap.trocar} className="rounded-md text-[13px] font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">Trocar</button>
            </p>
          )}
          {zap.estado === 'pronto' && zap.digitando && (
            <div className="flex flex-col gap-2">
              <CampoDoWhatsapp id="feed-produto-zap" value={zap.valor} onChange={zap.muda} autoFocus={Boolean(zap.numero)} erro={erroDoCampo('whatsapp')} />
              <p className="text-[12.5px] text-muted-foreground">
                {zap.numero ? 'A troca vale também para os produtos que já estão no Feed. ' : 'Você escolhe uma vez, e ele vale para todos os produtos. '}
                {zap.numero && <button type="button" onClick={zap.manter} className="rounded-md font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">Manter o de antes</button>}
              </p>
            </div>
          )}
        </div>
      )}

      {produto.botao === 'link' && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="feed-produto-link" className="text-[13px] font-semibold">Link de compra</label>
          <div className={cn(CAMPO, 'flex items-center gap-2 focus-within:anel-foco')}>
            <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              id="feed-produto-link"
              value={produto.link}
              onChange={(e) => muda({ link: e.target.value })}
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://"
              aria-invalid={erroLink ? true : undefined}
              aria-describedby={erroLink ? 'feed-produto-link-erro' : undefined}
              className="min-w-0 flex-1 bg-transparent outline-none"
            />
          </div>
          <Erro id="feed-produto-link-erro">{erroLink}</Erro>
        </div>
      )}

      <p className="text-[12.5px] text-muted-foreground">É só divulgação: o pagamento não passa pelo sistema, e a venda não entra no Financeiro.</p>
    </div>
  );
}
