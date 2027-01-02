// A Meta do Coordenador e a do Gestor: a leitura, o Agora e as contas. Cada
// leitura passa pela base de clientes inteira, então a volta à tela em até 5
// minutos usa a última, e gravar lê de novo.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { lerMetaDaCoordenacao } from '../lib/coordenacaoApi.js';
import { emAndamento, gruposDaMeta, montarEquipe, numerosDaSemana, precisaDeVoce, progressoDaSemana } from '../lib/metaCoordenacao.js';

const VALE_MS = 5 * 60 * 1000;
const guardada = { chave: null, em: 0, dados: null };
export const esquecerMetaDaCoordenacao = () => { guardada.chave = null; guardada.dados = null; };
const daMemoria = (chave) => (guardada.chave === chave && Date.now() - guardada.em < VALE_MS ? guardada.dados : null);

const marca = (i) => `${i.leadId}|${i.chave}`;
const idDaTarefa = (t) => t.id ?? t.leadId;
const NENHUM = [];

// `avaliacoes` são as tarefas do STRONIX Coach, lidas e gravadas à parte.
export function useMetaDaCoordenacao({ chave, gestor, listenersActive, professores, grupo, avaliacoes = NENHUM }) {
  const [lido, setLido] = useState(() => ({ dados: daMemoria(chave), erro: '', saiu: NENHUM }));
  const [volta, setVolta] = useState(0);
  const { dados, erro, saiu } = lido;

  useEffect(() => {
    if (!listenersActive || (volta === 0 && daMemoria(chave))) return undefined;
    let valendo = true;
    lerMetaDaCoordenacao().then((novo) => {
      Object.assign(guardada, { chave, em: Date.now(), dados: novo });
      if (valendo) setLido({ dados: novo, erro: '', saiu: NENHUM });
    }, (e) => { if (valendo) setLido((l) => ({ ...l, erro: e.message })); });
    return () => { valendo = false; };
  }, [chave, listenersActive, volta]);

  const contas = useMemo(() => {
    if (!dados) return null;
    const itens = dados.itens.filter((i) => !saiu.includes(marca(i)));
    const { equipe, semProfessor } = montarEquipe({ ...dados.turma, time: dados.time, professores, hoje: dados.hoje });
    const grupos = gruposDaMeta(itens);
    return {
      grupos: { ...grupos, voce: gestor ? precisaDeVoce(itens, { equipe, semProfessor }) : NENHUM },
      equipe, semana: numerosDaSemana(dados.time, dados.turma.feitos), progresso: progressoDaSemana(dados.time, grupos),
      esperando: emAndamento(itens, dados.esperando),
    };
  }, [dados, saiu, professores, gestor]);

  // O Agora fica parado: só muda pela fila, pelo Pular ou quando a tarefa sai.
  const [porGrupo, setPorGrupo] = useState({});
  const [pulados, setPulados] = useState(NENHUM);
  const [troca, setTroca] = useState(null);
  const agoraRef = useRef(null);
  const base = (grupo === 'avaliacoes' ? avaliacoes : contas?.grupos[grupo]) ?? NENHUM;
  const ordem = [...base.filter((t) => !pulados.includes(idDaTarefa(t))), ...pulados.map((id) => base.find((t) => idDaTarefa(t) === id)).filter(Boolean)];
  const agoraId = porGrupo[grupo] ?? null;
  const guardar = (id, g = grupo) => setPorGrupo((p) => ({ ...p, [g]: id }));
  if (ordem[0] && !ordem.some((t) => idDaTarefa(t) === agoraId)) guardar(idDaTarefa(ordem[0]));
  const agora = ordem.find((t) => idDaTarefa(t) === agoraId) ?? ordem[0] ?? null;
  const fila = ordem.filter((t) => t !== agora);
  useLayoutEffect(() => { if (troca) agoraRef.current?.focus(); }, [troca]);
  const trocar = (id, pulando = false) => {
    if (!agora || !id) return;
    const saindo = idDaTarefa(agora);
    if (pulando) setPulados((p) => [...p.filter((x) => x !== saindo), saindo]);
    setTroca((t) => ({ saiu: saindo, n: (t?.n || 0) + 1 }));
    guardar(id);
  };

  return {
    dados, erro, carregando: !dados && !erro, ...contas, agora, fila, troca, agoraRef, trocar,
    // Abre uma tarefa de outro grupo; quem troca o grupo é a tela.
    irPara: (g, id) => { guardar(id, g); setTroca((t) => ({ saiu: null, n: (t?.n || 0) + 1 })); },
    limparTroca: () => setTroca(null),
    // A tarefa sai da tela na hora, e a leitura nova confere.
    tirar: (item) => setLido((l) => ({ ...l, saiu: [...l.saiu, marca(item)] })),
    atualizar: () => { esquecerMetaDaCoordenacao(); setLido((l) => ({ ...l, erro: '' })); setVolta((v) => v + 1); },
  };
}
