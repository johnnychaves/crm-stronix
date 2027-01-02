// Os avisos do plano com recorrência ao aluno, por e-mail e WhatsApp (os textos
// são os `avisosDoAluno` de src/lib/pay/recorrencia.js). O aviso nunca
// atrapalha a cobrança: o que não sai é contado na linha do tempo da ficha,
// para a equipe avisar por fora.
import { col, COLECOES } from './_pay.js';
import { linhaDoSistema } from './_payRecorrencia.js';
import { captureError } from './_sentry.js';
import { canaisPossiveis, canalDosAlunos, mandarZap, remetenteDa } from './_assinatura.js';
import { mailStatus, sendMail } from './_mail.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const paragrafo = (l) => (/^https:\/\/\S+$/.test(l) ? `<p><a href="${esc(l)}">${esc(l)}</a></p>` : `<p>${esc(l)}</p>`);
const corpoDoEmail = (texto) => `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d1d1f;max-width:520px">${texto.split('\n').map(paragrafo).join('')}</div>`;

async function porEmail({ para, tenant, aviso, opts }) {
  const mandar = opts?.sendMail || (mailStatus() === 'off' ? null : sendMail);
  if (!mandar) return false;
  try {
    await mandar({ to: para, subject: aviso.assunto, text: aviso.texto, html: corpoDoEmail(aviso.texto) }, { from: remetenteDa(tenant?.displayName) });
    return true;
  } catch (err) {
    await captureError(new Error(`pay aviso por e-mail falhou (${err?.status ?? 'sem status'})`));
    return false;
  }
}

async function porZap({ tenantId, para, aviso, opts }) {
  try {
    const r = await mandarZap({ tenantId, telefone: para, texto: aviso.texto, canalId: await canalDosAlunos(tenantId) }, ...(opts?.ponte ? [opts.ponte] : []));
    return r?.situacao === 'mandado';
  } catch (err) {
    await captureError(new Error(`pay aviso por WhatsApp falhou (${err?.code ?? 'sem código'})`));
    return false;
  }
}

// `oQue` é o assunto na linha do tempo ("a renovação de 24/12"); sem ele, o
// aviso não deixa linha. `leadSnap` é o documento lido. Nunca lança.
export async function avisarAluno({ tenantId, tenant, leadSnap, aviso, oQue = '', zap = true, agora = new Date(), opts }) {
  const saiu = [];
  try {
    const canais = canaisPossiveis(leadSnap.data(), tenant, agora);
    if (canais.email.pode && await porEmail({ para: canais.email.para, tenant, aviso, opts })) saiu.push('e-mail');
    if (zap && canais.zap.pode && await porZap({ tenantId, para: canais.zap.para, aviso, opts })) saiu.push('WhatsApp');
    if (oQue) {
      const text = saiu.length ? `Avisamos o aluno por ${saiu.join(' e ')} sobre ${oQue}.` : `Não deu para avisar o aluno sobre ${oQue}. Confira o e-mail e o WhatsApp do cadastro e avise por fora.`;
      await col(tenantId, COLECOES.interacoes).doc().set(linhaDoSistema(leadSnap, text));
    }
  } catch (err) {
    await captureError(err);
  }
  return saiu;
}
