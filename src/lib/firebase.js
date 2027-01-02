// Firebase init + collection path constants for the Stronix CRM.
// Centralized here so other modules can import without touching the
// App.jsx. The original initialization stays the same — single Firestore
// instance for the whole app.

import { initializeApp } from 'firebase/app';
import { getAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence } from 'firebase/auth';
import { persistenceKind } from './authPersistence.js';
import { getStorage } from 'firebase/storage';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';
import { initAppCheck } from './appCheck.js';

// Config do Firebase Web. Os valores são PÚBLICOS (embarcam no bundle do
// cliente — apiKey de Firebase Web não é segredo). Lê de import.meta.env
// (VITE_FIREBASE_*) quando definido, com fallback para os valores do projeto
// atual — assim a app funciona mesmo sem env configurado.
const env = import.meta.env || {};
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyC641_wb--R8B4SklAIQjXWSLp8egz9U-E",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "crm-stronix.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "crm-stronix",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "crm-stronix.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "963219155705",
  appId: env.VITE_FIREBASE_APP_ID || "1:963219155705:web:42aa0decf0d942dc779028",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "G-4XDH5H2VY0"
};

const app = initializeApp(firebaseConfig);

// ANTES do getAuth e do Firestore, de propósito. Requisição que sai antes do
// App Check subir vai para a métrica como NÃO verificada, e é justamente essa
// métrica que decide se dá para ligar o bloqueio. Ordem errada aqui produz um
// número falso na decisão mais perigosa do projeto.
initAppCheck(app);

export const auth = getAuth(app);

// Onde o login grava a sessão (ver authPersistence.js). O getAuth acima NÃO
// muda: ele já procura a sessão no IndexedDB, no localStorage e no
// sessionStorage, e migra quem estiver logado hoje. Só uma aba do código
// antigo, aberta antes do deploy, ainda pode cair uma última vez: o F5 resolve.
const PERSISTENCE_BY_KIND = {
  indexedDB: indexedDBLocalPersistence,
  local: browserLocalPersistence,
  session: browserSessionPersistence,
};

// Teste real de escrita, num banco próprio: abre, grava e apaga um valor, como
// o _isAvailable() do IndexedDB no SDK. Só abrir não prova nada: há navegador
// que abre e recusa a gravação, e nesse caso o getAuth já caiu para o
// localStorage. Nunca abre o banco do SDK (firebaseLocalStorageDb), que é
// apagado e recriado quando aberto sem a estrutura esperada. O teto de 1,5 s
// evita que um IndexedDB travado segure o login. Só o "funciona" fica guardado:
// uma falha passageira é testada de novo no próximo login.
let indexedDbCheck = null;
function indexedDbWorks() {
  if (!indexedDbCheck) {
    indexedDbCheck = new Promise((resolve) => {
      const name = 'stronilead-teste-idb';
      let db = null;
      let settled = false;
      // Responde uma vez só e, em qualquer saída, fecha e apaga o banco de teste.
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { db?.close(); indexedDB.deleteDatabase(name); } catch { /* noop */ }
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), 1500);
      try {
        const req = indexedDB.open(name, 1);
        req.onupgradeneeded = () => { req.result.createObjectStore('t'); };
        req.onsuccess = () => {
          db = req.result;
          if (settled) { db.close(); return; } // abriu depois do teto
          try {
            const tx = db.transaction('t', 'readwrite');
            tx.oncomplete = () => done(true);
            tx.onerror = () => done(false);
            tx.onabort = () => done(false);
            tx.objectStore('t').put('1', 'k');
            tx.objectStore('t').delete('k');
          } catch {
            done(false);
          }
        };
        req.onerror = () => done(false);
        req.onblocked = () => done(false);
      } catch {
        done(false);
      }
    }).then((ok) => {
      if (!ok) indexedDbCheck = null;
      return ok;
    });
  }
  return indexedDbCheck;
}

export async function persistenceFor(remember) {
  const indexedDbOk = remember ? await indexedDbWorks() : false;
  return PERSISTENCE_BY_KIND[persistenceKind({ remember, indexedDbOk })];
}

// Firebase Storage — fotos de lead/cliente. O bucket já vem no firebaseConfig
// (storageBucket). Upload/leitura são client-side pelo SDK; ver src/lib/leadPhoto.js.
export const storage = getStorage(app);

// Cache local persistente (IndexedDB): reload/nova sessão sincroniza só os
// DELTAS em vez de rebaixar as coleções inteiras — corte direto de custo de
// leitura e de tempo de boot. Multi-tab p/ várias abas compartilharem o cache.
// IndexedDB indisponível (Safari private, storage cheio) é tratado PELO SDK,
// de forma assíncrona na 1ª operação: ele mesmo cai p/ cache em memória e
// loga "Falling back to memory cache". O try/catch abaixo cobre apenas erro
// SÍNCRONO de configuração inválida — não é a rede de proteção do IndexedDB.
function initDb() {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    });
  } catch (e) {
    console.warn('Firestore: configuração de cache rejeitada, usando padrão.', e);
    return initializeFirestore(app, {});
  }
}
export const db = initDb();

// Tenant / namespace
// Multi-tenant: `appId` é o segmento de path que isola cada academia
// (artifacts/{appId}/public/data/...). É um *live-binding* mutável: começa no
// tenant padrão e é trocado UMA vez no boot, após resolver o tenant do usuário
// (claim `tenantId` do Firebase Auth). Como todos os call sites leem `appId`
// em tempo de chamada (dentro de effects), o setter propaga pra todos sem
// editar cada um. Enquanto `setTenantId` não é chamado, comporta-se igual ao
// sistema mono-tenant de antes.
export const DEFAULT_TENANT_ID = "stronix-crm-app";
export let appId = DEFAULT_TENANT_ID;
export function setTenantId(id) {
  appId = id || DEFAULT_TENANT_ID;
}

// Firestore collection paths under /artifacts/{appId}/public/data/
export const LEADS_PATH = 'stronix_leads';
export const INTERACTIONS_PATH = 'stronix_interactions';
export const USERS_PATH = 'stronix_users';
export const SOURCES_PATH = 'stronix_sources';
export const STATUSES_PATH = 'stronix_statuses';
export const TAGS_PATH = 'stronix_tags';
export const LOSS_REASONS_PATH = 'stronix_loss_reasons';
// Catálogo de DORES (necessidades/objetivos do lead). 1 doc por dor.
export const DORES_PATH = 'stronix_dores';
export const FUNNELS_PATH = 'stronix_funnels';
export const MODALITIES_PATH = 'stronix_modalities';
export const UNITS_PATH = 'stronix_units';
// Catálogo de professores da academia (nome + modalidades em que atua). Não são
// usuários do sistema (sem login/authUid) e não entram no limite de assentos.
export const PROFESSORS_PATH = 'stronix_professores';
// Ficha da equipe (spec docs/superpowers/specs/2026-11-26-cadastro-da-equipe-design.md):
// CPF, endereço, vínculo e movimentações de cada pessoa. Só o gestor lê e grava.
export const EQUIPE_PATH = 'stronix_equipe';
// Catálogo de planos/serviços que a academia oferece (escolhidos na
// matrícula). 1 doc por plano.
export const PLANS_PATH = 'stronix_planos';
// Contratos de matrícula — 1 doc por matrícula e por renovação (histórico
// imutável), ligado ao lead/cliente por leadId.
export const CONTRACTS_PATH = 'stronix_contratos';
export const AULAS_PATH = 'stronix_aulas';
// Freepass das aulas experimentais (spec docs/superpowers/specs/2026-11-26-visitante-e-freepass-design.md).
// 1 doc por freepass, ligado à pessoa por leadId.
export const FREEPASS_PATH = 'stronix_freepass';
// Títulos do Financeiro do cliente (spec 2026-11-29-financeiro-do-cliente),
// só com o Stronix 2.0. Um documento por título, gravado no lote da venda.
export const TITULOS_PATH = 'stronix_titulos';
// As contas a pagar da academia (só na Gestão): uma por documento, e uma por
// parcela na parcelada.
export const CONTAS_PAGAR_PATH = 'stronix_contas_pagar';
// As contas que se repetem todo mês, para quem a academia paga e, em
// stronix_config, as categorias que ela criou, renomeou ou desligou.
export const PAGAR_RECORRENTES_PATH = 'stronix_pagar_recorrentes';
export const FORNECEDORES_PATH = 'stronix_fornecedores';
export const CONFIG_CONTAS_PAGAR_ID = 'contasPagar';
// Os comprovantes do recebimento (Financeiro C, PR 2; spec
// 2026-12-01-financeiro-c, Parte 2): a cópia que não muda de cada Receber.
export const COMPROVANTES_PATH = 'stronix_comprovantes';
// As notas fiscais de serviço (spec 2026-12-16-nota-fiscal-design): uma por
// recebimento, ou uma por repasse do cartão de crédito, com o id
// {comprovanteId}_{parte}. Só o servidor grava; o navegador só lê.
export const NOTAS_PATH = 'stronix_notas';
// Registro geral da ficha (Stronix 2.0): uma linha por mudança importante, com
// quem, quando e o antes e o depois. Só se cria, no lote da mudança; ninguém
// edita nem apaga (src/lib/registro.js).
export const REGISTRO_PATH = 'stronix_registro';
// Metas da academia (spec 2026-11-29-comissao-no-contrato-e-metas), só com o
// Stronix 2.0. Um documento por mês, com o id AAAA-MM.
export const METAS_PATH = 'stronix_metas';
// Modelos de contrato para o aluno assinar (proposta aprovada pelo Johnny em
// 14/12/2026), só com o Stronix 2.0. O modelo guarda o rascunho; cada versão
// publicada vira um documento que não muda mais ({modeloId}_{versao}).
export const CONTRATO_MODELOS_PATH = 'stronix_contrato_modelos';
export const CONTRATO_MODELO_VERSOES_PATH = 'stronix_contrato_modelo_versoes';
// O contrato mandado para assinar (etapa 2): um documento por envio, gravado
// só pelo servidor (api/_assinatura.js); o navegador só lê.
export const ASSINATURAS_PATH = 'stronix_assinaturas';
// Mensagens automáticas aos alunos (proposta de 16/12/2026), só com o Stronix
// 2.0. Uma automação por documento, gravada inteira por quem tem
// mensagens.montar, sempre desligada até o envio existir. Os ajustes da
// academia (horário, dias, limite por aluno) moram em
// stronix_mensagens_config/ajustes.
export const MENSAGENS_AUTOMACOES_PATH = 'stronix_mensagens_automacoes';
export const MENSAGENS_CONFIG_PATH = 'stronix_mensagens_config';
export const MENSAGENS_AJUSTES_ID = 'ajustes';
export const MENSAGENS_FILA_PATH = 'stronix_mensagens_fila';
export const MENSAGENS_SAIDAS_PATH = 'stronix_mensagens_saidas';
// As réguas de follow-up dos leads (id fixo: faltou, veio, cadastro) e a
// configuração delas (um documento só, "leads": preços e passes).
export const MENSAGENS_REGUAS_PATH = 'stronix_mensagens_reguas';
export const MENSAGENS_REGUAS_CONFIG_PATH = 'stronix_mensagens_reguas_config';
export const MENSAGENS_REGUAS_CONFIG_ID = 'leads';
// O Feed da academia no app do aluno (proposta aprovada pelo Johnny em
// 18/12/2026), só com o Stronix 2.0. As postagens e as respostas da academia
// o navegador de quem tem feed.postar grava; as curtidas, os comentários dos
// alunos e os contadores só o servidor grava (a ponte do app).
export const FEED_POSTAGENS_PATH = 'stronix_feed_postagens';
export const FEED_COMENTARIOS_PATH = 'stronix_feed_comentarios';
export const FEED_CURTIDAS_PATH = 'stronix_feed_curtidas';
// A configuração do Feed (um documento só, "pedidos": o WhatsApp que recebe os
// pedidos dos produtos).
export const FEED_CONFIG_PATH = 'stronix_feed_config';
export const FEED_PEDIDOS_ID = 'pedidos';
// Grades de horários da agenda (spec 2026-12-03-agendas), só com o Stronix 2.0.
// Um documento por grade.
export const GRADES_PATH = 'stronix_grades';
// Horários fixos e aulas marcadas da agenda (spec 2026-12-03-agendas).
export const AGENDA_FIXOS_PATH = 'stronix_agenda_fixos';
export const AGENDA_AULAS_PATH = 'stronix_agenda_aulas';
// A vaga de um horário de aula experimental ou de visita num dia
// (src/lib/agenda/horariosExp.js): trava contra dois agendamentos ao mesmo tempo.
export const EXP_VAGAS_PATH = 'stronix_exp_vagas';
// Os níveis de meta da academia (spec 2026-11-29-niveis-de-meta) moram em
// stronix_config/metas, na regra geral de stronix_config.
export const CONFIG_METAS_ID = 'metas';
// Regras de comissão da academia (spec 2026-11-29-comissoes), só com o
// Stronix 2.0. Uma regra por documento. A configuração mora em
// stronix_config/comissoes (CONFIG_COMISSOES_ID).
export const COMISSAO_REGRAS_PATH = 'stronix_comissao_regras';
export const CONFIG_COMISSOES_ID = 'comissoes';
// A configuração do Financeiro (spec 2026-12-01-financeiro-c): multa, juros,
// tolerância e, no PR 3, as taxas da maquininha. Mora em
// stronix_config/financeiro, na regra geral de stronix_config.
export const CONFIG_FINANCEIRO_ID = 'financeiro';
// O fechamento do mês das Comissões: um documento por mês (AAAA-MM) e, dentro
// dele, um por pessoa em pessoas/{userId}.
export const COMISSAO_FECHAMENTOS_PATH = 'stronix_comissao_fechamentos';
// Config "geral" da academia — doc único (singleton) sob este path.
export const CONFIG_PATH = 'stronix_config';
export const CONFIG_GENERAL_ID = 'general';
// Histórico do "Ritmo do mês" da Meta Diária: 1 doc por (consultor, dia)
// gravado quando o consultor zera a meta. ID = `${consultantId}_${YYYY-MM-DD}`.
export const DAILY_GOAL_HISTORY_PATH = 'stronix_daily_goal_history';
// Rotinas dos consultores (spec docs/superpowers/specs/2026-10-06-rotinas-dos-consultores-design.md).
export const ROUTINE_MODELS_PATH = 'stronix_rotina_modelos';
export const ROUTINE_VERSIONS_PATH = 'stronix_rotina_versoes';
export const ROUTINE_MARKS_PATH = 'stronix_rotina_marcas';
// Pesquisa de NPS dos alunos (perfil do professor, PR 4). As respostas e os
// totais só o servidor grava.
export const NPS_PESQUISAS_PATH = 'stronix_nps_pesquisas';
export const NPS_RESPOSTAS_PATH = 'stronix_nps_respostas';
export const NPS_TOTAIS_PATH = 'stronix_nps_totais';
// Módulo Professor e faltosos (src/lib/modules.js e a spec
// docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md, "Os
// dados"). As regras só deixam ler e gravar estas coleções com o módulo
// `faltosos` ligado: sem ele, a leitura vem com permission-denied, então
// quem lê confere o hasModule antes.
// Estado de cada aluno faltando. 1 doc por aluno, id = leadId.
export const FALTOSOS_PATH = 'stronix_faltosos';
// Presenças vindas do relatório Presenças da Next Fit, gravadas pela
// importação. 1 doc por aluno e mês, id = `${leadId}_${AAAA-MM}`. A aderência
// do perfil do professor soma os dias por semana (presencasPorSemana, em
// src/lib/professor/aderencia.js).
export const PRESENCAS_PATH = 'stronix_presencas';
// Registro de cada importação das planilhas da Next Fit, com id tirado das
// datas dos arquivos (idDaImportacao, em src/lib/faltosos/planoImportacao.js).
// Só o gestor lê.
export const IMPORTACOES_NEXTFIT_PATH = 'stronix_importacoes_nextfit';
// O nome com que cada aluno aparece na Next Fit, ligado ao lead. id = nomeChave
// (src/lib/faltosos/ligacaoAlunos.js). Só o gestor lê e grava.
export const NEXTFIT_ALUNOS_PATH = 'stronix_nextfit_alunos';
// Vínculo entre o código do cliente na Next Fit e o aluno. Só o gestor lê, e quem
// grava é a api/ (api/_catraca.js).
export const CATRACA_VINCULOS_PATH = 'stronix_catraca_vinculos';
// Configuração do módulo, um doc dentro de CONFIG_PATH: marcos, janela do
// urgente, professores da Next Fit e a última importação. Todo membro lê.
export const CONFIG_FALTOSOS_ID = 'faltosos';
