// Banco falso com a mesma interface de banco.js, em memória. O SQL de verdade
// é conferido à parte, num Postgres local (supabase/tests/espelho.sh).

export function bancoFalso(agora) {
  const docs = new Map();
  const copias = [];
  const conferencias = [];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  return {
    docs, copias, conferencias,
    async ultimaPassada() { return copias.length ? clone(copias.at(-1)) : null; },
    async abrirPassada(cursor) {
      const p = { id: copias.length + 1, inicio: agora().toISOString(), fim: null, erro: null, cursor: clone(cursor), lidos: 0, gravados: 0, apagados: 0 };
      copias.push(p);
      return clone(p);
    },
    async travar(id, ate) {
      const p = copias.find((c) => c.id === id);
      if (p.fim || p.erro || (p.cursor.trava_ate && new Date(p.cursor.trava_ate) > agora())) return false;
      p.cursor.trava_ate = ate;
      return true;
    },
    async salvar(id, cursor, n = {}) {
      const p = copias.find((c) => c.id === id);
      p.cursor = clone(cursor);
      for (const k of ['lidos', 'gravados', 'apagados']) p[k] += n[k] || 0;
    },
    async fechar(id, cursor, erro = null) {
      Object.assign(copias.find((c) => c.id === id), { cursor: clone(cursor), fim: agora().toISOString(), erro });
    },
    async gravarLinhas(linhas) {
      for (const l of linhas) docs.set(l.caminho, { ...clone(l), copiado_em: agora().toISOString(), apagado_em: null });
      return linhas.length;
    },
    async marcarApagados(colecao, inicio, { minimo = 10, fracao = 0.2 } = {}) {
      const vivos = [...docs.values()].filter((x) => x.colecao === colecao && !x.apagado_em);
      const some = vivos.filter((x) => x.copiado_em < new Date(inicio).toISOString());
      if (some.length > Math.max(minimo, vivos.length * fracao)) return { recusado: true, n: some.length };
      for (const x of some) x.apagado_em = agora().toISOString();
      return { n: some.length };
    },
    async colecoesConhecidas() { return [...new Set([...docs.values()].map((x) => x.colecao))]; },
    async academias() { return [...new Set([...docs.values()].map((x) => x.tenant_id).filter(Boolean))]; },
    async contagens() {
      const m = new Map();
      for (const x of docs.values()) {
        const k = `${x.pai}|${x.colecao}`;
        const c = m.get(k) || { pai: x.pai, colecao: x.colecao, tenant_id: x.tenant_id, n: 0 };
        if (!x.apagado_em) c.n++;
        m.set(k, c);
      }
      return [...m.values()];
    },
    async gravarConferencia(dia, linhas) {
      conferencias.splice(0, conferencias.length, ...linhas.map((l) => ({ dia, ...l })));
    },
  };
}
