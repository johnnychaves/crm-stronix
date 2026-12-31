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

// O status e o corpo da resposta do Coach. Sem resposta a tempo, status 0.
export async function chamarCoach({ url, segredo }, pedido) {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-ponte-segredo': segredo },
      body: JSON.stringify(pedido),
      signal: AbortSignal.timeout(COACH_TEMPO_MS),
    });
    return { ok: r.ok, status: r.status, corpo: await r.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, corpo: null };
  }
}

// A resposta do Coach, ou null quando ele recusa ou não responde a tempo.
export async function pedirAoCoach(coach, pedido) {
  const { ok, corpo } = await chamarCoach(coach, pedido);
  return ok && corpo?.ok === true ? corpo : null;
}
