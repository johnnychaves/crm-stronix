// Importação das parcelas em aberto da Next Fit (Financeiro B, spec
// 2026-12-01-financeiro-b-antigos-e-corrigir, Parte 2). Regra pura, sem
// Firestore e sem leitura de arquivo: o scripts/import-titulos-next-fit.js lê
// o export "Contas a receber" e o banco e chama estas funções.
import { normalizeName, PLAN_AS_TEXT } from './clientImport.js';
import { PLAN_SKIP } from './nextFitSync.js';
import { zapMatchKey } from '../../api/_zapPhone.js';

export const COLUNAS_CONTAS_RECEBER = Object.freeze([
  'Cliente', 'Descrição', 'Data de emissão', 'Data de vencimento', 'DDD', 'Telefone', 'Valor', 'Situação',
]);

export const faltamColunas = (cabecalho) => COLUNAS_CONTAS_RECEBER.filter((c) => !(cabecalho || []).includes(c));

export function isoDeData(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(texto ?? '').trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

export function lerLinha(row) {
  const valor = Number(row['Valor']);
  return {
    cliente: String(row['Cliente'] ?? '').trim(),
    descricao: String(row['Descrição'] ?? '').trim(),
    emissao: isoDeData(row['Data de emissão']),
    vencimento: isoDeData(row['Data de vencimento']),
    valorCentavos: Number.isFinite(valor) ? Math.round(valor * 100) : NaN,
    situacao: String(row['Situação'] ?? '').trim(),
    nameLower: normalizeName(row['Cliente']),
    phoneKey: zapMatchKey(`${row['DDD'] ?? ''}${row['Telefone'] ?? ''}`),
    // A chave da linha vira o id do título (com o SHA-1 no script): rodar de novo não duplica.
    chave: [row['Cliente'], row['Descrição'], row['Data de emissão'], row['Data de vencimento'], row['Valor']]
      .map((v) => String(v ?? '')).join('|'),
  };
}

// Por que a linha não entra, ou null.
export function motivoFora(l) {
  if (l.situacao === 'Em andamento') return 'Em andamento (recorrência na Next Fit)';
  if (l.situacao !== 'Aberto') return `Situação ${l.situacao || 'vazia'}`;
  if (/no\s*limit/i.test(l.descricao)) return 'No Limit (recorrência na Next Fit)';
  if (!Number.isInteger(l.valorCentavos) || l.valorCentavos <= 0) return 'Valor inválido';
  if (!l.vencimento) return 'Vencimento inválido';
  return null;
}

const contem = (k, iso) => {
  if (!(k.startsAt instanceof Date) || !(k.endsAt instanceof Date) || !iso) return false;
  const t = new Date(`${iso}T12:00:00`).getTime();
  return t >= k.startsAt.getTime() && t <= k.endsAt.getTime();
};

// O contrato do cliente onde a parcela cai, ou null (avulsa). `contratos` são
// os do lead, com startsAt e endsAt como Date.
export function contratoDaLinha(l, contratos, planMap) {
  const planId = planMap?.[normalizeName(l.descricao)];
  if (!planId || planId === PLAN_SKIP || planId === PLAN_AS_TEXT) return null;
  const candidatos = (contratos || []).filter((k) => k.planId === planId && k.status !== 'cancelado');
  if (candidatos.length === 1) return candidatos[0];
  const naVigencia = candidatos.filter((k) => contem(k, l.emissao));
  return naVigencia.length === 1 ? naVigencia[0] : null;
}

export const rotuloNextFit = (iso) => `Next Fit, venc. ${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// O título sem o criadoEm, que o script põe com a hora do servidor.
export function tituloDaLinha({ linha, leadId, contratoId, ordem, tenantId }) {
  return {
    tenantId,
    leadId,
    contratoId: contratoId || null,
    rotulo: contratoId ? rotuloNextFit(linha.vencimento) : 'Avulsa',
    ordem: contratoId ? ordem : 1,
    valorCentavos: linha.valorCentavos,
    vencimento: linha.vencimento,
    status: 'aberto',
    criadoPorId: null,
    criadoPorNome: 'Importação Next Fit',
    descricao: linha.descricao.slice(0, 80),
    origem: 'nextfit',
  };
}
