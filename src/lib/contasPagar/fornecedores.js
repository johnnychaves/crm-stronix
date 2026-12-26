// Para quem a academia paga (stronix_fornecedores, só na Gestão). O fornecedor
// nasce só com o nome, na própria gaveta da conta; o resto se completa depois.
// Puro, sem import do Firestore.
import { LIMITES_DA_CONTA } from './contas.js';

const limpo = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
export const chaveDoNome = (nome) => limpo(nome, 200).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const porNome = (a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR');
export const ordenarFornecedores = (lista) => [...(lista || [])].sort((a, b) => Number(b.ativo !== false) - Number(a.ativo !== false) || porNome(a, b));

export const SUGESTOES = 5;
export function sugerirFornecedores(lista, texto) {
  const chave = chaveDoNome(texto);
  return (lista || []).filter((f) => f.ativo !== false && chaveDoNome(f.nome).includes(chave)).sort(porNome).slice(0, SUGESTOES);
}

// O fornecedor do que está escrito: o escolhido na lista ou o de mesmo nome.
export function acharFornecedor(lista, { fornecedorId, fornecedorNome }) {
  const chave = chaveDoNome(fornecedorNome);
  if (!chave) return null;
  return (lista || []).find((f) => f.id === fornecedorId) || (lista || []).find((f) => chaveDoNome(f.nome) === chave) || null;
}

// O que o fornecedor escolhido preenche: a categoria e o Pix, só onde está vazio.
export const aoEscolher = (f, r) => ({
  fornecedorId: f.id, fornecedorNome: f.nome, categoriaId: r.categoriaId || f.categoriaId || '', pix: r.pix || f.pix || '',
});

export const fornecedorVazio = () => ({ nome: '', documento: '', contato: '', pix: '', categoriaId: '' });
export const rascunhoDoFornecedor = (f) => ({
  nome: f.nome || '', documento: f.documento || '', contato: f.contato || '', pix: f.pix || '', categoriaId: f.categoriaId || '',
});
export function problemaDoFornecedor(r, lista = [], id = null) {
  const chave = chaveDoNome(r.nome);
  if (!chave) return 'Diga o nome.';
  return lista.some((f) => f.id !== id && chaveDoNome(f.nome) === chave) ? 'Já existe um fornecedor com esse nome.' : '';
}
export const camposDoFornecedor = (r) => ({
  nome: limpo(r.nome, LIMITES_DA_CONTA.fornecedor),
  documento: limpo(r.documento, LIMITES_DA_CONTA.documento) || null,
  contato: limpo(r.contato, LIMITES_DA_CONTA.contato) || null,
  pix: limpo(r.pix, LIMITES_DA_CONTA.pix) || null,
  categoriaId: r.categoriaId || null,
});
