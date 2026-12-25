// Os pedidos da Gestão ao STRONIX Coach: a ficha de treino da recepção e quem assina
// o STRONIX Fit.
const COACH_TEMPO_MS = 15_000;

// O Coach responde servidor a servidor, pela mesma ponte do "aluno-mudou"
// (segredo COACH_PONTE_SEGREDO). Sem o Coach ligado, null.
export function coachDaAcademia(tenant) {
  const coach = tenant?.integrations?.coach;
  const url = process.env.COACH_PONTE_URL;
  const segredo = process.env.COACH_PONTE_SEGREDO;
  if (!url || !segredo || !coach?.keyHash || coach.revokedAt || coach.estado !== 'ligado') return null;
  return { url, segredo };
}

// A resposta do Coach, ou null quando ele recusa ou não responde a tempo.
export async function pedirAoCoach({ url, segredo }, pedido) {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': segredo },
      body: JSON.stringify(pedido),
      signal: AbortSignal.timeout(COACH_TEMPO_MS),
    });
    const corpo = r.ok ? await r.json().catch(() => null) : null;
    return corpo?.ok === true ? corpo : null;
  } catch {
    return null;
  }
}
