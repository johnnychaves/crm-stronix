// O que é do Gestor e o que é permissão do perfil de acesso (spec
// 2026-12-01-perfis-de-acesso). Decisão que o perfil pode dar a outra pessoa
// pergunta ao can, nunca ao isGestor. Os arquivos abaixo continuam com
// isGestor por um motivo escrito; arquivo novo com isGestor derruba o CI até
// alguém decidir se é permissão.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../..', import.meta.url));

const PERMITIDOS = {
  'lib/acesso.js': 'define o isGestor e o Gestor que pode tudo',
  'lib/routes.js': 'Perfil da academia e Plano continuam do Gestor',
  'lib/settingsRail.js': 'o Gestor vê o trilho inteiro; Equipe, Conexões e Perfis de acesso são dele',
  'App.jsx': 'configuração inicial, bloqueio da academia, Plano, Perfil e avisos da academia',
  'lib/kanban.js': 'o Pipeline do Gestor abre na academia; o dos outros, na carteira',
  'lib/notifications.js': 'o Gestor recebe as indicações da academia; os outros, as da carteira',
  'lib/announcements.js': 'novidades com público gestor',
  'components/WhatsNewModal.jsx': 'novidades com público gestor',
  'components/layout/NotificationBell.jsx': 'texto do sino da academia ou da carteira',
  'lib/inicio/avisosNovos.js': 'avisos da academia para o Gestor, da carteira para os outros',
  'hooks/useAvisosNovos.js': 'aviso da catraca e destino do aviso de meta',
  'lib/rotinas.js': 'o Gestor não segue modelo de rotina (é o tipo da pessoa)',
  'lib/carreiraConsultor.js': 'o Gestor não tem perfil de consultor (é o tipo da pessoa)',
  'views/settings/PaceSection.jsx': 'rótulo "(gestor)" ao lado do nome',
  'views/settings/TeamAccessSection.jsx': 'o Gestor não é excluído por aqui',
  'views/loja/LojaGestao.jsx': 'só o Gestor liga e desliga a emissão de notas fiscais (o servidor confere)',
  'views/settings/equipe/CadastrarPessoa.jsx': 'quem não é gestor cadastra só no perfil Consultor (PR 4c)',
  'views/settings/equipe/DarAcessoDialog.jsx': 'quem não é gestor dá acesso só no perfil Consultor (PR 4c)',
  'views/settings/equipe/EditarAcessoDialog.jsx': 'o papel do Gestor não se troca por aqui',
  'views/settings/equipe/FichaAcesso.jsx': 'o acesso do Gestor não se tira por aqui',
  'views/dashboard/DashboardGerencialView.jsx': 'rótulo "Gestor · também vende"',
  'views/inicio/InicioView.jsx': 'os números do Início do Gestor',
  'views/professores/ConsultorPerfilView.jsx': 'só o Gestor troca a própria trilha e o próprio nível',
  'views/professores/ProfessorPerfilView.jsx': 'só o Gestor troca a própria trilha e o próprio nível',
};

function arquivos(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const cheio = join(dir, nome);
    if (statSync(cheio).isDirectory()) { if (nome !== '__tests__') out.push(...arquivos(cheio)); }
    else if (/\.jsx?$/.test(nome)) out.push(cheio);
  }
  return out;
}
const rel = (f) => relative(SRC, f).split(sep).join('/');
const semComentario = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/([^:'"`])\/\/.*$/gm, '$1');
const usam = () => arquivos(SRC).filter((f) => /\bisGestor\(/.test(semComentario(readFileSync(f, 'utf8')))).map(rel);

describe('isGestor só onde é do Gestor', () => {
  it('nenhum arquivo fora da lista decide por isGestor', () => {
    expect(usam().filter((r) => !Object.hasOwn(PERMITIDOS, r))).toEqual([]);
  });

  it('a lista não guarda arquivo que já não usa isGestor', () => {
    const atuais = new Set(usam());
    expect(Object.keys(PERMITIDOS).filter((r) => !atuais.has(r))).toEqual([]);
  });
});
