// A configuração do STRONIX Catraca neste computador. Fica em config.json, na
// pasta de dados do programa (%APPDATA%\STRONIX Catraca), sem nada secreto: a
// chave do computador e a senha do leitor facial ficam em segredos.json,
// cifrados pelo Windows (ver segredos.js).
export const ENDERECO_PADRAO = 'https://gestaostronix.com.br';
export const PASTA_LOG_PADRAO = 'C:\\Program Files (x86)\\Next Fit\\Controle de acesso\\Logs';
export const BANCO_PADRAO = 'C:\\Program Files (x86)\\Next Fit\\Controle de acesso\\banco.db3';
export const MODOS = ['recepcao', 'impressao'];
export const FORMATOS = ['cupom', 'a4'];

const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID_RE = /^[0-9a-f]{16}$/;
const IP_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const LOCAL = new Set(['localhost', '127.0.0.1']);

export function enderecoValido(texto) {
  try {
    const url = new URL(texto);
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.has(url.hostname));
  } catch {
    return false;
  }
}

// O endereço do leitor facial na rede da academia: um IPv4 de rede local.
export function ipDoLeitorValido(texto) {
  const m = IP_RE.exec(String(texto ?? '').trim());
  if (!m) return false;
  const n = m.slice(1).map(Number);
  if (n.some((x) => x > 255)) return false;
  return n[0] === 10 || (n[0] === 192 && n[1] === 168) || (n[0] === 172 && n[1] >= 16 && n[1] <= 31);
}

const texto = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// O config.json lido do disco, conferido campo a campo. O que não confere volta
// ao padrão; sem a ligação com a academia, `ligado` é falso e o programa abre a
// primeira configuração.
export function lerConfigDoApp(bruto) {
  const c = bruto && typeof bruto === 'object' ? bruto : {};
  const ligado = enderecoValido(c.endereco) && TENANT_RE.test(c.tenant ?? '') && ID_RE.test(c.aparelhoId ?? '') && MODOS.includes(c.modo);
  const leitor = c.leitor && typeof c.leitor === 'object' ? c.leitor : {};
  const impressora = c.impressora && typeof c.impressora === 'object' ? c.impressora : {};
  return {
    ligado,
    endereco: enderecoValido(c.endereco) ? c.endereco : ENDERECO_PADRAO,
    tenant: ligado ? c.tenant : null,
    academia: texto(c.academia, 80) || null,
    aparelhoId: ligado ? c.aparelhoId : null,
    nome: texto(c.nome, 60) || null,
    modo: MODOS.includes(c.modo) ? c.modo : null,
    pastaLog: texto(c.pastaLog, 300) || PASTA_LOG_PADRAO,
    banco: texto(c.banco, 300) || BANCO_PADRAO,
    leitor: {
      ip: ipDoLeitorValido(leitor.ip) ? leitor.ip.trim() : null,
      usuario: texto(leitor.usuario, 40) || 'admin',
      porta: Number.isInteger(leitor.porta) && leitor.porta > 0 && leitor.porta < 65536 ? leitor.porta : 80,
    },
    impressora: {
      nome: texto(impressora.nome, 200) || null,
      formato: FORMATOS.includes(impressora.formato) ? impressora.formato : 'cupom',
    },
  };
}

// O que vai para o disco: só os campos conhecidos.
export function configParaGravar(c) {
  return {
    endereco: c.endereco, tenant: c.tenant, academia: c.academia, aparelhoId: c.aparelhoId, nome: c.nome, modo: c.modo,
    pastaLog: c.pastaLog, banco: c.banco, leitor: c.leitor, impressora: c.impressora,
  };
}
