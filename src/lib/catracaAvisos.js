// Os avisos que o STRONIX Catraca mostra na tela quando um aluno passa: contrato
// vencido, trancado, sem contrato e parcela em atraso. Cada um a academia liga
// ou desliga e, quando tem prazo, escolhe quantos dias de folga (Johnny,
// 14/12/2026: "Isso tudo deve ser configurado").
//
// Hoje quem decide a entrada é a Next Fit (caminho A): o aviso só avisa a
// recepção, e o aluno com aviso entra na lista dos bloqueados. Quando o Gestão
// passar a decidir, a mesma conta diz quem a catraca barra.
//
// Com o bloqueio por inadimplência ligado para a recepção (Configurações →
// Financeiro, bloqueioInadimplencia.js), quem está bloqueado aparece primeiro,
// como "Bloqueado", no lugar do aviso da parcela.
//
// Puro: a api (catraca-alunos e catraca-config) e a tela de Conexões leem daqui.
import { deriveLeadContractStatus, CONTRACT_STATUS } from './contracts.js';
import { diasEntre, diaValido, ddmm } from './faltosos/dias.js';
import { diaDeBrasilia, isoDoDia } from '../../api/_horarioDeBrasilia.js';
import { getSafeDateOrNull } from './dates.js';
import { bloqueioDoCliente, textoDoBloqueio, travaEm } from './bloqueioInadimplencia.js';

export const TIPOS_DE_AVISO = Object.freeze(['vencido', 'trancado', 'semContrato', 'parcela']);

// Folga em dias: o vencido avisa depois dos dias de tolerância passados do fim;
// a parcela, depois de tantos dias em atraso. null desliga o aviso.
export const AVISOS_PADRAO = Object.freeze({
  vencido: Object.freeze({ ligado: true, dias: 0 }),
  trancado: Object.freeze({ ligado: true }),
  semContrato: Object.freeze({ ligado: true }),
  parcela: Object.freeze({ ligado: true, dias: 5 }),
});

export const AVISO_DIAS_MAX = 90;

export const AVISO_NOME = Object.freeze({
  vencido: 'Contrato vencido',
  trancado: 'Contrato trancado',
  semContrato: 'Sem contrato valendo',
  parcela: 'Parcela em atraso',
});

const diasOk = (d) => Number.isInteger(d) && d >= 0 && d <= AVISO_DIAS_MAX;

// A configuração gravada, com o padrão no que falta ou está fora do formato.
export function avisosDe(integracao) {
  const a = integracao?.avisos || {};
  const saida = {};
  for (const tipo of TIPOS_DE_AVISO) {
    const padrao = AVISOS_PADRAO[tipo];
    const gravado = a[tipo];
    const ligado = typeof gravado?.ligado === 'boolean' ? gravado.ligado : padrao.ligado;
    saida[tipo] = 'dias' in padrao ? { ligado, dias: diasOk(gravado?.dias) ? gravado.dias : padrao.dias } : { ligado };
  }
  return saida;
}

// O pedido do catraca-config: os quatro avisos, cada um com ligado e (no vencido
// e na parcela) os dias. Devolve o que gravar ou null se algo estiver fora.
export function lerAvisos(valor) {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return null;
  const chaves = Object.keys(valor);
  if (chaves.length !== TIPOS_DE_AVISO.length || !TIPOS_DE_AVISO.every((t) => chaves.includes(t))) return null;
  const saida = {};
  for (const tipo of TIPOS_DE_AVISO) {
    const v = valor[tipo];
    if (!v || typeof v !== 'object' || typeof v.ligado !== 'boolean') return null;
    if ('dias' in AVISOS_PADRAO[tipo]) {
      if (!diasOk(v.dias)) return null;
      saida[tipo] = { ligado: v.ligado, dias: v.dias };
    } else {
      saida[tipo] = { ligado: v.ligado };
    }
  }
  return saida;
}

const diaDe = (v) => {
  const d = getSafeDateOrNull(v);
  return d ? isoDoDia(diaDeBrasilia(d)) : null;
};

// O fim do contrato que vale para o aviso: o do contrato em uso, quando a
// renovação ainda não começou, senão o do último.
const fimDoContrato = (lead) => diaDe(lead?.inUseContractId ? lead.inUseContractEndsAt : lead?.currentContractEndsAt);

const plural = (n, um, varios) => (n === 1 ? um : varios);

// Os avisos de um aluno agora. `parcelaMaisAntiga` é o vencimento (AAAA-MM-DD)
// da parcela em aberto mais antiga, ou null. Devolve [{ tipo, texto }], no
// máximo um por tipo, na ordem de TIPOS_DE_AVISO, com o bloqueio na frente.
// `financeiro` é o documento da configuração do Financeiro.
export function avisosDoAluno({ lead, parcelaMaisAntiga = null, avisos, financeiro = null, hoje, agora = new Date() }) {
  const regras = avisos || avisosDe(null);
  const saida = [];
  const status = lead ? deriveLeadContractStatus(lead, agora) : null;
  const bloqueio = bloqueioDoCliente({ maisAntiga: parcelaMaisAntiga, lead, config: financeiro, hoje });
  const bloqueado = travaEm(bloqueio, 'recepcao', financeiro);
  if (bloqueado) saida.push({ tipo: 'bloqueado', texto: textoDoBloqueio(bloqueio) });

  if (status === CONTRACT_STATUS.VENCIDO && regras.vencido.ligado) {
    const fim = fimDoContrato(lead);
    const dias = fim ? diasEntre(fim, hoje) : null;
    if (dias === null || dias > regras.vencido.dias) {
      saida.push({ tipo: 'vencido', texto: fim ? `Contrato venceu em ${ddmm(fim)}` : AVISO_NOME.vencido });
    }
  }
  if (status === CONTRACT_STATUS.TRANCADO && regras.trancado.ligado) {
    saida.push({ tipo: 'trancado', texto: AVISO_NOME.trancado });
  }
  const semContrato = !status || status === CONTRACT_STATUS.CANCELADO || status === CONTRACT_STATUS.AGENDADO;
  if (semContrato && regras.semContrato.ligado) {
    const inicio = diaDe(lead?.currentContractStartsAt);
    const texto = status === CONTRACT_STATUS.AGENDADO && inicio ? `Contrato só começa em ${ddmm(inicio)}`
      : status === CONTRACT_STATUS.CANCELADO ? 'Contrato cancelado' : 'Sem contrato';
    saida.push({ tipo: 'semContrato', texto });
  }
  if (!bloqueado && diaValido(parcelaMaisAntiga) && regras.parcela.ligado) {
    const atraso = diasEntre(parcelaMaisAntiga, hoje);
    if (atraso > regras.parcela.dias) {
      saida.push({ tipo: 'parcela', texto: `Parcela vencida há ${atraso} ${plural(atraso, 'dia', 'dias')}` });
    }
  }
  return saida;
}

// A situação do contrato numa palavra, para a tela da recepção.
export function situacaoDoAluno(lead, agora = new Date()) {
  const status = lead ? deriveLeadContractStatus(lead, agora) : null;
  return status || 'sem-contrato';
}
