// O cartão "Cobrança automática" da aba Financeiro da ficha (STRONIX Pay,
// plano com recorrência): a situação do cartão do aluno, a próxima cobrança, o
// caminho da recusa e as ações. As contas moram em src/lib/pay/recorrencia.js,
// e tudo o que grava passa pelo servidor.
import { useRef, useState } from 'react';
import { AlertTriangle, CalendarX2, CreditCard, MoreHorizontal, RefreshCw, Undo2 } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { fmtBRL } from '../../../lib/format.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { ACTIONS, can } from '../../../lib/acesso.js';
import { getSafeDateOrNull } from '../../../lib/dates.js';
import { hojeEmBrasilia } from '../../../lib/financeiro/titulos.js';
import { payLigado } from '../../../lib/pay/link.js';
import { chamarPay } from '../../../lib/pay/chamarPay.js';
import {
  REC_STATUS, andamento, cartaoAVencer, cartaoTexto, cartaoVencido, ehContratoRecorrente, fimDoPlanoTexto, parcelaDaVez,
  passosDaRecusa, proximaCobranca, renovaDoContrato, situacaoDaRecorrencia,
} from '../../../lib/pay/recorrencia.js';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../ui/dropdown-menu.jsx';
import { CartaoDoAlunoModal } from '../../../modals/CartaoDoAlunoModal.jsx';
import { FimDaRecorrenciaModal } from '../../../modals/FimDaRecorrenciaModal.jsx';
import { BOTAO_CHEIO, BOTAO_CONTORNO, CARTAO } from '../../../views/financeiro/estilos.js';

const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const TOM = {
  verde: { icone: 'bg-brand-50 text-brand-700 dark:bg-brand-600/20 dark:text-[#9FBCFF]', borda: '' },
  cinza: { icone: 'bg-muted text-muted-foreground', borda: '' },
  ambar: { icone: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', borda: 'border-amber-300 dark:border-amber-500/40' },
  vermelho: { icone: 'bg-rose-100 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300', borda: 'border-rose-300 dark:border-rose-500/40' },
};

const Dado = ({ rotulo, valor }) => (
  <div className="min-w-0">
    <dt className="text-[12.5px] text-muted-foreground">{rotulo}</dt>
    <dd className="num mt-0.5 text-[14.5px] font-semibold">{valor}</dd>
  </div>
);

// Os contratos que ganham o cartão: os de recorrência que valem, com o Pay
// ligado ou com a cobrança já em andamento.
// eslint-disable-next-line react-refresh/only-export-components
export const contratosNoCartao = (contratos, appUser) => (contratos || []).filter((c) => ehContratoRecorrente(c)
  && c.status !== 'cancelado' && c.recorrencia?.status !== REC_STATUS.ENCERRADA && (c.recorrencia || payLigado(appUser)));

export function CobrancaAutomatica({ contrato, titulos, hoje, lead, appUser, comAcoes }) {
  const toast = useToast();
  const [janela, setJanela] = useState(null); // 'cartao' ou o tipo do FimDaRecorrenciaModal
  const [cobrando, setCobrando] = useState(false);
  const depois = useRef(null);
  const caixa = useRef(null);
  const rec = contrato.recorrencia || {};
  const s = situacaoDaRecorrencia({ contrato, titulos, hoje });
  const fim = getSafeDateOrNull(contrato.endsAt);
  const fimDia = fim ? hojeEmBrasilia(fim) : null;
  const vencendo = cartaoAVencer(rec.cartao, hoje);
  const parado = rec.status === REC_STATUS.RECUSADA || rec.status === REC_STATUS.BLOQUEADA;
  const pedeCartao = !rec.cartaoId || parado || vencendo || cartaoVencido(rec.cartao, hoje);
  const prox = proximaCobranca({ contrato, titulos, hoje });
  const { pagas, total } = andamento(contrato.id, titulos);
  const passos = passosDaRecusa(rec);
  const tom = TOM[vencendo && s.tom === 'verde' ? 'ambar' : s.tom];

  const recebe = comAcoes && can(appUser, ACTIONS.FIN_RECEBER) && payLigado(appUser);
  const podeCobrar = recebe && rec.cartaoId && contrato.status !== 'trancado' && Boolean(parcelaDaVez(contrato.id, titulos, hoje));
  const mudaFim = comAcoes && can(appUser, ACTIONS.CONTRATO_CANCELAR);
  const titulo = s.tom === 'verde' ? 'Cobrança automática ligada' : s.titulo;
  let texto = s.texto;
  if (s.tom === 'verde') {
    texto = `${prox ? `Todo dia ${prox.dia.slice(8, 10)}, no ` : ''}${cartaoTexto(rec.cartao)}${rec.cartao?.titular ? `, em nome de ${rec.cartao.titular}` : ''}.`;
    if (vencendo) texto += ' O cartão vence este mês ou no próximo.';
    if (rec.semRenovacao) texto += ' O plano saiu de venda, então não renova sozinho.';
  }

  const fechar = () => {
    setJanela(null);
    setTimeout(() => caixa.current?.focus(), 0);
  };
  const cobrar = async () => {
    if (cobrando) return;
    setCobrando(true);
    try {
      const { resultado } = await chamarPay('pay-rec-cobrar', { contratoId: contrato.id });
      if (resultado === 'recusado') toast.warning('O banco recusou de novo.');
      else if (resultado === 'esperando') toast.info('A Stripe ainda não respondeu. A parcela muda sozinha quando o pagamento entrar.');
      else toast.success('Cobrança aprovada. A parcela está paga.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setCobrando(false);
    }
  };

  const itens = mudaFim ? [
    rec.saida
      ? { id: 'desfazer', Icone: Undo2, nome: 'Desfazer o aviso prévio' }
      : renovaDoContrato(contrato)
        ? { id: 'naoRenovar', Icone: CalendarX2, nome: 'Não renovar' }
        : { id: 'renovar', Icone: RefreshCw, nome: 'Renovar sozinho' },
    ...(rec.saida ? [] : [{ id: 'sair', Icone: AlertTriangle, nome: 'Aviso prévio de 30 dias' }]),
  ] : [];

  return (
    <section ref={caixa} tabIndex={-1} aria-label={`Cobrança automática do ${contrato.planName || 'contrato'}`} data-slot="cobranca-automatica" className={cn(CARTAO, '@container overflow-hidden outline-none', tom.borda)}>
      <div className="flex flex-wrap items-center gap-3.5 px-5 py-4">
        <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', tom.icone)}>
          {parado || s.tom === 'vermelho' ? <AlertTriangle size={20} aria-hidden="true" /> : <CreditCard size={20} aria-hidden="true" />}
        </span>
        <div className="min-w-[200px] flex-1">
          <h3 className="font-display text-[16px] font-bold leading-tight">{titulo}</h3>
          <p role="status" className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{texto}</p>
        </div>
        {recebe && (
          <button type="button" onClick={() => setJanela('cartao')} className={pedeCartao ? BOTAO_CHEIO : BOTAO_CONTORNO}>
            {!rec.cartaoId ? 'Cadastrar cartão' : parado ? 'Mandar o link' : 'Trocar cartão'}
          </button>
        )}
        {podeCobrar && (
          <button type="button" aria-disabled={cobrando || undefined} onClick={cobrar} className={BOTAO_CONTORNO}>
            {cobrando ? 'Cobrando…' : parado ? 'Tentar agora' : 'Cobrar agora'}
          </button>
        )}
        {itens.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger aria-label="Mais ações da cobrança automática" className="grid size-9 place-items-center rounded-lg border border-border text-muted-foreground transition hover:bg-muted hover:text-foreground outline-none focus-visible:anel-foco data-[state=open]:bg-muted">
              <MoreHorizontal size={16} aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              className="w-60 rounded-xl"
              onCloseAutoFocus={() => {
                const proxima = depois.current;
                depois.current = null;
                if (proxima) setTimeout(() => setJanela(proxima), 0);
              }}
            >
              {itens.map(({ id, Icone, nome }) => (
                <DropdownMenuItem key={id} onSelect={() => { depois.current = id; }} className="cursor-pointer">
                  <Icone className="size-4" aria-hidden="true" /> {nome}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {passos.length > 0 ? (
        <ol className="grid grid-cols-1 border-t border-border @lg:auto-cols-fr @lg:grid-flow-col">
          {passos.map((p, i) => (
            <li key={p.dia} className={cn('px-5 py-3', i > 0 && 'border-t border-border @lg:border-t-0 @lg:border-l', p.estado === 'proximo' && 'bg-amber-50 dark:bg-amber-500/10')}>
              <p className="num text-[14.5px] font-semibold">{p.dia}</p>
              <p className={cn('text-[12.5px]', p.estado === 'feito' ? 'font-medium text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{p.texto}</p>
            </li>
          ))}
        </ol>
      ) : (
        <dl className="grid grid-cols-2 gap-4 border-t border-border px-5 py-3.5 @lg:grid-cols-4">
          <Dado rotulo="Próxima cobrança" valor={prox && rec.cartaoId && !parado ? `${ddmm(prox.dia)}, ${fmtBRL(prox.valorCentavos / 100)}` : '—'} />
          <Dado rotulo="Pagas" valor={`${pagas} de ${total}`} />
          <Dado rotulo="Cartão vale até" valor={rec.cartao?.venceEm ? `${rec.cartao.venceEm.slice(5)}/${rec.cartao.venceEm.slice(0, 4)}` : '—'} />
          <Dado rotulo="No fim do plano" valor={fimDoPlanoTexto(contrato, fimDia)} />
        </dl>
      )}
      {janela === 'cartao' && (
        <CartaoDoAlunoModal lead={lead} appUser={appUser} contratoId={contrato.id} titulos={titulos.filter((t) => t.contratoId === contrato.id)} plano={contrato.planName || ''} onClose={fechar} />
      )}
      {janela && janela !== 'cartao' && (
        <FimDaRecorrenciaModal tipo={janela} lead={lead} contrato={contrato} titulos={titulos} hoje={hoje} fimDia={fimDia} onClose={fechar} />
      )}
    </section>
  );
}
