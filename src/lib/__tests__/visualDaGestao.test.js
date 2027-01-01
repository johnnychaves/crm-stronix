// O visual novo da STRONIX Gestão (27/12/2026): as cores e a letra moram em
// src/gestao.css, presas à classe `gestao`, e as peças em
// src/components/gestao/. Este teste segura o que faria a tela sair errada sem
// ninguém perceber:
// - o tema só vale dentro da classe, então nenhuma tela de hoje muda;
// - o que abre no body leva a classe, senão a janela sai com as cores antigas;
// - o contraste das cores, no claro e no escuro;
// - a letra num lugar só e nenhum texto abaixo de 13 px;
// - quem usa as peças está na lista daqui, e só tela da Gestão entra nela.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../..', import.meta.url));
const semComentario = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const css = semComentario(readFileSync(join(SRC, 'gestao.css'), 'utf8'));
const indexCss = readFileSync(join(SRC, 'index.css'), 'utf8');
const PECAS = join(SRC, 'components', 'gestao');
const pecas = Object.fromEntries(readdirSync(PECAS).map((nome) => [nome, readFileSync(join(PECAS, nome), 'utf8')]));

// Arquivos de src/ que podem usar as peças. Tela nova da Gestão entra aqui com
// a classe `gestao` na raiz. Tela que o Stronilead também abre não entra.
const TELAS_DO_VISUAL_NOVO = [
  'views/inicio/InicioView.jsx', 'views/dashboard/gestao/PainelDaGestao.jsx',
  'views/pipeline/PipelineGestao.jsx',
  'views/clientes/ClientesGestao.jsx', 'views/configuracoes/ConfiguracoesGestao.jsx',
  'views/relatorios/gestao/RelatoriosGestao.jsx',
  'views/ficha/FichaGestao.jsx',
  'views/financeiro/FinanceiroView.jsx',
  'views/leads/LeadsGestao.jsx', 'views/leads/CompromissosGestao.jsx',
  'views/meta/PartesDaMeta.jsx', 'views/agenda/gestao/PartesDaAgenda.jsx',
  'views/professores/ProfessoresView.jsx', 'views/professores/PerfilPartes.jsx',
  'views/rotinas/RotinasGestao.jsx',
  'views/crm/pecas.jsx',
];
// As partes de uma tela da lista, que só abrem dentro dela.
const PARTES_DAS_TELAS = [
  'views/agenda/gestao/ReagendarAula.jsx', 'views/inicio/InicioPartes.jsx', ...['BarraDoPainel', 'CrmDetalhes', 'CrmGestao', 'GerencialDetalhes', 'GerencialGestao', 'OperacionalDetalhes', 'OperacionalGestao', 'pecas'].map((nome) => `views/dashboard/gestao/${nome}.jsx`),
  'modals/NovoLeadGestao.jsx',
  'components/financeiro/receberPassos.jsx', 'modals/ReceberTitulosModal.jsx',
  'components/lancar/lancarPassos.jsx', 'modals/LancarContratoGaveta.jsx', 'modals/TrancamentoModal.jsx', 'modals/DesfechoGestao.jsx', 'modals/TransferenciaModal.jsx', 'modals/EncerrarRecorrenteModal.jsx', 'modals/FimDaRecorrenciaModal.jsx',
  'modals/QuerCancelarModal.jsx', 'modals/ComunidadeNomeModal.jsx', 'modals/LiberarBloqueioModal.jsx', 'modals/LiberarNextFitModal.jsx', 'modals/CorrigirGestao.jsx', 'modals/TrocarVencimentoModal.jsx', 'modals/CancelarTituloModal.jsx', 'modals/RenegociarModal.jsx', 'modals/NovaCobrancaModal.jsx', 'modals/LinkPagamentoModal.jsx', 'modals/VerRecebimentoModal.jsx', 'modals/CancelarNotaModal.jsx', 'components/financeiro/NotasDoRecebimento.jsx', 'modals/EncerrarFreepassModal.jsx', 'components/profile/contracts/AssinaturaDialog.jsx', 'modals/AtivarGestao.jsx', 'modals/CartaoDoContratoModal.jsx', 'modals/CartaoDoAlunoModal.jsx', 'views/ficha/PessoaDaJanela.jsx', 'components/financeiro/DevolucaoNoCartao.jsx',
  'views/settings/cadastro/CadastroObrigatorioSection.jsx',
  ...['CartaoDoQuadro', 'ColunaDoQuadro', 'FiltrosDoQuadro', 'MotivoDaPerda', 'SaidasDoQuadro', 'TrocaFunil'].map((nome) => `views/pipeline/${nome}.jsx`),
  ...['filtros', 'pecas'].map((nome) => `views/lista/${nome}.jsx`),
  'views/leads/PartesDeLeads.jsx', 'views/leads/ExportarCompromissos.jsx',
  ...['AgendaGestao', 'Experimentais', 'GavetaDaAula', 'GavetaDaGrade', 'GavetaDoHorario', 'GradeGestao', 'OcupacaoGestao', 'PresencaNaGaveta'].map((nome) => `views/agenda/gestao/${nome}.jsx`),
  ...['AgoraDaAvaliacao', 'AgoraDaMeta', 'JanelasDaCoordenacao', 'JanelasDaMeta', 'JanelasDosTreinos', 'LadoDaMeta', 'MetaDaCoordenacao', 'MetaDoProfessorGestao', 'MetaGestao', 'PartesDoAgora', 'RemarcarDaMeta'].map((nome) => `views/meta/${nome}.jsx`),
  ...['FiltrosDeClientes', 'PartesDeClientes'].map((nome) => `views/clientes/${nome}.jsx`),
  ...['BarraDosRelatorios', 'ListaDoRelatorio', 'Relatorio', 'useLiberarBloqueio'].map((nome) => `views/relatorios/gestao/${nome}.jsx`),
  ...['AgendarDaFicha', 'MudarFaseDaFicha', 'BloqueioDaFicha', 'CadastroEmGaveta', 'CalendarioDaFicha', 'ContratosDaFicha', 'DiaEHora', 'FinanceiroDaFicha', 'FrequenciaDaFicha', 'HistoricoDaFicha', 'FotoDaFicha', 'IndicacaoDaFicha', 'IndicacoesDaFicha', 'JanelaDaFicha', 'JanelasDaPessoa', 'RegistroDaFicha', 'LinhaDaFicha', 'PartesDaFicha', 'RegistrarDaFicha', 'SobreDaFicha', 'TopoDaFicha'].map((nome) => `views/ficha/${nome}.jsx`),
  ...['AReceberAba', 'CobrarAba', 'ControlesDaConta', 'FitAba', 'LinksAba', 'MenuDaParcela', 'NotasAba', 'PayPagamentosAba', 'PayRepassesAba', 'PayResumoAba', 'RecorrentesAba', 'filtros', 'pecas', 'pagar/Anexos', 'pagar/BarraDoPagar', 'pagar/CadastrosGaveta', 'pagar/LinhaDaConta', 'pagar/PagarAba'].map((nome) => `views/financeiro/${nome}.jsx`),
  ...['AderenciaTab', 'AulasTab', 'CarteiraTab', 'ConsultorAbas', 'ConsultorPerfilView', 'NpsTab', 'PerfilCabecalho', 'PerfilLista', 'PerfilNumeros', 'PlacarDaCarreira', 'ProfessorPerfilView', 'ProfessoresTabela', 'TrilhaNivelPopover', 'pecas'].map((nome) => `views/professores/${nome}.jsx`),
  ...['GavetasDaRotina', 'HojeGestao', 'ModeloGestao', 'ModelosGestao', 'pecas'].map((nome) => `views/rotinas/${nome}.jsx`),
  ...['AjustesGaveta', 'AutomacaoEditor', 'Enviadas', 'MensagensView', 'ModelosProntos', 'NumeroDoZap', 'ReguaEditor', 'ReguasAcompanhamento', 'ReguasLeads'].map((nome) => `views/mensagens/${nome}.jsx`),
  ...['FeedView', 'PedidosDoFeed', 'PostagemGaveta', 'ProdutoCampos'].map((nome) => `views/feed/${nome}.jsx`),
  ...['ClubeView', 'ComoGanha', 'PremioGaveta', 'Premios', 'Resgates'].map((nome) => `views/clube/${nome}.jsx`),
  ...['PesquisaForm', 'PesquisasView', 'Professores', 'Resultado', 'TodasAsPesquisas'].map((nome) => `views/pesquisas/${nome}.jsx`),
  ...['ChaveDeLigar', 'ComunidadePagina', 'LojaGestao', 'NotaFiscalPagina'].map((nome) => `views/loja/${nome}.jsx`),
  ...['EditorDoItem', 'bits', 'confirmar', 'pecas'].map((nome) => `views/configuracoes/${nome}.jsx`),
  ...['CatracaPagina', 'CoachPagina', 'CobrancaPagina', 'DadosDaPessoa', 'FaltasPagina', 'FotoDaPessoa', 'FunisPagina', 'ItensDaLista', 'MarcaPagina', 'PayPagina', 'PessoaFicha', 'PessoasPagina', 'TransferirPagina', 'PlanoPagina', 'conexoes'].map((nome) => `views/configuracoes/paginas/${nome}.jsx`),
  ...['CarreiraSettingsSection', 'TrilhaEditor', 'TrilhaGrade', 'TrilhaRegras'].map((nome) => `views/settings/carreira/${nome}.jsx`),
  ...['ComissoesMes', 'ComissoesSection', 'ContasDaComissao', 'RegraGaveta'].map((nome) => `views/settings/comissoes/${nome}.jsx`),
  ...['ContratoGaveta', 'ContratosSection'].map((nome) => `views/settings/contratos/${nome}.jsx`),
  ...['EditorDaMeta', 'MesAnoBalao', 'MetasSection', 'NiveisDialog'].map((nome) => `views/settings/metas/${nome}.jsx`),
  ...['EditorDoModelo', 'ImportarModelo', 'ModelosContratoSection'].map((nome) => `views/settings/modelosContrato/${nome}.jsx`),
  ...['MapaDoPerfil', 'PerfilEditor', 'PerfisSection'].map((nome) => `views/settings/perfis/${nome}.jsx`),
];

function blocos(seletor) {
  const re = new RegExp(`(?:^|\\n)\\s*${seletor.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`, 'g');
  return [...css.matchAll(re)].map((m) => m[1]);
}
const variaveis = (corpo) => Object.fromEntries([...corpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const claro = variaveis(blocos('.gestao')[0]);
const escuro = { ...claro, ...variaveis(blocos('.dark .gestao')[0]) };

// --- contraste (WCAG 2.x) ----------------------------------------------------
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luz = (c) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const razao = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const mistura = (frente, fundo, a) => frente.map((v, i) => v * a + fundo[i] * (1 - a));
// No escuro, o fundo suave escrito à mão é cinza: dark:bg-foreground/[.12] e, com
// o mouse em cima, /[.16].
const CINZA = [0.12, 0.16];

const TEXTO = [
  ['--foreground', '--background'], ['--foreground', '--muted'], ['--foreground', '--secondary'],
  ['--card-foreground', '--card'], ['--popover-foreground', '--popover'],
  ['--primary-foreground', '--primary'], ['--secondary-foreground', '--secondary'],
  ['--accent-foreground', '--accent'], ['--destructive-foreground', '--destructive'],
  ['--muted-foreground', '--background'], ['--muted-foreground', '--muted'],
  ['--muted-foreground', '--card'], ['--muted-foreground', '--popover'], ['--muted-foreground', '--secondary'],
  ['--destructive', '--background'], ['--destructive', '--card'],
  ['--marca-texto', '--background'], ['--marca-texto', '--card'], ['--marca-texto', '--muted'],
  ...['--grave-texto', '--atencao-texto', '--tranquilo-texto']
    .flatMap((c) => ['--background', '--card', '--muted', '--secondary'].map((fundo) => [c, fundo])),
];

describe.each([['claro', claro], ['escuro', escuro]])('contraste no %s', (_, tema) => {
  const cor = (nome) => rgb(tema[nome]);

  it.each(TEXTO)('%s sobre %s dá 4,5:1 ou mais', (texto, fundo) => {
    expect(razao(cor(texto), cor(fundo))).toBeGreaterThanOrEqual(4.5);
  });

  it('o texto de exemplo do campo se lê no fundo do campo (bg-input/50)', () => {
    const campo = mistura(cor('--input'), cor('--background'), 0.5);
    expect(razao(cor('--muted-foreground'), campo)).toBeGreaterThanOrEqual(4.5);
  });

  // No claro o fundo é o próprio vermelho, de leve; no escuro, o cinza (CINZA).
  it('o vermelho se lê no fundo do botão e do selo de perigo', () => {
    const fundos = tema === claro
      ? [0.1, 0.2].map((a) => mistura(cor('--destructive'), cor('--background'), a))
      : CINZA.flatMap((a) => ['--background', '--card'].map((f) => mistura(cor('--foreground'), cor(f), a)));
    for (const f of fundos) expect(razao(cor('--destructive'), f), `${f}`).toBeGreaterThanOrEqual(4.5);
  });

  it('o anel do foco e o laranja da marca dão 3:1 nos fundos da tela', () => {
    for (const fundo of ['--background', '--card', '--popover', '--muted', '--secondary']) {
      expect(razao(cor('--ring'), cor(fundo)), fundo).toBeGreaterThanOrEqual(3);
      expect(razao(cor('--marca'), cor(fundo)), fundo).toBeGreaterThanOrEqual(3);
    }
  });
});

// Os assuntos: a cor de cada um e a força das tintas, lidas do próprio CSS.
const DE_SLOT = /^(\.dark )?:where\(\.gestao, \.gestao \*\)\[data-slot=(quadro|dialog-content|sheet-content|papel|papel-sombra|papel-codigo|cartao-banco)\](:focus)?$/;
const DE_ASSUNTO = /:where\(\.gestao, \.gestao \*\)\[data-assunto(?:=([a-z]+))?\]$/;
const regras = [...css.matchAll(/([^{};]+)\{([^}]*)\}/g)].map((m) => [m[1].trim(), variaveis(m[2])]);
const doAssunto = regras.filter(([s]) => DE_ASSUNTO.test(s)).map(([s, v]) => ({ nome: DE_ASSUNTO.exec(s)[1], noEscuro: s.startsWith('.dark '), v }));
const ASSUNTOS = Object.fromEntries(doAssunto.filter((r) => r.v['--assunto'])
  .map((r) => [r.nome, r.v['--assunto'].match(/var\((--[a-z]+)\)/)[1]]));
const forca = (nome, tinta, noEscuro) => {
  const valem = doAssunto.filter((r) => r.v[tinta] && r.noEscuro === noEscuro);
  const regra = valem.find((r) => r.nome === nome) ?? valem.find((r) => !r.nome);
  const [, de, a] = regra.v[tinta].match(/(var\(--assunto\)|#ffffff) (\d+)%, transparent/);
  return { de, a: Number(a) / 100 };
};

describe.each([['claro', claro], ['escuro', escuro]])('os assuntos no %s', (qual, tema) => {
  const cor = (nome) => rgb(tema[nome]);
  const fundo = (nome, tinta, base = cor('--background')) => {
    const { de, a } = forca(nome, tinta, qual === 'escuro');
    return mistura(de === '#ffffff' ? rgb(de) : cor(ASSUNTOS[nome]), base, a);
  };

  it('são os nove, cada um com a cor e a cor do texto dele', () => {
    expect(Object.keys(ASSUNTOS).sort()).toEqual(['atencao', 'azul', 'ciano', 'grave', 'laranja', 'neutro', 'rosa', 'roxo', 'tranquilo']);
    for (const r of doAssunto.filter((x) => x.v['--assunto'])) expect(r.v['--assunto-texto']).toBe(`var(${ASSUNTOS[r.nome]}-texto)`);
  });

  it.each(Object.keys(ASSUNTOS))('%s: o texto se lê na tinta, na tinta forte e com o mouse em cima', (nome) => {
    const tinta = fundo(nome, '--tinta');
    const texto = cor(`${ASSUNTOS[nome]}-texto`);
    for (const [onde, f] of [['tinta', tinta], ['tinta forte', fundo(nome, '--tinta-forte')], ['tinta sobre tinta', fundo(nome, '--tinta', tinta)]]) {
      expect(razao(texto, f), onde).toBeGreaterThanOrEqual(4.5);
      expect(razao(cor('--foreground'), f), onde).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(Object.keys(ASSUNTOS))('%s: o cinza e a gravidade se leem na tinta', (nome) => {
    for (const texto of ['--muted-foreground', '--grave-texto', '--atencao-texto', '--tranquilo-texto']) {
      expect(razao(cor(texto), fundo(nome, '--tinta')), texto).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('o item aceso do menu, a pílula escolhida e as iniciais se leem na marca suave', () => {
    const fundos = qual === 'claro'
      ? [0.13, 0.16, 0.18].map((a) => mistura(cor('--marca'), cor('--background'), a))
      : [cor('--accent'), ...CINZA.flatMap((a) => ['--background', '--card'].map((f) => mistura(cor('--foreground'), cor(f), a)))];
    for (const f of fundos) expect(razao(cor('--marca-texto'), f), `${f}`).toBeGreaterThanOrEqual(4.5);
  });

  if (qual === 'escuro') {
    it.each(Object.keys(ASSUNTOS))('%s: o texto se lê na tinta e na tinta forte dentro do quadro cinza', (nome) => {
      for (const tinta of ['--tinta', '--tinta-forte']) expect(razao(cor(`${ASSUNTOS[nome]}-texto`), fundo(nome, tinta, cor('--card'))), tinta).toBeGreaterThanOrEqual(4.5);
    });
  }
});

// Johnny, 28/12/2026: "As cores... novamente, não estão combinando com o fundo
// escuro". Laranja, amarelo e verde de leve sobre o preto viram marrom, oliva e
// lama. No escuro, todo fundo suave é cinza, e a cor fica no ícone e na letra.
describe('no escuro nenhum fundo suave leva cor', () => {
  it('a tinta dos assuntos é cinza', () => {
    for (const r of doAssunto.filter((x) => x.noEscuro)) {
      for (const t of ['--tinta', '--tinta-forte']) expect(r.v[t]).toMatch(/^color-mix\(in srgb, #ffffff \d+%, transparent\)$/);
    }
  });

  it('os tons claros das cores do Tailwind são cinza', () => {
    for (const [nome, valor] of Object.entries(escuro).filter(([k]) => /^--color-(brand|accent|emerald|amber|rose)-(50|100|200)$/.test(k))) {
      const c = rgb(valor);
      expect(Math.max(...c) - Math.min(...c), `${nome} ${valor}`).toBeLessThanOrEqual(6);
    }
  });

  it('a marca e a gravidade de leve trazem o cinza do escuro ao lado', () => {
    const todos = (pasta) => readdirSync(pasta).flatMap((n) => {
      const c = join(pasta, n);
      return statSync(c).isDirectory() ? (n === '__tests__' ? [] : todos(c)) : /\.jsx?$/.test(n) ? [c] : [];
    });
    const sem = [];
    for (const arquivo of todos(SRC)) {
      for (const [, texto] of readFileSync(arquivo, 'utf8').matchAll(/["'`]([^"'`\n]*)["'`]/g)) {
        const classes = texto.split(/\s+/);
        for (const c of classes) {
          const m = /^(hover:)?bg-(?:marca|grave|atencao|tranquilo)\/(\d+)$/.exec(c);
          if (m && Number(m[2]) <= 25 && !classes.some((x) => x.startsWith(`dark:${m[1] ?? ''}bg-`))) sem.push(`${relative(SRC, arquivo)} ${c}`);
        }
      }
    }
    expect(sem).toEqual([]);
  });
});

describe('o tema fica preso à classe gestao', () => {
  it('o app.css traz o index.css e depois o tema, e é a folha do app', () => {
    const linhas = semComentario(readFileSync(join(SRC, 'app.css'), 'utf8')).split('\n').map((l) => l.trim()).filter(Boolean);
    expect(linhas).toEqual(['@import "./index.css";', '@import "./gestao.css";']);
    expect(readFileSync(join(SRC, 'main.jsx'), 'utf8')).toContain("import './app.css'");
  });

  // O programa da catraca lê o index.css, e mudança nele na main publica versão
  // nova nos computadores da recepção (catraca-instalador.yml).
  it('o index.css não traz o tema', () => {
    expect(indexCss).not.toContain('gestao');
  });

  it('toda regra do arquivo começa pela classe; do tema do Tailwind, só a marca, a gravidade e o assunto', () => {
    const seletores = [...css.matchAll(/([^{};]+)\{/g)].map((m) => m[1].trim());
    for (const s of seletores.filter((x) => !x.startsWith('@'))) {
      if (DE_ASSUNTO.test(s)) continue;
      // O quadro tingido das Configurações, o papel da maquininha do Receber e, no
      // escuro, a janela e a gaveta.
      if (s.split(',\n').every((x) => DE_SLOT.test(x))) continue;
      // A mãozinha de arrastar do tema claro, com teste próprio.
      if (s.split(',\n').every((x) => /^:root:not\(\.dark\) \.gestao \.[\w\\:-]*cursor-grab(bing)?(:active)?$/.test(x))) continue;
      expect(s).toMatch(/^(\.gestao|\.dark \.gestao|:where\(\.gestao(, \.gestao \*(::before|::after)?)*\))$/);
    }
    expect(seletores.filter((s) => s.startsWith('@'))).toEqual(['@theme inline', '@layer base']);
    expect(Object.keys(variaveis(blocos('@theme inline')[0]))).toEqual(
      [...['marca', 'grave', 'atencao', 'tranquilo', 'assunto'].flatMap((c) => [`--color-${c}`, `--color-${c}-texto`]), '--color-tinta', '--color-tinta-forte']);
  });

  it('na janela e na gaveta do escuro, o campo aparece e o texto dele se lê', () => {
    const daJanela = variaveis(css.match(/\[data-slot=sheet-content\] \{([^}]*)\}/)[1]);
    for (const fundo of [daJanela['--muted'], daJanela['--secondary']]) {
      expect(fundo).not.toBe(escuro['--popover']);
      for (const texto of ['--foreground', '--muted-foreground', '--grave-texto', '--atencao-texto', '--tranquilo-texto', '--marca-texto']) {
        expect(razao(rgb(escuro[texto]), rgb(fundo)), `${texto} em ${fundo}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('o escuro troca toda cor do claro', () => {
    const cores = Object.keys(claro).filter((k) => claro[k].startsWith('#'));
    expect(Object.keys(variaveis(blocos('.dark .gestao')[0])).sort()).toEqual(cores.sort());
  });

  it('a letra mora numa variável só, e a do aparelho vem antes da Inter', () => {
    expect(claro['--font-sans']).toBe('var(--gestao-letra)');
    expect(claro['--font-display']).toBe('var(--gestao-letra)');
    expect(claro['--gestao-letra']).toMatch(/^-apple-system, BlinkMacSystemFont, 'Inter',/);
    expect(Object.values(pecas).join('')).not.toMatch(/font-(sans|display|mono)\b|font-\[/);
  });
});

describe('as peças', () => {
  const strings = (fonte) => [...fonte.matchAll(/"([^"\n]*)"/g)].map((m) => m[1]);

  it('o que abre no body leva a classe gestao', () => {
    const partes = [];
    for (const [nome, fonte] of Object.entries(pecas)) {
      if (!fonte.includes('.Portal')) continue;
      const re = /<\w+Primitive\.(Content|SubContent|Overlay)\b[\s\S]*?className=\{cn\(\s*"([^"]*)"/g;
      for (const m of fonte.matchAll(re)) {
        partes.push(`${nome} ${m[1]}`);
        expect(m[2].split(' '), `${nome} ${m[1]}`).toContain('gestao');
      }
    }
    expect(partes.sort()).toEqual([
      'dialog.jsx Content', 'dialog.jsx Overlay', 'dropdown-menu.jsx Content', 'dropdown-menu.jsx SubContent',
      'popover.jsx Content', 'select.jsx Content', 'sheet.jsx Content', 'sheet.jsx Overlay', 'tooltip.jsx Content',
    ]);
  });

  it('nenhum texto abaixo de 13 px, nenhuma cor solta e o anel do foco do app', () => {
    for (const [nome, fonte] of Object.entries(pecas)) {
      for (const classe of strings(fonte).join(' ').split(/\s+/)) {
        const px = /text-\[([\d.]+)px\]$/.exec(classe);
        if (px) expect(Number(px[1]), `${nome} ${classe}`).toBeGreaterThanOrEqual(13);
        expect(classe, nome).not.toMatch(/(^|:)text-xs(\/|$)/);
        expect(classe, nome).not.toMatch(/#[0-9a-f]{3,8}|(bg|text|border|ring)-(gray|slate|zinc|neutral|stone|brand|ink|paper)-/i);
        expect(classe, nome).not.toMatch(/focus-visible\]?:ring-(\d|\[|ring|destructive)/);
      }
    }
  });

  // A altura da lista vem por data-[size], que vence um h-11 solto: no toque ela
  // tem de vir pela mesma variante. Na chave e no botão pequeno, quem cresce é a
  // área em volta.
  it('no toque, a lista, a chave e o botão pequeno chegam a 44 px', () => {
    expect(pecas['select.jsx']).toContain('pointer-coarse:data-[size=default]:h-11');
    expect(pecas['switch.jsx']).toContain('pointer-coarse:after:-inset-y-3');
    expect(pecas['button.jsx']).toMatch(/"icon-sm": "relative size-7 pointer-coarse:after:absolute pointer-coarse:after:-inset-2"/);
  });

  it('não sobra nada do registro do shadcn', () => {
    // O `data-open:` e os outros atalhos do registro não existem aqui: sem a
    // tradução, a classe não gera CSS nenhum e a peça perde o estado calada.
    for (const [nome, fonte] of Object.entries(pecas)) {
      expect(fonte, nome).not.toMatch(/\bcn-[a-z]|IconPlaceholder|React\.ComponentProps|>Close</);
      expect(fonte, nome).not.toMatch(/data-(open|closed|checked|unchecked|active|disabled|placeholder|horizontal|vertical|inset)[:/]/);
    }
  });
});

describe('a mãozinha de arrastar', () => {
  // Bug de 28/12/2026: no Windows ela é branca e sumia no Pipeline claro.
  it('no claro tem desenho escuro com a borda branca, e a do aparelho de reserva', () => {
    const regras = [...css.matchAll(/([^{};]+)\{ cursor: url\("data:image\/svg\+xml,([^"]+)"\) 14 14, (\w+); \}/g)];
    expect(regras.map((r) => r[3])).toEqual(['grab', 'grabbing']);
    for (const [, seletores, desenho] of regras) {
      for (const s of seletores.split(',')) expect(s.trim()).toMatch(/^:root:not\(\.dark\) \.gestao \./);
      const svg = decodeURIComponent(desenho);
      expect(svg).toMatch(/fill='#1d1d1f'/);
      expect(svg).toMatch(/stroke='#fff' stroke-width='4'/);
    }
    expect(regras[1][1]).toContain('.active\\:cursor-grabbing:active');
  });
});

describe('quem usa as peças', () => {
  const arquivos = (pasta) => readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) return nome === '__tests__' ? [] : arquivos(caminho);
    return /\.jsx?$/.test(nome) ? [caminho] : [];
  });

  it('o Cadastrar lead abre a gaveta do produto da academia', () => {
    const app = readFileSync(join(SRC, 'App.jsx'), 'utf8');
    expect(app).toContain('const NovoLead = gestao ? NovoLeadGestao : AddLeadModal;');
    expect(app).toContain('<NovoLead\n');
  });

  it('nenhuma abre a caixinha do navegador: a pergunta é a janela da Gestão', () => {
    const abrem = [...TELAS_DO_VISUAL_NOVO, ...PARTES_DAS_TELAS]
      .filter((tela) => /window\.(confirm|alert|prompt)\(/.test(readFileSync(join(SRC, tela), 'utf8')));
    expect(abrem).toEqual([]);
  });

  // Johnny, 01/01/2027: "ao invés dele ficar no canto, ele está quase no centro
  // da tela". A tela com rolador próprio fica dentro do limite de 1600 px do
  // App, e no monitor largo a barra para no fim desse limite. Quem rola a
  // página é o App. O Pipeline tem altura fixa porque rola por coluna.
  it('nenhuma tela tem rolador próprio: a barra de rolagem fica no canto da janela', () => {
    const comRolador = TELAS_DO_VISUAL_NOVO.filter((tela) => tela !== 'views/pipeline/PipelineGestao.jsx')
      .filter((tela) => /(?<!min-)h-\[calc\(100%\+[24]rem\)\]/.test(readFileSync(join(SRC, tela), 'utf8')));
    expect(comRolador).toEqual([]);
    // A fila da Meta sobe a página por este atributo.
    expect(readFileSync(join(SRC, 'App.jsx'), 'utf8')).toMatch(/ref=\{contentScrollRef\} data-rolagem /);
  });

  it('só as telas da lista importam, e cada uma leva a classe', () => {
    const usam = arquivos(SRC)
      .filter((c) => !c.startsWith(PECAS) && /components\/gestao\//.test(readFileSync(c, 'utf8')))
      .map((c) => relative(SRC, c).replaceAll('\\', '/'));
    expect(usam.sort()).toEqual([...TELAS_DO_VISUAL_NOVO, ...PARTES_DAS_TELAS].filter((c) => usam.includes(c)).sort());
    for (const tela of TELAS_DO_VISUAL_NOVO) expect(readFileSync(join(SRC, tela), 'utf8'), tela).toMatch(/["'`\s]gestao["'`\s]/);
  });
});
