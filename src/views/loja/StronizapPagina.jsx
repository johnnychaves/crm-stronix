import {
  ArrowLeft, ArrowRight, AudioLines, BellRing, CalendarCheck, CalendarClock, Check, ChevronDown, Clock, FileSearch,
  KeyRound, Paperclip, Link2, MessageSquareQuote, MessagesSquare, NotebookPen, QrCode, Repeat, ShieldCheck,
  Smartphone, Sparkles, Tags, Target, Timer, UserPlus, Users, Wand2, X,
} from 'lucide-react';
import { StronizapMark } from '@/components/brand/StronizapMark.jsx';
import { SurgeMark } from '@/components/brand/SurgeMark.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { diasDeTesteDe, precoTexto, usuariosTexto } from '../../lib/loja.js';
import { ArrastarAntesDepois } from './ArrastarAntesDepois.jsx';
import { StronizapAcao } from './StronizapAcao.jsx';

// A página de venda do Stronizap dentro da Loja (mockup aprovado pelo Johnny em
// 11/12/2026). As imagens são telas de verdade do Stronizap, com dados de
// exemplo, nos dois temas, em public/loja/stronizap/.
function Tela({ nome, alt, className = '' }) {
  return (
    <figure className={`overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_60px_-24px_rgba(14,26,64,.35)] ${className}`}>
      <div className="flex h-8 items-center gap-1.5 border-b border-border bg-muted/60 px-3.5" aria-hidden>
        <span className="size-2.5 rounded-full bg-[#FF5F57]" /><span className="size-2.5 rounded-full bg-[#FEBC2E]" /><span className="size-2.5 rounded-full bg-[#28C840]" />
        <span className="ml-3 text-[11px] text-muted-foreground">stronizap.com.br</span>
      </div>
      <img loading="lazy" src={`/loja/stronizap/${nome}-light.png`} alt={alt} className="block w-full dark:hidden" />
      <img loading="lazy" src={`/loja/stronizap/${nome}-dark.png`} alt={alt} className="hidden w-full dark:block" />
    </figure>
  );
}

function Recurso({ icon, titulo, children }) {
  return (
    <div className="flex gap-3.5 rounded-2xl border border-border bg-card p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/12 dark:text-emerald-300">{icon}</span>
      <div>
        <h4 className="text-[14.5px] font-semibold tracking-tight">{titulo}</h4>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{children}</p>
      </div>
    </div>
  );
}

function Destaque({ etiqueta, titulo, texto, itens, tela, alt, invertido = false }) {
  return (
    <section className={`grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] ${invertido ? 'lg:[&>*:first-child]:order-2 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]' : ''}`}>
      <div>
        <p className="text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-400">{etiqueta}</p>
        <h3 className="mt-2 font-display text-[28px] font-bold leading-[1.15] tracking-tight">{titulo}</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{texto}</p>
        <ul className="mt-5 flex flex-col gap-2.5">
          {itens.map((t) => (
            <li key={t} className="flex gap-2.5 text-[14px]"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />{t}</li>
          ))}
        </ul>
      </div>
      <Tela nome={tela} alt={alt} />
    </section>
  );
}

// O preço do plano da Loja, quando o Stronizap respondeu (Johnny, 11/12/2026:
// mostrar o preço).
function PrecoDoPlano({ loja, claro = false }) {
  const plano = loja.dados?.oferta?.plano;
  const preco = plano ? precoTexto(plano.precoMensalCentavos) : null;
  if (!preco) return null;
  return (
    <p className={claro ? 'text-[14px] text-white/80' : 'text-[14px] text-muted-foreground'}>
      {loja.dados?.conta?.assinante ? 'Seu plano: ' : 'Depois do teste, '}<strong className={claro ? 'text-white' : 'text-foreground'}>{preco} por mês</strong> no plano {plano.nome}
      {usuariosTexto(plano) ? `, ${usuariosTexto(plano)}` : ''}
      {/* A conta antiga, cobrada pelo próprio Stronizap, não vai no boleto. */}
      {loja.dados?.conta?.cobranca === 'stronizap' ? '' : ', no mesmo boleto do Stronilead'}.
    </p>
  );
}

export function StronizapPagina({ loja, vitrineHref }) {
  const dias = diasDeTesteDe(loja.dados);
  return (
    <div className="mx-auto flex max-w-[1180px] flex-col gap-20 pb-16">
      {/* Topo */}
      <div className="flex flex-col gap-6">
        <AppLink to={vitrineHref} className="inline-flex w-fit items-center gap-1.5 rounded-md text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:anel-foco">
          <ArrowLeft className="size-4" /> Loja
        </AppLink>

        <section className="relative overflow-hidden rounded-3xl bg-ink-900 text-white">
          <div aria-hidden className="absolute -left-20 -top-28 size-96 rounded-full bg-[#25D366]/20 blur-3xl" />
          <div aria-hidden className="absolute -bottom-40 right-10 size-[28rem] rounded-full bg-brand-600/30 blur-3xl" />
          <div className="relative grid items-center gap-10 pl-10 pr-0 pb-0 pt-11 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="pb-11">
              <div className="flex items-center gap-3">
                <span className="grid size-12 place-items-center rounded-2xl bg-white/10 ring-1 ring-white/15"><StronizapMark size={30} onDark /></span>
                <span className="font-display text-[22px] font-bold tracking-tight">Stronizap</span>
              </div>
              <h1 className="mt-6 font-display text-[40px] font-bold leading-[1.05] tracking-tight">
                O WhatsApp da academia, organizado e ligado ao seu CRM.
              </h1>
              <p className="mt-4 text-[16px] leading-relaxed text-white/75">
                Chega de celular da recepção passando de mão em mão. Toda a equipe atende no mesmo número, cada conversa mostra quem é a pessoa no Stronilead e a aula experimental é marcada ali mesmo.
              </p>
              <div className="mt-7 flex flex-col gap-3">
                <StronizapAcao loja={loja} grande notaClara gerenciar />
                <PrecoDoPlano loja={loja} claro />
              </div>
            </div>
            <div className="relative min-h-[460px] self-stretch">
              <img src="/loja/stronizap/chat-light.png" alt="Conversa no Stronizap com a aula experimental agendada" className="absolute left-0 top-12 block w-[900px] max-w-none rounded-l-2xl border border-r-0 border-white/15 shadow-2xl dark:hidden" />
              <img src="/loja/stronizap/chat-dark.png" alt="Conversa no Stronizap com a aula experimental agendada" className="absolute left-0 top-12 hidden w-[900px] max-w-none rounded-l-2xl border border-r-0 border-white/15 shadow-2xl dark:block" />
            </div>
          </div>
        </section>

        {/* Faixa de garantias */}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4">
          {[
            [<QrCode key="a" className="size-5" />, 'Conecta pelo QR Code', 'No mesmo número que você já usa'],
            [<Users key="b" className="size-5" />, 'Equipe no mesmo número', 'Cada um com a sua carteira'],
            [<ShieldCheck key="c" className="size-5" />, 'Nenhuma conversa se perde', 'Histórico guardado e pesquisável'],
            [<SurgeMark key="d" size={20} />, 'Feito para o Stronilead', 'Liga sem configurar nada'],
          ].map(([i, t, s]) => (
            <div key={t} className="flex items-center gap-3 bg-card px-5 py-4">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-foreground">{i}</span>
              <div><p className="text-[13.5px] font-semibold">{t}</p><p className="text-[12.5px] text-muted-foreground">{s}</p></div>
            </div>
          ))}
        </div>
      </div>

      {/* Antes e depois */}
      <section className="flex flex-col gap-8">
        <div className="max-w-[640px]">
          <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight">Quanto lead a sua academia perde no WhatsApp?</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">O lead que pergunta o preço às 22h e só recebe resposta no dia seguinte já fechou em outro lugar. O Stronizap foi feito para isso não acontecer.</p>
        </div>
        {/* O comparador só a partir do md: no celular a imagem fica pequena demais, e as duas listas abaixo dizem o mesmo. */}
        <ArrastarAntesDepois className="hidden md:block" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6">
            <p className="text-[13px] font-semibold text-rose-600 dark:text-rose-400">Sem o Stronizap</p>
            <ul className="mt-4 flex flex-col gap-3">
              {[
                'Um celular na recepção, e quem não está perto dele não responde',
                'Ninguém sabe quem já respondeu nem o que foi combinado',
                'O consultor sai da academia e leva as conversas no celular dele',
                'Para agendar a aula, copia o nome, abre o CRM e procura o horário',
                'Mensagem de lead novo some no meio do grupo da família',
              ].map((t) => <li key={t} className="flex gap-2.5 text-[14px] text-foreground/85"><X className="mt-0.5 size-4 shrink-0 text-rose-500" />{t}</li>)}
            </ul>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]">
            <p className="text-[13px] font-semibold text-emerald-700 dark:text-emerald-400">Com o Stronizap</p>
            <ul className="mt-4 flex flex-col gap-3">
              {[
                'O mesmo número aberto no computador de toda a equipe ao mesmo tempo',
                'Cada conversa tem dono, e dá para transferir com um clique',
                'O histórico fica com a academia, para sempre',
                'Agenda a aula na conversa, nos horários com vaga da sua grade',
                'Lead novo chega em Pendentes e não fica sem resposta',
              ].map((t) => <li key={t} className="flex gap-2.5 text-[14px]"><Check className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />{t}</li>)}
            </ul>
          </div>
        </div>
      </section>

      <Destaque
        etiqueta="Cartão do Stronilead"
        titulo="Saiba quem está do outro lado antes de responder."
        texto="Cada conversa mostra o cadastro da pessoa no Stronilead. Lead ou cliente, em que etapa está, quem é o consultor, o plano e quando o contrato vence."
        itens={[
          'Aluno com plano a vencer aparece em laranja, na hora certa de oferecer a renovação',
          'Número novo vira lead no Stronilead sem sair da conversa',
          'Menor de idade: o responsável é reconhecido pelo telefone dele',
        ]}
        tela="chat-renov-recorte"
        alt="Perfil do contato no Stronizap com o cartão do Stronilead: plano, vencimento e consultor"
      />

      <Destaque
        invertido
        etiqueta="Agendar sem trocar de tela"
        titulo="A aula experimental é marcada no meio da conversa."
        texto="O botão Agendar abre os horários da sua Grade com as vagas de cada um. Escolheu, gravou: o agendamento aparece no Stronilead, na Agenda diária e na Meta do consultor."
        itens={[
          'Mostra só os horários com vaga, nos próximos dias',
          'Visita, aula experimental e lembrete de mensagem ou ligação',
          'Quem agendou recebe a tarefa na Meta diária',
        ]}
        tela="chat-agendar-recorte"
        alt="Agendar aula experimental pelo Stronizap, com os horários e as vagas"
      />

      <Destaque
        etiqueta="Toda a equipe no mesmo número"
        titulo="Pendentes, em atendimento e finalizadas. Nada fica para trás."
        texto="A conversa nova cai em Pendentes até alguém assumir. Cada atendente vê a sua carteira, o gestor vê tudo, e as etiquetas mostram o assunto de cada conversa."
        itens={[
          'Cada atendente entra com o próprio login, no mesmo número',
          'Transferência com nota para o colega, sem repetir a história ao aluno',
          'Nota interna que o aluno não vê',
        ]}
        tela="chat-recorte"
        alt="Lista de conversas do Stronizap com etiquetas e a conversa aberta"
      />

      <Destaque
        invertido
        etiqueta="Painel do atendimento"
        titulo="Veja quem responde rápido e quanta gente ainda não está no CRM."
        texto="O painel mostra quantas conversas chegaram, quantas foram encerradas, o tempo da primeira resposta de cada atendente e quantos contatos ainda não têm cadastro no Stronilead."
        itens={[
          'Tempo da primeira resposta por atendente',
          'Motivo de cada conversa encerrada',
          'Contatos sem cadastro no Stronilead, para ninguém ficar de fora',
        ]}
        tela="dash-recorte"
        alt="Painel do Stronizap com conversas, canais e a parte do Stronilead"
      />

      {/* O Stronilead fica melhor */}
      <section className="overflow-hidden rounded-3xl border border-border bg-card">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="flex flex-col justify-center gap-3 bg-brand-50 p-9 dark:bg-brand-600/10">
            <SurgeMark size={34} />
            <h2 className="font-display text-[26px] font-bold leading-tight tracking-tight">E o seu Stronilead fica mais completo.</h2>
            <p className="text-[14.5px] leading-relaxed text-muted-foreground">Com o Stronizap ligado, o CRM passa a enxergar o que acontece no WhatsApp.</p>
          </div>
          <div className="grid gap-px bg-border sm:grid-cols-2">
            {[
              [<Target key="a" className="size-5" />, '"Respondeu, aguardando você"', 'Na Meta diária, o lead que respondeu e está esperando a sua volta.'],
              [<Timer key="b" className="size-5" />, 'Tempo até a primeira resposta', 'No painel do CRM, por consultor.'],
              [<MessagesSquare key="c" className="size-5" />, 'Botão Conversar', 'Da ficha do lead, abre a conversa dele direto no Stronizap.'],
              [<UserPlus key="d" className="size-5" />, 'Cadastro pela conversa', 'Lead criado no Stronizap já nasce no funil certo, com a origem.'],
            ].map(([i, t, s]) => (
              <div key={t} className="flex gap-3 bg-card p-6">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-600/15 dark:text-brand-300">{i}</span>
                <div><p className="text-[14.5px] font-semibold tracking-tight">{t}</p><p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{s}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Tudo o que vem junto */}
      <section className="flex flex-col gap-7">
        <div className="max-w-[640px]">
          <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight">Tudo o que vem junto</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">Ferramentas pensadas para a rotina de quem atende aluno o dia inteiro.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Recurso icon={<Paperclip className="size-5" />} titulo="Fotos, áudios e arquivos">Receba e envie foto, áudio e PDF como no celular.</Recurso>
          <Recurso icon={<MessageSquareQuote className="size-5" />} titulo="Respostas rápidas">Valores, horários e endereço com uma barra e duas letras.</Recurso>
          <Recurso icon={<CalendarClock className="size-5" />} titulo="Mensagem agendada">Escreva agora e deixe para enviar amanhã às 8h.</Recurso>
          <Recurso icon={<Wand2 className="size-5" />} titulo="Reescrever com IA">Deixa a mensagem mais simpática, curta ou formal em um clique.</Recurso>
          <Recurso icon={<AudioLines className="size-5" />} titulo="Áudio em texto">Leia o áudio de 2 minutos em vez de ouvir no meio da recepção.</Recurso>
          <Recurso icon={<Sparkles className="size-5" />} titulo="Resumo do contato">A IA resume a conversa para quem pega o atendimento depois.</Recurso>
          <Recurso icon={<KeyRound className="size-5" />} titulo="Chave Pix no chat">Envie a chave Pix da academia sem digitar.</Recurso>
          <Recurso icon={<Tags className="size-5" />} titulo="Etiquetas e setores">Separe renovação, aula experimental e financeiro.</Recurso>
          <Recurso icon={<FileSearch className="size-5" />} titulo="Busca no histórico">Ache aquela mensagem de março pelo texto.</Recurso>
          <Recurso icon={<NotebookPen className="size-5" />} titulo="Motivo ao encerrar">Saiba por que cada conversa terminou: matrícula, aula, dúvida.</Recurso>
          <Recurso icon={<BellRing className="size-5" />} titulo="Lembrete de visita">Lembra o lead da aula marcada, sem ninguém precisar escrever.</Recurso>
          <Recurso icon={<Link2 className="size-5" />} titulo="Link para chamar">Um link que abre a conversa daquele número no Stronizap.</Recurso>
        </div>
      </section>

      {/* Como funciona o teste */}
      <section className="flex flex-col gap-7">
        <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight">Começa a funcionar hoje</h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {[
            [<Repeat key="a" className="size-5" />, '1. Ative o teste', 'Um clique aqui na Loja. O Stronizap já vem ligado ao seu Stronilead, sem chave nem configuração.'],
            [<Smartphone key="b" className="size-5" />, '2. Leia o QR Code', 'Na primeira entrada, um passo a passo mostra cada tela e conecta o celular da academia, como no WhatsApp Web.'],
            [<CalendarCheck key="c" className="size-5" />, '3. A equipe entra e atende', 'Cada consultor entra pelo botão "Abrir o Stronizap" aqui no Stronilead, sem senha nova.'],
          ].map(([i, t, s]) => (
            <div key={t} className="rounded-2xl border border-border bg-card p-6">
              <span className="grid size-10 place-items-center rounded-xl bg-[#25D366]/15 text-emerald-700 dark:text-emerald-300">{i}</span>
              <h4 className="mt-4 text-[16px] font-semibold tracking-tight">{t}</h4>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{s}</p>
            </div>
          ))}
        </div>
        <p className="flex items-center gap-2 text-[13.5px] text-muted-foreground"><Clock className="size-4" /> São {dias} dias grátis. No fim, o Stronizap entra sozinho na mensalidade do Stronilead, no mesmo boleto. Se não quiser continuar, cancele aqui na Loja antes do fim do teste e nada é cobrado.</p>
      </section>

      {/* Perguntas */}
      <section className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <h2 className="font-display text-[30px] font-bold leading-tight tracking-tight">Perguntas frequentes</h2>
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {[
            ['Preciso de outro número ou do WhatsApp Business API?', 'Não. Você conecta o número que já usa, pelo QR Code. Funciona com o WhatsApp comum e com o Business.'],
            ['O celular precisa ficar ligado?', 'Não precisa ficar com ninguém. Depois de conectado, a equipe atende pelo computador.'],
            ['Quantas pessoas podem atender?', 'Depende do plano. No teste valem os limites do plano mostrado aqui.'],
            ['Cada pessoa da equipe precisa de senha nova?', 'Não. Quem é da equipe no Stronilead entra pelo botão "Abrir o Stronizap", aqui na Loja.'],
            ['E as conversas antigas?', 'Entram as conversas a partir da conexão. O que já estava no celular continua lá.'],
            ['Como é a cobrança?', 'Junto com a mensalidade do Stronilead, no mesmo boleto, a partir do primeiro boleto depois do teste. Se o boleto do Stronilead atrasar, o Stronizap pausa junto e volta sozinho quando for pago.'],
            ['Como cancelo?', 'O gestor cancela aqui na Loja, na página do Stronizap. No teste, nada é cobrado. Depois do teste, o Stronizap funciona até a véspera da próxima mensalidade do Stronilead, que já vem sem ele. Dá para desfazer até lá.'],
            ['Se eu desligar, perco alguma coisa?', 'Não. O histórico fica guardado, e os agendamentos feitos pelo Stronizap continuam no Stronilead.'],
          ].map(([p, r], i) => (
            <details key={p} open={i === 0} className="group px-6 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[14.5px] font-semibold">{p}<ChevronDown className="size-4 shrink-0 text-muted-foreground transition group-open:rotate-180" /></summary>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">{r}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Chamada final */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#128C7E] to-[#0B5E55] px-10 py-12 text-white">
        <div aria-hidden className="absolute -right-10 -top-10 opacity-15"><StronizapMark size={260} onDark /></div>
        <div className="relative max-w-[620px]">
          <h2 className="font-display text-[32px] font-bold leading-tight tracking-tight">Teste com a sua equipe por {dias} dias.</h2>
          <p className="mt-3 text-[15.5px] leading-relaxed text-white/80">Se em uma semana a sua recepção não estiver respondendo mais rápido, é só não continuar.</p>
          <div className="mt-7 flex flex-col gap-3"><StronizapAcao loja={loja} tom="claro" grande notaClara /><PrecoDoPlano loja={loja} claro /></div>
        </div>
      </section>
    </div>
  );
}
