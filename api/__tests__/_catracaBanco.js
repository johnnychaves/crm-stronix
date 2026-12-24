// Banco em memória que imita o firebase-admin no que a api da catraca usa.
// Como o SDK de servidor: snap.exists é propriedade (e não função), a transação
// só lê antes de gravar, o batch aceita até 500 operações e campo undefined
// numa gravação é recusado (o adminDb do projeto não liga
// ignoreUndefinedProperties). FieldValue.delete() vale no set com merge e no
// update, e é recusado no set sem merge. O where aceita ==, in, array-contains, <, <=, > e >=,
// com campo pontilhado ('risco.nivel'); a comparação de ordem casa só valores
// do mesmo tipo, como no Firestore. doc() sem id dá um id novo. O que NÃO
// imita: update com caminho pontilhado, contenção e repetição da transação.
const HORA = Object.freeze({ horaDoServidor: true });
const DELETAR = Object.freeze({ apagarCampo: true });
const incremento = (n) => Object.freeze({ incremento: n });
const sentinela = (v) => v === HORA || v === DELETAR || (v && typeof v === 'object' && Object.keys(v).length === 1 && 'incremento' in v);
const mapaComum = (v) => v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !sentinela(v);

function resolver(valor, anterior) {
  if (valor === DELETAR) throw new Error('FieldValue.delete() só vale em set com merge ou em update');
  if (valor === HORA) return new Date();
  if (sentinela(valor)) return (Number(anterior) || 0) + valor.incremento;
  if (mapaComum(valor)) return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, resolver(v, anterior?.[k])]));
  return valor;
}

// Mescla mapas em profundidade, como o set com merge.
function mesclar(anterior, novo) {
  const saida = { ...(anterior || {}) };
  for (const [k, v] of Object.entries(novo)) {
    if (v === DELETAR) delete saida[k];
    else saida[k] = mapaComum(v) ? mesclar(mapaComum(saida[k]) ? saida[k] : {}, v) : resolver(v, saida[k]);
  }
  return saida;
}

function recusarUndefined(valor, onde = 'documento') {
  if (valor === undefined) throw new Error(`campo undefined em ${onde}`);
  if (mapaComum(valor)) for (const [k, v] of Object.entries(valor)) recusarUndefined(v, `${onde}.${k}`);
  if (Array.isArray(valor)) valor.forEach((v, i) => recusarUndefined(v, `${onde}[${i}]`));
}

// O update troca cada campo inteiro: um mapa novo não se junta com o de antes.
function trocar(anterior, novo) {
  const saida = { ...anterior };
  for (const [k, v] of Object.entries(novo)) {
    if (v === DELETAR) delete saida[k];
    else saida[k] = resolver(v, saida[k]);
  }
  return saida;
}

export function criarBanco() {
  const docs = new Map();
  let proximoId = 0;
  const gravacoes = [];
  // Transações abertas agora e o máximo visto, para conferir a concorrência.
  const transacoes = { abertas: 0, maximo: 0 };
  const depoisDaLeitura = new Map();
  const chave = (partes) => partes.join('/');
  const existe = (partes) => docs.has(chave(partes));

  const snapshot = (partes) => {
    const d = docs.get(chave(partes));
    return { id: partes.at(-1), exists: d !== undefined, data: () => (d === undefined ? undefined : structuredClone(d)) };
  };

  function gravar(partes, dados, modo) {
    recusarUndefined(dados);
    const atual = docs.get(chave(partes));
    docs.set(chave(partes), modo === 'merge' ? mesclar(atual, dados) : modo === 'update' ? trocar(atual, dados) : resolver(dados, undefined));
    gravacoes.push({ caminho: chave(partes), modo });
  }

  function ref(partes) {
    return {
      id: partes.at(-1),
      caminho: partes,
      collection: (nome) => consulta([...partes, nome]),
      get: async () => {
        const snap = snapshot(partes);
        // Gancho dos testes: muda o banco logo depois da primeira leitura do caminho.
        const depois = depoisDaLeitura.get(chave(partes));
        if (depois) {
          depoisDaLeitura.delete(chave(partes));
          depois();
        }
        return snap;
      },
      set: async (dados, opcoes) => gravar(partes, dados, opcoes?.merge ? 'merge' : 'set'),
      update: async (dados) => {
        if (!existe(partes)) throw Object.assign(new Error('5 NOT_FOUND'), { code: 5 });
        gravar(partes, dados, 'update');
      },
      delete: async () => { docs.delete(chave(partes)); },
    };
  }

  // extra: { ordenado, depoisDe, porCampo, desc } para o orderBy('__name__') e o startAfter(id)
  // da paginação por id (ponte com o Coach).
  function consulta(partes, filtros = [], campos = null, limite = null, extra = {}) {
    return {
      id: partes.at(-1),
      doc: (id) => ref([...partes, id ?? `auto${(proximoId += 1)}`]),
      where: (campo, op, valor) => {
        if (!['==', 'in', 'array-contains', '<', '<=', '>', '>='].includes(op)) throw new Error(`operador ${op} fora do banco falso`);
        return consulta(partes, [...filtros, [campo, op, valor]], campos, limite, extra);
      },
      select: (...c) => consulta(partes, filtros, c, limite, extra),
      limit: (n) => consulta(partes, filtros, campos, n, extra),
      // orderBy('__name__') ou por um campo (com 'desc'), como no Feed.
      orderBy: (campo, direcao = 'asc') => {
        if (campo === '__name__') return consulta(partes, filtros, campos, limite, { ...extra, ordenado: true });
        if (campo.includes('.')) throw new Error(`orderBy ${campo} fora do banco falso`);
        return consulta(partes, filtros, campos, limite, { ...extra, porCampo: campo, desc: direcao === 'desc' });
      },
      startAfter: (id) => consulta(partes, filtros, campos, limite, { ...extra, depoisDe: id }),
      get: async () => {
        const prefixo = `${chave(partes)}/`;
        let linhas = [...docs.entries()]
          .filter(([k]) => k.startsWith(prefixo) && !k.slice(prefixo.length).includes('/'))
          .map(([k, dados]) => ({ id: k.slice(prefixo.length), dados }))
          // Como no Firestore: o documento sem o campo não casa, nem com null.
          .filter((l) => filtros.every(([c, op, v]) => {
            // Campo pontilhado anda pelos mapas; ausente não casa, nem com null.
            const partesDoCampo = c.split('.');
            let atual = l.dados;
            for (const p of partesDoCampo) {
              if (!atual || typeof atual !== 'object' || !Object.hasOwn(atual, p)) return false;
              atual = atual[p];
            }
            if (op === 'in') return v.includes(atual);
            if (op === 'array-contains') return Array.isArray(atual) && atual.includes(v);
            if (op === '==') return atual === v;
            if (typeof atual !== typeof v || atual === null) return false;
            return op === '<' ? atual < v : op === '<=' ? atual <= v : op === '>' ? atual > v : atual >= v;
          }));
        if (extra.ordenado) linhas.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        if (extra.porCampo) {
          // Como no Firestore: quem não tem o campo fica de fora.
          linhas = linhas.filter((l) => l.dados[extra.porCampo] != null);
          linhas.sort((a, b) => {
            const x = a.dados[extra.porCampo];
            const y = b.dados[extra.porCampo];
            const d = x < y ? -1 : x > y ? 1 : 0;
            return extra.desc ? -d : d;
          });
        }
        if (extra.depoisDe != null) linhas = linhas.filter((l) => l.id > extra.depoisDe);
        if (limite != null) linhas = linhas.slice(0, limite);
        const documentos = linhas.map(({ id, dados }) => ({
          id,
          exists: true,
          data: () => structuredClone(campos ? Object.fromEntries(campos.map((c) => [c, dados[c]])) : dados),
        }));
        // O mesmo gancho do depoisDeLer, com o caminho da coleção: muda o banco
        // logo depois da consulta, antes de quem consultou gravar.
        const depois = depoisDaLeitura.get(chave(partes));
        if (depois) {
          depoisDaLeitura.delete(chave(partes));
          depois();
        }
        return { empty: documentos.length === 0, size: documentos.length, docs: documentos };
      },
    };
  }

  const adminDb = {
    collection: (nome) => consulta([nome]),
    getAll: async (...refs) => {
      // Como o firebase-admin: getAll sem nenhum documento é erro.
      if (refs.length === 0) throw new Error('getAll() requires at least 1 argument');
      return Promise.all(refs.map((r) => r.get()));
    },
    batch: () => {
      const ops = [];
      const lote = {
        set: (r, d, o) => { ops.push(() => r.set(d, o)); return lote; },
        update: (r, d) => { ops.push(() => r.update(d)); return lote; },
        delete: (r) => { ops.push(() => r.delete()); return lote; },
        commit: async () => {
          if (ops.length > 500) throw new Error('batch com mais de 500 operações');
          for (const op of ops) await op();
        },
      };
      return lote;
    },
    runTransaction: async (fn) => {
      transacoes.abertas += 1;
      transacoes.maximo = Math.max(transacoes.maximo, transacoes.abertas);
      try {
        return await transacao(fn);
      } finally {
        transacoes.abertas -= 1;
      }
    },
  };

  async function transacao(fn) {
    const escritas = [];
    let escreveu = false;
    const tx = {
      get: async (r) => {
        if (escreveu) throw new Error('leitura depois de escrita dentro da transação');
        // Cede a vez, como a leitura de rede: outras transações andam no meio.
        await Promise.resolve();
        return r.get();
      },
      getAll: async (...refs) => {
        if (escreveu) throw new Error('leitura depois de escrita dentro da transação');
        if (refs.length === 0) throw new Error('getAll() requires at least 1 argument');
        await Promise.resolve();
        return Promise.all(refs.map((r) => r.get()));
      },
      set: (r, d, o) => { escreveu = true; escritas.push(() => r.set(d, o)); },
      update: (r, d) => { escreveu = true; escritas.push(() => r.update(d)); },
      delete: (r) => { escreveu = true; escritas.push(() => r.delete()); },
      create: (r, d) => {
        escreveu = true;
        escritas.push(async () => {
          if (existe(r.caminho)) throw Object.assign(new Error('6 ALREADY_EXISTS'), { code: 6 });
          await r.set(d);
        });
      },
    };
    const resultado = await fn(tx);
    for (const e of escritas) await e();
    return resultado;
  }

  const admin = { firestore: { FieldValue: { serverTimestamp: () => HORA, increment: incremento, delete: () => DELETAR } } };

  return {
    adminDb,
    admin,
    gravacoes,
    transacoes,
    // Caminhos completos, como 'tenants/acad' ou 'artifacts/acad/public/data/stronix_leads/l1'.
    semear: (caminho, dados) => { docs.set(caminho, structuredClone(dados)); },
    // Roda `fn` uma vez, logo depois da próxima leitura de `caminho` (documento,
    // ou coleção, na consulta).
    depoisDeLer: (caminho, fn) => { depoisDaLeitura.set(caminho, fn); },
    ler: (caminho) => (docs.has(caminho) ? structuredClone(docs.get(caminho)) : undefined),
    // Quantas gravações (set, set com merge ou update) caíram em `caminho`.
    gravacoesEm: (caminho) => gravacoes.filter((g) => g.caminho === caminho).length,
    listar: (prefixo) => [...docs.keys()].filter((k) => k.startsWith(`${prefixo}/`)),
    limpar: () => { docs.clear(); gravacoes.length = 0; depoisDaLeitura.clear(); transacoes.abertas = 0; transacoes.maximo = 0; },
  };
}
