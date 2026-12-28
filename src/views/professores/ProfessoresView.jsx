import { useCallback, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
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
import { Button } from '../../components/gestao/button.jsx';
import { UmFiltro } from '../financeiro/filtros.jsx';
import { Alerta, Aviso, Vazio } from '../financeiro/pecas.jsx';
import { MIOLO, TELA } from './aparencia.js';
import { LegendaDosEstados, ProfessoresTabela } from './ProfessoresTabela.jsx';
import { PeriodoControl } from './pecas.jsx';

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
    <div className={`gestao bg-background ${TELA}`}>
      <div className={MIOLO}>
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <h1 className="text-[clamp(28px,3vw,36px)] leading-[1.1] font-bold tracking-[-.025em]">Carreira</h1>
            <p className="mt-1.5 text-[15px] text-muted-foreground">Plano de carreira da equipe. Cada trilha tem o próprio período de avaliação.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <UmFiltro
              rotulo="Trilha" opcoes={opcoesDaTrilha.map((o) => ({ id: o.key, nome: o.label, nota: o.note }))} padrao="todas"
              valor={escolhida ? escolhida.id : 'todas'}
              onValor={(k) => setParams({ trilha: k === 'todas' ? null : k, ciclo: null })}
            />
            {escolhida && periodoEscolhido && (
              <PeriodoControl trilha={escolhida} periodo={periodoEscolhido} agora={agora} onChave={(c) => setParams({ ciclo: c })} />
            )}
            {configHref && <Button asChild size="lg" variant="secondary"><AppLink to={configHref}>Configurar trilhas</AppLink></Button>}
          </div>
        </header>

        {(erro || dadosC.erro || carreira?.erro) && <Alerta>Não deu para carregar tudo. Recarregue a página.</Alerta>}
        {!visiveis ? (
          <Aviso>Carregando a equipe…</Aviso>
        ) : ativos.length + consultores.length === 0 ? (
          <Vazio>Ninguém da equipe no plano de carreira ainda. Cadastre a equipe em Configurações, em Equipe.</Vazio>
        ) : (
          <div className="flex flex-col gap-4">
            <label className="flex h-10 w-full max-w-[320px] items-center gap-2 rounded-full bg-muted px-4 focus-within:anel-foco pointer-coarse:h-11">
              <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <span className="sr-only">Buscar pelo nome</span>
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar pelo nome"
                autoComplete="off"
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
            </label>
            {visiveis.length === 0
              ? <Aviso>Ninguém com esse nome.</Aviso>
              : <><ProfessoresTabela linhas={visiveis} tenantId={tenantId} /><LegendaDosEstados /></>}
          </div>
        )}
      </div>
    </div>
  );
}
