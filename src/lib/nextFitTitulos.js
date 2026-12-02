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
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  // Ida e volta pelo calendário: 31/02 vira 03/03 e é recusada.
  return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1])).toISOString().slice(0, 10) === iso ? iso : null;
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
    // Base do id do título (com o contador de chavesComOcorrencia e o SHA-1 no
    // script). Sem o Valor: a Next Fit pode reexportar a parcela com juros.
    chave: [row['Cliente'], row['Descrição'], row['Data de emissão'], row['Data de vencimento']]
      .map((v) => String(v ?? '')).join('|'),
  };
}

// A chave de cada linha com o número da ocorrência dela no arquivo ("#1",
// "#2"...): duas parcelas iguais viram dois títulos, e rodar de novo com o
// mesmo export dá os mesmos ids.
export function chavesComOcorrencia(linhas) {
  const vistas = new Map();
  return (linhas || []).map((l) => {
    const n = (vistas.get(l.chave) ?? 0) + 1;
    vistas.set(l.chave, n);
    return `${l.chave}#${n}`;
  });
}

// Por que a linha não entra, ou null.
export function motivoFora(l) {
  if (l.situacao === 'Em andamento') return 'Em andamento (recorrência na Next Fit)';
  if (l.situacao !== 'Aberto') return `Situação ${l.situacao || 'vazia'}`;
  if (/no\s*limit/i.test(l.descricao)) return 'No Limit (recorrência na Next Fit)';
  if (!Number.isInteger(l.valorCentavos) || l.valorCentavos <= 0) return 'Valor inválido';
  if (!l.vencimento) return 'Vencimento inválido';
  // Sem descrição a linha não acha plano e viraria avulsa, que exige descrição.
  if (!l.descricao) return 'Sem descrição';
  return null;
}

// Por dia de calendário: o fim do contrato é a meia-noite do último dia, e a
// parcela emitida nesse dia ainda é dele.
const diaDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const contem = (k, iso) => {
  if (!(k.startsAt instanceof Date) || !(k.endsAt instanceof Date) || !iso) return false;
  return iso >= diaDe(k.startsAt) && iso <= diaDe(k.endsAt);
};

// O contrato do cliente onde a parcela cai, ou null (avulsa). `contratos` são
// os do lead, com startsAt e endsAt como Date. Vale só o único contrato do
// plano, não cancelado, cuja vigência contém a emissão: a parcela de 2025 não
// cai no contrato de 2026, mesmo que ele seja o único.
export function contratoDaLinha(l, contratos, planMap) {
  const planId = planMap?.[normalizeName(l.descricao)];
  if (!planId || planId === PLAN_SKIP || planId === PLAN_AS_TEXT) return null;
  const naVigencia = (contratos || [])
    .filter((k) => k.planId === planId && k.status !== 'cancelado' && contem(k, l.emissao));
  return naVigencia.length === 1 ? naVigencia[0] : null;
}

export const rotuloNextFit = (iso) => `Next Fit, venc. ${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// O título sem o criadoEm, que o script põe com a hora do servidor.
export function tituloDaLinha({ linha, leadId, contratoId, ordem, tenantId, donoAuthUid = null }) {
  return {
    tenantId,
    leadId,
    contratoId: contratoId || null,
    rotulo: contratoId ? rotuloNextFit(linha.vencimento) : 'Avulsa',
    ordem: contratoId ? ordem : 1,
    valorCentavos: linha.valorCentavos,
    vencimento: linha.vencimento,
    status: 'aberto',
    donoAuthUid,
    criadoPorId: null,
    criadoPorNome: 'Importação Next Fit',
    descricao: linha.descricao.slice(0, 80),
    origem: 'nextfit',
  };
}

// A `ordem` de cada entrada ({ id, contratoId, linha }) por id: no contrato,
// pela data de vencimento, depois da maior ordem que o contrato já tem
// (`maiorOrdem`, Map contratoId -> número); avulsa é sempre 1.
export function ordensNoContrato(entradas, maiorOrdem = new Map()) {
  const proxima = new Map(maiorOrdem);
  const ordens = new Map();
  const porVencimento = [...(entradas || [])].sort((a, b) => a.linha.vencimento.localeCompare(b.linha.vencimento));
  for (const e of porVencimento) {
    if (!e.contratoId) { ordens.set(e.id, 1); continue; }
    const n = (proxima.get(e.contratoId) ?? 0) + 1;
    proxima.set(e.contratoId, n);
    ordens.set(e.id, n);
  }
  return ordens;
}

export const notaDoCasamento = (kind) => (kind === 'phone' ? ' (casado pelo telefone, conferir)' : '');
