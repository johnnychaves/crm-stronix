// O texto do log do Controle de acesso da Next Fit. Cada mensagem começa numa
// linha datada ("30/11/2026 05:58:26.981 ..."). A notificação do leitor facial
// começa com "Intelbras.Notification = {", e o resto é um objeto no estilo do
// jsoncpp até a próxima linha datada. O programa tenta ler o objeto como JSON,
// pelo caminho Events[].Data, o que evita pegar um "Status" de dentro do
// ImageInfo. Se não der, cai em expressões regulares.
//
// Passagem = ErrorCode 0 e Status 1. O código do cliente na Next Fit é o
// UserID menos 10^29, e só vale entre 1 e 2^31 - 1.
export const BASE_USERID = 10n ** 29n;
const MAIOR_ID = 2147483647n;
const INICIO_BLOCO = 'Intelbras.Notification = {';
const LINHA_DATADA = /^\d\d\/\d\d\/\d{4} \d\d:\d\d:\d\d\.\d+ /gm;
const CAMPOS = ['ErrorCode', 'Status', 'UTC', 'UserID'];
const REGEX = Object.fromEntries(CAMPOS.map((c) => [c, new RegExp(`"${c}"\\s*:\\s*"?([^",\\r\\n}]*)`)]));

export function idDoCliente(userId) {
  const texto = String(userId ?? '').trim();
  if (!/^\d{1,40}$/.test(texto)) return null;
  const n = BigInt(texto) - BASE_USERID;
  return n >= 1n && n <= MAIOR_ID ? Number(n) : null;
}

const inteiro = (v) => {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  const t = typeof v === 'string' ? v.trim() : '';
  return /^-?\d+$/.test(t) ? Number(t) : null;
};

function evento(dados) {
  const errorCode = inteiro(dados.ErrorCode);
  const utc = inteiro(dados.UTC);
  if (errorCode === null || utc === null) return { entendido: false };
  if (errorCode !== 0 || inteiro(dados.Status) !== 1) return { entendido: true, passagem: null };
  const idCliente = idDoCliente(dados.UserID);
  return idCliente ? { entendido: true, passagem: { idCliente, utc } } : { entendido: false };
}

// Os eventos de um bloco de notificação (o texto do registro inteiro).
export function lerBloco(texto) {
  const a = texto.indexOf('{');
  const b = texto.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try {
      const objeto = JSON.parse(texto.slice(a, b + 1));
      const lista = Array.isArray(objeto?.Events) ? objeto.Events.filter((e) => e?.Data && typeof e.Data === 'object') : [];
      if (lista.length) return lista.map((e) => evento(e.Data));
    } catch {
      // o bloco não é JSON válido: segue pela expressão regular
    }
  }
  return [evento(Object.fromEntries(CAMPOS.map((c) => [c, REGEX[c].exec(texto)?.[1]])))];
}

// Lê os registros do texto. Com `completo` falso (o log de hoje, ainda sendo
// escrito), o último registro fica para a próxima leitura e `consumido` para no
// começo dele. Texto sem nenhuma linha datada só anda quando o arquivo terminou.
export function lerTexto(texto, { completo }) {
  const inicios = [];
  LINHA_DATADA.lastIndex = 0;
  for (let m = LINHA_DATADA.exec(texto); m; m = LINHA_DATADA.exec(texto)) inicios.push(m.index);
  const ate = completo ? inicios.length : Math.max(0, inicios.length - 1);
  const r = { passagens: [], blocos: 0, entendidos: 0, naoEntendidas: 0, consumido: 0 };
  for (let i = 0; i < ate; i += 1) {
    const registro = texto.slice(inicios[i], i + 1 < inicios.length ? inicios[i + 1] : texto.length);
    const quebra = registro.indexOf('\n');
    const cabecalho = quebra < 0 ? registro : registro.slice(0, quebra);
    if (!cabecalho.includes(INICIO_BLOCO)) continue;
    r.blocos += 1;
    for (const ev of lerBloco(registro)) {
      if (ev.entendido) r.entendidos += 1;
      else r.naoEntendidas += 1;
      if (ev.passagem) r.passagens.push(ev.passagem);
    }
  }
  if (completo) r.consumido = texto.length;
  else r.consumido = inicios.length ? inicios[inicios.length - 1] : 0;
  return r;
}
