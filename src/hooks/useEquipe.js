import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { doc, writeBatch } from 'firebase/firestore';
import { auth, appId, EQUIPE_PATH, PROFESSORS_PATH } from '../lib/firebase.js';
import { leadsWhere } from '../lib/settingsLeads.js';
import { atendeLeads, isGestor, isProfessor, roleOf, ROLES } from '../lib/acesso.js';
import { hasModule, MODULES } from '../lib/modules.js';
import { montarEquipe } from '../lib/equipe/equipe.js';
import { soCadastroDaPessoa } from '../lib/equipe/ficha.js';
import { hrefFor } from '../lib/routes.js';
import { screenParamsQuery } from '../lib/screenParams.js';
import { useGeneralConfig } from '../contexts/GeneralConfigContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { useSeatLimits } from './useSeatLimits.js';
import { useEquipeFichas } from './useEquipeFichas.js';
import { useMinuteClock } from './useMinuteClock.js';
import { useScreenParams } from './useScreenParams.js';

// A equipe da academia: a leitura, os filtros do endereço, quem pode sair e as
// gravações. As duas telas usam o mesmo hook: a TeamAccessSection (Stronilead)
// e a PessoasPagina (STRONIX Gestão). `confirmar({ titulo, frase, botao, grave })`
// devolve o sim ou o não de cada tela, e `aoTirarAcesso` cuida do foco.
export function useEquipe({ db, appUser, usersList, focusId, onFocusHandled, listenersActive = true, pessoaId = null, confirmar, aoTirarAcesso }) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { professores, modalities, planos, contratos } = useGeneralConfig();
  const seats = useSeatLimits();
  const { tenantId } = appUser || {};
  // Módulos da academia, lidos no login e guardados no appUser
  // (src/lib/modules.js). Sem o Professor e faltosos, a tela fica como sempre.
  const tenantModules = appUser?.tenantModules;
  const professorEnabled = hasModule(tenantModules, MODULES.FALTOSOS);

  // O atalho da Visão geral ('new') abre a gaveta. Ajuste no render, e não no
  // efeito do atalho, porque o lint não deixa dar setState dentro de efeito.
  const [cadastrando, setCadastrando] = useState(() => focusId === 'new');
  const [focoAntes, setFocoAntes] = useState(focusId);
  if (focusId !== focoAntes) {
    setFocoAntes(focusId);
    if (focusId === 'new') setCadastrando(true);
  }
  const [editandoAcesso, setEditandoAcesso] = useState(false);
  const [dandoAcesso, setDandoAcesso] = useState(false);
  const [desligando, setDesligando] = useState(false);
  const [readmitindo, setReadmitindo] = useState(false);

  const [busca, setBusca] = useState('');
  const users = useMemo(() => usersList || [], [usersList]);
  const { fichas, pronto, erro } = useEquipeFichas({ db, enabled: listenersActive, tenantId });
  const agora = useMinuteClock();
  const pessoas = useMemo(() => montarEquipe({ fichas, users, professores, agora }), [fichas, users, professores, agora]);
  const ctxFiltros = useMemo(() => ({}), []);
  const [filtros, setFiltros] = useScreenParams('settings', ctxFiltros);
  // Os filtros da lista vão junto para a ficha e voltam com ela.
  const qFiltros = screenParamsQuery('settings', filtros, ctxFiltros);
  const listaHref = hrefFor(tenantId, 'settings', { sub: 'team' }) + qFiltros;
  const hrefDe = (id, aba) => hrefFor(tenantId, 'settings', { sub: 'team', pessoaId: id, pessoaAba: aba }) + qFiltros;
  // O id da pessoa muda quando ela ganha login ou ficha (do professor para o
  // login, do login para a ficha): o endereço antigo continua achando a pessoa.
  const acharPessoa = (id) => pessoas.find((p) => p.id === id)
    ?? pessoas.find((p) => p.professor?.id === id || p.user?.id === id) ?? null;
  const pessoa = pessoaId ? acharPessoa(pessoaId) : null;

  // Só quem atende leads ocupa vaga de consultor do plano: o gestor tem a vaga
  // dele, e o professor e quem está num perfil que não atende não ocupam
  // nenhuma (a mesma conta do api/_plans.js).
  const consultantCount = users.filter(u => roleOf(u) === ROLES.CONSULTOR && atendeLeads(u)).length;
  const semVagaCount = users.filter(u => roleOf(u) === ROLES.CONSULTOR && !atendeLeads(u)).length;
  const professorCount = users.filter(u => isProfessor(u)).length;

  // Atalho da Visão geral: 'new' abre a gaveta (acima); o id de um login sem
  // acesso vinculado abre a ficha dessa pessoa em Acesso ao app.
  useEffect(() => {
    if (!focusId) return;
    onFocusHandled?.();
    if (focusId === 'new') return;
    navigate(hrefFor(tenantId, 'settings', { sub: 'team', pessoaId: focusId, pessoaAba: 'acesso' }), { replace: true, state: location.state });
  }, [focusId, onFocusHandled, navigate, tenantId, location.state]);

  const authHeader = async () => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${await auth.currentUser.getIdToken()}`
  });


  const deleteMember = async (pessoa) => {
    const user = pessoa.user;
    if (isGestor(user)) { toast.warning('O gestor não pode ser excluído por aqui.'); return; }
    if (!await confirmar({ titulo: `Tirar o acesso de "${user.name}"?`, frase: 'A conta de login é apagada e não dá para desfazer.', botao: 'Tirar o acesso', grave: true })) return;
    if (!appUser?.authUid) { toast.error('Sessão sem authUid. Reentre no sistema.'); return; }
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: await authHeader(),
        body: JSON.stringify({ action: 'delete', userDocId: user.id, targetAuthUid: user.authUid || null })
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || 'Não deu para tirar o acesso.'); return; }
      toast.success('Acesso removido.');
      // O botão some com o login: o foco fica no bloco Acesso ao app.
      if (pessoa.ficha) aoTirarAcesso?.();
      // Sem ficha, o id da pessoa era o do login, que deixou de existir: o
      // professor continua na equipe pelo cadastro dele, o consultor sai.
      if (!pessoa.ficha) {
        const destino = pessoa.professor ? hrefDe(pessoa.professor.id, 'acesso') : listaHref;
        navigate(destino, { replace: true, state: location.state });
      }
    } catch (err) {
      console.error(err);
      toast.error('Falha de rede ao tirar o acesso.');
    }
  };

  // Para cadastro feito por engano: sem login e com no máximo uma movimentação.
  const excluirCadastro = async (p) => {
    if (p.user || (p.ficha?.movimentacoes || []).length > 1) return;
    if (p.professor) {
      let emUso;
      try {
        const [aulas, alunos] = await Promise.all([
          leadsWhere(db, 'appointmentProfessorId', '==', p.professor.id),
          leadsWhere(db, 'professorId', '==', p.professor.id),
        ]);
        emUso = aulas.length + alunos.length;
      } catch (err) {
        console.error(err);
        toast.error('Não deu para conferir as aulas e os alunos. Tente de novo.');
        return;
      }
      if (emUso > 0) { toast.warning(`"${p.nome}" tem aulas ou alunos registrados, então o cadastro não pode ser excluído.`); return; }
    }
    if (!await confirmar({ titulo: `Excluir o cadastro de "${p.nome}"?`, frase: 'Use só para cadastro feito por engano.', botao: 'Excluir', grave: true })) return;
    try {
      // Num lote só: apagar um e falhar no outro deixaria uma pessoa sem cadastro na lista.
      const lote = writeBatch(db);
      if (p.professor) lote.delete(doc(db, 'artifacts', appId, 'public', 'data', PROFESSORS_PATH, p.professor.id));
      if (p.ficha) lote.delete(doc(db, 'artifacts', appId, 'public', 'data', EQUIPE_PATH, p.ficha.id));
      await lote.commit();
      toast.success('Cadastro excluído.');
      navigate(listaHref, { replace: true, state: location.state });
    } catch (err) {
      console.error(err);
      toast.error('Não deu para excluir o cadastro.');
    }
  };

  // O que esta pessoa deixa fazer na ficha dela.
  const souEu = !!pessoa?.user && (pessoa.user.id === appUser?.id || (!!appUser?.authUid && pessoa.user.authUid === appUser.authUid));
  // O gestor não é desligado por aqui, e ninguém desliga a si mesmo. O professor
  // sem o Stronix 2.0 que nunca ganhou ficha não tem o que desligar: sai pelo Excluir cadastro.
  const podeDesligar = !!pessoa && !pessoa.desligada && pessoa.funcao !== 'gestor' && !souEu && !(soCadastroDaPessoa(pessoa, professorEnabled) && !pessoa.ficha);
  const podeExcluir = !!pessoa && !pessoa.user && (pessoa.ficha?.movimentacoes || []).length <= 1;
  const irParaAba = (aba) => navigate(hrefDe(pessoa.id, aba), { replace: true, state: location.state });
  const abrirFicha = (id) => navigate(hrefDe(id));

  return {
    professores, modalities, planos, contratos, seats, tenantId, professorEnabled, users, pronto, erro, agora,
    pessoas, pessoa, filtros, setFiltros, busca, setBusca, listaHref, hrefDe, irParaAba, abrirFicha,
    consultantCount, semVagaCount, professorCount, podeDesligar, podeExcluir, deleteMember, excluirCadastro,
    cadastrando, setCadastrando, editandoAcesso, setEditandoAcesso, dandoAcesso, setDandoAcesso, desligando, setDesligando, readmitindo, setReadmitindo,
  };
}
