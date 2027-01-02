// A janela "Cartão" do Mais ações da ficha (STRONIX Pay, plano com
// recorrência; Johnny, 24/12/2026: o bloco na aba Financeiro "ocupa muito
// espaço"): a situação do cartão, a próxima cobrança, as últimas e o fim do
// plano. O cartão se cadastra e se troca pela CartaoDoAlunoModal, e o
// encerramento fica na janela de cancelar o contrato. As contas moram em
// src/lib/pay/recorrencia.js, e tudo o que grava passa pelo servidor.
import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { BandeiraMarca } from '../components/financeiro/MarcasDePagamento.jsx';
import { cn } from '../lib/utils.js';
import { fmtBRL } from '../lib/format.js';
import { useToast } from '../contexts/ToastContext.jsx';
import { ACTIONS, can } from '../lib/acesso.js';
import { getSafeDateOrNull } from '../lib/dates.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { payLigado } from '../lib/pay/link.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import {
  REC_STATUS, andamento, fimDoPlanoTexto, parcelaDaVez, passosDaRecusa, proximaCobranca, renovaDoContrato, seloDoCartao,
  situacaoDaRecorrencia, ultimasCobrancas,
} from '../lib/pay/recorrencia.js';
import { Aviso, Chave, Grupo, JanelaDaFicha, Linha } from '../views/ficha/JanelaDaFicha.jsx';
import { CartaoDoAlunoModal } from './CartaoDoAlunoModal.jsx';
import { FimDaRecorrenciaModal } from './FimDaRecorrenciaModal.jsx';

const ddmm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const valorTexto = (centavos) => fmtBRL(centavos / 100);
// O tom da situação (seloDoCartao) no assunto do tema da Gestão.
const ASSUNTO = { verde: 'tranquilo', ambar: 'atencao', vermelho: 'grave', cinza: 'neutro' };
const TEXTO = { verde: 'text-tranquilo-texto', ambar: 'text-atencao-texto', vermelho: 'text-grave-texto', cinza: 'text-muted-foreground' };

// O cartão como o aluno o vê: bandeira, final, nome e validade. Sem cartão, o
// espaço dele, vazio.
const CartaoDesenhado = ({ cartao, sub }) => (
  <div className="flex flex-col items-center gap-3 py-1">
    {cartao ? (
      <div data-slot="cartao-banco" className="flex aspect-[1.586] w-[232px] max-w-full flex-col justify-between rounded-[18px] p-4 text-white">
        <span className="flex items-start justify-between text-[14px] font-semibold">
          <span>{cartao.bandeira || 'Cartão'}</span>
          <BandeiraMarca bandeira={cartao.bandeira || 'Outra'} />
        </span>
        <span>
          <span className="block text-[17px] tracking-[.12em] tabular-nums"><span aria-hidden="true">•••• </span><span className="sr-only">final </span>{cartao.final}</span>
          <span className="mt-1 flex justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate">{cartao.titular}</span>
            {cartao.venceEm && <span className="shrink-0 tabular-nums"><span className="sr-only">vale até </span>{cartao.venceEm.slice(5)}/{cartao.venceEm.slice(2, 4)}</span>}
          </span>
        </span>
      </div>
    ) : (
      <div className="grid aspect-[1.586] w-[232px] max-w-full place-items-center rounded-[18px] border border-dashed border-border bg-muted">
        <CreditCard aria-hidden="true" className="size-8 text-muted-foreground" strokeWidth={1.6} />
      </div>
    )}
    {sub && <p className="text-center text-[14px] text-muted-foreground tabular-nums">{sub}</p>}
  </div>
);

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

  const sub = rec.cartaoId ? null
    : rec.linkAte ? (rec.linkAte < hoje ? `O link venceu em ${ddmm(rec.linkAte)}` : `Link enviado, vale até ${ddmm(rec.linkAte)}`) : 'O aluno ainda não cadastrou';
  const dados = [
    prox && rec.status !== REC_STATUS.BLOQUEADA && [
      !rec.cartaoId ? 'Primeira cobrança' : parado ? 'Próxima tentativa' : 'Próxima cobrança',
      `${rec.cartaoId ? ddmm(prox.dia) : 'Ao cadastrar'}, ${valorTexto(prox.valorCentavos)}`,
    ],
    ultima && ['Última tentativa', ultima.dia],
    ['Já cobradas', `${pagas} de ${total}`],
  ].filter(Boolean);
  const aviso = rec.status === REC_STATUS.BLOQUEADA || contrato.status === 'trancado' ? situacao.texto
    : rec.semRenovacao ? 'O plano saiu de venda, então não renova sozinho.' : '';

  const renova = renovaDoContrato(contrato);
  const fimTexto = fimDoPlanoTexto(contrato, fimDia);

  return (
    <JanelaDaFicha
      titulo="Cartão do plano"
      sub={[lead?.name, contrato.planName].filter(Boolean).join(', ')}
      assunto={ASSUNTO[selo.tom]}
      Icone={CreditCard}
      botao={recebe ? (rec.cartaoId ? 'Trocar o cartão' : 'Cadastrar o cartão') : null}
      segundo={podeCobrar ? { texto: parado ? 'Tentar agora' : 'Cobrar agora', onClick: cobrar } : null}
      salvando={cobrando}
      salvandoTexto="Cobrando…"
      voltar="Fechar"
      onConfirmar={() => setJanela('cartao')}
      onFechar={onClose}
    >
      <CartaoDesenhado cartao={rec.cartaoId ? rec.cartao || {} : null} sub={sub} />
      {aviso && <Aviso assunto={ASSUNTO[selo.tom]}>{aviso}</Aviso>}
      <Grupo>
        <Linha nome="Situação"><span role="status" className={cn('font-semibold', TEXTO[selo.tom])}>{selo.texto}</span></Linha>
        {titulos ? (
          <>
            {dados.map(([rotulo, valor]) => <Linha key={rotulo} nome={rotulo}><span className="font-semibold tabular-nums">{valor}</span></Linha>)}
            {mudaFim
              ? <Chave nome="Renovar quando acabar" nota={fimTexto} ligada={renova} onMudar={() => setJanela(renova ? 'naoRenovar' : 'renovar')} />
              : <Linha nome="No fim do plano"><span className="font-semibold tabular-nums">{fimTexto}</span></Linha>}
          </>
        ) : (
          <p className="px-4 py-3.5 text-[14px] text-muted-foreground">{titulosErro ? 'Não deu para ler as parcelas. Recarregue a página.' : 'Lendo as parcelas…'}</p>
        )}
      </Grupo>
      {cobrancas.length > 0 && (
        <Grupo titulo="Últimas cobranças">
          {cobrancas.map((c) => (
            <Linha key={c.id} nome={<span className="tabular-nums">{ddmm(c.dia)}</span>} nota={<span className={c.ok ? 'text-tranquilo-texto' : 'text-grave-texto'}>{c.texto}</span>}>
              <span className="font-semibold tabular-nums">{valorTexto(c.valorCentavos)}</span>
            </Linha>
          ))}
        </Grupo>
      )}
    </JanelaDaFicha>
  );
}
