import { useCallback, useMemo, useState } from 'react';
import { Route, Search } from 'lucide-react';
import { useCarreira } from '../../hooks/useCarreira.js';
import { useNpsDados } from '../../hooks/useNpsDados.js';
import { useProfessoresDados } from '../../hooks/useProfessoresDados.js';
import { useConsultoresDados } from '../../hooks/useConsultoresDados.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { consultoresDaCarreira, contasDoConsultor } from '../../lib/carreiraConsultor.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { hrefFor } from '../../lib/routes.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { foraDoPlano, trilhaDaPessoa } from '../../lib/carreira/trilhas.js';
import { placarDe, tempoNoNivel } from '../../lib/carreira/placar.js';
import { contasDoProfessor, janelaDeLeitura, periodoDaPessoa } from '../../lib/carreira/professor.js';
import { FilterBar, FilterChip } from '../dashboard/DashFilterBar.jsx';
import { LegendaDosEstados, ProfessoresTabela } from './ProfessoresTabela.jsx';
import { PeriodoControl } from './ProfessoresComum.jsx';

// A lista Carreira do gestor (mockup "Lista Carreira", 26/11/2026). A trilha da
// pílula e o período moram no endereço (`trilha` e `ciclo`). A busca pelo nome
// fica fora do endereço de propósito. As metas moram em Configurações → Plano
// de carreira, e as pesquisas dos alunos, no menu Pesquisas
// (src/views/pesquisas/); daqui só sai a nota do período de cada professor.
const porNome = (a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function ProfessoresView({ db, tenantId, usersList, funnels, liveLeads, interactions, listenersActive, contratosEstado = 'pronto' }) {
  // Um relógio só por montagem: as contas do período cortam no mesmo instante.
  const [agora] = useState(() => new Date());
  const { carreira, trilhas } = useCarreira({ db, listenersActive });
  // A pílula tem as trilhas das duas bases (professor e consultor, PR 4).
  const trilhasDaLista = useMemo(() => trilhas || [], [trilhas]);
  const trilhasDeProfessor = useMemo(() => trilhasDaLista.filter((t) => t.base === 'professor'), [trilhasDaLista]);
  const trilhasDeConsultor = useMemo(() => trilhasDaLista.filter((t) => t.base === 'consultor'), [trilhasDaLista]);
  const ctx = useMemo(() => ({ trilhas: trilhasDaLista, agora }), [trilhasDaLista, agora]);
  const [{ trilha: trilhaId, ciclo }, setParams] = useScreenParams('professores', ctx);
  const escolhida = trilhasDaLista.find((t) => t.id === trilhaId) ?? null;

  // A janela de leitura: o período escolhido da trilha da pílula, ou os
  // períodos de agora de todas as trilhas.
  const janela = useMemo(() => {
    if (!trilhas) return null;
    const alvo = escolhida ? [escolhida] : trilhasDaLista;
    return janelaDeLeitura(alvo.map((t) => periodoDaPessoa(t, t === escolhida ? ciclo : null, agora)));
  }, [trilhas, escolhida, trilhasDaLista, ciclo, agora]);

  const dados = useProfessoresDados({ db, inicioMs: janela?.inicio.getTime() ?? null, fimMs: janela?.fim.getTime() ?? null, listenersActive, contratosEstado });
  const { carregando, erro, professores, planos, contratos, clientes, graceDays, aulas, presencas } = dados;
  const nps = useNpsDados({ db, listenersActive });
  const [busca, setBusca] = useState('');

  // Quem o gestor tirou do plano de carreira não entra na lista.
  const ativos = useMemo(() => (professores || []).filter((p) => p.ativo !== false && !foraDoPlano(p)).sort(porNome), [professores]);
  const trilhaDe = useCallback((prof) => trilhaDaPessoa(prof, trilhasDeProfessor, { professor: true }), [trilhasDeProfessor]);

  // Os consultores (PR 4): quem vende e não é gestor. Sem consultor, o hook
  // fica sem janela e não lê nada.
  const consultores = useMemo(() => consultoresDaCarreira(usersList).filter((c) => !foraDoPlano(c)), [usersList]);
  const dadosC = useConsultoresDados({
    db, agora, liveLeads, interactions, listenersActive, contratosEstado,
    inicioMs: consultores.length ? janela?.inicio.getTime() ?? null : null,
    fimMs: consultores.length ? janela?.fim.getTime() ?? null : null,
  });
  const trilhaDoConsultor = useCallback((c) => trilhaDaPessoa(c, trilhasDeConsultor), [trilhasDeConsultor]);

  // A contagem da pílula: quantas pessoas ativas em cada trilha.
  const contagem = useMemo(() => {
    const c = new Map();
    const soma = (t) => { if (t) c.set(t.id, (c.get(t.id) ?? 0) + 1); };
    ativos.forEach((p) => soma(trilhaDe(p)));
    consultores.forEach((p) => soma(trilhaDoConsultor(p)));
    return c;
  }, [ativos, trilhaDe, consultores, trilhaDoConsultor]);

  const deProfessores = useMemo(() => {
    if (carregando || carreira === null || nps.carregando) return null;
    return ativos
      .filter((prof) => !escolhida || trilhaDe(prof)?.id === escolhida.id)
      .map((prof) => {
        const trilha = trilhaDe(prof);
        const href = hrefFor(tenantId, 'professorPerfil', { profId: prof.id });
        const semNome = 'Professor sem nome';
        if (!trilha) return { prof, trilha: null, placar: placarDe(null, null, {}), tempo: null, desde: null, href, semNome };
        const periodo = periodoDaPessoa(trilha, trilha === escolhida ? ciclo : null, agora);
        const contas = contasDoProfessor({ trilha, periodo, prof, clientes, contratos, planos, aulas, presencas, nps: { pesquisas: nps.pesquisas, totais: nps.totais }, graceDays, agora });
        return {
          prof,
          trilha,
          href,
          semNome,
          placar: placarDe(trilha, prof.nivel, contas.resultados),
          tempo: tempoNoNivel(trilha, prof, agora),
          desde: getSafeDateOrNull(prof.nivelDesde)?.toLocaleDateString('pt-BR') ?? null,
        };
      });
  }, [carregando, carreira, nps.carregando, nps.pesquisas, nps.totais, ativos, escolhida, trilhaDe, ciclo, agora, clientes, contratos, planos, graceDays, aulas, presencas, tenantId]);

  const deConsultores = useMemo(() => {
    if (!consultores.length) return [];
    if (dadosC.carregando || carreira === null) return null;
    return consultores
      .filter((c) => !escolhida || trilhaDoConsultor(c)?.id === escolhida.id)
      .map((c) => {
        const trilha = trilhaDoConsultor(c);
        const href = hrefFor(tenantId, 'consultorPerfil', { profId: c.id });
        const semNome = 'Consultor sem nome';
        if (!trilha) return { prof: c, trilha: null, placar: placarDe(null, null, {}), tempo: null, desde: null, href, semNome };
        const periodo = periodoDaPessoa(trilha, trilha === escolhida ? ciclo : null, agora);
        const contas = contasDoConsultor({
          trilha, periodo, pessoa: c, crm: dadosC.crm, users: usersList, funnels,
          contratos: dadosC.contratos, clientesPorId: dadosC.clientesPorId, graceDays: dadosC.graceDays,
          metaWeekdays: dadosC.metaWeekdays, history: dadosC.history, agora,
        });
        return {
          prof: c,
          trilha,
          href,
          semNome,
          placar: placarDe(trilha, c.nivel, contas.resultados),
          tempo: tempoNoNivel(trilha, c, agora),
          desde: getSafeDateOrNull(c.nivelDesde)?.toLocaleDateString('pt-BR') ?? null,
        };
      });
  }, [consultores, dadosC.carregando, dadosC.crm, dadosC.contratos, dadosC.clientesPorId, dadosC.graceDays, dadosC.metaWeekdays, dadosC.history, carreira, escolhida, trilhaDoConsultor, ciclo, agora, usersList, funnels, tenantId]);

  const linhas = deProfessores && deConsultores
    ? [...deProfessores, ...deConsultores].sort((a, b) => porNome(a.prof, b.prof))
    : null;

  const visiveis = linhas && busca.trim()
    ? linhas.filter((l) => semAcento(l.prof.nome).includes(semAcento(busca.trim())))
    : linhas;

  const configHref = hrefFor(tenantId, 'settings', { sub: 'carreira' });
  const periodoEscolhido = escolhida ? periodoDaPessoa(escolhida, ciclo, agora) : null;
  const opcoesDaTrilha = [
    { key: 'todas', label: 'Todas as trilhas', note: String(ativos.length + consultores.length) },
    ...trilhasDaLista
      .filter((t) => !t.arquivada || contagem.get(t.id))
      .map((t) => ({ key: t.id, label: t.nome, note: String(contagem.get(t.id) ?? 0) })),
  ];

  return (
    <div className="-m-4 animate-fade-in md:-m-8">
      <FilterBar
        title="Carreira"
        subline="Plano de carreira da equipe. Cada trilha tem o próprio período de avaliação."
      >
        <FilterChip
          icon={Route}
          label="Trilha"
          valueText={escolhida ? escolhida.nome : 'Todas'}
          active={Boolean(escolhida)}
          options={opcoesDaTrilha}
          value={escolhida ? escolhida.id : 'todas'}
          onPick={(k) => setParams({ trilha: k === 'todas' ? null : k, ciclo: null })}
        />
        {escolhida && periodoEscolhido && (
          <PeriodoControl trilha={escolhida} periodo={periodoEscolhido} agora={agora} onChave={(c) => setParams({ ciclo: c })} />
        )}
        {configHref && (
          <AppLink to={configHref} className="inline-flex h-[38px] items-center rounded-xl border border-border bg-card px-3 text-[13px] font-semibold shadow-card outline-none hover:border-brand-200 hover:text-brand-700 focus-visible:anel-foco dark:hover:text-brand-300">
            Configurar trilhas
          </AppLink>
        )}
      </FilterBar>

      <div className="px-4 pb-8 pt-2 md:px-8">
        {(erro || dadosC.erro || carreira?.erro) && <p role="alert" className="mb-3 text-[13px] font-semibold text-rose-700 dark:text-rose-300">Não deu para carregar tudo. Recarregue a página.</p>}
        {!visiveis ? (
          <p className="text-[13px] text-muted-foreground">Carregando a equipe…</p>
        ) : ativos.length + consultores.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border p-6 text-[13px] text-muted-foreground">
            Ninguém da equipe no plano de carreira ainda. Cadastre a equipe em Configurações, Equipe & acessos.
          </div>
        ) : (
          <>
            <label className="mb-3 flex h-[38px] max-w-[320px] items-center gap-2 rounded-xl border border-border bg-card px-3 shadow-card focus-within:anel-foco">
              <Search size={15} aria-hidden="true" className="flex-none text-muted-foreground" />
              <span className="sr-only">Buscar pelo nome</span>
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar pelo nome"
                autoComplete="off"
                className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-none"
              />
            </label>
            {visiveis.length === 0
              ? <p className="text-[13px] text-muted-foreground">Ninguém com esse nome.</p>
              : <ProfessoresTabela linhas={visiveis} tenantId={tenantId} />}
            <LegendaDosEstados />
          </>
        )}
      </div>
    </div>
  );
}
