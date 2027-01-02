// A resposta da ação `meta-coordenacao` do api/zap.js, com gente inventada.
const fone = (n) => ({ telefone: `(51) 99812-44${n}`, responsavel: false });
const presenca = (texto, tom, dias) => ({ texto, tom, dias, vezes30: 4 });
const pedido = (extra = {}) => ({
  motivo: 'financeiro', observacao: '', abertoDia: '2026-12-22', prazo: '2026-12-29', passouDoPrazo: false, origem: 'professor', por: 'Bruno Sá',
  tentativas: 0, estado: 'aberto', voltaEm: null, confereEm: null, sumiuDeNovo: false, gestor: null, ...extra,
});
const item = (leadId, nome, area, extra = {}) => ({
  leadId, nome, area, situacao: 'conversar', chave: `${leadId}-1`, professorId: 'p1', consultor: 'Rafael Moura', plano: 'Plano 12 meses', fimDia: '2027-03-10', faltam: null,
  presenca: presenca('há 3 dias', 'ok', 3), ultimaPresenca: '2026-12-25', contato: fone(leadId.slice(-1) + '0'), pedido: null, ultimo: null, ...extra,
});

export const RESPOSTA = {
  geradoEm: '2026-12-28T13:00:00.000Z', hoje: '2026-12-28', semana: '2026-12-28', tolerancia: 15, stronizap: true,
  itens: [
    item('c1', 'Marina Albuquerque', 'cancelamento', { pedido: pedido({ passouDoPrazo: true, abertoDia: '2026-12-21', prazo: '2026-12-23' }), presenca: presenca('há 19 dias', 'late', 19) }),
    item('c2', 'Diego Farias', 'cancelamento', { pedido: pedido({ motivo: 'horario', tentativas: 1 }), ultimo: { canal: 'whatsapp', resultado: 'Não respondeu', observacao: 'Mandei mensagem de manhã.', dia: '2026-12-26', por: 'Paula Teles' } }),
    item('c3', 'Helena Prado', 'cancelamento', {
      situacao: 'gestor', ultimo: { canal: 'whatsapp', resultado: 'Está pensando', observacao: '', dia: '2026-12-27', por: 'Paula Teles' },
      pedido: pedido({ estado: 'pensando', gestor: { texto: 'Posso dar um mês sem cobrar para ela ficar?', por: 'Paula Teles', dia: '2026-12-27', resposta: null } }),
    }),
    item('r1', 'Otávio Lins', 'renovacao', { fimDia: '2027-01-04', faltam: 7 }),
    item('r2', 'Sofia Brandão', 'renovacao', { fimDia: '2027-01-27', faltam: 30, professorId: 'p2', presenca: presenca('há 9 dias', 'warn', 9) }),
    item('v1', 'Caio Mendes', 'vencido', { fimDia: '2026-12-21', faltam: -7 }),
  ],
  depois: [{ leadId: 'd1', nome: 'Lia Costa', professorId: 'p1', fimDia: '2027-03-10', faltam: 72, consultor: 'Rafael Moura', presenca: null }],
  esperando: [item('e1', 'Téo Vargas', 'cancelamento', { situacao: 'conferindo', pedido: pedido({ estado: 'ficou', confereEm: '2027-01-08' }) })],
  time: [
    { id: 't1', em: '2026-12-28T11:00:00.000Z', dia: '2026-12-28', por: 'Paula Teles', professorId: null, leadId: 'x1', nome: 'Nina Rocha', tarefa: 'renovacao', codigo: 'vai_renovar', resultado: 'Vai renovar', canal: 'whatsapp' },
    { id: 't2', em: '2026-12-28T10:00:00.000Z', dia: '2026-12-28', por: 'Bruno Sá', professorId: 'p2', leadId: 'x2', nome: 'Igor Luz', tarefa: 'falta', codigo: 'volta', resultado: 'Vai voltar', canal: 'whatsapp' },
  ],
  resumo: { comContrato: 412, vieram7: 268, faltosos: 38, emRisco: 11, venceram: 24, renovaram: 17 },
  turma: {
    itens: [
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((n) => ({ leadId: `f${n}`, nome: `Aluno ${n.toUpperCase()}`, professorId: 'p1', grupo: 'falta', desde: '2026-12-20' })),
      { leadId: 'g1', nome: 'Lúcia Neves', professorId: null, grupo: 'falta', desde: '2026-12-27' },
      { leadId: 'g2', nome: 'Ravi Antunes', professorId: 'p2', grupo: 'falta', desde: '2026-12-27' },
    ],
    feitos: [],
  },
};
