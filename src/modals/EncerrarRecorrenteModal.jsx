// Cancelar um contrato recorrente (Johnny, 24/12/2026): o aviso prévio de 30
// dias mora aqui, e o encerramento pode ficar programado para outro dia. Até
// lá o contrato segue valendo e cobrando; no dia seguinte, o servidor cancela
// sozinho (api/_payRenovacao.js). O "Hoje, sem aviso prévio" segue para a
// janela de cancelar de sempre (`onNaHora`).
import { useRef, useState } from 'react';
import { Ban } from 'lucide-react';
import { useToast } from '../contexts/ToastContext.jsx';
import { Button } from '../components/gestao/button.jsx';
import { fmtBRL } from '../lib/format.js';
import { motivoJaDito } from '../lib/coordenacao.js';
import { MOMENTOS, OUTRO_PEDE_FRASE, faltaFrase, opcoesDe } from '../lib/motivos.js';
import { hojeEmBrasilia } from '../lib/financeiro/titulos.js';
import { chamarPay } from '../lib/pay/chamarPay.js';
import { CampoDaJanela, DiaDaJanela, Pilulas } from '../views/ficha/CamposDaJanela.jsx';
import { Aviso, Grupo, JanelaDaFicha, Linha, Opcao } from '../views/ficha/JanelaDaFicha.jsx';
import { AVISO_PREVIO_DIAS, abertasDoContrato, parcelasDepoisDaSaida, saidaNova, somarDias } from '../lib/pay/recorrencia.js';

const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const MOTIVOS = opcoesDe('contrato').map((o) => [o.id, o.label]);
const soma = (lista) => fmtBRL(lista.reduce((s, t) => s + t.valorCentavos, 0) / 100);
const quantas = (lista) => (lista.length === 1 ? '1 parcela' : `${lista.length} parcelas`);

export function EncerrarRecorrenteModal({ lead, contract, titulos = null, titulosErro = false, fimDia, onNaHora, onConversar = null, onClose, onDone }) {
  const toast = useToast();
  const [hoje] = useState(() => hojeEmBrasilia());
  const semAviso = saidaNova({ contrato: contract, fimDia, hoje }).problema;
  const [quando, setQuando] = useState(semAviso ? 'hoje' : 'aviso');
  const [dia, setDia] = useState('');
  const [dito] = useState(() => motivoJaDito(lead));
  const [motivo, setMotivo] = useState(dito?.motivo || '');
  const [frase, setFrase] = useState(dito?.frase || '');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const enviando = useRef(false);
  const minimo = somarDias(hoje, AVISO_PREVIO_DIAS);
  const conta = saidaNova({ contrato: contract, fimDia, hoje, ate: quando === 'data' ? dia : undefined, motivo });
  const ate = quando !== 'hoje' && conta.saida ? conta.saida.ate : '';
  const naHora = quando === 'hoje';
  const falta = naHora ? '' : conta.problema || (!motivo ? 'Escolha o motivo.' : faltaFrase(motivo, frase) ? OUTRO_PEDE_FRASE : '');
  const lidas = titulos || [];
  const leitura = titulosErro ? 'Não deu para ler' : titulos ? null : 'Lendo…';
  const ainda = naHora ? [] : abertasDoContrato(contract.id, lidas).filter((t) => t.vencimento <= ate);
  const deixam = naHora ? [] : parcelasDepoisDaSaida(contract.id, lidas, ate);
  const valorDe = (lista) => leitura || (!ate ? 'Escolha a data' : lista.length ? soma(lista) : 'Nada');
  const quantasSao = (lista) => (!leitura && ate && lista.length ? quantas(lista) : null);

  const opcoes = [
    ...(semAviso ? [] : [
      { id: 'aviso', nome: `Com aviso prévio de ${AVISO_PREVIO_DIAS} dias`, apoio: `Até ${data(minimo)}, sem multa` },
      { id: 'data', nome: 'Em outra data', apoio: `A partir de ${data(minimo)}` },
    ]),
    { id: 'hoje', nome: 'Hoje, sem aviso prévio', apoio: 'Para contrato lançado por engano ou combinado com o gestor' },
  ];
  const escolher = (id) => { setErro(''); setQuando(id); };

  const confirmar = async () => {
    if (naHora) { onNaHora(); return; }
    if (enviando.current || falta) return;
    enviando.current = true;
    setBusy(true);
    setErro('');
    try {
      await chamarPay('pay-rec-sair', { contratoId: contract.id, sair: true, ate, motivo, frase: motivo === 'outro' ? frase.trim() : '' });
      toast.success(`Encerramento programado para ${data(ate)}. Dá para desfazer até lá.`);
      onDone?.();
    } catch (e) {
      setErro(e?.message || 'Não foi possível salvar. Tente de novo.');
      enviando.current = false;
      setBusy(false);
    }
  };

  return (
    <JanelaDaFicha
      titulo="Encerrar o plano"
      sub={[lead?.name, contract.planName].filter(Boolean).join(', ')}
      assunto="grave"
      Icone={Ban}
      botao={naHora ? 'Continuar' : 'Programar o fim'}
      salvando={busy}
      salvandoTexto="Programando…"
      falta={falta}
      erro={erro}
      acima
      onConfirmar={confirmar}
      onFechar={onClose}
    >
      {semAviso && <Aviso>{semAviso}</Aviso>}
      <Grupo titulo="Quando termina?" falta={quando === 'data' && Boolean(conta.problema)}>
        {opcoes.map(({ id, nome, apoio }) => (
          <Opcao key={id} nome={nome} nota={apoio} ligada={id === quando} onClick={() => escolher(id)} />
        ))}
        {quando === 'data' && (
          <Linha nome="Último dia">
            <DiaDaJanela
              id="encerrar-dia" nome="Último dia" valor={dia} hoje={hoje}
              min={minimo} max={fimDia ? somarDias(fimDia, -1) : undefined}
              onMudar={(v) => { setErro(''); setDia(v); }}
            />
          </Linha>
        )}
      </Grupo>
      {naHora ? (
        <p className="px-1 text-[14px] leading-5 text-muted-foreground">O contrato é cancelado agora e o cartão deixa de ser cobrado. Na próxima tela você confirma o motivo e as parcelas em aberto.</p>
      ) : (
        <>
          <section data-falta={!motivo || undefined}>
            <h4 className="px-1 pb-2 text-[14px] font-semibold">{MOMENTOS.contrato.pergunta}</h4>
            <Pilulas nome="Motivo" itens={MOTIVOS} valor={motivo} onMudar={(v) => { setErro(''); setMotivo(v); }} />
          </section>
          {motivo === 'outro' && (
            <div data-falta={faltaFrase(motivo, frase) || undefined}>
              <CampoDaJanela id="encerrar-frase" nome="Qual foi o motivo?" maxLength={300} value={frase} onChange={(e) => { setErro(''); setFrase(e.target.value); }} />
            </div>
          )}
          <Grupo titulo="As cobranças">
            <Linha nome="Ainda serão cobradas" nota={quantasSao(ainda)}><span className="font-semibold tabular-nums">{valorDe(ainda)}</span></Linha>
            <Linha nome="Deixam de ser cobradas" nota={quantasSao(deixam)}><span className="font-semibold tabular-nums">{valorDe(deixam)}</span></Linha>
          </Grupo>
        </>
      )}
      {onConversar && !dito && (
        <Button variant="ghost" size="lg" className="self-start whitespace-normal text-marca-texto" onClick={onConversar}>
          Ainda dá para conversar? Avisar a coordenação
        </Button>
      )}
    </JanelaDaFicha>
  );
}
