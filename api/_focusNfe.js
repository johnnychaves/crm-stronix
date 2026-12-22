// A rede com o emissor das notas fiscais de serviço (Focus NFe). Só pede e
// devolve: o que vai no pedido e a leitura da resposta moram em
// src/lib/notaFiscal/emissor.js, e o que se grava, em api/_notaFiscal.js.
//
// As variáveis (o Johnny cola na Vercel; nenhuma passa pelo navegador):
// - FOCUS_NFE_TOKEN: o token da empresa na Focus;
// - FOCUS_NFE_AMBIENTE: 'producao' emite de verdade; qualquer outra coisa é o
//   ambiente de teste, em que só o cliente de teste gera nota;
// - FOCUS_NFE_ACADEMIA: a única academia que emite, porque o token é de um CNPJ;
// - FOCUS_NFE_AVISO_SEGREDO: o segredo do aviso (webhook), opcional.
//
// O token e o corpo do pedido (tem CPF) nunca vão para o log nem para o erro.
const SERVIDORES = Object.freeze({
  producao: 'https://api.focusnfe.com.br',
  homologacao: 'https://homologacao.focusnfe.com.br',
});
const PRAZO_MS = 10 * 1000;

export const CABECALHO_DO_AVISO = 'x-nota-segredo';

// A ligação da academia com o emissor, ou null quando ela não emite.
export function ligacaoFocus(tenantId, env = process.env) {
  const token = String(env.FOCUS_NFE_TOKEN || '').trim();
  const academia = String(env.FOCUS_NFE_ACADEMIA || '').trim();
  if (!token || !academia || academia !== tenantId) return null;
  const ambiente = env.FOCUS_NFE_AMBIENTE === 'producao' ? 'producao' : 'homologacao';
  return { token, ambiente, servidor: SERVIDORES[ambiente] };
}

// Um pedido. Devolve { tipo, corpo }, nunca lança:
// - ok: 2xx;
// - recusada: 400 ou 422, o emissor leu e não aceitou;
// - credencial: 401 ou 403, o token não serve;
// - nao_achada: 404;
// - espera: 429, pedidos demais (o emissor não leu este);
// - fora: sem resposta ou 5xx. O emissor PODE ter recebido o pedido.
async function pedir(focus, metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch(`${focus.servidor}/v2${caminho}`, {
      method: metodo,
      headers: {
        authorization: `Basic ${Buffer.from(`${focus.token}:`).toString('base64')}`,
        accept: 'application/json',
        ...(corpo ? { 'content-type': 'application/json' } : {}),
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(PRAZO_MS),
    });
  } catch {
    return { tipo: 'fora', corpo: null };
  }
  const lido = await r.json().catch(() => null);
  if (r.status >= 200 && r.status < 300) return { tipo: 'ok', corpo: lido };
  if (r.status === 401 || r.status === 403) return { tipo: 'credencial', corpo: null };
  if (r.status === 404) return { tipo: 'nao_achada', corpo: lido };
  if (r.status === 429) return { tipo: 'espera', corpo: null };
  if (r.status >= 500) return { tipo: 'fora', corpo: null };
  return { tipo: 'recusada', corpo: lido };
}

const daNota = (ref) => `/nfsen/${encodeURIComponent(ref)}`;
export const emitirNoEmissor = (focus, ref, pedido) => pedir(focus, 'POST', `/nfsen?ref=${encodeURIComponent(ref)}`, pedido);
export const consultarNoEmissor = (focus, ref) => pedir(focus, 'GET', daNota(ref));
export const cancelarNoEmissor = (focus, ref, justificativa) => pedir(focus, 'DELETE', daNota(ref), { justificativa });
export const mandarPorEmail = (focus, ref, emails) => pedir(focus, 'POST', `${daNota(ref)}/email`, { emails });

// Deixa o aviso do emissor apontado para cá. Já existindo um para o mesmo
// endereço, não cria outro.
export async function garantirAviso(focus, { url, cnpj, segredo }) {
  const lista = await pedir(focus, 'GET', '/hooks');
  if (lista.tipo !== 'ok') return lista;
  if (Array.isArray(lista.corpo) && lista.corpo.some((h) => h?.url === url && h?.event === 'nfsen')) return { tipo: 'ok', corpo: null };
  return pedir(focus, 'POST', '/hooks', { event: 'nfsen', url, cnpj, authorization: segredo, authorization_header: CABECALHO_DO_AVISO });
}
