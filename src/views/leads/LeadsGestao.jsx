// Leads no visual novo da STRONIX Gestão. As regras são as mesmas da tela do
// Stronilead e moram no useLeads: aqui fica só o desenho.
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { cn } from '@/lib/utils';
import { Button } from '../../components/gestao/button.jsx';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '../../components/gestao/empty.jsx';
import { useLeads } from '../../hooks/useLeads.js';
import { ORDENS_DE_LEADS } from '../../lib/screenParams.js';
import { corDaEtapa } from '../pipeline/coresDasEtapas.js';
import { Escolha, Filtro, FiltrosDaTela } from '../lista/filtros.jsx';
import { CLASSE_DO_CABECALHO, FaixaQueFiltra } from '../lista/pecas.jsx';
import { COLUNAS_DE_LEADS, LinhaDoLead } from './PartesDeLeads.jsx';

const leads = (n) => `${n} ${n === 1 ? 'lead' : 'leads'}`;
const NOME_DA_ORDEM = { cadastro: 'Cadastro mais novo', acao: 'Próxima ação', contato: 'Mais tempo sem contato' };
const ORDENS = ORDENS_DE_LEADS.map((id) => ({ id, name: NOME_DA_ORDEM[id] }));

export function LeadsGestao({ troca = null, appUser, interactions, statuses, usersList, funnels, sources, selectedFunnelId, setSelectedFunnelId, db }) {
  const lista = useLeads({ interactions, statuses, usersList, funnels, sources, selectedFunnelId, setSelectedFunnelId, db });
  const { baseLeads, filteredLeads, visibleLeads, statusFilters, consultantFilters, origemFilter, order, setParams, stageNames, contaPorFase, naFaixa, hasActiveFilters, loadingFirst, now } = lista;
  const tituloRef = useRef(null);
  const linhasRef = useRef(null);
  // Os dois botões somem com o clique: o foco vai para o título e, no Mostrar
  // mais, para o primeiro lead que entrou.
  const limparFiltros = () => { tituloRef.current?.focus(); lista.limparFiltros(); };
  const mostrarMais = () => {
    flushSync(lista.mostrarMais);
    linhasRef.current?.children[visibleLeads.length]?.focus();
  };
  const faixa = [
    ...stageNames.map((nome, i) => ({ id: nome, nome, n: contaPorFase[nome] || 0, assunto: corDaEtapa(i) })),
    { id: 'Venda', nome: 'Venda', n: contaPorFase.Venda || 0, assunto: 'tranquilo' },
    { id: 'Perda', nome: 'Perda', n: contaPorFase.Perda || 0, assunto: 'neutro', cor: 'bg-foreground/25' },
  ];
  const trocarFase = (nome) => setParams({ stage: statusFilters.includes(nome) ? statusFilters.filter((f) => f !== nome) : [...statusFilters, nome] });
  const vazia = !loadingFirst && filteredLeads.length === 0;
  return (
    <div className="gestao relative -m-4 flex h-[calc(100%+2rem)] flex-col bg-background text-foreground animate-fade-in md:-m-8 md:h-[calc(100%+4rem)]">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 pb-10 md:px-10 md:pt-7">
        <div className="@container mx-auto max-w-[1160px]">
          {troca}
          <header className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 ref={tituloRef} tabIndex={-1} className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em] outline-none">Leads</h1>
              <p className="mt-1.5 text-[15px] text-muted-foreground">
                <span aria-live="polite">
                  {loadingFirst ? 'Carregando os leads…' : hasActiveFilters ? `${filteredLeads.length} de ${leads(baseLeads.length)}.` : `${leads(baseLeads.length)}${lista.funnelName ? ` no funil ${lista.funnelName}` : ''}.`}
                </span>
                {hasActiveFilters && !loadingFirst && <>{' '}<button type="button" onClick={limparFiltros} className="relative rounded font-medium text-marca-texto outline-none after:absolute after:-inset-3 hover:underline focus-visible:anel-foco">Limpar filtros</button></>}
              </p>
            </div>
            <FiltrosDaTela ativo={lista.hasPillState}>
              {(largo) => (
                <>
                  <Escolha rotulo="Funil" largo={largo} padrao={lista.selectedFunnelId} valor={lista.selectedFunnelId} onValor={lista.pickFunnel} itens={lista.funnelOptions.map((f) => ({ id: f.key, name: f.label, nota: f.note }))} />
                  <Filtro
                    rotulo="Consultor" limpar="Toda a equipe" largo={largo}
                    itens={lista.sellers.map((u) => ({ id: u.id, name: u.name, nota: u.id === appUser?.id ? 'você' : null }))}
                    curto={(u) => (u.name || '').split(' ')[0] || 'Consultor'}
                    valor={consultantFilters} onValor={(ids) => setParams({ resp: ids })}
                  />
                  {lista.origens.length > 0 && <Escolha rotulo="Origem" largo={largo} valor={origemFilter || null} onValor={(v) => setParams({ origem: v })} itens={[{ id: null, name: 'Todas as origens', curto: 'Origem' }, ...lista.origens.map((nome) => ({ id: nome, name: nome }))]} />}
                  <Escolha rotulo="Ordem" largo={largo} padrao="cadastro" valor={order} onValor={(v) => setParams({ order: v })} itens={ORDENS} />
                </>
              )}
            </FiltrosDaTela>
          </header>

          {!loadingFirst && baseLeads.length > 0 && (
            <FaixaQueFiltra rotulo="Leads por fase" itens={faixa} total={naFaixa} escolhidas={statusFilters} trocar={trocarFase} />
          )}

          {vazia ? (
            <Empty className="mt-6 py-16">
              <EmptyHeader>
                <EmptyTitle>Nenhum lead encontrado</EmptyTitle>
                <EmptyDescription>{hasActiveFilters ? 'Nenhum lead passa pelos filtros escolhidos.' : 'Este funil ainda não tem leads.'}</EmptyDescription>
              </EmptyHeader>
              {hasActiveFilters && <EmptyContent><Button size="lg" variant="secondary" onClick={limparFiltros}>Limpar filtros</Button></EmptyContent>}
            </Empty>
          ) : !loadingFirst && (
            <>
              <div aria-hidden="true" className={cn(CLASSE_DO_CABECALHO, COLUNAS_DE_LEADS)}>
                <span>Lead</span><span>Fase</span><span>Próxima ação</span><span className="text-right">Cadastro</span>
              </div>
              <div ref={linhasRef} className="pt-1.5 @max-4xl:mt-5 @max-4xl:border-t">
                {visibleLeads.map((l) => <LinhaDoLead key={l.id} l={l} etapas={stageNames} now={now} interactionIndex={lista.interactionIndex} />)}
              </div>
              {filteredLeads.length > visibleLeads.length && (
                <div className="mt-4 flex justify-center">
                  <Button size="lg" variant="secondary" onClick={mostrarMais}>Mostrar mais ({visibleLeads.length} de {filteredLeads.length})</Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
