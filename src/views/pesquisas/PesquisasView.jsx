import { useMemo } from 'react';
import { ClipboardList } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/tabs.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useNpsDados, useNpsRespostas } from '../../hooks/useNpsDados.js';
import { useProfessoresDados } from '../../hooks/useProfessoresDados.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { ACTIONS, can } from '../../lib/acesso.js';
import { temLoja } from '../../lib/loja.js';
import { npsLinkDe } from '../../lib/npsLink.js';
import { dayKeyOf } from '../../lib/operacional/month.js';
import { comentariosDaPesquisa, evolucaoDaAcademia, linhasDosProfessores, pesquisaAnterior, pesquisaPadrao, pesquisasDaTela } from '../../lib/pesquisasTela.js';
import { estadoDaPesquisa, semProfessorNoDia, turmasDoDia } from '../../lib/professor/pesquisas.js';
import { origemDosLinks } from '../../lib/produto.js';
import { hrefFor } from '../../lib/routes.js';
import { FilterBar, FilterChip } from '../dashboard/DashFilterBar.jsx';
import { PesquisasTab } from '../professores/PesquisasTab.jsx';
import { TAB_CONTAGEM, TAB_TRIGGER } from '../professores/ProfessoresComum.jsx';
import { periodoTexto, prazoTexto } from '../professores/pesquisasTexto.js';
import { Comentarios } from './Comentarios.jsx';
import { BOTAO_PEQUENO, LINK } from './estilos.js';
import { Professores } from './Professores.jsx';
import { Resultado } from './Resultado.jsx';

// As Pesquisas dos alunos (Johnny, 22/12/2026; telas aprovadas em
// https://claude.ai/artifact/Um8kszZnKthwNcaexcPU5g): o resultado da pesquisa
// escolhida, os comentários, a nota de cada professor e a lista de todas, onde
// se cria, abre e encerra (o PesquisasTab, que antes ficava na Carreira). Só
// com a chave ligada na Loja (src/lib/pesquisasLoja.js) e a permissão
// pesquisas.montar.
const AVISO = 'm-0 rounded-[18px] border border-dashed border-border bg-card p-6 text-[13.5px] text-muted-foreground';

export function PesquisasView({ db, appUser, tenantId, aba, onAba, listenersActive, contratosEstado = 'pronto' }) {
  const chave = useGeneralConfig()?.pesquisas;
  const ligada = Boolean(chave?.ligada);
  return (
    <div className="-m-4 animate-fade-in md:-m-8">
      {ligada ? <Tela db={db} appUser={appUser} tenantId={tenantId} aba={aba} onAba={onAba} listenersActive={listenersActive} contratosEstado={contratosEstado} /> : (
        <>
          <Cabecalho />
          <div className="px-4 pb-8 pt-2 md:px-8">
            {!chave?.pronta ? <p className="text-[13px] text-muted-foreground">Carregando as pesquisas…</p>
              : chave.erro ? <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-300">Não deu para carregar as pesquisas. Recarregue a página.</p>
                : (
                  <div className={AVISO}>
                    <p className="m-0">As Pesquisas estão desligadas. As notas e os comentários guardados voltam quando elas forem ligadas na Loja.</p>
                    {temLoja(appUser) && <AppLink to={hrefFor(tenantId, 'loja')} className={`${LINK} mt-3`}>Abrir a Loja</AppLink>}
                  </div>
                )}
          </div>
        </>
      )}
    </div>
  );
}

const Cabecalho = ({ children }) => <FilterBar title="Pesquisas" subline="O que os alunos acham da academia e dos professores.">{children}</FilterBar>;

function Tela({ db, appUser, tenantId, aba, onAba, listenersActive, contratosEstado }) {
  const toast = useToast();
  const agora = useMinuteClock();
  const hoje = dayKeyOf(agora);
  const { professores, planos, contratos, clientes, clientesProntos, erro: erroClientes } = useProfessoresDados({ db, listenersActive, contratosEstado });
  const { pesquisas, totais, carregando, erro } = useNpsDados({ db, listenersActive });

  const lista = useMemo(() => pesquisasDaTela(pesquisas, hoje), [pesquisas, hoje]);
  const ctx = useMemo(() => ({ pesquisas: lista, professores }), [lista, professores]);
  const [params, setParams] = useScreenParams('pesquisas', ctx);
  const padrao = useMemo(() => pesquisaPadrao(lista, totais, hoje), [lista, totais, hoje]);
  const pesquisa = lista.find((p) => p.id === params.pesquisa) ?? padrao;
  const anterior = pesquisa ? pesquisaAnterior(lista, pesquisa) : null;
  const aberta = pesquisa ? estadoDaPesquisa(pesquisa, hoje) === 'aberta' : false;

  const { respostas, carregando: lendo, erro: erroRespostas } = useNpsRespostas({ db, pesquisaId: pesquisa?.id, enabled: listenersActive });
  const comentarios = useMemo(() => (pesquisa ? comentariosDaPesquisa(respostas, pesquisa) : []), [respostas, pesquisa]);
  const linhas = useMemo(() => (pesquisa ? linhasDosProfessores({ pesquisa, anterior, totais, professores }) : []), [pesquisa, anterior, totais, professores]);
  const evolucao = useMemo(() => (pesquisa ? evolucaoDaAcademia(lista, totais, pesquisa) : []), [lista, totais, pesquisa]);
  const clientesPorId = useMemo(() => new Map(clientes.map((c) => [c.id, c])), [clientes]);
  const profsPorId = useMemo(() => new Map((professores || []).map((p) => [p.id, p])), [professores]);

  // As turmas de hoje, para o formulário da pesquisa nova, e as do clique, que
  // a abertura grava. Só com os clientes lidos.
  const turmasHoje = useMemo(
    () => (clientesProntos ? turmasDoDia({ clientes, contratos, planos, professores, agora }) : null),
    [clientesProntos, clientes, contratos, planos, professores, agora],
  );
  const semProfessorHoje = useMemo(
    () => (turmasHoje ? semProfessorNoDia({ clientes, contratos, agora, turmas: turmasHoje }) : 0),
    [turmasHoje, clientes, contratos, agora],
  );
  const turmasDoMomento = (instante) => {
    const turmas = turmasDoDia({ clientes, contratos, planos, professores, agora: instante });
    return { turmas, semProfessor: semProfessorNoDia({ clientes, contratos, agora: instante, turmas }) };
  };

  const copiarLink = async (prof) => {
    try {
      await navigator.clipboard.writeText(npsLinkDe(origemDosLinks(appUser?.tenantModules, window.location.origin), tenantId, prof.npsCode));
      toast.success(`Link de ${prof.nome} copiado.`);
    } catch {
      toast.error('Não deu para copiar. Tente de novo.');
    }
  };
  const perfilDe = can(appUser, ACTIONS.CARREIRA_EQUIPE) ? (id) => hrefFor(tenantId, 'professorPerfil', { profId: id, sub: 'nps' }) : null;

  const atual = aba ?? 'resultado';
  const daPesquisa = (desenha) => {
    if (carregando) return <p className="text-[13px] text-muted-foreground">Carregando as pesquisas…</p>;
    if (erro) return <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-300">Não deu para carregar as pesquisas. Recarregue a página.</p>;
    if (!pesquisa) {
      return (
        <div className={AVISO}>
          <p className="m-0">Nenhuma pesquisa foi aberta ainda. Quando a primeira abrir, as notas e os comentários aparecem aqui.</p>
          <button type="button" onClick={() => onAba('todas')} className={`${BOTAO_PEQUENO} mt-3`}>Criar a primeira pesquisa</button>
        </div>
      );
    }
    return desenha();
  };
  const daAba = { pesquisa, comentarios, clientesPorId, profsPorId, appUser };

  return (
    <>
      <Cabecalho>
        {atual !== 'todas' && pesquisa && (
          <FilterChip
            icon={ClipboardList}
            label="Pesquisa"
            valueText={pesquisa.nome}
            options={lista.map((p) => ({ key: p.id, label: p.nome, note: estadoDaPesquisa(p, hoje) === 'aberta' ? 'Aberta' : periodoTexto(p.inicio, p.fim) }))}
            value={pesquisa.id}
            onPick={(id) => setParams({ pesquisa: id, prof: null, nota: null })}
          />
        )}
      </Cabecalho>
      <div className="px-4 pb-8 pt-2 md:px-8">
        <Tabs value={atual} onValueChange={(v) => onAba(v === 'resultado' ? null : v)} className="gap-4">
          <div className="overflow-x-auto overscroll-x-contain">
            <TabsList variant="line" className="w-full justify-start gap-1 rounded-none border-b border-border p-0 group-data-[orientation=horizontal]/tabs:h-10">
              <TabsTrigger value="resultado" className={TAB_TRIGGER}>Resultado</TabsTrigger>
              <TabsTrigger value="comentarios" className={TAB_TRIGGER}>Comentários {comentarios.length > 0 && <span className={TAB_CONTAGEM}>{comentarios.length}</span>}</TabsTrigger>
              <TabsTrigger value="professores" className={TAB_TRIGGER}>Professores</TabsTrigger>
              <TabsTrigger value="todas" className={TAB_TRIGGER}>Todas as pesquisas</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="resultado" tabIndex={-1}>
            {daPesquisa(() => (
              <Resultado
                {...daAba}
                totais={totais}
                prazo={aberta ? prazoTexto(pesquisa, hoje) : periodoTexto(pesquisa.inicio, pesquisa.fim)}
                aberta={aberta}
                evolucao={evolucao}
                linhas={linhas}
                carregandoComentarios={lendo}
                erroComentarios={erroRespostas}
                onAba={onAba}
              />
            ))}
          </TabsContent>
          <TabsContent value="comentarios" tabIndex={-1}>
            {daPesquisa(() => <Comentarios {...daAba} carregando={lendo} erro={erroRespostas} nota={params.nota} prof={params.prof} onFiltro={setParams} />)}
          </TabsContent>
          <TabsContent value="professores" tabIndex={-1}>
            {daPesquisa(() => <Professores linhas={linhas} anterior={anterior} onCopiarLink={copiarLink} perfilDe={perfilDe} />)}
          </TabsContent>
          <TabsContent value="todas" tabIndex={-1}>
            {carregando || (!clientesProntos && !erroClientes) ? <p className="text-[13px] text-muted-foreground">Carregando as pesquisas…</p>
              : erro || erroClientes ? <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-300">Não deu para carregar as pesquisas. Recarregue a página.</p>
                : (
                  <PesquisasTab
                    db={db}
                    appUser={appUser}
                    tenantId={tenantId}
                    pesquisas={pesquisas}
                    totais={totais}
                    professores={professores}
                    turmasHoje={turmasHoje}
                    semProfessorHoje={semProfessorHoje}
                    turmasDoMomento={turmasDoMomento}
                    hoje={hoje}
                    agora={agora}
                    listenersActive={listenersActive}
                  />
                )}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
