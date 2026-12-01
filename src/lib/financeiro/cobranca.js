// src/lib/financeiro/cobranca.js
// As contas do Financeiro da academia (spec
// docs/superpowers/specs/2026-12-01-financeiro-contas-a-receber-design.md): a
// fila de cobrança, a frase e a mensagem do Conversar, o A receber por dia, o
// caixa do dia, a renegociação, a validação das três janelas e os textos da
// linha do tempo. Valores em centavos inteiros, datas em texto AAAA-MM-DD do
// dia de Brasília. Puro: só importa ./titulos.js e ../format.js, que não
// importam pacote (o cobranca.test.js confere).
import { fmtBRL } from '../format.js';
import { diasDeAtraso, FORMAS, gerarParcelas, STATUS_TITULO } from './titulos.js';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const brl = (centavos) => fmtBRL((Number(centavos) || 0) / 100);
const ddmm = (iso) => (ISO_RE.test(iso || '') ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const motivoLimpo = (m) => String(m || '').trim().replace(/\.+$/, '');

export const somaDosTitulos = (lista) => (lista || []).reduce((s, t) => s + (Number(t?.valorCentavos) || 0), 0);
