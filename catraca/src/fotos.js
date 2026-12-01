// Que foto mandar de cada aluno ligado: a de perfil e, na falta dela e com a
// chave da academia ligada, a do cadastro facial. Só vai o que mudou desde o
// último envio (estado.fotos guarda o endereço e a origem enviados).
export const LOTE_FOTOS = 10;
export const MAX_LOTES_POR_RODADA = 60;
export const PAUSA_ENTRE_LOTES_MS = 5000;
export const FOTOS_MS = 30 * 60_000;

export function escolherFoto(foto, usarFotoFacial) {
  if (foto?.perfil) return { url: foto.perfil, origem: 'perfil' };
  if (foto?.facial && usarFotoFacial) return { url: foto.facial, origem: 'facial' };
  return null;
}

export function fotosParaEnviar({ fotos, vinculados, enviadas, usarFotoFacial }) {
  const saida = [];
  for (const id of vinculados) {
    const escolhida = escolherFoto(fotos.get(id), usarFotoFacial);
    if (escolhida && enviadas[id]?.url !== escolhida.url) saida.push({ idCliente: id, ...escolhida });
  }
  return saida.sort((a, b) => a.idCliente - b.idCliente);
}

export const esquecerFaciais = (enviadas) => Object.fromEntries(Object.entries(enviadas).filter(([, f]) => f.origem !== 'facial'));
