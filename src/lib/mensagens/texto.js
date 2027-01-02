// O texto das mensagens automáticas: as variáveis entre colchetes e a troca
// pelos dados do aluno. Puro, só importa o catálogo (a api/ lê este arquivo).
import { VARIAVEIS, variaveisDoGatilho } from './catalogo.js';

const VAR_RE = /\[([a-z_]+)\]/g;

// As variáveis citadas no texto, sem repetir, na ordem em que aparecem.
export function variaveisDoTexto(texto) {
  const achadas = [];
  for (const m of String(texto ?? '').matchAll(VAR_RE)) if (!achadas.includes(m[1])) achadas.push(m[1]);
  return achadas;
}

// As citadas que o gatilho não tem (erro de digitação, ou de outro gatilho).
export function variaveisDesconhecidas(texto, gatilhoId) {
  const validas = new Set(variaveisDoGatilho(gatilhoId).map((x) => x.id));
  return variaveisDoTexto(texto).filter((id) => !validas.has(id));
}

const temValor = (x) => x !== null && x !== undefined && String(x).trim() !== '';

// Troca as variáveis pelos valores. A variável opcional sem valor tira a
// linha inteira em que está (o "[link_pagamento]" some enquanto a parcela não
// tem link). A obrigatória sem valor fica em `faltam`, e quem envia não manda
// a mensagem. Linhas em branco repetidas viram uma só.
export function preencher(texto, valores = {}) {
  const faltam = [];
  const linhas = [];
  for (const linha of String(texto ?? '').split('\n')) {
    const ids = variaveisDoTexto(linha);
    if (ids.some((id) => VARIAVEIS[id]?.opcional && !temValor(valores[id]))) continue;
    linhas.push(linha.replace(VAR_RE, (bruto, id) => {
      if (temValor(valores[id])) return String(valores[id]);
      if (!faltam.includes(id)) faltam.push(id);
      return bruto;
    }));
  }
  const limpo = linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { texto: limpo, faltam };
}

// Os valores de exemplo do catálogo, para a prévia sem aluno escolhido.
export const VALORES_DE_EXEMPLO = Object.freeze(Object.fromEntries(Object.values(VARIAVEIS).map((x) => [x.id, x.exemplo])));
