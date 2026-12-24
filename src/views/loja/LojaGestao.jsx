import { ArrowRight, ClipboardList, Gift, ReceiptText, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useConfigDaComunidade } from '../../hooks/useComunidade.js';
import { useEmissor } from '../../hooks/useEmissor.js';
import { ACTIONS, can, isGestor } from '../../lib/acesso.js';
import { configNotaFiscal } from '../../lib/notaFiscal/config.js';
import { gravarConfigNota } from '../../lib/notaFiscalWrites.js';
import { hrefFor } from '../../lib/routes.js';
import { ChaveDaComunidade } from './ChaveDaComunidade.jsx';
import { ChaveDasPesquisas } from './ChaveDasPesquisas.jsx';
import { ChaveDoClube } from './ChaveDoClube.jsx';
import { ComunidadePagina } from './ComunidadePagina.jsx';
import { ChaveDaEmissao, SituacaoDaNota } from './EmissaoDaNota.jsx';
import { BOTAO_DA_LOJA, LINK_DA_LOJA } from './lojaEstilos.js';
import { CartaoDoProduto, HeroDaLoja } from './LojaPartes.jsx';
import { NotaFiscalPagina } from './NotaFiscalPagina.jsx';

// A Loja da STRONIX Gestão (Johnny, 22/12/2026: "dentro de loja, tu deixa a
// parte de desligar e ligar, que fica mais prático para o gestor"): as
// Pesquisas dos alunos e o Clube de recompensas, com a chave e a tela própria, e
// a nota fiscal de serviço, com a chave no cartão e a página de configuração. As
// três chegam ao vivo pelo GeneralConfigContext; a do emissor é perguntada uma vez, ao abrir a Loja.
export function LojaGestao({ db, appUser, tenantId, pagina }) {
  const toast = useToast();
  const emissor = useEmissor();
  const { financeiro: lido, pesquisas, clube } = useGeneralConfig() ?? {};
  const comunidade = useConfigDaComunidade(db);
  const cfg = lido?.notaFiscal ?? configNotaFiscal(null);
  const gestor = isGestor(appUser);
  const vitrineHref = hrefFor(tenantId, 'loja');
  const notasHref = cfg.desde && can(appUser, ACTIONS.TELA_FINANCEIRO) ? hrefFor(tenantId, 'financeiro', { sub: 'notas' }) : null;
  const salvar = async (campo, valor) => {
    await gravarConfigNota({ db, campo, valor, appUser });
    toast.success('Salvo.');
  };

  // Sem a configuração da nota lida, só o cartão dela espera: o resto da Loja
  // continua funcionando.
  const aviso = lido?.erro
    ? <p role="alert" className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-rose-700 dark:text-rose-300">Não deu para ler a configuração da nota fiscal. Recarregue a página.</p>
    : !lido || lido.pronta === false
      ? <p className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] text-muted-foreground">Carregando a nota fiscal…</p>
      : null;
  if (pagina === 'comunidade') {
    return <ComunidadePagina db={db} appUser={appUser} config={comunidade} gestor={gestor} vitrineHref={vitrineHref} />;
  }
  if (pagina === 'notaFiscal') {
    return aviso
      ? <div className="mx-auto max-w-[1180px]">{aviso}</div>
      : <NotaFiscalPagina cfg={cfg} emissor={emissor} onSalvar={salvar} gestor={gestor} vitrineHref={vitrineHref} notasHref={notasHref} />;
  }

  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-8">
      <HeroDaLoja
        loja="Loja da STRONIX Gestão"
        titulo="As ferramentas da sua academia."
        texto="Você liga, desliga e configura cada uma por aqui, num lugar só."
      />
      <CartaoDasPesquisas db={db} appUser={appUser} tenantId={tenantId} gestor={gestor} pesquisas={pesquisas} />
      <CartaoDoClube db={db} appUser={appUser} tenantId={tenantId} gestor={gestor} clube={clube} />
      <CartaoDaComunidade db={db} appUser={appUser} tenantId={tenantId} gestor={gestor} comunidade={comunidade} />
      {aviso ?? <CartaoDoProduto
        icone={<ReceiptText size={26} aria-hidden="true" />}
        iconeClasse="bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"
        nome="Nota fiscal"
        tipo="Nota de serviço automática"
        canto={gestor ? <ChaveDaEmissao cfg={cfg} emissor={emissor} /> : <Selo ligada={cfg.ligada} />}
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
      </CartaoDoProduto>}
    </div>
  );
}

const Selo = ({ ligada, textos = ['Ligada', 'Desligada'] }) => (
  <span className={cn('whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-semibold', ligada ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-muted text-muted-foreground')}>
    {textos[ligada ? 0 : 1]}
  </span>
);

// As Pesquisas dos alunos (Johnny, 22/12/2026: "ela vai ser ativada na loja
// também"). A chave é só do gestor, como a da nota.
function CartaoDasPesquisas({ db, appUser, tenantId, gestor, pesquisas }) {
  const pronta = Boolean(pesquisas?.pronta) && !pesquisas.erro;
  const ligada = Boolean(pesquisas?.ligada);
  const situacao = pesquisas?.erro
    ? 'Não deu para ler se as Pesquisas estão ligadas. Recarregue a página.'
    : !pronta ? 'Lendo a situação…'
      : ligada ? 'Ligada. As pesquisas estão no menu Pesquisas.'
        : gestor ? 'Desligada. Ligue para o menu Pesquisas aparecer.' : 'Desligada. Quem liga é o gestor.';
  return (
    <CartaoDoProduto
      icone={<ClipboardList size={26} aria-hidden="true" />}
      iconeClasse="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
      nome="Pesquisas"
      tipo="A nota dos alunos, pelo app"
      canto={pronta && (gestor ? <ChaveDasPesquisas db={db} appUser={appUser} ligada={ligada} /> : <Selo ligada={ligada} />)}
      texto="O aluno avalia o professor e a academia de 0 a 10 no app do STRONIX Coach, e o resultado aparece no menu Pesquisas."
      itens={['A nota do professor entra sozinha na carteira dele', 'Quanto os alunos recomendariam a academia, pesquisa a pesquisa', 'Os comentários, com o nome de quem escreveu, só para a gestão']}
      imagem="/loja/pesquisas/pesquisas"
      imagemClasse="from-emerald-50 to-brand-50 dark:from-emerald-500/10 dark:to-brand-600/15"
    >
      <p role={pesquisas?.erro ? 'alert' : undefined} className={cn('m-0 rounded-xl bg-muted px-3.5 py-2.5 text-[13px] font-medium', ligada && 'text-emerald-700 dark:text-emerald-300', pesquisas?.erro && 'text-rose-700 dark:text-rose-300')}>{situacao}</p>
      {ligada && can(appUser, ACTIONS.PESQUISAS_MONTAR) && (
        <div className="mt-auto flex flex-wrap items-start gap-4 pt-2">
          <AppLink to={hrefFor(tenantId, 'pesquisas')} className={BOTAO_DA_LOJA}>Abrir as Pesquisas <ArrowRight className="size-4" aria-hidden="true" /></AppLink>
        </div>
      )}
    </CartaoDoProduto>
  );
}

// O Clube de recompensas do app do aluno (Johnny, 23/12/2026). Desligado, a tela
// abre do mesmo jeito, para montar os prêmios antes de o aluno ver.
function CartaoDoClube({ db, appUser, tenantId, gestor, clube }) {
  const pronta = Boolean(clube?.pronta) && !clube.erro;
  const ligada = Boolean(clube?.ligada);
  const situacao = clube?.erro
    ? 'Não deu para ler se o Clube está ligado. Recarregue a página.'
    : !pronta ? 'Lendo a situação…'
      : ligada ? 'Ligado. Os alunos veem o Clube no app.'
        : gestor ? 'Desligado. Monte os prêmios antes e ligue quando estiver pronto.' : 'Desligado. Quem liga é o gestor.';
  return (
    <CartaoDoProduto
      icone={<Gift size={26} aria-hidden="true" />}
      iconeClasse="bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"
      nome="Clube de recompensas"
      tipo="Pontos e prêmios, pelo app"
      canto={pronta && (gestor ? <ChaveDoClube db={db} appUser={appUser} ligada={ligada} /> : <Selo ligada={ligada} textos={['Ligado', 'Desligado']} />)}
      texto="O aluno indica amigos e treina, ganha pontos e troca por prêmios na recepção."
      itens={['Pontos por indicar e pela frequência do mês, com os valores que você escolher', 'Pix para quem indica um amigo que fecha o plano de 12 meses', 'O aluno mostra um código de 4 números, e a recepção entrega']}
      imagem="/loja/clube/clube"
      imagemClasse="from-violet-50 to-brand-50 dark:from-violet-500/10 dark:to-brand-600/15"
    >
      <p role={clube?.erro ? 'alert' : undefined} className={cn('m-0 rounded-xl bg-muted px-3.5 py-2.5 text-[13px] font-medium', ligada && 'text-emerald-700 dark:text-emerald-300', clube?.erro && 'text-rose-700 dark:text-rose-300')}>{situacao}</p>
      {can(appUser, ACTIONS.CLUBE_ENTREGAR) && (
        <div className="mt-auto flex flex-wrap items-start gap-4 pt-2">
          <AppLink to={hrefFor(tenantId, 'clube', ligada ? undefined : { sub: 'premios' })} className={BOTAO_DA_LOJA}>{ligada ? 'Abrir o Clube' : 'Montar o Clube'} <ArrowRight className="size-4" aria-hidden="true" /></AppLink>
        </div>
      )}
    </CartaoDoProduto>
  );
}

// A Comunidade do app do aluno (Johnny, 24/12/2026). A página abre desligada,
// para escrever a meta e o prêmio antes.
function CartaoDaComunidade({ db, appUser, tenantId, gestor, comunidade }) {
  const { ligada, erro } = comunidade;
  const pronta = comunidade.pronta && !erro;
  const situacao = erro
    ? 'Não deu para ler se a Comunidade está ligada. Recarregue a página.'
    : !pronta ? 'Lendo a situação…'
      : ligada ? 'Ligada. Os alunos veem a Comunidade no app.'
        : gestor ? 'Desligada. Escreva a meta e o prêmio antes de ligar.' : 'Desligada. Quem liga é o gestor.';
  return (
    <CartaoDoProduto
      icone={<Users size={26} aria-hidden="true" />}
      iconeClasse="bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
      nome="Comunidade"
      tipo="Meta e ranking, pelo app"
      canto={pronta && (gestor ? <ChaveDaComunidade db={db} appUser={appUser} ligada={ligada} /> : <Selo ligada={ligada} />)}
      texto="A academia inteira soma treinos para a mesma meta do mês, e quem mais veio aparece no ranking."
      itens={['Meta do mês com o prêmio que você escolher, para todos', 'Ranking de presença pela catraca, que zera todo dia 1º', 'Os colegas aplaudem as conquistas uns dos outros']}
      imagem="/loja/comunidade/comunidade"
      imagemClasse="from-emerald-50 to-brand-50 dark:from-emerald-500/10 dark:to-brand-600/15"
    >
      <p role={erro ? 'alert' : undefined} className={cn('m-0 rounded-xl bg-muted px-3.5 py-2.5 text-[13px] font-medium', ligada && 'text-emerald-700 dark:text-emerald-300', erro && 'text-rose-700 dark:text-rose-300')}>{situacao}</p>
      <div className="mt-auto flex flex-wrap items-start gap-4 pt-2">
        <AppLink to={hrefFor(tenantId, 'loja', { sub: 'comunidade' })} className={BOTAO_DA_LOJA}>{ligada ? 'Ver a meta' : 'Montar a Comunidade'} <ArrowRight className="size-4" aria-hidden="true" /></AppLink>
      </div>
    </CartaoDoProduto>
  );
}
