import { useState } from 'react';
import { Check, MoreHorizontal, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { chamarClube } from '../../hooks/useClube.js';
import { buscarResgates, linhaDoPix, motivoDoPix, paraEntregar, pedidoDaChave, pixEmOrdem, pixLiberado, quandoTexto, reais } from '../../lib/clube/tela.js';
import { valeAteTexto } from '../../lib/clube/pontos.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { BOTAO_CHEIO, BOTAO_CONTORNO, SETA } from '../financeiro/estilos.js';
import { Confirmar } from './Confirmar.jsx';
import { CAMPO, CARTAO } from './estilos.js';
import { Mini, TituloDoCartao, Vazio } from './partes.jsx';

const NOME = 'rounded outline-none hover:underline focus-visible:anel-foco';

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
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <section className={CARTAO} aria-label="Para entregar">
        <TituloDoCartao
          acao={(
            <label className="relative w-full sm:w-[260px]">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground" />
              <input type="search" name="busca-do-clube" autoComplete="off" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Código ou nome do aluno" placeholder="Código ou nome do aluno" className={cn(CAMPO, 'pl-9')} />
            </label>
          )}
        >
          Para entregar
        </TituloDoCartao>
        {(visiveis.length > 0 || feitos.length > 0) && (
          <ul className="m-0 list-none p-0">
            {visiveis.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-border px-6 py-3.5">
                <Mini desenho={r.desenho} />
                <div className="min-w-[150px] flex-1">
                  <p className="m-0 text-[14.5px] font-semibold">{r.premioNome}</p>
                  <p className="m-0 mt-0.5 text-[13px] text-muted-foreground"><LeadLink leadId={r.leadId} className={NOME}>{r.nome}</LeadLink>, {quandoTexto(r.dia, hojeDia)}. {valeAteTexto(r)}.</p>
                </div>
                <span className="font-display text-[20px] font-bold tabular-nums tracking-[.12em]" aria-label={`Código ${String(r.codigo).split('').join(' ')}`}>{r.codigo}</span>
                <button type="button" onClick={() => agir('clube-entregar', r, `${r.premioNome} entregue.`)} aria-disabled={fazendo === r.id || undefined} aria-label={`Entregar ${r.premioNome} para ${r.nome}`} className={cn(BOTAO_CHEIO, 'w-[96px] justify-center')}>{fazendo === r.id ? 'Salvando…' : 'Entregar'}</button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" aria-label={`Mais opções do código de ${r.nome}`} className={cn(SETA, '-ml-2 -mr-2')}><MoreHorizontal className="size-4" aria-hidden="true" /></button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="border-border">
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
              </li>
            ))}
            {feitos.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-t border-border px-6 py-3.5">
                <Mini desenho={r.desenho} className="opacity-60" />
                <div className="min-w-[150px] flex-1">
                  <p className="m-0 text-[14.5px] font-semibold text-muted-foreground">{r.premioNome}</p>
                  <p className="m-0 mt-0.5 text-[13px] text-muted-foreground"><LeadLink leadId={r.leadId} className={NOME}>{r.nome}</LeadLink>{r.entreguePorNome ? `. Entregue por ${firstName(r.entreguePorNome)}.` : '.'}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300"><Check className="size-4" aria-hidden="true" />Entregue hoje</span>
                <button type="button" onClick={() => agir('clube-desfazer', r, 'Entrega desfeita.')} aria-disabled={fazendo === r.id || undefined} aria-label={`Desfazer a entrega de ${r.premioNome} para ${r.nome}`} className={cn(BOTAO_CONTORNO, 'w-[96px] justify-center')}>Desfazer</button>
              </li>
            ))}
          </ul>
        )}
        {busca && !visiveis.length && !feitos.length && <Vazio>Nenhum código com “{busca}”.</Vazio>}
        {!busca && !fila.length && !entregues.length && <Vazio>Nada para entregar agora. Quando um aluno trocar os pontos, o código aparece aqui.</Vazio>}
      </section>

      <section className={CARTAO} aria-label="Pix a pagar">
        <TituloDoCartao sub="Quem paga é a academia, pelo banco. Aqui você só marca.">Pix a pagar</TituloDoCartao>
        {!pix.length && <Vazio>Nenhum Pix esperando.</Vazio>}
        {pixEmOrdem(pix).map((p) => {
          const pode = pixLiberado(p, hojeDia);
          const contato = contactOf(leads.get(p.leadId));
          const abrir = (href) => {
            if (!href) { toast.warning(`${p.leadNome} está sem WhatsApp cadastrado.`); return; }
            window.open(href, '_blank', 'noopener,noreferrer');
          };
          const mensagem = pedidoDaChave(p, firstName(contato?.name || p.leadNome));
          return (
            <div key={p.id} className="border-t border-border px-6 py-4">
              <div className="flex items-baseline justify-between gap-3">
                <LeadLink leadId={p.leadId} className={cn(NOME, 'text-[14.5px] font-semibold')}>{p.leadNome}</LeadLink>
                <p className="m-0 whitespace-nowrap font-display text-[20px] font-bold tabular-nums">{reais(p.valorCentavos)}</p>
              </div>
              <p className="m-0 mt-0.5 text-[13px] text-muted-foreground">{motivoDoPix(p)}.</p>
              <p className={cn('m-0 mt-1.5 text-[13px] font-medium', pode ? 'text-emerald-700 dark:text-emerald-300' : 'text-muted-foreground')}>{linhaDoPix(p, hojeDia)}</p>
              {pode && podePagar && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <ConversarMenu
                    rotulo="Pedir a chave"
                    triggerClassName={BOTAO_CONTORNO}
                    onWhatsapp={() => abrir(whatsappHref(contato?.phone, mensagem))}
                    onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato?.phone, mensagem)) : null}
                  />
                  <button
                    type="button"
                    className={BOTAO_CHEIO}
                    onClick={() => setPedido({
                      titulo: `Já pagou ${reais(p.valorCentavos)} para ${firstName(p.leadNome)}?`,
                      texto: 'Marque só depois de fazer o Pix no seu banco. O aluno passa a ver no app que recebeu, e isso não tem desfazer.',
                      botao: 'Sim, já paguei',
                      fazer: confirmado('clube-pix-pago', p.id, 'Pix marcado como pago.'),
                    })}
                  >
                    Marcar como pago
                  </button>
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
