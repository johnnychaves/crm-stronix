// O aviso por e-mail quando o espelho dá problema. Um aviso de cada tipo por
// dia (espelho.alertas), para a cópia de hora em hora não mandar 24 e-mails.
// O texto leva só caminhos de coleção, contagens e mensagens de erro, nunca
// dado de aluno. O destinatário vem do segredo ESPELHO_ALERTA_PARA, fora do git.

export const diaDeBrasilia = (d) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

export function diaAnterior(dia) {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const RODAPE = [
  '',
  'Para ver no SQL do projeto stronix-2-0:',
  '  select * from espelho.copias order by id desc limit 5;',
  '  select * from espelho.conferencias where not bate order by id desc;',
  '',
  'Este aviso sai uma vez por dia para cada problema.',
];

// Envio pelo Resend. Sem chave ou sem destinatário, falha com 'sem_configuracao'.
export function criarEnvioResend({ chave, para, de, fetch: f = fetch }) {
  return async ({ assunto, texto }) => {
    if (!chave || !para) throw new Error('sem_configuracao');
    const resp = await f('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: de, to: [para], subject: assunto, text: texto }),
    });
    if (!resp.ok) throw new Error(`Resend respondeu ${resp.status}`);
  };
}

export function criarAlerta({ banco, enviar, agora = () => new Date() }) {
  return {
    // Devolve { enviado, motivo? }. Nunca lança: o aviso não pode derrubar a cópia.
    async avisar(chave, titulo, linhas) {
      const assunto = `[Espelho STRONIX] ${titulo}`;
      try {
        const id = await banco.reservarAlerta(diaDeBrasilia(agora()), chave, assunto);
        if (!id) return { enviado: false, motivo: 'ja_avisado' };
        try {
          await enviar({ assunto, texto: [...linhas, ...RODAPE].join('\n') });
          await banco.marcarAlerta(id, null);
          return { enviado: true };
        } catch (e) {
          const motivo = String(e?.message || e).slice(0, 200);
          await banco.marcarAlerta(id, motivo);
          console.error(`espelho: aviso ${chave} não saiu (${motivo})`);
          return { enviado: false, motivo };
        }
      } catch (e) {
        console.error(`espelho: aviso ${chave} não foi registrado (${String(e?.message || e).slice(0, 200)})`);
        return { enviado: false, motivo: 'banco' };
      }
    },
  };
}
