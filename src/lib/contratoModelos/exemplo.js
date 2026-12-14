// O texto de exemplo para quem começa um modelo sem ter o contrato em mãos.
// É um ponto de partida: a academia revisa com o advogado antes de publicar.
const k = (id) => ({ k: id });
const p = (...c) => ({ t: 'p', c: c.map((x) => (typeof x === 'string' ? { x } : x)) });
const clausula = (titulo, ...resto) => p({ x: titulo, b: true }, ...resto);

export function modeloDeExemplo() {
  return [
    { t: 'h1', a: 'center', c: [{ x: 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE ATIVIDADE FÍSICA' }] },
    p({ x: 'CONTRATADA: ', b: true }, k('academia.razaoSocial'), ', inscrita no CNPJ sob o nº ', k('academia.cnpj'), ', com sede em ', k('academia.endereco'), '.'),
    p({ x: 'CONTRATANTE: ', b: true }, k('aluno.nome'), ', CPF ', k('aluno.cpf'), ', nascido(a) em ', k('aluno.nascimento'), ', residente em ', k('aluno.endereco'), '.'),
    clausula('Cláusula 1ª. Do objeto. ', 'A CONTRATADA oferece ao CONTRATANTE o acesso às atividades do plano ', k('contrato.plano'), ', na modalidade ', k('contrato.modalidades'), ', conforme a grade de horários da academia.'),
    clausula('Cláusula 2ª. Do prazo. ', 'Este contrato vale de ', k('contrato.inicio'), ' a ', k('contrato.fim'), ', pelo período de ', k('contrato.duracao'), '.'),
    clausula('Cláusula 3ª. Do valor. ', 'O valor total é de ', k('contrato.valorTotal'), ', o que dá ', k('contrato.valorMes'), ' por mês.'),
    clausula('Cláusula 4ª. Do trancamento. ', 'O CONTRATANTE pode trancar o contrato ', k('contrato.trancamento'), ', com aviso à recepção.'),
    clausula('Cláusula 5ª. Do cancelamento. ', 'O cancelamento antes do fim do prazo segue a política da academia, informada na matrícula e afixada na recepção.'),
    { t: 'p', c: [] },
    { t: 'p', a: 'right', c: [k('academia.cidade'), { x: ', ' }, k('data.hoje'), { x: '.' }] },
  ];
}
