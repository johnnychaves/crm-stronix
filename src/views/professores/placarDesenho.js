// O que cada número da Carreira diz: a escala da régua, as marcas das metas e as
// linhas de baixo. Puro: quem desenha é o PlacarDaCarreira.jsx.
import { alvoDe } from '../../lib/carreira/placar.js';
import { NUMEROS } from '../../lib/carreira/numeros.js';
import { escalaDaRenovacao, notaTexto, reaisTexto, valorTexto } from './criterios.js';

// O período que começou antes de a academia usar o sistema (usoDesde, em
// carreiraConsultor.js) diz de quando a conta parte.
const desdeTexto = ({ desde }) => (desde ? ` Conta desde ${desde.toLocaleDateString('pt-BR')}, a primeira venda no sistema.` : '');
// Quem venceu há pouco e ainda pode renovar não entra na taxa.
const toleranciaTexto = (n) => (n > 0 ? ` ${n === 1 ? '1 ainda está na tolerância e não entra' : `${n} ainda estão na tolerância e não entram`} na conta.` : '');

// Os contratos de alunos sem professor não contam para ninguém; sem dizer isso,
// a taxa parece melhor do que a academia foi.
const semProfessorTexto = (n) => (n > 0 ? ` Na academia, ${n === 1 ? '1 contrato que venceu é de aluno' : `${n} contratos que venceram são de alunos`} sem professor no cadastro e não ${n === 1 ? 'conta' : 'contam'} para ninguém.` : '');

// A escala, as marcas e as linhas de cada número. `det` são os detalhes das
// contas (renovacao, conversao, nps, aderencia e barra) para a linha de baixo.
export function desenhoDe(item, nivel, proximo, det) {
  const { id, valor, meta, metaProxima, academia } = item;
  const alvo = alvoDe(id, meta, academia);
  const alvoProx = alvoDe(id, metaProxima, academia);
  const rotulo = (v) => (id === 'nps' ? notaTexto(v) : valorTexto(id, v, { vendasEm: det.vendasEm }));
  const marcas = [];
  if (NUMEROS[id]?.contraAcademia && academia != null) marcas.push({ v: academia, texto: 'academia', rotulo: `${academia}%`, tipo: 'ref' });
  if (alvo != null) marcas.push({ v: alvo, texto: nivel.nome, rotulo: rotulo(alvo), tipo: 'atual' });
  if (alvoProx != null) marcas.push({ v: alvoProx, texto: proximo.nome, rotulo: rotulo(alvoProx), tipo: 'proxima' });
  if (id === 'nps') {
    const candidatos = [alvo, alvoProx].filter((v) => v != null).map((v) => Math.floor(v) - 1);
    // Sem meta e com nota 10 (ou sem nota), a régua ainda vai de 9 a 10.
    const lo = Math.max(0, Math.min(9, ...candidatos, valor == null ? 10 : Math.floor(valor)));
    const comPesquisa = Boolean(det.nps?.itens?.length);
    return {
      lo, hi: 10, pontas: [String(lo), '10'], marcas,
      linha: valor != null ? (det.nps.promotores == null ? null : `${det.nps.promotores}% deram 9 ou 10`) : comPesquisa ? 'Sem nota válida' : 'Sem pesquisa ainda',
      rodape: !comPesquisa ? 'A pesquisa com os alunos ainda não começou.'
        : valor == null ? 'Nenhuma pesquisa do período teve respostas suficientes.'
          : det.nps.pesquisas === 1 ? 'Uma pesquisa válida no período.' : `Média das ${det.nps.pesquisas} pesquisas válidas do período.`,
    };
  }
  if (id === 'conversao') {
    const p = det.conversao.professor;
    return {
      lo: 0, hi: 100, pontas: ['0%', '100%'], marcas,
      linha: p.taxa == null ? 'Ninguém veio ainda' : `${p.matricularam} de ${p.vieram} pessoas se matricularam`,
      rodape: det.conversao.incompleto
        ? 'Aula experimental e freepass, cada pessoa uma vez. As aulas de antes de setembro de 2026 estão incompletas no sistema.'
        : 'Aula experimental e freepass, cada pessoa uma vez.',
    };
  }
  if (id === 'aderencia') {
    const lo = Math.max(0, Math.min((alvo ?? 60) - 20, valor == null ? 100 : Math.floor(valor / 10) * 10));
    return {
      lo, hi: 100, pontas: [`${lo}%`, '100%'], marcas,
      linha: valor == null ? 'Sem dados ainda' : det.aderencia.emAndamento ? 'Período em andamento' : 'Período fechado',
      rodape: `Semanas com ${det.barra} ou mais presenças, de segunda a sexta. Dezembro fica fora.`,
    };
  }
  // Os números do consultor (plano de carreira, PR 4).
  if (id === 'vendas') {
    const hi = Math.max(1, Math.ceil(Math.max(alvo ?? 0, alvoProx ?? 0, valor ?? 0) * 1.25));
    return {
      lo: 0, hi, pontas: [rotulo(0), rotulo(hi)], marcas,
      linha: `${det.vendas.quantidade} ${det.vendas.quantidade === 1 ? 'venda' : 'vendas'} no período, ${reaisTexto(det.vendas.total)}`,
      rodape: `${det.vendasEm === 'quantidade' ? 'Contratos fechados' : 'Valor dos contratos fechados, não o que entrou no caixa'}. Por mês, com o mês em andamento pelos dias corridos.${desdeTexto(det)}`,
    };
  }
  if (id === 'consultorConversao') {
    const c = det.consultorConversao;
    return {
      lo: 0, hi: 100, pontas: ['0%', '100%'], marcas,
      linha: c.consultor.taxa == null ? 'Nenhum lead no período' : `${c.consultor.matriculas} de ${c.consultor.leads} leads se matricularam`,
      rodape: c.incompleto
        ? 'Leads cadastrados no período, matrícula até hoje. Algum mês não carregou: recarregue a página.'
        : 'Leads cadastrados no período, matrícula até hoje, contra a academia inteira.',
    };
  }
  if (id === 'consultorRenovacao' || id === 'metaDiaria') {
    const [lo, hi] = escalaDaRenovacao([alvo, alvoProx, valor]);
    const r = det.consultorRenovacao;
    const m = det.metaDiaria;
    return {
      lo, hi, pontas: null, marcas,
      linha: id === 'metaDiaria'
        ? (m.total ? `${m.bateram} de ${m.total} dias de meta` : 'Nenhum dia de meta ainda')
        : (r.decididos ? `${r.renovados} de ${r.decididos} clientes renovaram` : 'Nenhum contrato venceu'),
      rodape: id === 'metaDiaria' ? `Dias de meta até ontem.${desdeTexto(det)}` : 'Clientes da carteira de hoje cujo contrato venceu no período.',
    };
  }
  const [lo, hi] = escalaDaRenovacao([alvo, alvoProx, valor]);
  return {
    lo, hi, pontas: null, marcas,
    linha: valor == null ? (det.renovacao.pendentes ? 'Nenhum contrato decidido ainda' : 'Nenhum contrato venceu') : `${det.renovacao.renovados} de ${det.renovacao.venceram} contratos renovaram`,
    rodape: `Contratos das modalidades do professor que venceram na janela da trilha.${toleranciaTexto(det.renovacao.pendentes)}${semProfessorTexto(det.renovacao.semProfessor)}`,
  };
}
