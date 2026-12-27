// A aba do mês de Comissões (spec 2026-11-29-comissoes, seções 3 e 4; mockup
// tela 3): a conta de cada consultor no mês, com por venda, por meta,
// descontos e total. O mês mora no endereço (`mes`, o mesmo das Metas) e vai
// de 12 meses atrás até o mês atual. Num cartão só: uma linha com o mês, o selo
// e o Fechar ou Reabrir, e a tabela embaixo. As colunas do prêmio da equipe e
// dos descontos só aparecem quando o mês tem algum valor nelas (layout de
// 30/11/2026, opção B).
//   - Mês aberto: a conta de hoje (calcularComissoes), com os contratos do App,
//     as metas medidas, os títulos pagos (no recebimento ou com meta de
//     receita) e os documentos dos meses fechados que os descontos pedem.
//   - Fechar <mês>: só depois que o mês acaba. Grava as linhas de cada pessoa,
//     as regras e a configuração do momento (fecharMes) e, para quem pode, lança
//     a comissão de cada um em Contas a pagar (ContasDaComissao.jsx).
//   - Mês fechado: mostra o que foi gravado, com o Reabrir (com motivo) e o
//     extrato em PDF de cada pessoa, pelo ReportPrint dos Relatórios.
import { ACTIONS, can, donoFiltro } from '../../../lib/acesso.js';
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight, FileText, Lock, Unlock } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { addMonthsToKey, monthText } from '../../../lib/operacional/month.js';
import { normalizeContracts } from '../../../lib/operacional/base.js';
import { vendedoresDaDivisao } from '../../../lib/metas/metas.js';
import { janelaDoMes, medirMetas } from '../../../lib/metas/medir.js';
import { calcularComissoes, mesesDosDescontos, mesesFechadosDepois } from '../../../lib/comissoes/calcular.js';
import { TIPOS_REGRA, TIPOS_VENDA, usaRecebimento, usaVenda } from '../../../lib/comissoes/regras.js';
import { STATUS_FECHAMENTO, equipeComQuemSaiu, fichaDoExtrato, linhasDoExtrato } from '../../../lib/comissoes/fechamento.js';
import { fecharMes, lancarContasDoMes, reabrirMes } from '../../../lib/comissoes/fechamentoWrites.js';
import { planoDasContas, resumoDasContas } from '../../../lib/contasPagar/comissao.js';
import { hojeEmBrasilia } from '../../../lib/financeiro/titulos.js';
import { plural } from '../../../lib/financeiro/telaFinanceiro.js';
import { ReportPrintContext } from '../../../lib/relatorios/leads/impressao.js';
import { fmtBRL } from '../../../lib/format.js';
import { useGeneralConfig } from '../../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { useMetasDoMes } from '../../../hooks/useMetasDoMes.js';
import { useNiveisDaAcademia } from '../../../hooks/useNiveisDaAcademia.js';
import { useTitulosPagosDoMes } from '../../../hooks/useTitulosPagosDoMes.js';
import { useTitulosDoFit } from '../../../hooks/useTitulosDoFit.js';
import { useTitulosEstornadosDoMes } from '../../../hooks/useTitulosEstornadosDoMes.js';
import { useFechamentoDoMes } from '../../../hooks/useFechamentoDoMes.js';
import { useContasDaComissao } from '../../../hooks/useContasPagar.js';
import { usePessoasFechadas } from '../../../hooks/usePessoasFechadas.js';
import { ReportPrint } from '../../relatorios/ReportPrint.jsx';
import { FaixaDasContas, FecharMesDialog } from './ContasDaComissao.jsx';
import { DialogField, EmptyState, FIELD_INPUT, FormDialog, SettingsBtn } from '../settingsBits.jsx';

const SETA = 'grid size-8 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco disabled:opacity-40 disabled:hover:bg-transparent';
const CARTAO = 'rounded-2xl border border-border bg-card shadow-card';
const TH = 'px-2.5 py-2 text-left text-[12px] font-semibold text-muted-foreground';
const TD = 'border-t border-border px-2.5 py-2.5';
const dinheiro = (c) => (c ? fmtBRL(c / 100) : '—');
const desconto = (c) => (c ? `−${fmtBRL(c / 100)}` : '—');
// O total: traço só para quem não tem lançamento; quem tem e fecha em zero vê R$ 0,00.
const temLancamento = (p) => p.vendas.length + p.metas.length + (p.premios || []).length + p.descontos.length > 0;
const totalTexto = (c, tem) => (!tem ? '—' : c < 0 ? `−${fmtBRL(-c / 100)}` : fmtBRL(c / 100));
const tipoDe = (id) => TIPOS_VENDA.find((t) => t.id === id)?.label || 'Venda';
const SELOS = {
  aberto: ['Aberto', 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200'],
  reaberto: ['Reaberto', 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200'],
  fechado: ['Fechado', 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200'],
};
// As colunas da folha do extrato (o ReportPrint usa a chave para o peso).
const COLUNAS_DO_EXTRATO = [
  { key: 'nome', label: 'Origem', render: (r) => r.origem },
  { key: 'contato', label: 'Venda', render: (r) => r.detalhe },
  { key: 'motivo', label: 'Regras', render: (r) => r.regras },
  { key: 'valor', label: 'Comissão', render: (r) => (r.valor < 0 ? `−${fmtBRL(-r.valor / 100)}` : fmtBRL(r.valor / 100)) },
];
const vazia = (userId) => ({ userId, vendas: [], metas: [], premios: [], descontos: [], porVenda: 0, porMeta: 0, porPremio: 0, descontoTotal: 0, total: 0 });

export function ComissoesMes({ db, appUser, config, regras, usersList, mes, atual, onMes, agora, academy = '', listenersActive = true, contratosEstado = 'pronto' }) {
  const toast = useToast();
  const { contratos, planos } = useGeneralConfig();
  const normalizados = useMemo(() => normalizeContracts(contratos), [contratos]);
  const janela = janelaDoMes(mes, agora);
  const fechamento = useFechamentoDoMes({ db, mes, active: listenersActive });
  const fechado = fechamento.fechamento?.status === STATUS_FECHAMENTO.FECHADO;
  const aoVivo = listenersActive && fechamento.carregado && !fechado;
  const { metas, erro: erroMetas } = useMetasDoMes({ db, mes, active: aoVivo });
  // A conta espera os níveis da academia: sem eles, a regra de um nível acima da
  // Meta pagaria zero, e o fechamento congelaria isso.
  const { niveis, carregado: niveisCarregados, erro: erroNiveis } = useNiveisDaAcademia({ db, active: aoVivo });
  // Cada venda segue a regra do dia dela, então o mesmo mês pode ter as duas.
  const noRecebimento = usaRecebimento(config, mes);
  const descontaCancelada = usaVenda(config, mes) && config?.canceladaDepois !== 'manter';
  const precisaTitulos = noRecebimento || (metas || []).some((m) => m.tipo === 'receita');
  const titulos = useTitulosPagosDoMes({ db, mes, dono: donoFiltro(appUser, 'financeiro'), active: aoVivo && precisaTitulos });
  // O prêmio da equipe olha o total da academia, que soma o STRONIX Fit.
  const precisaFit = !donoFiltro(appUser, 'financeiro') && (metas || []).some((m) => m.tipo === 'faturamento');
  const fit = useTitulosDoFit({ db, desde: `${mes}-01`, ate: `${mes}-31`, active: aoVivo && precisaFit });
  // No recebimento, as parcelas desfeitas no mês: as de um mês fechado viram desconto.
  const estornados = useTitulosEstornadosDoMes({ db, mes, dono: donoFiltro(appUser, 'financeiro'), active: aoVivo && noRecebimento });
  const mesesDeDesconto = useMemo(
    () => (config ? mesesDosDescontos({ config, contratos: normalizados, estornados: estornados || [], mes, agora }) : []),
    [config, normalizados, estornados, mes, agora]
  );
  const anteriores = usePessoasFechadas({ db, meses: mesesDeDesconto, active: aoVivo });
  // Só o mês reaberto pode ter venda já descontada num mês fechado depois dele.
  const reaberto = fechamento.fechamento?.status === STATUS_FECHAMENTO.REABERTO;
  const mesesDepois = useMemo(() => (reaberto ? mesesFechadosDepois(mes, agora) : []), [reaberto, mes, agora]);
  const posteriores = usePessoasFechadas({ db, meses: mesesDepois, active: aoVivo });
  const vendedores = useMemo(() => vendedoresDaDivisao(usersList), [usersList]);
  const equipe = useMemo(() => equipeComQuemSaiu(usersList, normalizados), [usersList, normalizados]);

  // O fechamento congela a conta: com uma leitura que falhou, ou que não traz as
  // parcelas da academia inteira, ela sairia errada para sempre.
  const naoLeu = Boolean(fechamento.erro) || (!fechado && (contratosEstado === 'erro' || Boolean(erroMetas) || Boolean(erroNiveis) || anteriores === undefined || posteriores === undefined));
  const contaParcial = Boolean(donoFiltro(appUser, 'financeiro'))
    && (precisaTitulos || ((metas || []).some((m) => m.tipo === 'faturamento') && (regras || []).some((r) => r.tipo === TIPOS_REGRA.EQUIPE)));

  const resultado = useMemo(() => {
    if (!aoVivo || naoLeu || contratosEstado !== 'pronto' || !config || !regras || metas == null || !niveisCarregados || (precisaTitulos && titulos == null) || (precisaFit && fit == null) || (noRecebimento && estornados == null) || anteriores == null || posteriores == null) return null;
    const medidas = medirMetas({ metas, mes, agora, contratos: normalizados, titulos: titulos || [], fit, niveis });
    const nomes = Object.fromEntries(equipe.map((u) => [u.id, u.name]));
    return calcularComissoes({ regras, config, contratos: normalizados, titulos: titulos || [], estornados: estornados || [], medidas, anteriores, posteriores, mes, agora, planos, nomes });
  }, [aoVivo, naoLeu, contratosEstado, config, regras, metas, niveisCarregados, niveis, precisaTitulos, titulos, precisaFit, fit, noRecebimento, estornados, anteriores, posteriores, mes, agora, normalizados, planos, equipe]);

  // As linhas da tabela: no mês fechado, o que foi gravado; no aberto, a conta
  // de hoje, com quem vende e está ativo mesmo sem comissão.
  const linhas = useMemo(() => {
    const nomeDe = (id, doc) => equipe.find((u) => u.id === id)?.name || doc || 'Pessoa fora da equipe';
    let base;
    if (fechado) {
      base = (fechamento.pessoas || []).map((p) => ({ ...p, nome: nomeDe(p.userId, p.nome) }));
    } else if (resultado) {
      const ids = [...new Set([...resultado.pessoas.map((p) => p.userId), ...vendedores.map((u) => u.id)])];
      base = ids.map((id) => ({ ...(resultado.pessoas.find((p) => p.userId === id) || vazia(id)), nome: nomeDe(id) }));
    } else {
      return null;
    }
    return base.sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [fechado, fechamento.pessoas, resultado, vendedores, equipe]);

  const soma = (campo) => (linhas || []).reduce((s, p) => s + (p[campo] || 0), 0);
  // A coluna do prêmio da equipe só aparece para quem tem regra de prêmio ou no
  // mês fechado que teve prêmio (spec 2026-11-29-premio-da-equipe, seção 4).
  const comPremio = (regras || []).some((r) => r.tipo === TIPOS_REGRA.EQUIPE) || (linhas || []).some((p) => p.porPremio > 0);
  const comDescontos = (linhas || []).some((p) => p.descontoTotal > 0);
  const vendas = (linhas || []).reduce((s, p) => s + p.vendas.length, 0);
  const primeiro = addMonthsToKey(atual, -12);
  const nomeMes = monthText(mes, { capitalized: false }).replace(/ de \d{4}$/, '');
  const estado = fechado ? 'fechado' : fechamento.fechamento?.status === STATUS_FECHAMENTO.REABERTO ? 'reaberto' : 'aberto';
  const [seloTexto, seloCor] = SELOS[estado];

  // As contas a pagar deste mês (só para quem as vê), e o que falta lançar. O
  // fechamento e o Lançar refazem a conta na gravação.
  const veContas = can(appUser, ACTIONS.PAGAR_VER);
  const podeLancar = veContas && can(appUser, ACTIONS.PAGAR_LANCAR);
  const podeCancelarContas = veContas && can(appUser, ACTIONS.PAGAR_CANCELAR);
  const hoje = hojeEmBrasilia(agora);
  const volta = (fechamento.fechamento?.reaberturas || []).length;
  const daComissao = useContasDaComissao({ db, mes, active: listenersActive && veContas && janela.fechado });
  const plano = useMemo(
    () => (linhas && daComissao.contas ? planoDasContas({ mes, volta, contas: daComissao.contas, pessoas: linhas }) : null),
    [linhas, daComissao.contas, mes, volta]
  );
  const abertasDaComissao = daComissao.contas ? resumoDasContas(daComissao.contas) : null;

  const [ocupado, setOcupado] = useState(false);
  const [fechando, setFechando] = useState(false);
  // Uma gravação por vez. Devolve se deu certo, para a janela saber se fecha.
  const gravar = async (fazer, falha) => {
    if (ocupado) return false;
    setOcupado(true);
    try {
      toast.success(await fazer());
      return true;
    } catch (e) {
      console.error(e);
      toast.error(falha(e));
      return false;
    } finally {
      setOcupado(false);
    }
  };
  const lancadas = (n) => `${plural(n, 'conta lançada', 'contas lançadas')} em Contas a pagar.`;
  const fechar = async (contas) => {
    if (!resultado || !janela.fechado || contaParcial) return false;
    return gravar(async () => {
      const feito = await fecharMes({ db, mes, resultado, regras, config, vendedores, usersList: equipe, appUser, contas });
      const titulo = `${nomeMes[0].toUpperCase()}${nomeMes.slice(1)} fechado.`;
      return feito?.criar.length ? `${titulo} ${lancadas(feito.criar.length)}` : titulo;
    }, (e) => (e?.code === 'ja-fechado' ? 'Este mês já está fechado.' : 'Não foi possível fechar o mês.'));
  };
  const lancar = (vencimento) => gravar(async () => {
    const feito = await lancarContasDoMes({ db, mes, vencimento, appUser });
    return feito.criar.length ? lancadas(feito.criar.length) : 'As contas deste mês já estavam lançadas.';
  }, () => 'Não foi possível lançar as contas.');

  const [reabrindo, setReabrindo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const reabrir = async () => {
    if (!motivo.trim()) return;
    const foi = await gravar(async () => {
      const feito = await reabrirMes({ db, mes, motivo, appUser, cancelarContas: podeCancelarContas });
      return feito?.canceladas ? `Mês reaberto. ${plural(feito.canceladas, 'conta a pagar cancelada', 'contas a pagar canceladas')}.` : 'Mês reaberto.';
    }, () => 'Não foi possível reabrir o mês.');
    if (foi) {
      setReabrindo(false);
      setMotivo('');
    }
  };

  // O extrato em PDF: a folha existe só enquanto imprime, como nos Relatórios.
  const [extrato, setExtrato] = useState(null);
  useEffect(() => {
    const fim = () => setExtrato(null);
    window.addEventListener('afterprint', fim);
    return () => window.removeEventListener('afterprint', fim);
  }, []);
  const imprimir = (pessoa) => {
    flushSync(() => setExtrato({ pessoa, at: new Date() }));
    window.print();
  };
  const ficha = extrato ? fichaDoExtrato({ pessoa: extrato.pessoa, mes, fechamento: fechamento.fechamento, academy, author: appUser?.name || '', at: extrato.at }) : null;
  const linhasDoPapel = extrato ? linhasDoExtrato(extrato.pessoa, tipoDe) : [];

  const ultima = (fechamento.fechamento?.reaberturas || []).at(-1);
  const apoio = fechado
    ? `Fechado em ${fechamento.fechamento.fechadoEm ? fechamento.fechamento.fechadoEm.toLocaleDateString('pt-BR') : ''}${fechamento.fechamento.fechadoPorNome ? ` por ${fechamento.fechamento.fechadoPorNome}` : ''}. Os valores estão congelados: mudar uma regra agora não muda este mês.`
    : janela.fechado
      ? 'A conta de cada consultor pelas regras de hoje. Fechar congela os valores do mês.'
      : 'A conta de cada consultor pelas regras de hoje. O mês fecha depois que acabar.';

  return (
    <div className="flex flex-col gap-4">
      <section className={CARTAO}>
        <h3 className="sr-only">Comissões de {monthText(mes, { capitalized: false })}</h3>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-5 py-4">
          <div className="inline-flex items-center gap-0.5 rounded-full border border-border bg-card p-[3px]">
            <button type="button" aria-label="Mês anterior" disabled={mes <= primeiro} onClick={() => onMes(addMonthsToKey(mes, -1))} className={SETA}>
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="num min-w-[120px] px-1 text-center text-[13px] font-semibold text-foreground">{monthText(mes)}</span>
            <button type="button" aria-label="Mês seguinte" disabled={mes >= atual} onClick={() => onMes(addMonthsToKey(mes, 1))} className={SETA}>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <span className={cn('inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold', seloCor)}>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            {seloTexto}
          </span>
          <div className="min-w-[220px] flex-1">
            <p className="text-[13px] text-muted-foreground">{apoio}</p>
            {estado === 'reaberto' && ultima && <p className="mt-1 text-[12.5px] text-amber-800 dark:text-amber-300">Reaberto: {ultima.motivo}</p>}
          </div>
          {fechado ? (
            <SettingsBtn size={36} icon={<Unlock size={13} aria-hidden="true" />} onClick={() => setReabrindo(true)} disabled={ocupado}>
              Reabrir {nomeMes}
            </SettingsBtn>
          ) : (
            <SettingsBtn kind="primary" size={36} icon={<Lock size={13} aria-hidden="true" />} onClick={() => setFechando(true)} disabled={ocupado || !resultado || !janela.fechado || contaParcial}>
              Fechar {nomeMes}
            </SettingsBtn>
          )}
        </div>

        {fechado && veContas && (
          <FaixaDasContas
            tenantId={appUser?.tenantId}
            nomeMes={nomeMes}
            mes={mes}
            hoje={hoje}
            contas={daComissao.contas}
            erro={daComissao.erro}
            plano={plano}
            podeLancar={podeLancar}
            abreFinanceiro={can(appUser, ACTIONS.TELA_FINANCEIRO)}
            ocupado={ocupado}
            onLancar={lancar}
          />
        )}

        <div className="overflow-x-auto overscroll-x-contain border-t border-border px-3 pb-2 pt-2">
          {naoLeu ? (
            <EmptyState>Não deu para ler tudo o que entra nesta conta. Recarregue a página.</EmptyState>
          ) : linhas == null ? (
            <EmptyState>Fazendo a conta do mês…</EmptyState>
          ) : linhas.length === 0 ? (
            <EmptyState>Ninguém da equipe vende hoje.</EmptyState>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
              <thead>
                <tr>
                  <th className={TH} scope="col">Consultor</th>
                  <th className={cn(TH, 'text-right')} scope="col">Vendas</th>
                  <th className={cn(TH, 'text-right')} scope="col">Por venda</th>
                  <th className={cn(TH, 'text-right')} scope="col">Por meta</th>
                  {comPremio && <th className={cn(TH, 'text-right')} scope="col">Prêmio da equipe</th>}
                  {comDescontos && <th className={cn(TH, 'text-right')} scope="col">Descontos</th>}
                  <th className={cn(TH, 'text-right')} scope="col">Total</th>
                  {fechado && <th className={TH} scope="col"><span className="sr-only">Extrato</span></th>}
                </tr>
              </thead>
              <tbody>
                {linhas.map((p) => (
                  <tr key={p.userId}>
                    <th scope="row" className={cn(TD, 'text-left font-semibold text-foreground')}>{p.nome}</th>
                    <td className={cn(TD, 'num text-right')}>{p.vendas.length || '—'}</td>
                    <td className={cn(TD, 'num text-right')}>{dinheiro(p.porVenda)}</td>
                    <td className={cn(TD, 'num text-right')}>{dinheiro(p.porMeta)}</td>
                    {comPremio && <td className={cn(TD, 'num text-right')}>{dinheiro(p.porPremio)}</td>}
                    {comDescontos && <td className={cn(TD, 'num text-right', p.descontoTotal && 'text-rose-700 dark:text-rose-300')}>{desconto(p.descontoTotal)}</td>}
                    <td className={cn(TD, 'num text-right font-bold text-foreground')}>{totalTexto(p.total, temLancamento(p))}</td>
                    {fechado && (
                      <td className={cn(TD, 'text-right')}>
                        <SettingsBtn icon={<FileText size={13} aria-hidden="true" />} onClick={() => imprimir(p)} aria-label={`Extrato em PDF de ${p.nome}`}>
                          Extrato em PDF
                        </SettingsBtn>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className={cn(TD, 'text-left font-semibold text-muted-foreground')}>Equipe</th>
                  <td className={cn(TD, 'num text-right text-muted-foreground')}>{vendas || '—'}</td>
                  <td className={cn(TD, 'num text-right text-muted-foreground')}>{dinheiro(soma('porVenda'))}</td>
                  <td className={cn(TD, 'num text-right text-muted-foreground')}>{dinheiro(soma('porMeta'))}</td>
                  {comPremio && <td className={cn(TD, 'num text-right text-muted-foreground')}>{dinheiro(soma('porPremio'))}</td>}
                  {comDescontos && <td className={cn(TD, 'num text-right text-muted-foreground')}>{desconto(soma('descontoTotal'))}</td>}
                  <td className={cn(TD, 'num text-right font-bold text-foreground')}>{totalTexto(soma('total'), (linhas || []).some(temLancamento))}</td>
                  {fechado && <td className={TD} />}
                </tr>
              </tfoot>
            </table>
          )}
          {!fechado && contaParcial && (
            <p className="px-2.5 pt-3 text-[12.5px] text-amber-800 dark:text-amber-300">O seu acesso ao Financeiro mostra só as suas parcelas, então esta conta não está completa. Quem vê o Financeiro inteiro precisa fechar o mês.</p>
          )}
          {!fechado && (noRecebimento || descontaCancelada) && (
            <p className="px-2.5 pb-2 pt-3 text-[12.5px] text-muted-foreground">
              {[
                noRecebimento && 'Recebimento desfeito depois do fechamento do mês em que entrou vira desconto no mês em que foi desfeito.',
                descontaCancelada && 'Venda cancelada depois do fechamento do mês em que entrou vira desconto no mês do cancelamento.',
              ].filter(Boolean).join(' ')}
            </p>
          )}
        </div>
      </section>

      <FecharMesDialog
        open={fechando}
        onOpenChange={setFechando}
        nomeMes={nomeMes}
        mes={mes}
        hoje={hoje}
        plano={plano}
        erro={daComissao.erro}
        pode={podeLancar}
        ocupado={ocupado}
        onFechar={fechar}
      />

      <FormDialog
        open={reabrindo}
        onOpenChange={(o) => { if (!o) { setReabrindo(false); setMotivo(''); } }}
        title={`Reabrir ${nomeMes}`}
        description="O mês volta para a conta de hoje, e o motivo fica registrado. Fechar de novo congela os valores outra vez."
        onSubmit={reabrir}
        submitLabel="Reabrir"
        submitting={ocupado}
        submitDisabled={!motivo.trim()}
      >
        <DialogField label="Motivo">
          <input className={FIELD_INPUT} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: venda lançada no mês errado" maxLength={300} autoComplete="off" />
        </DialogField>
        {abertasDaComissao?.quantas > 0 && (
          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {abertasDaComissao.abertas > 0 && (podeCancelarContas
              ? `${plural(abertasDaComissao.abertas, 'conta a pagar em aberto deste mês é cancelada', 'contas a pagar em aberto deste mês são canceladas')} junto. `
              : 'As contas a pagar em aberto deste mês continuam lançadas. ')}
            {abertasDaComissao.pagas > 0 && 'O que já foi pago fica. '}
            Ao fechar de novo, só entra o que faltar.
          </p>
        )}
      </FormDialog>

      <ReportPrintContext.Provider value={ficha}>
        {extrato && (
          <ReportPrint
            heading={{ title: 'Extrato de comissão', question: `${extrato.pessoa.nome}, ${monthText(mes, { capitalized: false })}.` }}
            total={linhasDoPapel.length}
            noun={linhasDoPapel.length === 1 ? 'lançamento' : 'lançamentos'}
            columns={COLUNAS_DO_EXTRATO}
            rows={linhasDoPapel}
          />
        )}
      </ReportPrintContext.Provider>
    </div>
  );
}
