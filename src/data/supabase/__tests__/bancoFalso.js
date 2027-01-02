// Um banco da Gestão de mentira, em memória, que entende o acoes.ler, o
// acoes.agregar e o acoes.lote o bastante para testar o tradutor.
let relogio = 0;
const agora = () => {
  relogio += 1;
  return `2026-12-13T12:00:00.${String(relogio).padStart(9, '0')}Z`;
};

const pai = (caminho) => caminho.split('/').slice(0, -1).join('/');
const pegar = (o, campo) => campo.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

function compara(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function passa(doc, id, f) {
  const v = f.campo === '__name__' ? id : pegar(doc, f.campo);
  switch (f.op) {
    case '==': return f.valor === null ? v == null : JSON.stringify(v) === JSON.stringify(f.valor);
    case '<': return v != null && typeof v === typeof f.valor && v < f.valor;
    case '<=': return v != null && typeof v === typeof f.valor && v <= f.valor;
    case '>': return v != null && typeof v === typeof f.valor && v > f.valor;
    case '>=': return v != null && typeof v === typeof f.valor && v >= f.valor;
    case 'in': return f.valor.some((x) => JSON.stringify(x) === JSON.stringify(v));
    case 'array-contains': return Array.isArray(v) && v.includes(f.valor);
    case 'array-contains-any': return Array.isArray(v) && v.some((x) => f.valor.includes(x));
    default: throw new Error('consulta-invalida');
  }
}

function aplica(valor, atual) {
  if (valor && typeof valor === 'object' && !Array.isArray(valor) && valor.__op) {
    if (valor.__op === 'agora') return agora();
    if (valor.__op === 'somar') return (typeof atual === 'number' ? atual : 0) + valor.n;
    if (valor.__op === 'incluir') return [...(Array.isArray(atual) ? atual : []), ...valor.itens.filter((x) => !(atual ?? []).includes(x))];
    if (valor.__op === 'tirar') return (Array.isArray(atual) ? atual : []).filter((x) => !valor.itens.includes(x));
  }
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const out = {};
    for (const [k, v] of Object.entries(valor)) {
      if (v && v.__op === 'apagar') continue;
      out[k] = aplica(v, atual?.[k]);
    }
    return out;
  }
  return valor;
}

export function bancoFalso({ recusar = () => false } = {}) {
  const docs = new Map();
  const chamadas = [];
  const assinaturas = new Set();
  const avisar = () => { for (const a of assinaturas) a.cb.mudou(); };

  const ler = (p) => {
    const d = docs.get(p.caminho);
    if (d) return [{ id: p.caminho.split('/').pop(), versao: d.versao, dados: d.dados }];
    let lista = [...docs.entries()].filter(([c]) => pai(c) === p.caminho)
      .map(([c, x]) => ({ id: c.split('/').pop(), versao: x.versao, dados: x.dados }));
    for (const f of p.filtros ?? []) lista = lista.filter((x) => passa(x.dados, x.id, f));
    for (const o of p.ordem ?? []) lista = lista.filter((x) => pegar(x.dados, o.campo) != null);
    const ordem = p.ordem ?? [];
    const dir = ordem.length ? ordem[ordem.length - 1].dir : 'asc';
    lista.sort((a, b) => {
      for (const o of ordem) {
        const c = compara(pegar(a.dados, o.campo), pegar(b.dados, o.campo)) * (o.dir === 'desc' ? -1 : 1);
        if (c) return c;
      }
      return compara(a.id, b.id) * (dir === 'desc' ? -1 : 1);
    });
    if (p.depois) {
      const i = lista.findIndex((x) => x.id === p.depois.id);
      lista = lista.slice(i + 1);
    }
    if (p.limite != null) lista = lista.slice(0, p.limite);
    return lista;
  };

  return {
    docs,
    chamadas,
    assinaturas,
    // Grava por fora (como outra pessoa) e avisa o tempo real.
    porFora(caminho, dados) {
      docs.set(caminho, { dados, versao: agora() });
      avisar(caminho);
    },
    async rpc(nome, p) {
      chamadas.push({ nome, p: structuredClone(p) });
      if (recusar(nome, p)) throw new Error('sem-permissao');
      if (nome === 'ler') return { docs: ler(p) };
      if (nome === 'agregar') {
        const lista = ler({ caminho: p.caminho, filtros: p.filtros });
        const out = {};
        for (const [k, c] of Object.entries(p.campos)) {
          out[k] = c.op === 'count' ? lista.length
            : lista.reduce((s, x) => s + (typeof pegar(x.dados, c.campo) === 'number' ? pegar(x.dados, c.campo) : 0), 0);
        }
        return out;
      }
      if (nome === 'lote') {
        const copia = new Map(docs);
        for (const op of p) {
          const atual = copia.get(op.caminho);
          if (op.quando) {
            if (op.quando.existe !== !!atual) throw new Error('mudou');
            if ('versao' in op.quando && op.quando.versao !== atual?.versao) throw new Error('mudou');
          }
          if (op.tipo === 'conferir') continue;
          if (op.tipo === 'create' && atual) throw new Error('ja-existe');
          if (op.tipo === 'update' && !atual) throw new Error('nao-existe');
          if (op.tipo === 'delete') { copia.delete(op.caminho); continue; }
          let dados;
          if (op.tipo === 'update') {
            dados = structuredClone(atual.dados);
            for (const { c, v } of op.campos) {
              let alvo = dados;
              for (const k of c.slice(0, -1)) alvo = alvo[k] ??= {};
              const k = c[c.length - 1];
              if (v && v.__op === 'apagar') delete alvo[k];
              else alvo[k] = aplica(v, alvo[k]);
            }
          } else {
            dados = op.merge ? aplica(op.dados, atual?.dados) : aplica(op.dados, undefined);
            if (op.merge && atual) dados = { ...atual.dados, ...dados };
          }
          copia.set(op.caminho, { dados, versao: agora() });
        }
        docs.clear();
        for (const [k, v] of copia) docs.set(k, v);
        for (const op of p) avisar(op.caminho);
        return { versao: agora(), docs: [] };
      }
      throw new Error('caminho-desconhecido');
    },
    assinar({ tabela, academia }, cb) {
      const a = { tabela, academia, cb };
      assinaturas.add(a);
      return () => assinaturas.delete(a);
    },
  };
}
