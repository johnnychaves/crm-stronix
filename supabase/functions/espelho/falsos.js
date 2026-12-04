// Firestore e banco falsos, em memória, para os testes da cópia e da conferência.

const ts = (s) => ({ timestampValue: s });

// docs: { 'artifacts/t1/public/data/stronix_leads/a': { nome: 'x' }, ... }
export function fsFalso(docs, { falhaEm = null } = {}) {
  const lista = () => Object.keys(docs).sort();
  const daColecao = (pai, colecao) => lista().filter((c) => {
    const seg = c.split('/');
    return seg.at(-2) === colecao && (seg.length > 2 ? seg.slice(0, -2).join('/') : null) === (pai || null);
  });
  const doc = (c) => ({
    seg: c.split('/'),
    fields: Object.fromEntries(Object.entries(docs[c]).map(([k, v]) => [k, { stringValue: String(v) }])),
    createTime: '2026-01-01T00:00:00.000000Z',
    updateTime: '2026-01-02T00:00:00.000000Z',
  });
  return {
    chamadas: 0,
    async listarColecoes(paiDoc) {
      const prefixo = paiDoc ? `${paiDoc}/` : '';
      const ids = new Set();
      for (const c of lista()) {
        if (!c.startsWith(prefixo)) continue;
        const resto = c.slice(prefixo.length).split('/');
        if (resto.length >= 2) ids.add(resto[0]);
      }
      return [...ids].sort();
    },
    async pagina(pai, colecao, depoisDe, limite) {
      this.chamadas++;
      if (falhaEm && colecao === falhaEm) throw new Error('Firestore respondeu 500');
      const todos = daColecao(pai, colecao);
      const ini = depoisDe ? todos.findIndex((c) => c.split('/').at(-1) > depoisDe) : 0;
      return (ini < 0 ? [] : todos.slice(ini, ini + limite)).map(doc);
    },
    async contar(pai, colecao) {
      return daColecao(pai, colecao).length;
    },
    async lerDocumento(caminho) {
      return docs[caminho] ? doc(caminho) : null;
    },
  };
}

export function bancoFalso() {
  const copias = [];
  const linhas = new Map();
  let relogio = Date.parse('2026-12-04T06:00:00Z');
  const agoraIso = () => new Date(relogio).toISOString();
  return {
    copias,
    linhas,
    andar(ms) { relogio += ms; },
    async copiaAberta(tipo) {
      return copias.filter((c) => c.tipo === tipo && !c.fim).at(-1) || null;
    },
    async fecharCopia(id, { erro }) {
      const c = copias[id - 1];
      c.fim = agoraIso(); c.erro = erro; delete c.cursor.ocupado_ate;
    },
    async ultimaFeita(tipo, desde) {
      return copias.filter((c) => c.tipo === tipo && c.fim && !c.erro && c.inicio >= desde).at(-1) || null;
    },
    async novaCopia(tipo, cursor) {
      const c = { id: copias.length + 1, tipo, cursor, inicio: agoraIso(), fim: null, erro: null, lidos: 0, gravados: 0, apagados: 0 };
      copias.push(c);
      return { id: c.id, inicio: c.inicio };
    },
    async tomarVez(id, ate, agora) {
      const c = copias[id - 1];
      if (c.fim || (c.cursor.ocupado_ate && c.cursor.ocupado_ate >= agora)) return null;
      c.cursor = { ...c.cursor, ocupado_ate: ate };
      return c.cursor;
    },
    async salvar(id, cursor, { lidos = 0, gravados = 0, apagados = 0 } = {}) {
      const c = copias[id - 1];
      c.cursor = cursor; c.lidos += lidos; c.gravados += gravados; c.apagados += apagados;
    },
    async terminar(id, cursor) {
      const c = copias[id - 1];
      c.fim = agoraIso(); c.erro = null; c.cursor = cursor;
    },
    async registrarErro(id, msg) {
      const c = copias[id - 1];
      c.erro = msg; delete c.cursor.ocupado_ate;
    },
    async gravar(ls, copiadoEm) {
      for (const l of ls) linhas.set(l.caminho, { ...l, copiado_em: copiadoEm, apagado_em: null });
      return ls.length;
    },
    async paresNoEspelho() {
      const vistos = new Map();
      for (const l of linhas.values()) if (!l.apagado_em) vistos.set(`${l.pai}|${l.colecao}`, { pai: l.pai, colecao: l.colecao });
      return [...vistos.values()];
    },
    async tenantsNoEspelho() {
      return [...new Set([...linhas.values()].map((l) => l.tenant_id).filter(Boolean))];
    },
    async contarApagaveis(pai, colecao, antes) {
      const ativos = [...linhas.values()].filter((l) => l.pai === pai && l.colecao === colecao && !l.apagado_em);
      return { ativos: ativos.length, candidatos: ativos.filter((l) => l.copiado_em < antes).length };
    },
    conferencias: [],
    async contarAtivos(pai, colecao) {
      return [...linhas.values()].filter((l) => l.pai === pai && l.colecao === colecao && !l.apagado_em).length;
    },
    async amostra(n) {
      return [...linhas.values()].filter((l) => !l.apagado_em).slice(0, n)
        .map((l) => ({ caminho: l.caminho, dados: l.dados, copiado_em: l.copiado_em }));
    },
    async gravarConferencias(dia, ls) {
      for (const l of ls) this.conferencias.push({ dia, ...l });
    },
    async marcarApagados(pai, colecao, antes) {
      let n = 0;
      for (const l of linhas.values()) {
        if (l.pai === pai && l.colecao === colecao && !l.apagado_em && l.copiado_em < antes) { l.apagado_em = agoraIso(); n++; }
      }
      return n;
    },
  };
}

export { ts };
