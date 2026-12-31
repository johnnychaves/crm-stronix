// A Agenda diária da STRONIX Gestão, no visual novo: a semana de turmas e a
// vista "Experimentais e visitas". A semana, os filtros, a vista e o que está
// aberto moram no endereço (screenParams `agenda`). As regras são as do
// useAgendaDaSemana e do useExperimentais.
import { useState } from 'react';
import { Ban, CalendarPlus, CircleHelp, Ellipsis } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../../../components/gestao/button.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { Passeio } from '../../../components/tutorial/Passeio.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useAgendaDaSemana } from '../../../hooks/useAgendaDaSemana.js';
import { useExperimentais } from '../../../hooks/useExperimentais.js';
import { useTutorialDaAgenda } from '../../../hooks/useTutorialDaAgenda.js';
import { cancelarAulasDaAcademia } from '../../../lib/agenda/agendaWrites.js';
import { erroConhecido, fraseDoErro } from '../../../lib/agenda/errosDaAgenda.js';
import { DIAS_DA_SEMANA } from '../../../lib/agenda/grades.js';
import { assuntoDaModalidade } from '../../../lib/agenda/quadro.js';
import { segundaDe } from '../../../lib/agenda/semana.js';
import { semanaPorExtenso } from '../../../lib/agenda/textosDaAula.js';
import { blocoDoTutorial, passosDaAgenda } from '../../../lib/agendaTutorial.js';
import { ddmm, somarDias } from '../../../lib/faltosos/dias.js';
import { professorNameById } from '../../../lib/professores.js';
import { canAccess, hrefFor } from '../../../lib/routes.js';
import { MenuDaFicha } from '../../ficha/PartesDaFicha.jsx';
import { Escolha } from '../../lista/filtros.jsx';
import { EstadoDaMeta } from '../../meta/PartesDaMeta.jsx';
import { Experimentais } from './Experimentais.jsx';
import { GavetaDaAula, JanelaDoMotivo } from './GavetaDaAula.jsx';
import { BlocoDaAula, NavDaSemana, TabelaDaSemana, TelaDaAgenda, TiraDeDias } from './PartesDaAgenda.jsx';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const DIAS_UTEIS = [1, 2, 3, 4, 5, 6];
const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0];

function Troca({ rotulo, valor, opcoes, onTrocar, ...resto }) {
  return (
    <div role="group" aria-label={rotulo} {...resto} className="inline-flex max-w-full rounded-full bg-muted p-[3px]">
      {opcoes.map(([id, nome]) => (
        <button key={nome} type="button" aria-pressed={valor === id} onClick={() => onTrocar(id)} className={cn('h-9 rounded-full px-4 text-[14px] font-medium outline-none focus-visible:anel-foco pointer-coarse:h-11', valor === id ? 'bg-background shadow-sm dark:bg-foreground/15' : 'text-muted-foreground hover:text-foreground')}>{nome}</button>
      ))}
    </div>
  );
}

const Vista = ({ vista, onTrocar }) => (
  <Troca rotulo="O que a agenda mostra" data-tutorial="agenda-vista" valor={vista} opcoes={[[null, 'Turmas'], ['exp', 'Experimentais e visitas']]} onTrocar={onTrocar} />
);

const ComoUsar = ({ onClick }) => <Button size="icon-lg" variant="ghost" aria-label="Como usar a Agenda diária" title="Como usar" onClick={onClick}><CircleHelp /></Button>;

const SemHorario = ({ appUser, texto }) => (
  <div className="mt-6">
    <EstadoDaMeta
      titulo={null} texto={texto}
      acao={canAccess('gradeHorarios', appUser) && <Button asChild size="lg" className="mt-4"><AppLink to={hrefFor(appUser?.tenantId, 'gradeHorarios')}><CalendarPlus data-icon="inline-start" aria-hidden="true" />Abrir a Grade de horários</AppLink></Button>}
    />
  </div>
);

// Cancela o dia inteiro, de todas as grades e modalidades. Quem está fora
// (trancado, sem contrato) só é liberado; o marcado ganha o crédito da academia.
function CancelarDia({ db, appUser, grades, aulas, dia, diaSemana, onFechar }) {
  const toast = useToast();
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const quando = `${DIAS_DA_SEMANA.find((d) => d.id === diaSemana)?.nome.toLowerCase()}, ${ddmm(dia)}`;
  const alunos = aulas.reduce((s, a) => s + a.reservas.filter((r) => r?.status === 'marcada' && !r.fora).length, 0);
  const naFila = aulas.reduce((s, a) => s + a.fila.length, 0);
  const varias = new Set(aulas.map((a) => a.modalidadeId)).size > 1;
  const confirmar = async (motivo) => {
    if (gravando) return;
    setGravando(true);
    setErro('');
    try {
      const foraPorAula = Object.fromEntries(aulas.map((a) => [a.chave, Object.fromEntries(a.reservas.filter((r) => r?.status === 'marcada' && r.fora).map((r) => [r.leadId, r.fora]))]));
      const res = await cancelarAulasDaAcademia({ db, appUser, aulas, grades, motivo, agora: new Date(), foraPorAula });
      toast.success(`${plural(res?.aulas ?? aulas.length, 'aula cancelada', 'aulas canceladas')} em ${quando}.`);
      onFechar();
    } catch (err) {
      if (!erroConhecido(err)) console.error(err);
      setErro(fraseDoErro(err));
      setGravando(false);
    }
  };
  return (
    <JanelaDoMotivo
      titulo="Cancelar as aulas do dia?" sub={quando[0].toUpperCase() + quando.slice(1)} exemplo="Por exemplo: feriado" manter="Manter as aulas" botao={`Cancelar ${plural(aulas.length, 'aula', 'aulas')}`}
      texto={[
        aulas.length === 1 ? 'Cancela a aula deste dia.' : `Cancela as ${aulas.length} aulas deste dia${varias ? ', de todas as modalidades' : ''}.`,
        alunos > 0 ? `${alunos === 1 ? '1 aluno ganha' : `${alunos} alunos ganham`} crédito da academia, que não conta nas reposições do período.` : 'Ninguém está marcado.',
        naFila > 0 && 'Quem estava na fila sai dela.',
      ].filter(Boolean).join(' ')}
      gravando={gravando} erro={erro} onConfirmar={confirmar} onFechar={onFechar}
    />
  );
}

// A falha na leitura remonta a tela pela chave, e os hooks assinam de novo.
export function AgendaGestao(props) {
  const [tentativa, setTentativa] = useState(0);
  return <Tela key={tentativa} {...props} onTentar={() => setTentativa((n) => n + 1)} />;
}

function Tela(props) {
  const a = useAgendaDaSemana(props);
  const { hoje, dias } = a;
  // No celular, um dia por vez: abre no de hoje.
  const [diaEscolhido, setDia] = useState(null);
  const dia = diaEscolhido ?? Math.max(1, dias.indexOf(hoje) + 1);
  const partes = { ...props, a, dia, onDia: setDia };
  return a.f.vista === 'exp' ? <VistaExperimentais {...partes} /> : <VistaDeTurmas {...partes} />;
}

function VistaExperimentais({ db, appUser, modalities, units, listenersActive, a, dia, onDia }) {
  const { agora, hoje, f, setF } = a;
  const x = useExperimentais({ appUser, db, modalities, units, agora, hoje, f, setF, listenersActive });
  const { segunda, registros, erro, quadro, tituloRef, comQuadro, tutorial, passos, naSemanaDeHoje, podeIr, irPara } = x;
  const antes = somarDias(segunda, -7);
  const depois = somarDias(segunda, 7);
  return (
    <TelaDaAgenda
      titulo="Agenda diária" tituloRef={tituloRef}
      frase={`${semanaPorExtenso(segunda)}.${registros && !quadro.semHorario ? ` ${plural(quadro.totais.agendamentos, 'experimental ou visita', 'experimentais e visitas')}, com ${plural(quadro.totais.ocupados, 'horário ocupado', 'horários ocupados')}.` : ''}`}
      ao={<>{comQuadro && !f.bloco && <ComoUsar onClick={tutorial.abrir} />}<NavDaSemana naSemanaDeHoje={naSemanaDeHoje} podeVoltar={podeIr(antes)} podeAvancar={podeIr(depois)} onVoltar={() => irPara(antes)} onAvancar={() => irPara(depois)} onHoje={() => irPara(segundaDe(hoje))} /></>}
    >
      <div className="mt-6"><Vista vista="exp" onTrocar={(v) => setF({ vista: v, bloco: null })} /></div>
      {quadro.semHorario ? <SemHorario appUser={appUser} texto="Nenhum horário de aula experimental ou de visita. Cadastre na Grade de horários." />
        : erro ? <div className="mt-6"><EstadoDaMeta alerta titulo="Não deu para carregar os agendamentos da semana" texto="Recarregue a página." /></div>
          : registros === null ? <div className="mt-6" aria-busy="true"><EstadoDaMeta texto="Carregando a semana…" /></div>
            : <Experimentais {...{ db, appUser, modalities, agora, listenersActive, f, dia, onDia, x }} />}
      {tutorial.passo != null && passos[tutorial.passo] && <Passeio passos={passos} i={tutorial.passo} onIr={tutorial.setPasso} onFechar={tutorial.fechar} />}
    </TelaDaAgenda>
  );
}

function VistaDeTurmas({ db, appUser, modalities = [], professores = [], contratos, planos, onTentar, a, dia, onDia }) {
  const {
    agora, hoje, f, setF, segunda, grades, fixos, erro, lendo, temHorarios, tituloRef, foraDe, todas, dias, naSemanaDeHoje, linhaAgora, podeIr, irPara, semGrade, comGrade, nomeMod, doFiltro,
    opcoesGrade, opcoesProf, ocupadas, vagas, infoDaAula, aulasParaCancelar, aberta, abrir, fechar, meuProf, soMinhas, trocarTurmas,
  } = a;
  const [cancelarDia, setCancelarDia] = useState(null);
  const comQuadro = !erro && !lendo && !semGrade;
  const tutorial = useTutorialDaAgenda({ db, appUser, pronta: comQuadro && !f.aula, tituloRef });
  const ids = doFiltro.some((t) => t.diaSemana === 7) || linhaAgora?.diaSemana === 7 ? [...DIAS_UTEIS, 7] : DIAS_UTEIS;
  const cancelaAlgum = ids.some((d) => aulasParaCancelar(d).length > 0);
  const passos = passosDaAgenda({ vista: 'aulas', trocaVista: temHorarios, cancelaDia: cancelaAlgum });
  const antes = somarDias(segunda, -7);
  const depois = somarDias(segunda, 7);
  const menuDoDia = (d, classe) => (aulasParaCancelar(d).length ? (
    <MenuDaFicha
      gatilho={<Button size="icon-xs" variant="ghost" data-tutorial="agenda-dia" aria-label={`Ações de ${DIAS_DA_SEMANA.find((x) => x.id === d)?.nome.toLowerCase()}, ${ddmm(dias[d - 1])}`} className={cn('text-muted-foreground', classe)}><Ellipsis /></Button>}
      grupos={[{ itens: [{ id: 'cancelar', nome: 'Cancelar as aulas do dia', Icone: Ban, perigo: true, janela: true, acao: () => setCancelarDia(d) }] }]}
    />
  ) : null);

  let corpo;
  if (erro) corpo = <div className="mt-6"><EstadoDaMeta alerta titulo="Não deu para carregar a agenda" acao={<Button size="lg" className="mt-4" onClick={onTentar}>Tentar de novo</Button>} /></div>;
  else if (lendo) corpo = <div className="mt-6" aria-busy="true"><EstadoDaMeta texto="Carregando a semana…" /></div>;
  else if (semGrade) corpo = <SemHorario appUser={appUser} texto="Nenhuma grade ativa. Monte a grade de horários para a agenda aparecer." />;
  else {
    corpo = (
      <>
        <TiraDeDias dias={ids} datas={dias} dia={dia} onDia={onDia} conta={(d) => plural(doFiltro.filter((t) => t.diaSemana === d).length, 'aula', 'aulas')} />
        {aulasParaCancelar(dia).length > 0 && <div className="mt-2 -mb-2 flex justify-end @3xl:hidden">{menuDoDia(dia, 'size-11')}</div>}
        <section aria-label="Agenda da semana" data-tutorial="agenda-quadro">
          <TabelaDaSemana
            itens={doFiltro} dias={ids} datas={dias} dia={dia} agora={linhaAgora} vazio="Nenhuma aula neste dia." noDia={(d) => menuDoDia(d, 'ml-auto')}
            bloco={(t) => {
              const i = infoDaAula(t);
              const dela = meuProf && t.professorId === meuProf;
              const presenca = i.texto === 'A conferir' || i.texto === 'Confirmada';
              return (
                <BlocoDaAula
                  assunto={assuntoDaModalidade(t.modalidadeId, modalities)} titulo={nomeMod(t.modalidadeId)} direita={i.estado === 'cheia' ? 'Lotada' : i.curto} fracao={presenca ? 0 : i.fracao} rotulo={i.rotulo}
                  baixo={presenca ? i.texto : i.fila ? `${i.fila} na fila` : dela ? 'Sua turma' : primeiroNome(t.professorName)} corDoBaixo={i.texto === 'A conferir' ? 'font-medium text-atencao-texto' : null}
                  aceso={aberta?.chave === t.chave} apagado={(i.estado === 'passou' && i.texto !== 'A conferir') || Boolean(meuProf && !dela)} cancelada={i.estado === 'cancelada'} data-tutorial={blocoDoTutorial(i)} onClick={() => abrir(t.chave)}
                />
              );
            }}
          />
        </section>
        {doFiltro.length === 0 && <p className="py-10 text-center text-[15px] text-muted-foreground @max-3xl:hidden">{soMinhas ? 'Nenhuma turma sua nesta semana.' : 'Nenhuma aula nesta semana.'}</p>}
      </>
    );
  }
  const gradeServe = (mod) => !mod || (grades || []).find((g) => g.id === f.grade)?.modalidadeId === mod;

  return (
    <TelaDaAgenda
      titulo="Agenda diária" tituloRef={tituloRef}
      frase={`${semanaPorExtenso(segunda)}.${doFiltro.length ? ` ${plural(doFiltro.length, 'aula', 'aulas')}, com ${ocupadas} de ${plural(vagas, 'vaga ocupada', 'vagas ocupadas')}.` : ''}`}
      ao={<>{comQuadro && !f.aula && <ComoUsar onClick={tutorial.abrir} />}<NavDaSemana naSemanaDeHoje={naSemanaDeHoje} podeVoltar={podeIr(antes)} podeAvancar={podeIr(depois)} onVoltar={() => irPara(antes)} onAvancar={() => irPara(depois)} onHoje={() => irPara(segundaDe(hoje))} /></>}
    >
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 empty:hidden">
        {temHorarios && <Vista vista={null} onTrocar={(v) => setF({ vista: v, aula: null, mod: null, grade: null, prof: null })} />}
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {meuProf && <Troca rotulo="De quem são as turmas" valor={soMinhas} opcoes={[[true, 'Minhas turmas'], [false, 'Todas']]} onTrocar={(minhas) => trocarTurmas(!minhas)} />}
          {(comGrade.length > 1 || f.mod) && <Escolha rotulo="Modalidade" valor={f.mod || null} onValor={(v) => setF({ mod: v, grade: gradeServe(v) ? f.grade : null })} itens={[{ id: null, name: 'Todas as modalidades', curto: 'Modalidade' }, ...comGrade]} />}
          {(opcoesGrade.length > 1 || f.grade) && <Escolha rotulo="Grade" valor={f.grade || null} onValor={(v) => setF({ grade: v })} itens={[{ id: null, name: 'Todas as grades', curto: 'Grade' }, ...opcoesGrade]} />}
          {!soMinhas && (opcoesProf.length > 1 || f.prof) && <Escolha rotulo="Professor" valor={f.prof || null} onValor={(v) => setF({ prof: v })} itens={[{ id: null, name: 'Todos os professores', curto: 'Professor' }, ...opcoesProf.map((p) => ({ id: p.id, name: professorNameById(professores, p.id) }))]} />}
        </div>
      </div>
      {corpo}
      {tutorial.passo != null && passos[tutorial.passo] && <Passeio passos={passos} i={tutorial.passo} onIr={tutorial.setPasso} onFechar={tutorial.fechar} />}
      {aberta && (
        <GavetaDaAula
          key={aberta.chave} db={db} appUser={appUser} agora={agora} aula={aberta} grade={grades.find((g) => g.id === aberta.gradeId) ?? null} grades={grades} aulas={todas}
          fixos={fixos} contratos={contratos} planos={planos} modalities={modalities} foraDe={foraDe} onFechar={fechar}
        />
      )}
      {cancelarDia && aulasParaCancelar(cancelarDia).length > 0 && (
        <CancelarDia db={db} appUser={appUser} grades={grades} aulas={aulasParaCancelar(cancelarDia)} dia={dias[cancelarDia - 1]} diaSemana={cancelarDia} onFechar={() => setCancelarDia(null)} />
      )}
    </TelaDaAgenda>
  );
}
