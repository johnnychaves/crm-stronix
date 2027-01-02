// As travas do professor moram no firestore.rules, que o Johnny publica à mão
// no console (spec docs/superpowers/specs/2026-10-02-professor-e-faltosos-design.md,
// "As regras do Firestore"). O professor só altera no lead os campos que o
// Agendar e o composer da ficha gravam, sempre com o desfecho vazio, só cria
// interação dos tipos que essas ações gravam, e com o módulo desligado não
// grava lead nem interação. No registro da aula (stronix_aulas) ele grava como
// os outros membros, inclusive o status e o desfecho, com o módulo ligado ou
// desligado: as travas valem só para o espelho do lead e para as interações.
// Este teste lê o texto da regra e cobra três coisas:
//   1. as listas da regra (professorLeadFields, professorOutcomeFields,
//      professorTaskOwnerFields e professorInteractionTypes) são iguais às de
//      src/lib/professorWrites.js;
//   2. as listas de professorWrites.js são as que os montadores de verdade
//      produzem (buildSchedulePatch, logInteraction e os handlers da ficha);
//   3. as travas continuam ligadas em lead, contrato, interação, equipe e dia
//      batido da Meta (stronix_daily_goal_history).
// Mudou o Agendar ou o composer, o teste quebra até a regra acompanhar. Aí é
// mudar a regra, publicar no console e só depois fazer o merge.
import { describe, it, expect } from 'vitest';
import { fonteDaFicha } from './fixtures/fonteDaFicha.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSchedulePatch, appointmentTaskOwnerFor } from '../schedulePatch.js';
import { planProfileNote } from '../profileNote.js';
import { freepassSummaryPatch } from '../visitante.js';
import {
  FREEPASS_SUMMARY_FIELDS,
  SCHEDULE_TYPE_LABELS,
  LEAD_BUMP_FIELDS,
  SCHEDULE_PATCH_FIELDS,
  PROFESSOR_LEAD_FIELDS,
  PROFESSOR_OUTCOME_FIELDS,
  PROFESSOR_TASK_OWNER_FIELDS,
  PROFESSOR_INTERACTION_TYPES,
} from '../professorWrites.js';

const ler = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const RULES = ler('../../../firestore.rules');
const ordenado = (xs) => [...xs].sort();

// A lista que uma função da regra devolve: `function nome() { return [ ... ]; }`.
// Só os textos entre aspas simples contam, então a regra não pode ter
// comentário dentro da lista.
function listaDaRegra(nome) {
  const m = new RegExp(`function ${nome}\\(\\)\\s*\\{\\s*return\\s*\\[([^\\]]*)\\];\\s*\\}`).exec(RULES);
  expect(m, `function ${nome}() no firestore.rules`).not.toBeNull();
  return [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
}

// O corpo de uma função da regra, até a chave que a fecha (quatro espaços).
function funcaoDaRegra(assinatura) {
  const inicio = RULES.indexOf(`function ${assinatura} {`);
  expect(inicio, `function ${assinatura}`).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

// O bloco `match` de uma coleção da academia, até a chave que o fecha.
function blocoDe(colecao) {
  const inicio = RULES.search(new RegExp(`match /artifacts/\\{appId\\}/public/data/${colecao}/\\{\\w+\\} \\{`));
  expect(inicio, colecao).toBeGreaterThan(-1);
  return RULES.slice(inicio, RULES.indexOf('\n    }\n', inicio));
}

// Uma linha `allow` do bloco (com as linhas de continuação), até a próxima
// `allow` ou o fim do bloco. `allow update, delete:` serve aos dois.
function regraDe(bloco, op) {
  const m = new RegExp(`allow [\\w, ]*\\b${op}\\b[\\w, ]*:([\\s\\S]*?)(?=\\n\\s*allow |$)`).exec(bloco);
  expect(m, `allow ${op}`).not.toBeNull();
  return m[1];
}

// Os termos do E de cima de uma condição (`if a && (b || c) && d;` dá a,
// (b || c) e d): parte nos `&&` fora de parênteses, sem os comentários. Um
// `||` fora de parênteses quer dizer que não há E de cima, e a lista volta vazia.
function termosDoE(condicao) {
  const expr = condicao.replace(/\/\/.*$/gm, '').trim().replace(/^if\s+/, '').replace(/;\s*$/, '');
  const termos = [];
  let nivel = 0;
  let inicio = 0;
  for (let i = 0; i < expr.length; i += 1) {
    const c = expr[i];
    if (c === '(' || c === '[') nivel += 1;
    else if (c === ')' || c === ']') nivel -= 1;
    else if (nivel === 0 && expr.startsWith('||', i)) return [];
    else if (nivel === 0 && expr.startsWith('&&', i)) {
      termos.push(expr.slice(inicio, i).trim());
      inicio = i + 2;
      i += 1;
    }
  }
  termos.push(expr.slice(inicio).trim());
  return termos;
}

// O corpo de um handler `const nome = async (...) => { ... };` da ficha, até a
// primeira linha que só fecha a função com dois espaços de recuo (o mesmo
// recorte do registroDoAgendamento.sweep.test.js).
function corpoDe(fonte, nome) {
  const inicio = fonte.indexOf(`const ${nome} = async`);
  expect(inicio, nome).toBeGreaterThan(-1);
  return fonte.slice(inicio, fonte.indexOf('\n  };\n', inicio));
}

describe('a regra do professor tem as listas do professorWrites', () => {
  it('campos do lead: professorLeadFields() é PROFESSOR_LEAD_FIELDS, sem repetir', () => {
    const regra = listaDaRegra('professorLeadFields');
    expect(new Set(regra).size).toBe(regra.length);
    expect(ordenado(regra)).toEqual(ordenado(PROFESSOR_LEAD_FIELDS));
  });

  it('desfecho: professorOutcomeFields() é PROFESSOR_OUTCOME_FIELDS', () => {
    expect(ordenado(listaDaRegra('professorOutcomeFields'))).toEqual(ordenado(PROFESSOR_OUTCOME_FIELDS));
  });

  it('dono da tarefa: professorTaskOwnerFields() é PROFESSOR_TASK_OWNER_FIELDS', () => {
    expect(ordenado(listaDaRegra('professorTaskOwnerFields'))).toEqual(ordenado(PROFESSOR_TASK_OWNER_FIELDS));
  });

  it('tipos de interação: professorInteractionTypes() é PROFESSOR_INTERACTION_TYPES, sem repetir', () => {
    const regra = listaDaRegra('professorInteractionTypes');
    expect(new Set(regra).size).toBe(regra.length);
    expect(ordenado(regra)).toEqual(ordenado(PROFESSOR_INTERACTION_TYPES));
  });

  it('o professor nunca troca o dono, a fase, o funil nem o cadastro do lead', () => {
    const regra = listaDaRegra('professorLeadFields');
    for (const campo of [
      'consultantId', 'consultantAuthUid', 'consultantName', 'status', 'funnelId',
      'lifecycleStage', 'lifecycleBucket', 'isConverted', 'name', 'whatsapp', 'cpf',
      'isMinor', 'guardian', 'currentContractId', 'currentContractStatus', 'photoUrl', 'referredById',
    ]) {
      expect(regra, campo).not.toContain(campo);
    }
  });
});

describe('as listas do professorWrites saem dos montadores de verdade', () => {
  it('os rótulos são os followUpLabel do ScheduleWizard', () => {
    const wizard = ler('../../components/profile/ScheduleWizard.jsx');
    const rotulos = [...wizard.matchAll(/followUpLabel:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(rotulos.length).toBeGreaterThan(0);
    expect(ordenado(SCHEDULE_TYPE_LABELS)).toEqual(ordenado(rotulos));
  });

  it('o patch do Agendar, com todos os campos preenchidos, tem as chaves de SCHEDULE_PATCH_FIELDS', () => {
    const cheio = {
      date: new Date(2026, 9, 2, 18, 0),
      modalidade: 'Musculação',
      professorId: 'p1',
      professorName: 'Ana',
      soloTraining: true,
      quantidade: 2,
      unidade: 'Centro',
      note: 'Traz a toalha',
      currentAulaId: 'aula1',
      contactOwnerId: 'u2',
      contactOwnerName: 'Bia',
      appointmentOwnerId: 'u3',
      appointmentOwnerName: 'Caio',
    };
    const chaves = new Set(
      SCHEDULE_TYPE_LABELS.flatMap((typeLabel) => Object.keys(buildSchedulePatch({ ...cheio, typeLabel })))
    );
    expect(ordenado(SCHEDULE_PATCH_FIELDS)).toEqual(ordenado(chaves));
    expect(ordenado(PROFESSOR_LEAD_FIELDS)).toEqual(ordenado(new Set([...chaves, ...LEAD_BUMP_FIELDS, ...FREEPASS_SUMMARY_FIELDS])));
  });

  // O Agendar de aula dentro de um freepass grava o resumo inteiro, com o
  // freepass correndo ou sem nenhum (o vazio).
  it('o resumo do freepass, correndo ou vazio, tem as chaves de FREEPASS_SUMMARY_FIELDS', () => {
    const fp = {
      id: 'f1', kind: 'aulas', total: 2, typeName: 'Duas aulas', modalidadeName: 'Pilates',
      startsAt: new Date(2026, 10, 27), endsAt: null, aulas: 1, status: 'correndo', contractAtStart: null,
    };
    const now = new Date(2026, 10, 27, 10, 0);
    expect(ordenado(Object.keys(freepassSummaryPatch([fp], now)))).toEqual(ordenado(FREEPASS_SUMMARY_FIELDS));
    expect(ordenado(Object.keys(freepassSummaryPatch([], now)))).toEqual(ordenado(FREEPASS_SUMMARY_FIELDS));
    expect(FREEPASS_SUMMARY_FIELDS.every((campo) => campo.startsWith('freepass'))).toBe(true);
  });

  it('o desfecho são os três campos appointmentOutcome*, e o Agendar sempre os grava vazios', () => {
    expect(ordenado(PROFESSOR_OUTCOME_FIELDS))
      .toEqual(['appointmentOutcome', 'appointmentOutcomeAt', 'appointmentOutcomeBy']);
    for (const typeLabel of ['Visita', 'Aula Experimental']) {
      const patch = buildSchedulePatch({ typeLabel, date: new Date(2026, 9, 2, 18, 0) });
      for (const campo of PROFESSOR_OUTCOME_FIELDS) expect(patch[campo], `${typeLabel}: ${campo}`).toBeNull();
    }
    for (const typeLabel of ['Mensagem', 'Ligação']) {
      const patch = buildSchedulePatch({ typeLabel, date: new Date(2026, 9, 2, 18, 0) });
      for (const campo of PROFESSOR_OUTCOME_FIELDS) expect(campo in patch, `${typeLabel}: ${campo}`).toBe(false);
    }
  });

  // O professor não participa da Meta, então o Agendar dele deixa a tarefa da
  // visita e da aula com o dono do lead e grava o dono da tarefa vazio. É isso
  // que a regra deixa ele gravar quando mexe nesses campos.
  it('o dono da tarefa são os dois campos appointmentOwner*, e o Agendar do professor os grava vazios', () => {
    expect(ordenado(PROFESSOR_TASK_OWNER_FIELDS)).toEqual(['appointmentOwnerId', 'appointmentOwnerName']);
    const professor = { id: 'p1', name: 'Rafa', role: 'professor' };
    const lead = { id: 'l1', consultantId: 'u1', appointmentOwnerId: 'u2', appointmentOwnerName: 'Bia' };
    const dono = appointmentTaskOwnerFor({ scheduler: professor, lead });
    expect(dono).toBeNull();
    for (const typeLabel of ['Visita', 'Aula Experimental']) {
      const patch = buildSchedulePatch({
        typeLabel, date: new Date(2026, 9, 2, 18, 0), appointmentOwnerId: dono?.id, appointmentOwnerName: dono?.name,
      });
      for (const campo of PROFESSOR_TASK_OWNER_FIELDS) expect(patch[campo], `${typeLabel}: ${campo}`).toBeNull();
    }
    for (const typeLabel of ['Mensagem', 'Ligação']) {
      const patch = buildSchedulePatch({ typeLabel, date: new Date(2026, 9, 2, 18, 0) });
      for (const campo of PROFESSOR_TASK_OWNER_FIELDS) expect(campo in patch, `${typeLabel}: ${campo}`).toBe(false);
    }
  });

  it('o logInteraction soma no lead só os campos de LEAD_BUMP_FIELDS, mais o patch', () => {
    const fonte = ler('../interactions.js');
    const escrita = /LEADS_PATH, lead\.id\),\s*\{([\s\S]*?)\},\s*\{ merge: true \}/.exec(fonte);
    expect(escrita).not.toBeNull();
    const chaves = [...escrita[1].matchAll(/^\s*(\w+):/gm)].map((x) => x[1]);
    expect(ordenado(chaves)).toEqual(ordenado(LEAD_BUMP_FIELDS));
    expect(escrita[1]).toContain('...(leadPatch || {})');
  });

  it('o logInteraction grava o actorAuthUid de quem fez a ação', () => {
    expect(ler('../interactions.js')).toContain('actorAuthUid: appUser?.authUid || null,');
  });

  // A regra trava o valor dos dois campos do toque: lastInteractionAt igual a
  // request.time e interactionsCount o de antes mais um. Só fecha porque o
  // logInteraction grava a hora do servidor e o increment(1), e o patch do
  // Agendar, que vem depois no mesmo objeto, não traz nenhum dos dois. Uma hora
  // do navegador ou um número calculado na tela seriam recusados.
  it('o logInteraction soma o toque com a hora do servidor e increment(1), e o patch do Agendar não mexe nele', () => {
    const fonte = ler('../interactions.js');
    const escrita = /LEADS_PATH, lead\.id\),\s*\{([\s\S]*?)\},\s*\{ merge: true \}/.exec(fonte);
    expect(escrita).not.toBeNull();
    expect(escrita[1]).toContain('lastInteractionAt: serverTimestamp(),');
    // A escrita mora no logInteractions, que soma o número de interações do
    // batch. O logInteraction, por onde o professor grava, manda uma só, então
    // o increment é de 1. O logInteractions com mais de uma serve aos pop-ups
    // de desfecho da Meta, que não abrem para o professor, e a regra recusaria
    // a soma de 2 se abrissem.
    expect(escrita[1]).toContain('interactionsCount: increment(ids.length),');
    expect(fonte).toMatch(/export async function logInteraction\([^)]*\) \{\s*const \[id\] = await logInteractions\(db, lead, appUser, \[interactionPayload\], leadPatch\);/);
    expect(SCHEDULE_PATCH_FIELDS.filter((campo) => LEAD_BUMP_FIELDS.includes(campo))).toEqual([]);
    for (const typeLabel of SCHEDULE_TYPE_LABELS) {
      const patch = buildSchedulePatch({ typeLabel, date: new Date(2026, 9, 2, 18, 0), currentAulaId: 'a1', contactOwnerId: 'u2' });
      for (const campo of LEAD_BUMP_FIELDS) expect(campo in patch, `${typeLabel}: ${campo}`).toBe(false);
    }
  });

  it('a Anotação do composer grava um tipo da lista', () => {
    expect(PROFESSOR_INTERACTION_TYPES).toContain(planProfileNote('Ligou de volta').type);
  });
});

// A gravação do Agendar mora em src/lib/agendamentoWrites.js (gravarAgendamento),
// usada pela ficha e pela gaveta do horário da Agenda diária.
function corpoDoAgendar(ler) {
  const fonte = ler('../agendamentoWrites.js');
  const inicio = fonte.indexOf('export async function gravarAgendamento');
  expect(inicio).toBeGreaterThan(-1);
  return fonte.slice(inicio, fonte.indexOf('\n}\n', inicio));
}

describe('as ações do professor na ficha passam pelo logInteraction', () => {
  const ficha = fonteDaFicha();
  const HANDLERS = ['saveInteraction', 'handleSendWhatsAppMessage', 'handleLogCall', 'handleWizardConfirm'];
  // O handler do Agendar só chama o gravarAgendamento; a varredura lê a função.
  const corpoDaAcao = (nome) => (nome === 'handleWizardConfirm' ? corpoDoAgendar(ler) : corpoDe(ficha, nome));

  it('o Agendar da ficha grava pelo gravarAgendamento, sem gravar por conta própria', () => {
    const corpo = corpoDe(ficha, 'handleWizardConfirm');
    expect(corpo).toContain('await gravarAgendamento({');
    expect(corpo).not.toMatch(/logInteractions?\(|\b(updateDoc|setDoc|addDoc|writeBatch|runTransaction|commit[A-Z]\w*)\(/);
  });

  // O Agendar grava pelo logInteractions (plural), porque o lançamento do
  // freepass leva uma segunda interação e o freepass no mesmo lote. É uma
  // chamada só, e o resto da proibição vale igual.
  it.each(HANDLERS)('%s grava só pelo logInteraction, com tipo da lista', (nome) => {
    const corpo = corpoDaAcao(nome);
    expect(corpo).toMatch(/logInteractions?\(db, lead, appUser/);
    expect(corpo.match(/logInteractions?\(/g)).toHaveLength(1);
    expect(corpo).not.toMatch(/\b(updateDoc|setDoc|addDoc|writeBatch|runTransaction|commit[A-Z]\w*)\(/);
    for (const [, tipo] of corpo.matchAll(/\btype: '([^']+)'/g)) {
      expect(PROFESSOR_INTERACTION_TYPES, `${nome}: type '${tipo}'`).toContain(tipo);
    }
  });

  it('Anotação, WhatsApp e Ligação não mandam patch para o lead', () => {
    for (const nome of ['saveInteraction', 'handleSendWhatsAppMessage', 'handleLogCall']) {
      expect(corpoDe(ficha, nome), nome)
        .toMatch(/logInteraction\(db, lead, appUser, (payload|\{[\s\S]*?\n\s*\})\);/);
    }
  });

  it('Anotação, WhatsApp e Ligação seguem no logInteraction (soma um no lead)', () => {
    for (const nome of ['saveInteraction', 'handleSendWhatsAppMessage', 'handleLogCall']) {
      expect(corpoDe(ficha, nome), nome).not.toContain('logInteractions(');
    }
  });

  // O lead recebe o patch do buildSchedulePatch e, quando a gravação mexe no
  // freepass, o resumo dele (freepassSummaryPatch, pelo freepassScheduleWrites),
  // que está na professorLeadFields(). No freepass, o professor só reconta
  // aulas e fim (ver o freepassRules.test.js).
  // O agendamento do lead fica como está (`{}`) quando ele já aponta para o
  // compromisso mais cedo, ou quando a aula a mais (fresh) não toma o lugar
  // dele (leadSlotFor devolve null). Quando o mais cedo é outro, o patch é o do
  // slotPatchFor, que também sai do buildSchedulePatch.
  it('o Agendar manda para o lead só o patch do buildSchedulePatch e o resumo do freepass', () => {
    const corpo = corpoDoAgendar(ler);
    expect(corpo).toContain('const up = buildSchedulePatch({');
    expect(corpo).toMatch(/const leadAppt = !slot \? \(fresh \? \{\} : up\)\s*: slot\.id === currentAulaId && isAula \? up\s*: leadPointsTo\(lead, slot\) \? \{\}\s*: slotPatchFor\(\{/);
    // O gancho do lote grava só o registro da aula ou da visita (stronix_aulas,
    // que o professor grava como qualquer membro), o freepass e a vaga do
    // horário de experimental (stronix_exp_vagas, também de qualquer membro;
    // o encaixe grava uma por horário que cruza).
    expect(corpo).toMatch(/\{ \.\.\.leadAppt, \.\.\.freepassLead \},\s*recordSide \|\| fpSide\?\.extra \|\| vagas\.length \? \(batch\) => \{\s*recordSide\?\.apply\(batch\);\s*fpSide\?\.extra\?\.\(batch\);\s*for \(const v of vagas\) gravarVagaNoLote\(batch, \{[^}]*\}\);\s*\} : null\s*\);/);
    expect(corpo).toContain('const freepassLead = fpSide ? fpSide.leadPatch : {};');
  });

  // O Remarcar do cartão do freepass, que o professor também usa, não passa
  // pelo logInteraction: o writeFreepassAulaMove grava num lote só o registro
  // da aula, o freepass (freepassAulasPatch: aulas e endsAt) e o lead (o resumo
  // do freepass e, quando a aula passa a ser a da vez, o patch do Agendar), sem
  // interação e sem o toque. O comportamento com o professor está no
  // fichaFreepassContratos.test.js.
  it('o Remarcar do cartão (saveAulaMove) grava só pelo writeFreepassAulaMove, sem interação', () => {
    const corpo = corpoDe(ficha, 'saveAulaMove');
    expect(corpo).toContain('await writeFreepassAulaMove({');
    expect(corpo).not.toMatch(/logInteractions?\(|\b(updateDoc|setDoc|addDoc|writeBatch|runTransaction|commit[A-Z]\w*)\(/);
    const lib = ler('../freepassAgendaWrites.js');
    const move = lib.slice(lib.indexOf('export async function writeFreepassAulaMove'), lib.indexOf('\n}\n', lib.indexOf('export async function writeFreepassAulaMove')));
    expect(move).toMatch(/const leadPatch = \{\s*\.\.\.freepassSummaryPatch\(activeFreepassesOf\(lead, all, now\), now\),\s*\.\.\.\(slot && slotPatchFor\(\{/);
    expect(move).toContain('taskOwner: appointmentTaskOwnerFor({ scheduler: appUser, lead })');
    expect(move).toContain('batch.update(doc(freepassCol(db), freepass.id), after.patch);');
    expect(move).not.toMatch(/logInteractions?\(|lastInteractionAt|interactionsCount/);
    expect(ler('../freepassAgendaWrites.js')).toContain('const patch = freepassAulasPatch({ freepass, records });');
  });

  // A segunda interação (o lançamento) soma dois no lead, o que a regra do
  // professor recusa. O lançamento só passa com canFreepass, que o professor não tem.
  it('o Agendar só lança freepass com canFreepass', () => {
    const corpo = corpoDoAgendar(ler);
    expect(corpo).toMatch(/if \(fpPick\?\.kind === 'launch' && \(!canFreepass \|\| lead\.status === 'Perda'\)\) return \{ ok: false, negado: true \};/);
    expect(ficha).toContain('if (r.negado) negarAcesso();');
    expect(ficha).toContain('const canFreepass = freepassOn && can(appUser, ACTIONS.FREEPASS_LANCAR);');
  });
});

describe('as travas do professor continuam no firestore.rules', () => {
  it('isProfessor confere o cadastro antes de ler o papel (conta antiga tem id diferente do uid)', () => {
    const f = funcaoDaRegra('isProfessor(appId)');
    expect(f).toContain('exists(/databases/$(database)/documents/artifacts/$(appId)/public/data/stronix_users/$(request.auth.uid))');
    expect(f).toContain(".data.get('role', null) == 'professor'");
  });

  it('lead: o professor não cria, não exclui e altera só os campos da lista, com o desfecho vazio', () => {
    const leads = blocoDe('stronix_leads');
    expect(regraDe(leads, 'create')).toContain('!professorDeFabrica(appId)');
    expect(regraDe(leads, 'delete')).toContain('!professorDeFabrica(appId)');
    expect(regraDe(leads, 'update')).toContain('(escreveNoLead(appId) || professorLeadUpdateOk(appId))');
    const ok = funcaoDaRegra('professorLeadUpdateOk(appId)');
    expect(ok).toMatch(/let changed = request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\);/);
    expect(ok).toContain('changed.hasOnly(professorLeadFields())');
    expect(ok).toContain('(!changed.hasAny(professorOutcomeFields()) || professorOutcomeCleared())');
    const vazio = funcaoDaRegra('professorOutcomeCleared()');
    for (const campo of PROFESSOR_OUTCOME_FIELDS) {
      expect(vazio, campo).toContain(`request.resource.data.get('${campo}', null) == null`);
    }
  });

  // A trava fica no E de cima da função, e não dentro de um OU. O
  // serverTimestamp() chega à regra como request.time, e o increment(1) já vem
  // somado em request.resource.
  it('lead: o toque do professor vale a hora do servidor e soma um, nunca um valor escolhido', () => {
    const ok = funcaoDaRegra('professorLeadUpdateOk(appId)');
    const termos = termosDoE(ok.slice(ok.indexOf('return ') + 'return '.length));
    expect(termos).toContain("hasModule(appId, 'faltosos')");
    expect(termos).toContain('changed.hasOnly(professorLeadFields())');
    expect(termos).toContain(
      "(!changed.hasAny(['lastInteractionAt']) || request.resource.data.lastInteractionAt == request.time)"
    );
    expect(termos).toContain(
      "(!changed.hasAny(['interactionsCount']) || request.resource.data.interactionsCount == resource.data.get('interactionsCount', 0) + 1)"
    );
  });

  // Quem acabou de virar professor ainda tem o papel de consultor na sessão
  // aberta, e o Agendar dessa sessão gravaria o próprio id como dono da tarefa
  // que o set-role acabou de devolver ao dono do lead. A trava fica no E de
  // cima e vale só quando o professor muda um dos dois campos: o lead que já
  // tem dono de tarefa continua aceitando a anotação e o contato do professor,
  // que não mexem neles. O null exigido é o do pedido, e não o do documento.
  it('lead: o professor só zera o dono da tarefa da visita e da aula, ou o deixa como estava', () => {
    const ok = funcaoDaRegra('professorLeadUpdateOk(appId)');
    const termos = termosDoE(ok.slice(ok.indexOf('return ') + 'return '.length));
    expect(termos).toContain('(!changed.hasAny(professorTaskOwnerFields()) || professorTaskOwnerCleared())');
    const vazio = funcaoDaRegra('professorTaskOwnerCleared()');
    for (const campo of PROFESSOR_TASK_OWNER_FIELDS) {
      expect(vazio, campo).toContain(`request.resource.data.get('${campo}', null) == null`);
    }
    expect(vazio.replace(/request\.resource\.data/g, '')).not.toMatch(/resource\.data/);
  });

  it('contrato: o professor não cria nem altera', () => {
    const contratos = blocoDe('stronix_contratos');
    expect(regraDe(contratos, 'create')).toContain('!professorDeFabrica(appId)');
    expect(regraDe(contratos, 'update')).toContain('!professorDeFabrica(appId)');
  });

  it('interação: o professor cria só os tipos da lista, no próprio nome, e não edita nem apaga', () => {
    const interacoes = blocoDe('stronix_interactions');
    expect(regraDe(interacoes, 'create')).toContain('(escreveNoLead(appId) || professorInteractionOk(appId))');
    expect(regraDe(interacoes, 'update')).toContain('escreveNoLead(appId)');
    expect(regraDe(interacoes, 'delete')).toContain('escreveNoLead(appId)');
    const ok = funcaoDaRegra('professorInteractionOk(appId)');
    expect(ok).toContain("request.resource.data.get('type', null) in professorInteractionTypes()");
    expect(ok).toContain("request.resource.data.get('actorAuthUid', null) == request.auth.uid");
  });

  it('com o módulo desligado, o professor não altera lead nem registra interação', () => {
    for (const f of ['professorLeadUpdateOk(appId)', 'professorInteractionOk(appId)']) {
      expect(funcaoDaRegra(f), f).toContain("hasModule(appId, 'faltosos')");
    }
  });

  it('o módulo é lido como lista no documento da academia', () => {
    const f = funcaoDaRegra('hasModule(appId, key)');
    expect(f).toContain('exists(/databases/$(database)/documents/tenants/$(appId))');
    expect(f).toContain("data.get('modules', []) is list");
    expect(f).toContain("key in get(/databases/$(database)/documents/tenants/$(appId)).data.get('modules', [])");
  });

  // A trava fica no E de cima do update, e não só no ramo da própria pessoa:
  // vale também para o gestor.
  it('equipe: papel e professor ligado só mudam pelo servidor, para o gestor também', () => {
    const equipe = blocoDe('stronix_users');
    expect(termosDoE(regraDe(equipe, 'update'))).toContain('roleAndProfessorKept()');
    // O leitor não aceita a trava só dentro de um ramo, nem um OU por fora.
    expect(termosDoE('if inTenant(appId) && (isAdmin(appId) || (self() && roleAndProfessorKept()));'))
      .toEqual(['inTenant(appId)', '(isAdmin(appId) || (self() && roleAndProfessorKept()))']);
    expect(termosDoE('if roleAndProfessorKept() && inTenant(appId) || isAdmin(appId);')).toEqual([]);
    const mantidos = funcaoDaRegra('roleAndProfessorKept()');
    expect(mantidos).toContain("request.resource.data.get('role', null) == resource.data.get('role', null)");
    expect(mantidos).toContain("request.resource.data.get('professorId', null) == resource.data.get('professorId', null)");
  });

  // Quem cria e apaga cadastro de equipe é o servidor (api/admin-users.js,
  // api/invite-accept.js e api/provision-tenant.js, pelo Admin SDK), que confere
  // a vaga do plano, a carteira e a cobrança. Se o cliente pudesse criar ou
  // apagar, o gestor trocaria o papel apagando e criando de novo, e apagar o
  // cadastro do professor deixaria o isProfessor sem doc para ler.
  it('equipe: o cadastro só nasce e sai pelo servidor', () => {
    const equipe = blocoDe('stronix_users');
    expect(regraDe(equipe, 'create').trim()).toBe('if false;');
    expect(regraDe(equipe, 'delete').trim()).toBe('if false;');
  });

  // As regras juntam os allow com OU, então um segundo `allow update` ou um
  // `allow write` num bloco valeria por cima da trava do professor. Os blocos
  // com trava têm uma linha só para cada operação de escrita.
  it.each(['stronix_users', 'stronix_leads', 'stronix_interactions', 'stronix_contratos', 'stronix_daily_goal_history'])(
    '%s: uma linha allow por operação e nenhum allow write',
    (colecao) => {
      const bloco = blocoDe(colecao).replace(/\/\/.*$/gm, '');
      for (const op of ['create', 'update', 'delete']) {
        expect(bloco.match(new RegExp(`allow [\\w, ]*\\b${op}\\b`, 'g')), `${colecao}: ${op}`).toHaveLength(1);
      }
      expect(bloco).not.toMatch(/allow [\w, ]*\bwrite\b/);
    }
  );

  // O professor não grava dia batido (goalHitKeyToRecord com seller=false, em
  // src/lib/dailyGoalHistory.js). Sem a trava, ele criaria pelo SDK o dia de
  // um consultor com números inventados, e o dia de verdade nunca seria gravado.
  it('dia batido da Meta: o professor não cria nem altera', () => {
    const historico = blocoDe('stronix_daily_goal_history');
    expect(termosDoE(regraDe(historico, 'create'))).toContain('atende(appId)');
    expect(termosDoE(regraDe(historico, 'update'))).toContain('atende(appId)');
    expect(regraDe(historico, 'delete').trim()).toBe('if false;');
  });

  it('nenhum caminho do cliente faz alguém virar professor', () => {
    expect(RULES).not.toMatch(/professorRoleAllowed|professorCreateAllowed|professorAllowed/);
    expect(RULES).not.toMatch(/'professor'\s*\]/);
  });

  // O que fica aberto de propósito, pela spec ("Aulas: o professor grava como
  // os outros membros"). Pelo SDK o professor muda o status de um registro
  // para attended ou no_show, troca o professorId e cria registro, mesmo com o
  // módulo desligado, e é desse registro que sai a conversão por professor.
  // Se o Johnny decidir travar (por exemplo, o módulo ligado no create e no
  // update), este teste muda junto com a regra e com o Playground.
  it('aulas: o professor grava como os outros membros, inclusive status e desfecho, sem trava de módulo', () => {
    const aulas = blocoDe('stronix_aulas');
    expect(aulas).not.toContain('isProfessor');
    expect(aulas).not.toContain('hasModule');
    expect(regraDe(aulas, 'create').trim()).toBe('if inTenant(appId) && tenantActive(appId);');
    expect(regraDe(aulas, 'update')).toContain(
      'request.resource.data.consultantAuthUid == resource.data.consultantAuthUid;'
    );
    expect(regraDe(aulas, 'update')).not.toMatch(/status|professorId/);
  });
});
