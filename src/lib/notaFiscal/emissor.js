// src/lib/notaFiscal/emissor.js
// A língua do emissor (Focus NFe, NFS-e Nacional): o que vai no pedido de cada
// nota e como se lê a resposta (spec
// docs/superpowers/specs/2026-12-16-nota-fiscal-design.md). Puro e sem import:
// quem faz a rede é api/_focusNfe.js, e quem grava, api/_notaFiscal.js. Trocar
// de emissor é trocar este arquivo e o _focusNfe.js.
//
// Documentação lida em 22/12/2026: doc.focusnfe.com.br (NFSe Nacional) e
// campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html. O número e a série
// da DPS ficam com o emissor. Eles e os campos do IBS e da CBS (lidos em
// 23/12/2026) se conferem no ensaio, antes de emitir de verdade.

// A referência da nota no emissor: letras e números, única por nota. Repetir o
// envio com a mesma referência nunca cria duas notas.
export const refDaNota = (comprovanteId, parte) => `${String(comprovanteId).replace(/[^A-Za-z0-9]/g, '')}p${parte}`;
export const REF_RE = /^[A-Za-z0-9]{1,60}$/;

const pad = (n) => String(n).padStart(2, '0');

// "2026-12-22T10:30:00-03:00", no relógio de Brasília (sem horário de verão).
export function horaDaEmissao(instante) {
  const d = new Date(instante.getTime() - 3 * 3600000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}-03:00`;
}

// Os campos do IBS e da CBS, obrigatórios também no Simples para a competência
// de janeiro de 2027 em diante. Só dizem como o serviço é tributado: a conta é
// do sistema nacional. O indicador_destinatario não está aqui: desde o leiaute
// de 24/11/2026 ele vai em toda nota, fora do grupo do IBS e da CBS.
export const REFORMA_DESDE = '2027-01-01';
export const CAMPOS_DA_REFORMA = Object.freeze({
  finalidade_emissao: 0, // nota normal
  consumidor_final: 1, // o aluno usa o serviço, não revende
  codigo_indicador_operacao: '030101', // serviço prestado no endereço da academia
  ibs_cbs_situacao_tributaria: '000', // tributação integral
  ibs_cbs_classificacao_tributaria: '000001',
});

// O texto da nota. No nome do responsável, ela precisa dizer para quem é o
// serviço (contador da STRONIX, 23/12/2026).
function textoDoServico(nota, tomador) {
  const menor = tomador.papel === 'responsavel' && tomador.aluno ? ` Serviço prestado a ${tomador.aluno}, menor de idade.` : '';
  return `${nota.descricao.slice(0, 1000 - menor.length)}${menor}`;
}

// O endereço do tomador vai inteiro, com o código do IBGE do município (o
// emissor não aceita o endereço sem ele).
function enderecoNoPedido({ endereco: e, codigoMunicipio }) {
  return {
    codigo_municipio_tomador: Number(codigoMunicipio),
    cep_tomador: e.cep,
    logradouro_tomador: e.rua.slice(0, 255),
    numero_tomador: e.numero.slice(0, 60),
    ...(e.complemento ? { complemento_tomador: e.complemento.slice(0, 156) } : {}),
    bairro_tomador: e.bairro.slice(0, 60),
  };
}

// O código do IBGE na resposta de uma consulta de CEP: a do emissor
// (codigo_ibge) ou a do ViaCEP (ibge).
export function codigoIbgeDe(corpo) {
  const d = String(corpo?.codigo_ibge ?? corpo?.ibge ?? '').replace(/\D/g, '');
  return /^\d{7}$/.test(d) ? d : null;
}

// O pedido de emissão. A competência é o dia em que o dinheiro entrou, nunca
// depois de hoje. A hora da emissão vai dois minutos atrás, porque a prefeitura
// recusa a nota com hora à frente do relógio dela. `comInscricao` false deixa a
// inscrição municipal de fora (ver inscricaoPedida).
export function pedidoDaNota({ nota, tomador, config, hoje, agora, comInscricao = true }) {
  const competencia = nota.emitirEm < hoje ? nota.emitirEm : hoje;
  return {
    data_emissao: horaDaEmissao(new Date(agora.getTime() - 2 * 60000)),
    data_competencia: competencia,
    codigo_municipio_emissora: Number(config.codigoMunicipio),
    cnpj_prestador: config.cnpj,
    ...(comInscricao && config.inscricaoMunicipal ? { inscricao_municipal_prestador: config.inscricaoMunicipal } : {}),
    codigo_opcao_simples_nacional: config.opcaoSimples,
    ...(config.opcaoSimples === 3 ? { regime_tributario_simples_nacional: config.regimeSimples } : {}),
    regime_especial_tributacao: 0,
    cpf_tomador: tomador.cpf,
    razao_social_tomador: tomador.nome.slice(0, 150),
    ...enderecoNoPedido(tomador),
    ...(tomador.telefone ? { telefone_tomador: tomador.telefone } : {}),
    indicador_destinatario: 0, // quem paga é quem recebe a nota
    codigo_municipio_prestacao: Number(config.codigoMunicipio),
    codigo_tributacao_nacional_iss: config.codigoTributacao,
    ...(config.codigoNbs ? { codigo_nbs: config.codigoNbs } : {}),
    descricao_servico: textoDoServico(nota, tomador),
    valor_servico: nota.valorCentavos / 100,
    tributacao_iss: 1,
    tipo_retencao_iss: 1,
    ...(config.opcaoSimples === 3 && config.percentualSimples
      ? { percentual_total_tributos_simples_nacional: config.percentualSimples }
      : { indicador_total_tributacao: 0 }),
    ...(competencia >= REFORMA_DESDE ? CAMPOS_DA_REFORMA : {}),
  };
}

// O texto que vai à prefeitura no cancelamento.
export const justificativaDe = (motivo) => `Cancelamento: ${String(motivo || '').trim() || 'pedido da academia'}`.slice(0, 255);

// Uma mensagem de erro do emissor pronta para a tela e para o banco: sem CPF
// nem CNPJ inteiro, e curta.
const limpa = (t) => String(t ?? '').replace(/\d{11,}/g, '[número]').replace(/\s+/g, ' ').trim().slice(0, 300);

// { codigo, mensagem } da recusa ({ codigo, mensagem } ou { erros: [...] }).
export function erroDoEmissor(corpo, padrao = 'O emissor recusou a nota sem dizer o motivo.') {
  const c = corpo && typeof corpo === 'object' ? corpo : {};
  const lista = Array.isArray(c.erros) ? c.erros.filter((e) => e && typeof e === 'object') : [];
  const textos = lista
    .map((e) => limpa([e.mensagem, e.correcao].filter(Boolean).join(' ')))
    .filter(Boolean);
  return {
    codigo: limpa(lista[0]?.codigo ?? c.codigo).slice(0, 60) || null,
    mensagem: textos.join(' ').slice(0, 300) || limpa(c.mensagem) || padrao,
  };
}

// A inscrição municipal só pode ir quando a prefeitura registrou a academia no
// cadastro nacional de contribuintes (CNC): sem o registro a nota com ela é
// recusada (E0120), e com o registro a nota sem ela é que é (E0116). Só a
// resposta diz em qual caso a academia está. Devolve true quando a recusa pede a
// inscrição, false quando pede para tirar e null quando é outro assunto.
export function inscricaoPedida({ codigo, mensagem } = {}) {
  if (codigo === 'E0120' || /IM do prestador não deve ser informad/i.test(mensagem || '')) return false;
  if (codigo === 'E0116' || /A IM deve ser informada para o emitente prestador/i.test(mensagem || '')) return true;
  return null;
}

// O emissor ainda não terminou a tentativa anterior com a mesma referência. É
// passageiro: a nota espera e vai de novo depois.
export const aindaProcessando = ({ codigo, mensagem } = {}) => /em[ _]processamento/i.test(`${codigo || ''} ${mensagem || ''}`);

const texto = (v, max = 500) => (v == null || v === '' ? null : String(v).slice(0, max));
const https = (v) => (typeof v === 'string' && v.startsWith('https://') ? v.slice(0, 500) : null);

// A situação da nota na resposta do emissor:
// { situacao: 'processando' | 'autorizada' | 'cancelada' | 'erro' | 'desconhecida', ... }.
// O XML vem como caminho, e o endereço dele é o do servidor do emissor.
export function situacaoNoEmissor(corpo, servidor = '') {
  const c = corpo && typeof corpo === 'object' ? corpo : {};
  switch (c.status) {
    case 'processando_autorizacao':
      return { situacao: 'processando' };
    case 'autorizado':
    case 'cancelado':
      return {
        situacao: c.status === 'autorizado' ? 'autorizada' : 'cancelada',
        dados: {
          numero: texto(c.numero, 60),
          codigoVerificacao: texto(c.codigo_verificacao, 100),
          url: https(c.url),
          pdfUrl: https(c.url_danfse) ?? https(c.url),
          xmlUrl: https(c.caminho_xml_nota_fiscal)
            ?? (String(c.caminho_xml_nota_fiscal || '').startsWith('/') ? https(`${servidor}${c.caminho_xml_nota_fiscal}`) : null),
        },
      };
    case 'erro_autorizacao':
    case 'negado':
      return { situacao: 'erro', erro: erroDoEmissor(c) };
    default:
      return { situacao: 'desconhecida' };
  }
}
