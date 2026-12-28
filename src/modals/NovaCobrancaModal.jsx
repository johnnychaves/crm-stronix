// A "Nova cobrança" (spec 2026-12-01-financeiro-contas-a-receber, "As
// janelas"): dentro de um contrato do cliente ou avulsa. Com `lead` null (a
// tela Financeiro), começa pela busca do cliente. `contratos` pode ser a lista
// da academia inteira: a janela filtra os do cliente que não estão cancelados.
// "Lançar e receber" grava e troca a janela pelo Receber do título novo.
import { useEffect, useId, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { comNomeNaTela, problemaNovaCobranca } from '../lib/financeiro/cobranca.js';
import { lerReais, maskReais } from '../lib/financeiro/recebimento.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { lancarCobranca } from '../lib/financeiro/titulosWrites.js';
import { CampoDaJanela, DiaDaJanela, NumeroGrande, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Linha, Marcar } from '../views/ficha/JanelaDaFicha.jsx';
import { PessoaDaJanela } from '../views/ficha/PessoaDaJanela.jsx';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';

const SUGESTOES = ['Camiseta', 'Avaliação física', 'Diária', 'Garrafa'];

export function NovaCobrancaModal({ db, lead = null, appUser, contratos = [], onClose, onDone, agora = null }) {
  const toast = useToast();
  const hoje = hojeEmBrasilia(agora || new Date());
  const [cliente, setCliente] = useState(lead);
  // undefined: ainda não escolheu; null: avulsa.
  const [contratoId, setContratoId] = useState(undefined);
  // Um campo só diz do que é: no contrato vira o nome da parcela, e na avulsa, a descrição.
  const [assunto, setAssunto] = useState('');
  const [detalhe, setDetalhe] = useState('');
  const [valor, setValor] = useState('');
  const [vencimento, setVencimento] = useState(hoje);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [receber, setReceber] = useState(null);
  const enviando = useRef(false);
  const ondeRef = useRef(null);
  const vencId = useId();

  const doCliente = cliente ? (contratos || []).filter((c) => c.leadId === cliente.id && c.status !== 'cancelado') : [];
  const valorCentavos = lerReais(valor);
  const rotulo = contratoId ? assunto : '';
  const descricao = contratoId ? detalhe : assunto;
  const problema = problemaNovaCobranca({ leadId: cliente?.id, contratoId, descricao, rotulo, valorCentavos, vencimento });
  const mexeu = (fn) => (v) => { setErro(''); fn(v); };

  // Sem `lead`, a escolha do contrato aparece depois da busca: o foco vai para ela.
  useEffect(() => {
    if (!lead && cliente) ondeRef.current?.querySelector('button')?.focus();
  }, [lead, cliente]);

  if (receber) {
    return (
      <ReceberTitulosModal
        db={db}
        lead={cliente}
        appUser={appUser}
        titulo={receber.titulo}
        titulos={[receber.titulo]}
        contrato={receber.contrato}
        agora={agora}
        onClose={() => onDone?.()}
        onDone={() => onDone?.()}
      />
    );
  }

  const lancar = async (eReceber) => {
    if (enviando.current || problema) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      const { titulo } = await lancarCobranca({ db, lead: cliente, appUser, contratoId, descricao, rotulo, valorCentavos, vencimento });
      toast.success('Cobrança lançada.');
      if (eReceber) {
        setReceber({ titulo: comNomeNaTela(titulo), contrato: doCliente.find((c) => c.id === contratoId) || null });
        setBusy(false);
      } else {
        onDone?.();
      }
    } catch (e) {
      if (!e?.code) console.error('Erro ao lançar a cobrança:', e);
      setErro(e?.code ? e.message : 'Não foi possível salvar. Tente de novo.');
      setBusy(false);
    } finally {
      enviando.current = false;
    }
  };

  const escolherDono = mexeu(setContratoId);

  return (
    <JanelaDaFicha
      titulo="Nova cobrança"
      sub={cliente?.name || 'Escolha o cliente'}
      assunto="roxo"
      Icone={Plus}
      botao="Lançar e receber"
      segundo={{ texto: 'Só lançar', onClick: () => lancar(false) }}
      falta={problema}
      salvando={busy}
      salvandoTexto="Lançando…"
      erro={erro}
      onConfirmar={() => lancar(true)}
      voltar={null}
      onFechar={onClose}
    >
      {!lead && (
        <PessoaDaJanela
          nome="Cliente"
          db={db}
          pessoa={cliente}
          onEscolher={(l) => { setErro(''); setCliente(l); setContratoId(undefined); }}
          detalhe={cliente ? 'A cobrança fica no Financeiro desta pessoa.' : ''}
          falta={!cliente}
        />
      )}
      {cliente && (
        <>
          <div data-falta={!valorCentavos || undefined}>
            <NumeroGrande nome="Valor" visivel valor={valor} onMudar={mexeu((v) => setValor(maskReais(v)))} />
          </div>
          <section ref={ondeRef} data-falta={contratoId === undefined || undefined}>
            <h4 className="px-1 pb-1.5 text-[14px] font-semibold">Entra onde?</h4>
            <div role="group" aria-label="Entra onde?" className="grid gap-2">
              {doCliente.map((c) => (
                <Marcar key={c.id} nome={c.planName || 'Contrato'} nota="Como mais uma parcela deste contrato" ligada={contratoId === c.id} onClick={() => escolherDono(c.id)} />
              ))}
              <Marcar nome="Avulsa, sem contrato" nota="Entra no caixa e na receita, sem meta nem comissão de ninguém" ligada={contratoId === null} onClick={() => escolherDono(null)} />
            </div>
          </section>
          <div data-falta={!assunto.trim() || undefined}>
            <CampoDaJanela nome="Do que é?" maxLength={contratoId ? 40 : 80} value={assunto} onChange={(e) => mexeu(setAssunto)(e.target.value)} placeholder={contratoId ? 'Diferença de plano' : 'Camiseta'} />
            {!contratoId && <Pilulas className="mt-2.5" nome="Sugestões" itens={SUGESTOES} valor={assunto} onMudar={mexeu(setAssunto)} />}
          </div>
          {contratoId && <CampoDaJanela nome="Detalhe, se precisar" maxLength={80} value={detalhe} onChange={(e) => mexeu(setDetalhe)(e.target.value)} placeholder="Aparece embaixo da parcela" />}
          <Grupo falta={!vencimento}>
            <Linha nome={<label htmlFor={vencId}>Vence em</label>}>
              <DiaDaJanela id={vencId} nome="Vence em" valor={vencimento} onMudar={mexeu(setVencimento)} hoje={hoje} />
            </Linha>
          </Grupo>
        </>
      )}
    </JanelaDaFicha>
  );
}
