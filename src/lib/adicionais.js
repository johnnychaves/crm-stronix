// Adicional de modalidade: o gestor cadastra (stronix_config/general.adicionais),
// o plano diz quais aceita e o contrato guarda a cópia em `adicionais`. Valores
// em reais, como o `value` do plano. Puro e sem pacote: só importa ./planos.js.
import { planModalityIds } from './planos.js';

const cents = (x) => Math.round(x * 100) / 100;
const fold = (s) => String(s || '').trim().normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
const str = (v) => (typeof v === 'string' ? v.trim() : '');

// Aceita número ou texto com vírgula; vazio e lixo dão null.
function money(v) {
  if (typeof v === 'string') {
    if (!v.trim()) return null;
    v = Number(v.replace(',', '.'));
  }
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

const brl = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');

export function normalizeAdicionais(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const a of raw) {
    const id = str(a?.id);
    const name = str(a?.name);
    const modalidadeId = str(a?.modalidadeId);
    const valorMensal = money(a?.valorMensal);
    if (!id || !name || !modalidadeId || valorMensal === null || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name, modalidadeId, valorMensal, ativo: a.ativo !== false });
  }
  return out;
}

// A cópia que o contrato guarda. `meses` é a duração do plano na venda.
export function adicionalLinha({ adicional, meses, valorMensal }) {
  const tabela = adicional.valorMensal;
  const valor = money(valorMensal) ?? tabela;
  return {
    id: adicional.id,
    nome: adicional.name,
    modalidadeId: adicional.modalidadeId,
    valorMensalTabela: tabela,
    valorMensal: valor,
    meses,
    totalTabela: cents(tabela * meses),
    total: cents(valor * meses)
  };
}

export function somaAdicionais(linhas) {
  const l = Array.isArray(linhas) ? linhas : [];
  return {
    total: cents(l.reduce((s, x) => s + x.total, 0)),
    totalTabela: cents(l.reduce((s, x) => s + (x.totalTabela ?? 0), 0))
  };
}

export function adicionaisOferecidos({ plano, catalogo }) {
  const aceitos = new Set(Array.isArray(plano?.adicionaisAceitos) ? plano.adicionaisAceitos : []);
  const tem = new Set(planModalityIds(plano));
  return (catalogo || []).filter((a) => a.ativo !== false && aceitos.has(a.id) && !tem.has(a.modalidadeId));
}

// Os adicionais que o plano aceita mas já traz de fábrica (a modalidade está no plano):
// a venda diz que já estão incluídos e não os oferece.
export function adicionaisJaIncluidos({ plano, catalogo }) {
  const aceitos = new Set(Array.isArray(plano?.adicionaisAceitos) ? plano.adicionaisAceitos : []);
  const tem = new Set(planModalityIds(plano));
  return (catalogo || []).filter((a) => a.ativo !== false && aceitos.has(a.id) && tem.has(a.modalidadeId));
}

export function adicionaisDoContrato(contrato) {
  const l = contrato?.adicionais;
  return Array.isArray(l) ? l.filter((x) => x && typeof x.total === 'number' && Number.isFinite(x.total)) : [];
}

export const adicionalTexto = (l) => `${l.nome}, ${brl(l.valorMensal)} por mês`;

export const adicionaisFrase = (linhas) =>
  (Array.isArray(linhas) ? linhas : []).map((l) => `Inclui o adicional ${l.nome} (${brl(l.valorMensal)} por mês).`).join(' ');

export function adicionalProblem(draft, lista) {
  const name = str(draft?.name);
  if (!name) return 'Dê um nome ao adicional.';
  if ((lista || []).some((a) => a.id !== draft.id && fold(a.name) === fold(name))) {
    return 'Já existe um adicional com esse nome.';
  }
  if (!draft?.modalidadeId) return 'Escolha a modalidade.';
  const v = money(draft?.valorMensal);
  if (v === null || v < 0.01 || v > 99999 || cents(v) !== v) return 'Informe o valor por mês.';
  return null;
}

const novoId = () => `adicional-${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

// A lista nova depois de salvar: troca pelo id (mantendo a ordem) ou acrescenta.
export function saveAdicional(lista, draft) {
  const clean = {
    id: str(draft.id) || novoId(),
    name: draft.name,
    modalidadeId: draft.modalidadeId,
    valorMensal: draft.valorMensal,
    ativo: draft.ativo !== false
  };
  const base = Array.isArray(lista) ? lista : [];
  const i = base.findIndex((a) => a.id === clean.id);
  const next = i === -1 ? [...base, clean] : base.map((a, j) => (j === i ? clean : a));
  return normalizeAdicionais(next);
}
