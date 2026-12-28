// Os blocos de um dia lado a lado, quando se cruzam no horário. Puro.
//
// `blocos` são { id, dia, ini, fim } em minutos. Cada grupo de blocos que se
// tocam divide a largura do dia pelo maior número deles ao mesmo tempo.
export function ladoALado(blocos) {
  const saida = [];
  const dias = [...new Set(blocos.map((b) => b.dia))];
  for (const dia of dias) {
    const doDia = blocos.filter((b) => b.dia === dia).sort((a, b) => a.ini - b.ini || b.fim - a.fim);
    let grupo = [];
    let fimDoGrupo = -Infinity;
    const fecha = () => {
      const colunas = Math.max(0, ...grupo.map((b) => b.coluna + 1));
      saida.push(...grupo.map((b) => ({ ...b, colunas })));
      grupo = [];
    };
    for (const b of doDia) {
      if (b.ini >= fimDoGrupo) { fecha(); fimDoGrupo = -Infinity; }
      const ocupadas = new Set(grupo.filter((x) => x.fim > b.ini).map((x) => x.coluna));
      let coluna = 0;
      while (ocupadas.has(coluna)) coluna += 1;
      grupo.push({ ...b, coluna });
      fimDoGrupo = Math.max(fimDoGrupo, b.fim);
    }
    fecha();
  }
  return saida;
}

// Quantas linhas de texto cabem inteiras num bloco (hora, nome e detalhe). O
// respiro e a borda já entram na conta: linha pela metade não se lê.
export function linhasDoBloco(altura) {
  if (altura >= 70) return 3;
  return altura >= 55 ? 2 : 1;
}
