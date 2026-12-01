// A conta diária dos faltosos da academia com a catraca, no lugar da
// importação do Faltantes. Usa as mesmas regras de período da importação
// (tarefaDoPeriodo, fecharComoVolta, fecharComoEncerrado). Puro: o servidor
// lê, roda e grava.
// Spec: docs/superpowers/specs/2026-12-01-faltosos-pela-catraca-design.md.
import { STATUS, tarefaDoPeriodo, fecharComoVolta, fecharComoEncerrado, iguais } from './planoImportacao.js';
import { JANELA_DA_PRIMEIRA_IMPORTACAO, marcoAtravessado, marcoAlcancado } from './marcos.js';
import { situacaoDoContrato, urgenteDe } from './urgente.js';
import { normalizarConfigFaltosos } from './configFaltosos.js';
import { diaEmBrasilia, diaValido, diasEntre, maiorDia, somarDias } from './dias.js';

const primeiroDepois = (dias, dia) => (Array.isArray(dias) ? dias : []).filter((d) => diaValido(d) && d > dia).sort()[0] || null;

// A maior entre a do resumo da catraca e a guardada; sem nenhuma, o início do
// contrato, mas nunca de antes do primeiro dia do histórico da catraca.
function ultimaPresencaDe(lead, atual, inicioHistorico) {
  const conhecida = maiorDia(lead?.presenca?.ultimoDia, atual?.ultimaPresenca);
  if (conhecida) return conhecida;
  const inicio = diaEmBrasilia(lead?.currentContractStartsAt);
  if (!inicio) return null;
  return diaValido(inicioHistorico) ? maiorDia(inicio, inicioHistorico) : inicio;
}

// Entrada:
// - clientes: [{ id, ...lead }], com presenca, professorId e o resumo do contrato;
// - estados: { [leadId]: doc de stronix_faltosos };
// - professoresAtivos: Set dos ids de professor ativos;
// - config: stronix_config/faltosos, cru;
// - hojeDia: 'AAAA-MM-DD' de Brasília; agora: o instante da conta;
// - contaAnterior: a conta anterior (o ultimaContaCatraca ou, sem ele, o último
//   Faltantes importado), ou null: aí olha 7 dias para trás, como a primeira
//   importação;
// - inicioHistorico: o primeiro dia do histórico da catraca, ou null;
// - ligados: Set dos leads ligados a um cliente da catraca, ou null (sem
//   filtro). Quem não tem presença no resumo nem vínculo não tem como ser
//   medido: fica de fora (semVinculo), e o período aberto dele fica como está.
// Devolve { estados: [{ leadId, doc }], voltas: [{ leadId, inicioFalta, voltouEm }],
// resumo }, só com o que muda. Cada volta vira a linha "Voltou a treinar" da ficha.
export function planejarDia({
  clientes = [], estados = {}, professoresAtivos = new Set(), config, hojeDia, agora,
  contaAnterior = null, inicioHistorico = null, ligados = null,
}) {
  const { marcos, janelaUrgenteDias } = normalizarConfigFaltosos(config);
  const e0 = diaValido(contaAnterior) && contaAnterior < hojeDia
    ? contaAnterior
    : somarDias(hojeDia, contaAnterior === hojeDia ? -1 : -JANELA_DA_PRIMEIRA_IMPORTACAO);
  const contaId = `catraca-${hojeDia}`;
  const saida = [];
  const voltas = [];
  const resumo = { abertos: 0, subiram: 0, urgentesNovos: 0, voltaram: 0, encerrados: 0, semProfessor: 0, semVinculo: 0 };

  // Os clientes e os períodos abertos de quem não está mais entre eles (que
  // fecham como encerrado, como na importação).
  const porId = new Map(clientes.map((l) => [l.id, l]));
  const ids = new Set([...porId.keys(), ...Object.keys(estados).filter((k) => estados[k]?.status === STATUS.FALTANDO)]);

  for (const leadId of [...ids].sort()) {
    const lead = porId.get(leadId) || null;
    const atual = estados[leadId] || null;
    const aberto = atual?.status === STATUS.FALTANDO && diaValido(atual.inicioFalta);
    let novo = atual;

    if ((lead ? situacaoDoContrato(lead, agora) : 'sem_contrato_ativo') !== 'ativo') {
      if (aberto) {
        novo = fecharComoEncerrado(atual, contaId);
        resumo.encerrados += 1;
      }
    } else if (ligados && !diaValido(lead.presenca?.ultimoDia) && !ligados.has(leadId)) {
      resumo.semVinculo += 1;
    } else {
      const ultima = ultimaPresencaDe(lead, atual, inicioHistorico);
      let inicio = aberto ? atual.inicioFalta : null;
      if (aberto) {
        // Presença depois do início que a catraca não fechou na hora (passagem
        // de antes do deploy): fecha como volta pelo primeiro dia do resumo.
        const volta = primeiroDepois(lead.presenca?.dias, inicio) || (ultima > inicio ? ultima : null);
        if (volta) {
          novo = fecharComoVolta(atual, { voltouEm: volta, voltouEntre: null }, ultima, contaId);
          voltas.push({ leadId, inicioFalta: inicio, voltouEm: volta });
          resumo.voltaram += 1;
          inicio = null;
        }
      }
      const professorId = professoresAtivos.has(lead.professorId) ? lead.professorId : null;
      const { urgente, contratoTerminaEm } = urgenteDe(lead, agora, janelaUrgenteDias);
      const campos = { leadId, professorId, urgente, contratoTerminaEm };
      if (inicio) {
        novo = { ...novo, ...campos };
      } else if (ultima && diasEntre(ultima, hojeDia) >= marcos[0]
        // A volta guardada sem presença nova não reabre: a linha da ficha dela
        // ficaria sem quem a apague.
        && !(novo?.status === STATUS.VOLTOU && novo.inicioFalta === ultima)) {
        novo = {
          ...(novo || {}),
          ...campos,
          ultimaPresenca: ultima,
          inicioFalta: ultima,
          status: STATUS.FALTANDO,
          voltouEm: null,
          voltouEntre: null,
          querCancelarEm: novo?.querCancelarEm ?? null,
          tarefa: novo?.tarefa ?? null,
        };
        inicio = ultima;
        resumo.abertos += 1;
      }
      if (inicio) {
        const r = tarefaDoPeriodo({
          tarefa: novo.tarefa,
          inicioFalta: inicio,
          marcoNovo: marcoAtravessado({ ultimaPresenca: inicio, e0, e: hojeDia, marcos }),
          urgente,
          marcoDoUrgente: marcoAlcancado({ ultimaPresenca: inicio, e: hojeDia, marcos }),
          hojeDia,
          importacaoId: contaId,
        });
        novo = { ...novo, tarefa: r.tarefa };
        if (r.entrouNoMarco !== null) resumo.subiram += 1;
        if (r.urgenteNovo) resumo.urgentesNovos += 1;
      }
    }

    if (novo?.status === STATUS.FALTANDO && !novo.professorId) resumo.semProfessor += 1;
    // Os carimbos não contam como mudança: a conta só grava o que mudou de
    // verdade, e o atualizadoNaImportacao fica o da última importação.
    const carimbos = {
      atualizadoNaImportacao: atual?.atualizadoNaImportacao ?? null,
      fonte: atual?.fonte ?? null,
      atualizadoNaContaDe: atual?.atualizadoNaContaDe ?? null,
    };
    if (novo && !iguais({ ...novo, ...carimbos }, atual)) {
      saida.push({ leadId, doc: { ...novo, ...carimbos, fonte: 'catraca', atualizadoNaContaDe: hojeDia } });
    }
  }
  return { estados: saida, voltas, resumo };
}
