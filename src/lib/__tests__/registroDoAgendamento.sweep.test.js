// Quem agenda visita ou aula grava o registro em stronix_aulas pela regra
// única de src/lib/aulas.js (recordPlanFor). Sem ela, agendar de novo depois de
// um "Compareceu" ou de um "Não veio" move o registro para a data nova, e o
// Dashboard CRM perde o desfecho no mês original. Esta varredura lê o código e
// reprova quem voltar a gravar o registro por conta própria.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ler = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

// O corpo de um handler `const nome = async (...) => { ... };` da view, até a
// primeira linha que só fecha a função com dois espaços de recuo.
function corpoDe(fonte, nome) {
  const inicio = fonte.indexOf(`const ${nome} = async`);
  expect(inicio, nome).toBeGreaterThan(-1);
  return fonte.slice(inicio, fonte.indexOf('\n  };\n', inicio));
}

// A gravação do Agendar mora em src/lib/agendamentoWrites.js (gravarAgendamento),
// usada pela ficha e pela gaveta do horário da Agenda diária.
function corpoDoAgendar(ler) {
  const fonte = ler('../agendamentoWrites.js');
  const inicio = fonte.indexOf('export async function gravarAgendamento');
  expect(inicio).toBeGreaterThan(-1);
  return fonte.slice(inicio, fonte.indexOf('\n}\n', inicio));
}

describe('o registro do agendamento passa pela regra única', () => {
  // Desde 02/12/2026 o registro vai no lote do lead (rescheduleRecordWrites), como no Remarcar.
  it('o Agendar (ficha e Agenda) grava pela regra única no lote do lead, e não chama os upserts direto', () => {
    const corpo = corpoDoAgendar(ler);
    expect(corpo).toContain('rescheduleRecordWrites({');
    expect(corpo).toContain('plan: recordPlanFor(lead, { type: appointmentType, at: date })');
    expect(corpo).toContain('recordSide?.apply(batch);');
    expect(corpo).not.toMatch(/upsertScheduledAula|upsertScheduledAppointment|closeOpenAppointment/);
  });

  // O "Remarcar agendamento" do "Feitos hoje" abre o Remarcar sem o afterNoShow
  // num lead que já tem "Compareceu" ou "Não veio": sem o desfecho do lead, a
  // regra moveria o registro, e na troca de tipo fecharia a visita que
  // aconteceu como cancelada.
  it('o Remarcar da Meta Diária lê a regra pelo lead, com o instante novo e o afterNoShow', () => {
    const corpo = corpoDe(ler('../../views/DailyGoalView.jsx'), 'handleReschedule');
    expect(corpo).toContain('recordPlanFor(lead, { type: finalApptType, at: newDate, afterNoShow: isAfterNoShow })');
    expect(corpo).not.toContain('rescheduleRecordPlan(');
  });
});
