// A aba Enviadas: cada mensagem que entrou na fila num dia, com a hora, o
// aluno, a automação, o canal, a situação e o motivo de quem não recebeu
// (decisão do Johnny, 16/12/2026). Quem pediu para não receber abre numa
// gaveta. Só leitura: quem grava a fila e as saídas é o servidor
// (api/_mensagens.js).
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { usePaginas } from '../../hooks/usePaginas.js';
import { useFilaDoDia, useSaidas } from '../../hooks/useMensagens.js';
import { cn } from '../../lib/utils.js';
import { somarDias } from '../../lib/faltosos/dias.js';
import { NOME_DO_STATUS, motivoTexto } from '../../lib/mensagens/fila.js';
import { DIAS_PARA_TRAS, diaTexto, horaDoItem, instante, ordenarDoDia, resumoDoDia } from '../../lib/mensagens/enviadas.js';
import { GavetaDoCrm } from '../crm/pecas.jsx';
import { NOME } from '../financeiro/aparencia.js';
import { Passador } from '../financeiro/filtros.jsx';
import { Aviso, Vazio } from '../financeiro/pecas.jsx';
import { Paginas } from '../professores/pecas.jsx';
import { Canais } from './partes.jsx';

const COR_DO_STATUS = Object.freeze({ enviada: 'text-tranquilo-texto', falhou: 'text-grave-texto', pulada: 'text-atencao-texto' });

const hora = (d) => (d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) : '—');

const porque = (item) => {
  if (!item.motivo) return null;
  const texto = item.motivo === 'sem_passe' && item.detalhe ? item.detalhe : motivoTexto(item.motivo);
  return (item.motivo === 'falta' || item.motivo === 'sem_dado') && item.detalhe ? `${texto} (${item.detalhe})` : texto;
};

function LinhaDaFila({ item }) {
  const [aberta, setAberta] = useState(false);
  const motivo = porque(item);
  return (
    <li className="border-b border-border py-2.5 last:border-b-0">
      <div className="flex items-start gap-3 sm:items-center">
        <span className="w-11 shrink-0 text-[14px] leading-5 text-muted-foreground tabular-nums">{hora(horaDoItem(item))}</span>
        <div className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
          <p className="min-w-0 text-[15px] leading-5">
            <LeadLink leadId={item.leadId} className={NOME}>{item.nome || 'Aluno'}</LeadLink>
            {item.viaResponsavel && <span className="ml-1.5 text-[13px] text-muted-foreground">(responsável)</span>}
            <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">{item.automacaoNome}</span>
          </p>
          <p className="min-w-0 text-[14px] leading-5 sm:text-right">
            <span className={cn('font-medium', COR_DO_STATUS[item.status])}>{NOME_DO_STATUS[item.status] || item.status}</span>
            {motivo && <span className="block text-[13px] leading-[18px] text-muted-foreground">{motivo}</span>}
          </p>
        </div>
        <Canais canais={[item.canal]} className="mt-0.5 sm:mt-0" />
        {item.texto
          ? <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground pointer-coarse:size-11" aria-expanded={aberta} aria-label={aberta ? 'Esconder texto' : 'Ver texto'} onClick={() => setAberta((v) => !v)}><ChevronDown className={cn('transition-transform motion-reduce:transition-none', aberta && 'rotate-180')} /></Button>
          : <span className="w-7 shrink-0" />}
      </div>
      {aberta && (
        <div className="mt-2 rounded-2xl bg-muted px-4 py-3 text-[14px] leading-[21px] whitespace-pre-wrap [overflow-wrap:anywhere] sm:ml-14">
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
  const [aberta, setAberta] = useState(false);
  const lista = useMemo(() => [...saidas].sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR')), [saidas]);
  return (
    <>
      <Button type="button" variant="secondary" size="lg" onClick={() => setAberta(true)}>Pediram para não receber{lista.length > 0 && <span className="text-muted-foreground tabular-nums">{lista.length}</span>}</Button>
      {aberta && (
        <GavetaDoCrm titulo="Pediram para não receber" sub="Vale só para as mensagens de relacionamento. As do contrato e das parcelas continuam." onFechar={() => setAberta(false)}>
          {erro ? <Aviso erro>Não deu para ler essa lista. Recarregue a página.</Aviso>
            : !pronto ? <Aviso>Carregando…</Aviso>
              : !lista.length ? <Aviso>Ninguém pediu ainda.</Aviso> : (
                <ul>
                  {lista.map((s) => (
                    <li key={s.id} className="border-b border-border py-3 text-[14px] leading-5 text-muted-foreground last:border-b-0">
                      <LeadLink leadId={s.leadId || s.id} className={cn(NOME, 'text-[15px] text-foreground')}>{s.nome || 'Aluno'}</LeadLink>
                      {s.zap && <span className="block">WhatsApp, respondeu SAIR em {desdeTexto(s.zap)}</span>}
                      {s.email && <span className="block">E-mail, pelo link em {desdeTexto(s.email)}</span>}
                    </li>
                  ))}
                </ul>
              )}
        </GavetaDoCrm>
      )}
    </>
  );
}

const Parte = ({ n, nome, tom }) => <span className="whitespace-nowrap"><b className={cn('text-[17px] font-semibold tabular-nums', tom)}>{n}</b> <span className="text-muted-foreground">{nome}</span></span>;

export function Enviadas({ db, hoje, ativo }) {
  const [dia, setDia] = useState(hoje);
  const primeiro = somarDias(hoje, -DIAS_PARA_TRAS);
  const diaVisto = dia > hoje ? hoje : dia;
  const { itens, pronto, erro } = useFilaDoDia({ db, dia: diaVisto, ativo });
  const lista = useMemo(() => ordenarDoDia(itens), [itens]);
  const n = resumoDoDia(itens);
  const { visiveis, listaRef, pe } = usePaginas(lista, diaVisto);

  return (
    <section aria-label="Mensagens do dia">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Passador
          rotulo="Dia" texto={diaTexto(diaVisto, hoje)}
          antes={{ nome: 'Dia anterior', vai: diaVisto > primeiro ? () => setDia(somarDias(diaVisto, -1)) : null }}
          depois={{ nome: 'Próximo dia', vai: diaVisto < hoje ? () => setDia(somarDias(diaVisto, 1)) : null }}
        />
        {pronto && !erro && lista.length > 0 && (
          <p role="status" className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-[14px]">
            <Parte n={n.enviada} nome={n.enviada === 1 ? 'enviada' : 'enviadas'} tom={n.enviada ? 'text-tranquilo-texto' : undefined} />
            <Parte n={n.esperando} nome="esperando a vez" />
            <Parte n={n.naoSaiu} nome={n.naoSaiu === 1 ? 'não saiu' : 'não saíram'} tom={n.naoSaiu ? 'text-atencao-texto' : undefined} />
          </p>
        )}
        <span className="sm:ml-auto"><Saidas db={db} ativo={ativo} /></span>
      </div>
      {erro && <Aviso erro>Não deu para ler as mensagens desse dia. Recarregue a página.</Aviso>}
      {!erro && !pronto && <Aviso>Carregando…</Aviso>}
      {!erro && pronto && (lista.length
        ? <><ul ref={listaRef} className="mt-4 scroll-mt-20">{visiveis.map((i) => <LinhaDaFila key={i.id} item={i} />)}</ul><Paginas {...pe} /></>
        : <div className="mt-5"><Vazio>Nenhuma mensagem nesse dia. Elas aparecem aqui quando uma automação ligada encontra alguém para receber.</Vazio></div>)}
    </section>
  );
}
