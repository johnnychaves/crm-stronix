// A conta diária dos faltosos da academia com a catraca, no lugar da
// importação do Faltantes. Usa as mesmas regras de período da importação
// (tarefaDoPeriodo, fecharComoVolta, fecharComoEncerrado). Puro: o servidor
// lê, roda e grava.
// Spec: docs/superpowers/specs/2026-12-01-faltosos-pela-catraca-design.md.
//
// A mesma conta mede o risco de abandono (risco.js) de cada cliente medido,
// devolve o risco que muda no lead e, quando ele vira tarefa (alto; médio com
// o tarefaMedio), abre o estado `risco` no mesmo documento dos faltosos. Faltoso
// e risco nunca valem juntos, e o faltoso tem precedência.
// Spec: docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md.
import { STATUS, TAREFA, tarefaDoPeriodo, tarefaParaFalta, fecharComoVolta, fecharComoEncerrado, iguais, comUltimaFeita } from './planoImportacao.js';
import { JANELA_DA_PRIMEIRA_IMPORTACAO, marcoAtravessado, marcoAlcancado } from './marcos.js';
import { situacaoDoContrato, urgenteDe } from './urgente.js';
import { normalizarConfigFaltosos } from './configFaltosos.js';
import { diaEmBrasilia, diaValido, diasEntre, maiorDia, somarDias } from './dias.js';
import { riscoDe } from './risco.js';
import { ehTeste } from '../clienteTeste.js';

const fecharTarefa = (tarefa, status) => (tarefa?.status === TAREFA.PENDENTE ? { ...tarefa, status } : (tarefa ?? null));
const TIPO_RISCO = 'risco';
// A tarefa de risco, no formato da tarefaDoPeriodo, sem marco.
const tarefaDeRisco = (hojeDia, importacaoId) => ({
  tipo: TIPO_RISCO, status: TAREFA.PENDENTE, marco: null, urgente: false, inicioFalta: hojeDia, criadaEm: hojeDia, importacaoId,
  feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null,
});
// O que decide se o lead.risco é regravado. O motivo e as semanas mudam com a
// janela todo dia e só vão junto quando um destes muda; o calculadoEm também
// não força regravação.
const CHAVES_DO_RISCO = ['nivel', 'tipo', 'antes', 'agora', 'queda'];
const essencial = (r) => (r ? Object.fromEntries(CHAVES_DO_RISCO.map((k) => [k, r[k] ?? null])) : null);
// Histerese: tarefa de risco nova só 14 dias depois da última que foi aberta,
// feita ou fechada, e 14 dias depois da volta de uma falta (as semanas da falta
// fariam a queda de quem acabou de voltar). O estado guarda o dia em
// ultimoRiscoEm (aberta ou fechada pela conta); o feitaEm é o do professor.
const HISTERESE_DIAS = 14;
const ultimoRiscoDe = (doc) => maiorDia(
  doc?.ultimoRiscoEm,
  doc?.tarefa?.tipo === TIPO_RISCO ? maiorDia(doc.tarefa.criadaEm, diaEmBrasilia(doc.tarefa.feitaEm)) : null,
  doc?.voltouEm,
  doc?.voltouEntre?.ate,
);

// O contato registrado no Coach combina um dia de volta (`voltaEm`): se o aluno
// continua faltando ou em risco nesse dia, a tarefa abre de novo (a do faltoso,
// no marco em que ele já está). Quem quer cancelar não tem dia: a conversa passa
// para a coordenação.
const venceuAVolta = (tarefa, hojeDia) => tarefa?.status === TAREFA.FEITA && diaValido(tarefa.voltaEm) && tarefa.voltaEm <= hojeDia;
// O aluno marcou o dia em que vem (`dia`): até lá, passar de um marco não o põe
// de volta na lista. O urgente continua valendo.
const esperaODia = (tarefa, inicioFalta, hojeDia) => tarefa?.status === TAREFA.FEITA && tarefa.inicioFalta === inicioFalta
  && diaValido(tarefa.dia) && diaValido(tarefa.voltaEm) && tarefa.voltaEm > hojeDia;
const reabrir = (tarefa, hojeDia, importacaoId, marco = tarefa.marco ?? null) => ({
  ...(tarefa.tipo ? { tipo: tarefa.tipo } : {}),
  status: TAREFA.PENDENTE, marco, urgente: Boolean(tarefa.urgente), inicioFalta: tarefa.inicioFalta, criadaEm: hojeDia, importacaoId,
  feitaEm: null, feitaPor: null, feitaPorNome: null, canal: null, resultado: null,
});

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
//   medido: fica de fora (semVinculo), e o período aberto dele fica como está;
// - contratos: { [contractId]: doc de stronix_contratos }, com o contrato atual
//   e o em uso de quem pode ter risco (os trancamentos seguram a queda), ou {};
// - comRiscoFora: [{ id, ...lead }] dos leads com risco que não estão entre os
//   clientes: o risco deles vai para null.
// Devolve { estados: [{ leadId, doc }], voltas: [{ leadId, inicioFalta, voltouEm }],
// riscos: [{ leadId, risco }], resumo }, só com o que muda. Cada volta vira a
// linha "Voltou a treinar" da ficha; cada risco vira o lead.risco (null quando
// some), com o `desde` do dia em que entrou no nível e o `calculadoEm` de hoje.
export function planejarDia({
  clientes = [], estados = {}, professoresAtivos = new Set(), config, hojeDia, agora,
  contaAnterior = null, inicioHistorico = null, ligados = null, contratos = {}, comRiscoFora = [],
}) {
  const { marcos, janelaUrgenteDias, risco: configRisco } = normalizarConfigFaltosos(config);
  const e0 = diaValido(contaAnterior) && contaAnterior < hojeDia
    ? contaAnterior
    : somarDias(hojeDia, contaAnterior === hojeDia ? -1 : -JANELA_DA_PRIMEIRA_IMPORTACAO);
  const contaId = `catraca-${hojeDia}`;
  const saida = [];
  const voltas = [];
  const riscos = [];
  const resumo = {
    abertos: 0, subiram: 0, urgentesNovos: 0, voltaram: 0, encerrados: 0, semProfessor: 0, semVinculo: 0, riscosAbertos: 0, riscosFechados: 0,
  };

  // Os clientes e os períodos abertos (falta ou risco) de quem não está mais
  // entre eles (que fecham como encerrado, como na importação).
  // O cliente de teste (clienteTeste.js) não é medido: conta como quem saiu.
  const porId = new Map(clientes.filter((l) => !ehTeste(l)).map((l) => [l.id, l]));
  const abertos = [STATUS.FALTANDO, STATUS.RISCO];
  const ids = new Set([...porId.keys(), ...Object.keys(estados).filter((k) => abertos.includes(estados[k]?.status))]);

  for (const leadId of [...ids].sort()) {
    const lead = porId.get(leadId) || null;
    const atual = estados[leadId] || null;
    const aberto = atual?.status === STATUS.FALTANDO && diaValido(atual.inicioFalta);
    let novo = atual;
    // O risco medido hoje; undefined quando o aluno não foi medido (o lead.risco
    // fica como está).
    let risco;

    if ((lead ? situacaoDoContrato(lead, agora) : 'sem_contrato_ativo') !== 'ativo') {
      if (aberto) {
        novo = fecharComoEncerrado(atual, contaId);
        resumo.encerrados += 1;
      } else if (atual?.status === STATUS.RISCO) {
        novo = { ...fecharComoEncerrado(atual, contaId), ultimoRiscoEm: hojeDia };
        resumo.riscosFechados += 1;
      }
      risco = null;
    } else if (ligados && !diaValido(lead.presenca?.ultimoDia) && !ligados.has(leadId)) {
      resumo.semVinculo += 1;
      // Sem medida, o risco de antes não vale mais.
      risco = null;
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
        // Vale também para o estado de risco (ou ok) que veio dessa volta e
        // guarda o voltouEm dela.
        && !(novo && novo.status !== STATUS.FALTANDO && (novo.voltouEm || novo.voltouEntre) && novo.inicioFalta === ultima)) {
        novo = {
          ...(novo || {}),
          ...campos,
          ultimaPresenca: ultima,
          inicioFalta: ultima,
          status: STATUS.FALTANDO,
          voltouEm: null,
          voltouEntre: null,
          querCancelarEm: novo?.querCancelarEm ?? null,
          // A tarefa de risco aberta fecha: a de falta toma o lugar dela.
          tarefa: tarefaParaFalta(novo?.tarefa),
          ...(novo?.status === STATUS.RISCO ? { ultimoRiscoEm: hojeDia } : {}),
        };
        inicio = ultima;
        resumo.abertos += 1;
      }
      if (inicio) {
        const alcancado = marcoAlcancado({ ultimaPresenca: inicio, e: hojeDia, marcos });
        const r = tarefaDoPeriodo({
          tarefa: novo.tarefa,
          inicioFalta: inicio,
          marcoNovo: esperaODia(novo.tarefa, inicio, hojeDia) ? null : marcoAtravessado({ ultimaPresenca: inicio, e0, e: hojeDia, marcos }),
          urgente,
          marcoDoUrgente: alcancado,
          hojeDia,
          importacaoId: contaId,
        });
        const deNovo = r.tarefa?.inicioFalta === inicio && venceuAVolta(r.tarefa, hojeDia);
        novo = { ...novo, tarefa: deNovo ? reabrir(r.tarefa, hojeDia, contaId, alcancado ?? r.tarefa.marco ?? null) : r.tarefa };
        if (r.entrouNoMarco !== null) resumo.subiram += 1;
        if (r.urgenteNovo) resumo.urgentesNovos += 1;
      }

      const doContrato = [lead.currentContractId, lead.inUseContractId].map((id) => id && contratos?.[id]).filter(Boolean);
      risco = riscoDe({ lead, estado: novo, hojeDia, agora, config: configRisco, inicioHistorico, contratos: doContrato });
      const viraTarefa = Boolean(risco) && (risco.nivel === 'alto' || configRisco.tarefaMedio);
      if (novo?.status !== STATUS.FALTANDO) {
        const recente = ultimoRiscoDe(novo);
        const podeAbrir = !recente || diasEntre(recente, hojeDia) >= HISTERESE_DIAS;
        if (viraTarefa && novo?.status !== STATUS.RISCO) {
          if (podeAbrir) {
            novo = { ...(novo || {}), ...campos, status: STATUS.RISCO, ultimoRiscoEm: hojeDia, tarefa: tarefaDeRisco(hojeDia, contaId) };
            resumo.riscosAbertos += 1;
          }
        } else if (viraTarefa) {
          novo = { ...novo, ...campos };
          if (novo.tarefa?.tipo === TIPO_RISCO && venceuAVolta(novo.tarefa, hojeDia)) novo.tarefa = reabrir(novo.tarefa, hojeDia, contaId);
        } else if (novo?.status === STATUS.RISCO) {
          novo = { ...novo, ...campos, status: STATUS.OK, ultimoRiscoEm: hojeDia, tarefa: fecharTarefa(novo.tarefa, TAREFA.VOLTOU) };
          resumo.riscosFechados += 1;
        }
      }
    }

    if (lead && risco !== undefined) {
      const anterior = lead.risco || null;
      const gravar = risco && {
        ...risco,
        desde: anterior?.nivel === risco.nivel && diaValido(anterior.desde) ? anterior.desde : hojeDia,
        calculadoEm: hojeDia,
      };
      if (!iguais(essencial(gravar), essencial(anterior))) riscos.push({ leadId, risco: gravar || null });
    }

    if (novo?.status === STATUS.FALTANDO && !novo.professorId) resumo.semProfessor += 1;
    // Os carimbos não contam como mudança: a conta só grava o que mudou de
    // verdade, e o atualizadoNaImportacao fica o da última importação.
    const carimbos = {
      atualizadoNaImportacao: atual?.atualizadoNaImportacao ?? null,
      fonte: atual?.fonte ?? null,
      atualizadoNaContaDe: atual?.atualizadoNaContaDe ?? null,
    };
    novo = comUltimaFeita(atual, novo);
    if (novo && !iguais({ ...novo, ...carimbos }, atual)) {
      saida.push({ leadId, doc: { ...novo, ...carimbos, fonte: 'catraca', atualizadoNaContaDe: hojeDia } });
    }
  }
  for (const l of comRiscoFora || []) {
    if (l?.id && !porId.has(l.id) && l.risco) riscos.push({ leadId: l.id, risco: null });
  }
  return { estados: saida, voltas, riscos, resumo };
}
