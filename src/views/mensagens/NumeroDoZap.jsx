// O WhatsApp das mensagens automáticas, na aba Ajustes (parte 3; Johnny,
// 16/12/2026: "Um módulo novo para ligar, por QR Code, o número que manda as
// mensagens. Quem já tem o Stronizap escolhe um dos números dele para as
// automações."). A linha diz por qual número sai; a janela escolhe um número
// do Stronizap ou liga um novo pelo QR, e grava a escolha nos ajustes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Plus, QrCode, RefreshCw } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../components/gestao/dialog.jsx';
import { Input } from '../../components/gestao/input.jsx';
import { RadioGroup, RadioGroupOption } from '../../components/gestao/radio-group.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { cn } from '../../lib/utils.js';
import { CANAL_NOME_MAX } from '../../lib/mensagens/ajustes.js';
import { escolherNumero } from '../../lib/mensagens/mensagensWrites.js';
import {
  QR_INTERVALO_MS, QR_PACIENCIA_MS, pedirAoZap, resumoDoNumero, situacaoDoCanal, telefoneTexto,
} from '../../lib/mensagens/numeroZap.js';
import { CAMPO } from '../crm/aparencia.js';
import { Erro, Rotulado } from '../crm/pecas.jsx';

const SEM_NUMERO = 'automatico';
const OPCAO = 'flex min-h-14 items-center gap-3 rounded-2xl border border-border px-4 py-2.5 text-left outline-none hover:bg-foreground/[.04] focus-visible:anel-foco data-[state=checked]:border-transparent data-[state=checked]:bg-marca/14 data-[state=checked]:ring-[1.5px] data-[state=checked]:ring-marca dark:data-[state=checked]:bg-foreground/[.12]';

const TOM = Object.freeze({
  ok: 'bg-tranquilo',
  alerta: 'bg-atencao',
  erro: 'bg-grave',
});

function Situacao({ canal }) {
  const s = situacaoDoCanal(canal);
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
      <span className={cn('size-2 rounded-full', TOM[s.tom])} aria-hidden="true" />{s.texto}
    </span>
  );
}

// A lista de números para escolher, com "Sem número fixo" no fim.
function Lista({ canais, escolha, onEscolha }) {
  return (
    <RadioGroup value={escolha} onValueChange={onEscolha} aria-label="Número das automações" className="gap-2">
      {canais.map((c) => (
        <RadioGroupOption key={c.id} value={c.id} className={OPCAO}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] leading-5 font-medium">{c.nome}</span>
            <span className="block text-[13px] leading-[18px] text-muted-foreground tabular-nums">{c.telefone ? telefoneTexto(c.telefone) : 'Sem número ainda'}</span>
          </span>
          <Situacao canal={c} />
        </RadioGroupOption>
      ))}
      <RadioGroupOption value={SEM_NUMERO} className={OPCAO}>
        <span>
          <span className="block text-[15px] leading-5 font-medium">Sem número fixo</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground">Sai pelo WhatsApp em que o aluno já conversa ou pelo primeiro conectado.</span>
        </span>
      </RadioGroupOption>
    </RadioGroup>
  );
}

// O QR do número, perguntando ao Stronizap de tempos em tempos. Quando o
// número conecta, avisa quem chamou.
function PassoQr({ canal, onConectou }) {
  const [estado, setEstado] = useState({ qr: null, erro: null, demorou: false, rodada: 0 });
  const conectouRef = useRef(false);

  useEffect(() => {
    let vivo = true;
    let timer = null;
    const paciencia = setTimeout(() => setEstado((x) => ({ ...x, demorou: true })), QR_PACIENCIA_MS);
    const perguntar = async (religar) => {
      try {
        const r = await pedirAoZap('mensagens-zap-qr', { canalId: canal.id, religar });
        if (!vivo) return;
        if (r.canal?.conectado && !conectouRef.current) {
          conectouRef.current = true;
          onConectou(r.canal);
          return;
        }
        setEstado((x) => ({ ...x, qr: r.qr || null, erro: null }));
      } catch (e) {
        if (!vivo) return;
        setEstado((x) => ({ ...x, erro: e.message }));
        if (e.code === 'canal_sumiu' || e.code === 'canal_pausado' || e.code === 'sem_permissao') return;
      }
      if (vivo) timer = setTimeout(() => perguntar(false), QR_INTERVALO_MS);
    };
    // A primeira pergunta de cada rodada religa o número que não está conectado.
    perguntar(true);
    return () => { vivo = false; clearTimeout(timer); clearTimeout(paciencia); };
    // A rodada recomeça a pergunta quando a pessoa pede outro código.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canal.id, estado.rodada]);

  const outroCodigo = () => setEstado((x) => ({ qr: null, erro: null, demorou: false, rodada: x.rodada + 1 }));

  return (
    <div className="grid gap-5 sm:grid-cols-[256px_minmax(0,1fr)]">
      <div className="flex size-64 items-center justify-center rounded-2xl border border-border bg-[#ffffff] p-2">
        {estado.qr
          ? <img src={estado.qr} alt={`Código QR para conectar o WhatsApp ${canal.nome}`} className="size-full" />
          : <span className="flex flex-col items-center gap-2 text-center text-[14px] text-[#5c5c61]"><QrCode className="size-8" aria-hidden="true" />Gerando o código…</span>}
      </div>
      <div className="flex flex-col gap-3 text-[15px]">
        <p className="font-semibold">No celular do número {canal.nome}:</p>
        <ol className="list-decimal pl-5 text-[14px] leading-6">
          <li>Abra o WhatsApp.</li>
          <li>Toque em <strong>Aparelhos conectados</strong> (no Android, nos três pontinhos; no iPhone, em Configurações).</li>
          <li>Toque em <strong>Conectar um aparelho</strong> e aponte a câmera para o código.</li>
        </ol>
        <p role="status" className="text-[13px] leading-[18px] text-muted-foreground">
          {estado.erro || (estado.qr ? 'Esperando a leitura. A janela fecha sozinha quando conectar.' : 'Pedindo o código ao Stronizap…')}
        </p>
        {(estado.demorou || estado.erro) && (
          <Button type="button" variant="secondary" size="lg" className="self-start" onClick={outroCodigo}><RefreshCw data-icon="inline-start" aria-hidden="true" />Gerar outro código</Button>
        )}
      </div>
    </div>
  );
}

export function NumeroDoZap({ db, appUser, ajustes }) {
  const toast = useToast();
  const [lista, setLista] = useState({ canais: null, erro: null });
  const [aberto, setAberto] = useState(false);
  const [etapa, setEtapa] = useState('lista');
  const [escolha, setEscolha] = useState(SEM_NUMERO);
  const [nomeNovo, setNomeNovo] = useState('');
  const [canalDoQr, setCanalDoQr] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [erroDaJanela, setErroDaJanela] = useState(null);

  const ler = useCallback(async () => {
    try {
      const r = await pedirAoZap('mensagens-zap-canais');
      setLista({ canais: r.canais, erro: null });
      return r.canais;
    } catch (e) {
      setLista({ canais: null, erro: e.message });
      return null;
    }
  }, []);

  useEffect(() => { ler(); }, [ler]);

  const resumo = resumoDoNumero(ajustes, lista.canais);

  const abrir = () => {
    setEtapa('lista');
    setEscolha(ajustes.zapCanalId || SEM_NUMERO);
    setNomeNovo('');
    setCanalDoQr(null);
    setErroDaJanela(null);
    setAberto(true);
    ler();
  };

  const gravar = async (canal) => {
    setGravando(true);
    try {
      await escolherNumero({ db, appUser, ajustes, canal });
      toast.success(canal ? `Pronto: as automações saem pelo número ${canal.nome}.` : 'Pronto: as automações saem sem número fixo.');
      setAberto(false);
      ler();
    } catch (e) {
      console.error('mensagens: escolher número', e);
      setErroDaJanela(e?.code === 'invalido' ? e.message : 'Não deu para salvar. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  const usar = () => {
    if (gravando || !lista.canais) return;
    if (escolha === SEM_NUMERO) { gravar(null); return; }
    const canal = (lista.canais || []).find((c) => c.id === escolha);
    if (!canal) return;
    if (canal.conectado) { gravar(canal); return; }
    // Desconectado: lê o QR e grava quando conectar.
    setCanalDoQr(canal);
    setEtapa('qr');
  };

  const criar = async () => {
    const nome = nomeNovo.trim();
    if (!nome || gravando) return;
    setGravando(true);
    setErroDaJanela(null);
    try {
      const r = await pedirAoZap('mensagens-zap-criar', { nome });
      setCanalDoQr(r.canal);
      setEtapa('qr');
      ler();
    } catch (e) {
      setErroDaJanela(e.message);
    } finally {
      setGravando(false);
    }
  };

  const conectou = (canal) => { gravar({ ...canalDoQr, ...canal }); };

  const escolhido = (lista.canais || []).find((c) => c.id === escolha);
  const rotuloDoUsar = escolha === SEM_NUMERO ? 'Usar sem número fixo'
    : escolhido && !escolhido.conectado ? 'Conectar pelo QR' : 'Usar este número';

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <p>{resumo.texto}</p>
        {resumo.aviso && <p role="alert" className="flex items-start gap-2 text-atencao-texto"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{resumo.aviso}</p>}
        {lista.erro && <p>Não deu para ver os números agora: {lista.erro}</p>}
        <Button type="button" variant="secondary" onClick={abrir}>{ajustes.zapCanalId ? 'Trocar número' : 'Escolher número'}</Button>
      </div>

      <Dialog open={aberto} onOpenChange={(v) => { if (!gravando) setAberto(v); }}>
        <DialogContent className="max-h-[calc(100dvh-32px)] gap-5 overflow-y-auto sm:max-w-[600px]">
          <DialogHeader className="pr-10">
            <DialogTitle className="text-[20px] leading-6 font-bold tracking-tight">
              {etapa === 'qr' ? `Conectar o ${canalDoQr?.nome || 'WhatsApp'}` : etapa === 'nome' ? 'Ligar um número novo' : 'Número das automações'}
            </DialogTitle>
            <DialogDescription className="text-[15px] leading-5">
              {etapa === 'qr' ? 'Leia o código com o celular do número que vai mandar as mensagens.'
                : etapa === 'nome' ? 'Ele entra no Stronizap da academia como mais um WhatsApp. Depois é só ler o QR com o celular dele.'
                  : 'As mensagens automáticas saem só pelo número escolhido. Se ele cair, elas esperam: nunca saem por outro número.'}
            </DialogDescription>
          </DialogHeader>

          {etapa === 'lista' && (
            <div className="flex flex-col gap-3">
              {lista.canais === null && !lista.erro && <p className="text-[14px] text-muted-foreground">Lendo os números do Stronizap…</p>}
              <Erro>{lista.erro}</Erro>
              {lista.canais && <Lista canais={lista.canais} escolha={escolha} onEscolha={setEscolha} />}
              {lista.canais && (
                <Button type="button" variant="ghost" size="lg" className="self-start" onClick={() => { setEtapa('nome'); setErroDaJanela(null); }}>
                  <Plus data-icon="inline-start" aria-hidden="true" />Ligar um número novo
                </Button>
              )}
            </div>
          )}

          {etapa === 'nome' && (
            <Rotulado rotulo="Nome do número" htmlFor="zap-nome-novo" nota="Use um chip que não seja o de vendas: se o WhatsApp bloquear, o atendimento continua.">
              <Input id="zap-nome-novo" autoFocus value={nomeNovo} maxLength={CANAL_NOME_MAX} onChange={(e) => setNomeNovo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') criar(); }} placeholder="Ex.: Automações" className={CAMPO} />
            </Rotulado>
          )}

          {etapa === 'qr' && canalDoQr && <PassoQr canal={canalDoQr} onConectou={conectou} />}

          <Erro>{erroDaJanela}</Erro>

          <DialogFooter>
            {etapa !== 'lista' && <Button type="button" variant="secondary" size="lg" onClick={() => { setEtapa('lista'); setErroDaJanela(null); }} aria-disabled={gravando || undefined}>Voltar</Button>}
            {etapa === 'lista' && <Button type="button" size="lg" onClick={usar} aria-disabled={gravando || !lista.canais || undefined}>{gravando ? 'Salvando…' : rotuloDoUsar}</Button>}
            {etapa === 'nome' && <Button type="button" size="lg" onClick={criar} aria-disabled={gravando || !nomeNovo.trim() || undefined}>{gravando ? 'Criando…' : 'Criar e mostrar o QR'}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
