import { useMemo } from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '../../components/gestao/dropdown-menu.jsx';
import { TabsContent } from '../../components/gestao/tabs.jsx';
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
import { AbasDoCrm, TelaDoCrm } from '../crm/pecas.jsx';
import { Aviso, Vazio } from '../financeiro/pecas.jsx';
import { PAINEL } from '../professores/aparencia.js';
import { periodoTexto, prazoTexto } from '../professores/pesquisasTexto.js';
import { Comentarios } from './Comentarios.jsx';
import { Resultado } from './Resultado.jsx';
import { TodasAsPesquisas } from './TodasAsPesquisas.jsx';

// As Pesquisas dos alunos (Johnny, 22/12/2026): o resultado da pesquisa
// escolhida, com a nota de cada professor, os comentários e a lista de todas,
// onde se cria, abre e encerra. Só com a chave ligada na Loja
// (src/lib/pesquisasLoja.js) e a permissão pesquisas.montar. O endereço
// /professores, de antes, abre o Resultado.
const Casca = ({ acao, children }) => <TelaDoCrm titulo="Pesquisas" acao={acao}>{children}</TelaDoCrm>;

export function PesquisasView({ db, appUser, tenantId, aba, onAba, listenersActive, contratosEstado = 'pronto' }) {
  const chave = useGeneralConfig()?.pesquisas;
  if (chave?.ligada) return <Tela db={db} appUser={appUser} tenantId={tenantId} aba={aba} onAba={onAba} listenersActive={listenersActive} contratosEstado={contratosEstado} />;
  return (
    <Casca>
      {!chave?.pronta ? <Aviso>Carregando as pesquisas…</Aviso>
        : chave.erro ? <Aviso erro>Não deu para carregar as pesquisas. Recarregue a página.</Aviso>
          : (
            <Vazio titulo="As Pesquisas estão desligadas." acao={temLoja(appUser) && <Button asChild size="lg"><AppLink to={hrefFor(tenantId, 'loja')}>Abrir a Loja</AppLink></Button>}>
              As notas e os comentários guardados voltam quando elas forem ligadas na Loja.
            </Vazio>
          )}
    </Casca>
  );
}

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

  const atual = ['comentarios', 'todas'].includes(aba) ? aba : 'resultado';
  const semDado = carregando ? <Aviso>Carregando as pesquisas…</Aviso> : erro ? <Aviso erro>Não deu para carregar as pesquisas. Recarregue a página.</Aviso> : null;
  const daPesquisa = (desenha) => semDado ?? (pesquisa ? desenha() : (
    <Vazio titulo="Nenhuma pesquisa foi aberta ainda." acao={<Button type="button" size="lg" onClick={() => onAba('todas')}>Criar a primeira pesquisa</Button>}>
      Quando a primeira abrir, as notas e os comentários aparecem aqui.
    </Vazio>
  ));
  const daAba = { pesquisa, comentarios, clientesPorId, profsPorId, appUser };
  const seletor = atual !== 'todas' && pesquisa && (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild><Button type="button" variant="secondary" size="lg" aria-label={`Pesquisa: ${pesquisa.nome}`}><span className="max-w-[220px] truncate">{pesquisa.nome}</span><ChevronDown data-icon="inline-end" className="opacity-60" aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(60dvh,var(--radix-dropdown-menu-content-available-height))] w-72">
        <DropdownMenuRadioGroup value={pesquisa.id} onValueChange={(id) => setParams({ pesquisa: id, prof: null, nota: null })}>
          {lista.map((p) => (
            <DropdownMenuRadioItem key={p.id} value={p.id} className="min-h-10">
              <span className="min-w-0"><span className="block truncate">{p.nome}</span><span className="block text-[13px] text-muted-foreground tabular-nums">{estadoDaPesquisa(p, hoje) === 'aberta' ? 'Aberta' : periodoTexto(p.inicio, p.fim)}</span></span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Casca acao={seletor}>
      <AbasDoCrm
        rotulo="Pesquisas" valor={atual} onValor={(v) => onAba(v === 'resultado' ? null : v)}
        itens={[{ id: 'resultado', nome: 'Resultado' }, { id: 'comentarios', nome: 'Comentários', n: comentarios.length }, { id: 'todas', nome: 'Todas as pesquisas' }]}
      >
        <TabsContent value="resultado" tabIndex={-1} className={PAINEL}>
          {daPesquisa(() => (
            <Resultado
              {...daAba} totais={totais} prazo={aberta ? prazoTexto(pesquisa, hoje) : periodoTexto(pesquisa.inicio, pesquisa.fim)} aberta={aberta} evolucao={evolucao}
              linhas={linhas} anterior={anterior} onCopiarLink={copiarLink} perfilDe={perfilDe} carregandoComentarios={lendo} erroComentarios={erroRespostas} onAba={onAba}
            />
          ))}
        </TabsContent>
        <TabsContent value="comentarios" tabIndex={-1} className={PAINEL}>
          {daPesquisa(() => <Comentarios {...daAba} carregando={lendo} erro={erroRespostas} nota={params.nota} prof={params.prof} onFiltro={setParams} />)}
        </TabsContent>
        <TabsContent value="todas" tabIndex={-1} className={PAINEL}>
          {semDado ?? (erroClientes ? <Aviso erro>Não deu para carregar as pesquisas. Recarregue a página.</Aviso>
            : !clientesProntos ? <Aviso>Carregando as pesquisas…</Aviso> : (
              <TodasAsPesquisas
                db={db} appUser={appUser} tenantId={tenantId} pesquisas={pesquisas} totais={totais} professores={professores} turmasHoje={turmasHoje}
                semProfessorHoje={semProfessorHoje} turmasDoMomento={turmasDoMomento} hoje={hoje} agora={agora} listenersActive={listenersActive}
              />
            ))}
        </TabsContent>
      </AbasDoCrm>
    </Casca>
  );
}
