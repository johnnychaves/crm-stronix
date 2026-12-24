// src/lib/notaFiscal/config.js
// A configuração da nota fiscal de serviço (NFS-e) da academia (spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md). Mora no mapa
// `notaFiscal` de stronix_config/financeiro, na regra geral de stronix_config
// (todo membro lê, grava o gestor ou quem tem cfg.contratos), e chega à tela
// pelo GeneralConfigContext junto com o resto do Financeiro. Aqui ficam a
// leitura (configNotaFiscal), o que a tela aceita e o que se grava, um campo
// por vez. Puro e sem import: a tela, a gravação e a api/ (etapa 2) leem daqui.
//
// O `ligada` e o `desde` não têm campo aqui: quem liga a emissão é o servidor
// (nota-ligar, em api/_notaFiscal.js), que confere antes a conexão com o emissor
// (Focus NFe) e o que falta preencher.

// Porto Alegre/RS no IBGE. É o padrão da STRONIX; outra academia troca.
export const MUNICIPIO_PADRAO = '4314902';

// O modelo do texto da nota. Cada {campo} é trocado pelo valor do recebimento
// (camposDaDescricao em notas.js); campo desconhecido fica como está.
export const CAMPOS_DA_DESCRICAO = Object.freeze(['plano', 'parcela', 'vencimento', 'aluno', 'repasse']);
// Texto aprovado pelo Johnny em 24/12/2026.
export const DESCRICAO_PADRAO = 'Serviços de condicionamento físico na academia. {plano}, {parcela}{repasse}.';
export const DESCRICAO_MAX = 300;

// Como a nota sai em cada forma de pagamento (Johnny, 16/12/2026: "quero
// escolher em quais formas de recebimento vou emitir nota"): `auto` sai
// sozinha, `manual` espera alguém clicar em Emitir, `nao` não sai pelo
// sistema. Forma sem escolha é `auto`. O recebimento sem nota continua no
// Caixa e nos relatórios; a tela das notas conta os que ficaram sem nota.
export const MODOS_DA_FORMA = Object.freeze(['auto', 'manual', 'nao']);

// As formas de pagamento do Receber, na ordem da tela. Cópia de FORMAS
// (financeiro/titulos.js), porque esta pasta não importa nada; o
// notaFiscalConfig.test.js confere que as duas listas são iguais.
export const FORMAS_DA_NOTA = Object.freeze(['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência']);

// O repasse do cartão de crédito parcelado: a primeira parte cai `primeiro`
// dias depois da venda e as outras a cada `intervalo` dias (a maquininha da
// STRONIX repassa por mês). Zero no primeiro é "a primeira nota sai no dia da
// venda".
export const REPASSE_PADRAO = Object.freeze({ primeiroDias: 30, intervaloDias: 30 });
export const REPASSE_LIMITES = Object.freeze({ primeiroDias: [0, 60], intervaloDias: [1, 60] });

const digitos = (v) => String(v ?? '').replace(/\D/g, '');
const texto = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const bool = (v, padrao) => (typeof v === 'boolean' ? v : padrao);
const inteiroEntre = (v, [min, max]) => Number.isInteger(v) && v >= min && v <= max;

// Os formatos de cada código. O CNPJ tem 14 dígitos; a inscrição municipal
// muda de cidade para cidade (até 15); o código de tributação nacional do ISS
// tem 6 (06.04.01 é 060401); o NBS, 9; o município do IBGE, 7.
const FORMATOS = Object.freeze({
  cnpj: /^\d{14}$/,
  inscricaoMunicipal: /^\d{1,15}$/,
  codigoTributacao: /^\d{6}$/,
  codigoNbs: /^\d{9}$/,
  codigoMunicipio: /^\d{7}$/,
});

// O CNPJ com os dois dígitos verificadores certos.
export function cnpjValido(v) {
  const d = digitos(v);
  if (!/^\d{14}$/.test(d) || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (base) => {
    let soma = 0;
    let peso = base.length - 7;
    for (const c of base) {
      soma += Number(c) * peso;
      peso = peso === 2 ? 9 : peso - 1;
    }
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(d.slice(0, 12)) === Number(d[12]) && dv(d.slice(0, 13)) === Number(d[13]);
}

// O enquadramento no Simples, com os códigos da NFS-e Nacional: opção 1 (não
// optante), 2 (MEI) ou 3 (ME/EPP, a STRONIX); regime 1 (impostos federais e ISS
// pelo Simples), 2 (ISS por fora) ou 3 (os dois por fora).
export const SIMPLES_PADRAO = Object.freeze({ opcaoSimples: 3, regimeSimples: 1 });

const lerCodigo = (campo, v) => {
  const d = digitos(v);
  return FORMATOS[campo].test(d) ? d : null;
};

export function configNotaFiscal(financeiro) {
  const f = financeiro && typeof financeiro === 'object' ? financeiro : {};
  const d = f.notaFiscal && typeof f.notaFiscal === 'object' ? f.notaFiscal : {};
  const r = d.repasse && typeof d.repasse === 'object' ? d.repasse : {};
  const fm = d.formas && typeof d.formas === 'object' ? d.formas : {};
  const cnpj = lerCodigo('cnpj', d.cnpj);
  return {
    ligada: d.ligada === true,
    // O dia em que a emissão foi ligada: recebimento de antes não leva nota.
    desde: /^\d{4}-\d{2}-\d{2}$/.test(String(d.desde ?? '')) ? d.desde : null,
    cnpj: cnpj && cnpjValido(cnpj) ? cnpj : null,
    inscricaoMunicipal: lerCodigo('inscricaoMunicipal', d.inscricaoMunicipal),
    codigoMunicipio: lerCodigo('codigoMunicipio', d.codigoMunicipio) ?? MUNICIPIO_PADRAO,
    codigoTributacao: lerCodigo('codigoTributacao', d.codigoTributacao),
    codigoNbs: lerCodigo('codigoNbs', d.codigoNbs),
    opcaoSimples: inteiroEntre(d.opcaoSimples, [1, 3]) ? d.opcaoSimples : SIMPLES_PADRAO.opcaoSimples,
    regimeSimples: inteiroEntre(d.regimeSimples, [1, 3]) ? d.regimeSimples : SIMPLES_PADRAO.regimeSimples,
    // A alíquota total do Simples, que o contador diz. Sem ela, a nota sai sem
    // os tributos aproximados.
    percentualSimples: typeof d.percentualSimples === 'number' && d.percentualSimples > 0 && d.percentualSimples < 100
      ? Math.round(d.percentualSimples * 100) / 100 : null,
    descricao: texto(d.descricao, DESCRICAO_MAX) ?? DESCRICAO_PADRAO,
    // Multa e juros ficam fora da nota (contador da STRONIX, 23/12/2026): vai só
    // a parcela. A academia pode mudar na Loja.
    comAcrescimo: bool(d.comAcrescimo, false),
    // Cobrança avulsa sem contrato (água, suplemento) não leva nota de serviço.
    avulsas: bool(d.avulsas, false),
    formas: Object.fromEntries(FORMAS_DA_NOTA.map((f) => [f, MODOS_DA_FORMA.includes(fm[f]) ? fm[f] : 'auto'])),
    repasse: {
      primeiroDias: inteiroEntre(r.primeiroDias, REPASSE_LIMITES.primeiroDias) ? r.primeiroDias : REPASSE_PADRAO.primeiroDias,
      intervaloDias: inteiroEntre(r.intervaloDias, REPASSE_LIMITES.intervaloDias) ? r.intervaloDias : REPASSE_PADRAO.intervaloDias,
    },
  };
}

// ["CEP", "rua", "bairro"] vira "CEP, rua e bairro".
export const listaTexto = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0] || '');

// O que ainda falta preencher antes de a nota poder sair, na ordem da tela.
export function faltaParaEmitir(cfg) {
  const falta = [];
  if (!cfg?.cnpj) falta.push('CNPJ da academia');
  // O contador pediu a inscrição na nota (24/12/2026).
  if (!cfg?.inscricaoMunicipal) falta.push('inscrição municipal');
  if (!cfg?.codigoTributacao) falta.push('código do serviço');
  // Obrigatório com os campos do IBS e da CBS, a partir de janeiro de 2027.
  if (!cfg?.codigoNbs) falta.push('código NBS');
  return falta;
}

// Os campos que a tela grava. O nome é o caminho dentro de `notaFiscal`.
export const CAMPOS_DA_NOTA = Object.freeze([
  'cnpj', 'inscricaoMunicipal', 'codigoMunicipio', 'codigoTributacao', 'codigoNbs', 'percentualSimples', 'descricao', 'comAcrescimo', 'avulsas',
  'repasse.primeiroDias', 'repasse.intervaloDias',
  ...FORMAS_DA_NOTA.map((f) => `formas.${f}`),
]);

// O modo de uma forma, com o padrão.
export const modoDaForma = (cfg, forma) => cfg?.formas?.[forma] ?? 'auto';

const MENSAGENS = Object.freeze({
  cnpj: 'Confira o CNPJ: são 14 números.',
  inscricaoMunicipal: 'Use só números, até 15.',
  codigoMunicipio: 'O código do município no IBGE tem 7 números.',
  codigoTributacao: 'O código do serviço tem 6 números, como 06.04.01.',
  codigoNbs: 'O código NBS tem 9 números.',
});

// O problema do valor de um campo, ou '' quando dá para gravar. Os códigos
// chegam já só com os números (lerCodigoDigitado); null apaga o campo, menos o
// município, que sempre tem valor.
export function problemaDaNota(campo, valor) {
  if (!CAMPOS_DA_NOTA.includes(campo)) return 'Campo desconhecido.';
  if (campo === 'comAcrescimo' || campo === 'avulsas') return typeof valor === 'boolean' ? '' : 'Valor inválido.';
  if (campo.startsWith('formas.')) return MODOS_DA_FORMA.includes(valor) ? '' : 'Valor inválido.';
  if (campo === 'descricao') {
    if (typeof valor !== 'string' || !valor.trim()) return 'Escreva o texto da nota.';
    return valor.trim().length <= DESCRICAO_MAX ? '' : `Use até ${DESCRICAO_MAX} letras.`;
  }
  if (campo.startsWith('repasse.')) {
    const k = campo.slice('repasse.'.length);
    const [min, max] = REPASSE_LIMITES[k];
    return inteiroEntre(valor, [min, max]) ? '' : `Use um número inteiro de ${min} a ${max} dias.`;
  }
  if (campo === 'percentualSimples') {
    return valor === null || (typeof valor === 'number' && valor > 0 && valor < 100) ? '' : 'Use um percentual maior que 0 e menor que 100.';
  }
  if (valor === null) return campo === 'codigoMunicipio' ? MENSAGENS.codigoMunicipio : '';
  if (typeof valor !== 'string' || !FORMATOS[campo].test(valor)) return MENSAGENS[campo];
  if (campo === 'cnpj' && !cnpjValido(valor)) return 'Esse CNPJ não existe. Confira os números.';
  return '';
}

// O texto digitado num campo de código: só os números, e vazio é null.
export const lerCodigoDigitado = (t) => digitos(t) || null;

// O que vai para stronix_config/financeiro, com merge: o merge do setDoc junta
// os mapas sem apagar os outros campos da nota nem os do Financeiro.
export function patchDaNota(campo, valor) {
  const v = typeof valor === 'string' ? valor.trim() : valor;
  const dentro = String(campo).split('.').reduceRight((acc, k) => ({ [k]: acc }), v);
  return { notaFiscal: dentro };
}

// "12.345.678/0001-90" e "06.04.01", só para mostrar.
export function cnpjTexto(v) {
  const d = digitos(v);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : d;
}
export function codigoTributacaoTexto(v) {
  const d = digitos(v);
  return d.length === 6 ? `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4)}` : d;
}
