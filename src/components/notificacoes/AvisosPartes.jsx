// As peças dos avisos, usadas pelo sino, pelo Início e pelo pop-up. Só desenho:
// a ordem, os textos e os destinos chegam prontos de lib/avisosTela.js.
import { useState } from 'react';
import { ArrowLeftRight, Cake, CalendarClock, ChevronDown, ChevronRight, Handshake, PlugZap, ReceiptText, Trophy, UserRoundPlus, UserX, WalletCards } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { tempoRelativo } from '../../lib/avisosTela.js';
import { AppLink, LeadLink } from '../nav/AppLink.jsx';

const VERDE = 'linear-gradient(180deg,#4cd964,#28b34a)';
const VERMELHO = 'linear-gradient(180deg,#ff6259,#e8332a)';
const LARANJA = 'linear-gradient(180deg,#ffb340,#f58a00)';
const AZUL = 'linear-gradient(180deg,#5a8bff,#2b59ff)';
const ROXO = 'linear-gradient(180deg,#c07cf0,#9a4fd8)';
const ROSA = 'linear-gradient(180deg,#ff6b8f,#ee3a68)';
const VISUAL = {
  'a-vencer': { fundo: LARANJA, Icon: CalendarClock },
  vencida: { fundo: VERMELHO, Icon: WalletCards },
  'pagar-atrasada': { fundo: VERMELHO, Icon: ReceiptText },
  'pagar-hoje': { fundo: LARANJA, Icon: ReceiptText },
  indicacao: { fundo: VERDE, Icon: Handshake },
  transferencia: { fundo: AZUL, Icon: UserRoundPlus },
  venda: { fundo: AZUL, Icon: ArrowLeftRight },
  cancelar: { fundo: ROSA, Icon: UserX },
  catraca: { fundo: VERMELHO, Icon: PlugZap },
  meta: { fundo: VERDE, Icon: Trophy },
  aniversario: { fundo: ROXO, Icon: Cake },
};

const LINHA = 'flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none';
const TOQUE = 'transition hover:bg-black/[0.03] focus-visible:anel-foco focus-visible:ring-inset dark:hover:bg-white/[0.05]';
const FIO = 'border-black/[0.06] dark:border-white/[0.08]';

// O quadradinho colorido com o ícone, como o de um aplicativo.
export function AvisoIcone({ tipo, size = 36 }) {
  const { fundo, Icon } = VISUAL[tipo];
  return (
    <span aria-hidden="true" className="grid shrink-0 place-items-center text-white" style={{ width: size, height: size, borderRadius: size * 0.27, background: fundo }}>
      <Icon size={Math.round(size * 0.54)} strokeWidth={2} />
    </span>
  );
}

const NaoLida = () => (
  <span className="size-2 shrink-0 self-center rounded-full bg-brand-600 dark:bg-brand-400"><span className="sr-only">Não lida.</span></span>
);

function Conteudo({ aviso, agora }) {
  return (
    <>
      <AvisoIcone tipo={aviso.tipo} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="line-clamp-2 min-w-0 flex-1 text-[13.5px] font-semibold leading-snug text-foreground">{aviso.titulo}</span>
          {aviso.at && <span className="shrink-0 text-[12px] text-muted-foreground">{tempoRelativo(aviso.at, agora)}</span>}
          {aviso.nova && <NaoLida />}
        </span>
        {aviso.texto && <span className="num mt-px line-clamp-2 text-[12.5px] leading-snug text-muted-foreground">{aviso.texto}</span>}
      </span>
    </>
  );
}

// Com destino, a linha é link de verdade: Ctrl+clique abre em outra aba e o sino
// continua aberto. Sem destino, é só texto.
export function AvisoLinha({ aviso, onNavigate, className, agora }) {
  const conteudo = <Conteudo aviso={aviso} agora={agora} />;
  if (aviso.leadId) return <LeadLink leadId={aviso.leadId} onNavigate={onNavigate} className={cn(LINHA, TOQUE, className)}>{conteudo}</LeadLink>;
  if (aviso.href) return <AppLink to={aviso.href} onNavigate={onNavigate} className={cn(LINHA, TOQUE, className)}>{conteudo}</AppLink>;
  return <div className={cn(LINHA, className)}>{conteudo}</div>;
}

// Uma linha com o total, que abre a lista. As parcelas mostram as primeiras e
// levam ao Financeiro; a transferência em lote diz quantas pessoas faltam.
const NA_PILHA = 4;
// `plana` é a linha do Início, sem cartão nem pilha desenhada.
export function AvisoPilha({ aviso, onNavigate, agora, plana = false }) {
  const [aberta, setAberta] = useState(false);
  const itens = aviso.itens.slice(0, NA_PILHA);
  const resto = (aviso.total ?? aviso.itens.length) - itens.length;
  const empilha = !plana && !aberta && (aviso.total ?? aviso.itens.length) > 1;
  return (
    <div className={cn('relative', empilha && 'mb-2.5')}>
      {empilha && (
        <>
          <span aria-hidden="true" className="aviso-cartao absolute inset-x-6 -bottom-2.5 h-6 rounded-[14px] opacity-60" />
          <span aria-hidden="true" className="aviso-cartao absolute inset-x-3 -bottom-[5px] h-6 rounded-[15px] opacity-85" />
        </>
      )}
      <div className={cn('relative overflow-hidden', plana ? 'rounded-xl' : 'aviso-cartao rounded-[18px]', empilha && 'aviso-solido')}>
        <button type="button" aria-expanded={aberta} onClick={() => setAberta(!aberta)} className={cn(LINHA, TOQUE)}>
          <Conteudo aviso={aviso} agora={agora} />
          <ChevronDown aria-hidden="true" size={16} className={cn('shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} />
        </button>
        {aberta && (
          <div className={cn('border-t', FIO)}>
            <ul>
              {itens.map((i) => {
                const classes = 'flex items-center gap-3 rounded-lg py-2 pr-3 outline-none hover:opacity-70 focus-visible:anel-foco focus-visible:ring-inset';
                const dentro = (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-foreground">{i.nome}</span>
                      <span className="num block truncate text-[12px] text-muted-foreground">{i.detalhe}</span>
                    </span>
                    {i.valor && <span className="num text-[13px] font-semibold text-foreground">{i.valor}</span>}
                  </>
                );
                return (
                  <li key={i.id} className={cn('ml-[60px] border-b last:border-b-0', FIO)}>
                    {i.leadId
                      ? <LeadLink leadId={i.leadId} onNavigate={onNavigate} className={classes}>{dentro}</LeadLink>
                      : <AppLink to={i.href} onNavigate={onNavigate} className={classes}>{dentro}</AppLink>}
                  </li>
                );
              })}
            </ul>
            {aviso.hrefDaLista ? (
              <AppLink to={aviso.hrefDaLista} onNavigate={onNavigate} className={cn('flex items-center justify-between border-t py-2.5 pl-[60px] pr-3 text-[13px] font-semibold text-brand-600 outline-none hover:opacity-80 focus-visible:anel-foco focus-visible:ring-inset dark:text-brand-300', FIO)}>
                {resto > 0 ? `${aviso.acao} (mais ${resto})` : aviso.acao}
                <ChevronRight aria-hidden="true" size={15} />
              </AppLink>
            ) : resto > 0 && (
              <p className={cn('border-t py-2.5 pl-[60px] pr-3 text-[12.5px] text-muted-foreground', FIO)}>
                {aviso.tipo === 'transferencia' ? `E mais ${resto} na sua carteira.` : `E mais ${resto} para receber.`}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function AvisoGrupo({ grupo, onNavigate }) {
  const pilhas = grupo.itens.filter((a) => a.itens);
  const linhas = grupo.itens.filter((a) => !a.itens);
  return (
    <section aria-labelledby={`avisos-${grupo.id}`}>
      <h3 id={`avisos-${grupo.id}`} className="px-2 pb-1.5 pt-3 text-[13px] font-semibold text-muted-foreground">{grupo.titulo}</h3>
      <div className="flex flex-col gap-2">
        {pilhas.map((a) => <AvisoPilha key={a.key} aviso={a} onNavigate={onNavigate} />)}
        {linhas.length > 0 && (
          <div className="aviso-cartao divide-y divide-black/[0.06] overflow-hidden rounded-[18px] dark:divide-white/[0.08]">
            {linhas.map((a) => <AvisoLinha key={a.key} aviso={a} onNavigate={onNavigate} />)}
          </div>
        )}
      </div>
    </section>
  );
}
