// Junta na lista guardada no computador só o que o Gestão disse que mudou
// (api/_catracaRecepcao.js, resposta com parcial: true). Puro.
const lista = (v) => (Array.isArray(v) ? v : []);
const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');

export function juntarAlunos(guardados, corpo) {
  const novos = new Map(lista(corpo.alunos).map((a) => [a.leadId, a]));
  const saem = new Set(lista(corpo.removidos));
  // O código da catraca que trocou de aluno sai de quem o tinha; o dono novo já
  // vem inteiro em `alunos`.
  const soltos = new Set(lista(corpo.vinculosMudados));
  const presencas = new Map(lista(corpo.presencas).map(({ leadId, dia, hora }) => [leadId, { dia, hora }]));
  const ficam = guardados.filter((a) => !novos.has(a.leadId) && !saem.has(a.leadId)).map((a) => {
    const solta = (a.idsCliente || []).some((id) => soltos.has(id));
    const presenca = presencas.get(a.leadId);
    if (!solta && !presenca) return a;
    return {
      ...a,
      ...(solta ? { idsCliente: a.idsCliente.filter((id) => !soltos.has(id)) } : {}),
      ...(presenca ? { ultimaPresenca: presenca } : {}),
    };
  });
  return [...ficam, ...novos.values()].sort(porNome);
}

// As chegadas do dia, da mais recente à mais antiga.
export function juntarChegadas(guardadas, novas) {
  const mapa = new Map([...guardadas, ...lista(novas)].map((c) => [c.leadId, c]));
  return [...mapa.values()].sort((a, b) => (b.hora || '').localeCompare(a.hora || '') || porNome(a, b));
}

// O que pedir ao Gestão: só as mudanças desde a última resposta ou, sem ela,
// tudo. `rever` são os alunos cujo contrato começou ou terminou de lá para cá.
export function pedidoDosAlunos(guardada, agora) {
  if (!guardada?.versao || !guardada.geradoEm) return {};
  const ate = agora.toISOString();
  return {
    desde: guardada.geradoEm,
    versao: guardada.versao,
    rever: lista(guardada.alunos).filter((a) => a.mudaEm && a.mudaEm <= ate).map((a) => a.leadId),
  };
}
