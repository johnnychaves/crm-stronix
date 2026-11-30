// Os níveis de meta da academia (spec 2026-11-29-niveis-de-meta, seções 1, 2
// e 3): a lista gravada em stronix_config/metas.niveis, com a Meta sempre em
// primeiro, a validação, o que pode sair ou mudar de lugar, os níveis que uma
// meta do mês usa e a situação de quem fez quanto (o nível mais alto batido, o
// próximo e quanto falta). O nível Meta é o alvo e a divisão de sempre da meta;
// os outros moram em meta.niveis[id]. Puro e sem import, porque o metas.js e o
// medir.js leem daqui.
export const NIVEL_META = 'meta';
export const MAX_NIVEIS = 5;
export const NOME_MAX = 30;
const META_PADRAO = Object.freeze({ id: NIVEL_META, nome: 'Meta' });

// A lista como está gravada, ou só a Meta: sem id repetido, sem nome vazio e
// com a Meta em primeiro, mesmo que o documento venha fora de ordem.
export function niveisDaAcademia(data) {
  const lista = Array.isArray(data?.niveis) ? data.niveis : [];
  const vistos = new Set();
  let meta = null;
  const outros = [];
  lista.forEach((n) => {
    const id = typeof n?.id === 'string' ? n.id : '';
    const nome = String(n?.nome ?? '').trim();
    if (!id || vistos.has(id)) return;
    vistos.add(id);
    if (id === NIVEL_META) meta = { id, nome: nome || META_PADRAO.nome };
    else if (nome) outros.push({ id, nome });
  });
  return [meta || { ...META_PADRAO }, ...outros].slice(0, MAX_NIVEIS);
}

const chaveDoNome = (nome) => String(nome ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

// O que impede salvar a lista, ou null.
export function problemaDosNiveis(niveis) {
  const lista = niveis || [];
  if (lista[0]?.id !== NIVEL_META) return 'A Meta precisa ser o primeiro nível.';
  if (lista.length > MAX_NIVEIS) return `A lista tem no máximo ${MAX_NIVEIS} níveis.`;
  if (lista.some((n) => !String(n.nome ?? '').trim())) return 'Dê um nome a cada nível.';
  if (lista.some((n) => String(n.nome).trim().length > NOME_MAX)) return `Use até ${NOME_MAX} caracteres no nome de cada nível.`;
  const chaves = lista.map((n) => chaveDoNome(n.nome));
  if (chaves.some((c, i) => chaves.indexOf(c) !== i)) return 'Dois níveis não podem ter o mesmo nome.';
  return null;
}

// Os níveis que aparecem em alguma meta, de qualquer mês. `docs` são os
// documentos de stronix_metas ({ metas: [...] }).
export function niveisEmUsoNasMetas(docs) {
  const usados = new Set();
  (docs || []).forEach((d) => (d?.metas || []).forEach((m) => {
    Object.entries(m?.niveis || {}).forEach(([id, n]) => { if (Number(n?.alvo) > 0) usados.add(id); });
  }));
  return usados;
}

// Os níveis que alguma regra de comissão por meta batida usa (o `null` da
// regra é a Meta, que nunca sai).
export function niveisEmUsoNasRegras(regras) {
  return new Set((regras || []).map((r) => r?.metaNivelId).filter((id) => typeof id === 'string' && id && id !== NIVEL_META));
}

// Por que o nível não sai nem muda de lugar, ou null.
export function motivoDoNivelFixo(nivel, emUso) {
  if (nivel?.id === NIVEL_META) return 'A Meta é obrigatória e fica sempre em primeiro.';
  if (emUso?.has?.(nivel?.id)) return 'Usado em alguma meta ou regra de comissão. Não sai da lista nem muda de lugar.';
  return null;
}
// Trocar os níveis das posições i e j: só entre dois níveis fora de uso, e
// nunca com a Meta, para o "mais alto" dos meses montados não mudar.
export const podeTrocar = (niveis, i, j, emUso) => i >= 0 && j >= 0 && i < (niveis || []).length && j < niveis.length
  && !motivoDoNivelFixo(niveis[i], emUso) && !motivoDoNivelFixo(niveis[j], emUso);

const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const novoIdDeNivel = () => `nivel-${Array.from({ length: 6 }, () => LETRAS[Math.floor(Math.random() * LETRAS.length)]).join('')}`;

// Os níveis que a meta usa, na ordem da academia: { id, nome, alvo, divisao }.
// A Meta sai do alvo e da divisão de sempre; o nível sem valor fica de fora.
export function niveisDaMeta(meta, niveisAcademia) {
  const lista = niveisAcademia?.length ? niveisAcademia : [META_PADRAO];
  return lista.flatMap((n) => {
    const dados = n.id === NIVEL_META ? { alvo: meta?.alvo, divisao: meta?.divisao } : meta?.niveis?.[n.id];
    const alvo = Number(dados?.alvo) || 0;
    return alvo > 0 ? [{ id: n.id, nome: n.nome, alvo, divisao: dados.divisao || [] }] : [];
  });
}

// Quem tem parte em algum dos níveis usados (niveisDaMeta), na ordem da
// divisão da Meta e depois dos outros níveis.
export function pessoasDosNiveis(niveis) {
  const ids = [];
  (niveis || []).forEach((n) => (n.divisao || []).forEach((d) => { if (Number(d?.alvo) > 0 && !ids.includes(d.userId)) ids.push(d.userId); }));
  return ids;
}

// Os níveis com a parte da pessoa como alvo; sem parte num nível, ela não o bate.
export const niveisDaPessoa = (niveis, userId) => (niveis || []).flatMap((n) => {
  const alvo = Number((n.divisao || []).find((d) => d.userId === userId)?.alvo) || 0;
  return alvo > 0 ? [{ id: n.id, nome: n.nome, alvo }] : [];
});

// A trilha de uma medida (meta ou parte da pessoa); a medida sem trilha, de
// antes dos níveis, vale só a Meta, batida com o feito no alvo.
export const trilhaDe = (x) => x?.trilha
  || [{ id: NIVEL_META, nome: META_PADRAO.nome, alvo: Number(x?.alvo) || 0, batido: Number(x?.alvo) > 0 && Number(x?.feito) >= Number(x?.alvo) }];

// Quem fez `feito` contra os níveis: a trilha (cada nível com `batido`), o mais
// alto batido, o próximo, quanto falta para ele e o caminho até ele (o último,
// quando todos foram batidos). Os níveis sobem, então os batidos são os
// primeiros.
export function situacaoDosNiveis(niveis, feito) {
  const f = Number(feito) || 0;
  const marcados = (niveis || []).map((n) => ({ ...n, batido: n.alvo > 0 && f >= n.alvo }));
  const nivelBatido = [...marcados].reverse().find((n) => n.batido) || null;
  const proximo = marcados.find((n) => !n.batido) || null;
  const ate = proximo || marcados[marcados.length - 1];
  return {
    trilha: marcados,
    nivelBatido,
    proximo,
    falta: proximo ? Math.max(0, proximo.alvo - f) : 0,
    pctProximo: ate?.alvo > 0 ? f / ate.alvo : 0,
    todosBatidos: marcados.length > 0 && !proximo,
  };
}
