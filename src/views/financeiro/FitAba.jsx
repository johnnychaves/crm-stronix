// A aba STRONIX Fit do Financeiro, só do gestor (Johnny, 25/12/2026; telas:
// https://claude.ai/artifact/5k9HJq9V42cU5H1Z5LkuAy). Na STRONIX Academia, o que
// entrou no mês e quem assina; nas outras academias, só quem assina, porque o
// aluno paga direto ao STRONIX Fit. Quem assina vem do STRONIX Coach na hora; o
// dinheiro sai das mensalidades gravadas aqui. O mês (escolhido no
// cabeçalho) e o filtro moram no endereço.
import { cn } from '../../lib/utils.js';
import { Button } from '../../components/gestao/button.jsx';
import { ConversarMenu } from '../../components/profile/ConversarMenu.jsx';
import { MarcaDoFit } from '../../components/financeiro/MarcaDoFit.jsx';
import { useFitDaAcademia } from '../../hooks/useFitDaAcademia.js';
import { useLeadsPorId } from '../../hooks/useLeadsPorId.js';
import { useTitulosDoFit } from '../../hooks/useTitulosDoFit.js';
import { contactOf, firstName, stronizapHref, whatsappHref } from '../../lib/guardian.js';
import { brl, ddmm, plural } from '../../lib/financeiro/telaFinanceiro.js';
import { SITUACOES_FIT, cancelaramNoMes, cobrancaDoFit, contarSituacoes, fitDoMes, mensagemDoFit, naOrdemDoFit, pagoPorAluno } from '../../lib/financeiro/fit.js';
import { vigentesMaisRecentesAt } from '../../lib/metas/medir.js';
import { nomeDoMes } from '../../lib/notaFiscalMes.js';
import { PRIMEIRO_MES } from '../../lib/pay/conta.js';
import { CAIXA, CONVERSAR, DINHEIRO, LINHA_DA_TABELA, SO_LARGO, TD, TH } from './aparencia.js';
import { Aviso, Numeros, Pessoa, Pilulas, Selo, Tabela } from './pecas.jsx';

const COR_DA_SITUACAO = { pagando: 'verde', teste: 'azul', recusado: 'ruim', cancelou: 'cinza' };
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

export function FitAba({ db, appUser, active, hoje, mes, filtro, onFiltro, contratos }) {
  const { fit, erro, tentar } = useFitDaAcademia({ active });
  const casa = fit?.casa === true;
  const titulos = useTitulosDoFit({ db, desde: `${PRIMEIRO_MES}-01`, active: active && casa });
  const assinantes = naOrdemDoFit(fit?.assinantes);
  const recusados = casa ? assinantes.filter((a) => a.situacao === 'recusado').map((a) => a.leadId) : [];
  const leadsById = useLeadsPorId({ db, ids: recusados, enabled: active });

  if (erro) {
    return (
      <div role="alert" data-assunto="grave" className={cn(CAIXA, 'flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[15px] text-assunto-texto')}>
        {erro}
        <Button variant="secondary" className="bg-background dark:bg-secondary" onClick={tentar}>Tentar de novo</Button>
      </div>
    );
  }
  if (!fit) return <div role="status"><Aviso>Vendo quem assina…</Aviso></div>;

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
  const canceladas = { key: 'cancelaram', icone: 'saiu', tom: 'cinza', label: `Cancelaram em ${nomeDoMesAberto}`, valor: String(sairam.length), sub: semPagar ? 'sem pagar nada, ainda no teste' : '' };
  const numeros = casa ? [
    { key: 'entrou', label: `Entrou em ${nomeDoMesAberto}`, valor: entrou ? brl(entrou.centavos) : '—', sub: entrou ? subDoMes(entrou) : 'Lendo…', tom: 'bom' },
    {
      key: 'assinantes', icone: 'alunos', label: 'Assinantes agora', valor: String(agora),
      sub: juntar([n.pagando && `${n.pagando} pagando`, n.teste && `${n.teste} no teste`, n.recusado && `${n.recusado} com o cartão recusado`].filter(Boolean)),
    },
    canceladas,
  ] : [
    { key: 'assinando', label: 'Alunos assinando', valor: String(n.pagando), sub: ativos === null ? '' : `de ${plural(ativos, 'cliente ativo', 'clientes ativos')}`, tom: 'bom' },
    { key: 'teste', icone: 'depois', label: 'No teste grátis', valor: String(n.teste), sub: '7 dias antes da primeira cobrança' },
    canceladas,
  ];

  const nomeDa = (id) => (casa ? SITUACOES_FIT[id].rotulo : SITUACOES_FIT[id].fora);
  const filtros = [
    { id: 'todos', nome: 'Todos', qtd: assinantes.length },
    ...Object.keys(SITUACOES_FIT).filter((id) => nomeDa(id)).map((id) => ({ id, nome: nomeDa(id), qtd: n[id] })),
  ];
  const escolhido = filtros.some((f) => f.id === filtro) ? filtro : 'todos';
  const lista = escolhido === 'todos' ? assinantes : assinantes.filter((a) => a.situacao === escolhido);
  const colunas = casa ? ['Aluno', 'Situação', 'Assina desde', 'Próxima cobrança', 'Já pagou'] : ['Aluno', 'Situação', 'Começou em'];

  const conversar = (a) => {
    const lead = leadsById.get(a.leadId);
    const contato = lead ? contactOf(lead) : null;
    if (!contato?.phone) return null;
    const texto = mensagemDoFit(firstName(contato.name || a.nome));
    return (
      <ConversarMenu
        triggerClassName={cn(CONVERSAR, 'h-8 px-3')}
        chave={a.leadId}
        onWhatsapp={() => abrir(whatsappHref(contato.phone, texto))}
        onStronizap={appUser?.tenantZap ? () => abrir(stronizapHref(contato.phone, texto)) : null}
      />
    );
  };

  return (
    <div className="flex flex-col gap-7">
      <Numeros numeros={numeros} />
      {!casa && (
        <p data-assunto="neutro" className={cn(CAIXA, 'px-5 py-4 text-[15px] leading-6')}>
          <b className="font-semibold">O aluno paga direto ao STRONIX Fit, R$ 39,90 por mês.</b> Esse valor não entra no faturamento, na meta nem no caixa da academia.
        </p>
      )}
      {assinantes.length === 0 ? (
        <div className="rounded-[22px] bg-muted px-6 py-10 text-center">
          <MarcaDoFit className="mb-3 h-9" />
          <p className="text-[16px] font-semibold tracking-tight">Ninguém assina ainda</p>
          <p className="mx-auto mt-1 max-w-[52ch] text-[15px] text-muted-foreground">
            {fit.ligada ? 'Quando um aluno assinar o STRONIX Fit pelo aplicativo, ele aparece aqui.' : 'A venda do STRONIX Fit ainda não abriu no aplicativo.'}
          </p>
        </div>
      ) : (
        <section aria-label="Quem assina o STRONIX Fit">
          <Pilulas rotulo="Situação" opcoes={filtros} valor={escolhido} onValor={onFiltro} />
          {lista.length === 0 ? <Aviso>Ninguém nessa situação.</Aviso> : (
            <div className="mt-4">
              <Tabela legenda="Quem assina o STRONIX Fit" minimo={casa ? '@3xl:min-w-[800px]' : '@3xl:table-fixed'}>
                <thead>
                  <tr>
                    {colunas.map((c) => <th key={c} scope="col" className={cn(TH, c === 'Já pagou' && 'text-right', casa && ['Assina desde', 'Próxima cobrança', 'Já pagou'].includes(c) && SO_LARGO)}>{c}</th>)}
                    {casa && <th scope="col" className={cn(TH, '@3xl:w-[140px]')}><span className="sr-only">Ações</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {lista.map((a, i) => (
                    <tr key={a.leadId || `sem-${i}`} className={LINHA_DA_TABELA}>
                      <td className={TD}><Pessoa lead={leadsById.get(a.leadId)} leadId={a.leadId} nome={a.nome || 'Sem nome'} /></td>
                      <td className={TD}><Selo tom={COR_DA_SITUACAO[a.situacao]}>{nomeDa(a.situacao) || SITUACOES_FIT[a.situacao].rotulo}</Selo></td>
                      <td className={cn(TD, casa && SO_LARGO, 'text-muted-foreground tabular-nums')}>{a.desde ? ddmm(a.desde) : '—'}</td>
                      {casa && (
                        <>
                          <td className={cn(TD, SO_LARGO, 'text-muted-foreground')}>{cobrancaDoFit(a, { hoje, pago: pagoPor(a) })}</td>
                          <td className={cn(TD, DINHEIRO, SO_LARGO, 'text-[15px] font-semibold')}>{pagoPor(a) ? brl(pagoPor(a)) : '—'}</td>
                          <td className={cn(TD, 'text-right')}>{a.situacao === 'recusado' && conversar(a)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </Tabela>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
