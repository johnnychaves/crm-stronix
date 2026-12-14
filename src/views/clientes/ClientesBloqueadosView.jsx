// Clientes bloqueados (Modelos de contrato, etapa 2): quem a catraca deve
// barrar porque não assinou o contrato no prazo, e quem passa a ser barrado
// nos próximos dias. Enquanto a catraca passa pela Next Fit, a recepção
// bloqueia lá; quando o aluno assina, ele sai daqui sozinho. Quando a Gestão
// comandar a catraca, o bloqueio e o desbloqueio ficam automáticos.
import { useMemo } from 'react';
import { CheckCircle2, Lock, Clock } from 'lucide-react';
import { CONTRACT_STATUS, deriveContractStatus } from '../../lib/contracts.js';
import { listaDeBloqueados, DIAS_DO_AVISO } from '../../lib/contratoModelos/assinatura.js';
import { useBloqueadosPorAssinatura } from '../../hooks/useBloqueadosPorAssinatura.js';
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
  const link = linha.linkVencido ? 'Link vencido: mande de novo pela ficha' : linha.abriu ? 'Abriu o link e não assinou' : 'Ainda não abriu o link';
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

function Secao({ titulo, icone, linhas, agora, bloqueado, vazio }) {
  return (
    <section aria-labelledby={`sec-${bloqueado ? 'bloq' : 'vao'}`} className={CARD}>
      <h3 id={`sec-${bloqueado ? 'bloq' : 'vao'}`} className="flex items-center gap-2 border-b border-border px-4 py-3 font-display text-[15px] font-bold text-foreground">
        {icone}{titulo}<span className="ml-1 rounded-full bg-muted px-2 text-[12px] font-semibold text-muted-foreground">{linhas.length}</span>
      </h3>
      {linhas.length
        ? <ul className="divide-y divide-border">{linhas.map((l) => <Linha key={l.id} linha={l} agora={agora} bloqueado={bloqueado} />)}</ul>
        : <p className="px-4 py-6 text-sm text-muted-foreground">{vazio}</p>}
    </section>
  );
}

export function ClientesBloqueadosView({ db, contratos = SEM_CONTRATOS, contratosProntos = false, listenersActive = true }) {
  const relogio = useMinuteClock();
  const agora = useFrozenWhileIdle(relogio, listenersActive).getTime();
  const { docs, erro } = useBloqueadosPorAssinatura({ db, active: listenersActive });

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
      <div className={cn(CARD, 'flex gap-3 border-amber-300 bg-amber-50 p-4 text-[14px] text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-100')}>
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          Enquanto a catraca passa pela Next Fit, bloqueie esses alunos lá. Quando o aluno assina, ele sai desta lista sozinho:
          aí é só desbloquear na Next Fit. Quem bloqueia e com quantos dias se escolhe em cada contrato, em Configurações → Contratos.
        </p>
      </div>

      {erro && <p role="alert" className={cn(CARD, 'p-4 text-sm text-red-700 dark:text-red-400')}>Não deu para ler a lista. Recarregue a página.</p>}

      {!erro && !lista && (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      )}

      {lista && (
        <>
          {!lista.bloqueados.length && !lista.vaoBloquear.length && (
            <p className={cn(CARD, 'flex items-center gap-2 p-4 text-sm text-foreground')}>
              <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
              Ninguém bloqueado. Todo contrato com a trava foi assinado ou ainda está no prazo.
            </p>
          )}
          <Secao
            titulo="Bloqueados"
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
