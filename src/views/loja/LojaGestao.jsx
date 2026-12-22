import { ArrowRight, ReceiptText } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useEmissor } from '../../hooks/useEmissor.js';
import { ACTIONS, can, isGestor } from '../../lib/acesso.js';
import { configNotaFiscal } from '../../lib/notaFiscal/config.js';
import { gravarConfigNota } from '../../lib/notaFiscalWrites.js';
import { hrefFor } from '../../lib/routes.js';
import { ChaveDaEmissao, SituacaoDaNota } from './EmissaoDaNota.jsx';
import { BOTAO_DA_LOJA, LINK_DA_LOJA } from './lojaEstilos.js';
import { CartaoDoProduto, HeroDaLoja } from './LojaPartes.jsx';
import { NotaFiscalPagina } from './NotaFiscalPagina.jsx';

// A Loja da STRONIX Gestão (Johnny, 22/12/2026: "dentro de loja, tu deixa a
// parte de desligar e ligar, que fica mais prático para o gestor"). Hoje só a
// nota fiscal de serviço: a chave já está no cartão da vitrine, e a página do
// produto tem a chave e a configuração. A configuração chega ao vivo pelo
// GeneralConfigContext; a do emissor é perguntada uma vez, ao abrir a Loja.
export function LojaGestao({ db, appUser, tenantId, pagina }) {
  const toast = useToast();
  const emissor = useEmissor();
  const lido = useGeneralConfig()?.financeiro;
  const cfg = lido?.notaFiscal ?? configNotaFiscal(null);
  const gestor = isGestor(appUser);
  const vitrineHref = hrefFor(tenantId, 'loja');
  const notasHref = cfg.desde && can(appUser, ACTIONS.TELA_FINANCEIRO) ? hrefFor(tenantId, 'financeiro', { sub: 'notas' }) : null;
  const salvar = async (campo, valor) => {
    await gravarConfigNota({ db, campo, valor, appUser });
    toast.success('Salvo.');
  };

  if (lido?.erro) return <p role="alert" className="mx-auto max-w-[1180px] rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-rose-700 dark:text-rose-300">Não deu para ler a configuração da nota fiscal. Recarregue a página.</p>;
  if (!lido || lido.pronta === false) return <p className="mx-auto max-w-[1180px] rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-muted-foreground">Carregando a Loja…</p>;
  if (pagina === 'notaFiscal') return <NotaFiscalPagina cfg={cfg} emissor={emissor} onSalvar={salvar} gestor={gestor} vitrineHref={vitrineHref} notasHref={notasHref} />;

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-8">
      <HeroDaLoja
        loja="Loja da STRONIX Gestão"
        titulo="As ferramentas da sua academia."
        texto="Você liga, desliga e configura cada uma por aqui, num lugar só."
      />
      <CartaoDoProduto
        icone={<ReceiptText size={26} aria-hidden="true" />}
        iconeClasse="bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
        nome="Nota fiscal"
        tipo="Nota de serviço automática"
        canto={gestor ? <ChaveDaEmissao cfg={cfg} emissor={emissor} /> : (
          <span className={cn('whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold', cfg.ligada ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-muted text-muted-foreground')}>
            {cfg.ligada ? 'Ligada' : 'Desligada'}
          </span>
        )}
        texto="A nota de serviço sai sozinha a cada recebimento, no valor que entrou."
        itens={['No cartão parcelado, uma nota por repasse da maquininha', 'Você escolhe em quais formas de pagamento a nota sai', 'PDF e XML de cada nota, e a planilha do mês para o contador']}
        imagem="/loja/nota-fiscal/notas"
        imagemClasse="from-brand-50 to-violet-50 dark:from-brand-600/15 dark:to-violet-500/10"
      >
        <SituacaoDaNota cfg={cfg} emissor={emissor} />
        <div className="mt-auto flex flex-wrap items-start gap-4 pt-2">
          <AppLink to={hrefFor(tenantId, 'loja', { sub: 'notaFiscal' })} className={BOTAO_DA_LOJA}>
            Configurar <ArrowRight className="size-4" aria-hidden="true" />
          </AppLink>
          {notasHref && <AppLink to={notasHref} className={LINK_DA_LOJA}>Ver as notas <ArrowRight className="size-4" aria-hidden="true" /></AppLink>}
        </div>
      </CartaoDoProduto>
    </div>
  );
}
