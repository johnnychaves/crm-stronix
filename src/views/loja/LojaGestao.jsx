import { ClipboardList, Gift, ReceiptText, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useConfigDaComunidade } from '../../hooks/useComunidade.js';
import { useEmissor } from '../../hooks/useEmissor.js';
import { ACTIONS, can, isGestor } from '../../lib/acesso.js';
import { configNotaFiscal } from '../../lib/notaFiscal/config.js';
import { gravarConfigNota } from '../../lib/notaFiscalWrites.js';
import { hrefFor } from '../../lib/routes.js';
import { Dica, Quadro, TelaDoCrm } from '../crm/pecas.jsx';
import { Aviso, Icone } from '../financeiro/pecas.jsx';
import { ChaveDaComunidade } from './ChaveDaComunidade.jsx';
import { ChaveDasPesquisas } from './ChaveDasPesquisas.jsx';
import { ChaveDoClube } from './ChaveDoClube.jsx';
import { ComunidadePagina } from './ComunidadePagina.jsx';
import { ChaveDaEmissao, SituacaoDaNota } from './EmissaoDaNota.jsx';
import { NotaFiscalPagina } from './NotaFiscalPagina.jsx';

// A Loja da STRONIX Gestão (Johnny, 22/12/2026: "dentro de loja, tu deixa a
// parte de desligar e ligar, que fica mais prático para o gestor"): um quadro
// por ferramenta, com a chave e o caminho para a tela dela. O que cada uma traz
// fica no "i". As configurações chegam ao vivo; a do emissor de notas é
// perguntada uma vez, ao abrir a Loja.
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

  // Sem a configuração da nota lida, só o quadro dela espera: o resto da Loja
  // continua funcionando.
  const aviso = lido?.erro ? <Aviso erro>Não deu para ler a configuração da nota fiscal. Recarregue a página.</Aviso>
    : !lido || lido.pronta === false ? <Aviso>Carregando a nota fiscal…</Aviso> : null;
  if (pagina === 'comunidade') return <ComunidadePagina db={db} appUser={appUser} config={comunidade} gestor={gestor} vitrineHref={vitrineHref} />;
  if (pagina === 'notaFiscal') {
    return aviso
      ? <TelaDoCrm titulo="Nota fiscal de serviço">{aviso}</TelaDoCrm>
      : <NotaFiscalPagina cfg={cfg} emissor={emissor} onSalvar={salvar} gestor={gestor} vitrineHref={vitrineHref} notasHref={notasHref} />;
  }

  const comum = { db, appUser, gestor };
  return (
    <TelaDoCrm titulo="Loja" nota="Ligue, desligue e configure cada ferramenta da academia.">
      <div className="grid gap-3 @3xl:grid-cols-2">
        <Ferramenta
          {...comum} Desenho={ClipboardList} nome="Pesquisas" lido={pesquisas} Chave={ChaveDasPesquisas} estados={['Ligadas', 'Desligadas']}
          texto="O aluno avalia o professor e a academia de 0 a 10, pelo app."
          itens={['A nota do professor entra sozinha na carteira dele.', 'Quanto os alunos recomendariam a academia, pesquisa a pesquisa.', 'Os comentários, com o nome de quem escreveu, só para a gestão.']}
          erro="Não deu para ler se as Pesquisas estão ligadas. Recarregue a página."
          situacao={{ ligada: 'Estão no menu Pesquisas.', gestor: 'Ligue para o menu Pesquisas aparecer.' }}
          acoes={(ligada) => ligada && can(appUser, ACTIONS.PESQUISAS_MONTAR) && [['Abrir as Pesquisas', hrefFor(tenantId, 'pesquisas')]]}
        />
        <Ferramenta
          {...comum} Desenho={Gift} nome="Clube de recompensas" lido={clube} Chave={ChaveDoClube} estados={['Ligado', 'Desligado']}
          texto="O aluno indica amigos e treina, ganha pontos e troca por prêmios na recepção."
          itens={['Pontos por indicar e pela frequência do mês, com os valores que você escolher.', 'Pix para quem indica um amigo que fecha o plano de 12 meses.', 'O aluno mostra um código de 4 números, e a recepção entrega.']}
          erro="Não deu para ler se o Clube está ligado. Recarregue a página."
          situacao={{ ligada: 'Os alunos veem o Clube no app.', gestor: 'Monte os prêmios antes e ligue quando estiver pronto.' }}
          acoes={(ligada) => can(appUser, ACTIONS.CLUBE_ENTREGAR) && [[ligada ? 'Abrir o Clube' : 'Montar o Clube', hrefFor(tenantId, 'clube', ligada ? undefined : { sub: 'premios' })]]}
        />
        <Ferramenta
          {...comum} Desenho={Users} nome="Comunidade" lido={comunidade} Chave={ChaveDaComunidade}
          texto="A academia inteira soma treinos para a mesma meta do mês, e quem mais veio aparece no ranking."
          itens={['Meta do mês com o prêmio que você escolher, para todos.', 'Ranking de presença pela catraca, que zera todo dia 1º.', 'Os colegas aplaudem as conquistas uns dos outros.']}
          erro="Não deu para ler se a Comunidade está ligada. Recarregue a página."
          situacao={{ ligada: 'Os alunos veem a Comunidade no app.', gestor: 'Escreva a meta e o prêmio antes de ligar.' }}
          acoes={(ligada) => [[ligada ? 'Ver a meta' : 'Montar a Comunidade', hrefFor(tenantId, 'loja', { sub: 'comunidade' })]]}
        />
        {aviso ? <Quadro className="px-5">{aviso}</Quadro> : (
          <QuadroDaFerramenta
            Desenho={ReceiptText} nome="Nota fiscal" texto="A nota de serviço sai sozinha a cada recebimento, no valor que entrou."
            itens={['No cartão parcelado, uma nota por repasse da maquininha.', 'Você escolhe em quais formas de pagamento a nota sai.', 'PDF e XML de cada nota, e a planilha do mês para o contador.']}
            canto={gestor ? <ChaveDaEmissao cfg={cfg} emissor={emissor} /> : <Estado ligada={cfg.ligada} />}
            situacao={<SituacaoDaNota cfg={cfg} emissor={emissor} />}
            acoes={[['Configurar', hrefFor(tenantId, 'loja', { sub: 'notaFiscal' })], notasHref && ['Ver as notas', notasHref]]}
          />
        )}
      </div>
    </TelaDoCrm>
  );
}

const Estado = ({ ligada, textos = ['Ligada', 'Desligada'] }) => <span className={cn('text-[14px] font-medium whitespace-nowrap', ligada ? 'text-tranquilo-texto' : 'text-muted-foreground')}>{textos[ligada ? 0 : 1]}</span>;

// `acoes` é [[texto, endereço]]; a que não vale vem vazia.
function QuadroDaFerramenta({ Desenho, nome, texto, itens, canto, situacao, acoes }) {
  const lista = (acoes || []).filter(Boolean);
  return (
    <Quadro aria-label={nome} className="flex flex-col p-5">
      <div className="flex min-h-10 items-center gap-3">
        <Icone de={Desenho} assunto="laranja" className="size-10" />
        <h2 className="flex min-w-0 flex-1 items-center gap-0.5 text-[17px] leading-6 font-semibold tracking-tight">{nome}
          <Dica sobre={nome}><ul className="flex flex-col gap-2">{itens.map((t) => <li key={t}>{t}</li>)}</ul></Dica>
        </h2>
        {canto}
      </div>
      <p className="mt-3 text-[15px] leading-[22px]">{texto}</p>
      <div className="mt-1 mb-4">{situacao}</div>
      {lista.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-2">
          {lista.map(([rotulo, href]) => <Button key={rotulo} asChild variant="outline" size="lg"><AppLink to={href}>{rotulo}</AppLink></Button>)}
        </div>
      )}
    </Quadro>
  );
}

// As ferramentas do app do aluno: a chave é só do gestor, e a que ainda não foi
// lida nunca aparece como desligada.
function Ferramenta({ db, appUser, gestor, lido, Chave, estados, erro, situacao, acoes, ...quadro }) {
  const pronta = Boolean(lido?.pronta) && !lido.erro;
  const ligada = Boolean(lido?.ligada);
  const texto = lido?.erro ? erro : !pronta ? 'Lendo a situação…' : ligada ? situacao.ligada : gestor ? situacao.gestor : 'Quem liga é o gestor.';
  return (
    <QuadroDaFerramenta
      {...quadro}
      canto={pronta && (gestor ? <Chave db={db} appUser={appUser} ligada={ligada} /> : <Estado ligada={ligada} textos={estados} />)}
      situacao={<p role={lido?.erro ? 'alert' : undefined} className={cn('text-[14px] leading-5', lido?.erro ? 'text-grave-texto' : 'text-muted-foreground')}>{texto}</p>}
      acoes={acoes(ligada)}
    />
  );
}
