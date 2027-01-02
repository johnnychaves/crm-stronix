// As contas da Meta diária do professor: quem está no Agora, a fila, o Pular, os
// grupos (faltosos, em risco e, com o STRONIX Coach ligado, mensagens e treinos)
// e os textos. Quem desenha é a MetaDoProfessorGestao.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { hojeEmBrasilia, ddmm, diaEmBrasilia } from '../lib/faltosos/dias.js';
import { pendentesDe, pendentesDeRisco, feitosDaSemana, inicioDosFeitos, ultimoContatoDe } from '../lib/faltosos/metaProfessor.js';
import { GRUPOS_DO_PROFESSOR } from '../lib/metaTreinos.js';

const DIA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaDaSemana = (dia) => DIA_SEMANA[new Date(`${dia}T12:00:00`).getDay()];
const dataDe = (v) => (v?.toDate ? v.toDate() : v);

const NENHUM = [];

// `treinos` são as tarefas do Coach por grupo, e `feitosDoCoach`, o que já foi
// feito lá na semana; sem o Coach, null.
export function useMetaDoProfessor({ now, estados, leadsById, ultimaImportacao, ultimaContaCatraca = null, treinos = null, feitosDoCoach = NENHUM, carregando = false }) {
  const hojeDia = hojeEmBrasilia(now);
  const [pulados, setPulados] = useState([]);
  const [agoraId, setAgoraId] = useState(null);
  const [troca, setTroca] = useState(null);
  const [registrando, setRegistrando] = useState(null);
  // O grupo da barra "Foco em". Sem escolha, abre no primeiro com pendência, e
  // fica nele até acabar: a tarefa nova de outro grupo não troca a tela sozinha.
  const [aba, setAba] = useState(null);
  const [aberto, setAberto] = useState(null);
  const agoraRef = useRef(null);
  const nomeDe = (id) => leadsById.get(id)?.name || '';

  const faltosos = useMemo(() => pendentesDe(estados, hojeDia, (id) => leadsById.get(id)?.name || ''), [estados, hojeDia, leadsById]);
  const emRisco = useMemo(() => pendentesDeRisco(estados, (id) => leadsById.get(id)?.name || ''), [estados, leadsById]);
  const grupos = useMemo(
    () => ({ faltosos, risco: emRisco, mensagens: treinos?.mensagens ?? NENHUM, vencidos: treinos?.vencidos ?? NENHUM, vencer: treinos?.vencer ?? NENHUM }),
    [faltosos, emRisco, treinos],
  );
  const foco = aba ?? (aberto && grupos[aberto].length ? aberto : GRUPOS_DO_PROFESSOR.find((g) => grupos[g].length)) ?? 'faltosos';
  if (!aba && !carregando && foco !== aberto) setAberto(foco);
  const pendentes = useMemo(() => {
    const ordem = grupos[foco];
    return [...ordem.filter((d) => !pulados.includes(d.id)), ...ordem.filter((d) => pulados.includes(d.id))];
  }, [foco, grupos, pulados]);
  const contatos = useMemo(
    () => feitosDaSemana(estados, inicioDosFeitos({ ultimaImportacao, ultimaContaCatraca }, hojeDia)),
    [estados, ultimaImportacao, ultimaContaCatraca, hojeDia],
  );
  const feitos = useMemo(() => [...contatos.map((d) => ({ id: d.chaveFeito, contato: d })), ...feitosDoCoach.map((f) => ({ id: f.id, coach: f }))], [contatos, feitosDoCoach]);
  // O Agora só muda por ação da pessoa: sem escolha (ou com o aluno já feito), fixa o primeiro da ordem.
  // Ajuste de estado no render, para a ordem mudar depois (nomes que chegam, nova leitura) sem trocar o Agora.
  if (pendentes[0] && !pendentes.some((d) => d.id === agoraId)) setAgoraId(pendentes[0].id);
  const agora = pendentes.find((d) => d.id === agoraId) || pendentes[0] || null;
  const fila = pendentes.filter((d) => d !== agora);

  useLayoutEffect(() => { if (troca) agoraRef.current?.focus(); }, [troca]);

  const trocar = (id, pulando = false) => {
    if (!agora || !id) return;
    if (pulando) setPulados((p) => [...p.filter((x) => x !== agora.id), agora.id]);
    setTroca((t) => ({ saiu: agora.id, n: (t?.n || 0) + 1 }));
    setAgoraId(id);
  };

  const trocarAba = (v) => { setAba(v); setTroca(null); };

  const total = Object.values(grupos).reduce((n, g) => n + g.length, feitos.length);
  const linhaImport = ultimaContaCatraca
    ? 'Faltosos pela catraca, contados todo dia de manhã.'
    : ultimaImportacao?.dataFaltantes
    ? `Faltosos da semana, da importação de ${diaDaSemana(ultimaImportacao.dataFaltantes)}, ${ddmm(ultimaImportacao.dataFaltantes)}.`
    : 'Sua lista de faltosos aparece aqui depois da primeira importação.';
  const ultimoContato = (d) => {
    const t = ultimoContatoDe(d);
    return t ? { canal: t.canal, resultado: t.resultado, por: t.feitaPorNome, dia: ddmm(diaEmBrasilia(dataDe(t.feitaEm))) } : null;
  };
  // O vazio da aba Faltosos diz de onde vem a próxima lista.
  const vazio = ultimaContaCatraca
    ? { titulo: 'Ninguém para chamar agora', texto: 'A catraca conta os faltosos todo dia de manhã.' }
    : ultimaImportacao?.dataFaltantes
    ? { titulo: 'Tudo feito nesta semana', texto: 'A próxima lista chega com a importação de segunda.' }
    : { titulo: 'Nenhum faltoso ainda', texto: 'A lista aparece depois da primeira importação.' };

  return {
    hojeDia, registrando, setRegistrando, agoraRef, nomeDe, grupos, faltosos, foco, feitos, agora, fila, troca, trocar, trocarAba, total,
    linhaImport, ultimoContato, vazio,
  };
}
