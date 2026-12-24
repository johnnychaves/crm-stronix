// Clientes bloqueados: quem está bloqueado agora e por quê.
// - Inadimplência: a Gestão bloqueia sozinha quem tem parcela vencida além da
//   folga (bloqueioInadimplencia.js, ligado em Configurações → Financeiro) e
//   solta quando ele paga. Dá para liberar por alguns dias.
// - Falta de assinatura: quem não assinou o contrato no prazo (Modelos de
//   contrato, etapa 2), e quem passa a ser barrado nos próximos dias.
// - Vieram da Next Fit: quem já estava bloqueado lá quando a lista veio para cá
//   (bloqueioNextFit.js). Não conta como bloqueio da Gestão; sai pelo Liberar.
import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Lock, Clock } from 'lucide-react';
import { CONTRACT_STATUS, deriveContractStatus } from '../../lib/contracts.js';
import { listaDeBloqueados, DIAS_DO_AVISO } from '../../lib/contratoModelos/assinatura.js';
import { useBloqueadosPorAssinatura } from '../../hooks/useBloqueadosPorAssinatura.js';
import { useBloqueadosNextFit } from '../../hooks/useBloqueadosNextFit.js';
import { bloqueadosNoCartao } from '../../lib/pay/recorrencia.js';
import { bloqueadosNaNextFit } from '../../lib/bloqueioNextFit.js';
import { ACTIONS, can, donoFiltro, isSeller } from '../../lib/acesso.js';
import { reais } from '../../lib/relatorios/clientes/comum.js';
import { leParcelas } from '../../lib/financeiro/permissoes.js';
import { useBloqueadosPorInadimplencia } from '../../hooks/useBloqueadosPorInadimplencia.js';
import { bloquearDeNovo } from '../../lib/bloqueioInadimplenciaWrites.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { LiberarBloqueioModal } from '../../modals/LiberarBloqueioModal.jsx';
import { LiberarNextFitModal } from '../../modals/LiberarNextFitModal.jsx';
import { Button } from '../../components/ui/button.jsx';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { AppLink, LeadLink } from '../../components/nav/AppLink.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { cn } from '../../lib/utils.js';
import { BOTAO_PEQUENO } from '../financeiro/estilos.js';

const CARD = 'rounded-2xl border border-border bg-card';
const SEM_CONTRATOS = [];
const DIA_MS = 86400000;

const ddmm = (t) => (t == null ? '' : new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(t)));
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;

// Dias de calendário em Brasília entre os dois instantes (amanhã às 8h é
// "em 1 dia", mesmo faltando menos de 24 horas).
const diaBR = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(t));
const diasEntre = (a, b) => Math.round(Math.abs(Date.parse(diaBR(a)) - Date.parse(diaBR(b))) / DIA_MS);

function quandoTexto(linha, agora, bloqueado) {
  const n = diasEntre(agora, linha.bloqueiaEm);
  if (bloqueado) return n === 0 ? `Bloqueado desde hoje (${ddmm(linha.bloqueiaEm)})` : `Bloqueado há ${dias(n)}, desde ${ddmm(linha.bloqueiaEm)}`;
  return n === 0 ? `Bloqueia hoje, ${ddmm(linha.bloqueiaEm)}` : `Bloqueia em ${dias(n)}, ${ddmm(linha.bloqueiaEm)}`;
}

function Linha({ linha, agora, bloqueado }) {
  const link = linha.detalhe || (linha.linkVencido ? 'Link vencido: mande de novo pela ficha' : linha.abriu ? 'Abriu o link e não assinou' : 'Ainda não abriu o link');
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
      <div className="min-w-0 flex-1">
        <LeadLink leadId={linha.leadId} className="block truncate font-semibold text-foreground hover:underline focus-visible:anel-foco rounded">
          {linha.nome || 'Sem nome'}
        </LeadLink>
        <p className="truncate text-[13px] text-muted-foreground">{linha.motivo}{linha.plano ? ` · ${linha.plano}` : ''}</p>
      </div>
      <div className="text-right text-[13px]">
        <p className={cn('font-semibold', bloqueado ? 'text-red-700 dark:text-red-400' : 'text-amber-800 dark:text-amber-300')}>{quandoTexto(linha, agora, bloqueado)}</p>
        <p className={cn('text-muted-foreground', linha.linkVencido && 'text-amber-800 dark:text-amber-300')}>{link}</p>
      </div>
    </li>
  );
}

function Secao({ id = null, titulo, icone, linhas, agora, bloqueado, vazio }) {
  const cabeca = id || `sec-${bloqueado ? 'bloq' : 'vao'}`;
  return (
    <section aria-labelledby={cabeca} className={CARD}>
      <h3 id={cabeca} className="flex items-center gap-2 border-b border-border px-4 py-3 font-display text-[15px] font-bold text-foreground">
        {icone}{titulo}<span className="ml-1 rounded-full bg-muted px-2 text-[12px] font-semibold text-muted-foreground">{linhas.length}</span>
      </h3>
      {linhas.length
        ? <ul className="divide-y divide-border">{linhas.map((l) => <Linha key={l.id} linha={l} agora={agora} bloqueado={bloqueado} />)}</ul>
        : <p className="px-4 py-6 text-sm text-muted-foreground">{vazio}</p>}
    </section>
  );
}

// A dívida é a do dia em que a lista veio, e só aparece para quem abre o Financeiro.
const ddmmaaaa = (dia) => dia.split('-').reverse().join('/');
const dividaTexto = ({ valorCentavos, devendoDesde }) => (valorCentavos
  ? `Devia ${reais(valorCentavos / 100)} na Next Fit${devendoDesde ? `, desde ${ddmmaaaa(devendoDesde)}` : ''}`
  : 'Sem dívida na Next Fit');

// As listas com botão em cada linha: a da inadimplência e a que veio da Next Fit.
function ListaComBotao({ id, titulo, icone, linhas, tituloRef, vazio = null, nota = null }) {
  // Quem está liberado por alguns dias fica na lista, mas não conta como bloqueado.
  const soltos = linhas.filter((l) => l.solto).length;
  return (
    <section aria-labelledby={id} className={CARD}>
      <h3 id={id} ref={tituloRef} tabIndex={-1} className="flex items-center gap-2 rounded-t-2xl border-b border-border px-4 py-3 font-display text-[15px] font-bold text-foreground outline-none focus-visible:anel-foco">
        {icone}{titulo}
        <span className="ml-1 rounded-full bg-muted px-2 text-[12px] font-semibold text-muted-foreground">{linhas.length - soltos}</span>
        {soltos > 0 && <span className="font-sans text-[13px] font-medium text-muted-foreground">e {soltos === 1 ? '1 liberado' : `${soltos} liberados`}</span>}
      </h3>
      {nota && <p className="border-b border-border px-4 py-2.5 text-[13px] text-muted-foreground">{nota}</p>}
      {linhas.length ? (
        <ul className="divide-y divide-border">
          {linhas.map((l) => (
            <li key={l.lead.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-[220px]">
                <LeadLink leadId={l.lead.id} className="block truncate font-semibold text-foreground hover:underline focus-visible:anel-foco rounded">
                  {l.lead.name || 'Sem nome'}
                </LeadLink>
                <p className="text-[13px] text-muted-foreground">{l.texto}</p>
              </div>
              {l.estado && <p className={cn('text-right text-[13px] font-semibold', l.solto ? 'text-amber-800 dark:text-amber-300' : 'text-red-700 dark:text-red-400')}>{l.estado}</p>}
              {l.acao && <Button variant="outline" size="sm" aria-label={`${l.acao.nome} ${l.lead.name || 'cliente'}`} onClick={l.acao.fazer}>{l.acao.nome}</Button>}
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-6 text-sm text-muted-foreground">{vazio}</p>}
    </section>
  );
}

const diaMes = (dia) => dia.split('-').reverse().slice(0, 2).join('/');

export function ClientesBloqueadosView({ db, appUser, contratos = SEM_CONTRATOS, contratosProntos = false, listenersActive = true, configurarHref = null }) {
  const relogio = useMinuteClock();
  const agora = useFrozenWhileIdle(relogio, listenersActive).getTime();
  const { docs, erro } = useBloqueadosPorAssinatura({ db, active: listenersActive });

  const nextFit = useBloqueadosNextFit({ db, active: listenersActive });
  const veDivida = can(appUser, ACTIONS.TELA_FINANCEIRO);
  const dono = donoFiltro(appUser, 'financeiro');
  const daNextFit = useMemo(() => bloqueadosNaNextFit(nextFit.leads).map((x) => ({
    ...x,
    texto: veDivida && (!dono || x.lead.consultantAuthUid === dono) ? dividaTexto(x.bloqueio) : 'Bloqueado na Next Fit',
  })), [nextFit.leads, veDivida, dono]);
  // Quem recebe é quem libera; gravar no lead pede também quem atende (firestore.rules).
  const podeLiberar = can(appUser, ACTIONS.FIN_RECEBER) && isSeller(appUser);
  const [liberando, setLiberando] = useState(null);
  const toast = useToast();
  const financeiro = useGeneralConfig()?.financeiro;
  const ligado = Boolean(financeiro?.bloqueio?.ligado);
  const configLida = Boolean(financeiro?.pronta);
  const hoje = hojeEmBrasilia(new Date(agora));
  // O cliente de teste entra aqui, para dar para testar o bloqueio com ele.
  const devendo = useBloqueadosPorInadimplencia({ db, config: financeiro, hoje, dono, active: listenersActive && leParcelas(appUser), comTeste: true });
  const [soltando, setSoltando] = useState(null);
  const tituloDevendo = useRef(null);
  const voltarABloquear = async (lead) => {
    try {
      await bloquearDeNovo({ db, lead, appUser });
      toast.success('O bloqueio voltou a valer.');
      tituloDevendo.current?.focus();
    } catch (e) {
      if (e?.code !== 'ja-bloqueado') console.error('Erro ao bloquear de novo:', e?.code);
      toast.error(e?.code === 'ja-bloqueado' ? e.message : 'Não foi possível bloquear. Tente de novo.');
    }
  };
  const linhasDevendo = (devendo.linhas || []).map((l) => {
    const { bloqueio: b } = l;
    const parcelas = l.parcelas === 1 ? '1 parcela vencida' : `${l.parcelas} parcelas vencidas`;
    return {
      ...l,
      texto: `${parcelas}${veDivida ? `, ${reais(l.centavos / 100)}` : ''} · ${l.parcelas === 1 ? 'venceu' : 'a mais antiga venceu'} em ${diaMes(b.vencimento)}, há ${dias(b.atraso)}${!b.bloqueado && l.lead.bloqueioLiberado?.motivo ? `. Motivo: ${l.lead.bloqueioLiberado.motivo}` : ''}`,
      estado: b.bloqueado ? `Bloqueado desde ${diaMes(b.desde)}` : `Liberado até ${diaMes(b.liberadoAte)}`,
      solto: !b.bloqueado,
      acao: !podeLiberar ? null : b.bloqueado
        ? { nome: 'Liberar por alguns dias', fazer: () => setSoltando(l) }
        : { nome: 'Bloquear de novo', fazer: () => voltarABloquear(l.lead) },
    };
  }).sort((a, b) => Number(a.solto) - Number(b.solto));
  const topo = useRef(null);
  const tituloNextFit = useRef(null);
  // A linha de quem foi liberado some com o botão: o foco vai ao título da lista ou, sem ela, ao aviso do alto.
  const fechar = (liberado) => {
    setLiberando(null);
    if (liberado) setTimeout(() => (tituloNextFit.current || topo.current)?.focus(), 0);
  };

  // As tentativas no cartão do plano recorrente acabaram (STRONIX Pay). Quem já
  // está na lista da inadimplência, bloqueado ou liberado, não aparece duas vezes.
  const noCartao = useMemo(() => {
    const jaNaLista = new Set((devendo.linhas || []).map((l) => l.lead.id));
    return bloqueadosNoCartao(contratosProntos ? contratos : SEM_CONTRATOS).filter((c) => !jaNaLista.has(c.leadId)).map((c) => ({
      ...c, bloqueiaEm: Date.parse(`${c.desde}T12:00:00-03:00`), motivo: 'Cartão recusado', detalhe: c.motivo,
    }));
  }, [contratos, contratosProntos, devendo.linhas]);

  const lista = useMemo(() => {
    if (!docs) return null;
    const porId = new Map((contratosProntos ? contratos : SEM_CONTRATOS).map((c) => [c.id, c]));
    const vale = contratosProntos ? (id) => {
      const c = porId.get(id);
      if (!c) return true;
      const st = deriveContractStatus(c, new Date(agora));
      return st !== CONTRACT_STATUS.CANCELADO && st !== CONTRACT_STATUS.VENCIDO;
    } : null;
    return listaDeBloqueados(docs, agora, DIAS_DO_AVISO, vale);
  }, [docs, contratos, contratosProntos, agora]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <div ref={topo} tabIndex={-1} className={cn(CARD, 'flex flex-wrap items-center gap-x-4 gap-y-2 p-4 text-[14px] outline-none focus-visible:anel-foco')}>
        <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <p className="min-w-0 flex-1 basis-[300px] text-foreground">
          {!configLida ? 'Quem está bloqueado agora, e por quê.' : ligado
            ? `Quem tem parcela vencida${financeiro.bloqueio.dias ? ` há mais de ${dias(financeiro.bloqueio.dias)}` : ''} fica bloqueado sozinho e sai daqui quando paga. Quem não assinou o contrato no prazo sai quando assina${noCartao.length ? ', e quem teve o cartão recusado, quando a parcela é paga' : ''}.`
            : 'O bloqueio por inadimplência está desligado: parcela vencida não bloqueia ninguém. Aqui aparece quem não assinou o contrato no prazo.'}
        </p>
        {configurarHref && configLida && <AppLink to={configurarHref} className={BOTAO_PEQUENO}>{ligado ? 'Configurar' : 'Ligar o bloqueio'}</AppLink>}
      </div>

      {(erro || nextFit.erro || devendo.erro) && <p role="alert" className={cn(CARD, 'p-4 text-sm text-red-700 dark:text-red-400')}>Não deu para ler a lista. Recarregue a página.</p>}

      {!erro && (!lista || (!devendo.linhas && !devendo.erro && leParcelas(appUser))) && (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      )}

      {ligado && devendo.linhas && (
        <ListaComBotao
          id="sec-devendo"
          titulo="Bloqueados por inadimplência"
          icone={<Lock className="size-4 text-red-600" aria-hidden="true" />}
          linhas={linhasDevendo}
          tituloRef={tituloDevendo}
          vazio="Ninguém com parcela vencida além do prazo."
          nota={dono ? 'Só os seus clientes: seu acesso ao Financeiro é o de "Só os dele".' : null}
        />
      )}
      {soltando && (
        <LiberarBloqueioModal
          db={db}
          lead={soltando.lead}
          appUser={appUser}
          bloqueio={soltando.bloqueio}
          hoje={hoje}
          onClose={(ok) => { setSoltando(null); if (ok) setTimeout(() => tituloDevendo.current?.focus(), 0); }}
        />
      )}
      {liberando && <LiberarNextFitModal db={db} lead={liberando.lead} appUser={appUser} context={liberando.texto} onClose={fechar} />}

      {noCartao.length > 0 && (
        <Secao id="sec-cartao" titulo="Bloqueados por cartão recusado" icone={<Lock className="size-4 text-red-600" aria-hidden="true" />} linhas={noCartao} agora={agora} bloqueado />
      )}

      {lista && (
        <>
          {!ligado && nextFit.leads && !daNextFit.length && !noCartao.length && !lista.bloqueados.length && !lista.vaoBloquear.length && (
            <p className={cn(CARD, 'flex items-center gap-2 p-4 text-sm text-foreground')}>
              <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
              Ninguém bloqueado. Todo contrato com a trava foi assinado ou ainda está no prazo.
            </p>
          )}
          <Secao
            titulo="Bloqueados por falta de assinatura"
            icone={<Lock className="size-4 text-red-600" aria-hidden="true" />}
            linhas={lista.bloqueados}
            agora={agora}
            bloqueado
            vazio="Ninguém passou do prazo para assinar."
          />
          <Secao
            titulo={`Vão bloquear nos próximos ${DIAS_DO_AVISO} dias`}
            icone={<Clock className="size-4 text-amber-600" aria-hidden="true" />}
            linhas={lista.vaoBloquear}
            agora={agora}
            bloqueado={false}
            vazio="Ninguém perto do prazo."
          />
        </>
      )}

      {daNextFit.length > 0 && (
        <ListaComBotao
          id="sec-nextfit"
          titulo="Vieram bloqueados da Next Fit"
          icone={<Clock className="size-4 text-muted-foreground" aria-hidden="true" />}
          linhas={daNextFit.map((l) => ({ ...l, acao: podeLiberar ? { nome: 'Liberar', fazer: () => setLiberando(l) } : null }))}
          tituloRef={tituloNextFit}
          nota="A lista de quem estava bloqueado lá em 22/12. Não muda sozinha e não trava nada na Gestão. O Liberar tira o cliente daqui."
        />
      )}
    </div>
  );
}
