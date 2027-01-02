// A janela de lançar contrato na STRONIX Gestão, na matrícula e na renovação: três passos
// (plano, valor e pagamento), mais os dados do aluno quando falta algo do Cadastro
// obrigatório, e o resumo ao lado. Só com o módulo `faltosos`, pelo
// LancarContrato.jsx; o ContractModal segue no Stronilead. As regras e a gravação são do
// useLancarContrato, e os passos, do lancarPassos.jsx.
import { useEffect, useRef, useState } from 'react';
import { PencilLine } from 'lucide-react';
import { PassoDosDados } from '../components/lancar/CamposDaMatricula.jsx';
import { PassoDoPagamento, PassoDoPlano, PassoDoValor, ResumoDoLancamento } from '../components/lancar/lancarPassos.jsx';
import { Announcer } from '../components/lancar/partesDoModal.jsx';
import { useLancarContrato } from '../hooks/useLancarContrato.js';
import { fmtBRL } from '../lib/format.js';
import { useConfirmar } from '../views/configuracoes/confirmar.jsx';
import { JanelaDaFicha, Passos, TituloDoPasso } from '../views/ficha/JanelaDaFicha.jsx';
import { CartaoDoAlunoModal } from './CartaoDoAlunoModal.jsx';
import { ReceberTitulosModal } from './ReceberTitulosModal.jsx';
import { cn } from '../lib/utils.js';

const NOMES = { plano: 'Plano', dados: 'Dados do aluno', valor: 'Valor', pagamento: 'Pagamento' };
const TELAS = { plano: PassoDoPlano, dados: PassoDosDados, valor: PassoDoValor, pagamento: PassoDoPagamento };

export function LancarContratoGaveta(props) {
  const l = useLancarContrato(props);
  const { lead, appUser, plano, g } = l;
  const { db, onClose } = props;
  const [aberto, setPasso] = useState('plano');
  const passosDaJanela = ['plano', l.temDados && 'dados', 'valor', 'pagamento'].filter(Boolean);
  const passo = passosDaJanela.includes(aberto) ? aberto : 'valor';
  const { confirmar, pergunta } = useConfirmar();
  const topoRef = useRef(null);
  const andou = useRef(false);
  useEffect(() => {
    if (!andou.current) return;
    andou.current = false;
    topoRef.current?.focus();
    topoRef.current?.closest('[data-corpo]')?.scrollTo?.({ top: 0 });
  }, [passo]);

  // A venda gravada pelo "Receber agora": o recebimento toma o lugar da janela, e o chamador
  // fecha quando ele fecha.
  if (g.recebimento) {
    return <ReceberTitulosModal db={db} lead={lead} appUser={appUser} titulo={g.recebimento.titulo} titulos={g.recebimento.titulos} contrato={g.recebimento.contrato} onClose={g.terminar} onDone={g.terminar} />;
  }
  // O plano com recorrência: a janela em que o aluno recebe o link do cartão.
  if (g.cartao) {
    return <CartaoDoAlunoModal lead={lead} appUser={appUser} contratoId={g.cartao.contratoId} titulos={g.cartao.titulos} plano={plano?.name} onClose={g.terminar} />;
  }

  const i = passosDaJanela.indexOf(passo);
  const ultimo = i === passosDaJanela.length - 1;
  const falta = l.faltaNoPasso[passo] || '';
  const ir = (p) => { andou.current = true; setPasso(p); };
  // Durante a gravação o X fecha direto: sem internet ela pode ficar parada, e a pessoa
  // não pode ficar presa na janela (Esc e o clique fora seguem parados).
  const fechar = async () => {
    if (g.enviando || !l.dirty) { onClose?.(); return; }
    if (await confirmar({ titulo: 'Descartar este lançamento?', frase: 'O que você preencheu será perdido.', botao: 'Descartar', voltar: 'Continuar lançando', grave: true })) onClose?.();
  };
  const recebe = l.totalCentavos > 0;
  const principal = !ultimo ? { texto: 'Continuar', onClick: () => ir(passosDaJanela[i + 1]) }
    : l.recorrente && recebe ? { texto: 'Lançar e cadastrar o cartão', onClick: () => l.gravar(false) }
      : recebe ? { texto: 'Receber agora', onClick: () => l.gravar(true) }
        : { texto: 'Lançar contrato', onClick: () => l.gravar(false) };
  const Tela = TELAS[passo];

  return (
    <>
      <JanelaDaFicha
        titulo={l.isRenewal ? 'Renovar' : 'Matricular'}
        sub={(
          <>
            <span className="block">{lead?.name || 'Cliente'}</span>
            {l.headerSub && <span className="block tabular-nums">{l.headerSub}</span>}
          </>
        )}
        assunto="laranja"
        Icone={PencilLine}
        tamanho="inteira"
        botao={principal.texto}
        onConfirmar={principal.onClick}
        segundo={ultimo && recebe && !l.recorrente ? { texto: 'Receber depois', onClick: () => l.gravar(false) } : null}
        falta={falta}
        voltar={i ? 'Voltar' : 'Cancelar'}
        onVoltar={() => (i ? ir(passosDaJanela[i - 1]) : fechar())}
        salvando={g.enviando}
        salvandoTexto="Gravando…"
        erro={g.erroEm === l.formKey ? 'Não foi possível salvar. Tente novamente.' : ''}
        onFechar={fechar}
      >
        <Passos passos={passosDaJanela} atual={passo} nomes={NOMES} valores={{ plano: plano?.name, dados: 'Completos', valor: fmtBRL(l.total) }} onIr={ir} />
        <div className="grid gap-x-7 gap-y-5 md:grid-cols-[minmax(0,1fr)_280px]">
          <div key={passo} data-passo={passo} className="flex min-w-0 animate-in flex-col gap-5 duration-200 fade-in-0 slide-in-from-right-2 sm:min-h-[min(400px,calc(100dvh-286px))]">
            <TituloDoPasso ref={topoRef}>{{ plano: 'Qual é o plano?', dados: 'O que falta no cadastro?', valor: 'Quando começa e por quanto?', pagamento: 'Como vai pagar?' }[passo]}</TituloDoPasso>
            <Tela l={l} />
          </div>
          <ResumoDoLancamento l={l} pagamento={ultimo} className={cn(!plano && 'max-md:hidden')} />
        </div>
        {/* A região que o leitor de tela ouve: a vigência muda com o plano e com o início. */}
        <Announcer text={plano ? l.inicio.startStatus.text : ''} />
      </JanelaDaFicha>
      {pergunta}
    </>
  );
}
