// As contas da Meta diária do professor: quem está no Agora, a fila, o Pular, as
// abas Faltosos e Em risco e os textos. Dividido pela tela do Stronilead
// (ProfessorMetaScreen) e pela da STRONIX Gestão.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { hojeEmBrasilia, ddmm, diaEmBrasilia } from '../lib/faltosos/dias.js';
import { pendentesDe, pendentesDeRisco, feitosDaSemana, inicioDosFeitos, ultimoContatoDe } from '../lib/faltosos/metaProfessor.js';

const DIA_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaDaSemana = (dia) => DIA_SEMANA[new Date(`${dia}T12:00:00`).getDay()];
const dataDe = (v) => (v?.toDate ? v.toDate() : v);

export function useMetaDoProfessor({ now, estados, leadsById, ultimaImportacao, ultimaContaCatraca = null, saudacao, nomeVisto, gestorVendo }) {
  const hojeDia = hojeEmBrasilia(now);
  const [pulados, setPulados] = useState([]);
  const [agoraId, setAgoraId] = useState(null);
  const [troca, setTroca] = useState(null);
  const [registrando, setRegistrando] = useState(null);
  // A aba da barra "Foco em": Faltosos ou Em risco. Sem escolha, abre em
  // Faltosos, ou em Em risco quando não há faltoso pendente.
  const [aba, setAba] = useState(null);
  const agoraRef = useRef(null);
  const nomeDe = (id) => leadsById.get(id)?.name || '';

  const faltosos = useMemo(() => pendentesDe(estados, hojeDia, (id) => leadsById.get(id)?.name || ''), [estados, hojeDia, leadsById]);
  const emRisco = useMemo(() => pendentesDeRisco(estados, (id) => leadsById.get(id)?.name || ''), [estados, leadsById]);
  const foco = aba ?? (faltosos.length || !emRisco.length ? 'faltosos' : 'risco');
  const pendentes = useMemo(() => {
    const ordem = foco === 'risco' ? emRisco : faltosos;
    return [...ordem.filter((d) => !pulados.includes(d.id)), ...ordem.filter((d) => pulados.includes(d.id))];
  }, [foco, faltosos, emRisco, pulados]);
  const feitos = useMemo(
    () => feitosDaSemana(estados, inicioDosFeitos({ ultimaImportacao, ultimaContaCatraca }, hojeDia)),
    [estados, ultimaImportacao, ultimaContaCatraca, hojeDia],
  );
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

  const total = faltosos.length + emRisco.length + feitos.length;
  const titulo = gestorVendo ? `Meta diária de ${nomeVisto}` : `${saudacao}, ${nomeVisto}`;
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
    hojeDia, registrando, setRegistrando, agoraRef, nomeDe, faltosos, emRisco, foco, feitos, agora, fila, troca, trocar, trocarAba, total, titulo,
    linhaImport, ultimoContato, vazio,
  };
}
