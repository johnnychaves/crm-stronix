// Corrigir o contrato, no visual da Gestão: o plano, o valor, o início e o que
// muda por causa disso (o fim, o contrato anterior e as parcelas em aberto).
// As regras são as do hooks/useCorrigirContrato.js, divididas com a janela do
// Stronilead (ContractEditModal).
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { PencilLine } from 'lucide-react';
import { useCorrigirContrato } from '../hooks/useCorrigirContrato.js';
import { Button } from '../components/gestao/button.jsx';
import { maskReais } from '../lib/financeiro/recebimento.js';
import { fmtBRL, lerValorMensal } from '../lib/format.js';
import { textoDoValorMensal } from '../lib/lancarContrato.js';
import { DISCOUNT_REASONS } from '../lib/renewal.js';
import { CampoNaLinha, DiaDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Aviso, Chave, Grupo, JanelaDaFicha, Linha, Muda, Opcao } from '../views/ficha/JanelaDaFicha.jsx';

const MOTIVOS = DISCOUNT_REASONS.map((r) => [r, r]);
const data = (d) => d.toLocaleDateString('pt-BR');
const dataDoDia = (iso) => iso.split('-').reverse().join('/');
const reais = (centavos) => fmtBRL(centavos / 100);
const mesesTexto = (n) => (Number(n) === 1 ? '1 mês' : `${Number(n) || 0} meses`);

const Parcela = ({ t, para }) => (
  <Linha nome={t.rotulo} nota={<span className="tabular-nums">{dataDoDia(t.vencimento)}</span>}>
    <span className="tabular-nums"><s className="text-muted-foreground"><span className="sr-only">era </span>{reais(t.de)}</s> {para}</span>
  </Linha>
);

export function CorrigirGestao(props) {
  const { lead, contract, onClose } = props;
  const [erro, setErro] = useState('');
  const [trocando, setTrocando] = useState(false);
  const trocarRef = useRef(null);
  const c = useCorrigirContrato({ ...props, campo: textoDoValorMensal, onErro: setErro });
  const { correcao, plan } = c;
  const codigo = String(contract?.id || lead?.currentContractId || '').slice(0, 8).toUpperCase();
  const temDesconto = Number.isFinite(c.numericValue) && c.listValue > 0 && c.listValue !== c.numericValue;
  const mexer = (fn) => (v) => { setErro(''); fn(v); };

  const escolherPlano = (id) => {
    setErro('');
    // A lista some com o clique: o foco volta para o botão que a abriu.
    flushSync(() => { c.onChangePlan(id); setTrocando(false); });
    trocarRef.current?.focus();
  };
  const tirar = (id) => {
    // O adicional que o plano não aceita some da janela ao ser tirado.
    const some = !c.planoAceito(id);
    flushSync(() => c.tirarAdicional(id));
    if (some) trocarRef.current?.focus();
  };

  return (
    <JanelaDaFicha
      titulo="Corrigir contrato"
      sub={`${lead?.name || 'Cliente'}, contrato ${codigo}`}
      assunto="azul"
      Icone={PencilLine}
      botao="Salvar correção"
      falta={c.startProblem === c.problema && c.startProblem ? 'Escolha outro início.' : c.problema || ''}
      salvando={c.submitting}
      erro={erro}
      acima
      onConfirmar={() => { setErro(''); c.confirmar(); }}
      onFechar={onClose}
    >
      <Grupo titulo="Plano" falta={!plan}>
        {trocando
          ? c.options.map((p) => (
            <Opcao key={p.id} nome={p.name} nota={`${fmtBRL(p.value)}, ${mesesTexto(p.durationMonths)}`} ligada={p.id === c.planId} onClick={() => escolherPlano(p.id)} />
          ))
          : (
            <Linha nome={plan?.name || 'Nenhum plano escolhido'} nota={plan ? mesesTexto(plan.durationMonths) : null}>
              <Button ref={trocarRef} type="button" variant="secondary" className="pointer-coarse:h-11" onClick={() => setTrocando(true)}>Trocar</Button>
            </Linha>
          )}
      </Grupo>
      <Grupo falta={!Number.isFinite(c.numericValue) || Boolean(c.startProblem)}>
        <CampoNaLinha
          nome={c.linhasAdicional.length ? 'Valor do plano' : 'Valor do contrato'}
          nota={temDesconto ? `Tabela ${fmtBRL(c.listValue)}` : null}
          valor={c.value}
          onMudar={mexer((v) => c.setValue(maskReais(v)))}
          aria-label="Valor do plano"
        />
        <Linha nome="Começou em"><DiaDaJanela id="corrigir-inicio" nome="Começou em" valor={c.startStr} hoje={c.hoje} onMudar={mexer(c.setStartStr)} /></Linha>
      </Grupo>
      {c.startProblem && <Aviso assunto="grave" titulo="O início não serve">{c.startProblem}</Aviso>}
      {c.itensAdicional.length > 0 && (
        <Grupo titulo={c.itensAdicional.length === 1 ? 'Adicional' : 'Adicionais'} falta={c.adicionalInvalido}>
          {c.itensAdicional.map((i) => {
            const mensal = i.valor == null ? null : lerValorMensal(i.valor);
            return (
              <div key={i.id}>
                <Chave
                  nome={i.nome}
                  nota={i.aviso ? <span className="text-atencao-texto">{i.aviso}</span> : `${fmtBRL(i.tabela)} por mês`}
                  ligada={i.valor != null}
                  onMudar={(v) => { setErro(''); if (v) c.incluirAdicional(i.id); else tirar(i.id); }}
                />
                {i.valor != null && (
                  <CampoNaLinha
                    nome="Valor por mês"
                    nota={mensal == null ? 'Informe o valor por mês do adicional.' : `${mesesTexto(c.meses)}, ${fmtBRL(Math.round(mensal * c.meses * 100) / 100)}`}
                    valor={i.valor}
                    onMudar={mexer((v) => c.mudarAdicional(i.id, maskReais(v)))}
                    aria-label={`Valor por mês, ${i.nome}`}
                    aria-invalid={mensal == null || undefined}
                  />
                )}
              </div>
            );
          })}
          {c.linhasAdicional.length > 0 && Number.isFinite(c.preview?.contractPatch?.value) && (
            <Linha nome="Total do contrato"><span data-slot="adicional-total" className="font-semibold tabular-nums">{fmtBRL(c.preview.contractPatch.value)}</span></Linha>
          )}
        </Grupo>
      )}
      {c.pedeMotivo && (
        <section data-falta={!c.reason || undefined}>
          <h4 className="px-1 pb-2 text-[14px] font-semibold">{c.hasDiscount ? 'Motivo do desconto' : 'Motivo do preço do adicional'}</h4>
          <Pilulas nome="Motivo" itens={MOTIVOS} valor={c.reason} onMudar={mexer(c.setReason)} />
        </section>
      )}
      {c.fimMudou && (
        <Muda nome="O contrato termina em" de={data(c.fimAtual)} para={data(c.novoFim)}>
          {c.pausedDaysTotal > 0 ? `Os ${c.pausedDaysTotal} dias já trancados seguem contados.` : null}
        </Muda>
      )}
      {c.anteriorFim && (
        <Aviso titulo="O contrato anterior também muda">
          {c.previous?.planName || 'Ele'} {c.anteriorVolta ? 'volta' : 'passa'} a terminar em {data(c.anteriorFim)}.
        </Aviso>
      )}
      {c.mostraParcelas && (
        <div data-slot="parcelas-correcao" className="grid gap-3">
          {(correcao.atualizar.length > 0 || correcao.cancelar.length > 0 || correcao.criar) && (
            <Grupo titulo="Parcelas em aberto">
              {correcao.atualizar.map((t) => <Parcela key={t.id} t={t} para={<b className="font-semibold">{reais(t.para)}</b>} />)}
              {correcao.cancelar.map((t) => <Parcela key={t.id} t={t} para={<b className="font-semibold text-grave-texto">Cancelada</b>} />)}
              {correcao.criar && (
                <>
                  <Linha nome="Parcela nova"><b className="font-semibold tabular-nums">{reais(correcao.criar.valorCentavos)}</b></Linha>
                  <Linha nome="Vence em"><DiaDaJanela id="corrigir-venc" nome="Vencimento da parcela nova" valor={c.vencNova} hoje={c.hoje} min={c.hoje} onMudar={mexer(c.setVencNova)} /></Linha>
                </>
              )}
            </Grupo>
          )}
          {correcao.pagoAMaisCentavos > 0 && (
            <Aviso titulo="O aluno pagou a mais">O cliente já pagou {reais(correcao.pagoAMaisCentavos)} a mais que o novo total. A devolução é feita por fora.</Aviso>
          )}
        </div>
      )}
      <p className="px-1 text-[14px] leading-5 text-muted-foreground">Corrigir só conserta o registro. Não cria contrato novo nem muda os marcos de renovação.</p>
    </JanelaDaFicha>
  );
}
