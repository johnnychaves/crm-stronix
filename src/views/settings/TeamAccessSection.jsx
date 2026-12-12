import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Plus, Shield } from 'lucide-react';
import { doc, writeBatch } from 'firebase/firestore';
import { auth, appId, EQUIPE_PATH, PROFESSORS_PATH } from '../../lib/firebase.js';
import { leadsWhere } from '../../lib/settingsLeads.js';
import { atendeLeads, isGestor, isProfessor, roleOf, ROLES } from '../../lib/acesso.js';
import { hasModule, MODULES } from '../../lib/modules.js';
import { montarEquipe } from '../../lib/equipe/equipe.js';
import { soCadastroDaPessoa } from '../../lib/equipe/ficha.js';
import { hrefFor } from '../../lib/routes.js';
import { screenParamsQuery } from '../../lib/screenParams.js';
import { cn } from '../../lib/utils.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { useSeatLimits } from '../../hooks/useSeatLimits.js';
import { useEquipeFichas } from '../../hooks/useEquipeFichas.js';
import { useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useScreenParams } from '../../hooks/useScreenParams.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { SettingsBtn } from './settingsBits.jsx';
import { EditarAcessoDialog } from './equipe/EditarAcessoDialog.jsx';
import { EquipeLista } from './equipe/EquipeLista.jsx';
import { EquipeFicha } from './equipe/EquipeFicha.jsx';
import { DarAcessoDialog } from './equipe/DarAcessoDialog.jsx';
import { CadastrarPessoa } from './equipe/CadastrarPessoa.jsx';
import { DesligarDialog } from './equipe/DesligarDialog.jsx';
import { ReadmitirDialog } from './equipe/ReadmitirDialog.jsx';

// Equipe & acessos: a lista de pessoas e a ficha de cada uma (endereço
// /configuracoes/equipe[/<id>[/<aba>]]). Com o módulo Professor e faltosos
// ligado (appUser.tenantModules), o professor do cadastro pode ganhar login
// com o papel Professor (src/lib/teamRoles.js).
//
// Cadastrar pessoa é a gaveta (equipe/CadastrarPessoa.jsx), que cria o
// professor, a ficha e o acesso. O papel e o professor ligado só mudam pelo
// servidor (set-role), nunca pelo cliente.

// A faixa das vagas de consultor do plano, mais as linhas dos professores com
// acesso e de quem está num perfil que não atende leads, que não ocupam vaga. As vagas só aparecem com o limite de consultor
// do plano (sem limite, ou com a /api/asaas fora do ar, o useSeatLimits não
// traz). A linha dos professores não depende do plano: com professor e sem
// limite, a faixa mostra só ela. Sem professor e sem limite, não há faixa.
function SeatBand({ seats, consultantCount, professorCount = 0, semVagaCount = 0 }) {
  const limited = seats != null && seats.maxConsultants != null;
  if (!limited && professorCount === 0 && semVagaCount === 0) return null;
  const used = limited ? Math.min(consultantCount, seats.maxConsultants) : 0;
  const extra = limited ? Math.max(0, consultantCount - seats.maxConsultants) : 0;
  const dashes = limited ? Array.from({ length: seats.maxConsultants }, (_, i) => i < used) : [];
  const professorLine = professorCount > 0
    ? `${professorCount === 1 ? '1 professor com acesso' : `${professorCount} professores com acesso`}, fora das vagas de consultor.`
    : null;
  const semVagaLine = semVagaCount > 0
    ? `${semVagaCount === 1 ? '1 pessoa' : `${semVagaCount} pessoas`} num perfil que não atende leads, fora das vagas de consultor.`
    : null;

  return (
    <div className="flex items-center gap-3.5 px-[18px] py-3.5 rounded-[14px] bg-muted/60 border border-border">
      <span className="size-[34px] rounded-[10px] grid place-items-center shrink-0 bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
        <Shield size={16} />
      </span>
      <div className="min-w-0 flex-1">
        {limited && (
          <div className="text-[13px] font-semibold">
            {seats.planName ? `Plano ${seats.planName} · ` : ''}{used} de {seats.maxConsultants} consultores inclusos
            {extra > 0 && ` · +${extra} extra${extra === 1 ? '' : 's'}`}
          </div>
        )}
        {limited && seats.extraUserPrice != null && (
          <div className="text-[12px] text-muted-foreground mt-0.5">
            O {seats.maxConsultants + 1}º consultor entra como extra: +R$ {Number(seats.extraUserPrice).toLocaleString('pt-BR')}/mês, válido a partir da próxima fatura.
          </div>
        )}
        {professorLine && (
          <div className={cn(limited ? 'text-[12px] text-muted-foreground mt-0.5' : 'text-[13px] font-semibold')}>
            {professorLine}
          </div>
        )}
        {semVagaLine && (
          <div className={cn(limited || professorLine ? 'text-[12px] text-muted-foreground mt-0.5' : 'text-[13px] font-semibold')}>
            {semVagaLine}
          </div>
        )}
      </div>
      {limited && (
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          {dashes.map((on, i) => (
            <span key={i} className={cn('w-[26px] h-1.5 rounded-full', on ? 'bg-brand-600' : 'bg-border')} />
          ))}
        </div>
      )}
    </div>
  );
}

function TeamAccessSection({ db, appUser, usersList, leads, focusId, onFocusHandled, onLeadsChanged, listenersActive = true, pessoaId = null, pessoaAba = null }) {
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
  const topoRef = useRef(null);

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

  // Abrir a ficha não remonta a tela (a chave continua `settings`): a rolagem
  // ficaria onde a lista estava. Só mexe no DOM.
  useEffect(() => {
    if (pessoaId) topoRef.current?.scrollIntoView?.({ block: 'start' });
  }, [pessoaId]);

  // O link clicado some com a troca de tela: o foco vai ao título da ficha e,
  // na volta, ao link da pessoa de onde veio (ou à busca, se ela saiu da lista).
  const pessoaAnterior = useRef(pessoaId);
  useEffect(() => {
    const de = pessoaAnterior.current;
    pessoaAnterior.current = pessoaId;
    const topo = topoRef.current;
    if (de === pessoaId || !topo) return;
    if (pessoaId) {
      (topo.querySelector('h1') || topo.querySelector('a'))?.focus({ preventScroll: true });
      return;
    }
    const link = [...topo.querySelectorAll('a[href]')].find((a) => new URL(a.href, window.location.href).pathname.endsWith(`/equipe/${de}`));
    (link || topo.querySelector('input'))?.focus({ preventScroll: true });
  }, [pessoaId]);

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
    if (!window.confirm(`Tirar o acesso de "${user.name}"?\n\nA conta de login é apagada e não dá para desfazer.`)) return;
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
      if (pessoa.ficha) topoRef.current?.querySelector('section[aria-label="Acesso ao app"]')?.focus();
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
    if (!window.confirm(`Excluir o cadastro de "${p.nome}"? Use só para cadastro feito por engano.`)) return;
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

  // O "Completar a ficha" do comprovante abre a ficha da pessoa nova.
  const dialogos = (
    <CadastrarPessoa
      open={cadastrando} onOpenChange={setCadastrando} db={db} appUser={appUser} professorEnabled={professorEnabled}
      modalities={modalities} professores={professores} usersList={users} seats={seats} consultantCount={consultantCount} agora={agora}
      onAbrirFicha={(id) => navigate(hrefDe(id))}
    />
  );

  if (pessoaId) {
    const voltar = (
      <AppLink to={listaHref} className="w-fit rounded text-[13px] font-semibold text-muted-foreground outline-none hover:text-brand-700 focus-visible:anel-foco">Equipe & acessos</AppLink>
    );
    let corpo;
    if (erro || !pronto) {
      // Gravar sem a leitura das fichas poderia criar uma ficha duplicada.
      corpo = (
        <div className="flex flex-col gap-4">
          {voltar}
          <p role={erro ? 'alert' : 'status'} className="rounded-2xl border border-border bg-card p-6 text-[13px] text-muted-foreground">
            {erro ? 'Não deu para ler as fichas da equipe.' : 'Abrindo a ficha…'}
          </p>
        </div>
      );
    } else if (!pessoa) {
      corpo = (
        <div className="flex flex-col gap-4">
          {voltar}
          <p className="rounded-2xl border border-border bg-card p-6 text-[13px] text-muted-foreground">Não achamos essa pessoa na equipe.</p>
        </div>
      );
    } else {
      // O gestor não é desligado por aqui, e ninguém desliga a si mesmo.
      const souEu = !!pessoa.user && (pessoa.user.id === appUser?.id || (!!appUser?.authUid && pessoa.user.authUid === appUser.authUid));
      // O professor sem o Stronix 2.0 que nunca ganhou ficha não tem o que desligar: sai pelo Excluir cadastro.
      const podeDesligar = !pessoa.desligada && pessoa.funcao !== 'gestor' && !souEu && !(soCadastroDaPessoa(pessoa, professorEnabled) && !pessoa.ficha);
      const botaoMov = pessoa.desligada
        ? <SettingsBtn size={36} onClick={() => setReadmitindo(true)}>Readmitir</SettingsBtn>
        : podeDesligar ? <SettingsBtn size={36} kind="danger" onClick={() => setDesligando(true)}>Desligar</SettingsBtn> : null;
      const podeExcluir = !pessoa.user && (pessoa.ficha?.movimentacoes || []).length <= 1;
      corpo = (
        <>
          <EquipeFicha
            db={db} appUser={appUser} tenantId={tenantId} pessoa={pessoa} aba={pessoaAba || 'dados'}
            onAba={(aba) => navigate(hrefDe(pessoa.id, aba), { replace: true, state: location.state })}
            voltarHref={listaHref} modalities={modalities} professores={professores} leads={leads}
            professorEnabled={professorEnabled} agora={agora}
            onEditarAcesso={() => setEditandoAcesso(true)}
            onTirarAcesso={() => deleteMember(pessoa)}
            onDarAcesso={() => setDandoAcesso(true)}
            onLeadsChanged={onLeadsChanged}
            acoesDaFicha={<>
              {podeExcluir && <SettingsBtn size={36} onClick={() => excluirCadastro(pessoa)}>Excluir cadastro</SettingsBtn>}
              {botaoMov}
            </>}
            acoesDasMovimentacoes={botaoMov}
          />
          {desligando && !pessoa.desligada && (
            <DesligarDialog
              open onOpenChange={setDesligando} db={db} appUser={appUser} tenantId={tenantId} pessoa={pessoa}
              professores={professores} modalities={modalities} planos={planos} contratos={contratos} agora={agora} onDesligada={onLeadsChanged}
            />
          )}
          {readmitindo && pessoa.desligada && (
            <ReadmitirDialog open onOpenChange={setReadmitindo} db={db} appUser={appUser} pessoa={pessoa} agora={agora} />
          )}
          {/* Fica montado depois do acesso criado: a senha só aparece aqui, e
              a pessoa ganha o login na lista antes de o gestor fechar. */}
          {dandoAcesso && (
            <DarAcessoDialog
              open onOpenChange={setDandoAcesso} db={db} appUser={appUser} pessoa={pessoa} professorEnabled={professorEnabled}
              extra={pessoa.funcao === 'consultor' && seats?.maxConsultants != null && consultantCount >= seats.maxConsultants ? seats.extraUserPrice ?? null : null}
            />
          )}
          {pessoa.user && (
            <EditarAcessoDialog db={db} appUser={appUser} user={pessoa.user} usersList={users} open={editandoAcesso} onOpenChange={setEditandoAcesso} />
          )}
        </>
      );
    }
    return <div ref={topoRef} className="scroll-mt-4 md:scroll-mt-8">{corpo}{dialogos}</div>;
  }

  return (
    <div ref={topoRef} className="flex scroll-mt-4 flex-col gap-5 md:scroll-mt-8">
      <SettingsSectionHeader
        title="Equipe & acessos"
        hint="Quem trabalha na academia: a ficha, o vínculo e o acesso ao app de cada pessoa."
      >
        <SettingsBtn kind="primary" size={38} icon={<Plus size={14} />} onClick={() => setCadastrando(true)}>
          Cadastrar pessoa
        </SettingsBtn>
      </SettingsSectionHeader>

      <SeatBand seats={seats} consultantCount={consultantCount} professorCount={professorCount} semVagaCount={semVagaCount} />

      {erro && <p role="alert" className="rounded-xl border border-border bg-card px-4 py-3 text-[13px] text-muted-foreground">Não deu para ler as fichas da equipe.</p>}

      <EquipeLista pessoas={pessoas} filtros={filtros} setFiltros={setFiltros} busca={busca} setBusca={setBusca}
        hrefDe={(id) => hrefDe(id)} modalities={modalities} leads={leads} professorEnabled={professorEnabled} agora={agora} />
      {dialogos}
    </div>
  );
}

export { TeamAccessSection };
