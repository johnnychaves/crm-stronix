// Os campos que só o Produto tem na gaveta do Feed: nome e preço, e o que o
// botão do cartão faz. As fotos e a descrição são as da postagem.
import { MessageCircle, ShoppingBag } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { formatPhone } from '../../lib/masks.js';
import { valorToInput } from '../../lib/format.js';
import { BOTOES_DO_PRODUTO, lerPrecoDoProduto, PRODUTO_NOME_MAX, SEM_PRECO } from '../../lib/feed/produto.js';
import { CAMPO } from '../crm/aparencia.js';
import { Marca, Rotulado } from '../crm/pecas.jsx';
import { CampoDoWhatsapp } from './PedidosDoFeed.jsx';

export function NomeEPreco({ produto, muda, erroDoCampo }) {
  const erroNome = erroDoCampo('nome');
  const erroPreco = erroDoCampo('preco');
  const arruma = () => {
    const c = lerPrecoDoProduto(produto.preco);
    if (c) muda({ preco: valorToInput(c / 100) });
  };
  return (
    <div className="grid gap-x-3 gap-y-5 sm:grid-cols-[minmax(0,1fr)_160px]">
      <Rotulado rotulo="Nome do produto" htmlFor="feed-produto-nome" erro={erroNome} erroId="feed-produto-nome-erro">
        <Input id="feed-produto-nome" value={produto.nome} onChange={(e) => muda({ nome: e.target.value })} maxLength={PRODUTO_NOME_MAX} autoComplete="off" placeholder="Camiseta STRONIX" aria-invalid={erroNome ? true : undefined} aria-describedby={erroNome ? 'feed-produto-nome-erro' : undefined} className={CAMPO} />
      </Rotulado>
      <Rotulado rotulo="Preço, se quiser" htmlFor="feed-produto-preco" erro={erroPreco} erroId="feed-produto-preco-erro" notaId="feed-produto-preco-dica" nota={produto.preco.trim() ? 'Aparece ao lado do nome.' : `Vazio: “${SEM_PRECO}”.`}>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[15px] text-muted-foreground" aria-hidden="true">R$</span>
          <Input id="feed-produto-preco" value={produto.preco} onChange={(e) => muda({ preco: e.target.value })} onBlur={arruma} inputMode="decimal" autoComplete="off" placeholder="0,00" aria-invalid={erroPreco ? true : undefined} aria-describedby={erroPreco ? 'feed-produto-preco-erro' : 'feed-produto-preco-dica'} className={`${CAMPO} pl-10 tabular-nums`} />
        </div>
      </Rotulado>
    </div>
  );
}

const ICONES = { whatsapp: MessageCircle, link: ShoppingBag };

// `zap` é a situação do número dos pedidos: { estado, numero, digitando, valor,
// muda, trocar, manter }.
export function BotaoDoProduto({ produto, muda, erroDoCampo, zap }) {
  const erroLink = erroDoCampo('link');
  const escolhido = BOTOES_DO_PRODUTO.find((b) => b.id === produto.botao);
  return (
    <div className="flex flex-col gap-4">
      <Rotulado rotulo="O botão do cartão" dica="É só divulgação: o pagamento não passa pelo sistema, e a venda não entra no Financeiro." nota={escolhido?.dica}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="O botão do cartão">
          {BOTOES_DO_PRODUTO.map((b) => <Marca key={b.id} on={produto.botao === b.id} icone={ICONES[b.id]} onClick={() => muda({ botao: b.id })}>{b.rotulo}</Marca>)}
        </div>
      </Rotulado>

      {produto.botao === 'whatsapp' && (
        <>
          {zap.estado === 'lendo' && <p className="text-[14px] text-muted-foreground" role="status">Lendo o WhatsApp dos pedidos…</p>}
          {zap.estado === 'erro' && <p className="text-[14px] text-grave-texto" role="alert">Não deu para ler o WhatsApp dos pedidos. Recarregue a página.</p>}
          {zap.estado === 'pronto' && !zap.digitando && (
            <p className="flex flex-wrap items-center gap-x-3 text-[15px]">
              <span>Os pedidos chegam em <b className="font-semibold whitespace-nowrap tabular-nums">{formatPhone(zap.numero)}</b>.</span>
              <Button type="button" variant="link" className="h-auto px-0" onClick={zap.trocar}>Trocar</Button>
            </p>
          )}
          {zap.estado === 'pronto' && zap.digitando && (
            <div className="flex flex-col items-start gap-2">
              <CampoDoWhatsapp id="feed-produto-zap" value={zap.valor} onChange={zap.muda} autoFocus={Boolean(zap.numero)} erro={erroDoCampo('whatsapp')} nota={zap.numero ? 'A troca vale também para os produtos que já estão no Feed.' : 'Você escolhe uma vez, e ele vale para todos os produtos.'} />
              {zap.numero && <Button type="button" variant="link" className="h-auto px-0" onClick={zap.manter}>Manter o de antes</Button>}
            </div>
          )}
        </>
      )}

      {produto.botao === 'link' && (
        <Rotulado rotulo="Link de compra" htmlFor="feed-produto-link" erro={erroLink} erroId="feed-produto-link-erro">
          <Input id="feed-produto-link" value={produto.link} onChange={(e) => muda({ link: e.target.value })} type="url" inputMode="url" autoComplete="off" placeholder="https://" aria-invalid={erroLink ? true : undefined} aria-describedby={erroLink ? 'feed-produto-link-erro' : undefined} className={CAMPO} />
        </Rotulado>
      )}
    </div>
  );
}
