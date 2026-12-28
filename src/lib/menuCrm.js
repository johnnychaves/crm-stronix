// O grupo CRM do menu da STRONIX Gestão (Johnny, 28/12/2026: "eu preciso
// agrupar e criar o menu CRM"). Puro. Cada item segue a trava da própria tela,
// e o grupo aparece com qualquer um deles. O Stronilead não tem este grupo.
import { CLUBE_NOVO_ATE } from './clube/config.js';
import { FEED_NOVO_ATE } from './feed/postagens.js';
import { MENSAGENS_NOVO_ATE } from './mensagens/catalogo.js';
import { PESQUISAS_NOVO_ATE } from './pesquisasLoja.js';

export const TELAS_DE_LEADS = ['leads', 'aulas', 'visitas'];

// `telas` são as que acendem o item; sem ela, só a dele.
export const ITENS_DO_CRM = [
  { id: 'kanban', label: 'Pipeline' },
  { id: 'leads', label: 'Leads', telas: TELAS_DE_LEADS },
  { id: 'mensagens', label: 'Automações', novo: { ate: MENSAGENS_NOVO_ATE, titulo: 'Automações', texto: 'Cobrança, vencimento do contrato, aniversário e outras mensagens, saindo sozinhas pelo app, WhatsApp e e-mail. Comece por modelos prontos.' } },
  { id: 'clube', label: 'Clube de recompensas', novo: { ate: CLUBE_NOVO_ATE, titulo: 'Clube de recompensas', texto: 'Os alunos juntam pontos por indicar e treinar e trocam por prêmios no app. Aqui você entrega os prêmios e vê os Pix das indicações.' } },
  { id: 'feed', label: 'Feed', novo: { ate: FEED_NOVO_ATE, titulo: 'Feed do app do aluno', texto: 'Poste avisos, fotos e vídeos para os alunos verem no app. Eles curtem e comentam, e você cuida dos comentários aqui.' } },
  { id: 'pesquisas', label: 'Pesquisas dos alunos', novo: { ate: PESQUISAS_NOVO_ATE, titulo: 'Pesquisas dos alunos', texto: 'A nota que os alunos deram para a academia e para cada professor, e o que eles escreveram.' } },
];

// `ligados` diz as telas que só entram no menu depois de ligadas na Loja.
export const itensDoCrm = (nav, ligados = {}) =>
  ITENS_DO_CRM.filter((i) => nav?.[i.id] && ligados[i.id] !== false);

export const acesoNoCrm = (item, tela) => (item.telas || [item.id]).includes(tela);
export const telaDoCrm = (tela) => ITENS_DO_CRM.some((i) => acesoNoCrm(i, tela));
