import { describe, it, expect } from 'vitest';
import {
  SEM_NOTA,
  STATUS_NOTA,
  podeMudar,
  diaUtil,
  diaDoRepasse,
  valorDoRecebimento,
  dividir,
  partesDoRecebimento,
  idDaNota,
  tomadorDaNota,
  tomadorParaGravar,
  camposDaDescricao,
  descricaoDaNota,
  notasDoComprovante,
  notasQueChegaram,
  oQueFazerAoDesfazer,
  situacaoTexto,
  resumoDasPartes,
  CHAVES_DA_NOTA,
} from '../notaFiscal/notas.js';
import { configNotaFiscal } from '../notaFiscal/config.js';

const CPF_OK = '52998224725';
const S = STATUS_NOTA;

describe('dia do repasse', () => {
  it('sábado e domingo passam para a segunda', () => {
    expect(diaUtil('2027-02-13')).toBe('2027-02-15'); // sábado
    expect(diaUtil('2027-02-14')).toBe('2027-02-15'); // domingo
    expect(diaUtil('2027-02-12')).toBe('2027-02-12'); // sexta
  });
  it('a primeira parte cai 30 dias depois da venda e as outras de 30 em 30', () => {
    expect(diaDoRepasse('2026-12-16', 1)).toBe('2027-01-15');
    expect(diaDoRepasse('2026-12-16', 2)).toBe('2027-02-15'); // 14/02 é domingo
    expect(diaDoRepasse('2026-12-16', 3)).toBe('2027-03-16');
    expect(diaDoRepasse('2026-12-16', 1, { primeiroDias: 0, intervaloDias: 30 })).toBe('2026-12-16');
  });
});

describe('valor e divisão', () => {
  const comprovante = {
    itens: [
      { valorCentavos: 15000, multaCentavos: 300, jurosCentavos: 45 },
      { valorCentavos: 15000 },
    ],
  };
  it('a nota leva o que entrou, com ou sem multa e juros', () => {
    expect(valorDoRecebimento(comprovante, true)).toBe(30345);
    expect(valorDoRecebimento(comprovante)).toBe(30000);
    expect(valorDoRecebimento(null)).toBe(0);
  });
  it('divide em partes iguais com o resto na primeira', () => {
    expect(dividir(100003, 10)).toEqual([10003, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000, 10000]);
    expect(dividir(500, 1)).toEqual([500]);
  });
});

describe('partesDoRecebimento', () => {
  it('Pix: uma nota no dia do recebimento, com o valor inteiro', () => {
    expect(partesDoRecebimento({ valorCentavos: 19990, forma: 'Pix', data: '2026-12-16' })).toEqual([
      { parte: 1, partes: 1, valorCentavos: 19990, emitirEm: '2026-12-16' },
    ]);
  });
  it('crédito em 10x: dez notas, uma em cada repasse, nunca a nota cheia na venda', () => {
    const partes = partesDoRecebimento({ valorCentavos: 100003, forma: 'Cartão de crédito', vezesCartao: 10, data: '2026-12-16' });
    expect(partes).toHaveLength(10);
    expect(partes.reduce((s, p) => s + p.valorCentavos, 0)).toBe(100003);
    expect(partes[0]).toEqual({ parte: 1, partes: 10, valorCentavos: 10003, emitirEm: '2027-01-15' });
    expect(partes[1]).toMatchObject({ parte: 2, valorCentavos: 10000, emitirEm: '2027-02-15' });
    expect(partes.every((p) => p.emitirEm > '2026-12-16')).toBe(true);
  });
  it('crédito 1x também espera o repasse', () => {
    expect(partesDoRecebimento({ valorCentavos: 5000, forma: 'Cartão de crédito', vezesCartao: 1, data: '2026-12-16' })).toEqual([
      { parte: 1, partes: 1, valorCentavos: 5000, emitirEm: '2027-01-15' },
    ]);
  });
  it('não cria parte de menos de um centavo', () => {
    const partes = partesDoRecebimento({ valorCentavos: 5, forma: 'Cartão de crédito', vezesCartao: 10, data: '2026-12-16' });
    expect(partes.map((p) => p.valorCentavos)).toEqual([1, 1, 1, 1, 1]);
    expect(partes[0].partes).toBe(5);
  });
  it('débito sai no dia, como dinheiro', () => {
    expect(partesDoRecebimento({ valorCentavos: 100, forma: 'Cartão de débito', vezesCartao: 1, data: '2026-12-19' })[0].emitirEm).toBe('2026-12-19');
  });
  it('sem valor ou sem data, nada', () => {
    expect(partesDoRecebimento({ valorCentavos: 0, forma: 'Pix', data: '2026-12-16' })).toEqual([]);
    expect(partesDoRecebimento({ valorCentavos: 100, forma: 'Pix', data: '16/12/2026' })).toEqual([]);
  });
});

describe('tomadorDaNota', () => {
  const agora = new Date('2026-12-16T12:00:00Z');
  const address = { cep: '90010-150', street: ' Rua dos  Andradas ', number: '100', complement: 'ap 12', neighborhood: 'Centro Histórico', city: 'Porto Alegre', state: 'RS' };
  const endereco = { cep: '90010150', rua: 'Rua dos Andradas', numero: '100', complemento: 'ap 12', bairro: 'Centro Histórico' };
  it('adulto: o próprio aluno, com o endereço e o telefone', () => {
    expect(tomadorDaNota({ name: 'Ana Souza', cpf: '529.982.247-25', whatsapp: '+55 (51) 98888-7777', address }, agora))
      .toEqual({ nome: 'Ana Souza', cpf: CPF_OK, papel: 'aluno', aluno: 'Ana Souza', endereco, telefone: '51988887777' });
  });
  it('menor: o responsável, com o CPF dele', () => {
    const lead = {
      name: 'Pedro',
      cpf: '',
      isMinor: true,
      birthDate: new Date('2015-05-10T03:00:00Z'),
      guardian: { name: 'Carla Lima', phone: '51999998888' },
      guardianCpf: CPF_OK,
      address,
    };
    expect(tomadorDaNota(lead, agora)).toEqual({ nome: 'Carla Lima', cpf: CPF_OK, papel: 'responsavel', aluno: 'Pedro', endereco, telefone: '51999998888' });
  });
  it('diz o que falta', () => {
    expect(tomadorDaNota({ name: 'Ana' }, agora)).toEqual({ papel: 'aluno', problema: 'Falta o CPF do aluno.' });
    expect(tomadorDaNota({ name: 'Ana', cpf: '11111111111' }, agora).problema).toBe('O CPF do aluno está errado.');
    const menorSemCpf = { name: 'Pedro', isMinor: true, guardian: { name: 'Carla', phone: '51999998888' } };
    expect(tomadorDaNota(menorSemCpf, agora)).toEqual({ papel: 'responsavel', problema: 'Falta o CPF do responsável.' });
    expect(tomadorDaNota({ cpf: CPF_OK }, agora).problema).toBe('Falta o nome do aluno.');
  });
  it('sem o endereço completo a nota espera; sem telefone, não', () => {
    const ana = { name: 'Ana', cpf: CPF_OK, whatsapp: '51988887777', address };
    expect(tomadorDaNota({ ...ana, address: null }, agora).problema).toBe('Falta no endereço do aluno: CEP, rua, número e bairro.');
    expect(tomadorDaNota({ ...ana, address: { ...address, cep: '9001' } }, agora).problema).toBe('Falta no endereço do aluno: CEP.');
    expect(tomadorDaNota({ ...ana, whatsapp: '' }, agora)).toMatchObject({ telefone: null, endereco });
  });
  it('o documento guarda só o final do CPF', () => {
    expect(tomadorParaGravar({ nome: 'Ana', cpf: CPF_OK, papel: 'aluno' })).toEqual({ nome: 'Ana', papel: 'aluno', cpfFinal: '4725' });
    expect(tomadorParaGravar({ problema: 'x' })).toBe(null);
  });
});

describe('texto da nota', () => {
  const comprovante = {
    plano: 'Plano Anual',
    aluno: 'Ana Souza',
    itens: [{ rotulo: '3/10', vencimento: '2027-02-10', valorCentavos: 15000 }],
  };
  it('troca os campos do modelo', () => {
    const v = camposDaDescricao({ comprovante, parte: 2, partes: 10 });
    expect(v).toEqual({
      plano: 'Plano Anual',
      parcela: 'parcela 3 de 10',
      vencimento: '10/02/2027',
      aluno: 'Ana Souza',
      repasse: ', repasse 2 de 10 do cartão',
    });
    expect(descricaoDaNota('Mensalidade {plano}, {parcela}{repasse}.', v)).toBe(
      'Mensalidade Plano Anual, parcela 3 de 10, repasse 2 de 10 do cartão.',
    );
  });
  it('sem repasse, sem a vírgula sobrando; campo desconhecido fica como está', () => {
    const v = camposDaDescricao({ comprovante });
    expect(descricaoDaNota(undefined, v)).toBe('Serviços de condicionamento físico na academia. Plano Anual, parcela 3 de 10.');
    expect(descricaoDaNota('Aula de {modalidade} para {aluno}', v)).toBe('Aula de {modalidade} para Ana Souza');
  });
  it('várias parcelas no mesmo recebimento e o Restante', () => {
    expect(camposDaDescricao({ comprovante: { itens: [{ rotulo: '1/3' }, { rotulo: '2/3' }] } }).parcela).toBe('2 parcelas');
    expect(camposDaDescricao({ comprovante: { itens: [{ rotulo: 'Restante' }] } }).parcela).toBe('restante');
  });
});

describe('notasDoComprovante', () => {
  const config = configNotaFiscal({ notaFiscal: { ligada: true, desde: '2026-12-01', cnpj: '11222333000181', codigoTributacao: '060401' } });
  const base = {
    tenantId: 'stronix-crm-app',
    leadId: 'lead1',
    contratoId: 'c1',
    status: 'valido',
    plano: 'Plano Anual',
    aluno: 'Ana Souza',
    itens: [{ tituloId: 't1', rotulo: '1/1', valorCentavos: 120000, multaCentavos: 0, jurosCentavos: 0 }],
    tituloIds: ['t1'],
    forma: 'Cartão de crédito',
    vezesCartao: 10,
    data: '2026-12-16',
    donoAuthUid: 'uid-ana',
  };

  it('cartão 10x: dez notas agendadas com id fixo por parte e as chaves da spec', () => {
    const { notas, motivo } = notasDoComprovante({ comprovanteId: 'cmp1', comprovante: base, config, hoje: '2026-12-16' });
    expect(motivo).toBeUndefined();
    expect(notas).toHaveLength(10);
    expect(notas.map((n) => n.id)).toEqual(Array.from({ length: 10 }, (_, i) => idDaNota('cmp1', i + 1)));
    expect(notas.every((n) => n.doc.status === S.AGENDADA)).toBe(true);
    expect(notas[0].doc).toMatchObject({ valorCentavos: 12000, emitirEm: '2027-01-15', parte: 1, partes: 10, donoAuthUid: 'uid-ana' });
    // Sem as horas do servidor, que quem grava põe.
    const chaves = CHAVES_DA_NOTA.filter((k) => k !== 'criadoEm' && k !== 'atualizadoEm');
    expect(Object.keys(notas[0].doc).sort()).toEqual([...chaves].sort());
  });
  it('Pix de hoje ou com data passada já sai pendente', () => {
    const pix = { ...base, forma: 'Pix', vezesCartao: 1, data: '2026-12-10' };
    const { notas } = notasDoComprovante({ comprovanteId: 'cmp2', comprovante: pix, config, hoje: '2026-12-16' });
    expect(notas).toHaveLength(1);
    expect(notas[0].doc.status).toBe(S.PENDENTE);
  });
  it('os motivos de não sair nota', () => {
    const args = { comprovanteId: 'x', comprovante: base, config, hoje: '2026-12-16' };
    expect(notasDoComprovante({ ...args, config: configNotaFiscal({}) }).motivo).toBe('desligada');
    expect(notasDoComprovante({ ...args, comprovante: { ...base, status: 'cancelado' } }).motivo).toBe('cancelado');
    expect(notasDoComprovante({ ...args, lead: { teste: true } }).motivo).toBe('teste');
    expect(notasDoComprovante({ ...args, contrato: { teste: true } }).motivo).toBe('teste');
    expect(notasDoComprovante({ ...args, comprovante: { ...base, contratoId: null } }).motivo).toBe('avulsa');
    expect(notasDoComprovante({ ...args, comprovante: { ...base, itens: [] } }).motivo).toBe('zero');
  });
  it('recebimento de antes de ligar não leva nota', () => {
    const args = { comprovanteId: 'x', comprovante: base, hoje: '2026-12-16' };
    expect(notasDoComprovante({ ...args, config: { ...config, desde: '2026-12-17' } }).motivo).toBe('antes');
    expect(notasDoComprovante({ ...args, config: { ...config, desde: null } }).motivo).toBe('antes');
    expect(notasDoComprovante({ ...args, config: { ...config, desde: '2026-12-16' } }).notas).toHaveLength(10);
  });
  it('no ensaio, só o cliente de teste gera nota', () => {
    const args = { comprovanteId: 'x', comprovante: base, config, hoje: '2026-12-16', ensaio: true };
    expect(notasDoComprovante(args).motivo).toBe('ensaio');
    expect(notasDoComprovante({ ...args, lead: { teste: true } }).notas).toHaveLength(10);
  });
  it('a nota leva a cópia do nome, do plano e da parcela para a lista', () => {
    const { notas } = notasDoComprovante({ comprovanteId: 'x', comprovante: base, config, hoje: '2026-12-16' });
    expect(notas[0].doc).toMatchObject({ nome: 'Ana Souza', plano: 'Plano Anual', parcela: 'parcela 1 de 1' });
  });
  it('forma "à mão": a nota espera alguém emitir, também no cartão', () => {
    const cfg = { ...config, formas: { ...config.formas, Dinheiro: 'manual', 'Cartão de crédito': 'manual' } };
    const dinheiro = notasDoComprovante({ comprovanteId: 'd', comprovante: { ...base, forma: 'Dinheiro', vezesCartao: null }, config: cfg, hoje: '2026-12-16' });
    expect(dinheiro.notas.map((n) => n.doc.status)).toEqual([S.AGUARDANDO]);
    const cartao = notasDoComprovante({ comprovanteId: 'c', comprovante: base, config: cfg, hoje: '2026-12-16' });
    expect(cartao.notas).toHaveLength(10);
    expect(cartao.notas.every((n) => n.doc.status === S.AGUARDANDO)).toBe(true);
    const pix = notasDoComprovante({ comprovanteId: 'p', comprovante: { ...base, forma: 'Pix' }, config: cfg, hoje: '2026-12-16' });
    expect(pix.notas[0].doc.status).toBe(S.PENDENTE);
  });
  it('forma "não emitir": nenhuma nota, com o motivo', () => {
    const cfg = { ...config, formas: { ...config.formas, Dinheiro: 'nao' } };
    const r = notasDoComprovante({ comprovanteId: 'd', comprovante: { ...base, forma: 'Dinheiro' }, config: cfg, hoje: '2026-12-16' });
    expect(r).toEqual({ notas: [], motivo: 'forma' });
    expect(notasDoComprovante({ comprovanteId: 'p', comprovante: { ...base, forma: 'Pix' }, config: cfg, hoje: '2026-12-16' }).notas).toHaveLength(1);
  });
  it('produto fica fora da nota de serviço', () => {
    const misto = {
      ...base,
      forma: 'Pix',
      itens: [
        { rotulo: '1/1', valorCentavos: 15000 },
        { tipo: 'produto', descricao: 'Água', valorCentavos: 1000 },
      ],
    };
    const { notas } = notasDoComprovante({ comprovanteId: 'm', comprovante: misto, config, hoje: '2026-12-16' });
    expect(notas[0].doc.valorCentavos).toBe(15000);
    expect(notas[0].doc.descricao).toBe('Serviços de condicionamento físico na academia. Plano Anual, parcela 1 de 1.');
    const soAgua = { ...misto, itens: [misto.itens[1]] };
    expect(notasDoComprovante({ comprovanteId: 'a', comprovante: soAgua, config, hoje: '2026-12-16' }).motivo).toBe('produto');
  });
  // A Next Fit emitiu a nota do plano inteiro na venda: receber a parcela aqui
  // não pode gerar a segunda.
  it('parcela que veio da Next Fit não leva nota, e a da Gestão no mesmo recebimento leva', () => {
    const junto = {
      ...base,
      forma: 'Pix',
      itens: [{ tituloId: 'nf-1', rotulo: '3/12', valorCentavos: 9000 }, { tituloId: 't2', rotulo: '1/12', valorCentavos: 15000 }],
      tituloIds: ['nf-1', 't2'],
    };
    const args = { comprovanteId: 'n', config, hoje: '2026-12-16', titulos: [{ id: 'nf-1', origem: 'nextfit' }, { id: 't2' }, null] };
    const { notas } = notasDoComprovante({ ...args, comprovante: junto });
    expect(notas.map((n) => n.doc)).toEqual([expect.objectContaining({ valorCentavos: 15000, tituloIds: ['t2'], parcela: 'parcela 1 de 12' })]);
    const soNextFit = { ...junto, itens: [junto.itens[0]], tituloIds: ['nf-1'] };
    expect(notasDoComprovante({ ...args, comprovante: soNextFit })).toEqual({ notas: [], motivo: 'nextfit' });
    expect(SEM_NOTA.nextfit).toBeTruthy();
  });
  it('avulsa sai quando a academia liga', () => {
    const cfg = { ...config, avulsas: true };
    const { notas } = notasDoComprovante({ comprovanteId: 'x', comprovante: { ...base, contratoId: null, forma: 'Pix' }, config: cfg, hoje: '2026-12-16' });
    expect(notas).toHaveLength(1);
    expect(notas[0].doc.contratoId).toBe(null);
  });
});

describe('vida da nota', () => {
  it('só os caminhos previstos', () => {
    expect(podeMudar(S.AGENDADA, S.PENDENTE)).toBe(true);
    expect(podeMudar(S.AGUARDANDO, S.PENDENTE)).toBe(true);
    expect(podeMudar(S.AGUARDANDO, S.AUTORIZADA)).toBe(false);
    expect(podeMudar(S.ERRO, S.PENDENTE)).toBe(true);
    expect(podeMudar(S.PROCESSANDO, S.PENDENTE)).toBe(true);
    expect(podeMudar(S.CANCELANDO, S.AUTORIZADA)).toBe(true);
    expect(podeMudar(S.AUTORIZADA, S.DISPENSADA)).toBe(false);
    expect(podeMudar(S.CANCELADA, S.AUTORIZADA)).toBe(false);
    expect(podeMudar('outro', S.PENDENTE)).toBe(false);
  });
  it('as agendadas cujo dia chegou', () => {
    const notas = [
      { id: 'a', status: S.AGENDADA, emitirEm: '2027-01-15' },
      { id: 'b', status: S.AGENDADA, emitirEm: '2027-02-15' },
      { id: 'c', status: S.PENDENTE, emitirEm: '2027-01-10' },
    ];
    expect(notasQueChegaram(notas, '2027-01-15').map((n) => n.id)).toEqual(['a']);
  });
  it('recebimento desfeito: dispensa o que não saiu e cancela o que saiu', () => {
    expect(oQueFazerAoDesfazer({ status: S.AGENDADA })).toBe('dispensar');
    expect(oQueFazerAoDesfazer({ status: S.AGUARDANDO })).toBe('dispensar');
    expect(oQueFazerAoDesfazer({ status: S.ERRO })).toBe('dispensar');
    expect(oQueFazerAoDesfazer({ status: S.AUTORIZADA })).toBe('cancelar');
    expect(oQueFazerAoDesfazer({ status: S.PROCESSANDO })).toBe('esperar');
    expect(oQueFazerAoDesfazer({ status: S.CANCELADA })).toBe('nada');
  });
  it('as frases da tela', () => {
    expect(situacaoTexto({ status: S.AGENDADA, emitirEm: '2027-01-15' })).toBe('Agendada para 15/01/2027');
    expect(situacaoTexto({ status: S.AGUARDANDO })).toBe('Esperando você emitir');
    expect(situacaoTexto({ status: S.AUTORIZADA, emissor: { numero: '123' } })).toBe('Nota nº 123');
    expect(situacaoTexto({ status: S.ERRO, erro: { mensagem: 'CPF inválido' } })).toBe('Não saiu: CPF inválido');
    const partes = [
      { status: S.AUTORIZADA, partes: 10 },
      { status: S.AUTORIZADA, partes: 10 },
      { status: S.AGENDADA, partes: 10, emitirEm: '2027-03-16' },
    ];
    expect(resumoDasPartes(partes)).toBe('2 de 10 notas emitidas');
    expect(resumoDasPartes([{ status: S.AUTORIZADA, partes: 1 }])).toBe('Nota emitida');
    expect(resumoDasPartes([])).toBe('');
  });
});
