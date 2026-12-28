// A cor de cada etapa aberta no Pipeline da Gestão, na ordem do funil: a mesma na
// coluna e na barra da lista de funis. Vermelho, amarelo e verde ficam de fora,
// porque são da gravidade e da Venda.
const CORES = ['azul', 'ciano', 'roxo', 'rosa'];
export const corDaEtapa = (i) => CORES[i % CORES.length];
