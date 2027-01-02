// O Início (spec 2026-11-29-inicio): a primeira tela de todos com o Stronix
// 2.0, no visual da Gestão. No alto, os três números de cada papel; embaixo, as
// metas do mês (ou a turma do professor) e as notificações do sino.
//   - Os números saem de src/lib/inicio/numeros.js, das mesmas contas das
//     outras telas. Os números "de hoje" (tarefas, faltosos e aulas) não têm
//     série de 6 meses: não existe histórico por mês deles (decisão de
//     29/11/2026), e o detalhe fica no lugar da linha.
//   - As metas são as do medirMetas, como nas Metas da academia.
//   - As notificações são as do buildNotificationFeed, com o "já li" do sino,
//     que mora no App: ler aqui vale lá, e o contrário também.
import { useMemo } from 'react';
import { donoFiltro, isGestor, soDaAula } from '../../lib/acesso.js';
import { hrefFor } from '../../lib/routes.js';
import { fmtMoney } from '../../lib/format.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { addMonthsToKey, monthKeyOf, monthLabel } from '../../lib/operacional/month.js';
import { normalizeContracts } from '../../lib/operacional/base.js';
import { nomeDaMeta } from '../../lib/metas/metas.js';
import { faltaTexto, medirMetas, metasDaPessoa, nivelTexto } from '../../lib/metas/medir.js';
import { alunosAtivos, faturamento, MESES_DA_SERIE, novosClientes, turmaDoProfessor } from '../../lib/inicio/numeros.js';
import { planosDoProfessor } from '../../lib/professor/carteira.js';
import { ehPendente, ehPendenteDeRisco } from '../../lib/faltosos/metaProfessor.js';
import { buildNotificationFeed } from '../../lib/notifications.js';
import { gruposDosAvisos } from '../../lib/avisosTela.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useFrozenWhileIdle, useMinuteClock } from '../../hooks/useMinuteClock.js';
import { useMetasDoMes } from '../../hooks/useMetasDoMes.js';
import { useTitulosPagosDoMes } from '../../hooks/useTitulosPagosDoMes.js';
import { useTitulosDoFit } from '../../hooks/useTitulosDoFit.js';
import { useTitulosEstornadosDoMes } from '../../hooks/useTitulosEstornadosDoMes.js';
import { useComissoes } from '../../hooks/useComissoes.js';
import { calcularComissoes, comissaoDaPessoa, mesesDosDescontos } from '../../lib/comissoes/calcular.js';
import { usePessoasFechadas } from '../../hooks/usePessoasFechadas.js';
import { usaRecebimento, usaVenda } from '../../lib/comissoes/regras.js';
import { useClientesDoProfessor } from '../../hooks/useClientesDoProfessor.js';
import { useFaltososDoProfessor } from '../../hooks/useFaltososDoProfessor.js';
import { useAulasDeHojeDoProfessor } from '../../hooks/useAulasDeHojeDoProfessor.js';
import { pctTexto } from '../settings/metas/metasVisual.js';
import { useNiveisDaAcademia } from '../../hooks/useNiveisDaAcademia.js';
import { InicioAvisos, InicioCard, InicioComissao, InicioMetas, InicioTurma } from './InicioPartes.jsx';

// Na ordem dos números de cada papel.
const ICONES_DO_PAPEL = {
  gestor: ['alunos', 'novos', 'dinheiro'],
  consultor: ['alunos', 'novos', 'tarefas'],
  professor: ['alunos', 'faltosos', 'aulas'],
};

const saudacaoDe = (d) => (d.getHours() < 12 ? 'Bom dia' : d.getHours() < 18 ? 'Boa tarde' : 'Boa noite');
const contagem = (v) => Number(v || 0).toLocaleString('pt-BR');
const plural = (n, um, varios) => `${contagem(n)} ${n === 1 ? um : varios}`;
const mesDe = (key) => monthLabel(key, { capitalized: false, withYear: false });
const hora = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const sinal = (v, fmt) => (v > 0 ? `+${fmt(v)}` : `−${fmt(Math.abs(v))}`);
const noMes = (v) => (v === 0 ? { tom: 'flat', texto: 'igual ao início do mês' } : { tom: v > 0 ? 'up' : 'down', texto: `${sinal(v, contagem)} no mês` });
const queOMes = (v, key, fmt = contagem) => (v === 0 ? { tom: 'flat', texto: `igual a ${mesDe(key)}` } : { tom: v > 0 ? 'up' : 'down', texto: `${sinal(v, fmt)} que ${mesDe(key)}` });
const retornos = (n) => (n > 0 ? `· ${plural(n, 'retorno', 'retornos')} à parte` : null);

// Enquanto a leitura não chega, ou quando ela falha, o número fica sem valor
// ("—") e o detalhe diz o que houve: zero ali seria lido como verdade.
const semNumero = (titulo, estado) => ({ titulo, valor: null, detalhe: estado === 'erro' ? 'Não deu para ler. Recarregue a página.' : 'Lendo…' });

const tarefasCard = (tarefas) => {
  const total = tarefas?.total ?? null;
  const feitas = total == null ? 0 : Math.max(0, total - (tarefas?.pendentes || 0));
  const detalhe = total == null ? 'Abrindo a sua Meta' : total === 0 ? 'Nenhuma tarefa hoje' : feitas === total ? 'Todas feitas' : `${plural(feitas, 'já feita', 'já feitas')}`;
  return { titulo: 'Tarefas de hoje', valor: total, fmt: contagem, detalhe };
};

// O valor do card é o vendido cheio (o do Gerencial); a meta conta só o
// percentual de cada contrato que entra nela e deixa de fora o que nunca valeu.
// Quando os dois diferem, o texto diz quanto conta, para "R$ 9.000 · 30% da
// meta" não parecer conta errada.
const textoDaMetaDeFaturamento = (meta, vendido) => {
  const pct = `${pctTexto(meta.pct)} da meta`;
  const conta = Math.round((meta.feito || 0)) / 100;
  return Math.abs(conta - (vendido || 0)) >= 0.01 ? `${pct}, que conta ${fmtMoney(conta)}` : pct;
};

// `tarefas` é o progresso da Meta que o App já calcula ({ total, pendentes }),
// `avisos` são as entradas do sino e o "já li". `contratosEstado` ('pronto',
// 'carregando' ou 'erro') vem do App, como nos painéis. `agora` só para teste.
export function InicioView({ db, appUser, usersList = [], tenantId, listenersActive = true, tarefas = null, avisos = {}, contratosEstado = 'pronto', agora = null }) {
  const relogio = useFrozenWhileIdle(useMinuteClock(), listenersActive);
  const instante = agora || relogio;
  const papel = soDaAula(appUser) ? 'professor' : isGestor(appUser) ? 'gestor' : 'consultor';
  const prof = papel === 'professor';
  const mes = monthKeyOf(instante);
  const { contratos, planos, professores, modalities } = useGeneralConfig();
  const normalizados = useMemo(() => normalizeContracts(contratos), [contratos]);

  // As metas do mês (o professor não tem). Com "Só os dele" no Financeiro, a
  // pessoa só lê as parcelas dos próprios leads, e a Receita (da academia e pela
  // venda) sairia errada: a meta de receita fica de fora, com um aviso.
  const { metas: todasAsMetas, erro: erroMetas } = useMetasDoMes({ db, mes, active: listenersActive && !prof });
  const soDele = Boolean(donoFiltro(appUser, 'financeiro'));
  const receitaOculta = soDele && (todasAsMetas || []).some((m) => m.tipo === 'receita');
  const metas = useMemo(() => (todasAsMetas && soDele ? todasAsMetas.filter((m) => m.tipo !== 'receita') : todasAsMetas), [todasAsMetas, soDele]);
  const { niveis, carregado: niveisCarregados, erro: erroNiveis } = useNiveisDaAcademia({ db, active: listenersActive && !prof });
  // A prévia da comissão do consultor (spec 2026-11-29-comissoes, seção 3).
  const consultor = papel === 'consultor';
  const { config: cfgComissao, regras: regrasComissao } = useComissoes({ db, active: listenersActive && consultor });
  const metaDeReceita = (metas || []).some((m) => m.tipo === 'receita');
  const noRecebimento = consultor && usaRecebimento(cfgComissao, mes);
  const precisaTitulos = metaDeReceita || noRecebimento;
  // A comissão no recebimento é das parcelas da própria pessoa; a meta de
  // receita só é medida sem o filtro (quem tem "Só os dele" não a vê).
  const titulos = useTitulosPagosDoMes({ db, mes, dono: metaDeReceita ? null : donoFiltro(appUser, 'financeiro'), active: listenersActive && precisaTitulos });
  // As mensalidades do STRONIX Fit entram no faturamento da academia, que só o
  // gestor vê aqui. A leitura vai do primeiro mês da série até hoje.
  const comFit = papel === 'gestor' && !soDele;
  const fit = useTitulosDoFit({ db, desde: `${addMonthsToKey(mes, 1 - MESES_DA_SERIE)}-01`, active: listenersActive && comFit });
  const esperaFit = comFit && fit == null;
  // null enquanto as metas, os contratos ou (com meta de receita) os títulos
  // não chegaram: a Receita em 0% e "Nenhuma meta" seriam lidos como verdade.
  const medidas = useMemo(
    () => (metas && contratosEstado === 'pronto' && !(metaDeReceita && titulos == null) && !esperaFit
      ? medirMetas({ metas, mes, agora: instante, contratos: normalizados, titulos: titulos || [], fit, niveis })
      : null),
    [metas, contratosEstado, metaDeReceita, mes, instante, normalizados, titulos, fit, esperaFit, niveis]
  );

  // O professor: a turma (leitura nova), os faltosos e as aulas de hoje.
  const professorId = prof ? appUser?.professorId || null : null;
  const { leads: turmaLeads, erro: erroTurma } = useClientesDoProfessor({ db, professorId, active: listenersActive });
  const { estados, carregando: lendoFaltosos, erro: erroFaltosos } = useFaltososDoProfessor({ db, professorId, listenersActive, comLeads: false });
  const { aulas: aulasHoje, carregando: lendoAulas, erro: erroAulas } = useAulasDeHojeDoProfessor({ db, professorId, now: instante, listenersActive, comEstado: true });
  const professor = useMemo(() => (professores || []).find((p) => p.id === professorId) || null, [professores, professorId]);
  const planosProf = useMemo(() => planosDoProfessor(planos, modalities), [planos, modalities]);

  const numeros = useMemo(() => {
    const mesAnterior = addMonthsToKey(mes, -1);
    if (papel === 'professor') {
      const turmaTitulo = 'Alunos na sua turma';
      // Sem professor ligado (ou fora do cadastro), a turma nunca chega.
      const turmaCard = !professorId || (professores?.length && !professor)
        ? { titulo: turmaTitulo, valor: null, detalhe: 'Seu acesso ainda não está ligado a um professor.' }
        : erroTurma || contratosEstado === 'erro' ? semNumero(turmaTitulo, 'erro')
          : !turmaLeads || !professor || contratosEstado !== 'pronto' ? semNumero(turmaTitulo, 'lendo')
            : (() => {
              const turma = turmaDoProfessor({ leads: turmaLeads, contratos: normalizados, planos: planosProf, professor, agora: instante });
              return { titulo: turmaTitulo, valor: turma.valor, fmt: contagem, variacao: noMes(turma.variacao), serie: turma.serie };
            })();
      const pendentes = (estados || []).filter(ehPendente);
      const urgentes = pendentes.filter((e) => e.urgente).length;
      const emRisco = (estados || []).filter(ehPendenteDeRisco).length;
      const faltososCard = erroFaltosos ? semNumero('Faltosos para chamar', 'erro')
        : lendoFaltosos ? semNumero('Faltosos para chamar', 'lendo')
          : {
            titulo: 'Faltosos para chamar', valor: pendentes.length, fmt: contagem,
            detalhe: [urgentes ? plural(urgentes, 'urgente', 'urgentes') : null, emRisco ? `e ${contagem(emRisco)} em risco` : null].filter(Boolean).join(' ') || 'na sua Meta diária',
          };
      const aulas = (aulasHoje || [])
        .map((a) => getSafeDateOrNull(a.scheduledFor))
        .filter(Boolean)
        .sort((a, b) => a - b);
      const proxima = aulas.find((d) => d >= instante);
      const aulasCard = erroAulas ? semNumero('Aulas experimentais hoje', 'erro')
        : lendoAulas ? semNumero('Aulas experimentais hoje', 'lendo')
          : { titulo: 'Aulas experimentais hoje', valor: aulas.length, fmt: contagem, detalhe: proxima ? `a próxima às ${hora(proxima)}` : aulas.length === 1 ? 'já passou' : aulas.length ? 'todas já passaram' : 'nenhuma marcada' };
      return [turmaCard, faltososCard, aulasCard];
    }
    if (contratosEstado !== 'pronto') {
      const estado = contratosEstado === 'erro' ? 'erro' : 'lendo';
      const consultorAqui = papel === 'consultor';
      return [
        semNumero(consultorAqui ? 'Seus clientes ativos' : 'Alunos ativos', estado),
        semNumero(consultorAqui ? 'Seus novos clientes' : `Novos clientes em ${mesDe(mes)}`, estado),
        consultorAqui ? null : semNumero('Faturamento do mês', estado),
      ].filter(Boolean).concat(consultorAqui ? [tarefasCard(tarefas)] : []);
    }
    const userId = papel === 'consultor' ? appUser?.id : null;
    const ativos = alunosAtivos(normalizados, instante, { userId });
    const novos = novosClientes(normalizados, instante, { userId });
    const primeiro = { titulo: userId ? 'Seus clientes ativos' : 'Alunos ativos', valor: ativos.valor, fmt: contagem, variacao: noMes(ativos.variacao), serie: ativos.serie };
    const segundo = { titulo: userId ? 'Seus novos clientes' : `Novos clientes em ${mesDe(mes)}`, valor: novos.valor, fmt: contagem, variacao: queOMes(novos.variacao, mesAnterior), lado: retornos(novos.retornos), serie: novos.serie };
    if (userId) return [primeiro, segundo, tarefasCard(tarefas)];
    if (esperaFit) return [primeiro, segundo, semNumero('Faturamento do mês', 'lendo')];
    const fat = faturamento(normalizados, instante, fit);
    // Enquanto as metas não chegaram, não há variação: a contra o mês anterior
    // trocaria pela da meta um instante depois.
    const metaFat = (medidas || []).find((m) => m.tipo === 'faturamento');
    const variacao = metas && !medidas ? null
      : metaFat ? { tom: metaFat.batida ? 'up' : 'flat', texto: textoDaMetaDeFaturamento(metaFat, fat.valor) }
        : queOMes(fat.variacao, mesAnterior, fmtMoney);
    return [primeiro, segundo, { titulo: 'Faturamento do mês', valor: fat.valor, fmt: fmtMoney, variacao, serie: fat.serie }];
  }, [papel, mes, turmaLeads, erroTurma, professor, professores, professorId, normalizados, planosProf, instante, estados, lendoFaltosos, erroFaltosos, aulasHoje, lendoAulas, erroAulas, appUser?.id, tarefas, medidas, metas, contratosEstado, fit, esperaFit]);

  const nomeMes = mesDe(mes);
  const dataTexto = instante.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const sufixo = { gestor: 'a academia hoje', consultor: 'a sua parte', professor: 'a sua turma' }[papel];
  const primeiroNome = String(appUser?.name || '').trim().split(/\s+/)[0];

  const feed = useMemo(() => buildNotificationFeed({
    appUser,
    leads: avisos.leads,
    handoffLeads: avisos.handoffLeads,
    cancelamentos: avisos.cancelamentos,
    seenIds: avisos.seenIds,
    lastSeenReferralsAt: avisos.lastSeenReferralsAt,
    aVencer: avisos.aVencer,
    parcelas: avisos.parcelas,
    contasAtrasadas: avisos.contasAtrasadas,
    contasDeHoje: avisos.contasDeHoje,
    metasBatidas: avisos.metasBatidas,
    aniversarios: avisos.aniversarios,
    vendasTrocadas: avisos.vendasTrocadas,
    catraca: avisos.catraca,
    now: instante,
  }), [appUser, avisos.leads, avisos.handoffLeads, avisos.cancelamentos, avisos.seenIds, avisos.lastSeenReferralsAt, avisos.aVencer, avisos.parcelas, avisos.contasAtrasadas, avisos.contasDeHoje, avisos.metasBatidas, avisos.aniversarios, avisos.vendasTrocadas, avisos.catraca, instante]);
  // A mesma ordem e os mesmos textos do sino, numa lista só.
  const lista = useMemo(
    () => gruposDosAvisos(feed, { appUser, tenantId, hoje: avisos.hoje }).flatMap((g) => g.itens),
    [feed, appUser, tenantId, avisos.hoje]
  );

  // O anel mede o caminho até o próximo nível (spec 2026-11-29-niveis-de-meta),
  // e a meta com mais de um nível diz o nível batido e o que falta.
  const doCard = (m, s, texto) => ({
    id: m.id, nome: nomeDaMeta(m, planos), tipo: m.tipo, pct: s.pctProximo, batida: s.todosBatidos, bateu: Boolean(s.nivelBatido), texto: m.trilha.length > 1 ? texto : null,
  });
  const metasDoCard = !medidas ? null : papel === 'gestor'
    ? medidas.map((m) => doCard(m, m, faltaTexto(m)))
    : metasDaPessoa(medidas, appUser?.id).map((m) => doCard(m, m.parte, nivelTexto(m.parte, m.tipo)));
  const estadoDasMetas = erroMetas || contratosEstado === 'erro' ? 'erro' : metasDoCard ? 'pronto' : 'lendo';

  // Os descontos: os documentos do consultor nos meses fechados das vendas
  // canceladas neste mês (as regras do Firestore deixam ler só o dele). O mês
  // em andamento nunca está fechado, porque só fecha o mês que acabou.
  // No recebimento, as parcelas da pessoa desfeitas no mês: as de um mês fechado
  // viram desconto.
  const estornados = useTitulosEstornadosDoMes({ db, mes, dono: donoFiltro(appUser, 'financeiro'), active: listenersActive && noRecebimento });
  const mesesDeDesconto = useMemo(
    () => (consultor && cfgComissao ? mesesDosDescontos({ config: cfgComissao, contratos: normalizados, estornados: estornados || [], mes, agora: instante }) : []),
    [consultor, cfgComissao, normalizados, estornados, mes, instante]
  );
  const anteriores = usePessoasFechadas({ db, meses: mesesDeDesconto, userId: appUser?.id, active: listenersActive && consultor });

  // A academia sem regra não mostra a prévia, e ela espera as regras, os
  // documentos dos descontos e, no recebimento, os títulos pagos.
  const comissao = useMemo(() => {
    if (!consultor || !cfgComissao || !regrasComissao?.length || !niveisCarregados || erroNiveis || anteriores == null || !medidas || (precisaTitulos && titulos == null) || (noRecebimento && estornados == null)) return null;
    // Os nomes desempatam o centavo do prêmio da equipe, como na tabela do gestor.
    const nomes = Object.fromEntries((usersList || []).map((u) => [u.id, u.name]));
    const conta = calcularComissoes({ regras: regrasComissao, config: cfgComissao, contratos: normalizados, titulos: titulos || [], estornados: estornados || [], medidas, anteriores, mes, agora: instante, planos, nomes });
    return comissaoDaPessoa(conta, appUser?.id);
  }, [consultor, cfgComissao, regrasComissao, niveisCarregados, erroNiveis, anteriores, precisaTitulos, titulos, noRecebimento, estornados, normalizados, medidas, mes, instante, appUser?.id, planos, usersList]);

  const pendentes = (estados || []).filter(ehPendente).length;
  const aulas = (aulasHoje || []).length;
  const textoDaTurma = erroFaltosos || erroAulas ? 'Não deu para ler os faltosos ou as aulas de hoje. Recarregue a página.'
    : lendoFaltosos || lendoAulas ? 'Lendo os faltosos e as aulas de hoje…'
      : `${pendentes ? `${plural(pendentes, 'aluno faltando', 'alunos faltando')} para chamar` : 'Nenhum faltoso para chamar'} e ${aulas ? plural(aulas, 'aula experimental', 'aulas experimentais') : 'nenhuma aula experimental'} hoje. A lista completa fica na Meta diária.`;

  return (
    <div className="gestao @container mx-auto flex max-w-[1180px] flex-col gap-8 bg-background text-foreground">
      <InicioCard
        saudacao={`${saudacaoDe(instante)}${primeiroNome ? `, ${primeiroNome}` : ''}`}
        subtitulo={`${dataTexto[0].toUpperCase()}${dataTexto.slice(1)} · ${sufixo}`}
        numeros={numeros}
        icones={ICONES_DO_PAPEL[papel]}
      />
      <div className="grid items-start gap-x-10 gap-y-7 @4xl:grid-cols-2">
        {prof ? (
          <InicioTurma
            texto={textoDaTurma}
            link={{ href: hrefFor(tenantId, 'dailyGoal'), texto: 'Abrir a Meta diária' }}
          />
        ) : (
          <InicioMetas
            titulo={papel === 'gestor' ? `Metas de ${nomeMes}` : `Suas metas de ${nomeMes}`}
            metas={metasDoCard || []}
            estado={estadoDasMetas}
            aviso={receitaOculta ? 'A meta de receita não aparece aqui: o seu perfil vê só as parcelas dos seus clientes.' : null}
            link={papel === 'gestor'
              ? { href: hrefFor(tenantId, 'settings', { sub: 'metas' }), texto: 'Ver metas' }
              : { href: hrefFor(tenantId, 'dailyGoal'), texto: 'Ver metas' }}
            vazio={papel === 'gestor' ? `Nenhuma meta em ${nomeMes}. Monte as metas do mês em Metas da academia.` : `Nenhuma meta de ${nomeMes} dividida para você.`}
          />
        )}
        <InicioAvisos
          appUser={appUser}
          avisos={lista}
          unreadCount={feed.unreadCount}
          onMarkAllSeen={() => avisos.onMarkAllSeen?.(feed.idsNovos)}
          agora={instante}
        />
      </div>
      {comissao && (
        <InicioComissao
          comissao={comissao}
          nomeMes={nomeMes}
          naVenda={usaVenda(cfgComissao, mes)}
          recebimento={noRecebimento}
          semReceita={receitaOculta}
        />
      )}
    </div>
  );
}
