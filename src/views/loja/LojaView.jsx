import { ArrowRight, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StronizapMark } from '@/components/brand/StronizapMark.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLoja } from '../../hooks/useLoja.js';
import { hrefFor } from '../../lib/routes.js';
import { ESTADO_DA_LOJA, canceladoAte, estadoDaLoja, lojaDaGestao, paginaDaLoja, precoTexto, seloDoEstado, usuariosTexto } from '../../lib/loja.js';
import { LojaGestao } from './LojaGestao.jsx';
import { BOTAO_DA_LOJA, LINK_DA_LOJA } from './lojaEstilos.js';
import { CartaoDoProduto, HeroDaLoja } from './LojaPartes.jsx';
import { StronizapPagina } from './StronizapPagina.jsx';
import { StronizapAcao } from './StronizapAcao.jsx';

// A Loja: a vitrine com um cartão por produto e a página de cada um. Cada
// sistema tem a dele: o Stronizap no Stronilead, a nota fiscal na STRONIX Gestão.
export function LojaView({ tenantId, sub, db, appUser }) {
  const pagina = paginaDaLoja(appUser, sub);
  if (lojaDaGestao(appUser)) return <LojaGestao db={db} appUser={appUser} tenantId={tenantId} pagina={pagina} />;
  return <LojaStronilead tenantId={tenantId} pagina={pagina} />;
}

// A Loja do Stronilead (mockup aprovado pelo Johnny em 11/12/2026). Hoje só o
// Stronizap, sem cartão "Em breve" (Johnny, 11/12/2026). A situação vem do
// servidor (api/_loja.js) e é lida uma vez, na abertura.
function LojaStronilead({ tenantId, pagina }) {
  const loja = useLoja(tenantId);
  const vitrineHref = hrefFor(tenantId, 'loja');
  const stronizapHref = hrefFor(tenantId, 'loja', { sub: 'stronizap' });
  if (pagina === 'stronizap') return <StronizapPagina loja={loja} vitrineHref={vitrineHref} />;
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
      <HeroDaLoja
        loja="Loja do Stronilead"
        titulo="Mais ferramentas para sua academia vender mais."
        texto="Produtos que já nascem ligados ao seu CRM. Você testa sem pagar e liga sem configurar nada."
      />

      <CartaoDoProduto
        icone={<StronizapMark size={30} />}
        iconeClasse="bg-[#25D366]/12 ring-1 ring-[#25D366]/25"
        nome="Stronizap"
        tipo="Atendimento por WhatsApp"
        canto={estado !== ESTADO_DA_LOJA.CARREGANDO && estado !== ESTADO_DA_LOJA.FECHADA && estado !== ESTADO_DA_LOJA.ERRO && (
          <span className={cn('whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold', (canceladoAte(estado, loja.dados) ? SELO_TOM[ESTADO_DA_LOJA.TESTE] : SELO_TOM[estado]) || 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300')}>
            {seloDoEstado(estado, loja.dados)}
          </span>
        )}
        texto="Toda a equipe atendendo no mesmo número, com a ficha do Stronilead ao lado de cada conversa. Agende aula experimental sem sair do WhatsApp."
        itens={['Toda a equipe no mesmo número de WhatsApp', 'Cartão do lead e do cliente em cada conversa', 'Agenda a aula e já cai na Meta diária']}
        imagem="/loja/stronizap/chat"
        imagemClasse="from-emerald-50 to-brand-50 dark:from-emerald-500/10 dark:to-brand-600/10"
      >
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
            <AppLink to={stronizapHref} className={BOTAO_DA_LOJA}>
              Conhecer o Stronizap <ArrowRight className="size-4" />
            </AppLink>
          )}
          {temConta && (
            <AppLink to={stronizapHref} className={LINK_DA_LOJA}>
              Ver o que ele faz <ArrowRight className="size-4" />
            </AppLink>
          )}
        </div>
      </CartaoDoProduto>

      <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
        <Sparkles className="size-4" /> Quer uma ferramenta que ainda não está aqui? Fale com a gente pelo Suporte.
      </p>
    </div>
  );
}
