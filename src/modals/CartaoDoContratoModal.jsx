// A janela "Cartão" do Mais ações da ficha (STRONIX Pay, plano com
// recorrência; Johnny, 24/12/2026: o bloco na aba Financeiro "ocupa muito
// espaço"): a situação do cartão, a próxima cobrança, as últimas e o fim do
// plano. O cartão se cadastra e se troca pela CartaoDoAlunoModal, e o
// encerramento fica na janela de cancelar o contrato. As contas moram em
// src/lib/pay/recorrencia.js, e tudo o que grava passa pelo servidor.
import { useState } from 'react';
import { Check, CreditCard, X } from 'lucide-react';
import { cn } from '../lib/utils.js';
import { fmtBRL } from '../lib/format.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { PopupButton, PopupNote, PopupShell } from '../components/dailygoal/popup/PopupShell.jsx';
import { ACTIONS, can } from '../lib/acesso.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { payLigado } from '../lib/pay/link.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import {
  REC_STATUS, andamento, cartaoTexto, fimDoPlanoTexto, parcelaDaVez, passosDaRecusa, proximaCobranca, renovaDoContrato, seloDoCartao,
  situacaoDaRecorrencia, ultimasCobrancas,
} from '../lib/pay/recorrencia.js';
import { CartaoDoAlunoModal } from './CartaoDoAlunoModal.jsx';
import { FimDaRecorrenciaModal } from './FimDaRecorrenciaModal.jsx';

const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const valorTexto = (centavos) => fmtBRL(centavos / 100);
const SELO = {
  verde: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  ambar: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  vermelho: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
  cinza: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300',
};

// `titulos` null é a leitura das parcelas ainda chegando.
export function CartaoDoContratoModal({ contrato, titulos, titulosErro = false, lead, appUser, comAcoes, onClose }) {
  const toast = useToast();
  const [janela, setJanela] = useState(null); // 'cartao' ou o tipo do FimDaRecorrenciaModal
  const [cobrando, setCobrando] = useState(false);
  const [hoje] = useState(() => hojeEmBrasilia());
  const rec = contrato.recorrencia || {};
  const lidas = titulos || [];
  const fim = getSafeDateOrNull(contrato.endsAt);
  const fimDia = fim ? hojeEmBrasilia(fim) : null;
  const selo = seloDoCartao(contrato, hoje);
  const situacao = situacaoDaRecorrencia({ contrato, titulos: lidas, hoje });
  const parado = rec.status === REC_STATUS.RECUSADA || rec.status === REC_STATUS.BLOQUEADA;
  const prox = proximaCobranca({ contrato, titulos: lidas, hoje });
  const { pagas, total } = andamento(contrato.id, lidas);
  const ultima = passosDaRecusa(rec).find((p) => p.texto === 'Última tentativa');
  const cobrancas = ultimasCobrancas({ contrato, titulos: lidas });

  const recebe = comAcoes && can(appUser, ACTIONS.FIN_RECEBER) && payLigado(appUser);
  const podeCobrar = recebe && rec.cartaoId && contrato.status !== 'trancado' && Boolean(parcelaDaVez(contrato.id, lidas, hoje));
  const mudaFim = comAcoes && can(appUser, ACTIONS.CONTRATO_CANCELAR) && !rec.saida;

  const voltar = () => setJanela(null);
  if (janela === 'cartao') {
    return <CartaoDoAlunoModal lead={lead} appUser={appUser} contratoId={contrato.id} titulos={lidas.filter((t) => t.contratoId === contrato.id)} plano={contrato.planName || ''} onClose={voltar} />;
  }
  if (janela) return <FimDaRecorrenciaModal tipo={janela} lead={lead} contrato={contrato} fimDia={fimDia} onClose={voltar} />;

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

  const vale = rec.cartao?.venceEm ? `vale até ${rec.cartao.venceEm.slice(5)}/${rec.cartao.venceEm.slice(0, 4)}` : '';
  const sub = rec.cartaoId
    ? [rec.cartao?.titular, vale].filter(Boolean).join(', ')
    : rec.linkAte ? (rec.linkAte < hoje ? `O link venceu em ${ddmm(rec.linkAte)}` : `Link enviado, vale até ${ddmm(rec.linkAte)}`) : 'O aluno ainda não cadastrou';
  const dados = [
    prox && rec.status !== REC_STATUS.BLOQUEADA && [
      !rec.cartaoId ? 'Primeira cobrança' : parado ? 'Próxima tentativa' : 'Próxima cobrança',
      `${rec.cartaoId ? ddmm(prox.dia) : 'Ao cadastrar'}, ${valorTexto(prox.valorCentavos)}`,
    ],
    ultima && ['Última tentativa', ultima.dia],
    ['Parcelas pagas', `${pagas} de ${total}`],
    ['No fim do plano', fimDoPlanoTexto(contrato, fimDia), mudaFim ? (renovaDoContrato(contrato) ? 'naoRenovar' : 'renovar') : null],
  ].filter(Boolean);
  const aviso = rec.status === REC_STATUS.BLOQUEADA || contrato.status === 'trancado' ? situacao.texto
    : rec.semRenovacao ? 'O plano saiu de venda, então não renova sozinho.' : '';

  return (
    <PopupShell
      title="Cartão"
      lead={lead}
      context={contrato.planName || null}
      busy={cobrando}
      onClose={onClose}
      actions={recebe ? (
        <>
          {podeCobrar && <PopupButton kind="ghost" onClick={cobrar} disabled={cobrando}>{cobrando ? 'Cobrando…' : parado ? 'Tentar agora' : 'Cobrar agora'}</PopupButton>}
          <PopupButton data-autofocus="" onClick={() => setJanela('cartao')} disabled={cobrando}>{rec.cartaoId ? 'Trocar cartão' : 'Cadastrar cartão'}</PopupButton>
        </>
      ) : <PopupButton kind="ghost" onClick={onClose}>Fechar</PopupButton>}
    >
      <div className="flex items-center gap-3">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', SELO[selo.tom])}><CreditCard size={19} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="num text-[15px] font-semibold leading-tight">{rec.cartaoId ? cartaoTexto(rec.cartao) : 'Nenhum cartão'}</p>
          {sub && <p className="num mt-0.5 text-[12.5px] text-muted-foreground">{sub}</p>}
        </div>
        <span role="status" className={cn('inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12.5px] font-semibold', SELO[selo.tom])}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />{selo.texto}
        </span>
      </div>
      {aviso && <PopupNote>{aviso}</PopupNote>}
      {titulos ? (
        <dl className="divide-y divide-border rounded-[14px] border border-border">
          {dados.map(([rotulo, valor, muda]) => (
            <div key={rotulo} className="flex items-baseline justify-between gap-3 px-3.5 py-2.5 text-[13.5px]">
              <dt className="text-muted-foreground">{rotulo}</dt>
              <dd className="num text-right font-semibold">
                {valor}
                {muda && <button type="button" aria-label="Mudar o que acontece no fim do plano" onClick={() => setJanela(muda)} className="ml-2.5 rounded-md text-brand-700 outline-none hover:underline focus-visible:anel-foco dark:text-[#9FBCFF]">Mudar</button>}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-[13.5px] text-muted-foreground">{titulosErro ? 'Não deu para ler as parcelas. Recarregue a página.' : 'Lendo as parcelas…'}</p>
      )}
      {cobrancas.length > 0 && (
        <div>
          <h3 className="mb-1 text-[13px] font-semibold">Últimas cobranças</h3>
          <ul>
            {cobrancas.map((c) => (
              <li key={c.id} className="flex items-center gap-2.5 py-1.5 text-[13.5px]">
                <span className={cn('grid size-5 shrink-0 place-items-center rounded-full', SELO[c.ok ? 'verde' : 'vermelho'])}>
                  {c.ok ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : <X size={12} strokeWidth={3} aria-hidden="true" />}
                </span>
                <span className="num w-11 shrink-0 text-muted-foreground">{ddmm(c.dia)}</span>
                <span className="min-w-0 flex-1">{c.texto}</span>
                <span className="num font-semibold">{valorTexto(c.valorCentavos)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PopupShell>
  );
}
