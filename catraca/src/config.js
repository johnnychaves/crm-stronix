// O config.json que fica ao lado do .exe. A chave é a mesma da tela
// Configurações → Conexões → Catraca, e o arquivo só pode ser lido pelo usuário
// do Windows que roda a tarefa (ver INSTALAR.md).
export const PASTA_LOG_PADRAO = 'C:\\Program Files (x86)\\Next Fit\\Controle de acesso\\Logs';
const TENANT_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const CHAVE_RE = /^ctk_[0-9a-f]{48}$/;
const LOCAL = new Set(['localhost', '127.0.0.1']);

function enderecoValido(texto) {
  try {
    const url = new URL(texto);
    return url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.has(url.hostname));
  } catch {
    return false;
  }
}

// Devolve { config } ou { erro } com o texto para o catraca.log.
export function lerConfig(texto) {
  let c;
  try {
    // O Bloco de Notas pode salvar com BOM, que o JSON.parse não aceita.
    c = JSON.parse(String(texto).replace(/^\uFEFF/, ''));
  } catch {
    return { erro: 'O config.json não é um JSON válido.' };
  }
  if (!c || typeof c !== 'object') return { erro: 'O config.json precisa ser um objeto.' };
  if (!enderecoValido(c.endereco)) return { erro: 'config.json: endereco precisa ser https (por exemplo https://stronilead.com.br).' };
  if (typeof c.tenant !== 'string' || !TENANT_RE.test(c.tenant)) return { erro: 'config.json: tenant é o identificador da academia, como aparece na tela da catraca.' };
  if (typeof c.chave !== 'string' || !CHAVE_RE.test(c.chave)) return { erro: 'config.json: chave precisa ser a chave ctk_ gerada na tela da catraca.' };
  if (typeof c.banco !== 'string' || !c.banco.trim()) return { erro: 'config.json: banco é o caminho do banco.db3 do Controle de acesso.' };
  const pastaLog = typeof c.pastaLog === 'string' && c.pastaLog.trim() ? c.pastaLog : PASTA_LOG_PADRAO;
  return { config: { endereco: c.endereco, tenant: c.tenant, chave: c.chave, banco: c.banco, pastaLog } };
}
