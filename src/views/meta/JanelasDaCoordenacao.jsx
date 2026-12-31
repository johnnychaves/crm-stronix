// As janelas da Meta da coordenação e do gestor: registrar a conversa com o
// aluno, pedir algo ao gestor e decidir.
import { useState } from 'react';
import { MessageCircle, Scale, Send } from 'lucide-react';
import { DECISOES, NOME_DA_AREA, RESULTADOS_DA_COORDENACAO } from '../../lib/coordenacao.js';
import { decidirPedido, registrarConversa } from '../../lib/coordenacaoApi.js';
import { ddmm } from '../../lib/faltosos/dias.js';
import { CANAIS } from '../../lib/faltosos/metaProfessor.js';
import { decisoesDe, pedidoPendente } from '../../lib/metaCoordenacao.js';
import { faltaFrase, MOMENTOS, opcoesDe, OUTRO_PEDE_FRASE } from '../../lib/motivos.js';
import { CampoDaJanela, Pilulas } from '../ficha/CamposDaJanela.jsx';
import { Grupo, JanelaDaFicha, Opcao } from '../ficha/JanelaDaFicha.jsx';

const CANAIS_DA_TELA = CANAIS.map((c) => [c.id, c.label]);
const MOTIVOS_DA_TELA = opcoesDe('renovar').map((m) => [m.id, m.label]);

// O que acontece depois de cada resposta.
function depoisDe(area, r) {
  if (r.id === 'vai_renovar') return 'O consultor recebe a tarefa na Meta dele';
  if (r.id === 'trancar' || r.id === 'encerrar') return 'O consultor recebe a tarefa de fazer no contrato';
  if (r.id === 'ficou') return 'Você confere de novo em 15 dias';
  if (r.id === 'nao_quer') return 'Sai da lista, com o motivo na ficha';
  if (r.id === 'nao_respondeu') return area === 'cancelamento' ? 'Volta em 2 dias. Na terceira vez, vai para o gestor' : `Volta em ${r.volta} dias`;
  return `Volta para a sua lista em ${r.volta} dias`;
}

// O envio das três janelas: grava, tira a tarefa da tela e fecha; o que falhou
// fica escrito na janela. Aluno que mudou em outra tela relê a lista.
function useEnvio(gravar, onFeito, onMudou) {
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const enviar = async (dados) => {
    if (salvando) return;
    setSalvando(true);
    setErro('');
    try { onFeito(await gravar(dados)); } catch (e) { setErro(e.message); setSalvando(false); if (e.mudou) onMudou?.(); }
  };
  return { erro, salvando, enviar };
}

function ComoFoi({ canal, setCanal }) {
  return (
    <section data-falta={canal ? undefined : true}>
      <h3 className="px-1 pb-2 text-[14px] font-semibold">Como foi o contato</h3>
      <Pilulas nome="Como foi o contato" itens={CANAIS_DA_TELA} valor={canal} onMudar={setCanal} />
    </section>
  );
}

export function RegistrarConversa({ item, onFeito, onMudou, onFechar }) {
  const [canal, setCanal] = useState('');
  const [resultado, setResultado] = useState('');
  const [motivo, setMotivo] = useState('');
  const [observacao, setObservacao] = useState('');
  const { erro, salvando, enviar } = useEnvio(registrarConversa, onFeito, onMudou);
  const pedeMotivo = resultado === 'nao_quer';
  const pedeFrase = pedeMotivo && faltaFrase(motivo, observacao);
  const falta = !canal ? 'Escolha como foi o contato.' : !resultado ? 'Escolha o que aconteceu.' : pedeMotivo && !motivo ? 'Escolha o motivo.' : pedeFrase ? OUTRO_PEDE_FRASE : '';
  return (
    <JanelaDaFicha
      titulo={`Conversa com ${item.nome}`} sub={NOME_DA_AREA[item.area]} Icone={MessageCircle} assunto="laranja"
      botao="Registrar" salvandoTexto="Registrando…" falta={falta} erro={erro} salvando={salvando} onFechar={onFechar} onVoltar={onFechar}
      onConfirmar={() => enviar({ leadId: item.leadId, area: item.area, chave: item.chave, canal, resultado, observacao: observacao.trim(), ...(pedeMotivo ? { motivo } : {}) })}
    >
      <ComoFoi canal={canal} setCanal={setCanal} />
      <Grupo titulo="O que aconteceu" falta={!resultado}>
        {RESULTADOS_DA_COORDENACAO[item.area].map((r) => (
          <Opcao key={r.id} fica nome={r.label} nota={depoisDe(item.area, r)} ligada={resultado === r.id} onClick={() => setResultado(r.id)} />
        ))}
      </Grupo>
      {pedeMotivo && (
        <section data-falta={motivo ? undefined : true}>
          <h3 className="px-1 pb-2 text-[14px] font-semibold">{MOMENTOS.renovar.pergunta}</h3>
          <Pilulas nome={MOMENTOS.renovar.pergunta} itens={MOTIVOS_DA_TELA} valor={motivo} onMudar={setMotivo} />
        </section>
      )}
      <div data-falta={pedeFrase || undefined}>
        <CampoDaJanela Como="textarea" nome="Anotação" rows={3} maxLength={500} placeholder={pedeFrase ? 'O que aconteceu, em uma frase' : 'Opcional. Fica na ficha do aluno'} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
      </div>
    </JanelaDaFicha>
  );
}

// O pedido ao gestor é uma conversa em que o aluno ficou de pensar.
export function PedirAoGestor({ item, onFeito, onMudou, onFechar }) {
  const [canal, setCanal] = useState('');
  const [pedido, setPedido] = useState('');
  const { erro, salvando, enviar } = useEnvio(registrarConversa, onFeito, onMudou);
  const falta = !canal ? 'Escolha como foi o contato.' : !pedido.trim() ? 'Escreva o que você quer oferecer.' : '';
  return (
    <JanelaDaFicha
      titulo="Pedir ao gestor" sub={`Sobre ${item.nome}`} Icone={Send} assunto="laranja" botao="Enviar pedido" salvandoTexto="Enviando…"
      falta={falta} nota="O aluno espera a resposta do gestor, e volta para a sua lista com ela." erro={erro} salvando={salvando} onFechar={onFechar} onVoltar={onFechar}
      onConfirmar={() => enviar({ leadId: item.leadId, area: item.area, chave: item.chave, canal, resultado: 'pensando', observacao: '', pedirAoGestor: pedido.trim() })}
    >
      <ComoFoi canal={canal} setCanal={setCanal} />
      <div data-falta={pedido.trim() ? undefined : true}>
        <CampoDaJanela Como="textarea" nome="O que você quer oferecer" rows={4} maxLength={300} placeholder="Ex.: um mês sem cobrar para ficar" value={pedido} onChange={(e) => setPedido(e.target.value)} />
      </div>
    </JanelaDaFicha>
  );
}

const NOTA_DA_DECISAO = {
  sim: 'A coordenação volta a conversar com o aluno',
  nao: 'A coordenação tenta segurar sem essa oferta',
  tentar: 'Mais uma rodada de conversa',
  encerrar: 'O consultor recebe a tarefa de cancelar o contrato',
};

export function DecidirPedido({ item, onFeito, onMudou, onFechar }) {
  const [decisao, setDecisao] = useState('');
  const [resposta, setResposta] = useState('');
  const { erro, salvando, enviar } = useEnvio(decidirPedido, onFeito, onMudou);
  const pediu = pedidoPendente(item);
  return (
    <JanelaDaFicha
      titulo={`Decidir sobre ${item.nome}`} Icone={Scale} assunto="laranja" botao="Enviar resposta" salvandoTexto="Enviando…"
      sub={pediu ? [pediu.por && `Pedido de ${pediu.por}`, pediu.dia && `em ${ddmm(pediu.dia)}`].filter(Boolean).join(', ') : 'Não respondeu à coordenação'}
      falta={decisao ? '' : 'Escolha a resposta.'} nota="A coordenação vê a sua resposta na Meta dela." erro={erro} salvando={salvando} onFechar={onFechar} onVoltar={onFechar}
      onConfirmar={() => enviar({ leadId: item.leadId, chave: item.chave, decisao, resposta: resposta.trim() })}
    >
      {pediu && <blockquote className="rounded-[20px] bg-muted px-4 py-3.5 text-[16px] leading-6">{pediu.texto}</blockquote>}
      <Grupo titulo="Sua resposta" falta={!decisao}>
        {decisoesDe(item).map((id) => <Opcao key={id} fica nome={DECISOES[id]} nota={NOTA_DA_DECISAO[id]} ligada={decisao === id} onClick={() => setDecisao(id)} />)}
      </Grupo>
      <CampoDaJanela Como="textarea" nome="Recado" rows={3} maxLength={300} placeholder="Opcional" value={resposta} onChange={(e) => setResposta(e.target.value)} />
    </JanelaDaFicha>
  );
}
