// Quem recebe uma automação num dia: a conta que a tela usa para a prévia
// ("hoje, 214 alunos") e que a tarefa da manhã vai usar para montar a fila.
// Puro: recebe os clientes, as parcelas e os contratos já lidos. A api/ lê
// este arquivo, então nada de pacote.
//
// Regras de todas: o cliente de teste fica de fora; o menor recebe pelo
// responsável (contactOf, a mesma regra dos botões de WhatsApp da ficha);
// cada canal vê se alcança a pessoa por conta própria, e um canal que não
// alcança não passa a mensagem para outro (decisão do Johnny, 16/12/2026).
import { gatilhoDe } from './catalogo.js';
import { CONTRACT_STATUS, deriveContractStatus, deriveLeadContractStatus, isImportedContract, recebidoPorTransferencia } from '../contracts.js';
import { contactOf, firstName, hasPhone } from '../guardian.js';
import { ehTeste } from '../clienteTeste.js';
import { ddmm, diaEmBrasilia, diasEntre, somarDias } from '../faltosos/dias.js';
import { totalRecebidoCentavos } from '../financeiro/titulos.js';
import { ehFit } from '../financeiro/fit.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALENDO = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER, CONTRACT_STATUS.TRANCADO]);
const CORRENDO = new Set([CONTRACT_STATUS.ATIVO, CONTRACT_STATUS.A_VENCER]);
const SEMANA = ['no domingo', 'na segunda', 'na terça', 'na quarta', 'na quinta', 'na sexta', 'no sábado'];

const reais = (centavos) => `R$ ${(Number(centavos || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// "hoje", "amanhã", "na sexta" (até 6 dias) ou "em 19/12", contado do dia em que sai.
// O link do STRONIX Pay da parcela (contrato combinado com a thread do Pay,
// 16/12/2026): só com status 'ativo' e o dia do expiraEm a partir de hoje, em
// Brasília. Espelha o linkAtivo de src/lib/pay/link.js; quando os dois PRs
// estiverem na main, troca por ele. Sem link, a linha do [link_pagamento] sai.
export function linkDaParcela(link, hoje) {
  if (!link || link.status !== 'ativo' || typeof link.url !== 'string' || !link.url) return null;
  const dia = typeof link.expiraEm === 'string' ? link.expiraEm.slice(0, 10) : '';
  return dia && dia >= hoje ? link.url : null;
}

export function quandoRelativo(dia, deDia) {
  const n = diasEntre(deDia, dia);
  if (n === null) return '';
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n > 1 && n < 7) return SEMANA[new Date(`${dia}T12:00:00Z`).getUTCDay()];
  return `em ${ddmm(dia)}`;
}

// Por onde a pessoa pode ser alcançada. Quem tem o app com a notificação
// ligada só o STRONIX Coach sabe: aqui todo aluno pode receber, e o Coach
// devolve "sem_app" de quem não tem (a fila marca o motivo). A contagem da
// prévia continua sem número para o app (contagemPorCanal).
export function alcance(lead, agora) {
  const c = contactOf(lead, agora);
  return {
    zap: hasPhone(c.phone),
    email: EMAIL_RE.test(String(lead?.email ?? '').trim()),
    app: true,
    contato: c.name || lead?.name || '',
    viaResponsavel: c.viaGuardian === true,
  };
}

function valoresDoLead(lead, academia) {
  return {
    primeiro_nome: firstName(lead?.name),
    nome: String(lead?.name ?? '').trim(),
    academia: academia || '',
    plano: lead?.currentPlanName || '',
    consultor: firstName(lead?.consultantName),
  };
}

// Os dias-alvo do gatilho para quem sai em `hoje`: 3 dias antes do vencimento
// é a parcela que vence em hoje + 3.
function alvos(quando, hoje) {
  if (quando.referencia === 'no_dia') return [[hoje, 0]];
  if (quando.referencia === 'antes') return quando.dias.map((d) => [somarDias(hoje, d), d]);
  if (quando.referencia === 'depois') return quando.dias.map((d) => [somarDias(hoje, -d), d]);
  return [[hoje, 0]];
}

const mesDia = (dia) => (dia ? dia.slice(5) : null);

// Quem recebe `automacao` (rascunho ou gravada) no dia `hoje` (AAAA-MM-DD de
// Brasília). `dados`: { leads (clientes), titulos (em aberto e pagos), contratos,
// academia }. Devolve { linhas, semPrevia }: cada linha tem a chave fixa
// (automação, fato e dia), o aluno, os canais que alcançam e os valores do texto.
export function quemRecebe(automacao, dados, hoje, agora = new Date()) {
  const gt = gatilhoDe(automacao?.gatilho);
  const q = automacao?.quando;
  if (!gt || !q?.referencia || !gt.referencias.includes(q.referencia)) return { linhas: [], semPrevia: false };
  if (!gt.previa) return { linhas: [], semPrevia: true };
  const leads = (dados.leads || []).filter((l) => l && !ehTeste(l));
  const porId = new Map(leads.map((l) => [l.id, l]));
  const academia = dados.academia || '';
  const linhas = [];
  const juntar = (lead, fato, extra) => {
    linhas.push({
      chave: `${automacao.id || 'rascunho'}:${fato}`,
      leadId: lead.id,
      nome: String(lead.name ?? '').trim(),
      ...alcance(lead, agora),
      valores: { ...valoresDoLead(lead, academia), ...extra },
    });
  };

  switch (automacao.gatilho) {
    case 'parcela_vencimento': {
      for (const [alvo, d] of alvos(q, hoje)) {
        for (const t of dados.titulos || []) {
          if (t?.status !== 'aberto' || t.vencimento !== alvo) continue;
          if (automacao.publico?.soDeContrato && !t.contratoId) continue;
          const lead = porId.get(t.leadId);
          if (!lead) continue;
          juntar(lead, `${t.id}:${q.referencia}:${d}`, {
            valor: reais(t.valorCentavos),
            vencimento: ddmm(t.vencimento),
            quando: quandoRelativo(t.vencimento, hoje),
            parcela: t.rotulo || 'Parcela',
            dias_atraso: q.referencia === 'depois' ? String(d) : '0',
            link_pagamento: linkDaParcela(t.pagamentoLink, hoje),
          });
        }
      }
      break;
    }
    case 'parcela_recebida': {
      for (const t of dados.titulos || []) {
        // O recibo da mensalidade do Fit é do aplicativo.
        if (t?.status !== 'pago' || t.recebimento?.data !== hoje || ehFit(t)) continue;
        const lead = porId.get(t.leadId);
        if (!lead) continue;
        juntar(lead, `${t.id}:pago:${hoje}`, {
          valor: reais(totalRecebidoCentavos(t.recebimento)),
          data_pagamento: ddmm(hoje),
          parcela: t.rotulo || 'Parcela',
          link_comprovante: null,
        });
      }
      break;
    }
    case 'contrato_venda': {
      const venda = automacao.publico?.venda || 'nova';
      for (const c of dados.contratos || []) {
        if (!c || c.status === CONTRACT_STATUS.CANCELADO || isImportedContract(c) || recebidoPorTransferencia(c)) continue;
        if (diaEmBrasilia(c.createdAt || c.startsAt) !== hoje) continue;
        const renovacao = Boolean(c.renewedFromId);
        if ((venda === 'nova' && renovacao) || (venda === 'renovacao' && !renovacao)) continue;
        const lead = porId.get(c.leadId);
        if (!lead) continue;
        juntar(lead, `${c.id}:venda`, { plano: c.planName || lead.currentPlanName || '', inicio: ddmm(diaEmBrasilia(c.startsAt)), fim: ddmm(diaEmBrasilia(c.endsAt)) });
      }
      break;
    }
    case 'contrato_fim': {
      for (const [alvo, d] of alvos(q, hoje)) {
        for (const lead of leads) {
          const fim = diaEmBrasilia(lead.currentContractEndsAt);
          if (fim !== alvo) continue;
          const s = deriveLeadContractStatus(lead, agora);
          const ok = q.referencia === 'depois' ? s === CONTRACT_STATUS.VENCIDO : CORRENDO.has(s);
          if (!ok) continue;
          juntar(lead, `${lead.currentContractId || lead.id}:fim:${q.referencia}:${d}`, { fim: ddmm(fim) });
        }
      }
      break;
    }
    case 'trancamento_volta': {
      for (const [alvo, d] of alvos(q, hoje)) {
        for (const c of dados.contratos || []) {
          if (!c || c.voltaDia !== alvo || deriveContractStatus(c, agora) !== CONTRACT_STATUS.TRANCADO) continue;
          const lead = porId.get(c.leadId);
          if (!lead) continue;
          juntar(lead, `${c.id}:volta:${c.voltaDia}:${d}`, { plano: c.planName || lead.currentPlanName || '', volta: ddmm(c.voltaDia) });
        }
      }
      break;
    }
    case 'dias_sem_vir': {
      for (const [alvo, d] of alvos(q, hoje)) {
        for (const lead of leads) {
          if (lead.presenca?.ultimoDia !== alvo || !CORRENDO.has(deriveLeadContractStatus(lead, agora))) continue;
          juntar(lead, `${lead.id}:falta:${alvo}:${d}`, { dias_sem_vir: String(d) });
        }
      }
      break;
    }
    case 'aniversario': {
      for (const lead of leads) {
        if (lead.birthMonthDay !== mesDia(hoje) || !VALENDO.has(deriveLeadContractStatus(lead, agora))) continue;
        juntar(lead, `${lead.id}:aniversario:${hoje.slice(0, 4)}`, {});
      }
      break;
    }
    case 'tempo_de_casa': {
      for (const lead of leads) {
        const desde = diaEmBrasilia(lead.clienteSince);
        if (!desde || mesDia(desde) !== mesDia(hoje) || !VALENDO.has(deriveLeadContractStatus(lead, agora))) continue;
        const anos = Number(hoje.slice(0, 4)) - Number(desde.slice(0, 4));
        if (anos < 1) continue;
        juntar(lead, `${lead.id}:casa:${hoje.slice(0, 4)}`, { anos: String(anos) });
      }
      break;
    }
    default:
      return { linhas: [], semPrevia: true };
  }
  return { linhas: linhas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), semPrevia: false };
}

// Quantas pessoas cada canal marcado alcança, para "Por onde" e a prévia.
export function contagemPorCanal(linhas, canais) {
  const pessoas = new Set(linhas.map((l) => l.leadId)).size;
  const conta = (c) => new Set(linhas.filter((l) => l[c]).map((l) => l.leadId)).size;
  return {
    pessoas,
    zap: canais.includes('zap') ? conta('zap') : null,
    email: canais.includes('email') ? conta('email') : null,
    // Quem tem o app só o Coach sabe: a prévia não conta.
    app: null,
  };
}
