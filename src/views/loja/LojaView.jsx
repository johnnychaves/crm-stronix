import { ArrowRight, Check, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StronizapMark } from '@/components/brand/StronizapMark.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLoja } from '../../hooks/useLoja.js';
import { hrefFor } from '../../lib/routes.js';
import { ESTADO_DA_LOJA, canceladoAte, estadoDaLoja, precoTexto, seloDoEstado, usuariosTexto } from '../../lib/loja.js';
import { StronizapPagina } from './StronizapPagina.jsx';
import { StronizapAcao } from './StronizapAcao.jsx';

// A Loja do Stronilead (mockup aprovado pelo Johnny em 11/12/2026): a vitrine
// com um cartão por produto e a página de cada um. Hoje só o Stronizap, sem
// cartão "Em breve" (Johnny, 11/12/2026). A situação vem do servidor
// (api/_loja.js) e é lida uma vez, na abertura.
export function LojaView({ tenantId, sub }) {
  const loja = useLoja(tenantId);
  const vitrineHref = hrefFor(tenantId, 'loja');
  const stronizapHref = hrefFor(tenantId, 'loja', { sub: 'stronizap' });
  if (sub === 'stronizap') return <StronizapPagina loja={loja} vitrineHref={vitrineHref} />;
  return <Vitrine loja={loja} stronizapHref={stronizapHref} />;
}

const SELO_TOM = {
  [ESTADO_DA_LOJA.TESTE]: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  [ESTADO_DA_LOJA.ATIVA]: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  [ESTADO_DA_LOJA.BLOQUEADA]: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  [ESTADO_DA_LOJA.SUSPENSA]: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  [ESTADO_DA_LOJA.DESLIGADA]: 'bg-muted text-muted-foreground',
};

function Vitrine({ loja, stronizapHref }) {
  const estado = estadoDaLoja(loja.dados, { carregando: loja.carregando, erro: loja.erro });
  const plano = loja.dados?.oferta?.plano;
  const preco = plano ? precoTexto(plano.precoMensalCentavos) : null;
  const temConta = [ESTADO_DA_LOJA.TESTE, ESTADO_DA_LOJA.ATIVA, ESTADO_DA_LOJA.BLOQUEADA, ESTADO_DA_LOJA.SUSPENSA, ESTADO_DA_LOJA.DESLIGADA].includes(estado);

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-8">
      <section className="relative overflow-hidden rounded-3xl bg-ink-900 px-8 py-9 text-white">
        <div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full bg-brand-600/30 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 right-40 size-72 rounded-full bg-accent-500/20 blur-3xl" />
        <div className="relative max-w-[620px]">
          <p className="text-[13px] font-medium text-brand-300">Loja do Stronilead</p>
          <h1 className="mt-2 font-display text-[34px] font-bold leading-[1.1] tracking-tight">
            Mais ferramentas para sua academia vender mais.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-white/70">
            Produtos que já nascem ligados ao seu CRM. Você testa sem pagar e liga sem configurar nada.
          </p>
        </div>
      </section>

      <article className="relative flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm lg:flex-row">
        <div className="flex flex-1 flex-col gap-4 p-7">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-12 place-items-center rounded-2xl bg-[#25D366]/12 ring-1 ring-[#25D366]/25">
              <StronizapMark size={30} />
            </span>
            <div>
              <h2 className="font-display text-[22px] font-bold tracking-tight">Stronizap</h2>
              <p className="text-[13px] text-muted-foreground">Atendimento por WhatsApp</p>
            </div>
            {estado !== ESTADO_DA_LOJA.CARREGANDO && estado !== ESTADO_DA_LOJA.FECHADA && estado !== ESTADO_DA_LOJA.ERRO && (
              <span className={cn('ml-auto whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold', (canceladoAte(estado, loja.dados) ? SELO_TOM[ESTADO_DA_LOJA.TESTE] : SELO_TOM[estado]) || 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300')}>
                {seloDoEstado(estado, loja.dados)}
              </span>
            )}
          </div>
          <p className="text-[14.5px] leading-relaxed text-foreground/85">
            Toda a equipe atendendo no mesmo número, com a ficha do Stronilead ao lado de cada conversa. Agende aula experimental sem sair do WhatsApp.
          </p>
          <ul className="flex flex-col gap-2 text-[13.5px]">
            {['Toda a equipe no mesmo número de WhatsApp', 'Cartão do lead e do cliente em cada conversa', 'Agenda a aula e já cai na Meta diária'].map((t) => (
              <li key={t} className="flex items-center gap-2"><Check className="size-4 text-emerald-600 dark:text-emerald-400" />{t}</li>
            ))}
          </ul>
          {preco && !temConta && (
            <p className="text-[13.5px] text-muted-foreground">
              Depois do teste, <strong className="text-foreground">{preco} por mês</strong> no plano {plano.nome}
              {usuariosTexto(plano) ? `, ${usuariosTexto(plano)}` : ''}, no mesmo boleto do Stronilead.
            </p>
          )}
          <div className="mt-auto flex flex-wrap items-start gap-4 pt-2">
            {temConta ? (
              <StronizapAcao loja={loja} tom="azul" gerenciar />
            ) : (
              <AppLink
                to={stronizapHref}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-5 text-[14px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(43,89,255,.65)] hover:bg-brand-700 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Conhecer o Stronizap <ArrowRight className="size-4" />
              </AppLink>
            )}
            {temConta && (
              <AppLink to={stronizapHref} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-2 text-[13.5px] font-medium text-muted-foreground hover:text-foreground focus-visible:anel-foco">
                Ver o que ele faz <ArrowRight className="size-4" />
              </AppLink>
            )}
          </div>
        </div>
        <div className="relative hidden w-[46%] shrink-0 overflow-hidden bg-gradient-to-br from-emerald-50 to-brand-50 lg:block dark:from-emerald-500/10 dark:to-brand-600/10">
          <img src="/loja/stronizap/chat-light.png" alt="" className="absolute left-8 top-8 w-[980px] max-w-none rounded-xl border border-border shadow-xl dark:hidden" />
          <img src="/loja/stronizap/chat-dark.png" alt="" className="absolute left-8 top-8 hidden w-[980px] max-w-none rounded-xl border border-border shadow-xl dark:block" />
        </div>
      </article>

      <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <Sparkles className="size-4" /> Quer uma ferramenta que ainda não está aqui? Fale com a gente pelo Suporte.
      </p>
    </div>
  );
}
