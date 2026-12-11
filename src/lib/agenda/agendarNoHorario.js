// As contas da gaveta do horário quando ela agenda a pessoa ali mesmo
// (AgendarNoHorario, na Agenda diária). Puro, sem pacote.

// A escolha que já vem marcada no passo Freepass: o freepass que corre, o tipo
// padrão do lançamento ou a aula avulsa. A pessoa troca no clique.
export function freepassJaMarcado(escolha) {
  if (!escolha || escolha.kind === 'loading') return null;
  if (escolha.kind === 'use') {
    const fp = escolha.freepass;
    return { key: 'use', kind: 'use', freepassId: fp.id, moving: Boolean(escolha.moving), label: fp.typeName };
  }
  if (escolha.kind === 'launch') {
    const tp = escolha.types.find((t) => t.padrao);
    return tp ? { key: `launch:${tp.id}`, kind: 'launch', typeId: tp.id, typeKind: tp.kind, quantity: tp.quantity, label: tp.name } : null;
  }
  return { key: 'avulsa', kind: 'avulsa', label: 'Avulsa' };
}

// O que falta para confirmar, ou null quando dá. `porAulas`: o freepass
// escolhido marca mais de uma aula, que só o Agendar da ficha faz.
export function faltaParaAgendar({ visita, carregando, semLead, escolha, fp, profs, porAulas }) {
  if (semLead) return 'Não deu para abrir os dados dessa pessoa.';
  if (carregando) return 'Carregando os dados da pessoa…';
  if (visita) return null;
  if (escolha && !fp) return 'Escolha o freepass.';
  if (porAulas) return 'Esse freepass marca várias aulas juntas. Continue pela ficha.';
  if (!profs.length) return 'Falta escolher o professor.';
  return null;
}
