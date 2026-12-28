// As janelas de uma conta: marcar como paga (uma ou várias de uma vez), confirmar
// o valor que era estimado, cancelar e desfazer o pagamento. O sistema só
// registra: ninguém paga por aqui.
import { useState } from 'react';
import { Ban, Receipt, Undo2 } from 'lucide-react';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { lerReais, maskReais } from '../../../lib/financeiro/recebimento.js';
import { brl, ddmmaaaa, plural } from '../../../lib/financeiro/telaFinanceiro.js';
import { FORMAS_DE_PAGAR, LIMITES_DA_CONTA, emReais, problemaDoPagamento, rascunhoDaConta, rotuloDaParcela, somaDasContas, textoDaDiferenca } from '../../../lib/contasPagar/contas.js';
import { cancelarContas, desfazerPagamento, editarConta, pagarContas } from '../../../lib/contasPagar/contasWrites.js';
import { problemaDeAnexar } from '../../../lib/contasPagar/anexos.js';
import { anexarOuAvisar } from '../../../lib/contasPagar/anexosWrites.js';
import { CampoDaJanela, DiaDaJanela, NumeroGrande, Pilulas } from '../../ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Linha, Marcar } from '../../ficha/JanelaDaFicha.jsx';
import { CampoDoArquivo } from './Anexos.jsx';
import { useGravar } from './useGravar.js';

const contextoDa = (c) => [c.descricao, `vence em ${ddmmaaaa(c.vencimento)}`, rotuloDaParcela(c) && `parcela ${rotuloDaParcela(c)}`, `${c.valorEstimado ? 'cerca de ' : ''}${brl(c.valorCentavos)}`].filter(Boolean).join(' · ');
const Recado = ({ children }) => <p className="px-1 text-[14px] leading-5 text-muted-foreground">{children}</p>;

export function PagarContaModal({ db, appUser, contas, hoje, onPagas, onClose }) {
  const toast = useToast();
  const uma = contas.length === 1 ? contas[0] : null;
  const [valor, setValor] = useState(uma && !uma.valorEstimado ? emReais(uma.valorCentavos) : '');
  const [forma, setForma] = useState('');
  const [data, setData] = useState(hoje);
  const [arquivo, setArquivo] = useState(null);
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const total = uma ? lerReais(valor) || 0 : somaDasContas(contas);
  const problema = problemaDoPagamento({ contas, pagoCentavos: total, forma, data, hoje });
  const diferenca = uma ? textoDaDiferenca(uma.valorCentavos, total, uma.valorEstimado) : '';
  const confirmar = () => gravar(async () => {
    await pagarContas({ db, appUser, contas, pagoCentavos: total, forma, data, hoje });
    // O pagamento já está gravado: o comprovante que não subiu só avisa.
    if (arquivo) await anexarOuAvisar({ db, appUser, conta: uma, arquivo, tipo: 'comprovante', toast, aviso: 'O pagamento foi registrado, mas o comprovante não subiu. Abra a conta e anexe de novo.' });
    onPagas?.(contas);
    toast.success(uma ? 'Conta marcada como paga.' : `${contas.length} contas marcadas como pagas.`);
  });
  return (
    <JanelaDaFicha
      titulo={uma ? 'Marcar como paga' : `Marcar ${contas.length} contas como pagas`}
      sub={uma ? contextoDa(uma) : 'Cada uma fica paga pelo valor dela.'}
      assunto="tranquilo"
      Icone={Receipt}
      botao={`Confirmar ${brl(total)}`}
      falta={problema}
      nota="Aqui você só registra. O pagamento é feito no seu banco."
      salvando={busy}
      salvandoTexto="Gravando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      {uma ? (
        <div data-falta={total ? undefined : ''}>
          <NumeroGrande nome="Valor pago" visivel valor={valor} onMudar={(v) => { limparErro(); setValor(maskReais(v)); }} />
          <p aria-live="polite" className="min-h-5 text-center text-[14px] leading-5 text-muted-foreground">{diferenca}</p>
        </div>
      ) : <Grupo className="max-h-52 overflow-y-auto">{contas.map((c) => <Linha key={c.id} nome={c.descricao}>{brl(c.valorCentavos)}</Linha>)}</Grupo>}
      <section data-falta={forma ? undefined : ''}>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Como foi pago?</h4>
        <Pilulas nome="Como foi pago?" itens={FORMAS_DE_PAGAR} valor={forma} onMudar={(v) => { limparErro(); setForma(v); }} />
      </section>
      <Grupo>
        <Linha nome="Dia do pagamento"><DiaDaJanela nome="Dia do pagamento" valor={data} onMudar={(v) => { limparErro(); setData(v); }} hoje={hoje} max={hoje} /></Linha>
      </Grupo>
      {uma && !problemaDeAnexar(uma) && <CampoDoArquivo rotulo="Comprovante (opcional)" arquivo={arquivo} onChange={setArquivo} />}
    </JanelaDaFicha>
  );
}

// A conta que muda todo mês nasce com um valor aproximado. Quando ela chega,
// aqui entra o valor certo, e ela passa a poder ser paga junto com as outras.
export function ConfirmarValorModal({ db, appUser, conta, onClose }) {
  const toast = useToast();
  const [valor, setValor] = useState('');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const confirmar = () => gravar(async () => {
    await editarConta({ db, appUser, conta, rascunho: { ...rascunhoDaConta(conta), valor, estimado: false } });
    toast.success('Valor confirmado.');
  });
  return (
    <JanelaDaFicha
      titulo="Confirmar o valor"
      sub={contextoDa(conta)}
      assunto="ciano"
      Icone={Receipt}
      botao="Confirmar"
      falta={lerReais(valor) ? '' : 'Digite o valor da conta que chegou.'}
      salvando={busy}
      salvandoTexto="Gravando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <div data-falta="">
        <NumeroGrande nome="Valor da conta" visivel valor={valor} onMudar={(v) => { limparErro(); setValor(maskReais(v)); }} />
        <p className="text-center text-[14px] text-muted-foreground">A estimativa era {brl(conta.valorCentavos)}.</p>
      </div>
    </JanelaDaFicha>
  );
}

const Motivo = ({ valor, onChange, exemplo }) => (
  <div data-falta={valor.trim() ? undefined : ''}>
    <CampoDaJanela nome="Motivo" data-campo="motivo" value={valor} maxLength={LIMITES_DA_CONTA.motivo} placeholder={exemplo} onChange={(e) => onChange(e.target.value)} />
  </div>
);

export function CancelarContaModal({ db, appUser, conta, proximas, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const [todas, setTodas] = useState(false);
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const confirmar = () => gravar(async () => {
    const n = await cancelarContas({ db, appUser, conta, proximas: todas ? proximas : [], motivo });
    toast.success(n > 1 ? `${n} parcelas canceladas.` : 'Conta cancelada.');
  });
  const escolher = (v) => { limparErro(); setTodas(v); };
  return (
    <JanelaDaFicha
      titulo="Cancelar conta"
      sub={contextoDa(conta)}
      assunto="grave"
      Icone={Ban}
      botao={todas ? `Cancelar ${proximas.length + 1} parcelas` : 'Cancelar conta'}
      falta={motivo.trim() ? '' : 'Diga o motivo.'}
      salvando={busy}
      salvandoTexto="Cancelando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      {proximas.length > 0 && (
        <section>
          <h4 className="px-1 pb-1.5 text-[14px] font-semibold">O que cancelar?</h4>
          <div role="group" aria-label="O que cancelar?" className="grid gap-2">
            <Marcar nome="Só esta parcela" valor={brl(conta.valorCentavos)} ligada={!todas} onClick={() => escolher(false)} />
            <Marcar nome={`Esta e ${plural(proximas.length, 'próxima', 'próximas')}`} valor={brl(somaDasContas([conta, ...proximas]))} ligada={todas} onClick={() => escolher(true)} />
          </div>
        </section>
      )}
      <Motivo valor={motivo} onChange={(v) => { limparErro(); setMotivo(v); }} exemplo="Lançada em dobro" />
      <Recado>A conta sai dos totais, mas não se apaga: ela aparece no filtro Canceladas.{conta.recorrenciaId ? ' Os outros meses continuam.' : ''}</Recado>
    </JanelaDaFicha>
  );
}

export function DesfazerPagamentoModal({ db, appUser, conta, onClose }) {
  const toast = useToast();
  const [motivo, setMotivo] = useState('');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const confirmar = () => gravar(async () => {
    await desfazerPagamento({ db, appUser, conta, motivo });
    toast.success('Pagamento desfeito. A conta voltou para em aberto.');
  });
  return (
    <JanelaDaFicha
      titulo="Desfazer pagamento"
      sub={`${conta.descricao} · paga em ${ddmmaaaa(conta.pagamento?.data)} · ${brl(conta.pagamento?.valorCentavos)}`}
      assunto="atencao"
      Icone={Undo2}
      botao="Desfazer pagamento"
      falta={motivo.trim() ? '' : 'Diga o motivo.'}
      salvando={busy}
      salvandoTexto="Gravando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <Motivo valor={motivo} onChange={(v) => { limparErro(); setMotivo(v); }} exemplo="Marquei a conta errada" />
      <Recado>A conta volta para em aberto. O dinheiro não volta: isso é com o banco ou com quem recebeu.</Recado>
    </JanelaDaFicha>
  );
}
