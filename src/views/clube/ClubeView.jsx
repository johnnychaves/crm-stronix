import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useClube, useResumoDoClube } from '../../hooks/useClube.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { ACTIONS, can, isGestor } from '../../lib/acesso.js';
import { configDoClube } from '../../lib/clube/config.js';
import { nomeDoMes } from '../../lib/clube/pontos.js';
import { milhar, paraEntregar, reais, valorDosPontos } from '../../lib/clube/tela.js';
import { hojeEmBrasilia } from '../../lib/faltosos/dias.js';
import { BOTAO_CHEIO } from '../financeiro/estilos.js';
import { FilterBar } from '../dashboard/DashFilterBar.jsx';
import { ChaveDoClube } from '../loja/ChaveDoClube.jsx';
import { TAB_CONTAGEM, TAB_TRIGGER } from '../professores/ProfessoresComum.jsx';
import { ComoGanha } from './ComoGanha.jsx';
import { CARTAO, ERRO } from './estilos.js';
import { PremioGaveta } from './PremioGaveta.jsx';
import { Premios } from './Premios.jsx';
import { Resgates } from './Resgates.jsx';

// O Clube de recompensas (Johnny, 23/12/2026; telas aprovadas em
// https://claude.ai/artifact/NtGJa3x7g4CacoyNtZnaWA): a recepção entrega os
// prêmios, e quem cuida do clube mexe nos prêmios e em como o aluno ganha
// pontos. A tela abre com o clube desligado, para montar tudo antes de ligar.
const LENDO = 'm-0 text-[13.5px] text-muted-foreground';

export function ClubeView({ db, appUser, aba, onAba, listenersActive }) {
  const { clube, modalities, planos } = useGeneralConfig() ?? {};
  const config = clube ?? configDoClube(null);
  const hojeDia = hojeEmBrasilia(useMinuteClock());
  const monta = can(appUser, ACTIONS.CLUBE_MONTAR);
  const { abertos, entregues, pix, premios, erro } = useClube({ db, hojeDia, listenersActive });
  const resumo = useResumoDoClube();
  const [editando, setEditando] = useState(null); // { premio } com premio null no novo
  const ids = useMemo(() => (pix ?? []).map((p) => p.leadId), [pix]);
  const leads = useLeadsPorId({ db, ids, enabled: listenersActive });

  const atual = monta && ['premios', 'ganhos'].includes(aba) ? aba : 'resgates';
  const pronta = Boolean(clube?.pronta) && !clube.erro;
  const fila = abertos ? paraEntregar(abertos, hojeDia).length : 0;
  // Quem monta sem ser gestor só grava depois da primeira ligada: o documento
  // nasce com a chave, que é do gestor.
  const trava = !isGestor(appUser) && !config.desde;

  let corpo;
  if (erro || clube?.erro) corpo = <p role="alert" className={ERRO}>Não deu para carregar o Clube. Recarregue a página.</p>;
  else if (!pronta || !abertos || !pix || !premios) corpo = <p className={LENDO}>Carregando o Clube…</p>;
  else {
    corpo = (
      <Tabs value={atual} onValueChange={onAba} className="gap-4">
        {monta && (
          <TabsList variant="line" className="w-full justify-start gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
            <TabsTrigger value="resgates" className={TAB_TRIGGER}>Resgates{fila > 0 && <span className={TAB_CONTAGEM}>{fila}</span>}</TabsTrigger>
            <TabsTrigger value="premios" className={TAB_TRIGGER}>Prêmios</TabsTrigger>
            <TabsTrigger value="ganhos" className={TAB_TRIGGER}>Como ganha</TabsTrigger>
          </TabsList>
        )}
        <TabsContent value="resgates" tabIndex={-1} className="flex flex-col gap-4">
          <Numeros resumo={resumo} hojeDia={hojeDia} pix={pix} />
          <Resgates abertos={abertos} entregues={entregues} pix={pix} leads={leads} hojeDia={hojeDia} podePagar={monta} appUser={appUser} onMudou={resumo.reler} />
        </TabsContent>
        {monta && <TabsContent value="premios" tabIndex={-1}><Premios db={db} appUser={appUser} premios={premios} trocas={resumo.dados?.porPremio ?? null} onEditar={(premio) => setEditando({ premio })} /></TabsContent>}
        {monta && (
          <TabsContent value="ganhos" tabIndex={-1} className="flex flex-col gap-4">
            {trava && <p className={LENDO}>O gestor precisa ligar o Clube na Loja antes da primeira mudança aqui.</p>}
            <ComoGanha db={db} appUser={appUser} config={config} planos={planos ?? []} modalidades={modalities ?? []} trava={trava} />
          </TabsContent>
        )}
      </Tabs>
    );
  }

  return (
    <div className="-m-4 animate-fade-in md:-m-8">
      <FilterBar title="Clube de recompensas" subline="O que os alunos ganham por indicar e treinar, e o que eles trocam.">
        {atual === 'premios' && premios && <button type="button" onClick={() => setEditando({ premio: null })} className={BOTAO_CHEIO}><Plus className="size-4" aria-hidden="true" />Novo prêmio</button>}
      </FilterBar>
      <div className="flex flex-col gap-4 px-4 pb-8 pt-2 md:px-8">
        {pronta && !config.ligada && (
          <div className={cn(CARTAO, 'flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-4')}>
            <div className="min-w-0 flex-1 basis-[300px]">
              <p className="m-0 text-[14.5px] font-semibold">O clube está desligado</p>
              <p className="m-0 mt-0.5 text-[13px] text-muted-foreground">Nenhum aluno vê nada e ninguém ganha pontos. Dá para montar os prêmios antes de ligar.{isGestor(appUser) ? '' : ' Quem liga é o gestor.'}</p>
            </div>
            {isGestor(appUser) && <ChaveDoClube db={db} appUser={appUser} ligada={false} />}
          </div>
        )}
        {corpo}
      </div>
      {editando && premios && <PremioGaveta db={db} appUser={appUser} premio={editando.premio} premios={premios} onClose={() => setEditando(null)} />}
    </div>
  );
}

function Numeros({ resumo, hojeDia, pix }) {
  const d = resumo.dados;
  const mes = nomeDoMes(hojeDia.slice(0, 7));
  const vazio = resumo.erro ? 'Não deu para ler' : 'Lendo…';
  const aPagar = pix.reduce((s, p) => s + (p.teste ? 0 : p.valorCentavos), 0);
  const itens = [
    [`Amigos que fecharam em ${mes}`, d && milhar(d.fecharam), d && `de ${milhar(d.indicados)} ${d.indicados === 1 ? 'indicado' : 'indicados'}`],
    [`Pix pago em ${mes}`, d && reais(d.pix.centavos), aPagar ? `mais ${reais(aPagar)} a pagar` : 'nada a pagar'],
    [`Prêmios entregues em ${mes}`, d && milhar(d.premios.entregues), d && `${milhar(d.premios.pontos)} pontos trocados`],
    ['Pontos com os alunos', d && (d.comAlunos.pontos == null ? '—' : milhar(d.comAlunos.pontos)), d && (d.comAlunos.pontos == null ? 'A primeira conta sai amanhã cedo' : `valem ${valorDosPontos(d.comAlunos.pontos)} em prêmios`)],
  ];
  return (
    <section aria-label="Números do mês" className={cn(CARTAO, 'grid grid-cols-2 xl:grid-cols-4')}>
      {itens.map(([rotulo, valor, sub]) => (
        <div key={rotulo} className="min-w-0 px-6 py-4">
          <p className="m-0 text-[12.5px] text-muted-foreground">{rotulo}</p>
          <p className="m-0 mt-1.5 font-display text-[26px] font-bold leading-none tracking-tight tabular-nums">{valor ?? '—'}</p>
          <p className="m-0 mt-1.5 text-[12.5px] text-muted-foreground">{d ? sub : vazio}</p>
        </div>
      ))}
    </section>
  );
}
