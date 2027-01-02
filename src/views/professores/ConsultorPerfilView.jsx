import { useMemo, useState } from 'react';
import { doc, Timestamp, updateDoc } from 'firebase/firestore';
import { appId, USERS_PATH } from '../../lib/firebase.js';
import { ACTIONS, can, podeTrocarNivel } from '../../lib/acesso.js';
import { foraDoPlano, trilhaDaPessoa, trilhaSugerida } from '../../lib/carreira/trilhas.js';
import { placarDe, tempoNoNivel } from '../../lib/carreira/placar.js';
import { periodoDaPessoa } from '../../lib/carreira/professor.js';
import { consultoresDaCarreira, contasDoConsultor } from '../../lib/carreiraConsultor.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useCarreira } from '../../hooks/useCarreira.js';
import { useConsultoresDados } from '../../hooks/useConsultoresDados.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { NOTA } from '../financeiro/aparencia.js';
import { Aviso } from '../financeiro/pecas.jsx';
import { ConversaoTab, MetaDiariaTab, RenovacaoTab, VendasTab } from './ConsultorAbas.jsx';
import { PerfilCabecalho } from './PerfilCabecalho.jsx';
import { PlacarDaCarreira } from './PlacarDaCarreira.jsx';
import { AbasDoPerfil, CascaDoPerfil, Esperando, NaoAchamos } from './PerfilPartes.jsx';
import { FORA_DO_PLANO, SEM_TRILHA } from './aparencia.js';

const ABAS = ['vendas', 'renovacao', 'conversao', 'meta'];

// O perfil do consultor no plano de carreira (PR 4), no desenho do perfil do
// professor: cabeçalho com a trilha, o nível e o tempo no nível, o placar do
// período e as abas Vendas, Renovação, Conversão e Meta diária. O gestor abre
// qualquer consultor e troca a trilha e o nível; o consultor logado chega só
// ao próprio (a rota garante) e lê. O período mora no endereço (`ciclo`).

export function ConsultorPerfilView({ db, appUser, tenantId, profId, tab, onTab, usersList, funnels, liveLeads, interactions, listenersActive, contratosEstado = 'pronto' }) {
  const toast = useToast();
  // Um relógio só por montagem: as contas do período cortam no mesmo instante.
  const [agora] = useState(() => new Date());
  const pessoa = useMemo(() => consultoresDaCarreira(usersList).find((u) => u.id === profId) ?? null, [usersList, profId]);
  const { carreira, trilhas } = useCarreira({ db, listenersActive });
  const trilhasDeConsultor = useMemo(() => (trilhas || []).filter((t) => t.base === 'consultor'), [trilhas]);
  const trilha = useMemo(() => trilhaDaPessoa(pessoa, trilhasDeConsultor), [pessoa, trilhasDeConsultor]);

  const ctx = useMemo(() => ({ trilha, agora }), [trilha, agora]);
  const [{ ciclo }, setParams] = useScreenParams('consultorPerfil', ctx);
  const periodo = useMemo(() => (trilha ? periodoDaPessoa(trilha, ciclo, agora) : null), [trilha, ciclo, agora]);

  const dados = useConsultoresDados({
    db, consultantId: profId, agora, liveLeads, interactions, listenersActive, contratosEstado,
    inicioMs: periodo?.inicio.getTime() ?? null,
    fimMs: periodo?.fim.getTime() ?? null,
  });
  const { carregando, crm, contratos, clientesPorId, graceDays, metaWeekdays, history } = dados;

  const contas = useMemo(() => {
    if (carregando || carreira === null || !pessoa || !trilha || !periodo) return null;
    const c = contasDoConsultor({ trilha, periodo, pessoa, crm, users: usersList, funnels, contratos, clientesPorId, graceDays, metaWeekdays, history, agora });
    return { ...c, placar: placarDe(trilha, pessoa.nivel, c.resultados) };
  }, [carregando, carreira, pessoa, trilha, periodo, crm, usersList, funnels, contratos, clientesPorId, graceDays, metaWeekdays, history, agora]);

  const pode = can(appUser, ACTIONS.CARREIRA_EQUIPE);
  const logado = appUser?.id === profId && !pode;
  // Ninguém troca a própria trilha nem o próprio nível: a regra do Firestore
  // recusa (carreiraKept), menos para o gestor.
  const podeTrocar = podeTrocarNivel(appUser, { tipo: 'consultor', id: profId });

  const salvarTrilhaENivel = async ({ trilhaId, nivel, desde }) => {
    if (!podeTrocar) return false;
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', USERS_PATH, pessoa.id), { trilhaId, nivel, nivelDesde: Timestamp.fromDate(desde) });
      toast.success('Trilha e nível salvos.');
      return true;
    } catch (e) {
      console.error('Erro ao salvar a trilha e o nível do consultor:', e);
      toast.error('Não deu para salvar. Tente de novo.');
      return false;
    }
  };

  const casca = { pode, tenantId };

  if (!pessoa) {
    return (
      <CascaDoPerfil {...casca}>
        {!usersList?.length ? <Esperando>Carregando o perfil…</Esperando> : <NaoAchamos titulo="Não achamos esse consultor." {...casca} />}
      </CascaDoPerfil>
    );
  }

  const primeiroNome = pessoa.nome.trim().split(/\s+/)[0] || 'o consultor';
  const aba = ABAS.includes(tab) ? tab : 'vendas';

  return (
    <CascaDoPerfil {...casca} soLeitura={logado}>
      <PerfilCabecalho
        prof={pessoa}
        pode={podeTrocar}
        trilhas={trilhasDeConsultor}
        trilha={trilha}
        sugeridaId={trilhaSugerida({ base: 'consultor' }, trilhasDeConsultor)?.id ?? null}
        tempo={trilha ? tempoNoNivel(trilha, pessoa, agora) : null}
        onSalvarTrilha={salvarTrilhaENivel}
        semNome="Consultor sem nome"
      />
      {(dados.erro || carreira?.erro) && <Aviso erro>Não deu para carregar tudo. Recarregue a página.</Aviso>}

      {trilhas && !trilha ? (
        <p className={NOTA}>{foraDoPlano(pessoa) ? FORA_DO_PLANO : SEM_TRILHA}</p>
      ) : !contas ? (
        <Esperando>Carregando os números do período…</Esperando>
      ) : (
        <>
          <PlacarDaCarreira
            titulo={logado ? 'Onde você está no plano de carreira' : `Onde ${primeiroNome} está no plano de carreira`}
            trilha={trilha}
            periodo={periodo}
            agora={agora}
            onChave={(c) => setParams({ ciclo: c })}
            placar={contas.placar}
            detalhes={{
              desde: contas.desde,
              vendasEm: contas.vendasEm,
              vendas: contas.vendas,
              consultorConversao: contas.conversao,
              consultorRenovacao: contas.renovacao,
              metaDiaria: contas.metaDiaria,
            }}
          />
          <AbasDoPerfil
            aba={aba}
            onTab={onTab}
            abas={[
              { id: 'vendas', nome: 'Vendas', qtd: contas.vendas.quantidade, conteudo: <VendasTab vendas={contas.vendas} chave={periodo.chave} /> },
              { id: 'renovacao', nome: 'Renovação', qtd: contas.renovacao.linhas.length, conteudo: <RenovacaoTab renovacao={contas.renovacao} chave={periodo.chave} /> },
              { id: 'conversao', nome: 'Conversão', qtd: contas.conversao.linhas.length, conteudo: <ConversaoTab conversao={contas.conversao} chave={periodo.chave} /> },
              { id: 'meta', nome: 'Meta diária', conteudo: <MetaDiariaTab metaDiaria={contas.metaDiaria} chave={periodo.chave} /> },
            ]}
          />
        </>
      )}
    </CascaDoPerfil>
  );
}
