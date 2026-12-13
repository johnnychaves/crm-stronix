// A academia de ensaio da Gestão no Supabase: só existe aqui, com dados
// inventados, para ensaiar o app no banco novo antes da noite da virada. Nenhum
// dado de aluno de verdade. O preenchimento pelo espelho não a apaga porque ela
// entra em espelho.academias_de_ensaio (migration 20261213080000_gestao_ensaio).
//
// Aqui só o cadastro mínimo: a academia, o gestor e os catálogos. Leads, vendas e
// o resto se fazem pelo próprio app no ensaio (é o que se quer testar).

export const ACADEMIA_DE_ENSAIO = 'ensaio-gestao';

const caminho = (colecao, id) => `artifacts/${ACADEMIA_DE_ENSAIO}/public/data/${colecao}/${id}`;
const agora = { __op: 'agora' };
const set = (c, dados) => ({ tipo: 'set', caminho: c, dados });

const UID = /^[A-Za-z0-9]{20,128}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function opsDoEnsaio({ uid, email }) {
  if (!UID.test(String(uid || ''))) throw new Error('uid do Firebase inválido');
  if (!EMAIL.test(String(email || ''))) throw new Error('e-mail inválido');
  const modalidades = [['mod-musculacao', 'Musculação', '#7C3AED'], ['mod-funcional', 'Funcional', '#DB2777']];
  return [
    set(`tenants/${ACADEMIA_DE_ENSAIO}`, {
      displayName: 'Academia Ensaio', status: 'active', modules: ['faltosos'], settings: {}, createdAt: agora,
    }),
    set(caminho('stronix_users', uid), {
      name: 'Gestor do ensaio', email, role: 'gestor', authUid: uid, createdAt: agora,
    }),
    ...modalidades.map(([id, name, color], i) => set(caminho('stronix_modalities', id), { name, color, order: i, createdAt: agora })),
    set(caminho('stronix_units', 'unidade-centro'), { name: 'Unidade Centro', address: 'Rua do Ensaio, 100', order: 0, createdAt: agora }),
    set(caminho('stronix_planos', 'plano-mensal'), {
      name: 'Mensal Musculação', active: true, durationMonths: 1, value: 150, order: 0,
      modalityId: 'mod-musculacao', modalityIds: ['mod-musculacao'], parcelasCartao: 1, geraComissao: true,
    }),
    set(caminho('stronix_planos', 'plano-trimestral'), {
      name: 'Trimestral Completo', active: true, durationMonths: 3, value: 399, order: 1,
      modalityId: 'mod-musculacao', modalityIds: ['mod-musculacao', 'mod-funcional'], parcelasCartao: 3, geraComissao: true,
    }),
    ...['Instagram', 'Indicação', 'Passou na frente'].map((name, i) =>
      set(caminho('stronix_sources', `origem-${i + 1}`), { name, createdAt: agora })),
    ...['Emagrecer', 'Ganhar massa'].map((name, i) =>
      set(caminho('stronix_dores', `dor-${i + 1}`), { name, order: i, createdAt: agora })),
    set(caminho('stronix_professores', 'prof-ensaio'), {
      nome: 'Professor Ensaio', ativo: true, modalidadeIds: ['mod-musculacao', 'mod-funcional'], order: 0, createdAt: agora,
    }),
  ];
}

const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

// O SQL que cria a academia de ensaio, numa transação: entra na lista de ensaio
// antes de gravar (senão o preenchimento da hora a apagaria) e grava pelo lote.
export function sqlDoEnsaio({ uid, email }) {
  return [
    'begin;',
    `insert into espelho.academias_de_ensaio (id) values (${lit(ACADEMIA_DE_ENSAIO)}) on conflict do nothing;`,
    `select acoes.lote(${lit(JSON.stringify(opsDoEnsaio({ uid, email })))}::jsonb);`,
    'commit;',
  ].join('\n');
}

// Desfaz o ensaio: apaga todas as linhas da academia de ensaio e a tira da lista.
export function sqlParaDesfazer() {
  return `do $$
declare t record;
begin
  for t in select tabela, global from espelho.gestao_tabelas loop
    if t.global then
      execute format('delete from gestao.%I where id = %L', t.tabela, ${lit(ACADEMIA_DE_ENSAIO)});
    else
      execute format('delete from gestao.%I where academia_id = %L', t.tabela, ${lit(ACADEMIA_DE_ENSAIO)});
    end if;
  end loop;
  delete from gestao.presenca_dias where academia_id = ${lit(ACADEMIA_DE_ENSAIO)};
  delete from espelho.academias_de_ensaio where id = ${lit(ACADEMIA_DE_ENSAIO)};
end $$;`;
}
