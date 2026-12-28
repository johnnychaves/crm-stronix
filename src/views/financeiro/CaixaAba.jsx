// O caixa de um dia (spec 2026-12-01, "Aba Caixa do dia"; a taxa e o líquido, spec 2026-12-01-financeiro-c, Parte 3): a barra e as linhas
// por forma, o total, quanto cada pessoa recebeu e a lista dos recebimentos.
// O dia anda pelas setas e nunca passa de hoje. O CaixaResumo é o cartão que
// a aba Cobrar mostra ao lado da fila, compacto. Só relatório: não há
// fechamento nem trava do dia.
// Quem vê o Contas a pagar vê também o que saiu, o saldo e as duas pontas na
// mesma lista (`saidas`); para os outros a aba é só dos recebimentos.
import { ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { brl, ddmmaaaa, descricaoDoTitulo, plural, reaisComSinal, somarDias } from '../../lib/financeiro/telaFinanceiro.js';
import { totalRecebidoCentavos } from '../../lib/financeiro/titulos.js';
import { ehFit } from '../../lib/financeiro/fit.js';
import { taxaRegistrada } from '../../lib/financeiro/taxa.js';
import { ehCartao } from '../../lib/financeiro/recebimento.js';
import { rotuloDaParcela, saiuDaConta } from '../../lib/contasPagar/contas.js';
import { movimentosDoDia, saldoDoDia } from '../../lib/contasPagar/caixa.js';
import { Passador } from './filtros.jsx';
import { CAIXA, DINHEIRO, LINHA_DA_TABELA, NOTA, NO_CELULAR, SO_LARGO, TD, TH, TITULO } from './aparencia.js';
import { Icone, LinhaComBarra, Pessoa, Tabela } from './pecas.jsx';

const hora = (quando) => getSafeDateOrNull(quando)?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) || '';

const Recado = ({ ruim, children }) => <p className={cn('mt-2 text-[14px] leading-5', ruim ? 'text-grave-texto' : 'text-muted-foreground')}>{children}</p>;

// Um quadro do caixa: cinza, com a cor só no ícone, o número grande e as linhas.
function Quadro({ titulo, icone, assunto, valor, ruim = false, slot, children }) {
  return (
    <section aria-label={titulo} data-assunto="neutro" className={cn(CAIXA, 'px-5 py-4')}>
      <h3 className="flex items-center gap-3 text-[14px] leading-5 font-medium text-muted-foreground"><Icone de={icone} assunto={assunto} />{titulo}</h3>
      {valor != null && <p data-slot={slot} className={cn('mt-2 text-[26px] leading-8 font-semibold tracking-tight tabular-nums', ruim && 'text-grave-texto')}>{valor}</p>}
      {children}
    </section>
  );
}

const Par = ({ nome, children, slot, forte = false }) => (
  <li data-slot={slot} className={cn('flex justify-between gap-3 py-0.5', forte ? 'font-semibold' : 'text-muted-foreground')}><span>{nome}</span><span className="tabular-nums">{children}</span></li>
);

export function CaixaResumo({ caixa, erro = false, titulo = 'Caixa do dia', compacto = false }) {
  const total = caixa?.totalCentavos || 0;
  return (
    <Quadro titulo={titulo} icone={ArrowDownLeft} assunto="tranquilo" valor={total > 0 ? <><span className="sr-only">Total </span>{brl(total)}</> : null}>
      {caixa == null && <Recado ruim={erro}>{erro ? 'Não deu para ler o caixa. Recarregue a página.' : 'Carregando o caixa…'}</Recado>}
      {caixa && total === 0 && <Recado>Nenhum recebimento neste dia.</Recado>}
      {total > 0 && (
        <>
          <ul className="mt-2">
            {caixa.porForma.map((f) => (
              <LinhaComBarra key={f.forma} nome={f.forma} valor={brl(f.totalCentavos)} parte={f.totalCentavos / total} nota={!compacto && f.taxaCentavos > 0 ? `Taxa ${brl(f.taxaCentavos)} · líquido ${brl(f.liquidoCentavos)}` : null} />
            ))}
          </ul>
          {caixa.taxaCentavos > 0 && (
            <ul className="mt-2 border-t border-foreground/10 pt-2 text-[14px]">
              <Par nome="Taxas do cartão">{brl(caixa.taxaCentavos)}</Par>
              {/* Com recebimento sem taxa registrada no dia, o líquido não desconta a taxa dele. */}
              <li data-slot="liquido">
                <span className="flex justify-between gap-3 py-0.5 font-semibold"><span>{caixa.semTaxa > 0 ? 'Líquido (parcial)' : 'Líquido'}</span><span className="tabular-nums">{brl(caixa.liquidoCentavos)}</span></span>
                {caixa.semTaxa > 0 && <span className="block text-[13px] text-muted-foreground">{caixa.semTaxa} sem taxa registrada</span>}
              </li>
            </ul>
          )}
          <p className={cn('mt-2 text-[13px] leading-[18px] text-muted-foreground tabular-nums', compacto && 'line-clamp-2')}>
            {plural(caixa.recebimentos.length, 'recebimento', 'recebimentos')}
            {caixa.porPessoa.map((p) => ` · ${p.porNome || 'Sem nome'} ${brl(p.totalCentavos)}`).join('')}
            {caixa.semTaxa > 0 && caixa.taxaCentavos === 0 ? ` · ${caixa.semTaxa} sem taxa registrada` : ''}
          </p>
        </>
      )}
    </Quadro>
  );
}

// Na conferência com a maquininha: a bandeira, o código de autorização e o
// NSU embaixo da forma. Sem os dois, o aviso de que faltam (completa na ficha).
function CodigosDoCartao({ r }) {
  if (!ehCartao(r?.forma)) return null;
  const partes = [r.bandeira, r.autorizacao && `Aut. ${r.autorizacao}`, r.nsu && `NSU ${r.nsu}`].filter(Boolean);
  const falta = !r.autorizacao || !r.nsu;
  return (
    <small data-slot="codigos-cartao" className="mt-0.5 block text-[13px] text-muted-foreground">
      {partes.length > 0 && <span className="tabular-nums">{partes.join(' · ')}</span>}
      {falta && (
        <span className="block font-medium text-atencao-texto">
          {!r.autorizacao && !r.nsu ? 'Sem autorização e NSU' : !r.autorizacao ? 'Sem autorização' : 'Sem NSU'}
        </span>
      )}
    </small>
  );
}

function SaidasResumo({ saidas, erro }) {
  const total = saidas?.totalCentavos || 0;
  return (
    <Quadro titulo="Saídas" icone={ArrowUpRight} assunto="azul" valor={saidas?.contas.length ? <><span className="sr-only">Total </span>{brl(total)}</> : null}>
      {!saidas && <Recado ruim={erro}>{erro ? 'Não deu para ler as contas pagas. Recarregue a página.' : 'Carregando as saídas…'}</Recado>}
      {saidas && !saidas.contas.length && <Recado>Nenhuma conta paga neste dia.</Recado>}
      {saidas?.contas.length > 0 && <ul className="mt-2">{saidas.porForma.map((f) => <LinhaComBarra key={f.forma} nome={f.forma} valor={brl(f.totalCentavos)} parte={f.totalCentavos / total} />)}</ul>}
    </Quadro>
  );
}

function SaldoResumo({ caixa, saidas, porque, erro }) {
  const saldo = caixa && saidas && !porque ? saldoDoDia(caixa, saidas) : null;
  return (
    <Quadro titulo="Saldo das contas lançadas" icone={Scale} assunto="ciano" slot="saldo" valor={saldo ? reaisComSinal(saldo.totalCentavos) : null} ruim={saldo?.totalCentavos < 0}>
      {porque && <Recado>{porque}</Recado>}
      {!porque && !saldo && <Recado>{erro ? 'Sem as duas pontas, não dá para dizer o saldo.' : 'Carregando o saldo…'}</Recado>}
      {saldo && (
        <>
          {saldo.porForma.length > 0 && <ul className="mt-2">{saldo.porForma.map((f) => <LinhaComBarra key={f.forma} nome={f.forma} valor={reaisComSinal(f.totalCentavos)} />)}</ul>}
          <p className="mt-2 text-[13px] leading-[18px] text-muted-foreground">
            O que entrou, já sem a taxa do cartão, menos as contas pagas. Não é o saldo do banco.
            {saldo.parcial && ` Falta a taxa de ${plural(caixa.semTaxa, 'recebimento', 'recebimentos')}.`}
          </p>
        </>
      )}
    </Quadro>
  );
}

function LinhaDoRecebimento({ t, lead, contratosById, comSinal }) {
  return (
    <tr className={LINHA_DA_TABELA}>
      <td className={cn(TD, SO_LARGO, 'text-muted-foreground tabular-nums')}>{hora(t.recebimento?.registradoEm)}</td>
      <td className={TD}><Pessoa foto={false} leadId={t.leadId} nome={lead?.name || 'Cliente'}><span className={NO_CELULAR}>{descricaoDoTitulo(t, contratosById)}<br />{hora(t.recebimento?.registradoEm)} · {t.recebimento?.forma}</span></Pessoa></td>
      <td className={cn(TD, SO_LARGO, 'text-muted-foreground')}>{descricaoDoTitulo(t, contratosById)}</td>
      <td className={cn(TD, SO_LARGO)}>
        {t.recebimento?.forma}
        {!ehFit(t) && <CodigosDoCartao r={t.recebimento} />}
      </td>
      <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold text-tranquilo-texto')}>{comSinal && '+ '}{brl(totalRecebidoCentavos(t.recebimento))}</td>
      <td className={cn(TD, SO_LARGO, 'text-right text-muted-foreground tabular-nums')}>
        {taxaRegistrada(t.recebimento) ? brl(t.recebimento.taxaCentavos) : <span data-slot="sem-taxa" className="text-[13px]">sem taxa registrada</span>}
      </td>
      <td className={cn(TD, SO_LARGO, 'text-muted-foreground')}>{t.recebimento?.porNome || '—'}</td>
    </tr>
  );
}

function LinhaDaSaida({ conta }) {
  const parcela = rotuloDaParcela(conta);
  return (
    <tr data-slot="saida" className={LINHA_DA_TABELA}>
      <td className={cn(TD, SO_LARGO, 'text-muted-foreground tabular-nums')}>{hora(conta.pagamento.registradoEm)}</td>
      <td className={cn(TD, 'text-[15px] font-semibold')}>{conta.fornecedorNome || conta.descricao}<span className={cn(NO_CELULAR, NOTA, 'font-normal')}>{hora(conta.pagamento.registradoEm)} · {conta.pagamento.forma}</span></td>
      <td className={cn(TD, SO_LARGO, 'text-muted-foreground')}>{[conta.fornecedorNome ? conta.descricao : 'Conta paga', parcela && `parcela ${parcela}`].filter(Boolean).join(' · ')}</td>
      <td className={cn(TD, SO_LARGO)}>{conta.pagamento.forma}</td>
      <td className={cn(TD, DINHEIRO, 'text-[15px] font-semibold')}>− {brl(saiuDaConta(conta))}</td>
      <td className={cn(TD, SO_LARGO, 'text-right text-muted-foreground')}>—</td>
      <td className={cn(TD, SO_LARGO, 'text-muted-foreground')}>{conta.pagamento.porNome || '—'}</td>
    </tr>
  );
}

// `saidas` é { resumo, erro } para quem vê o Contas a pagar; `porque` diz por que
// não há saldo, quando a pessoa não está vendo todos os recebimentos.
export function CaixaAba({ caixa, erro = false, dia, hoje, onDia, leadsById, contratosById, saidas = null, porque = '' }) {
  const ehHoje = dia >= hoje;
  const movimentos = caixa ? movimentosDoDia(caixa, saidas?.resumo || { contas: [] }) : [];
  return (
    <div>
      {/* aria-disabled na seta, e não disabled: o foco não cai no body quando ela trava. */}
      <Passador
        rotulo="Dia"
        texto={`${ddmmaaaa(dia)}${ehHoje ? ' · hoje' : ''}`}
        antes={{ nome: 'Dia anterior', vai: () => onDia(somarDias(dia, -1)) }}
        depois={{ nome: 'Próximo dia', vai: ehHoje ? null : () => onDia(somarDias(dia, 1)) }}
      />
      <div className={cn('mt-4 grid gap-2.5', saidas && '@3xl:grid-cols-3')}>
        <CaixaResumo caixa={caixa} erro={erro} titulo={saidas ? 'Entradas' : 'Caixa do dia'} />
        {saidas && <SaidasResumo saidas={saidas.resumo} erro={saidas.erro} />}
        {saidas && <SaldoResumo caixa={caixa} saidas={saidas.resumo} porque={porque} erro={erro || saidas.erro} />}
      </div>
      {movimentos.length > 0 && (
        <section className="mt-9">
          <h3 className={TITULO}>{saidas ? 'Entradas e saídas' : 'Recebimentos'}</h3>
          <p className={NOTA}>Do mais novo para o mais antigo.</p>
          <div className="mt-2">
            <Tabela legenda={`${saidas ? 'Entradas e saídas' : 'Recebimentos'} de ${ddmmaaaa(dia)}`} minimo="@3xl:min-w-[820px]">
              <thead>
                <tr>
                  <th scope="col" className={cn(TH, SO_LARGO)}>Hora</th>
                  <th scope="col" className={TH}>{saidas ? 'Quem' : 'Cliente'}</th>
                  <th scope="col" className={cn(TH, SO_LARGO)}>{saidas ? 'O quê' : 'Parcela'}</th>
                  <th scope="col" className={cn(TH, SO_LARGO)}>Forma</th>
                  <th scope="col" className={cn(TH, 'text-right')}>Valor</th>
                  <th scope="col" className={cn(TH, SO_LARGO, 'text-right')}>Taxa</th>
                  <th scope="col" className={cn(TH, SO_LARGO)}>{saidas ? 'Registrou' : 'Recebeu'}</th>
                </tr>
              </thead>
              <tbody>
                {movimentos.map((m) => (m.conta
                  ? <LinhaDaSaida key={m.id} conta={m.conta} />
                  : <LinhaDoRecebimento key={m.id} t={m.titulo} lead={leadsById.get(m.titulo.leadId)} contratosById={contratosById} comSinal={Boolean(saidas)} />))}
              </tbody>
            </Tabela>
          </div>
        </section>
      )}
    </div>
  );
}
