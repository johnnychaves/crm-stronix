// A aba Enviadas: cada mensagem que entrou na fila num dia, com a hora, o
// aluno, a automação, o canal, a situação e o motivo de quem não recebeu
// (decisão do Johnny, 16/12/2026). Embaixo, quem pediu para não receber.
// Só leitura: quem grava a fila e as saídas é o servidor (api/_mensagens.js).
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { cn } from '../../lib/utils.js';
import { somarDias } from '../../lib/faltosos/dias.js';
import { NOME_DO_STATUS, motivoTexto } from '../../lib/mensagens/fila.js';
import { DIAS_PARA_TRAS, diaTexto, horaDoItem, instante, ordenarDoDia, resumoDoDia } from '../../lib/mensagens/enviadas.js';
import { useFilaDoDia, useSaidas } from '../../hooks/useMensagens.js';
import { CARTAO, CanalPill } from './partes.jsx';

const SETA = 'grid size-9 place-items-center rounded-lg border border-border bg-card text-muted-foreground outline-none hover:text-foreground focus-visible:anel-foco aria-disabled:cursor-not-allowed aria-disabled:opacity-45';

const COR_DO_STATUS = Object.freeze({
  enviada: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300',
  agendada: 'bg-slate-100 text-slate-700 dark:bg-white/[0.06] dark:text-slate-300',
  no_whatsapp: 'bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200',
  no_app: 'bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200',
  falhou: 'bg-rose-50 text-rose-800 dark:bg-rose-500/10 dark:text-rose-200',
  pulada: 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200',
});

const hora = (d) => (d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—');

function Numero({ rotulo, valor, tom }) {
  return (
    <div className="flex flex-col gap-0.5 px-5 py-3">
      <span className="text-[12.5px] text-muted-foreground">{rotulo}</span>
      <span className={cn('num font-display text-[22px] font-bold', tom)}>{valor}</span>
    </div>
  );
}

function LinhaDaFila({ item }) {
  const [aberta, setAberta] = useState(false);
  const motivo = item.motivo ? motivoTexto(item.motivo) : null;
  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="num w-12 shrink-0 text-[13px] text-muted-foreground">{hora(horaDoItem(item))}</span>
        <span className="min-w-0 flex-1">
          <LeadLink leadId={item.leadId} className="rounded-md text-[14px] font-semibold text-foreground outline-none hover:underline focus-visible:anel-foco">
            {item.nome || 'Aluno'}
          </LeadLink>
          {item.viaResponsavel && <span className="ml-1.5 text-[12px] text-muted-foreground">(responsável)</span>}
          <span className="block truncate text-[12.5px] text-muted-foreground">{item.automacaoNome}</span>
        </span>
        <CanalPill canal={item.canal} />
        <span className={cn('rounded-md px-2 py-0.5 text-[12px] font-semibold', COR_DO_STATUS[item.status] || COR_DO_STATUS.agendada)}>
          {NOME_DO_STATUS[item.status] || item.status}
        </span>
        {item.texto && (
          <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta}
            className="rounded-md text-[12.5px] font-semibold text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-brand-300">
            {aberta ? 'Esconder texto' : 'Ver texto'}
          </button>
        )}
      </div>
      {motivo && (
        <p className="mt-1 pl-16 text-[12.5px] text-muted-foreground">
          {item.motivo === 'sem_passe' && item.detalhe ? item.detalhe : motivo}
          {(item.motivo === 'falta' || item.motivo === 'sem_dado') && item.detalhe ? ` (${item.detalhe})` : ''}
        </p>
      )}
      {aberta && (
        <div className="mt-2 ml-16 rounded-xl bg-slate-50 px-3 py-2.5 text-[13px] whitespace-pre-wrap text-foreground dark:bg-white/[0.04]">
          {item.assunto && <p className="mb-1.5 font-semibold">{item.assunto}</p>}
          {item.texto}
        </div>
      )}
    </li>
  );
}

const desdeTexto = (iso) => {
  const d = instante(iso);
  return d ? d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
};

function Saidas({ db, ativo }) {
  const { saidas, pronto, erro } = useSaidas({ db, ativo });
  const lista = useMemo(() => [...saidas].sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')), [saidas]);
  return (
    <section className={CARTAO} aria-labelledby="msg-saidas">
      <div className="flex flex-wrap items-baseline gap-x-3 border-b border-border px-5 py-3">
        <h3 id="msg-saidas" className="font-display text-[15px] font-bold">Pediram para não receber</h3>
        <p className="text-[12.5px] text-muted-foreground">Vale só para as mensagens de relacionamento. As do contrato e das parcelas continuam.</p>
      </div>
      {erro && <p className="px-5 py-4 text-[13px] text-rose-700 dark:text-rose-300" role="alert">Não deu para ler essa lista. Recarregue a página.</p>}
      {!erro && !pronto && <p className="px-5 py-4 text-[13px] text-muted-foreground" role="status">Carregando…</p>}
      {!erro && pronto && !lista.length && <p className="px-5 py-4 text-[13px] text-muted-foreground">Ninguém pediu ainda.</p>}
      {!erro && pronto && lista.length > 0 && (
        <ul className="divide-y divide-border">
          {lista.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5">
              <LeadLink leadId={s.leadId || s.id} className="min-w-0 flex-1 rounded-md text-[14px] font-semibold outline-none hover:underline focus-visible:anel-foco">{s.nome || 'Aluno'}</LeadLink>
              {s.zap && <span className="text-[12.5px] text-muted-foreground">WhatsApp, respondeu SAIR em {desdeTexto(s.zap)}</span>}
              {s.email && <span className="text-[12.5px] text-muted-foreground">E-mail, pelo link em {desdeTexto(s.email)}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Enviadas({ db, hoje, ativo }) {
  const [dia, setDia] = useState(hoje);
  const primeiro = somarDias(hoje, -DIAS_PARA_TRAS);
  const diaVisto = dia > hoje ? hoje : dia;
  const { itens, pronto, erro } = useFilaDoDia({ db, dia: diaVisto, ativo });
  const lista = useMemo(() => ordenarDoDia(itens), [itens]);
  const n = resumoDoDia(itens);
  const voltar = () => { if (diaVisto > primeiro) setDia(somarDias(diaVisto, -1)); };
  const avancar = () => { if (diaVisto < hoje) setDia(somarDias(diaVisto, 1)); };

  return (
    <div className="flex flex-col gap-4">
      <section className={CARTAO} aria-labelledby="msg-enviadas">
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-3">
          <h3 id="msg-enviadas" className="mr-auto font-display text-[15px] font-bold">Mensagens do dia</h3>
          <button type="button" onClick={voltar} aria-disabled={diaVisto <= primeiro || undefined} aria-label="Dia anterior" className={SETA}><ChevronLeft size={16} aria-hidden="true" /></button>
          <span className="num min-w-[120px] text-center text-[14px] font-semibold" aria-live="polite">{diaTexto(diaVisto, hoje)}</span>
          <button type="button" onClick={avancar} aria-disabled={diaVisto >= hoje || undefined} aria-label="Próximo dia" className={SETA}><ChevronRight size={16} aria-hidden="true" /></button>
        </div>
        {erro && <p className="px-5 py-4 text-[13px] text-rose-700 dark:text-rose-300" role="alert">Não deu para ler as mensagens desse dia. Recarregue a página.</p>}
        {!erro && !pronto && <p className="px-5 py-6 text-center text-[13px] text-muted-foreground" role="status">Carregando…</p>}
        {!erro && pronto && (
          <>
            <div className="grid grid-cols-3 divide-x divide-border border-b border-border">
              <Numero rotulo="Enviadas" valor={n.enviada} tom="text-emerald-700 dark:text-emerald-300" />
              <Numero rotulo="Esperando a vez" valor={n.esperando} />
              <Numero rotulo="Não saíram" valor={n.naoSaiu} tom={n.naoSaiu ? 'text-amber-800 dark:text-amber-200' : undefined} />
            </div>
            {lista.length ? (
              <ul className="divide-y divide-border">{lista.map((i) => <LinhaDaFila key={i.id} item={i} />)}</ul>
            ) : (
              <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground">
                Nenhuma mensagem nesse dia. Elas aparecem aqui quando uma automação ligada encontra alguém para receber.
              </p>
            )}
          </>
        )}
      </section>
      <Saidas db={db} ativo={ativo} />
    </div>
  );
}
