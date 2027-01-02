// As janelas da Meta que falam com o STRONIX Coach: responder o aluno, a
// mensagem pronta para o WhatsApp e a conversa da avaliação física.
import { useState } from 'react';
import { Copy, MessageCircle, MessagesSquare, RefreshCw, Ruler } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { diaEmBrasilia, ddmm, somarDias } from '../../lib/faltosos/dias.js';
import { corpoDaMensagem, DIAS_PARA_AVALIAR, origemDaMensagem, primeiroNome, quandoTexto, RESULTADOS_DA_AVALIACAO, textoLiso } from '../../lib/metaTreinos.js';
import { CampoDaJanela, DiaDaJanela } from '../ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Opcao, TituloDoPasso } from '../ficha/JanelaDaFicha.jsx';
import { ComoFoi } from './JanelasDaCoordenacao.jsx';
import { useEnvio } from '../../hooks/useEnvio.js';

const RESPOSTA_MAX = 500;

export function ResponderAluno({ tarefa, hojeDia, gravar, onFeito, onMudou, onFechar, onTrocarExercicio }) {
  const m = tarefa.mensagem;
  const [resposta, setResposta] = useState('');
  const { erro, salvando, enviar } = useEnvio((corpo) => gravar(tarefa, m.tipo, corpo), onFeito, onMudou);
  const texto = textoLiso(m.texto);
  return (
    <JanelaDaFicha
      titulo={`Responder ${primeiroNome(tarefa.nome)}`} sub={[origemDaMensagem(m), quandoTexto(m.em, hojeDia)].filter(Boolean).join(', ')} Icone={MessageCircle} assunto="laranja"
      botao="Enviar resposta" salvandoTexto="Enviando…" nota="Chega no app do aluno." falta={resposta.trim() ? '' : 'Escreva a resposta.'}
      erro={erro} salvando={salvando} onFechar={onFechar} onVoltar={onFechar} onConfirmar={() => enviar(corpoDaMensagem(m, resposta))}
    >
      {texto && (
        <blockquote className="rounded-[20px] bg-muted px-4 py-3.5 text-[16px] leading-6 [overflow-wrap:anywhere]">
          “{texto}”
          {m.exercicio && <span className="mt-1 block text-[13px] leading-[18px] text-muted-foreground">{m.exercicio}</span>}
        </blockquote>
      )}
      {m.respostas?.length > 0 && (
        <Grupo titulo="O que a pessoa respondeu">
          {m.respostas.map((r, i) => (
            <div key={i} className="px-4 py-3 text-[15px] leading-5 [overflow-wrap:anywhere]"><span className="block text-[13px] leading-[18px] text-muted-foreground">{r.pergunta}</span>{r.resposta}</div>
          ))}
        </Grupo>
      )}
      <div data-falta={resposta.trim() ? undefined : true}>
        <CampoDaJanela Como="textarea" nome="Sua resposta" rows={4} maxLength={RESPOSTA_MAX} placeholder="Escreva como você falaria com a pessoa" value={resposta} onChange={(e) => setResposta(e.target.value)} />
      </div>
      {m.frases?.length > 0 && (
        <Grupo titulo="Frases prontas">
          {m.frases.map((f) => <Opcao key={f} nome={f} ligada={resposta === f} fica onClick={() => setResposta(f)} />)}
        </Grupo>
      )}
      {m.dor && onTrocarExercicio && (
        <Grupo titulo="Também dá para">
          <Opcao nome="Trocar o exercício no treino" nota="Abre o treino no STRONIX Coach" onClick={onTrocarExercicio} />
        </Grupo>
      )}
    </JanelaDaFicha>
  );
}

export function MensagemPronta({ nome, motivo, pronta, onWhatsapp, onFechar }) {
  const [vez, setVez] = useState(0);
  const [texto, setTexto] = useState(pronta.mensagens[0]);
  const [aviso, setAviso] = useState('');
  const outra = () => { const i = (vez + 1) % pronta.mensagens.length; setVez(i); setTexto(pronta.mensagens[i]); setAviso(''); };
  const copiar = async () => {
    try { await navigator.clipboard.writeText(texto); setAviso('Mensagem copiada.'); } catch { setAviso('Não deu para copiar. Selecione o texto.'); }
  };
  return (
    <JanelaDaFicha
      tamanho="larga" titulo={`Mensagem para ${primeiroNome(nome)}`} sub={motivo} Icone={MessagesSquare} assunto="laranja"
      botao={onWhatsapp ? 'Abrir no WhatsApp' : null} nota={aviso || 'Depois da conversa, registre o contato.'} falta={texto.trim() ? '' : 'Escreva a mensagem.'}
      onFechar={onFechar} onVoltar={onFechar} onConfirmar={() => { onWhatsapp(texto.trim()); onFechar(); }}
    >
      <TituloDoPasso>{textoLiso(pronta.objetivo)}</TituloDoPasso>
      <div data-falta={texto.trim() ? undefined : true}>
        <CampoDaJanela Como="textarea" nome="Mensagem" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      <div className="-mt-2 flex flex-wrap gap-2">
        {pronta.mensagens.length > 1 && <Button variant="secondary" className="pointer-coarse:h-11" onClick={outra}><RefreshCw data-icon="inline-start" aria-hidden="true" />Outra versão</Button>}
        <Button variant="secondary" className="pointer-coarse:h-11" onClick={copiar}><Copy data-icon="inline-start" aria-hidden="true" />Copiar</Button>
      </div>
      {pronta.respostas.length > 0 && (
        <Grupo titulo="Se a pessoa disser">
          {pronta.respostas.map((r) => <div key={r.disse} className="px-4 py-3 text-[15px] leading-5"><b className="font-semibold">“{textoLiso(r.disse)}”</b><span className="block text-muted-foreground">{textoLiso(r.faca)}</span></div>)}
        </Grupo>
      )}
    </JanelaDaFicha>
  );
}

export function RegistrarAvaliacao({ tarefa, now, gravar, onFeito, onMudou, onFechar }) {
  const hojeDia = diaEmBrasilia(now);
  const [canal, setCanal] = useState('');
  const [resultado, setResultado] = useState('');
  const [dia, setDia] = useState('');
  const [observacao, setObservacao] = useState('');
  const { erro, salvando, enviar } = useEnvio((corpo) => gravar(tarefa, 'avaliacao', corpo), onFeito, onMudou);
  const max = somarDias(hojeDia, DIAS_PARA_AVALIAR);
  const pedeDia = resultado === 'combinou';
  // O campo de data aceita o que se digita: fora do prazo não vale.
  const diaRuim = pedeDia && (!dia || dia < hojeDia || dia > max);
  const falta = !canal ? 'Escolha como foi o contato.' : !resultado ? 'Escolha o que aconteceu.' : diaRuim ? `Escolha um dia até ${ddmm(max)}.` : '';
  return (
    <JanelaDaFicha
      titulo={`Conversa com ${tarefa.nome}`} sub="Avaliação física" Icone={Ruler} assunto="laranja" botao="Registrar" salvandoTexto="Registrando…"
      falta={falta} erro={erro} salvando={salvando} onFechar={onFechar} onVoltar={onFechar}
      onConfirmar={() => enviar({ canal, resultado, ...(pedeDia && { dia }), observacao: observacao.trim() })}
    >
      <ComoFoi canal={canal} setCanal={setCanal} />
      <Grupo titulo="O que aconteceu" falta={!resultado}>
        {RESULTADOS_DA_AVALIACAO.map((r) => <Opcao key={r.id} fica nome={r.nome} nota={r.nota} ligada={resultado === r.id} onClick={() => setResultado(r.id)} />)}
      </Grupo>
      {pedeDia && (
        <div data-falta={diaRuim || undefined} className="flex items-center justify-between gap-4 px-1">
          <span className="text-[14px] font-semibold">Dia da avaliação</span>
          <DiaDaJanela nome="Dia da avaliação" valor={dia} onMudar={setDia} hoje={hojeDia} min={hojeDia} max={max} />
        </div>
      )}
      <CampoDaJanela Como="textarea" nome="Anotação" rows={3} maxLength={500} placeholder="Opcional" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
    </JanelaDaFicha>
  );
}
