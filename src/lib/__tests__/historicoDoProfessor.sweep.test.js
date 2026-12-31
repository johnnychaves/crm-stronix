// Toda troca do professor do lead passa por professorChangePatch
// (src/lib/professorHistory.js), para entrar no histórico que a renovação da
// carteira lê (spec 2026-11-24-perfil-do-professor-design.md). Esta varredura
// lista os arquivos de src/ e api/ que têm professorId como chave de objeto.
// Arquivo novo na lista reprova até alguém conferir se ele grava o professor
// do lead e, se gravar, fazê-lo passar pelo montador.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSectionPatch, CADASTRO_SECTIONS } from '../cadastroSections.js';

const RAIZ = fileURLToPath(new URL('../../..', import.meta.url));

function arquivosDeCodigo(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== '__tests__' && name !== 'node_modules') out.push(...arquivosDeCodigo(full));
    } else if (/\.jsx?$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const CHAVE = /\bprofessorId\s*:|[{,]\s*professorId\s*[,}]/;

// Cada arquivo com o motivo de estar aqui.
const REVISADOS = {
  // Gravam o professor do lead, pelo montador.
  'src/lib/professorHistory.js': 'o montador',
  'src/lib/contextPatch.js': 'Contexto comercial da ficha, pelo montador',
  'src/lib/aulasWrites.js': 'registro da aula e carimbo da matrícula, pelo montador',
  'src/lib/clientImport.js': 'candidato da planilha, lead novo (nasce com o professor) e preenchimento pelo montador',
  // O cadastro completo monta o professor, mas nenhuma seção da aba Cadastro grava (teste abaixo).
  'src/lib/clientRegistration.js': 'formulário do cadastro completo',
  // Registro da aula em stronix_aulas, não o professor do lead.
  'src/lib/aulas.js': 'registro da aula',
  'src/lib/faltosos/contatoDeFalta.js': 'campo da interação de contato de falta, não grava o lead',
  'src/lib/aulasPlan.js': 'aulas marcadas no lançamento do freepass, registro da aula',
  'src/lib/slotPatch.js': 'o lead aponta para um registro de aula ou visita (appointmentProfessorId, pelo buildSchedulePatch)',
  'src/components/profile/ScheduleWizard.jsx': 'escolha do professor da aula',
  'src/hooks/useFicha.js': 'registro da aula do assistente',
  'src/lib/agendamentoWrites.js': 'registro da aula do Agendar (ficha e gaveta do horário da Agenda)',
  'src/lib/agendarGestao.js': 'pedido do Agendar da Gestão (professor da aula); quem grava é o agendamentoWrites',
  'src/hooks/useAgendarNoHorario.js': 'pedido do Agendar da gaveta do horário, grava pelo gravarAgendamento',
  'api/_aulaDaEquipe.js': 'diz quem é a pessoa da equipe que mexe na aula, não grava o lead',
  'src/hooks/useAgendaDaSemana.js': 'filtra a Agenda pelas turmas do professor, não grava o lead',
  'api/_coachEquipe.js': 'a pessoa da equipe que entra no STRONIX Coach, não grava o lead',
  'api/_coachMeta.js': 'lê o professor pedido pela Meta do STRONIX Coach, não grava o lead',
  'api/_coachMetaDados.js': 'lê os faltosos do professor e grava só a tarefa e a interação, não o professor do lead',
  'api/_coachMetaRegras.js': 'monta a lista da Meta do STRONIX Coach, não grava o lead',
  'api/_coordenacao.js': 'diz quem da equipe registrou o contato da coordenação, não grava o professor do lead',
  'api/_coordenacaoRegras.js': 'monta a lista da coordenação no STRONIX Coach, não grava o lead',
  'api/_metaDosTreinos.js': 'pede ao STRONIX Coach os treinos da turma do professor, não grava o lead',
  'src/lib/metaTreinosApi.js': 'pedido dos treinos e das mensagens da Meta, não grava o lead',
  'src/hooks/useMetaDosTreinos.js': 'leitura dos treinos e das mensagens da Meta, não grava o lead',
  'src/views/meta/MetaDaCoordenacao.jsx': 'lê as avaliações da academia (sem professor), não grava o lead',
  'api/_coachProfessor.js': 'pedido de troca de professor do STRONIX Coach, não grava o lead',
  'api/_coachDados.js': 'troca de professor pedida pelo STRONIX Coach (pelo professorChangePatch)',
  'src/views/MetaDiariaRoute.jsx': 'Meta do professor, só lê os faltosos dele (professorId na consulta, nunca grava no lead)',
  'src/hooks/useMetaDiaria.js': 'registro da aula do Remarcar',
  'src/views/meta/RemarcarDaMeta.jsx': 'escolha do professor, gravada pelo useMetaDiaria',
  'api/_zapSchedule.js': 'registro da aula do agendamento pelo Stronizap',
  // Só mostram ou contam.
  'src/hooks/useContexto.js': 'opções e valores da tela',
  'src/modals/RescheduleModal.jsx': 'id do campo no JSX',
  'src/lib/dashboardMetrics.js': 'contagem por professor',
  'src/lib/carreira/professor.js': 'contas da carreira do professor, só passa o id às contas',
  'src/lib/professor/conversao.js': 'conversão do perfil do professor, só conta',
  'src/lib/professor/pesquisas.js': 'pesquisa de NPS do perfil do professor, só conta',
  'src/views/professores/ProfessorPerfilView.jsx': 'perfil do professor, só conta (grava foto e nível no professor, nunca no lead)',
  // Grade de horários da agenda (stronix_grades), não o lead.
  'src/lib/agenda/grades.js': 'professor da grade de horários, não o professor do lead',
  'src/lib/agenda/gradesWrites.js': 'professor da grade de horários, não o professor do lead',
  'src/lib/agenda/reservas.js': 'professor da aula gravada da Agenda (montarLido), não o professor do lead',
  'src/lib/agenda/semana.js':'professor da aula da Agenda (grade ou aula gravada), não o professor do lead',
  'src/hooks/useGradeAberta.js': 'rascunho da grade de horários, não o professor do lead',
  // Cadastro da equipe (stronix_users), não o lead.
  'src/lib/teamRoles.js': 'papel da equipe',
  'src/views/settings/equipe/EditarAcessoDialog.jsx': 'papel da equipe',
  // Ficha da equipe (stronix_equipe), não o lead.
  'src/lib/equipe/cadastro.js': 'ficha da equipe',
  'src/lib/equipe/equipeWrites.js': 'ficha da equipe',
  'src/lib/equipe/acessoApi.js': 'acesso da equipe (papel do login)',
  'src/lib/perfisApi.js': 'troca de perfil de acesso (professor do login, pelo servidor)',
  'src/views/settings/equipe/CadastrarPessoa.jsx': 'acesso da equipe, pela gaveta',
  'src/views/settings/equipe/DarAcessoDialog.jsx': 'acesso da equipe, pela ficha',
  'api/_equipe.js': 'ficha da equipe (conferência do papel)',
  'api/_professorLink.js': 'vínculo do login com o professor',
  'api/_npsDados.js': 'resposta e totais da pesquisa de NPS, não grava lead',
  'api/admin-users.js': 'papel da equipe e desligamento (alunos pelo professorChangePatch)',
  'api/invite-accept.js': 'convite de professor',
  'api/invite-create.js': 'convite de professor',
  // Faltosos (Professor e faltosos, PR 2A): o professor do aluno no estado
  // dos faltosos e nas ligações da Next Fit. Nenhum deles grava o lead.
  'src/lib/faltosos/ligacaoProfessores.js': 'ligação dos professores da Next Fit, guardada em stronix_config/faltosos',
  'src/lib/faltosos/planoImportacao.js': 'estado de cada faltoso (stronix_faltosos), não o lead',
  'src/lib/faltosos/planoDiario.js': 'estado de cada faltoso pela catraca (stronix_faltosos), não o lead',
  'src/lib/faltosos/lotesImportacao.js': 'gravação de stronix_faltosos, nunca de stronix_leads',
  'src/lib/faltosos/passosImportacao.js': 'escolhas da ligação dos professores na janela',
  'src/lib/faltosos/configuracoes.js': 'troca da ligação de um professor da Next Fit',
  // Leituras da Meta do professor (PR 2B): filtram por professorId, não gravam.
  'src/hooks/useFaltososDoProfessor.js': 'leitura dos faltosos do professor, não grava',
  'src/hooks/useAulasDeHojeDoProfessor.js': 'leitura das aulas de hoje do professor, não grava',
  'src/hooks/useClientesDoProfessor.js': 'leitura da turma do professor no Início, não grava',
  'src/views/inicio/InicioView.jsx': 'passa o professorId às leituras do Início, não grava',
  'src/lib/pesquisasTela.js': 'o professor avaliado em cada comentário da pesquisa, só para a tela',
};

const comChave = [...arquivosDeCodigo(join(RAIZ, 'src')), ...arquivosDeCodigo(join(RAIZ, 'api'))]
  .filter((f) => CHAVE.test(readFileSync(f, 'utf8')))
  .map((f) => relative(RAIZ, f).split('\\').join('/'))
  .sort();

describe('gravação do professor do lead', () => {
  it('todo arquivo com professorId como chave foi revisado', () => {
    expect(comChave.filter((f) => !(f in REVISADOS))).toEqual([]);
  });

  it('a lista de revisados não tem arquivo que saiu', () => {
    expect(Object.keys(REVISADOS).filter((f) => !comChave.includes(f))).toEqual([]);
  });

  it('os caminhos que trocam o professor do lead usam o montador', () => {
    for (const f of ['src/lib/contextPatch.js', 'src/lib/aulasWrites.js', 'src/lib/clientImport.js', 'api/admin-users.js']) {
      expect(readFileSync(join(RAIZ, f), 'utf8'), f).toMatch(/professorChangePatch\(/);
    }
  });

  it('nenhuma seção da aba Cadastro grava o professor', () => {
    const lead = { name: 'Ana', professorId: 'p1', professorName: 'Bruno' };
    for (const { id } of CADASTRO_SECTIONS) {
      expect(buildSectionPatch(id, { professorId: 'p2' }, lead), id).not.toHaveProperty('professorId');
    }
  });
});
