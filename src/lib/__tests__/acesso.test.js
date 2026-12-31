// A lista do que cada papel faz (src/lib/acesso.js): o papel do cadastro, quem
// vende, as ações e as telas do professor.
import { describe, it, expect } from 'vitest';
import {
  ROLES, roleOf, isGestor, isProfessor, isSeller, isMetaParticipant, ROLE_LABELS, roleLabel,
  ACTIONS, can, PROFESSOR_SCREENS, canOpenScreen, atendeLeads, daAula, soDaAula,
  AREAS, CATALOGO_IDS, PERFIS_FABRICA, permissoesDe, alcanceDe, problemaDoPerfil,
  metaDe, metaDoPerfil, metasDoPerfil,
} from '../acesso.js';
import { canAccess, SCREENS } from '../routes.js';

const gestor = { id: 'u1', role: 'admin', authUid: 'uid-1' };
const consultor = { id: 'u2', role: 'consultant', authUid: 'uid-2' };
const professor = { id: 'u3', role: 'professor', professorId: 'p1', authUid: 'uid-3' };
const semPapel = { id: 'u4', authUid: 'uid-4' };
const legado = { id: 'u5', role: 'consultor' };
const superPuro = { id: 'u6', role: 'superadmin', superAdminOnly: true };

describe('roleOf', () => {
  it('lê os três papéis gravados', () => {
    expect(roleOf(gestor)).toBe('admin');
    expect(roleOf(consultor)).toBe('consultant');
    expect(roleOf(professor)).toBe('professor');
  });

  it('sem papel, papel antigo ou desconhecido vale consultor, como sempre foi', () => {
    expect(roleOf(semPapel)).toBe('consultant');
    expect(roleOf(legado)).toBe('consultant');
    expect(roleOf(superPuro)).toBe('consultant');
    expect(roleOf(null)).toBe('consultant');
    expect(roleOf(undefined)).toBe('consultant');
  });

  it('compara exato, como as regras do Firestore', () => {
    expect(roleOf({ role: 'Admin' })).toBe('consultant');
    expect(roleOf({ role: ' admin' })).toBe('consultant');
    expect(roleOf({ role: 'PROFESSOR' })).toBe('consultant');
    expect(roleOf({ role: ['admin'] })).toBe('consultant');
  });
});

describe('isGestor, isProfessor e isSeller', () => {
  it('cada papel no seu lugar', () => {
    const todos = [gestor, consultor, professor];
    expect(todos.map((u) => isGestor(u))).toEqual([true, false, false]);
    expect(todos.map((u) => isProfessor(u))).toEqual([false, false, true]);
    expect(todos.map((u) => isSeller(u))).toEqual([true, true, false]);
  });

  it('cadastro sem papel e cadastro antigo vendem', () => {
    expect(isSeller(semPapel)).toBe(true);
    expect(isSeller(legado)).toBe(true);
  });

  it('sem usuário ninguém vende', () => {
    expect(isSeller(null)).toBe(false);
    expect(isSeller(undefined)).toBe(false);
  });

  it('serve direto no filter de uma lista da equipe', () => {
    expect([gestor, professor, consultor].filter(isSeller).map((u) => u.id)).toEqual(['u1', 'u2']);
  });
});

// Quem participa da Meta Diária pelo papel: o consultor. É a parte do papel do
// countsForMeta da ponte, sem o dia da meta, e decide quem fica com a tarefa da
// visita ou da aula agendada no lead de outro consultor.
describe('isMetaParticipant', () => {
  it('só o consultor participa: o gestor e o professor ficam fora', () => {
    expect([gestor, consultor, professor].map((u) => isMetaParticipant(u))).toEqual([false, true, false]);
  });

  it('cadastro sem papel e cadastro antigo valem consultor, então participam', () => {
    expect(isMetaParticipant(semPapel)).toBe(true);
    expect(isMetaParticipant(legado)).toBe(true);
  });

  it('sem usuário ninguém participa', () => {
    expect(isMetaParticipant(null)).toBe(false);
    expect(isMetaParticipant(undefined)).toBe(false);
  });

  it('é quem vende sem ser gestor', () => {
    for (const u of [gestor, consultor, professor, semPapel, legado, null]) {
      expect(isMetaParticipant(u)).toBe(isSeller(u) && !isGestor(u));
    }
  });
});

describe('roleLabel', () => {
  it('o nome do papel na tela', () => {
    expect(roleLabel(gestor)).toBe('Gestor');
    expect(roleLabel(consultor)).toBe('Consultor');
    expect(roleLabel(professor)).toBe('Professor');
    expect(roleLabel(semPapel)).toBe('Consultor');
    expect(roleLabel(undefined)).toBe('Consultor');
  });

  it('tem um nome para cada papel', () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual(Object.values(ROLES).sort());
  });
});

describe('tabelas', () => {
  it('os nomes das ações não mudam depois de publicados', () => {
    expect(ACTIONS).toEqual({
      TELA_OPERACIONAL: 'tela.operacional',
      TELA_CRM: 'tela.crm',
      TELA_GERENCIAL: 'tela.gerencial',
      TELA_LEADS: 'tela.leads',
      TELA_CLIENTES: 'tela.clientes',
      TELA_FINANCEIRO: 'tela.financeiro',
      TELA_RELATORIOS: 'tela.relatorios',
      LEAD_CRIAR: 'lead.criar',
      FICHA_MUDAR_FASE: 'ficha.mudarFase',
      LEAD_PERDA: 'lead.perda',
      LEAD_RESPONSAVEL: 'lead.responsavel',
      LEAD_EXCLUIR: 'lead.excluir',
      CADASTRO_EDITAR: 'cadastro.editar',
      INDICACAO_CADASTRAR: 'indicacao.cadastrar',
      CLIENTES_EXPORTAR: 'clientes.exportar',
      FICHA_REGISTRO: 'ficha.registro',
      CONTRATO_EDITAR: 'contrato.editar',
      CONTRATO_CORRIGIR: 'contrato.corrigir',
      CONTRATO_TRANCAR: 'contrato.trancar',
      CONTRATO_TRANCAR_ACIMA: 'contrato.trancarAcima',
      CONTRATO_DESFAZER_TRANCAMENTO: 'contrato.desfazerTrancamento',
      CONTRATO_CANCELAR: 'contrato.cancelar',
      CONTRATO_RESPONSAVEL: 'contrato.responsavel',
      CONTRATO_TRANSFERIR: 'contrato.transferir',
      CONTRATO_DAR_DIAS: 'contrato.darDias',
      FREEPASS_LANCAR: 'freepass.lancar',
      FREEPASS_REPETIR: 'freepass.repetir',
      FIN_RECEBER: 'fin.receber',
      FIN_VENCIMENTO: 'fin.vencimento',
      FIN_RENEGOCIAR: 'fin.renegociar',
      FIN_COBRANCA: 'fin.cobranca',
      FIN_CANCELAR: 'fin.cancelar',
      PAGAR_VER: 'pagar.ver',
      PAGAR_LANCAR: 'pagar.lancar',
      PAGAR_PAGAR: 'pagar.pagar',
      PAGAR_CANCELAR: 'pagar.cancelar',
      PAGAR_CATEGORIAS: 'pagar.categorias',
      FIN_DESFAZER: 'fin.desfazer',
      META_VER_OUTROS: 'meta.verOutros',
      ROTINAS_MONTAR: 'rotinas.montar',
      RELATORIOS_EXPORTAR: 'relatorios.exportar',
      CARREIRA_EQUIPE: 'carreira.equipe',
      PESQUISAS_MONTAR: 'pesquisas.montar',
      FALTOSOS_IMPORTAR: 'faltosos.importar',
      TELA_AGENDA: 'tela.agenda',
      TELA_OCUPACAO: 'tela.ocupacao',
      AGENDA_MARCAR: 'agenda.marcar',
      AGENDA_FIXO: 'agenda.fixo',
      AGENDA_GRADE: 'agenda.grade',
      AGENDA_EXCECAO: 'agenda.excecao',
      AGENDA_CANCELAR_AULA: 'agenda.cancelarAula',
      MENSAGENS_MONTAR: 'mensagens.montar',
      FEED_POSTAR: 'feed.postar',
      CLUBE_ENTREGAR: 'clube.entregar',
      CLUBE_MONTAR: 'clube.montar',
      CFG_CONTRATOS: 'cfg.contratos',
      CFG_CRM: 'cfg.crm',
      CFG_METAS: 'cfg.metas',
      CFG_EQUIPE: 'cfg.equipe',
      CFG_DIAADIA: 'cfg.diaadia',
      CFG_CONEXOES: 'cfg.conexoes',
      CFG_MANUTENCAO: 'cfg.manutencao',
    });
  });

  it('toda permissão está numa área só, e toda área é do catálogo', () => {
    const daArea = AREAS.flatMap((a) => [...a.telas, ...a.acoes]);
    expect(new Set(daArea).size).toBe(daArea.length);
    expect([...daArea].sort()).toEqual([...CATALOGO_IDS].sort());
    expect([...CATALOGO_IDS].sort()).toEqual(Object.values(ACTIONS).sort());
  });

  it('os papéis são os valores gravados no cadastro', () => {
    expect(ROLES).toEqual({ GESTOR: 'admin', CONSULTOR: 'consultant', PROFESSOR: 'professor' });
  });

  it('nada muda em tempo de execução', () => {
    for (const t of [ROLES, ACTIONS, PROFESSOR_SCREENS, ROLE_LABELS, AREAS, CATALOGO_IDS, PERFIS_FABRICA]) expect(Object.isFrozen(t)).toBe(true);
  });
});

// O que cada papel fazia antes dos perfis (a tabela PERMISSOES de 01/12/2026).
// Gestor e consultor faziam todas estas; o professor, nenhuma.
const ANTIGAS = ['lead.criar', 'cadastro.editar', 'ficha.mudarFase', 'contrato.editar',
  'freepass.lancar', 'indicacao.cadastrar', 'clientes.exportar', 'relatorios.exportar'];
// O que era isGestor e virou permissão: o consultor de fábrica não tem.
const SO_DO_GESTOR = ['lead.excluir', 'contrato.trancarAcima', 'contrato.responsavel', 'contrato.transferir', 'contrato.darDias', 'freepass.repetir',
  'fin.cancelar', 'fin.desfazer', 'meta.verOutros', 'rotinas.montar', 'carreira.equipe', 'pesquisas.montar', 'faltosos.importar', 'agenda.grade',
  'agenda.excecao', 'agenda.cancelarAula', 'clube.montar',
  'cfg.contratos', 'cfg.crm', 'cfg.metas', 'cfg.equipe', 'cfg.diaadia', 'cfg.conexoes', 'cfg.manutencao'];

describe('can, sem perfil gravado: igual ao código de antes', () => {
  it('gestor e consultor fazem tudo o que faziam', () => {
    for (const p of ANTIGAS) {
      expect(can(gestor, p), p).toBe(true);
      expect(can(consultor, p), p).toBe(true);
      expect(can(semPapel, p), p).toBe(true);
      expect(can(legado, p), p).toBe(true);
    }
  });

  it('o que era isGestor continua só do gestor', () => {
    for (const p of SO_DO_GESTOR) {
      expect(can(gestor, p), p).toBe(true);
      expect(can(consultor, p), p).toBe(false);
    }
  });

  it('as ações de quem vende, que ganharam nome agora, o consultor de fábrica tem', () => {
    const deQuemVende = ['lead.perda', 'lead.responsavel', 'contrato.corrigir', 'contrato.trancar',
      'contrato.cancelar', 'fin.receber', 'fin.vencimento', 'fin.renegociar', 'fin.cobranca'];
    for (const p of deQuemVende) expect(can(consultor, p), p).toBe(true);
  });

  it('o consultor entra em todas as telas do catálogo', () => {
    for (const p of CATALOGO_IDS.filter((x) => x.startsWith('tela.'))) expect(can(consultor, p), p).toBe(true);
  });

  it('o professor só tem as telas de Clientes e da Agenda, com ou sem professor ligado', () => {
    const solto = { id: 'u7', role: 'professor' };
    for (const p of CATALOGO_IDS) {
      const tem = p === 'tela.clientes' || p === 'tela.agenda';
      expect(can(professor, p), p).toBe(tem);
      expect(can(solto, p), p).toBe(tem);
    }
  });

  it('a Agenda: o consultor de fábrica tem as quatro novas e não a grade; o professor só a tela', () => {
    for (const p of ['tela.agenda', 'tela.ocupacao', 'agenda.marcar', 'agenda.fixo']) expect(can(consultor, p), p).toBe(true);
    for (const p of ['agenda.grade', 'agenda.excecao', 'agenda.cancelarAula']) expect(can(consultor, p), p).toBe(false);
    expect(can(professor, 'tela.agenda')).toBe(true);
    for (const p of ['tela.ocupacao', 'agenda.marcar', 'agenda.fixo', 'agenda.grade', 'agenda.excecao', 'agenda.cancelarAula']) {
      expect(can(professor, p), p).toBe(false);
    }
  });

  it('a exceção e o cancelar aula vêm do perfil salvo', () => {
    const u = { ...consultor, acesso: { permissoes: ['agenda.excecao', 'agenda.cancelarAula'] } };
    expect(can(u, 'agenda.excecao')).toBe(true);
    expect(can(u, 'agenda.cancelarAula')).toBe(true);
    expect(can({ ...consultor, acesso: { permissoes: [] } }, 'agenda.excecao')).toBe(false);
  });

  it('sem usuário, nada', () => {
    for (const p of CATALOGO_IDS) {
      expect(can(null, p)).toBe(false);
      expect(can(undefined, p)).toBe(false);
    }
  });

  // Em produção a recusa é silenciosa. O nome errado em ACTIONS.NOME, que
  // chegaria aqui como undefined, é barrado antes pelo acessoActionsRef.test.js.
  it('permissão fora do catálogo é recusada para todos, gestor incluído', () => {
    expect(can(gestor, 'tela.pipeline')).toBe(false);
    expect(can(gestor, undefined)).toBe(false);
    expect(can(consultor, 'sino.equipe')).toBe(false);
  });
});

describe('can com o perfil gravado no cadastro (acesso)', () => {
  const estagiario = { id: 'u8', role: 'consultant', acesso: { perfilId: 'p1', permissoes: ['tela.leads', 'lead.criar'], alcance: { leads: 'meu' } } };

  it('vale a cópia gravada, não o perfil de fábrica', () => {
    expect(can(estagiario, 'lead.criar')).toBe(true);
    expect(can(estagiario, 'tela.leads')).toBe(true);
    expect(can(estagiario, 'contrato.editar')).toBe(false);
    expect(can(estagiario, 'tela.financeiro')).toBe(false);
  });

  it('o gestor ignora a cópia: pode tudo do catálogo', () => {
    const g = { ...gestor, acesso: { permissoes: [] } };
    for (const p of CATALOGO_IDS) expect(can(g, p), p).toBe(true);
  });

  it('cópia sem lista de permissões vale o perfil de fábrica', () => {
    expect(can({ ...consultor, acesso: { perfilId: 'x' } }, 'lead.criar')).toBe(true);
  });

  it('permissoesDe devolve a lista que o can usa', () => {
    expect(permissoesDe(estagiario)).toEqual(['tela.leads', 'lead.criar']);
    expect(permissoesDe(professor)).toEqual(PERFIS_FABRICA.professor.permissoes);
    expect(permissoesDe(consultor)).toEqual(PERFIS_FABRICA.consultor.permissoes);
  });
});

describe('alcanceDe', () => {
  it('sem perfil gravado, toda a academia, como hoje', () => {
    expect(alcanceDe(consultor, 'leads')).toBe('tudo');
    expect(alcanceDe(professor, 'clientes')).toBe('tudo');
  });

  it('com a cópia, o alcance gravado; valor desconhecido vale tudo', () => {
    const u = { ...consultor, acesso: { permissoes: [], alcance: { leads: 'meu', clientes: 'outro' } } };
    expect(alcanceDe(u, 'leads')).toBe('meu');
    expect(alcanceDe(u, 'clientes')).toBe('tudo');
    expect(alcanceDe(u, 'financeiro')).toBe('tudo');
  });

  it('o gestor vê toda a academia, qualquer que seja a cópia', () => {
    expect(alcanceDe({ ...gestor, acesso: { alcance: { leads: 'meu' } } }, 'leads')).toBe('tudo');
  });

  it('sem usuário, só o dele', () => {
    expect(alcanceDe(null, 'leads')).toBe('meu');
  });
});

describe('problemaDoPerfil', () => {
  const ok = { nome: 'Estagiário', atende: true, coach: 'off', meta: 'consultor', permissoes: ['tela.leads'], alcance: { leads: 'meu' } };
  const ctx = { nomesUsados: ['Gestor', 'Consultor'], comModulo: true };

  it('perfil certo não tem problema', () => {
    expect(problemaDoPerfil(ok, ctx)).toBe('');
  });

  it('nome vazio, longo demais ou repetido (sem contar acento e caixa)', () => {
    expect(problemaDoPerfil({ ...ok, nome: '  ' }, ctx)).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    expect(problemaDoPerfil({ ...ok, nome: 'x'.repeat(41) }, ctx)).toBe('Dê um nome ao perfil, com até 40 caracteres.');
    expect(problemaDoPerfil({ ...ok, nome: ' consultor ' }, ctx)).toBe('Já existe um perfil com esse nome.');
    expect(problemaDoPerfil({ ...ok, nome: 'GESTÓR' }, ctx)).toBe('Já existe um perfil com esse nome.');
  });

  it('Atende leads sem resposta, perfil que não atende sem o Stronix 2.0 e papel no Coach fora da lista', () => {
    expect(problemaDoPerfil({ ...ok, atende: undefined }, ctx)).toBe('Diga se quem está no perfil atende leads.');
    expect(problemaDoPerfil({ ...ok, atende: 'sim' }, ctx)).toBe('Diga se quem está no perfil atende leads.');
    expect(problemaDoPerfil({ ...ok, atende: false }, { ...ctx, comModulo: false })).toBe('O perfil que não atende leads só existe com o Stronix 2.0.');
    expect(problemaDoPerfil({ ...ok, atende: false, meta: 'nenhuma' }, ctx)).toBe('');
    expect(problemaDoPerfil({ ...ok, coach: 'chefe' }, ctx)).toBe('Escolha o papel no STRONIX Coach.');
    expect(problemaDoPerfil({ ...ok, coach: undefined }, ctx)).toBe('Escolha o papel no STRONIX Coach.');
    for (const coach of ['off', 'professor', 'coordenacao']) expect(problemaDoPerfil({ ...ok, coach }, ctx)).toBe('');
  });

  it('a Meta diária: quem atende leads segue a do Consultor; quem não atende escolhe, ou fica sem', () => {
    const recusa = 'Escolha a Meta diária do perfil.';
    expect(problemaDoPerfil({ ...ok, meta: undefined }, ctx)).toBe(recusa);
    for (const meta of ['nenhuma', 'coordenador', 'professor', 'gestor']) expect(problemaDoPerfil({ ...ok, meta }, ctx)).toBe(recusa);
    for (const meta of ['nenhuma', 'coordenador', 'professor']) expect(problemaDoPerfil({ ...ok, atende: false, meta }, ctx)).toBe('');
    expect(problemaDoPerfil({ ...ok, atende: false, meta: 'consultor' }, ctx)).toBe(recusa);
  });

  it('permissão fora do catálogo ou lista que não é lista', () => {
    expect(problemaDoPerfil({ ...ok, permissoes: ['sino.equipe'] }, ctx)).toBe('Há uma permissão que não existe mais. Recarregue a página.');
    expect(problemaDoPerfil({ ...ok, permissoes: 'tela.leads' }, ctx)).toBe('Há uma permissão que não existe mais. Recarregue a página.');
  });

  it('alcance só nas áreas que têm, com tudo ou meu', () => {
    expect(problemaDoPerfil({ ...ok, alcance: { contratos: 'meu' } }, ctx)).toBe('Há um alcance que não existe. Recarregue a página.');
    expect(problemaDoPerfil({ ...ok, alcance: { leads: 'nenhum' } }, ctx)).toBe('Há um alcance que não existe. Recarregue a página.');
  });
});

describe('a Meta diária de cada pessoa', () => {
  const com = (acesso, resto = {}) => ({ id: 'x', role: 'consultant', authUid: 'x', acesso: { permissoes: [], alcance: {}, ...acesso }, ...resto });

  it('os quatro perfis fixos ditam a Meta; sem cópia, vale a do papel', () => {
    expect(metaDe(gestor)).toBe('gestor');
    expect(metaDe(consultor)).toBe('consultor');
    expect(metaDe(professor)).toBe('professor');
    expect(Object.values(PERFIS_FABRICA).map((p) => [p.id, p.meta])).toEqual([['consultor', 'consultor'], ['coordenador', 'coordenador'], ['professor', 'professor']]);
    expect(metaDe(com({ perfilId: 'coordenador', atende: false, coach: 'coordenacao', meta: 'coordenador' }))).toBe('coordenador');
  });

  it('a cópia de antes do campo segue o papel no Coach, e quem dá aula não perde a da turma', () => {
    expect(metaDe(com({ atende: false, coach: 'coordenacao' }))).toBe('coordenador');
    expect(metaDe(com({ atende: false, coach: 'off' }))).toBe('nenhuma');
    expect(metaDe(com({ atende: true, coach: 'off' }))).toBe('consultor');
    expect(metaDe(com({ atende: false, coach: 'off' }, { professorId: 'p1' }))).toBe('professor');
    expect(metaDe(com({ atende: false, coach: 'off', meta: 'nenhuma' }, { professorId: 'p1' }))).toBe('professor');
  });

  it('a Meta que o Atende leads não permite nunca vale', () => {
    expect(metasDoPerfil(true)).toEqual(['consultor']);
    expect(metaDoPerfil({ meta: 'professor' }, true)).toBe('consultor');
    expect(metaDoPerfil({ meta: 'consultor', coach: 'off' }, false)).toBe('nenhuma');
  });

  it('sem Meta não abre a tela, a não ser para ver a dos outros', () => {
    expect(canOpenScreen(com({ atende: false, coach: 'off', meta: 'nenhuma' }), 'dailyGoal')).toBe(false);
    expect(canOpenScreen(com({ atende: false, coach: 'off', meta: 'nenhuma', permissoes: [ACTIONS.META_VER_OUTROS] }), 'dailyGoal')).toBe(true);
    expect(canOpenScreen(com({ atende: false, coach: 'coordenacao', meta: 'coordenador' }), 'dailyGoal')).toBe(true);
    expect(canOpenScreen(consultor, 'dailyGoal')).toBe(true);
  });
});

describe('canOpenScreen', () => {
  const telas = Object.keys(SCREENS);

  it('as telas do professor existem na tabela de endereços', () => {
    for (const id of PROFESSOR_SCREENS) expect(telas).toContain(id);
  });

  it('professor abre só o Início, a Meta diária, Clientes, a Agenda, a ficha e o perfil de professor', () => {
    expect(telas.filter((id) => canOpenScreen(professor, id)).sort()).toEqual(['agenda', 'clientes', 'dailyGoal', 'ficha', 'inicio', 'professorPerfil']);
  });

  it('a tela inicial, os painéis, o Pipeline, Leads e as telas do gestor ficam fora para o professor', () => {
    for (const id of ['dashboard', 'dashOperacional', 'dashCrm', 'dashGerencial', 'kanban', 'leads', 'aulas', 'visitas', 'settings', 'profile', 'billing', 'superadmin']) {
      expect(canOpenScreen(professor, id), id).toBe(false);
    }
  });

  it('gestor e consultor passam em toda tela: as travas de gestor continuam no routes.js', () => {
    for (const id of telas) {
      expect(canOpenScreen(gestor, id), id).toBe(true);
      expect(canOpenScreen(consultor, id), id).toBe(true);
    }
  });

  it('sem usuário passa: quem decide o login é o routeDecision', () => {
    expect(canOpenScreen(null, 'kanban')).toBe(true);
  });

  it('id que não é tela fica fora para o professor', () => {
    expect(canOpenScreen(professor, 'constructor')).toBe(false);
    expect(canOpenScreen(professor, undefined)).toBe(false);
  });
});

// Perfis livres, PR 1: as decisões saem do perfil (Atende leads) e da ligação
// com o professor (Dá aula), não do papel. Com os dados de hoje, dá o mesmo.
describe('atendeLeads, daAula e soDaAula', () => {
  const copia = (extra) => ({ perfilId: 'x', permissoes: [], alcance: {}, versao: 1, ...extra });

  it('sem a marca na cópia, ou sem cópia, vale o papel: igual ao isSeller de antes', () => {
    for (const u of [gestor, consultor, semPapel, legado, superPuro]) expect(atendeLeads(u)).toBe(true);
    expect(atendeLeads(professor)).toBe(false);
    expect(atendeLeads({ ...consultor, acesso: copia({}) })).toBe(true);
    expect(atendeLeads({ ...professor, acesso: copia({}) })).toBe(false);
    expect(atendeLeads(null)).toBe(false);
  });

  it('com a marca, vale a marca; o gestor sempre atende', () => {
    expect(atendeLeads({ ...consultor, acesso: copia({ atende: false }) })).toBe(false);
    expect(atendeLeads({ ...professor, acesso: copia({ atende: true }) })).toBe(true);
    expect(atendeLeads({ ...gestor, acesso: copia({ atende: false }) })).toBe(true);
    expect(isSeller({ ...consultor, acesso: copia({ atende: false }) })).toBe(false);
    expect(isMetaParticipant({ ...professor, acesso: copia({ atende: true }) })).toBe(true);
  });

  it('dá aula quem está ligado a um professor, com qualquer perfil, e o papel professor sem ligação', () => {
    expect(daAula(professor)).toBe(true);
    expect(daAula({ ...professor, professorId: null })).toBe(true);
    expect(daAula({ ...consultor, professorId: 'p2' })).toBe(true);
    expect(daAula(consultor)).toBe(false);
    expect(daAula(null)).toBe(false);
  });

  it('só dá aula quem dá aula e não atende leads: o professor de hoje', () => {
    expect(soDaAula(professor)).toBe(true);
    expect(soDaAula(consultor)).toBe(false);
    expect(soDaAula(gestor)).toBe(false);
    expect(soDaAula({ ...consultor, professorId: 'p2' })).toBe(false);
    expect(soDaAula({ ...consultor, professorId: 'p2', acesso: copia({ atende: false }) })).toBe(true);
    expect(soDaAula({ ...professor, acesso: copia({ atende: true }) })).toBe(false);
  });
});

describe('canOpenScreen de quem não atende leads', () => {
  const recepcao = { id: 'u9', role: 'consultant', authUid: 'uid-9', acesso: { perfilId: 'recepcao', permissoes: [ACTIONS.TELA_FINANCEIRO, ACTIONS.TELA_CLIENTES], alcance: {}, atende: false, versao: 1 } };

  it('abre as telas do professor e as que têm permissão ou configuração; a permissão o canAccess confere depois', () => {
    expect(canOpenScreen(recepcao, 'clientes', SCREENS.clientes)).toBe(true);
    expect(canOpenScreen(recepcao, 'financeiro', SCREENS.financeiro)).toBe(true);
    expect(canOpenScreen(recepcao, 'settings', SCREENS.settings)).toBe(true);
    // O perfil do consultor tem a permissão Carreira da equipe: a porta abre
    // aqui, e o canAccess recusa quem não a tem.
    expect(canOpenScreen(recepcao, 'consultorPerfil', SCREENS.consultorPerfil)).toBe(true);
    expect(canAccess('consultorPerfil', { ...recepcao, tenantModules: ['faltosos'] })).toBe(false);
    expect(canOpenScreen(recepcao, 'loja', SCREENS.loja)).toBe(false);
  });

  it('quem atende leads, com o papel professor, abre tudo', () => {
    const vende = { ...professor, acesso: { perfilId: 'p', permissoes: [], alcance: {}, atende: true, versao: 1 } };
    expect(canOpenScreen(vende, 'kanban', SCREENS.kanban)).toBe(true);
  });
});
