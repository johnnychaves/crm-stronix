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
// O CEP vem antes da emissão, no mesmo pedido da tela: espera menos.
const PRAZO_DO_CEP_MS = 4 * 1000;

export const CABECALHO_DO_AVISO = 'x-nota-segredo';

// A ligação da academia com o emissor, ou null quando ela não emite.
export function ligacaoFocus(tenantId, env = process.env) {
  const token = String(env.FOCUS_NFE_TOKEN || '').trim();
  const academia = String(env.FOCUS_NFE_ACADEMIA || '').trim();
  if (!token || !academia || academia !== tenantId) return null;
  const ambiente = env.FOCUS_NFE_AMBIENTE === 'producao' ? 'producao' : 'homologacao';
  return { token, ambiente, servidor: SERVIDORES[ambiente] };
}

const autorizacao = (focus) => `Basic ${Buffer.from(`${focus.token}:`).toString('base64')}`;

// Um pedido. Devolve { tipo, corpo }, nunca lança:
// - ok: 2xx;
// - recusada: 400 ou 422, o emissor leu e não aceitou;
// - credencial: 401 ou 403, o token não serve;
// - nao_achada: 404;
// - espera: 429, pedidos demais (o emissor não leu este);
// - fora: sem resposta ou 5xx. O emissor PODE ter recebido o pedido.
async function pedir(focus, metodo, caminho, corpo, prazo = PRAZO_MS) {
  let r;
  try {
    r = await fetch(`${focus.servidor}/v2${caminho}`, {
      method: metodo,
      headers: {
        authorization: autorizacao(focus),
        accept: 'application/json',
        ...(corpo ? { 'content-type': 'application/json' } : {}),
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(prazo),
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

export const consultarCepNoEmissor = (focus, cep) => pedir(focus, 'GET', `/ceps/${encodeURIComponent(cep)}`, null, PRAZO_DO_CEP_MS);

// O mesmo CEP no ViaCEP, para quando o emissor não responde ou não tem. Só o CEP
// vai. Devolve { corpo }, com null sem resposta; o CEP que não existe vem com
// `erro` no corpo.
export async function consultarCepNoViaCep(cep) {
  try {
    const r = await fetch(`https://viacep.com.br/ws/${encodeURIComponent(cep)}/json/`, {
      method: 'GET', headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(PRAZO_DO_CEP_MS),
    });
    return { corpo: r.status === 200 ? await r.json() : null };
  } catch {
    return { corpo: null };
  }
}

// O XML de uma nota, para o ZIP do contador. O endereço vem da resposta do
// emissor gravada na nota: só se busca no emissor ou no armazenamento dele, e o
// token só vai ao servidor do emissor, nunca atrás de um desvio.
// Devolve { tipo: 'ok' | 'espera' | 'credencial' | 'fora', xml }.
const XML_MAX = 300 * 1024;
const ehDoEmissor = (u) => u.protocol === 'https:' && (u.hostname.endsWith('.focusnfe.com.br') || u.hostname.endsWith('.amazonaws.com'));
export async function baixarXml(focus, endereco) {
  const fora = { tipo: 'fora', xml: null };
  try {
    let url = new URL(endereco);
    for (let desvios = 0; desvios <= 2; desvios += 1) {
      if (!ehDoEmissor(url)) return fora;
      const noServidor = url.origin === focus.servidor;
      const r = await fetch(url.href, {
        method: 'GET',
        headers: noServidor ? { authorization: autorizacao(focus) } : {},
        redirect: 'manual',
        signal: AbortSignal.timeout(PRAZO_MS),
      });
      if (r.status >= 300 && r.status < 400) {
        url = new URL(r.headers.get('location'), url);
        continue;
      }
      if (r.status === 429) return { tipo: 'espera', xml: null };
      if (noServidor && (r.status === 401 || r.status === 403)) return { tipo: 'credencial', xml: null };
      if (r.status !== 200) return fora;
      const xml = await r.text();
      return xml.length <= XML_MAX && xml.trimStart().startsWith('<') ? { tipo: 'ok', xml } : fora;
    }
  } catch { /* sem resposta, ou endereço que não serve */ }
  return fora;
}

// Deixa o aviso do emissor apontado para cá. Já existindo um para o mesmo
// endereço, não cria outro.
export async function garantirAviso(focus, { url, cnpj, segredo }) {
  const lista = await pedir(focus, 'GET', '/hooks');
  if (lista.tipo !== 'ok') return lista;
  if (Array.isArray(lista.corpo) && lista.corpo.some((h) => h?.url === url && h?.event === 'nfsen')) return { tipo: 'ok', corpo: null };
  return pedir(focus, 'POST', '/hooks', { event: 'nfsen', url, cnpj, authorization: segredo, authorization_header: CABECALHO_DO_AVISO });
}
