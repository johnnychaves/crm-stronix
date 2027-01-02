import { useState } from 'react';
import { Check, MoreHorizontal, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { Button } from '../../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/gestao/dropdown-menu.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { chamarClube } from '../../hooks/useClube.js';
import { buscarResgates, linhaDoPix, motivoDoPix, paraEntregar, pedidoDaChave, pixEmOrdem, pixLiberado, quandoTexto, reais } from '../../lib/clube/tela.js';
import { valeAteTexto } from '../../lib/clube/pontos.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { TITULO_DO_BLOCO } from '../crm/aparencia.js';
import { Dica, Pergunta } from '../crm/pecas.jsx';
import { CONVERSAR, NOME, NOTA } from '../financeiro/aparencia.js';
import { Contagem } from '../professores/pecas.jsx';
import { Desenho } from './desenhos.jsx';

const Mini = ({ desenho, className }) => <Desenho nome={desenho} className={cn('h-11 w-[52px] flex-none rounded-xl', className)} />;
const Nada = ({ children }) => <p className="py-6 text-[15px] leading-[22px] text-muted-foreground">{children}</p>;
const LINHA = 'flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-border py-3 last:border-b-0';

// A aba da recepção: os códigos que esperam a retirada e o Pix das indicações.
// Tudo passa pelo servidor (api/_clube.js), que confere a situação de novo.
export function Resgates({ abertos, entregues, pix, leads, hojeDia, podePagar, appUser, onMudou }) {
  const toast = useToast();
  const [busca, setBusca] = useState('');
  const [fazendo, setFazendo] = useState(null);
  const [pedido, setPedido] = useState(null);

  const fila = paraEntregar(abertos, hojeDia);
  const visiveis = buscarResgates(fila, busca);
  const feitos = buscarResgates(entregues, busca);

  async function agir(acao, r, aviso) {
    if (fazendo) return;
    setFazendo(r.id);
    try {
      await chamarClube(acao, { id: r.id });
      toast.success(aviso);
      onMudou();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setFazendo(null);
    }
  }
  // Na janela de confirmação a falha aparece nela, e não num aviso solto.
  const confirmado = (acao, id, aviso) => async () => {
    await chamarClube(acao, { id });
    toast.success(aviso);
    onMudou();
  };

  return (
    <div className="grid items-start gap-x-12 gap-y-8 @4xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <section aria-label="Para entregar" className="min-w-0">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className={cn(TITULO_DO_BLOCO, 'flex items-center gap-2')}>Para entregar{fila.length > 0 && <Contagem>{fila.length}</Contagem>}</h2>
          <label className="relative w-full sm:w-[260px]">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" name="busca-do-clube" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Código ou nome do aluno" placeholder="Código ou nome do aluno" className="h-10 rounded-full pl-9 text-[16px] pointer-coarse:h-11 md:text-[15px]" />
          </label>
        </div>
        {(visiveis.length > 0 || feitos.length > 0) && (
          <ul className="mt-1">
            {visiveis.map((r) => (
              <li key={r.id} className={LINHA}>
                <Mini desenho={r.desenho} />
                <div className="min-w-[150px] flex-1">
                  <p className="text-[15px] leading-5 font-semibold">{r.premioNome}</p>
                  <p className={NOTA}><LeadLink leadId={r.leadId} className={cn(NOME, 'font-normal text-foreground')}>{r.nome}</LeadLink>, {quandoTexto(r.dia, hojeDia)}. {valeAteTexto(r)}.</p>
                </div>
                <span className="text-[20px] font-semibold tracking-[.1em] tabular-nums" aria-label={`Código ${String(r.codigo).split('').join(' ')}`}>{r.codigo}</span>
                <span className="flex items-center gap-1">
                  <Button type="button" size="lg" className="min-w-[96px]" onClick={() => agir('clube-entregar', r, `${r.premioNome} entregue.`)} aria-disabled={fazendo === r.id || undefined} aria-label={`Entregar ${r.premioNome} para ${r.nome}`}>{fazendo === r.id ? 'Salvando…' : 'Entregar'}</Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon-lg" className="text-muted-foreground" aria-label={`Mais opções do código de ${r.nome}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setPedido({
                        titulo: 'Cancelar esse código?',
                        texto: `O código ${r.codigo} deixa de valer, e os ${r.pontos} pontos voltam para ${r.nome}, com a mesma validade de antes.`,
                        botao: 'Cancelar o código',
                        fazer: confirmado('clube-cancelar', r.id, 'Código cancelado. Os pontos voltaram.'),
                      })}
                      >
                        Cancelar e devolver os pontos
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              </li>
            ))}
            {feitos.map((r) => (
              <li key={r.id} className={LINHA}>
                <Mini desenho={r.desenho} className="opacity-60" />
                <div className="min-w-[150px] flex-1">
                  <p className="text-[15px] leading-5 font-semibold text-muted-foreground">{r.premioNome}</p>
                  <p className={NOTA}><LeadLink leadId={r.leadId} className={cn(NOME, 'font-normal')}>{r.nome}</LeadLink>{r.entreguePorNome ? `. Entregue por ${firstName(r.entreguePorNome)}.` : '.'}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[14px] font-medium text-tranquilo-texto"><Check className="size-4" aria-hidden="true" />Entregue hoje</span>
                <Button type="button" variant="secondary" size="lg" onClick={() => agir('clube-desfazer', r, 'Entrega desfeita.')} aria-disabled={fazendo === r.id || undefined} aria-label={`Desfazer a entrega de ${r.premioNome} para ${r.nome}`}>Desfazer</Button>
              </li>
            ))}
          </ul>
        )}
        {busca && !visiveis.length && !feitos.length && <Nada>Nenhum código com “{busca}”.</Nada>}
        {!busca && !fila.length && !entregues.length && <Nada>Nada para entregar agora. Quando um aluno trocar os pontos, o código aparece aqui.</Nada>}
      </section>

      <section aria-label="Pix a pagar" className="min-w-0">
        <h2 className={cn(TITULO_DO_BLOCO, 'flex min-h-10 items-center gap-0.5')}>Pix a pagar<Dica sobre="Pix a pagar">Quem paga é a academia, pelo banco. Aqui você só marca.</Dica></h2>
        {!pix.length && <Nada>Nenhum Pix esperando.</Nada>}
        {pixEmOrdem(pix).map((p) => {
          const pode = pixLiberado(p, hojeDia);
          const contato = contactOf(leads.get(p.leadId));
          const abrir = (href) => {
            if (!href) { toast.warning(`${p.leadNome} está sem WhatsApp cadastrado.`); return; }
            window.open(href, '_blank', 'noopener,noreferrer');
          };
          const mensagem = pedidoDaChave(p, firstName(contato?.name || p.leadNome));
          return (
            <div key={p.id} className="border-b border-border py-3 last:border-b-0">
              <div className="flex items-baseline justify-between gap-3">
                <LeadLink leadId={p.leadId} className={cn(NOME, 'text-[15px]')}>{p.leadNome}</LeadLink>
                <p className="text-[17px] font-semibold whitespace-nowrap tabular-nums">{reais(p.valorCentavos)}</p>
              </div>
              <p className={NOTA}>{motivoDoPix(p)}. <span className={cn(pode && 'font-medium text-tranquilo-texto')}>{linhaDoPix(p, hojeDia)}</span></p>
              {pode && podePagar && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <Button
                    type="button" size="lg"
                    onClick={() => setPedido({
                      titulo: `Já pagou ${reais(p.valorCentavos)} para ${firstName(p.leadNome)}?`,
                      texto: 'Marque só depois de fazer o Pix no seu banco. O aluno passa a ver no app que recebeu, e isso não tem desfazer.',
                      botao: 'Sim, já paguei',
                      fazer: confirmado('clube-pix-pago', p.id, 'Pix marcado como pago.'),
                    })}
                  >
                    Marcar como pago
                  </Button>
                  <ConversarMenu
                    rotulo="Pedir a chave" triggerClassName={CONVERSAR} contentClassName="gestao"
                    onWhatsapp={() => abrir(whatsappHref(contato?.phone, mensagem))}
                    onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato?.phone, mensagem)) : null}
                  />
                </div>
              )}
            </div>
          );
        })}
      </section>
      <Confirmar pedido={pedido} onClose={() => setPedido(null)} />
    </div>
  );
}

// A pergunta antes de uma ação que mexe em pontos ou em dinheiro. `pedido` traz
// os textos e o que fazer; a falha aparece aqui dentro, e a janela fica.
function Confirmar({ pedido, onClose }) {
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const fechar = () => { setErro(''); onClose(); };
  async function confirmar() {
    setGravando(true);
    setErro('');
    try {
      await pedido.fazer();
      onClose();
    } catch (e) {
      setErro(e?.message || 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  }
  return <Pergunta aberta={Boolean(pedido)} titulo={pedido?.titulo} frase={pedido?.texto} botao={pedido?.botao} erro={erro} gravando={gravando} onConfirmar={confirmar} onFechar={fechar} />;
}
