// O contrato para assinar (etapa 2 dos modelos de contrato; proposta aprovada
// pelo Johnny em 14/12/2026: https://claude.ai/artifact/F3AFBcmvunhJ7TeZPhGnHf).
//
// O contrato de venda (stronix_planos) diz qual modelo o aluno assina e se a
// catraca bloqueia até assinar (`assinatura: { modeloId, bloquear, prazoDias }`).
// Ao lançar a venda, o servidor congela o texto preenchido num documento de
// stronix_assinaturas e manda o link. O aluno (ou o responsável do menor)
// abre com o CPF e a data de nascimento, desenha a assinatura e assina.
//
// Puro e sem pacote: o servidor (api/_assinatura*.js) e a tela leem as mesmas
// regras. Só importa campos.js, documento.js, brazilLookups.js, guardian.js e
// api/_horarioDeBrasilia.js, que também não chegam a pacote.
import { CAMPOS, nomeDoCampo } from './campos.js';
import { camposQueFaltam, preencherBlocos } from './documento.js';
import { isValidCpf } from '../brazilLookups.js';
import { adultSince, isMinorNow } from '../guardian.js';
import { diaDeBrasilia, isoDoDia } from '../../../api/_horarioDeBrasilia.js';

export const PRAZO_PADRAO_DIAS = 7;
export const PRAZO_MAX_DIAS = 60;
// O link vale 7 dias (recomendação aceita pelo Johnny em 14/12/2026). Depois,
// a equipe reenvia pela ficha.
export const LINK_DIAS = 7;
export const DIA_MS = 24 * 60 * 60 * 1000;

// O id do documento é o segredo do link (/assinar/<academia>/<id>), como o do
// comprovante: 24 letras e números sorteados no servidor.
export const ID_ASSINATURA_RE = /^[A-Za-z0-9]{24}$/;
// O desenho chega como PNG em data URL. 200 mil caracteres dão folga para um
// traço comum (uns 15 mil) sem deixar o documento passar do limite do banco.
export const DESENHO_MAX = 200000;
export const DESENHO_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

export const STATUS = Object.freeze({
  ENVIADO: 'enviado', // esperando o aluno
  ASSINADO: 'assinado',
  SUBSTITUIDO: 'substituido', // um envio mais novo tomou o lugar
});

const inteiro = (v, min, max) => {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

// --- O contrato de venda -----------------------------------------------------

// A regra gravada no plano. Ausente: sem modelo, sem trava.
export function regraDeAssinatura(plano) {
  const a = plano?.assinatura;
  const modeloId = typeof a?.modeloId === 'string' && a.modeloId ? a.modeloId : null;
  return {
    modeloId,
    bloquear: Boolean(modeloId) && a?.bloquear === true,
    prazoDias: inteiro(a?.prazoDias, 1, PRAZO_MAX_DIAS) ?? PRAZO_PADRAO_DIAS,
  };
}

export function rascunhoDaAssinatura(plano) {
  const r = regraDeAssinatura(plano);
  return { modeloId: r.modeloId || '', bloquear: r.bloquear, prazoDias: String(r.prazoDias) };
}

export function problemaDaAssinatura(d) {
  if (d?.modeloId && d.bloquear && inteiro(d.prazoDias, 1, PRAZO_MAX_DIAS) == null) {
    return { field: 'prazoDias', message: `O prazo para assinar vai de 1 a ${PRAZO_MAX_DIAS} dias.` };
  }
  return null;
}

export function assinaturaDoRascunho(d) {
  const modeloId = d?.modeloId || null;
  return {
    modeloId,
    bloquear: Boolean(modeloId) && d.bloquear === true,
    prazoDias: inteiro(d?.prazoDias, 1, PRAZO_MAX_DIAS) ?? PRAZO_PADRAO_DIAS,
  };
}

// "Bloqueia a catraca 3 dias depois do envio, se não assinar."
export function travaTexto(regra) {
  if (!regra?.modeloId) return 'Sem contrato para assinar';
  if (!regra.bloquear) return 'Não bloqueia a catraca';
  const d = regra.prazoDias;
  return `Bloqueia a catraca ${d} ${d === 1 ? 'dia' : 'dias'} depois do envio, se não assinar`;
}

// Os modelos que a gaveta do contrato oferece: os publicados e não arquivados.
// O já escolhido continua na lista, mesmo arquivado, para não sumir da tela.
export const modelosParaEscolher = (modelos, escolhido) => (modelos || [])
  .filter((m) => (m.versao > 0 && !m.arquivado) || m.id === escolhido);

// --- Quem assina ---------------------------------------------------------------

// O aluno maior assina com o próprio CPF; o menor, pelo responsável, com o CPF
// do responsável (recomendação aceita em 14/12/2026). Nos dois casos a data de
// nascimento conferida é a do aluno, a única gravada.
export function quemAssina({ menor, nomeDoAluno, cpfDoAluno, nomeDoResponsavel, cpfDoResponsavel }) {
  const so = (v) => String(v || '').replace(/\D/g, '');
  if (menor) {
    return { papel: 'responsavel', nome: String(nomeDoResponsavel || '').trim(), cpf: so(cpfDoResponsavel) };
  }
  return { papel: 'aluno', nome: String(nomeDoAluno || '').trim(), cpf: so(cpfDoAluno) };
}

// Menor pela data de nascimento, mas sem a marca "Menor de idade" com o
// responsável na ficha. O contrato iria para o CPF do próprio aluno, e o
// contrato assinado por menor pode ser anulado: o envio recusa até a ficha ter
// o responsável (code review de 15/12/2026). Quem fez 18 anos não entra.
export function menorSemResponsavel(lead, agora = new Date()) {
  if (isMinorNow(lead, agora)) return false;
  const maior = adultSince(lead?.birthDate);
  return Boolean(maior) && agora.getTime() < maior.getTime();
}

export function textoDoMenorSemResponsavel(nome) {
  const quem = primeiroNome(nome) || 'O aluno';
  return `${quem} tem menos de 18 anos pela data de nascimento. Na ficha, em Cadastro, ligue "Menor de idade" e cadastre o responsável antes de mandar o contrato.`;
}

// --- Os termos do contrato ---------------------------------------------------------

const dataDe = (v) => {
  if (v == null) return null;
  const d = typeof v.toDate === 'function' ? v.toDate() : (v instanceof Date ? v : new Date(v));
  return Number.isNaN(d.getTime()) ? null : d;
};
const centavos = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));

// O que o aluno assinou do contrato vendido: plano, valor, tabela, duração, o
// dia do início e os adicionais. O fim fica de fora de propósito: trancar,
// reativar, Dar dias e a renovação que encurta mudam o fim sem mudar o que foi
// combinado. O envio guarda esta marca; o Corrigir que muda um destes campos
// deixa o envio e a assinatura desatualizados (code review de 15/12/2026).
export function termosDoContrato(contrato) {
  if (!contrato) return null;
  const inicio = dataDe(contrato.startsAt);
  const adicionais = (Array.isArray(contrato.adicionais) ? contrato.adicionais : [])
    .map((a) => [String(a?.id ?? ''), centavos(a?.valorMensal)])
    .sort((x, y) => x[0].localeCompare(y[0]));
  return JSON.stringify([
    contrato.planId ?? null,
    centavos(contrato.value),
    centavos(contrato.listValue),
    Number(contrato.durationMonths) || 0,
    inicio ? isoDoDia(diaDeBrasilia(inicio)) : null,
    adicionais,
  ]);
}

// O contrato mudou desde a marca guardada. Sem marca (envio de antes desta
// conta), não dá para saber: não mudou.
export const termosMudaram = (marca, contrato) => Boolean(marca) && Boolean(contrato) && termosDoContrato(contrato) !== marca;

// Na ficha: o contrato mudou depois do envio que espera ou, sem envio
// esperando, depois da assinatura que vale.
export function contratoMudouDesde(resumo, contrato) {
  if (!resumo || typeof resumo !== 'object') return false;
  if (resumo.ultimoStatus === STATUS.ENVIADO && resumo.ultimoId !== resumo.assinadoId) return termosMudaram(resumo.ultimosTermos, contrato);
  return termosMudaram(resumo.assinadoTermos, contrato);
}

// "13/12/1990" ou "1990-12-13" no formato AAAA-MM-DD; o resto é null.
export function lerNascimento(v) {
  const s = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// Confere o que a pessoa digitou na página com o que o envio guardou.
export function confereIdentidade({ cpf, nascimento }, guardado) {
  const digitos = String(cpf || '').replace(/\D/g, '');
  const dia = lerNascimento(nascimento);
  return Boolean(guardado?.cpf) && Boolean(guardado?.nascimento)
    && digitos.length === 11 && digitos === guardado.cpf && dia === guardado.nascimento;
}

export const cpfFinal = (cpf) => {
  const d = String(cpf || '').replace(/\D/g, '');
  return d.length === 11 ? `***.***.${d.slice(6, 9)}-${d.slice(9)}` : null;
};

// --- O documento ---------------------------------------------------------------

// O texto como o aluno lê: os campos viram texto e só ficam as marcas de
// negrito, itálico e sublinhado. Depois de congelado, nada muda.
export function blocosCongelados(blocos, valores) {
  return preencherBlocos(blocos, valores).map((b) => ({
    t: b.t,
    ...(b.a ? { a: b.a } : {}),
    c: (b.c || []).map((p) => ({
      x: String(p.x ?? ''),
      ...(p.b ? { b: true } : {}),
      ...(p.i ? { i: true } : {}),
      ...(p.u ? { u: true } : {}),
    })),
  }));
}

// O texto que o código de verificação cobre: a lista de blocos em JSON, sempre
// na mesma ordem de chaves. Se uma letra mudar, o código muda.
export const textoParaConferir = (congelados) => JSON.stringify((congelados || []).map((b) => [
  b.t, b.a || '', (b.c || []).map((p) => [p.x, p.b ? 1 : 0, p.i ? 1 : 0, p.u ? 1 : 0]),
]));

// CTR-20261213-K7P2: a data do envio e 4 letras sorteadas (sem 0, O, 1, I).
export const LETRAS_DO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function codigoDoDocumento(diaIso, sorteio) {
  const dia = String(diaIso || '').replace(/-/g, '');
  const fim = String(sorteio || '').toUpperCase().replace(new RegExp(`[^${LETRAS_DO_CODIGO}]`, 'g'), '').slice(0, 4);
  return `CTR-${dia}-${fim.padEnd(4, 'X')}`;
}

// --- O que falta antes de mandar -------------------------------------------------

// Os dados do aluno que a venda pede na hora, e o campo de cada um. O resto
// (contrato, academia) não se preenche na venda.
export const CAMPOS_DO_CADASTRO = Object.freeze({
  'aluno.cpf': 'cpf',
  'aluno.rg': 'rg',
  'aluno.nascimento': 'birthDate',
  'aluno.email': 'email',
  'aluno.endereco': 'address',
  'responsavel.cpf': 'guardianCpf',
});

// Os campos usados que faltam, separados: os que a venda pede (`cadastro`), os
// do perfil da academia (`academia`) e os outros (`outros`, que não deveriam
// faltar). Sem modelo, nada falta. O CPF de quem assina sempre entra: sem ele
// a página não abre, mesmo que o texto não use o campo.
export function oQueFalta(blocos, valores, { menor = false } = {}) {
  const faltam = camposQueFaltam(blocos || [], valores || {});
  const doCpf = menor ? 'responsavel.cpf' : 'aluno.cpf';
  if (valores?.[doCpf] == null && !faltam.includes(doCpf)) faltam.unshift(doCpf);
  if (valores?.['aluno.nascimento'] == null && !faltam.includes('aluno.nascimento')) faltam.push('aluno.nascimento');
  const cadastro = faltam.filter((k) => CAMPOS_DO_CADASTRO[k]);
  const academia = faltam.filter((k) => CAMPOS[k]?.grupo === 'academia');
  const outros = faltam.filter((k) => !cadastro.includes(k) && !academia.includes(k));
  return { cadastro, academia, outros, nenhum: faltam.length === 0 };
}

export const listaDeCampos = (ids) => {
  const nomes = (ids || []).map((k) => nomeDoCampo(k).replace(/ do aluno$/, '').replace(/ da academia$/, ''));
  if (nomes.length <= 1) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
};

// --- A situação de um envio ------------------------------------------------------

const ms = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
};

// 'assinado', 'aguardando' (link valendo), 'vencido' (link passou dos 7 dias)
// ou 'substituido'.
export function situacaoDoEnvio(a, agora = Date.now()) {
  if (!a) return null;
  if (a.status === STATUS.ASSINADO) return 'assinado';
  if (a.status === STATUS.SUBSTITUIDO) return 'substituido';
  const ate = ms(a.expiraEm);
  return ate != null && ms(agora) > ate ? 'vencido' : 'aguardando';
}

// Bloqueado na catraca: o contrato pede a trava, o envio ainda espera e o
// prazo passou. O link vencido continua bloqueando até alguém reenviar.
export function estaBloqueado(a, agora = Date.now()) {
  if (!a || a.status !== STATUS.ENVIADO || !a.bloquear) return false;
  const desde = ms(a.bloqueiaEm);
  return desde != null && ms(agora) >= desde;
}

// O resumo que o servidor grava no contrato vendido (`assinatura`), para o
// card desenhar o selo sem ler outra coleção.
//   { ultimoId, ultimoStatus, ultimaVersao, enviadoEm, assinadoId, assinadoEm, assinadaVersao }
// O selo: "Assinado em 13/12" quando há assinatura valendo; "Não assinado"
// quando foi mandado e ninguém assinou; null quando nunca foi mandado (os
// contratos de antes da etapa 2 e os planos sem modelo).
// Com `contrato`, o selo diz quando o contrato mudou depois (`mudou`): fica
// amarelo e a janela pede o reenvio.
export function seloDaAssinatura(resumo, dataCurta, contrato = null) {
  if (!resumo || typeof resumo !== 'object') return null;
  const mudou = contratoMudouDesde(resumo, contrato);
  if (resumo.assinadoEm) {
    return { tom: mudou ? 'falta' : 'ok', texto: `Assinado em ${dataCurta(resumo.assinadoEm)}`, pendenteNovo: resumo.ultimoStatus === STATUS.ENVIADO && resumo.ultimoId !== resumo.assinadoId, mudou };
  }
  if (resumo.ultimoId) return { tom: 'falta', texto: 'Não assinado', pendenteNovo: false, mudou };
  return null;
}

// --- A mensagem ------------------------------------------------------------------

export const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '';

// O texto do WhatsApp e do e-mail. Sem dado sensível: o link abre com CPF.
export function mensagemDoContrato({ academia, nome, link, papel = 'aluno', nomeDoAluno = '' }) {
  const oi = primeiroNome(nome) ? `Olá, ${primeiroNome(nome)}!` : 'Olá!';
  const de = papel === 'responsavel' && primeiroNome(nomeDoAluno) ? ` de ${primeiroNome(nomeDoAluno)}` : '';
  return `${oi} Aqui é da ${academia}. O contrato${de} está pronto para assinar pelo celular: ${link}\n`
    + `Para abrir, use o CPF${papel === 'responsavel' ? ' do responsável' : ''} e a data de nascimento${papel === 'responsavel' ? ' do aluno' : ''}. O link vale por ${LINK_DIAS} dias.`;
}

// --- O contrato vendido nos campos -------------------------------------------------

// O contrato gravado na venda (stronix_contratos) no formato que o
// valoresDosCampos lê. As modalidades saem do plano. O desconto é a tabela
// menos o valor, como o contractDiscountOf. `noDia` troca cada instante pelo
// dia de Brasília (o servidor roda em UTC e lê as datas pelo dia local).
export function contratoParaOsCampos(contrato, plano, modalidades = [], noDia = (v) => v) {
  if (!contrato) return null;
  const ids = Array.isArray(plano?.modalityIds) ? plano.modalityIds : (plano?.modalityId ? [plano.modalityId] : []);
  const nomes = ids.map((id) => (modalidades || []).find((m) => m.id === id)?.name).filter(Boolean);
  const valor = Number(contrato.value);
  const tabela = Number(contrato.listValue);
  const meses = Number(contrato.durationMonths);
  return {
    plano: contrato.planName || plano?.name || null,
    modalidades: nomes,
    inicio: noDia(contrato.startsAt),
    fim: noDia(contrato.endsAt),
    meses: Number.isInteger(meses) && meses > 0 ? meses : null,
    valorTotal: Number.isFinite(valor) ? valor : null,
    desconto: Number.isFinite(valor) && Number.isFinite(tabela) && tabela > valor ? Math.round((tabela - valor) * 100) / 100 : 0,
    trancamentoRegra: contrato.trancamentoRegra ?? plano?.trancamento ?? null,
    adicionais: Array.isArray(contrato.adicionais) ? contrato.adicionais : [],
  };
}

// --- A página pública -------------------------------------------------------------

// O que a pessoa digita no campo da data vira "13/12/1990" enquanto digita.
export function mascaraDeData(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

// "14/12/2026 às 10:51", na hora de Brasília, para o registro da assinatura.
export function quandoAssinou(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const partes = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((p) => [p.type, p.value]));
  return `${partes.day}/${partes.month}/${partes.year} às ${partes.hour}:${partes.minute}`;
}

// Os rótulos dos dois campos de conferência: o maior de idade confere com os
// dele; o responsável, com o CPF dele e a data de nascimento do aluno.
export function rotulosDaConferencia(papel) {
  return papel === 'responsavel'
    ? { cpf: 'Seu CPF (de quem é responsável)', nascimento: 'Data de nascimento do aluno' }
    : { cpf: 'Seu CPF', nascimento: 'Sua data de nascimento' };
}

// --- Os dados que a venda pede ----------------------------------------------------

// Os campos que o passo "Contrato para assinar" pede na hora. O endereço fica
// para a aba Cadastro da ficha (são seis campos).
export const PEDIDOS_NA_VENDA = Object.freeze(['aluno.cpf', 'responsavel.cpf', 'aluno.nascimento', 'aluno.rg', 'aluno.email']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// O que a pessoa digitou no passo, conferido. Só lê os campos `pedidos` (os
// que faltam no cadastro e a venda sabe pedir). Devolve `{ valores, problema }`:
// `valores` em forma de gravar (CPF em 11 números, data AAAA-MM-DD, e-mail em
// minúsculas) e o primeiro problema, ou null.
export function lerDadosDaVenda(dados = {}, pedidos = [], hoje = null) {
  const valores = {};
  for (const k of pedidos) {
    if (!PEDIDOS_NA_VENDA.includes(k)) continue;
    const bruto = String(dados?.[k] ?? '').trim();
    if (!bruto) return { valores, problema: `Preencha: ${nomeDoCampo(k)}.` };
    if (k === 'aluno.cpf' || k === 'responsavel.cpf') {
      const d = bruto.replace(/\D/g, '');
      if (!isValidCpf(d)) return { valores, problema: `Confira o ${nomeDoCampo(k)}: o número não é um CPF válido.` };
      valores[k] = d;
    } else if (k === 'aluno.nascimento') {
      const iso = lerNascimento(bruto);
      const [a, m, dd] = iso ? iso.split('-').map(Number) : [];
      const certo = iso && m >= 1 && m <= 12 && dd >= 1 && dd <= new Date(Date.UTC(a, m, 0)).getUTCDate() && a >= 1900;
      if (!certo || (hoje && iso > hoje)) return { valores, problema: 'Confira a data de nascimento (dia/mês/ano).' };
      valores[k] = iso;
    } else if (k === 'aluno.email') {
      if (!EMAIL_RE.test(bruto)) return { valores, problema: 'Confira o e-mail.' };
      valores[k] = bruto.toLowerCase();
    } else {
      if (bruto.length > 30) return { valores, problema: 'O RG passa de 30 caracteres.' };
      valores[k] = bruto;
    }
  }
  return { valores, problema: null };
}

// --- O passo "Contrato para assinar" do Lançar contrato ----------------------------

const AVISO_DEPOIS = 'Desligue "Mandar agora" para lançar e mande depois pela ficha.';

// Os canais marcados de saída: os que o cadastro já permite. O e-mail digitado
// no passo também abre o e-mail.
export function canaisPadrao(previa) {
  return { email: Boolean(previa?.canais?.email?.pode), zap: Boolean(previa?.canais?.zap?.pode) };
}

// Os campos que o passo pede (os que faltam e a venda sabe pedir) e os que
// ficam para a ficha.
export function pedidosDoPasso(previa) {
  const cadastro = previa?.faltam?.cadastro || [];
  return { pedidos: cadastro.filter((k) => PEDIDOS_NA_VENDA.includes(k)), naFicha: cadastro.filter((k) => !PEDIDOS_NA_VENDA.includes(k)) };
}

export function emailPode(previa, dados = {}) {
  return Boolean(previa?.canais?.email?.pode) || EMAIL_RE.test(String(dados['aluno.email'] || '').trim());
}

// A frase do que falta para continuar, ou null. Com "Mandar agora" desligado
// nada falta: o contrato é lançado e vai depois pela ficha.
export function faltaDoPassoAssinatura({ previa, mandar, canais = {}, dados = {}, hoje = null } = {}) {
  if (!mandar) return null;
  if (!previa) return 'Lendo o modelo do contrato…';
  if (previa.erro) return `${previa.erro} ${AVISO_DEPOIS}`;
  if (!previa.modelo) return null;
  if (previa.faltam?.academia?.length) return `Falta no Perfil da academia: ${listaDeCampos(previa.faltam.academia)}. ${AVISO_DEPOIS}`;
  const { pedidos, naFicha } = pedidosDoPasso(previa);
  if (naFicha.length) return `Falta no cadastro: ${listaDeCampos(naFicha)}. Complete na aba Cadastro. ${AVISO_DEPOIS}`;
  const lido = lerDadosDaVenda(dados, pedidos, hoje);
  if (lido.problema) return lido.problema;
  const email = canais.email && emailPode(previa, dados);
  const zap = canais.zap && Boolean(previa.canais?.zap?.pode);
  if (!email && !zap) return 'Escolha por onde mandar: e-mail ou WhatsApp.';
  return null;
}

// O resumo do passo feito.
export function resumoDoPassoAssinatura({ previa, mandar, canais = {}, dados = {} } = {}) {
  if (!mandar || !previa?.modelo) return 'Não vai agora. Dá para mandar pela ficha.';
  const por = [canais.email && emailPode(previa, dados) ? 'e-mail' : null, canais.zap && previa.canais?.zap?.pode ? 'WhatsApp' : null].filter(Boolean);
  return `${previa.modelo.nome}, por ${por.join(' e ')}`;
}

// O aviso depois do envio: por onde foi e o que não foi.
export function textoDoEnvio(r) {
  const foi = [];
  const nao = [];
  if (r?.canais?.email) (r.canais.email.situacao === 'mandado' ? foi : nao).push('e-mail');
  if (r?.canais?.zap) (r.canais.zap.situacao === 'mandado' ? foi : nao).push('WhatsApp');
  if (!nao.length) return { tom: 'ok', texto: `Contrato para assinar mandado por ${foi.join(' e ')}.` };
  const ja = foi.length ? `Contrato mandado por ${foi.join(' e ')}. ` : '';
  return { tom: 'aviso', texto: `${ja}Pelo ${nao.join(' e pelo ')} não foi: abra a opção Assinatura do contrato, na ficha, para mandar o link.` };
}

// --- A janela "Assinatura" das opções do contrato ----------------------------------

export const ROTULO_DA_SITUACAO = Object.freeze({
  assinado: 'Assinado', aguardando: 'Esperando a assinatura', vencido: 'Link vencido', substituido: 'Trocado por um envio mais novo',
});
const SITUACAO_DO_CANAL = Object.freeze({ mandado: 'mandado', falhou: 'não foi', manual: 'não foi', mandando: 'mandando…' });

// Uma linha por envio, o mais novo primeiro, já com o que a janela mostra.
export function linhasDosEnvios(docs = [], agora = Date.now()) {
  return (docs || []).map((a) => {
    const situacao = situacaoDoEnvio(a, agora);
    const canais = [
      a.canais?.email ? { canal: 'email', nome: 'E-mail', para: a.canais.email.para, situacao: SITUACAO_DO_CANAL[a.canais.email.situacao] || a.canais.email.situacao } : null,
      a.canais?.zap ? { canal: 'zap', nome: 'WhatsApp', para: a.canais.zap.para, situacao: SITUACAO_DO_CANAL[a.canais.zap.situacao] || a.canais.zap.situacao } : null,
    ].filter(Boolean);
    return {
      id: a.id,
      codigo: a.codigo,
      versao: a.versao ?? null,
      modeloNome: a.modeloNome || '',
      situacao,
      rotulo: ROTULO_DA_SITUACAO[situacao] || '',
      enviadoEm: ms(a.enviadoEm),
      enviadoPorNome: a.enviadoPorNome || '',
      abertoEm: ms(a.abertoEm),
      aberturas: Number(a.aberturas) || 0,
      expiraEm: ms(a.expiraEm),
      bloqueado: estaBloqueado(a, agora),
      bloqueiaEm: a.bloquear ? ms(a.bloqueiaEm) : null,
      canais,
      assinatura: a.status === STATUS.ASSINADO && a.assinatura ? { ...a.assinatura, em: ms(a.assinatura.em) } : null,
      blocos: Array.isArray(a.blocos) ? a.blocos : [],
      papel: a.papel === 'responsavel' ? 'responsavel' : 'aluno',
      nome: a.nome || '',
      mensagem: typeof a.mensagem === 'string' ? a.mensagem : '',
    };
  }).sort((x, y) => (y.enviadoEm ?? Infinity) - (x.enviadoEm ?? Infinity));
}

// O endereço do link que o aluno recebeu (o mesmo que o servidor monta).
export const linkDaAssinatura = (origem, academia, id) => `${String(origem || '').replace(/\/+$/, '')}/assinar/${academia}/${id}`;

// A versão publicada do modelo é mais nova que a assinada ou a mandada: a
// janela oferece "Reenviar com a versão N". null quando não há o que oferecer.
export function versaoParaReenviar({ versaoDoModelo, assinadaVersao = null, ultimaVersao = null }) {
  const n = Number(versaoDoModelo) || 0;
  if (n < 1) return null;
  const tem = Math.max(Number(assinadaVersao) || 0, Number(ultimaVersao) || 0);
  return tem > 0 && n > tem ? n : null;
}

// --- Clientes bloqueados -------------------------------------------------------------

export const DIAS_DO_AVISO = 3;

// Os envios que esperam a assinatura com a trava da catraca: quem já passou do
// prazo (bloqueados, do mais antigo) e quem passa nos próximos dias (vão
// bloquear, do mais perto). Um aluno com dois contratos aparece uma vez por
// contrato. O link vencido continua bloqueando.
// contratoVale(contratoId) diz se o contrato ainda vale (cancelado ou vencido
// saem da lista: não há o que barrar). Sem ela, todos contam.
export function listaDeBloqueados(docs = [], agora = Date.now(), diasAntes = DIAS_DO_AVISO, contratoVale = null) {
  const hoje = ms(agora);
  const linha = (a) => ({
    id: a.id, leadId: a.leadId, contratoId: a.contratoId, nome: a.nomeDoAluno || a.nome || '', plano: a.planoNome || '',
    bloqueiaEm: ms(a.bloqueiaEm), enviadoEm: ms(a.enviadoEm), abriu: Boolean(a.abertoEm), linkVencido: situacaoDoEnvio(a, agora) === 'vencido',
    motivo: 'Contrato não assinado',
  });
  const pendentes = (docs || []).filter((a) => a?.status === STATUS.ENVIADO && a.bloquear && ms(a.bloqueiaEm) != null
    && (!contratoVale || contratoVale(a.contratoId)));
  return {
    bloqueados: pendentes.filter((a) => estaBloqueado(a, agora)).map(linha).sort((x, y) => x.bloqueiaEm - y.bloqueiaEm),
    vaoBloquear: pendentes.filter((a) => !estaBloqueado(a, agora) && ms(a.bloqueiaEm) - hoje <= diasAntes * DIA_MS).map(linha).sort((x, y) => x.bloqueiaEm - y.bloqueiaEm),
  };
}
