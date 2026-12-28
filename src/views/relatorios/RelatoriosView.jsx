// Tela dos Relatórios do Stronilead (spec docs/superpowers/specs/2026-10-09-relatorios-de-leads-design.md):
// o relatório de Leads, com cinco submenus, e o de Clientes, com três (Base de
// clientes, Renovações e Saídas). Os que dependem da catraca e das parcelas só
// existem na STRONIX Gestão, que tem a tela dela (gestao/RelatoriosGestao.jsx).
// O período, os filtros, as leituras, as contas, a planilha e a impressão moram
// no useRelatorios, dividido com a Gestão: aqui fica só o desenho, no molde do
// handoff em docs/superpowers/specs/handoff-relatorios/.
//
// A lista ao lado mostra só o nome de cada relatório, sem número (decisão do
// Johnny, 15/10/2026).
import { useMemo } from 'react';
import { cn } from '../../lib/utils.js';
import { monthText } from '../../lib/operacional/month.js';
import { relatoriosGroup, relatoriosSection } from '../../lib/relatoriosRail.js';
import { compareTextOf, apptsPartialOf } from '../../lib/relatorios/leads/base.js';
import { ReportPrintContext } from '../../lib/relatorios/leads/impressao.js';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { RETRATOS, useRelatorioAberto, useRelatorios, useSaidaDoRelatorio } from '../../hooks/useRelatorios.js';
import { DashedNote } from '../dashboard/CrmParts.jsx';
import { RelatoriosRail } from './RelatoriosRail.jsx';
import { RelatoriosToolbar } from './RelatoriosToolbar.jsx';
import { ExportButton, PrintButton } from './ReportParts.jsx';
import { EntradaSection } from './EntradaSection.jsx';
import { ConversaoSection } from './ConversaoSection.jsx';
import { VisitasSection } from './VisitasSection.jsx';
import { PerdasSection } from './PerdasSection.jsx';
import { ParadosSection } from './ParadosSection.jsx';
import { BaseSection } from './BaseSection.jsx';
import { RenovacoesSection } from './RenovacoesSection.jsx';
import { SaidasSection } from './SaidasSection.jsx';
import { FiltrosDeClientes } from './FiltrosDeClientes.jsx';

const SECTIONS = Object.freeze({
  entrada: EntradaSection,
  conversao: ConversaoSection,
  'visitas-e-aulas': VisitasSection,
  perdas: PerdasSection,
  parados: ParadosSection,
  base: BaseSection,
  renovacoes: RenovacoesSection,
  saidas: SaidasSection,
});

export function RelatoriosView({
  db, appUser, usersList, funnels, sources, liveLeads, interactions, listenersActive = true, contratosEstado = 'pronto', section, onSection, tenantName = '',
}) {
  const secao = relatoriosSection(section);
  const secoes = useMemo(() => [secao], [secao]);
  const dados = useRelatorios({
    db, appUser, usersList, funnels, sources, liveLeads, interactions, listenersActive, contratosEstado, secao, secoes,
  });
  const { now, todayKey, params, setParams, paramsCtx, people, leadFunnels, origens, planosDaBarra, profsDaBarra, period, controleDoPeriodo, hrefOf, queryOf } = dados;
  const { dias, resp, origem, funnel, planoIds, profIds } = params;
  // As datas da lista do ano de agora saem sem o ano.
  const year = now.getFullYear();
  const clientes = relatoriosGroup(secao) === 'clientes';
  const snapshot = RETRATOS.includes(secao);
  const { failed, shown, veiled } = useRelatorioAberto(dados, secao);
  // O texto do comparado ("vs. os 14 primeiros dias de agosto de 2026") fala dos
  // números que estão na tela: sob o véu, é o do resultado velho.
  const compareText = shown ? compareTextOf(shown.period, shown.cmp) : null;

  // Que lista é esta: o submenu mais o endereço (período, filtros e o recorte da
  // lista). Quando muda, a lista volta aos 50 primeiros. Sai dos filtros do
  // endereço, e não do relógio de um minuto nem dos dados, então um lead novo
  // que chega ao vivo não fecha o "Mostrar mais". É texto de propósito (um array
  // seria outro a cada render), e nunca entra numa key: a lista tem de continuar
  // montada quando o filtro troca, para o foco ir ao número dela.
  const listId = `${secao}${screenParamsQuery('relatorios', params, paramsCtx)}`;

  // Clicar no submenu que já está aberto não troca nada: o App navegaria para o
  // mesmo endereço sem o recorte, e a lista perderia o filtro sem ninguém ter
  // pedido. O link de cada item leva o mesmo endereço, para o Ctrl+clique abrir
  // o submenu em outra aba com o período e os filtros.
  const goSection = (id) => {
    if (id === secao) return;
    onSection(id, queryOf(id));
  };

  // O período da barra, no meio da frase da lista ("5 relatórios, outubro de
  // 2026"): o mês sem o "em andamento", que a barra já diz. Leads parados não tem período.
  const railPeriodLabel = snapshot ? null
    : period.kind === 'mes' ? monthText(period.monthKey, { capitalized: false }) : period.label.toLowerCase();
  const onCut = (code) => setParams({ recorte: code });
  const monthOptions = controleDoPeriodo.meses
    .map((k) => ({ key: k, label: `${monthText(k)}${k === controleDoPeriodo.currentKey ? ' · em andamento' : ''}` }));

  const { canExport, exportable, doExport, doPrint, printSheet } = useSaidaDoRelatorio({ dados, secao, shown, veiled, appUser, tenantName });
  const exportAction = canExport ? (
    <div className="flex flex-none items-center gap-2">
      <PrintButton onPrint={doPrint} disabled={!exportable} />
      <ExportButton onExport={doExport} disabled={!exportable} />
    </div>
  ) : null;
  // A tela do submenu do resultado que está na tela (o de agora ou o de sob o véu, que é sempre o mesmo submenu).
  const Section = SECTIONS[secao];

  return (
    <div className="animate-fade-in flex flex-col gap-6 font-sans lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-7">
      {/* A lista de relatórios sem título: o título da tela é o do cabeçalho do App. */}
      <aside className="lg:sticky lg:top-6">
        <RelatoriosRail section={secao} onSection={goSection} hrefOf={hrefOf} periodLabel={railPeriodLabel} />
      </aside>
      <div className="min-w-0 flex-1">
        <RelatoriosToolbar
          showPeriod={!snapshot}
          showDias={secao === 'parados'}
          dias={dias}
          onDias={(v) => setParams({ dias: v })}
          period={period}
          todayKey={todayKey}
          onPeriod={controleDoPeriodo.onPeriod}
          onRange={controleDoPeriodo.onRange}
          monthKey={controleDoPeriodo.monthKey}
          monthOptions={monthOptions}
          onMonth={controleDoPeriodo.onMonth}
          canPrev={controleDoPeriodo.canPrev}
          canNext={controleDoPeriodo.canNext}
          onPrev={controleDoPeriodo.onPrev}
          onNext={controleDoPeriodo.onNext}
          resp={resp}
          people={people}
          onResp={(ids) => setParams({ resp: ids })}
          origem={origem}
          origens={origens}
          onOrigem={(v) => setParams({ origem: v })}
          funnel={funnel}
          funnels={leadFunnels}
          onFunnel={(v) => setParams({ funnel: v })}
          filters={clientes ? {
            on: planoIds.length > 0 || profIds.length > 0,
            controls: (compact) => (
              <FiltrosDeClientes
                planos={planosDaBarra}
                planoIds={planoIds}
                onPlanos={(ids) => setParams({ planoIds: ids })}
                profs={profsDaBarra}
                profIds={profIds}
                onProfs={(ids) => setParams({ profIds: ids })}
                compact={compact}
              />
            ),
          } : null}
        />
        {/* Uma região de estado só, sempre no DOM: o leitor de tela só anuncia o texto
            que entra numa região que já existia, então "carregando" e "não deu para
            carregar" aparecem aqui dentro, e não no lugar dela. */}
        <div role="status">
          {failed ? (
            <DashedNote title="Não deu para carregar o período." text="Confira a internet e abra a tela de novo." />
          ) : !shown ? (
            <p className="py-12 text-center text-[13px] text-muted-foreground">Carregando os números do período.</p>
          ) : null}
        </div>
        {!failed && shown && (
          // Sob o véu, o conteúdo velho não recebe foco nem leitura (inert), além de
          // ficar apagado e sem clique. O scroll-mt-32 vale para o que recebe foco
          // aqui dentro: quem volta com Shift+Tab faz o navegador rolar o item até o
          // topo da área que rola, e sem a margem ele ficava escondido atrás da barra
          // fixa (medido a 1280px: 15 de 40 paradas atrás da barra). Os 128px cobrem
          // a barra em uma ou duas linhas. A barra fica fora daqui: ela não rola.
          <div
            aria-busy={veiled}
            inert={veiled}
            className={cn(
              'transition-opacity motion-reduce:transition-none [&_:is(a,button,[tabindex])]:scroll-mt-32',
              veiled && 'pointer-events-none opacity-35'
            )}
          >
            <ReportPrintContext.Provider value={printSheet}>
              <Section
                report={shown.report}
                compareText={compareText}
                listId={listId}
                year={year}
                onCut={onCut}
                exportAction={exportAction}
                apptsPartial={apptsPartialOf(shown.period, shown.cmp)}
                allRows={shown.allRows}
                period={shown.period}
                now={now}
              />
            </ReportPrintContext.Provider>
          </div>
        )}
      </div>
    </div>
  );
}
