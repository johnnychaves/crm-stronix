// Clientes bloqueados (Modelos de contrato, etapa 2): quem a catraca deve
// barrar porque não assinou o contrato no prazo, e quem passa a ser barrado
// nos próximos dias. Enquanto a catraca passa pela Next Fit, a recepção
// bloqueia lá; quando o aluno assina, ele sai daqui sozinho. Quando a Gestão
// comandar a catraca, o bloqueio e o desbloqueio ficam automáticos.
// No alto, quem já estava bloqueado na Next Fit quando a lista veio para cá
// (bloqueioNextFit.js): esses saem pelo Liberar.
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
import { LiberarNextFitModal } from '../../modals/LiberarNextFitModal.jsx';
import { Button } from '../../components/ui/button.jsx';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { cn } from '../../lib/utils.js';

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

function BloqueadosNaNextFit({ linhas, tituloRef, onLiberar }) {
  return (
    <section aria-labelledby="sec-nextfit" className={CARD}>
      <h3 id="sec-nextfit" ref={tituloRef} tabIndex={-1} className="flex items-center gap-2 rounded-t-2xl border-b border-border px-4 py-3 font-display text-[15px] font-bold text-foreground outline-none focus-visible:anel-foco">
        <Lock className="size-4 text-red-600" aria-hidden="true" />Bloqueados por inadimplência
        <span className="ml-1 rounded-full bg-muted px-2 text-[12px] font-semibold text-muted-foreground">{linhas.length}</span>
      </h3>
      <ul className="divide-y divide-border">
        {linhas.map((l) => (
          <li key={l.lead.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 flex-1">
              <LeadLink leadId={l.lead.id} className="block truncate font-semibold text-foreground hover:underline focus-visible:anel-foco rounded">
                {l.lead.name || 'Sem nome'}
              </LeadLink>
              <p className="text-[13px] text-muted-foreground">{l.texto}</p>
            </div>
            {onLiberar && (
              <Button variant="outline" size="sm" aria-label={`Liberar ${l.lead.name || 'cliente'}`} onClick={() => onLiberar(l)}>Liberar</Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ClientesBloqueadosView({ db, appUser, contratos = SEM_CONTRATOS, contratosProntos = false, listenersActive = true }) {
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
  const topo = useRef(null);
  const tituloNextFit = useRef(null);
  // A linha de quem foi liberado some com o botão: o foco vai ao título da lista ou, sem ela, ao aviso do alto.
  const fechar = (liberado) => {
    setLiberando(null);
    if (liberado) setTimeout(() => (tituloNextFit.current || topo.current)?.focus(), 0);
  };

  // As tentativas no cartão do plano recorrente acabaram (STRONIX Pay).
  const noCartao = useMemo(() => bloqueadosNoCartao(contratosProntos ? contratos : SEM_CONTRATOS).map((c) => ({
    ...c, bloqueiaEm: Date.parse(`${c.desde}T12:00:00-03:00`), motivo: 'Cartão recusado', detalhe: c.motivo,
  })), [contratos, contratosProntos]);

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
      <div ref={topo} tabIndex={-1} className={cn(CARD, 'flex gap-3 outline-none focus-visible:anel-foco border-amber-300 bg-amber-50 p-4 text-[14px] text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100')}>
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Quem está bloqueado na Next Fit aparece aqui como inadimplência. Quem não assinou o contrato no prazo ou teve o cartão recusado,
          bloqueie lá: quando ele assina ou paga, sai desta lista sozinho, e aí é só desbloquear na Next Fit. Quem bloqueia por assinatura e com quantos dias se escolhe em cada contrato, em Configurações → Contratos.
        </p>
      </div>

      {(erro || nextFit.erro) && <p role="alert" className={cn(CARD, 'p-4 text-sm text-red-700 dark:text-red-400')}>Não deu para ler a lista. Recarregue a página.</p>}

      {!erro && !lista && (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      )}

      {daNextFit.length > 0 && <BloqueadosNaNextFit linhas={daNextFit} tituloRef={tituloNextFit} onLiberar={podeLiberar ? setLiberando : null} />}
      {liberando && <LiberarNextFitModal db={db} lead={liberando.lead} appUser={appUser} context={liberando.texto} onClose={fechar} />}

      {noCartao.length > 0 && (
        <Secao id="sec-cartao" titulo="Bloqueados por cartão recusado" icone={<Lock className="size-4 text-red-600" aria-hidden="true" />} linhas={noCartao} agora={agora} bloqueado />
      )}

      {lista && (
        <>
          {nextFit.leads && !daNextFit.length && !noCartao.length && !lista.bloqueados.length && !lista.vaoBloquear.length && (
            <p className={cn(CARD, 'flex items-center gap-2 p-4 text-sm text-foreground')}>
              <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
              Ninguém bloqueado. Todo contrato com a trava foi assinado ou ainda está no prazo.
            </p>
          )}
          <Secao
            titulo={daNextFit.length || noCartao.length ? 'Bloqueados por falta de assinatura' : 'Bloqueados'}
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
    </div>
  );
}
