// A agenda e o financeiro do aluno pelo app do Coach (api/_coachAgenda*.js, api/_coachFinanceiro*.js) leem as contas da
// Agenda em src/lib/agenda/ com o SDK de servidor. Nada no caminho delas pode
// chegar a pacote nem ao firebase.js (SDK do navegador) ou ao dailyGoal.js
// (lucide-react). Segue os imports de verdade, arquivo por arquivo, como a
// professorContasImports.test.js. Os únicos pacotes aceitos são os do servidor,
// e só nos arquivos da api/.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IMPORT_RE = /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;
const stripComments = (text) => text
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/([^:'"`])\/\/.*$/gm, '$1');
const specifiersOf = (text) => [...stripComments(text).matchAll(IMPORT_RE)].map((m) => m[1] ?? m[2]);

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const relativo = (arquivo) => path.relative(REPO, arquivo).split(path.sep).join('/');
// Os arquivos da api/ que já usam o SDK de servidor ficam fora da varredura.
const PARADA = new Set(['api/_firebaseAdmin.js', 'api/_rateLimit.js', 'api/_zapLead.js', 'api/_catracaBase.js']);

function grafoDe(entrada) {
  const arquivos = new Set();
  const pacotes = new Set();
  const visitar = (arquivo) => {
    const rel = relativo(arquivo);
    if (arquivos.has(rel)) return;
    arquivos.add(rel);
    if (PARADA.has(rel)) return;
    for (const spec of specifiersOf(readFileSync(arquivo, 'utf8'))) {
      if (spec.startsWith('.')) visitar(path.resolve(path.dirname(arquivo), spec));
      else pacotes.add(`${spec} (${rel})`);
    }
  };
  visitar(path.join(REPO, entrada));
  return { arquivos: [...arquivos], pacotes: [...pacotes] };
}

const PROIBIDOS = ['src/lib/firebase.js', 'src/lib/dailyGoal.js', 'src/lib/agenda/agendaWrites.js', 'src/lib/agenda/aulasGravadas.js'];

describe('imports da agenda do aluno', () => {
  for (const entrada of ['api/_coachAgenda.js', 'api/_coachTurma.js', 'api/_coachSemana.js', 'api/_coachAulas.js', 'api/_coachFinanceiro.js', 'api/_coachMeta.js', 'api/_coordenacao.js', 'api/_coachFit.js', 'src/lib/agenda/reservas.js']) {
    it(`${entrada} não chega a pacote nem ao SDK do navegador`, () => {
      const { arquivos, pacotes } = grafoDe(entrada);
      expect(pacotes).toEqual([]);
      expect(arquivos.filter((a) => PROIBIDOS.includes(a))).toEqual([]);
    });
  }
});

// O Feed da academia no app do aluno (api/_coachFeed*.js) lê as contas puras de
// src/lib/feed/ e nunca a gravação do navegador nem as fotos (Storage do navegador).
const PROIBIDOS_DO_FEED = [...PROIBIDOS, 'src/lib/feed/feedWrites.js', 'src/lib/feed/fotos.js', 'src/hooks/useFeed.js'];

describe('imports do Feed do aluno', () => {
  it('api/_coachFeed.js não chega a pacote nem ao SDK do navegador', () => {
    const { arquivos, pacotes } = grafoDe('api/_coachFeed.js');
    expect(pacotes).toEqual([]);
    expect(arquivos.filter((a) => PROIBIDOS_DO_FEED.includes(a))).toEqual([]);
    expect(arquivos).toContain('src/lib/feed/publico.js');
    expect(arquivos).toContain('src/lib/feed/produto.js');
  });
});

// As mensagens do canal app (api/_coachMensagens.js) usam o banco do envio
// (api/_mensagens.js, com os módulos do servidor) e as contas puras da fila, e
// nunca a gravação do navegador, as telas das Mensagens nem pacote de tela.
describe('imports das mensagens do app', () => {
  it('api/_coachMensagens.js não chega a pacote de tela nem ao SDK do navegador', () => {
    const { arquivos, pacotes } = grafoDe('api/_coachMensagens.js');
    expect(pacotes.filter((p) => !/^(node:|@sentry\/node |@vercel\/functions |firebase-admin)/.test(p))).toEqual([]);
    expect(arquivos.filter((a) => [...PROIBIDOS, 'src/lib/mensagens/mensagensWrites.js', 'src/hooks/useMensagens.js'].includes(a))).toEqual([]);
    expect(arquivos).toContain('src/lib/mensagens/fila.js');
  });
});

// O pagamento da parcela pelo app (api/_coachPagar.js) usa o link do STRONIX Pay
// (api/_pay.js, com os módulos do servidor).
describe('imports do pagamento pelo app', () => {
  it('api/_coachPagar.js não chega a pacote de tela nem ao SDK do navegador', () => {
    const { arquivos, pacotes } = grafoDe('api/_coachPagar.js');
    expect(pacotes.filter((p) => !/^(node:|@sentry\/node |@vercel\/functions |firebase-admin)/.test(p))).toEqual([]);
    expect(arquivos.filter((a) => PROIBIDOS.includes(a))).toEqual([]);
    expect(arquivos).toContain('src/lib/pay/recorrencia.js');
  });
});

// A pesquisa de NPS no app (api/_coachNps.js) usa as contas de src/lib/professor/
// e o banco do _npsDados.js, dividido com a página pública.
describe('imports da pesquisa de NPS do app', () => {
  it('api/_coachNps.js não chega a pacote nem ao SDK do navegador', () => {
    const { arquivos, pacotes } = grafoDe('api/_coachNps.js');
    expect(pacotes).toEqual([]);
    expect(arquivos.filter((a) => [...PROIBIDOS, 'src/lib/npsWrites.js'].includes(a))).toEqual([]);
    expect(arquivos).toContain('src/lib/professor/pesquisas.js');
  });
});

// O Clube de recompensas (api/_coachClube.js no app, api/_clube.js na equipe e
// na tarefa da manhã) usa as contas de src/lib/clube/.
describe('imports do Clube de recompensas', () => {
  it.each(['api/_coachClube.js', 'api/_clube.js', 'api/_coachComunidade.js', 'api/_comunidade.js'])('%s não chega a pacote de tela nem ao SDK do navegador', (arquivo) => {
    const { arquivos, pacotes } = grafoDe(arquivo);
    expect(pacotes.filter((p) => !/^(node:|@sentry\/node |@vercel\/functions |firebase-admin)/.test(p))).toEqual([]);
    expect(arquivos.filter((a) => [...PROIBIDOS, 'src/lib/clubeWrites.js'].includes(a))).toEqual([]);
    expect(arquivos).toContain('src/lib/clube/pontos.js');
  });
});
