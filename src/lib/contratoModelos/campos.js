// Os campos de um modelo de contrato (proposta aprovada pelo Johnny em
// 14/12/2026: https://claude.ai/artifact/F3AFBcmvunhJ7TeZPhGnHf). No editor o
// campo é uma etiqueta ("Nome do aluno"); na venda ele vira o dado do aluno,
// do contrato vendido e da academia.
//
// O valor de cada campo sai de `valoresDosCampos`: texto pronto para o
// documento, '' quando o campo não se aplica (o responsável de quem não é
// menor) e null quando o dado falta no cadastro (a prévia pinta de vermelho e,
// na etapa 2, a venda pede o dado antes de mandar o link).
//
// Puro: só importa masks.js, format.js, dates.js, guardian.js,
// brazilLookups.js e contratosRegras.js, que não chegam a pacote, porque a página pública de
// assinatura (etapa 2) monta o mesmo documento no servidor.
import { formatCPF, formatPhone } from '../masks.js';
import { fmtBRL } from '../format.js';
import { addMonths, getSafeDateOrNull } from '../dates.js';
import { isMinorNow } from '../guardian.js';
import { isValidCpf } from '../brazilLookups.js';
import { duracaoTexto, trancamentoTexto } from '../contratosRegras.js';

// Os grupos e a ordem são os do painel de campos do editor. O id é o que vai
// gravado no documento: nunca troque um id publicado.
export const GRUPOS_DE_CAMPOS = Object.freeze([
  {
    id: 'aluno', nome: 'Aluno',
    campos: [
      { id: 'aluno.nome', nome: 'Nome do aluno' },
      { id: 'aluno.cpf', nome: 'CPF do aluno' },
      { id: 'aluno.rg', nome: 'RG do aluno' },
      { id: 'aluno.nascimento', nome: 'Data de nascimento' },
      { id: 'aluno.endereco', nome: 'Endereço do aluno' },
      { id: 'aluno.whatsapp', nome: 'WhatsApp do aluno' },
      { id: 'aluno.email', nome: 'E-mail do aluno' },
    ],
  },
  {
    id: 'responsavel', nome: 'Responsável, se for menor',
    campos: [
      { id: 'responsavel.nome', nome: 'Nome do responsável' },
      { id: 'responsavel.cpf', nome: 'CPF do responsável' },
      { id: 'responsavel.parentesco', nome: 'Parentesco' },
      { id: 'responsavel.telefone', nome: 'Telefone do responsável' },
    ],
  },
  {
    id: 'contrato', nome: 'Contrato vendido',
    campos: [
      { id: 'contrato.plano', nome: 'Plano' },
      { id: 'contrato.modalidades', nome: 'Modalidades' },
      { id: 'contrato.inicio', nome: 'Início' },
      { id: 'contrato.fim', nome: 'Fim' },
      { id: 'contrato.duracao', nome: 'Duração' },
      { id: 'contrato.valorTotal', nome: 'Valor total' },
      { id: 'contrato.valorMes', nome: 'Valor por mês' },
      { id: 'contrato.desconto', nome: 'Desconto' },
      { id: 'contrato.trancamento', nome: 'Regra de trancamento' },
      { id: 'contrato.adicionais', nome: 'Adicionais' },
    ],
  },
  {
    id: 'academia', nome: 'Academia',
    campos: [
      { id: 'academia.razaoSocial', nome: 'Razão social da academia' },
      { id: 'academia.nomeFantasia', nome: 'Nome da academia' },
      { id: 'academia.cnpj', nome: 'CNPJ da academia' },
      { id: 'academia.endereco', nome: 'Endereço da academia' },
      { id: 'academia.cidade', nome: 'Cidade da academia' },
    ],
  },
  {
    id: 'data', nome: 'Data',
    campos: [{ id: 'data.hoje', nome: 'Data de hoje' }],
  },
]);

export const CAMPOS = Object.freeze(Object.fromEntries(
  GRUPOS_DE_CAMPOS.flatMap((g) => g.campos.map((c) => [c.id, { ...c, grupo: g.id }])),
));

export const ehCampo = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(CAMPOS, id);
export const nomeDoCampo = (id) => CAMPOS[id]?.nome ?? id;

// Campos de dinheiro: quem importa "R$ ______" tira o "R$" da frente, porque o
// valor já sai com ele.
export const CAMPOS_EM_REAIS = Object.freeze(['contrato.valorTotal', 'contrato.valorMes', 'contrato.desconto']);

// O que a prévia diz quando o campo falta: "[RG não informado]".
export const faltaTexto = (id) => `[${nomeDoCampo(id).replace(/ do aluno$/, '').replace(/ da academia$/, '')} não informado]`;

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dois = (n) => String(n).padStart(2, '0');

// Datas do documento em dd/mm/aaaa, pela data local de quem lê. A data de
// nascimento é gravada como meia-noite de SP; o dia local basta.
export function dataCurta(valor) {
  const d = getSafeDateOrNull(valor);
  return d ? `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}` : null;
}
export function dataPorExtenso(valor) {
  const d = getSafeDateOrNull(valor);
  return d ? `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}` : null;
}

const texto = (v) => {
  const s = typeof v === 'string' ? v.trim() : (v == null ? '' : String(v).trim());
  return s || null;
};

// "Rua Padre Chagas, 215, ap. 302, Moinhos de Vento, Porto Alegre/RS".
// Sem rua, número e cidade, falta: um endereço pela metade não serve no contrato.
export function enderecoTexto(a) {
  if (!a || typeof a !== 'object') return null;
  const rua = texto(a.street);
  const numero = texto(a.number);
  const cidade = texto(a.city);
  if (!rua || !numero || !cidade) return null;
  const uf = texto(a.state);
  return [rua, numero, texto(a.complement), texto(a.neighborhood), uf ? `${cidade}/${uf}` : cidade]
    .filter(Boolean).join(', ');
}

const reais = (v) => (typeof v === 'number' && Number.isFinite(v) ? fmtBRL(v) : null);

// O contrato de exemplo da prévia: o plano escolhido começando hoje, pelo
// valor de tabela. Na venda (etapa 2) o contrato é o lançado.
export function contratoDeExemplo(plano, modalidades = [], hoje = new Date()) {
  if (!plano) return null;
  const meses = Number(plano.durationMonths) > 0 ? Number(plano.durationMonths) : 1;
  const inicio = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  // O fim é o início mais a duração, a mesma conta da venda (endsAt).
  const fim = addMonths(inicio, meses);
  const ids = Array.isArray(plano.modalityIds) ? plano.modalityIds : (plano.modalityId ? [plano.modalityId] : []);
  const nomes = ids.map((id) => (modalidades || []).find((m) => m.id === id)?.name).filter(Boolean);
  const valor = typeof plano.value === 'number' ? plano.value : Number(plano.value);
  return {
    plano: plano.name || null,
    modalidades: nomes,
    inicio,
    fim,
    meses,
    valorTotal: Number.isFinite(valor) ? valor : null,
    desconto: 0,
    trancamentoRegra: plano.trancamento ?? null,
    adicionais: [],
  };
}

// lead: o documento do lead (como o app lê); contrato: o do contratoDeExemplo
// ou, na etapa 2, o vendido; academia: { razaoSocial, nomeFantasia, cnpj,
// endereco, cidade }.
export function valoresDosCampos({ lead = null, contrato = null, academia = null, hoje = new Date() } = {}) {
  const l = lead || {};
  const menor = lead ? isMinorNow(lead, hoje) : false;
  const g = l.guardian || {};
  const c = contrato || {};
  const a = academia || {};
  const meses = Number(c.meses) > 0 ? Number(c.meses) : null;
  const total = typeof c.valorTotal === 'number' ? c.valorTotal : null;
  const adicionais = Array.isArray(c.adicionais) ? c.adicionais : [];
  return {
    'aluno.nome': texto(l.name),
    // CPF incompleto ou errado conta como falta: a página de assinar abre com
    // ele, e com número faltando ninguém abriria (code review de 15/12/2026).
    'aluno.cpf': isValidCpf(l.cpf) ? formatCPF(l.cpf) : null,
    'aluno.rg': texto(l.rg),
    'aluno.nascimento': dataCurta(l.birthDate),
    'aluno.endereco': enderecoTexto(l.address),
    'aluno.whatsapp': texto(l.whatsapp) ? formatPhone(l.whatsapp) : null,
    'aluno.email': texto(l.email),
    'responsavel.nome': menor ? texto(g.name) : '',
    // O CPF do responsável mora fora do mapa `guardian`, que o cadastro
    // regrava inteiro (buildGuardianPatch): no campo `guardianCpf` do lead.
    'responsavel.cpf': menor ? (isValidCpf(l.guardianCpf) ? formatCPF(l.guardianCpf) : null) : '',
    'responsavel.parentesco': menor ? texto(g.relationship) : '',
    'responsavel.telefone': menor ? (texto(g.phone) ? formatPhone(g.phone) : null) : '',
    'contrato.plano': texto(c.plano),
    'contrato.modalidades': Array.isArray(c.modalidades) && c.modalidades.length ? c.modalidades.join(', ') : null,
    'contrato.inicio': dataCurta(c.inicio),
    'contrato.fim': dataCurta(c.fim),
    'contrato.duracao': meses ? duracaoTexto(meses) : null,
    'contrato.valorTotal': reais(total),
    'contrato.valorMes': total != null && meses ? fmtBRL(Math.round((total / meses) * 100) / 100) : null,
    'contrato.desconto': contrato ? fmtBRL(Number(c.desconto) || 0) : null,
    'contrato.trancamento': contrato ? trancamentoTexto(regraDoTexto(c.trancamentoRegra)).replace(/^Até/, 'até').replace(/^Sem limite$/, 'sem limite').replace(/^Não tranca$/, 'não permite trancamento') : null,
    'contrato.adicionais': contrato ? (adicionais.length ? adicionais.map((x) => x.nome).filter(Boolean).join(', ') : 'nenhum') : null,
    'academia.razaoSocial': texto(a.razaoSocial),
    'academia.nomeFantasia': texto(a.nomeFantasia) || texto(a.razaoSocial),
    'academia.cnpj': texto(a.cnpj),
    'academia.endereco': texto(a.endereco),
    'academia.cidade': texto(a.cidade),
    'data.hoje': dataPorExtenso(hoje),
  };
}

// A regra de trancamento gravada no plano ({ permite, maxDias, maxVezes }) no
// formato que o trancamentoTexto lê. Ausente é sem limite.
function regraDoTexto(t) {
  if (!t || typeof t !== 'object') return { permite: true, maxDias: null, maxVezes: null };
  if (t.permite === false) return { permite: false };
  const n = (v) => (Number.isInteger(v) && v > 0 ? v : null);
  return { permite: true, maxDias: n(t.maxDias), maxVezes: n(t.maxVezes) };
}

// O perfil da academia (readTenantProfile, de src/lib/gymProfile.js) no
// formato dos campos.
export function academiaDoPerfil(perfil, nomeDaAcademia = '') {
  const p = perfil || {};
  const t = (k) => texto(p[k]);
  const cidade = t('city');
  const uf = t('state');
  const rua = t('street');
  const numero = t('number');
  const endereco = rua && numero && cidade
    ? [rua, numero, t('complement'), t('neighborhood'), uf ? `${cidade}/${uf}` : cidade].filter(Boolean).join(', ')
    : null;
  return {
    razaoSocial: t('legalName'),
    nomeFantasia: t('tradeName') || texto(nomeDaAcademia),
    cnpj: t('cnpjCpf'),
    endereco,
    cidade,
  };
}
