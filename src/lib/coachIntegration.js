// Estado da ponte com o STRONIX Coach, lido de tenants/{id}.integrations.coach.
// Puro e sem import, para a tela e os testes.

export const ESTADO_COACH = Object.freeze({
  DESLIGADO: 'desligado',
  LIGANDO: 'ligando',
  LIGADO: 'ligado',
  ERRO: 'erro',
});

// O estado gravado pelo servidor, com a chave revogada valendo como desligado.
export function coachEstado(integracao) {
  if (!integracao?.keyHash) return ESTADO_COACH.DESLIGADO;
  if (integracao.estado === ESTADO_COACH.ERRO) return ESTADO_COACH.ERRO;
  if (integracao.revokedAt) return ESTADO_COACH.DESLIGADO;
  if (integracao.estado === ESTADO_COACH.LIGANDO) return ESTADO_COACH.LIGANDO;
  return ESTADO_COACH.LIGADO;
}
