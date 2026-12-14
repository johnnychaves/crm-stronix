// Ponte de mentira, só fora do Electron (vite no navegador): dá para ver as
// telas e tirar as capturas sem computador ligado nem catraca. Nomes e dados
// inventados. A cena vem do endereço: ?cena=ligar | impressao | offline, e
// &config=aberta para abrir as Configurações sem login.
import { montarFichaHtml, lerFicha } from '../main/ficha.js';
import { MOTIVOS_DE_LIBERACAO, MOTIVO_QUE_PEDE_OBS } from '../../../src/lib/catracaLiberacao.js';

const q = new URLSearchParams(location.search);
const cena = q.get('cena') || 'recepcao';
const modo = cena === 'impressao' ? 'impressao' : 'recepcao';
if (q.get('tema') === 'escuro') document.documentElement.classList.add('dark');

const agora = new Date();
const iso = (h, m) => { const d = new Date(agora); d.setHours(h, m, 0, 0); return d.toISOString(); };

const ALUNOS = [
  { leadId: 'l1', nome: 'Marina Duarte', plano: 'Plano Anual Musculação', situacao: 'ativo', venceEm: '2027-08-31', professor: 'Rafael Lima', ultimaPresenca: { dia: '2026-12-12', hora: '07:12' }, avisos: [] },
  { leadId: 'l2', nome: 'Caio Fernandes', plano: 'Plano Mensal', situacao: 'a_vencer', venceEm: '2026-12-18', professor: 'Bruna Alves', ultimaPresenca: { dia: '2026-12-11', hora: '18:40' }, avisos: [{ tipo: 'contrato-vence', texto: 'Contrato vence em 4 dias' }] },
  { leadId: 'l3', nome: 'Patrícia Moura', plano: 'Plano Semestral', situacao: 'ativo', venceEm: '2027-03-10', professor: 'Rafael Lima', ultimaPresenca: { dia: '2026-12-13', hora: '09:05' }, avisos: [{ tipo: 'parcela-vencida', texto: 'Parcela vencida há 6 dias' }] },
  { leadId: 'l4', nome: 'Lucas Nogueira', plano: 'Plano Trimestral', situacao: 'ativo', venceEm: '2027-01-20', professor: 'Bruna Alves', ultimaPresenca: { dia: '2026-12-13', hora: '06:58' }, avisos: [] },
  { leadId: 'l5', nome: 'Fernanda Rocha', plano: 'Plano Anual Musculação', situacao: 'ativo', venceEm: '2027-05-02', professor: 'Diego Costa', ultimaPresenca: { dia: '2026-12-12', hora: '19:20' }, avisos: [{ tipo: 'contrato-sem-assinatura', texto: 'Contrato sem assinatura' }] },
  { leadId: 'l6', nome: 'Rodrigo Pacheco', plano: 'Plano Mensal', situacao: 'vencido', venceEm: '2026-12-05', professor: 'Diego Costa', ultimaPresenca: { dia: '2026-12-04', hora: '17:30' }, avisos: [{ tipo: 'contrato-vencido', texto: 'Contrato vencido há 9 dias' }] },
  { leadId: 'l7', nome: 'Juliana Prado', plano: 'Plano Semestral', situacao: 'ativo', venceEm: '2027-04-15', professor: 'Rafael Lima', ultimaPresenca: { dia: '2026-12-13', hora: '07:30' }, avisos: [] },
  { leadId: 'l8', nome: 'Thiago Martins', plano: 'Plano Anual Musculação', situacao: 'ativo', venceEm: '2027-09-01', professor: 'Bruna Alves', ultimaPresenca: { dia: '2026-12-12', hora: '12:10' }, avisos: [] },
].map((a) => ({ ...a, foto: null, idsCliente: [] }));
const porLead = new Map(ALUNOS.map((a) => [a.leadId, a]));

const passagem = (leadId, hora, extra = {}) => {
  const a = porLead.get(leadId);
  return { chave: `${leadId}-${hora}`, hora, meio: 'rosto', leadId, nome: a?.nome ?? null, foto: null, avisos: a?.avisos ?? [], guardada: false, semCadastro: false, ...extra };
};

const offline = cena === 'offline';
let passagens = [
  passagem('l3', '09:42', { guardada: offline }),
  passagem('l1', '09:38', { guardada: offline }),
  passagem('l4', '09:31', { guardada: offline }),
  { chave: 'x-0925', hora: '09:25', meio: 'mao', leadId: null, nome: 'Ana (aula experimental)', foto: null, avisos: [], guardada: false, semCadastro: false, motivo: 'Aula experimental ou visitante', porNome: 'Camila', abriu: true },
  passagem('l2', '09:12'),
  passagem('l7', '08:55'),
  { chave: 'sem-0849', hora: '08:49', meio: 'rosto', leadId: null, nome: null, foto: null, avisos: [], guardada: false, semCadastro: true },
  passagem('l8', '08:31'),
  passagem('l5', '08:10'),
];
if (modo === 'impressao') passagens = passagens.filter((p) => p.leadId).map((p) => ({ ...p, meio: 'rosto' }));

const contadores = () => ({
  entradas: passagens.length,
  comAviso: passagens.filter((p) => p.avisos.length).length,
  aMao: passagens.filter((p) => p.meio === 'mao').length,
  semCadastro: passagens.filter((p) => p.semCadastro).length,
});

let configAberta = q.get('config') === 'aberta';
const operadores = [{ id: 'o1', nome: 'Camila' }, { id: 'o2', nome: 'Henrique' }, { id: 'o3', nome: 'Larissa' }];

const config = {
  ligado: cena !== 'ligar', endereco: 'https://gestaostronix.com.br', tenant: 'academia-teste', academia: 'STRONIX Academia',
  aparelhoId: '0a1b2c3d4e5f6071', nome: modo === 'recepcao' ? 'Recepção' : 'Professores', modo,
  pastaLog: 'C:\\Program Files (x86)\\NextFit\\Controle de Acesso\\Logs', banco: 'C:\\Program Files (x86)\\NextFit\\Controle de Acesso\\banco.db3',
  leitor: { ip: '192.168.0.40', usuario: 'admin', porta: 80 }, impressora: { nome: 'EPSON TM-T20X', formato: 'cupom' },
};

const retrato = () => ({
  config,
  conexao: offline ? { online: false, ultimaSinc: iso(9, 20), falhaDesde: iso(9, 22), motivo: 'rede' } : { online: true, ultimaSinc: iso(9, 43), falhaDesde: null, motivo: null },
  catraca: { leitura: iso(9, 43), erro: null },
  alunos: { total: 612, geradoEm: offline ? iso(9, 20) : iso(9, 40), comAviso: 47 },
  passagens,
  contadores: contadores(),
  pendentes: offline ? { passagens: 3, liberacoes: 1 } : { passagens: 0, liberacoes: 0 },
  acontecimentos: [
    { em: iso(9, 43), texto: 'Lista de alunos atualizada (612 alunos, 47 com aviso).' },
    { em: iso(9, 25), texto: 'Camila liberou Ana (aula experimental) à mão.' },
    { em: iso(9, 2), texto: 'Ficha de Juliana Prado impressa.' },
    { em: iso(6, 1), texto: 'Programa aberto.' },
  ],
});

const FICHA = lerFicha({
  aluno: 'Marina Duarte', professor: 'Rafael Lima', programa: 'Hipertrofia, fase 2', objetivo: 'Ganho de massa',
  inicio: '2026-11-17', atualizadoEm: '2026-12-10T14:00:00.000Z', obs: 'Aquecer 10 min na esteira antes.', proximo: 't2', semana: 3, programaId: '3f2c8d4e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',
  treinos: [
    { id: 't1', nome: 'Treino 1', exercicios: [
      { nome: 'Supino reto com barra', series: '4', reps: '8-10', carga: '40 kg', descanso: '90 s' },
      { nome: 'Supino inclinado com halteres', series: '3', reps: '10-12', carga: '14 kg', descanso: '75 s' },
      { nome: 'Crucifixo na máquina', series: '3', reps: '12', carga: '35 kg', descanso: '60 s' },
      { nome: 'Tríceps na polia', series: '4', reps: '12', carga: '25 kg', descanso: '60 s' },
    ] },
    { id: 't2', nome: 'Treino 2', exercicios: [
      { nome: 'Puxada frontal', series: '4', reps: '10', carga: '45 kg', descanso: '90 s' },
      { nome: 'Remada baixa', series: '4', reps: '10', carga: '40 kg', descanso: '75 s' },
      { nome: 'Remada unilateral com halter', series: '3', reps: '12', carga: '16 kg', descanso: '60 s' },
      { nome: 'Rosca direta', series: '3', reps: '12', carga: '20 kg', descanso: '60 s', obs: 'Sem balanço' },
      { nome: 'Rosca martelo', series: '3', reps: '12', carga: '10 kg', descanso: '60 s' },
    ] },
    { id: 't3', nome: 'Treino 3', exercicios: [
      { nome: 'Agachamento livre', series: '4', reps: '8', carga: '50 kg', descanso: '120 s' },
      { nome: 'Leg press', series: '4', reps: '12', carga: '140 kg', descanso: '90 s' },
      { nome: 'Cadeira extensora', series: '3', reps: '15', carga: '40 kg', descanso: '60 s' },
      { nome: 'Mesa flexora', series: '3', reps: '12', carga: '35 kg', descanso: '60 s' },
    ] },
  ],
});

const espera = (ms) => new Promise((r) => { setTimeout(r, ms); });
const normalizar = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

window.catraca = {
  inicio: async () => ({
    ligado: config.ligado, versao: '1.0.0', atualizacao: q.get('versao') ? { estado: 'pronta', versao: q.get('versao'), pct: 100 } : null, modos: ['recepcao', 'impressao'], formatos: ['cupom', 'a4'], tudo: 'tudo',
    motivos: MOTIVOS_DE_LIBERACAO, motivoQuePedeObs: MOTIVO_QUE_PEDE_OBS, config, configAberta,
  }),
  ligar: async () => { await espera(400); config.ligado = true; configAberta = true; return { ok: true }; },
  retrato: async () => retrato(),
  buscarAlunos: async ({ texto }) => {
    const t = normalizar(texto || '').trim();
    return t ? ALUNOS.filter((a) => t.split(' ').every((p) => normalizar(a.nome).includes(p))) : [];
  },
  aluno: async ({ leadId }) => porLead.get(leadId) ?? null,
  operadores: async () => operadores,
  liberar: async ({ pin }) => { await espera(300); return pin === '0000' ? { erro: 'PIN errado.' } : { ok: true, abriu: true }; },
  ficha: async ({ leadId }) => { await espera(200); return { ficha: { ...FICHA, aluno: porLead.get(leadId)?.nome ?? FICHA.aluno }, guardadaEm: iso(9, 2), daInternet: !offline }; },
  previa: async ({ ficha, formato, treino }) => ({ html: montarFichaHtml({ ficha, academia: config.academia, formato, treino }) }),
  imprimir: async ({ treino }) => { await espera(400); return { ok: true, contou: treino !== 'tudo' }; },
  impressoras: async () => [{ nome: 'EPSON TM-T20X', rotulo: 'EPSON TM-T20X', padrao: true }, { nome: 'HP LaserJet', rotulo: 'HP LaserJet (escritório)', padrao: false }],
  sincronizar: async () => { await espera(500); return retrato(); },
  abrirNoGestao: async () => ({ ok: true }),
  entrarConfig: async () => { await espera(300); configAberta = true; return { ok: true }; },
  sairConfig: async () => { configAberta = false; return { ok: true }; },
  salvarConfig: async () => ({ ok: true, config }),
  salvarOperador: async ({ nome }) => { operadores.push({ id: `o${operadores.length + 1}`, nome }); return { ok: true }; },
  removerOperador: async ({ id }) => { const i = operadores.findIndex((o) => o.id === id); if (i >= 0) operadores.splice(i, 1); return { ok: true }; },
  testarLeitor: async ({ abrir }) => { await espera(300); return { ok: true, modelo: 'SS 3530 MF FACE', abriu: Boolean(abrir) }; },
  desligarComputador: async () => ({ ok: true }),
  atualizarAgora: async () => ({ ok: true }),
  aoAtualizar: () => () => {},
  aoMudar: () => () => {},
  aoAtalho: () => () => {},
};
