// Os prêmios do Clube de recompensas. Os prontos moram aqui, com o que a
// recepção da STRONIX vende (Johnny, 23/12/2026), e a academia muda, tira ou
// põe outros. O documento de stronix_clube_premios vence o pronto de mesmo id;
// excluir um pronto grava só `excluido: true`. Assim nada precisa ser semeado,
// e a tela e o servidor leem a mesma lista.
//
// Puro e sem import: a api/ lê.

// Os desenhos que o app sabe fazer. O `presente` serve para qualquer coisa.
export const DESENHOS = Object.freeze([
  ['agua', 'Água'], ['isotonico', 'Isotônico'], ['energetico', 'Energético'], ['barrinha', 'Barrinha'],
  ['garrafinha', 'Garrafinha'], ['camiseta', 'Camiseta'], ['whey', 'Whey protein'], ['scoop', 'Scoop'],
  ['avaliacao', 'Avaliação'], ['aula', 'Aula'], ['desconto', 'Desconto'], ['presente', 'Presente'],
].map(([id, nome]) => Object.freeze({ id, nome })));
const DESENHO_IDS = new Set(DESENHOS.map((d) => d.id));

export const NOME_MAX = 40;
export const SUB_MAX = 60;
export const RETIRAR_MAX = 120;
export const PREMIO_PONTOS_MAX = 100_000;
export const ESTOQUE_MAX = 9_999;

const NA_HORA = 'Mostre o código na recepção e leve na hora.';
const MARCAR = 'Mostre o código na recepção para marcar o horário.';
const pronto = (id, nome, sub, pontos, desenho, retirar, ativo = true) => ({ id: `pronto-${id}`, nome, sub, pontos, desenho, retirar, ativo });

export const PREMIOS_PRONTOS = Object.freeze([
  pronto('agua-sem-gas', 'Água sem gás', 'Garrafa de 500 ml', 50, 'agua', NA_HORA),
  pronto('agua-com-gas', 'Água com gás', 'Garrafa de 500 ml', 50, 'agua', NA_HORA),
  pronto('barrinha', 'Barrinha de cereal', 'Escolha o sabor na hora', 70, 'barrinha', NA_HORA),
  pronto('isotonico', 'Isotônico', 'Escolha o sabor na hora', 80, 'isotonico', NA_HORA),
  pronto('energetico', 'Energético', 'Uma lata', 100, 'energetico', NA_HORA),
  pronto('avaliacao', 'Avaliação física', 'Completa, com o seu professor', 200, 'avaliacao', MARCAR),
  pronto('aula-para-dois', 'Aula para dois', 'Pilates ou Funcional, com um amigo', 250, 'aula', MARCAR),
  pronto('garrafinha', 'Garrafinha da academia', 'Para levar no treino', 300, 'garrafinha', NA_HORA),
  pronto('camiseta', 'Camiseta da academia', 'Escolha o tamanho na hora', 400, 'camiseta', 'Mostre o código na recepção e escolha o tamanho.'),
  pronto('desconto-50', 'R$ 50 na mensalidade', 'Sai na próxima parcela', 500, 'desconto', 'A recepção tira o valor da sua próxima parcela.'),
  // O Johnny disse que "daria para colocar" estes três: ficam na lista, fora do
  // app, até ele ligar.
  pronto('scoop-pre-treino', 'Scoop de pré-treino', 'Uma dose, na hora do treino', 50, 'scoop', NA_HORA, false),
  pronto('scoop-whey', 'Scoop de whey', 'Uma dose, depois do treino', 80, 'scoop', NA_HORA, false),
  pronto('whey', 'Whey protein', 'Um pote', 1500, 'whey', NA_HORA, false),
].map((p, i) => Object.freeze({ ...p, estoque: null, ordem: i })));
const PRONTO_POR_ID = new Map(PREMIOS_PRONTOS.map((p) => [p.id, p]));
export const ehPronto = (id) => PRONTO_POR_ID.has(id);

const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const inteiroEntre = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Um prêmio lido do banco, com o pronto por baixo. null quando foi excluído ou
// quando falta o que o app precisa para mostrar.
function premioLido(id, doc) {
  if (doc?.excluido === true) return null;
  const p = { ...(PRONTO_POR_ID.get(id) || {}), ...(doc || {}) };
  const nome = texto(p.nome, NOME_MAX);
  if (!nome || !inteiroEntre(p.pontos, 1, PREMIO_PONTOS_MAX)) return null;
  return {
    id,
    nome,
    sub: texto(p.sub, SUB_MAX),
    pontos: p.pontos,
    desenho: DESENHO_IDS.has(p.desenho) ? p.desenho : 'presente',
    retirar: texto(p.retirar, RETIRAR_MAX) || NA_HORA,
    estoque: inteiroEntre(p.estoque, 0, ESTOQUE_MAX) ? p.estoque : null,
    ativo: p.ativo === true,
    ordem: Number.isFinite(p.ordem) ? p.ordem : PREMIOS_PRONTOS.length,
  };
}

// Todos os prêmios da academia, do mais barato para o mais caro.
export function premiosDe(docs) {
  const porId = new Map((docs || []).map((d) => [d.id, d]));
  const ids = [...PREMIOS_PRONTOS.map((p) => p.id), ...[...porId.keys()].filter((id) => !ehPronto(id))];
  return ids.map((id) => premioLido(id, porId.get(id))).filter(Boolean)
    .sort((a, b) => a.pontos - b.pontos || a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
}

export const premioPorId = (id, doc) => premioLido(id, doc);
export const temNoEstoque = (p) => p?.estoque == null || p.estoque > 0;
// O que o aluno vê: ligado e com estoque.
export const premiosDoApp = (premios) => (premios || []).filter((p) => p.ativo && temNoEstoque(p));

export const estoqueTexto = (p) => {
  if (p?.estoque == null) return 'Sem limite';
  return p.estoque === 0 ? 'Acabou' : `${p.estoque} em estoque`;
};

// ---- O formulário da tela ----

export const RASCUNHO_NOVO = Object.freeze({ nome: '', sub: '', pontos: '', estoque: '', desenho: 'presente', retirar: NA_HORA, ativo: true });

export const rascunhoDe = (p) => ({
  nome: p.nome, sub: p.sub, pontos: String(p.pontos), estoque: p.estoque == null ? '' : String(p.estoque), desenho: p.desenho, retirar: p.retirar, ativo: p.ativo,
});

const lerNumero = (v) => (/^\d{1,6}$/.test(String(v ?? '').trim()) ? Number(v) : null);

// O primeiro problema do rascunho ({ campo, texto }) ou null.
export function problemaDoPremio(r, outros = []) {
  const nome = String(r?.nome ?? '').trim();
  if (!nome) return { campo: 'nome', texto: 'Dê um nome ao prêmio.' };
  if (nome.length > NOME_MAX) return { campo: 'nome', texto: `Use até ${NOME_MAX} letras no nome.` };
  if (outros.some((p) => p.nome.toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR'))) return { campo: 'nome', texto: 'Já existe um prêmio com esse nome.' };
  if (String(r?.sub ?? '').trim().length > SUB_MAX) return { campo: 'sub', texto: `Use até ${SUB_MAX} letras na descrição.` };
  const pontos = lerNumero(r?.pontos);
  if (!inteiroEntre(pontos, 1, PREMIO_PONTOS_MAX)) return { campo: 'pontos', texto: 'Diga quantos pontos ele custa.' };
  if (String(r?.estoque ?? '').trim() !== '' && !inteiroEntre(lerNumero(r.estoque), 0, ESTOQUE_MAX)) return { campo: 'estoque', texto: `O estoque vai de 0 a ${ESTOQUE_MAX}. Deixe vazio para não ter limite.` };
  if (!DESENHO_IDS.has(r?.desenho)) return { campo: 'desenho', texto: 'Escolha um desenho.' };
  if (!String(r?.retirar ?? '').trim()) return { campo: 'retirar', texto: 'Diga como o aluno retira o prêmio.' };
  if (String(r.retirar).trim().length > RETIRAR_MAX) return { campo: 'retirar', texto: `Use até ${RETIRAR_MAX} letras em como retirar.` };
  return null;
}

// O que se grava. Com `antes`, só o que mudou, e o estoque só quando a pessoa
// mexeu nele: ele anda no servidor a cada troca, e regravar o número da tela
// devolveria o que já saiu.
export function camposDoPremio(r, antes = null) {
  const estoque = String(r.estoque ?? '').trim();
  const tudo = {
    nome: String(r.nome).trim(),
    sub: String(r.sub ?? '').trim(),
    pontos: Number(r.pontos),
    estoque: estoque === '' ? null : Number(estoque),
    desenho: r.desenho,
    retirar: String(r.retirar).trim(),
    ativo: Boolean(r.ativo),
  };
  if (!antes) return tudo;
  return Object.fromEntries(Object.entries(tudo).filter(([k, v]) => v !== antes[k]));
}
