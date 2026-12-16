// Modelos de contrato (etapa 1): os campos, o formato do documento, o texto
// colado, as linhas para preencher e o texto tirado do PDF.
import { describe, expect, it } from 'vitest';
import {
  CAMPOS, GRUPOS_DE_CAMPOS, academiaDoPerfil, contratoDeExemplo, dataPorExtenso, enderecoTexto, valoresDosCampos,
} from '../contratoModelos/campos.js';
import {
  aplicarLacunas, blocosParaTexto, camposQueFaltam, camposUsados, documentoVazio, marcarLacunas,
  normalizarBlocos, preencherBlocos, sugestaoDaLacuna, textoParaBlocos,
} from '../contratoModelos/documento.js';
import { textoDaPagina } from '../contratoModelos/pdf.js';
import { problemaDoModelo } from '../contratoModelos/modelosWrites.js';

const hoje = new Date(2026, 11, 14, 10, 0);
const mariana = {
  name: 'Mariana Souza Pereira', cpf: '12345678909', rg: null, birthDate: new Date(1994, 2, 14),
  whatsapp: '51998123344', email: 'mari@exemplo.com',
  address: { street: 'Rua Padre Chagas', number: '215', complement: 'ap. 302', neighborhood: 'Moinhos de Vento', city: 'Porto Alegre', state: 'RS' },
};
const plano = { id: 'p1', name: 'Musculação Anual', value: 1198.8, durationMonths: 12, modalityIds: ['m1'], trancamento: { permite: true, maxDias: 60, maxVezes: 2 } };
const modalidades = [{ id: 'm1', name: 'Musculação' }];

describe('campos', () => {
  it('todo campo tem id único e grupo', () => {
    const ids = GRUPOS_DE_CAMPOS.flatMap((g) => g.campos.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(CAMPOS[id].grupo).toBe(id.split('.')[0]);
  });

  it('preenche o aluno, o contrato de exemplo e a academia; o que falta é null', () => {
    const contrato = contratoDeExemplo(plano, modalidades, hoje);
    const academia = academiaDoPerfil({ legalName: 'STRONIX Academia Ltda.', cnpjCpf: '12.345.678/0001-90', street: 'Av. Plínio Brasil Milano', number: '1200', city: 'Porto Alegre', state: 'RS' }, 'STRONIX');
    const v = valoresDosCampos({ lead: mariana, contrato, academia, hoje });
    expect(v['aluno.nome']).toBe('Mariana Souza Pereira');
    expect(v['aluno.cpf']).toBe('123.456.789-09');
    expect(v['aluno.rg']).toBeNull();
    expect(v['aluno.nascimento']).toBe('14/03/1994');
    expect(v['aluno.endereco']).toBe('Rua Padre Chagas, 215, ap. 302, Moinhos de Vento, Porto Alegre/RS');
    expect(v['responsavel.nome']).toBe('');
    // Code review de 15/12/2026: CPF incompleto conta como faltando, para a
    // venda pedir de novo.
    expect(valoresDosCampos({ lead: { ...mariana, cpf: '1234567890' }, contrato, academia, hoje })['aluno.cpf']).toBeNull();
    expect(valoresDosCampos({ lead: { ...mariana, birthDate: new Date(2014, 2, 14), isMinor: true, guardian: { name: 'Ana', phone: '51999999999' }, guardianCpf: '111' }, contrato, academia, hoje })['responsavel.cpf']).toBeNull();
    expect(v['contrato.plano']).toBe('Musculação Anual');
    expect(v['contrato.modalidades']).toBe('Musculação');
    expect(v['contrato.inicio']).toBe('14/12/2026');
    expect(v['contrato.fim']).toBe('14/12/2027');
    expect(v['contrato.duracao']).toBe('12 meses');
    expect(v['contrato.valorTotal']).toBe('R$ 1.198,80');
    expect(v['contrato.valorMes']).toBe('R$ 99,90');
    expect(v['contrato.trancamento']).toBe('até 60 dias, 2 vezes');
    expect(v['academia.razaoSocial']).toBe('STRONIX Academia Ltda.');
    expect(v['academia.nomeFantasia']).toBe('STRONIX');
    expect(v['academia.endereco']).toBe('Av. Plínio Brasil Milano, 1200, Porto Alegre/RS');
    expect(v['data.hoje']).toBe('14 de dezembro de 2026');
  });

  it('o menor de idade pede os dados do responsável', () => {
    const menor = { name: 'Pedro', birthDate: new Date(2014, 0, 1), isMinor: true, guardian: { name: 'Ana', phone: '51999990000', relationship: 'Mãe' } };
    const v = valoresDosCampos({ lead: menor, hoje });
    expect(v['responsavel.nome']).toBe('Ana');
    expect(v['responsavel.parentesco']).toBe('Mãe');
    const semNome = valoresDosCampos({ lead: { ...menor, guardian: { phone: '51999990000' } }, hoje });
    expect(semNome['responsavel.nome']).toBeNull();
  });

  it('endereço pela metade não serve', () => {
    expect(enderecoTexto({ street: 'Rua A', city: 'Porto Alegre' })).toBeNull();
    expect(dataPorExtenso(null)).toBeNull();
  });
});

describe('documento', () => {
  it('normaliza: tipo e campo desconhecidos, peças vizinhas iguais juntas, linhas vazias seguidas', () => {
    const b = normalizarBlocos([
      { t: 'p', c: [] },
      { t: 'zz', a: 'meio', c: [{ x: 'Olá ' }, { x: 'mundo' }, { k: 'aluno.nome', b: true }, { k: 'nada.disso' }, { x: 'a\u0000b\nc' }] },
      { t: 'p', c: [] }, { t: 'p', c: [] },
      { t: 'h1', a: 'center', c: [{ x: 'Fim', b: true, i: false }] },
      { t: 'p', c: [{ x: '  ' }] },
    ]);
    expect(b).toEqual([
      { t: 'p', c: [{ x: 'Olá mundo' }, { k: 'aluno.nome', b: true }, { x: '[nada.disso]ab c' }] },
      { t: 'p', c: [] },
      { t: 'h1', a: 'center', c: [{ x: 'Fim', b: true }] },
    ]);
  });

  it('lista os campos usados, preenche e diz o que falta', () => {
    const b = [{ t: 'p', c: [{ x: 'Eu, ' }, { k: 'aluno.nome' }, { x: ', RG ' }, { k: 'aluno.rg' }, { x: ' e ' }, { k: 'aluno.nome' }] }];
    expect(camposUsados(b)).toEqual(['aluno.nome', 'aluno.rg']);
    const valores = { 'aluno.nome': 'Mariana', 'aluno.rg': null };
    expect(camposQueFaltam(b, valores)).toEqual(['aluno.rg']);
    const p = preencherBlocos(b, valores);
    expect(p[0].c[1]).toEqual({ k: 'aluno.nome', x: 'Mariana' });
    expect(p[0].c[3]).toEqual({ k: 'aluno.rg', x: '[RG não informado]', falta: true });
    expect(blocosParaTexto(b)).toBe('Eu, [Nome do aluno], RG [RG do aluno] e [Nome do aluno]');
    expect(documentoVazio([{ t: 'p', c: [{ x: ' ' }] }])).toBe(true);
  });

  it('texto colado: título, parágrafos, quebras do PDF, lista e cláusula em negrito', () => {
    const b = textoParaBlocos([
      'CONTRATO DE PRESTAÇÃO DE SERVIÇOS',
      '',
      'Cláusula 1ª. Do objeto. A CONTRATADA oferece',
      'ao CONTRATANTE o acesso às ativi-',
      'dades do plano.',
      '• Musculação',
      '- Pilates',
      '',
      'DO PRAZO',
      '2.1 O contrato vale por um ano.',
    ].join('\n'));
    expect(b).toEqual([
      { t: 'h1', a: 'center', c: [{ x: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS' }] },
      { t: 'p', c: [{ x: 'Cláusula 1ª. Do objeto.', b: true }, { x: ' A CONTRATADA oferece ao CONTRATANTE o acesso às atividades do plano.' }] },
      { t: 'li', c: [{ x: 'Musculação' }] },
      { t: 'li', c: [{ x: 'Pilates' }] },
      { t: 'h2', c: [{ x: 'DO PRAZO' }] },
      { t: 'p', c: [{ x: '2.1 O contrato vale por um ano.' }] },
    ]);
  });
});

describe('linhas para preencher', () => {
  it('a palavra mais perto da linha decide o campo', () => {
    expect(sugestaoDaLacuna('portador do CPF ')).toBe('aluno.cpf');
    expect(sugestaoDaLacuna('CPF 123, residente em ')).toBe('aluno.endereco');
    expect(sugestaoDaLacuna('inscrita no CNPJ sob o nº ')).toBe('academia.cnpj');
    expect(sugestaoDaLacuna('pelo valor total de R$ ')).toBe('contrato.valorTotal');
    expect(sugestaoDaLacuna('blá blá ')).toBeNull();
  });

  it('a data por extenso em branco é uma lacuna só, com a data de hoje sugerida', () => {
    const { lacunas } = marcarLacunas([{ t: 'p', c: [{ x: 'Porto Alegre, ____ de ______________ de ______.' }] }]);
    expect(lacunas).toHaveLength(1);
    expect(lacunas[0].sugestao).toBe('data.hoje');
  });

  it('marca as linhas, troca pelo campo escolhido e tira o R$ da frente do valor', () => {
    const { blocos, lacunas } = marcarLacunas([
      { t: 'p', c: [{ x: 'Eu, ________, CPF ___.___.___ e nascido em ___/___/______, pago R$ ________.' }] },
    ]);
    expect(lacunas.map((l) => l.sugestao)).toEqual(['aluno.nome', 'aluno.cpf', 'aluno.nascimento', 'contrato.valorTotal']);
    const final = aplicarLacunas(blocos, { 0: 'aluno.nome', 1: null, 2: 'aluno.nascimento', 3: 'contrato.valorTotal' });
    expect(final).toEqual([{ t: 'p', c: [
      { x: 'Eu, ' }, { k: 'aluno.nome' }, { x: ', CPF ___.___.___ e nascido em ' }, { k: 'aluno.nascimento' },
      { x: ', pago ' }, { k: 'contrato.valorTotal' }, { x: '.' },
    ] }]);
  });
});

describe('PDF', () => {
  const it_ = (str, x, y, width = 0, h = 10) => ({ str, transform: [h, 0, 0, h, x, y], height: h, width });
  it('junta a linha, separa o parágrafo pelo espaço e tira o número da página', () => {
    const texto = textoDaPagina([
      it_('do plano.', 200, 700), it_('A CONTRATADA oferece ', 50, 712), it_('o acesso', 50, 700, 60),
      it_('Segundo parágrafo.', 50, 660),
      it_('3', 300, 40),
    ]);
    expect(texto).toBe('A CONTRATADA oferece\no acesso do plano.\n\nSegundo parágrafo.');
  });
});

describe('o que impede gravar', () => {
  it('nome, texto e tamanho', () => {
    expect(problemaDoModelo({ nome: ' ', blocos: [] })).toMatch(/nome/);
    expect(problemaDoModelo({ nome: 'A', blocos: [] })).toBeNull();
    expect(problemaDoModelo({ nome: 'A', blocos: [] }, { publicar: true })).toMatch(/sem texto/);
    expect(problemaDoModelo({ nome: 'A', blocos: [{ t: 'p', c: [{ x: 'x'.repeat(800000) }] }] })).toMatch(/grande/);
  });
});
