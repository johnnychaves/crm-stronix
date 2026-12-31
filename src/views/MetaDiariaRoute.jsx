// Decide qual Meta diária aparece: a do consultor (DailyGoalView), a do
// professor, a da coordenação e do gestor (MetaDaCoordenacao), ou a de uma pessoa
// escolhida no seletor. Na STRONIX Gestão, a do consultor sai no visual novo
// (views/meta), com as mesmas regras; as outras só existem lá.
import { useMemo } from 'react';
import { useToast } from '../contexts/ToastContext.jsx';
import { useScreenParams } from '../hooks/useScreenParams.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useMinuteClock, useFrozenWhileIdle } from '../hooks/useMinuteClock.js';
import { useFaltososDoProfessor } from '../hooks/useFaltososDoProfessor.js';
import { useMetaDosTreinos } from '../hooks/useMetaDosTreinos.js';
import { useAulasDeHojeDoProfessor } from '../hooks/useAulasDeHojeDoProfessor.js';
import { registrarContatoDeFalta, marcarJaVoltou } from '../lib/faltosos/contatoDeFaltaWrites.js';
import { TAREFA_MUDOU } from '../lib/faltosos/contatoDeFalta.js';
import { configDasTelas } from '../lib/faltosos/configFaltosos.js';
import { ACTIONS, can, isMetaParticipant, metaDe, soDaAula } from '../lib/acesso.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { firstName } from '../lib/guardian.js';
import { DailyGoalView } from './DailyGoalView.jsx';
import { SeletorDeMeta } from '../components/dailygoal/professor/SeletorDeMeta.jsx';
import { ehGestao } from '../lib/produto.js';
import { Escolha } from './lista/filtros.jsx';
import { Segmento } from './ficha/CamposDaJanela.jsx';
import { MetaDaCoordenacao } from './meta/MetaDaCoordenacao.jsx';
import { MetaDoProfessorGestao } from './meta/MetaDoProfessorGestao.jsx';
import { MetaGestao } from './meta/MetaGestao.jsx';
import { TelaDaMeta } from './meta/PartesDaMeta.jsx';

// O perfil da academia pode não seguir nenhuma Meta. Chega aqui também quem só
// pode ver a dos outros.
function SemMetaAqui({ seletor }) {
  return (
    <TelaDaMeta
      frase="O seu perfil de acesso não segue uma Meta diária."
      seletor={seletor}
    >
      {seletor && <p className="mt-6 text-[16px] text-muted-foreground">Para acompanhar a equipe, escolha uma pessoa no alto da tela.</p>}
    </TelaDaMeta>
  );
}

const chaveDe = (appUser) => `${appUser?.tenantId || ''}:${appUser?.authUid || appUser?.id || ''}`;

function MetaDoProfessor({ db, appUser, professorId, nomeVisto, gestorVendo, listenersActive, academia = '', seletor = null }) {
  const toast = useToast();
  const { faltosos } = useGeneralConfig();
  const config = configDasTelas(faltosos);
  const liveNow = useMinuteClock();
  const now = useFrozenWhileIdle(liveNow, listenersActive);
  const { estados, leadsById, carregando, erro, erroLeads } = useFaltososDoProfessor({ db, professorId, listenersActive });
  const aulas = useAulasDeHojeDoProfessor({ db, professorId, now, listenersActive });
  // Sem professor ligado nada é pedido: a lista viria da academia inteira.
  const doCoach = useMetaDosTreinos({ db, quem: chaveDe(appUser), professorId, listenersActive: listenersActive && Boolean(professorId) });
  const gravarNoCoach = async (tarefa, tipo, corpo) => {
    try {
      await doCoach.gravar(tarefa, tipo, corpo);
    } catch (e) {
      // A resposta escrita mostra o erro na própria janela.
      if (!corpo.resposta) { toast.error(e.message); if (e.mudou) doCoach.atualizar(); }
      throw e;
    }
    toast.success(corpo.resposta ? 'Resposta enviada.' : tipo === 'combinado' ? 'Marcado como feito.' : 'Marcado como visto.');
  };
  // O erro sobe para o diálogo, que diz "Não deu para registrar".
  // Sem o lead lido, a interação gravaria quem registrou como dono do lead.
  const onRegistrar = async (estado, r) => {
    const lead = leadsById.get(estado.id);
    if (!lead) throw new Error('O cadastro do aluno ainda não foi lido.');
    await registrarContatoDeFalta(db, { lead, estado, quem: appUser, ...r });
    toast.success('Contato registrado.');
  };
  const onJaVoltou = async (estado) => {
    try {
      await marcarJaVoltou(db, { estado, quem: appUser });
      toast.success('Marcado como de volta.');
    } catch (err) {
      toast.error(err?.code === TAREFA_MUDOU ? 'A situação deste aluno mudou. Confira de novo.' : 'Não deu para marcar. Tente de novo.');
    }
  };
  return (
      <MetaDoProfessorGestao
        now={now}
        live={listenersActive}
        nomeVisto={nomeVisto}
        gestorVendo={gestorVendo}
        professorLigado={Boolean(professorId)}
        idDoProfessor={professorId}
        ultimaImportacao={config.ultimaImportacao}
        ultimaContaCatraca={config.ultimaContaCatraca}
        marcos={config.marcos}
        estados={estados}
        carregando={carregando}
        erroLeitura={erro}
        erroLeads={erroLeads}
        leadsById={leadsById}
        aulas={aulas}
        onRegistrar={onRegistrar}
        onJaVoltou={onJaVoltou}
        zapOn={Boolean(appUser?.tenantZap)}
        treinos={professorId ? { ...doCoach, gravar: gravarNoCoach, eu: firstName(appUser?.name), academia } : null}
        seletor={seletor}
      />
  );
}

export function MetaDiariaRoute({ db, appUser, listenersActive, academia = '', dailyGoalProps }) {
  const { professores = [] } = useGeneralConfig();
  const gestor = can(appUser, ACTIONS.META_VER_OUTROS); // quem vê a Meta de outra pessoa
  const podeVerProf = hasModule(appUser?.tenantModules, MODULES.FALTOSOS) && gestor;
  const ativos = useMemo(
    () => professores.filter((p) => p?.ativo !== false)
      .map((p) => ({ id: p.id, nome: p.nome || '' }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [professores],
  );
  // Os consultores valem em toda academia, sem o Stronix 2.0: o gestor olha a
  // Meta de cada um, sem agir (pedido do Johnny, 27/11/2026).
  const usersList = dailyGoalProps?.usersList;
  const consultores = useMemo(
    () => (gestor ? (usersList || []) : [])
      .filter((u) => u?.id && u.name && u.active !== false && isMetaParticipant(u))
      .map((u) => ({ id: u.id, nome: u.name }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [gestor, usersList],
  );
  const ctx = useMemo(
    () => ({ podeVerProf, professoresAtivos: ativos, podeVerConsultor: gestor, consultoresAtivos: consultores }),
    [podeVerProf, ativos, gestor, consultores],
  );
  const [{ prof, consultor, ver, cat, foco }, setParams] = useScreenParams('dailyGoal', ctx);

  const meta = metaDe(appUser);
  const gestao = ehGestao(appUser?.tenantModules);
  // O coordenador e o gestor veem a academia (Johnny, 31/12/2026), e trocam para
  // a turma ou os leads deles.
  const daAcademia = gestao && (meta === 'coordenador' || meta === 'gestor');
  const meu = typeof appUser?.professorId === 'string' && appUser.professorId.trim() ? appUser.professorId : null;
  const minhaTurma = (seletor = null) => <MetaDoProfessor key={meu || 'sem'} db={db} academia={academia} appUser={appUser} professorId={meu} nomeVisto={firstName(appUser?.name) || 'professor'} gestorVendo={false} listenersActive={listenersActive} seletor={seletor} />;
  // O professor sem aula ligada cai no aviso da própria tela.
  if (!daAcademia && (soDaAula(appUser) || meta === 'professor')) return minhaTurma();
  const semMeta = !daAcademia && (meta === 'coordenador' || meta === 'nenhuma');
  const profsNoSeletor = podeVerProf ? ativos : [];
  const Consultor = gestao ? MetaGestao : DailyGoalView;
  const valor = prof ? `p:${prof}` : consultor ? `c:${consultor}` : '';
  // Voltar para a própria Meta abre a academia: o filtro da Meta de vendas sai junto.
  const escolher = (e) => setParams({ prof: e?.tipo === 'professor' ? e.id : null, consultor: e?.tipo === 'consultor' ? e.id : null, ...(daAcademia && { ver: null, ...(!e && { cat: null }) }) });
  const escolha = !(profsNoSeletor.length > 0 || consultores.length > 0) ? null : gestao ? (
    <Escolha
      rotulo="Ver a Meta de" padrao="" valor={valor}
      onValor={(id) => escolher(id ? { tipo: id[0] === 'p' ? 'professor' : 'consultor', id: id.slice(2) } : null)}
      itens={[
        { id: '', name: semMeta ? 'Escolha uma pessoa' : 'Minha meta' },
        ...consultores.map((c) => ({ id: `c:${c.id}`, name: c.nome, nota: 'Consultor' })),
        ...profsNoSeletor.map((p) => ({ id: `p:${p.id}`, name: p.nome, nota: 'Professor' })),
      ]}
    />
  ) : <SeletorDeMeta professores={profsNoSeletor} consultores={consultores} valor={valor} onEscolher={escolher} />;
  if (prof) {
    const nome = ativos.find((p) => p.id === prof)?.nome || '';
    return <MetaDoProfessor key={prof} db={db} academia={academia} appUser={appUser} professorId={prof} nomeVisto={firstName(nome) || nome} gestorVendo listenersActive={listenersActive} seletor={escolha} />;
  }
  // O seletor fica no mesmo lugar nas duas Metas: dentro do cabeçalho, à
  // direita. Na do consultor, antes da faixa do topo, ele ficava coberto.
  const vendo = consultor ? (usersList || []).find((u) => u?.id === consultor) || null : null;
  if (semMeta && !vendo) return <SemMetaAqui seletor={escolha} />;
  let seletor = escolha;
  if (daAcademia && !vendo) {
    const doGestor = meta === 'gestor';
    // O link com filtro da Meta de vendas abre os leads dele.
    const minha = ver === 'minha' ? doGestor || Boolean(meu) : doGestor && cat !== 'all';
    if (doGestor || meu) {
      seletor = (
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-[250px]">
            <Segmento nome="Ver" valor={minha ? 'minha' : 'academia'} onMudar={(v) => setParams({ ver: v === 'minha' ? 'minha' : null, cat: null, foco: null })} itens={[['academia', 'Academia'], ['minha', doGestor ? 'Meus leads' : 'Minha turma']]} />
          </div>
          {escolha}
        </div>
      );
    }
    if (!minha) {
      return (
        <MetaDaCoordenacao
          chave={chaveDe(appUser)} db={db} eu={firstName(appUser?.name)} academia={academia} gestor={doGestor} foco={foco} onFoco={(id) => setParams({ foco: id })} seletor={seletor}
          listenersActive={listenersActive} professoresAtivos={profsNoSeletor} onVerProfessor={(id) => setParams({ prof: id, foco: null })}
        />
      );
    }
    if (!doGestor) return minhaTurma(seletor);
  }
  return <Consultor key={vendo?.id || 'eu'} {...dailyGoalProps} seletor={seletor} vendo={vendo} paramsCtx={ctx} />;
}
