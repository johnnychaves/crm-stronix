// As contas da tela Clube da Gestão: a fila da recepção, os textos do Pix e a
// leitura dos campos de número. Puro, sem React.
import { dataCurta, somarDias } from '../faltosos/dias.js';
import { fmtBRL, fmtMoney } from '../format.js';
import { CENTAVOS_POR_PONTO, PIX_MAX_CENTAVOS } from './config.js';
import { RESGATE, resgateVenceu } from './pontos.js';

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const milis = (v) => v?.toMillis?.() ?? (v instanceof Date ? v.getTime() : 0);

export const quandoTexto = (dia, hojeDia) => {
  if (dia === hojeDia) return 'hoje';
  return dia === somarDias(hojeDia, -1) ? 'ontem' : dataCurta(dia, hojeDia);
};

// Os códigos que esperam a retirada, do mais novo para o mais antigo: quem está
// no balcão acabou de trocar. O vencido fica de fora mesmo antes de a tarefa da
// manhã devolver os pontos.
export const paraEntregar = (resgates, hojeDia) => (resgates || [])
  .filter((r) => r.status === RESGATE.ABERTO && !resgateVenceu(r, hojeDia))
  .sort((a, b) => (a.dia === b.dia ? milis(b.criadoEm) - milis(a.criadoEm) : a.dia < b.dia ? 1 : -1));

// A busca aceita o código, um pedaço do nome ou do prêmio.
export function buscarResgates(resgates, texto) {
  const q = semAcento(texto);
  if (!q) return resgates || [];
  return (resgates || []).filter((r) => String(r.codigo).startsWith(q) || semAcento(r.nome).includes(q) || semAcento(r.premioNome).includes(q));
}

// "R$ 50", e com centavos só quando eles existem.
export const reais = (centavos) => (Number(centavos) % 100 ? fmtBRL : fmtMoney)((Number(centavos) || 0) / 100);
export const valorDosPontos = (pontos) => reais((Number(pontos) || 0) * CENTAVOS_POR_PONTO);
export const milhar = (n) => Number(n || 0).toLocaleString('pt-BR');

// O Pix a pagar, com o liberado antes e, depois, o que libera primeiro.
export const pixEmOrdem = (pix) => [...(pix || [])].sort((a, b) => String(a.liberaEm).localeCompare(String(b.liberaEm)) || String(a.leadNome).localeCompare(String(b.leadNome), 'pt-BR'));
export const pixLiberado = (p, hojeDia) => Boolean(p?.liberaEm) && p.liberaEm <= hojeDia;
export const linhaDoPix = (p, hojeDia) => {
  if (!pixLiberado(p, hojeDia)) return `Libera em ${dataCurta(p.liberaEm, hojeDia)}`;
  return p.liberaEm === hojeDia ? 'Pode pagar hoje' : `Pode pagar desde ${quandoTexto(p.liberaEm, hojeDia)}`;
};
export const motivoDoPix = (p) => `${p.amigoNome || 'O amigo'} fechou ${p.modalidadeNome ? `${p.modalidadeNome}, plano` : 'o plano'} de ${p.meses || 12} meses`;
// O amigo entra pelo primeiro nome, e quem recebe já sabe de quem se trata.
export const pedidoDaChave = (p, nome) => `Oi${nome ? `, ${nome}` : ''}! Você indicou ${String(p.amigoNome || 'um amigo').split(/\s+/)[0]}, e o plano foi fechado. O seu Pix de ${reais(p.valorCentavos)} já está liberado. Pode me mandar a sua chave Pix?`;

// Os campos de número. null é texto que não serve.
export const lerInteiro = (texto, [min, max]) => {
  const t = String(texto ?? '').trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};
export const lerPix = (texto) => {
  const t = String(texto ?? '').trim();
  if (!/^\d{1,4}(,\d{1,2})?$/.test(t)) return null;
  const centavos = Math.round(Number(t.replace(',', '.')) * 100);
  return centavos > 0 && centavos <= PIX_MAX_CENTAVOS ? centavos : null;
};
export const pixParaCampo = (centavos) => (centavos % 100 ? (centavos / 100).toFixed(2).replace('.', ',') : String(centavos / 100));
