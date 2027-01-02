// Receber uma ou várias parcelas do mesmo contrato (visual da Gestão): um passo por
// vez, do valor até a conferência (Johnny, 27/12/2026). O valor vem preenchido com o
// que se deve hoje e pode ser menor; a sobra vira o restante, com vencimento
// escolhido. Na venda com recorrência, STRONIX Pay é a primeira forma: cobra uma
// parcela na hora no cartão cadastrado (ação pay-rec-cobrar). As regras e as duas
// gravações são do useReceber, os passos do receberPassos.jsx. No fim mostra o que
// foi registrado, e o Fechar chama o onDone.
import { useEffect, useId, useRef, useState } from 'react';
import { CircleDollarSign } from 'lucide-react';
import { ComprovanteAcoes } from '../components/financeiro/ComprovanteAcoes.jsx';
import { PassoDaBandeira, PassoDaForma, PassoDasVezes, PassoDeConferir, PassoDoValor, PassoDosCodigos } from '../components/financeiro/receberPassos.jsx';
import { Button } from '../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/gestao/dialog.jsx';
import { useReceber } from '../hooks/useReceber.js';
import { fmtBRL } from '../lib/format.js';
import { CREDITO, ddmmaaaa, DEBITO, PAY } from '../lib/financeiro/receberTela.js';
import { ehCartao } from '../lib/financeiro/recebimento.js';
import { tituloLegivel } from '../lib/financeiro/titulos.js';
import { Aviso, Grupo, JanelaDaFicha, Linha, Passos, TituloDoPasso } from '../views/ficha/JanelaDaFicha.jsx';

const brl = (centavos) => fmtBRL(centavos / 100);

const NOMES = { valor: 'Valor', forma: 'Forma', bandeira: 'Bandeira', vezes: 'Vezes', codigos: 'Códigos', conferir: 'Conferir' };
const PERGUNTAS = {
  valor: 'Quanto foi recebido?', forma: 'Como foi pago?', bandeira: 'Qual a bandeira do cartão?', vezes: 'Em quantas vezes?',
  codigos: 'Copie os códigos do papel da maquininha', conferir: 'Está tudo certo?',
};

export function ReceberTitulosModal({ onClose, onDone, ...pedido }) {
  const { lead, appUser, contrato } = pedido;
  const r = useReceber(pedido);
  const base = useId();
  const id = (nome) => `${base}-${nome}`;
  const [passo, setPasso] = useState('valor');
  const atual = r.passos.includes(passo) ? passo : 'conferir';
  const [falta = '', onde = ''] = r.faltaNoPasso(atual);

  const topoRef = useRef(null);
  const andou = useRef(false);
  useEffect(() => { if (andou.current) topoRef.current?.focus(); }, [atual]);
  const ir = (p) => { andou.current = true; setPasso(p); };

  const escolherForma = (forma) => {
    r.escolherForma(forma);
    if (forma !== PAY || r.guardado) ir(ehCartao(forma) ? 'bandeira' : 'conferir');
  };
  const escolherBandeira = (b) => { r.setBandeira(b); ir(r.forma === CREDITO ? 'vezes' : 'codigos'); };
  const escolherVezes = (n) => { r.setVezes(n); ir('codigos'); };

  if (r.fim) return <Recebido fim={r.fim} lead={lead} appUser={appUser} onConcluir={() => onDone?.()} />;

  const i = r.passos.indexOf(atual);
  const conferir = atual === 'conferir';
  const valor = r.noGuardado ? r.somaCentavos : r.recebidoCentavos;
  const valores = {
    valor: brl(valor),
    forma: r.forma === CREDITO ? 'Crédito' : r.forma === DEBITO ? 'Débito' : r.forma,
    bandeira: r.bandeira === 'American Express' ? 'Amex' : r.bandeira,
    vezes: `${r.vezes}x`,
    codigos: r.aut && r.nsu ? 'Completos' : 'Falta completar',
  };
  const botao = !conferir ? 'Continuar'
    : r.noGuardado ? (r.busy ? 'Cobrando no cartão…' : `Cobrar ${brl(valor)} no cartão`)
      : r.busy ? 'Recebendo…' : valor > 0 && !r.mudouMarcado ? `Receber ${brl(valor)}` : 'Receber';
  const tela = { ...r, onde };

  return (
    <JanelaDaFicha
      acima
      tamanho="inteira"
      slot="receber"
      titulo="Receber"
      sub={`${lead?.name || ''}${contrato?.planName ? `, ${contrato.planName}` : ''}`}
      assunto="tranquilo"
      Icone={CircleDollarSign}
      botao={botao}
      falta={falta}
      nota={atual === 'codigos' && !(r.aut && r.nsu) ? 'Sem o papel agora? Dá para continuar e completar depois.' : null}
      salvando={r.busy}
      salvandoTexto={r.noGuardado ? 'Esperando a resposta do banco…' : 'Registrando…'}
      erro={r.erro}
      voltar={i ? 'Voltar' : 'Cancelar'}
      onVoltar={() => (i ? ir(r.passos[i - 1]) : onClose?.())}
      onConfirmar={() => (conferir ? r.enviar() : ir(r.passos[i + 1]))}
      onFechar={() => { if (!r.busy) onClose?.(); }}
    >
      <Passos passos={r.passos} atual={atual} nomes={NOMES} valores={valores} onIr={ir} />
      <div key={atual} data-passo={atual} className="flex animate-in flex-col gap-4 duration-200 fade-in-0 slide-in-from-right-2 sm:min-h-[min(400px,calc(100dvh-286px))]">
        <TituloDoPasso ref={topoRef}>{PERGUNTAS[atual]}</TituloDoPasso>
        {atual === 'valor' && <PassoDoValor r={tela} id={id} multiplas={r.lista.length > 1} />}
        {atual === 'forma' && <PassoDaForma r={tela} onEscolher={escolherForma} />}
        {atual === 'bandeira' && <PassoDaBandeira r={tela} onEscolher={escolherBandeira} />}
        {atual === 'vezes' && <PassoDasVezes r={tela} onEscolher={escolherVezes} />}
        {atual === 'codigos' && <PassoDosCodigos r={tela} id={id} />}
        {conferir && <PassoDeConferir r={tela} id={id} />}
      </div>
    </JanelaDaFicha>
  );
}

// O que foi registrado, com o comprovante. Não fecha sozinho: o Fechar, o Esc e o X
// chamam o onDone.
function Recebido({ fim, lead, appUser, onConcluir }) {
  const parte = fim.restanteCentavos > 0;
  const pagas = fim.linhas.filter((l) => l.pagoCentavos > 0).length;
  const faltam = ehCartao(fim.forma) ? [!fim.aut && 'a autorização', !fim.nsu && 'o NSU'].filter(Boolean) : [];
  const linhas = [
    ...fim.linhas.map((l) => [tituloLegivel(l.rotulo), l.pagoCentavos <= 0 ? 'Segue em aberto' : l.ficaCentavos > 0 ? `${brl(l.pagoCentavos)}, em parte` : brl(l.pagoCentavos)]),
    ...(fim.acrescimoCentavos > 0 ? [['Multa e juros', brl(fim.acrescimoCentavos)]] : []),
    ...(fim.dispensa ? [['Multa e juros', `Dispensados: ${fim.dispensa}`]] : []),
    ...(parte ? [[`Restante, vence em ${ddmmaaaa(fim.vencResto)}`, brl(fim.restanteCentavos)]] : []),
    ...(fim.titular ? [['Titular do cartão', `${fim.titular.nome}, CPF ${fim.titular.cpf}`]] : []),
    ...(fim.aut ? [['Autorização', fim.aut]] : []),
    ...(fim.nsu ? [['NSU', fim.nsu]] : []),
    ...(fim.comprovante ? [['Comprovante', fim.comprovante.codigo]] : []),
  ];
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onConcluir(); }}>
      <DialogContent overlayClassName="z-[200]" className="z-[210] flex max-h-[calc(100dvh-32px)] flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-[460px]">
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pt-9 pb-6 sm:px-6">
          <header data-assunto="tranquilo" className="flex flex-col items-center text-center">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="size-16 rounded-full bg-tinta-forte p-4 text-assunto-texto"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
            <DialogTitle className="mt-4 text-[17px] leading-6 font-semibold">{parte ? 'Recebido em parte' : pagas > 1 ? 'Parcelas recebidas' : 'Recebido'}</DialogTitle>
            <p className="mt-0.5 text-[36px] leading-[44px] font-bold tracking-tight tabular-nums">{brl(fim.valorCentavos)}</p>
            <DialogDescription className="mt-1 text-[14px] leading-5">
              {[lead?.name, `${fim.forma}${fim.bandeira ? ` ${fim.bandeira}` : ''}${fim.vezes ? `, ${fim.vezes}x` : ''}`, ddmmaaaa(fim.data)].filter(Boolean).join(', ')}
            </DialogDescription>
          </header>
          <Grupo aria-label="O que foi registrado">
            {linhas.map(([nome, texto], j) => <Linha key={`${j}-${nome}`} nome={nome}>{texto}</Linha>)}
          </Grupo>
          {faltam.length > 0 && <Aviso titulo={`Falta ${faltam.join(' e ')}`}>Dá para completar depois, em Ver recebimento.</Aviso>}
          {fim.comprovante && <div data-slot="recibo-comprovante"><ComprovanteAcoes gestao lead={lead} appUser={appUser} comprovante={fim.comprovante} /></div>}
        </div>
        <footer className="border-t bg-popover px-5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
          <Button type="button" size="lg" variant="secondary" data-slot="recibo-fechar" autoFocus className="h-11 w-full" onClick={onConcluir}>Fechar</Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
