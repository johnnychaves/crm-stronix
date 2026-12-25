// A aba STRONIX Fit do Financeiro, só do gestor (Johnny, 25/12/2026; telas:
// https://claude.ai/artifact/5k9HJq9V42cU5H1Z5LkuAy). Na STRONIX Academia, o que
// entrou no mês e quem assina; nas outras academias, só quem assina, porque o
// aluno paga direto ao STRONIX Fit. Quem assina vem do STRONIX Coach na hora; o
// dinheiro sai das mensalidades gravadas aqui. O mês e o filtro moram no endereço.
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { SeloDoFit } from '../../components/financeiro/SeloDoFit.jsx';
import { useFitDaAcademia } from '../../hooks/useFitDaAcademia.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useTitulosDoFit } from '../../hooks/useTitulosDoFit.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { SITUACOES_FIT, cancelaramNoMes, cobrancaDoFit, contarSituacoes, fitDoMes, mensagemDoFit, naOrdemDoFit, pagoPorAluno } from '../../lib/financeiro/fit.js';
import { vigentesMaisRecentesAt } from '../../lib/metas/medir.js';
import { mesDoDia, mesTexto, nomeDoMes, somarMeses } from '../../lib/notaFiscalMes.js';
import { FaixaFinanceiro } from './FaixaFinanceiro.jsx';
import { BOTAO_CONTORNO, BOTAO_CONVERSAR, CARTAO, SETA } from './estilos.js';

// O primeiro mês do STRONIX Fit: antes dele não há o que mostrar.
const PRIMEIRO_MES = '2026-12';
const iniciais = (nome) => String(nome || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const abrir = (href) => window.open(href, '_blank', 'noopener,noreferrer');

function juntar(partes) {
  if (partes.length < 2) return partes.join('');
  return `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`;
}

function subDoMes(entrou) {
  if (!entrou.qtd) return 'nenhuma mensalidade';
  const quantas = plural(entrou.qtd, 'mensalidade', 'mensalidades');
  // A taxa chega depois do pagamento: até lá, o líquido ainda não é o final.
  if (entrou.semTaxa === entrou.qtd) return `${quantas} · taxa ainda não informada`;
  return `${quantas} · líquido${entrou.semTaxa ? ' (parcial)' : ''} ${brl(entrou.liquidoCentavos)}`;
}

export function FitAba({ db, appUser, active, hoje, mes: mesDoEndereco, onMes, filtro, onFiltro, contratos }) {
  const { fit, erro, tentar } = useFitDaAcademia({ active });
  const casa = fit?.casa === true;
  const mesAtual = mesDoDia(hoje);
  // O `mes` do endereço é o mesmo das Notas, que vai além de hoje e bem antes.
  const mes = mesDoEndereco > mesAtual ? mesAtual : mesDoEndereco < PRIMEIRO_MES ? PRIMEIRO_MES : mesDoEndereco;
  const titulos = useTitulosDoFit({ db, desde: `${PRIMEIRO_MES}-01`, active: active && casa });
  const assinantes = naOrdemDoFit(fit?.assinantes);
  const recusados = casa ? assinantes.filter((a) => a.situacao === 'recusado').map((a) => a.leadId) : [];
  const leadsById = useLeadsPorId({ db, ids: recusados, enabled: active });

  if (erro) {
    return (
      <div role="alert" className={cn(CARTAO, 'flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[13.5px]')}>
        {erro}
        <button type="button" onClick={tentar} className={BOTAO_CONTORNO}>Tentar de novo</button>
      </div>
    );
  }
  if (!fit) return <p role="status" className="px-1 py-6 text-[13px] text-muted-foreground">Vendo quem assina…</p>;

  const n = contarSituacoes(assinantes);
  const agora = n.pagando + n.teste + n.recusado;
  const sairam = cancelaramNoMes(assinantes, mes);
  const nomeDoMesAberto = nomeDoMes(mes);
  const pago = titulos ? pagoPorAluno(titulos) : null;
  // null é "não dá para saber": os pagamentos não chegaram, ou o aluno perdeu a ficha.
  const pagoPor = (a) => (pago && a.leadId ? pago.get(a.leadId) || 0 : null);
  const entrou = titulos ? fitDoMes(titulos, mes) : null;
  const semPagar = pago && sairam.length > 0 && sairam.every((a) => pagoPor(a) === 0);
  const ativos = casa || !contratos ? null : vigentesMaisRecentesAt(contratos, new Date()).length;
  const canceladas = { key: 'cancelaram', label: `Cancelaram em ${nomeDoMesAberto}`, valor: String(sairam.length), sub: semPagar ? 'sem pagar nada, ainda no teste' : '' };
  const numeros = casa ? [
    { key: 'entrou', label: `Entrou em ${nomeDoMesAberto}`, valor: entrou ? brl(entrou.centavos) : '—', sub: entrou ? subDoMes(entrou) : 'Lendo…', tom: 'bom' },
    {
      key: 'assinantes', label: 'Assinantes agora', valor: String(agora),
      sub: juntar([n.pagando && `${n.pagando} pagando`, n.teste && `${n.teste} no teste`, n.recusado && `${n.recusado} com o cartão recusado`].filter(Boolean)),
    },
    canceladas,
  ] : [
    { key: 'assinando', label: 'Alunos assinando', valor: String(n.pagando), sub: ativos === null ? '' : `de ${plural(ativos, 'cliente ativo', 'clientes ativos')}`, tom: 'bom' },
    { key: 'teste', label: 'No teste grátis', valor: String(n.teste), sub: '7 dias antes da primeira cobrança' },
    canceladas,
  ];

  const nomeDa = (id) => (casa ? SITUACOES_FIT[id].rotulo : SITUACOES_FIT[id].fora);
  const filtros = [
    { id: 'todos', rotulo: 'Todos', qtd: assinantes.length },
    ...Object.keys(SITUACOES_FIT).filter((id) => nomeDa(id)).map((id) => ({ id, rotulo: nomeDa(id), qtd: n[id] })),
  ];
  const escolhido = filtros.some((f) => f.id === filtro) ? filtro : 'todos';
  const lista = escolhido === 'todos' ? assinantes : assinantes.filter((a) => a.situacao === escolhido);
  const noFim = mes >= mesAtual;
  const noComeco = mes <= PRIMEIRO_MES;
  const colunas = casa ? ['Aluno', 'Situação', 'Assina desde', 'Próxima cobrança', 'Já pagou'] : ['Aluno', 'Situação', 'Começou em'];

  const conversar = (a) => {
    const lead = leadsById.get(a.leadId);
    const contato = lead ? contactOf(lead) : null;
    if (!contato?.phone) return null;
    const texto = mensagemDoFit(firstName(contato.name || a.nome));
    return (
      <ConversarMenu
        triggerClassName={cn(BOTAO_CONVERSAR, 'h-8')}
        chave={a.leadId}
        onWhatsapp={() => abrir(whatsappHref(contato.phone, texto))}
        onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, texto)) : null}
      />
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex h-[38px] items-center gap-0.5 self-start rounded-xl border border-border bg-card p-[3px]">
        <button type="button" aria-label="Mês anterior" aria-disabled={noComeco || undefined} onClick={() => { if (!noComeco) onMes(somarMeses(mes, -1)); }} className={SETA}><ChevronLeft size={15} aria-hidden="true" /></button>
        <span aria-live="polite" className="min-w-[132px] px-2 text-center text-[13px] font-semibold">{mesTexto(mes)}</span>
        <button type="button" aria-label="Próximo mês" aria-disabled={noFim || undefined} onClick={() => { if (!noFim) onMes(somarMeses(mes, 1)); }} className={SETA}><ChevronRight size={15} aria-hidden="true" /></button>
      </div>
      <FaixaFinanceiro numeros={numeros} />
      {!casa && (
        <p className="rounded-xl bg-muted px-4 py-3 text-[13.5px]">
          <b className="font-semibold">O aluno paga direto ao STRONIX Fit, R$ 39,90 por mês.</b> Esse valor não entra no faturamento, na meta nem no caixa da academia.
        </p>
      )}
      {assinantes.length === 0 ? (
        <div className={cn(CARTAO, 'px-6 py-10 text-center')}>
          <p className="font-display text-[16px] font-bold">Ninguém assina ainda</p>
          <p className="mt-1 text-[13.5px] text-muted-foreground">
            {fit.ligada ? 'Quando um aluno assinar o STRONIX Fit pelo aplicativo, ele aparece aqui.' : 'A venda do STRONIX Fit ainda não abriu no aplicativo.'}
          </p>
        </div>
      ) : (
        <section aria-label="Quem assina o STRONIX Fit" className={cn(CARTAO, 'overflow-hidden')}>
          <div role="group" aria-label="Situação" className="flex flex-wrap gap-2 border-b border-border px-5 py-3">
            {filtros.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={escolhido === f.id}
                onClick={() => onFiltro(f.id)}
                className={cn('h-8 rounded-full px-3 text-[12.5px] font-semibold outline-none transition-colors focus-visible:anel-foco', escolhido === f.id ? 'bg-foreground text-background focus-visible:ring-offset-2 focus-visible:ring-offset-background' : 'bg-muted text-foreground')}
              >
                {f.rotulo} <span className="num opacity-65">{f.qtd}</span>
              </button>
            ))}
          </div>
          {lista.length === 0 ? <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground">Ninguém nessa situação.</p> : (
            <div className="overflow-x-auto overscroll-x-contain">
              <table className={cn('w-full text-[13.5px]', casa ? 'min-w-[760px]' : 'min-w-[460px] table-fixed')}>
                <thead>
                  <tr className="text-left text-[12px] text-muted-foreground">
                    {colunas.map((c) => <th key={c} scope="col" className={cn('border-b border-border px-3 py-2 font-semibold first:pl-5', c === 'Já pagou' && 'text-right')}>{c}</th>)}
                    {casa && <th scope="col" className="w-[130px] border-b border-border py-2 pl-3 pr-5"><span className="sr-only">Ações</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {lista.map((a, i) => (
                    <tr key={a.leadId || `sem-${i}`} className="border-b border-border last:border-b-0">
                      <td className="py-2.5 pl-5 pr-3">
                        <span className="flex items-center gap-2.5">
                          <span aria-hidden="true" className="grid size-8 flex-none place-items-center rounded-full bg-brand-50 text-[12px] font-bold text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">{iniciais(a.nome)}</span>
                          <LeadLink leadId={a.leadId} className="min-w-0 font-semibold [overflow-wrap:anywhere]">{a.nome || 'Sem nome'}</LeadLink>
                        </span>
                      </td>
                      <td className="px-3 py-2.5"><SeloDoFit situacao={a.situacao} casa={casa} /></td>
                      <td className="num px-3 py-2.5 text-muted-foreground">{a.desde ? ddmm(a.desde) : '—'}</td>
                      {casa && (
                        <>
                          <td className="px-3 py-2.5 text-muted-foreground">{cobrancaDoFit(a, { hoje, pago: pagoPor(a) })}</td>
                          <td className="num px-3 py-2.5 text-right font-semibold">{pagoPor(a) ? brl(pagoPor(a)) : '—'}</td>
                          <td className="py-2.5 pl-3 pr-5 text-right">{a.situacao === 'recusado' && conversar(a)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
