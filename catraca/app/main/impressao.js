// As opções que vão para o webContents.print. Puro, para o teste conferir.
//
// Cupom de 80 mm: nenhum tamanho de papel é pedido. O driver da Epson no
// Windows não aceita o tamanho sob medida que o Chromium manda e usa o papel
// dele (rolo de 80 mm), com a ficha no meio da folha: era a metade em branco
// antes do treino (Johnny, 14/12/2026). Sem o pageSize, a ficha começa no alto
// do papel do driver, e a "Redução de papel" do driver corta o que sobra
// embaixo (LEIAME.md).
export function opcoesDeImpressao({ formato, impressora }) {
  const opcoes = {
    silent: true,
    printBackground: true,
    deviceName: impressora || undefined,
    margins: { marginType: 'none' },
  };
  if (formato !== 'cupom') opcoes.pageSize = 'A4';
  return opcoes;
}
