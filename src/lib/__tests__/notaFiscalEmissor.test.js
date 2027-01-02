import { describe, it, expect } from 'vitest';
import {
  CAMPOS_DA_REFORMA, codigoIbgeDe, erroDoEmissor, horaDaEmissao, justificativaDe, pedidoDaNota, refDaNota, REF_RE, situacaoNoEmissor,
} from '../notaFiscal/emissor.js';
import { configNotaFiscal } from '../notaFiscal/config.js';

const config = configNotaFiscal({ notaFiscal: { ligada: true, desde: '2026-12-01', cnpj: '11222333000181', codigoTributacao: '060401' } });
const nota = { emitirEm: '2026-12-20', valorCentavos: 19990, descricao: 'Mensalidade Plano Anual, parcela 1 de 1.' };
const tomador = {
  nome: 'Ana Souza', cpf: '52998224725', papel: 'aluno', aluno: 'Ana Souza', telefone: '51999998888', codigoMunicipio: '4314902',
  endereco: { cep: '90010150', rua: 'Rua dos Andradas', numero: '100', complemento: '', bairro: 'Centro Histórico' },
};
const agora = new Date('2026-12-22T13:30:00Z');

describe('o pedido da nota', () => {
  it('leva o tomador, o serviço, o valor em reais e a competência do dia em que o dinheiro entrou', () => {
    const p = pedidoDaNota({ nota, tomador, config, hoje: '2026-12-22', agora });
    expect(p).toMatchObject({
      data_emissao: '2026-12-22T10:28:00-03:00',
      data_competencia: '2026-12-20',
      cnpj_prestador: '11222333000181',
      codigo_municipio_emissora: 4314902,
      codigo_opcao_simples_nacional: 3,
      regime_tributario_simples_nacional: 1,
      cpf_tomador: '52998224725',
      razao_social_tomador: 'Ana Souza',
      codigo_municipio_tomador: 4314902,
      cep_tomador: '90010150',
      logradouro_tomador: 'Rua dos Andradas',
      numero_tomador: '100',
      bairro_tomador: 'Centro Histórico',
      telefone_tomador: '51999998888',
      descricao_servico: 'Mensalidade Plano Anual, parcela 1 de 1.',
      codigo_tributacao_nacional_iss: '060401',
      valor_servico: 199.9,
      indicador_total_tributacao: 0,
    });
    expect(p).not.toHaveProperty('email_tomador');
    expect(p).not.toHaveProperty('complemento_tomador');
    expect(p).not.toHaveProperty('ibs_cbs_situacao_tributaria');
    expect(p).not.toHaveProperty('inscricao_municipal_prestador');
    expect(Object.values(p).includes(undefined)).toBe(false);
  });
  it('a competência nunca passa de hoje, e o percentual do Simples troca o indicador', () => {
    const p = pedidoDaNota({ nota: { ...nota, emitirEm: '2027-01-15' }, tomador, config: { ...config, percentualSimples: 8.5 }, hoje: '2026-12-22', agora });
    expect(p.data_competencia).toBe('2026-12-22');
    expect(p.percentual_total_tributos_simples_nacional).toBe(8.5);
    expect(p).not.toHaveProperty('indicador_total_tributacao');
  });
  it('no nome do responsável, o texto diz para qual aluno é o serviço, sem passar do limite', () => {
    const doResponsavel = { ...tomador, nome: 'Carla Lima', papel: 'responsavel', aluno: 'Pedro Lima' };
    const texto = (descricao) => pedidoDaNota({ nota: { ...nota, descricao }, tomador: doResponsavel, config, hoje: '2026-12-22', agora }).descricao_servico;
    expect(texto('Mensalidade.')).toBe('Mensalidade. Serviço prestado a Pedro Lima, menor de idade.');
    expect(texto('a'.repeat(1200))).toHaveLength(1000);
    expect(texto('a'.repeat(1200))).toMatch(/Pedro Lima, menor de idade\.$/);
  });
  it('sem telefone a nota vai do mesmo jeito', () => {
    expect(pedidoDaNota({ nota, tomador: { ...tomador, telefone: null }, config, hoje: '2026-12-22', agora })).not.toHaveProperty('telefone_tomador');
  });
  // A primeira nota do ensaio (24/12/2026) foi recusada: "Element 'serv': This
  // element is not expected. Expected is ( indDest )".
  it('diz em toda nota que quem paga é quem recebe, antes e depois de janeiro de 2027', () => {
    const em = (dia) => pedidoDaNota({ nota: { ...nota, emitirEm: dia }, tomador, config, hoje: dia, agora });
    expect(em('2026-12-24').indicador_destinatario).toBe(0);
    expect(em('2027-01-04').indicador_destinatario).toBe(0);
  });
  it('os campos do IBS e da CBS entram pela competência, a partir de janeiro de 2027', () => {
    const em = (emitirEm, hoje) => pedidoDaNota({ nota: { ...nota, emitirEm }, tomador, config, hoje, agora });
    expect(em('2027-01-04', '2027-01-04')).toMatchObject(CAMPOS_DA_REFORMA);
    // A nota de dezembro mandada em janeiro é de dezembro.
    expect(em('2026-12-31', '2027-01-04')).not.toHaveProperty('ibs_cbs_situacao_tributaria');
  });
  it('o código do município sai da resposta do emissor ou do ViaCEP', () => {
    expect(codigoIbgeDe({ codigo_ibge: 4314902 })).toBe('4314902');
    expect(codigoIbgeDe({ ibge: '4314902' })).toBe('4314902');
    expect(codigoIbgeDe({ erro: 'true' })).toBe(null);
    expect(codigoIbgeDe(null)).toBe(null);
  });
  it('MEI não leva o regime do Simples', () => {
    expect(pedidoDaNota({ nota, tomador, config: { ...config, opcaoSimples: 2 }, hoje: '2026-12-22', agora })).not.toHaveProperty('regime_tributario_simples_nacional');
  });
  it('a hora é a de Brasília, também perto da meia-noite', () => {
    expect(horaDaEmissao(new Date('2026-12-23T01:05:09Z'))).toBe('2026-12-22T22:05:09-03:00');
  });
  it('a referência é uma por parte e só tem letra e número', () => {
    expect(refDaNota('Abc123', 1)).toBe('Abc123p1');
    expect(refDaNota('Abc123', 11)).not.toBe(refDaNota('Abc123', 1));
    expect(refDaNota('ger_a-1', 2)).toMatch(REF_RE);
  });
  it('a justificativa passa do mínimo da prefeitura e cabe no máximo', () => {
    expect(justificativaDe('x').length).toBeGreaterThanOrEqual(15);
    expect(justificativaDe('').length).toBeGreaterThanOrEqual(15);
    expect(justificativaDe('a'.repeat(400))).toHaveLength(255);
  });
});

describe('a resposta do emissor', () => {
  it('autorizada: número, código, PDF e o XML com o endereço do emissor', () => {
    const r = situacaoNoEmissor({
      status: 'autorizado', numero: '42', codigo_verificacao: 'ABC', url: 'https://nfse.gov/42', url_danfse: 'https://f.com/42.pdf', caminho_xml_nota_fiscal: '/arquivos/42.xml',
    }, 'https://api.focusnfe.com.br');
    expect(r).toEqual({
      situacao: 'autorizada',
      dados: { numero: '42', codigoVerificacao: 'ABC', url: 'https://nfse.gov/42', pdfUrl: 'https://f.com/42.pdf', xmlUrl: 'https://api.focusnfe.com.br/arquivos/42.xml' },
    });
  });
  it('endereço que não é https não passa', () => {
    const { dados } = situacaoNoEmissor({ status: 'autorizado', url: 'javascript:alert(1)', url_danfse: 'http://x' }, 'https://s');
    expect(dados).toMatchObject({ url: null, pdfUrl: null, xmlUrl: null });
  });
  it('as outras situações', () => {
    expect(situacaoNoEmissor({ status: 'processando_autorizacao' }).situacao).toBe('processando');
    expect(situacaoNoEmissor({ status: 'cancelado' }).situacao).toBe('cancelada');
    expect(situacaoNoEmissor({ status: 'negado', mensagem: 'x' }).situacao).toBe('erro');
    expect(situacaoNoEmissor(null).situacao).toBe('desconhecida');
    expect(situacaoNoEmissor({ status: 'novo' }).situacao).toBe('desconhecida');
  });
  it('o erro junta mensagem e correção e esconde CPF e CNPJ', () => {
    expect(erroDoEmissor({ erros: [{ codigo: 'E12', mensagem: 'CPF 52998224725 inválido.', correcao: 'Confira o cadastro.' }] }))
      .toEqual({ codigo: 'E12', mensagem: 'CPF [número] inválido. Confira o cadastro.' });
    expect(erroDoEmissor({ codigo: 'nao', mensagem: 'Recusado' })).toEqual({ codigo: 'nao', mensagem: 'Recusado' });
    expect(erroDoEmissor(null).mensagem).toMatch(/sem dizer o motivo/);
  });
});
