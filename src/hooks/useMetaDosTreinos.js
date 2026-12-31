// Os treinos, as mensagens e as avaliações que o STRONIX Coach manda para a
// Meta diária. Não é ao vivo: lê na abertura, a cada gravação e na volta à
// janela depois de 5 minutos, que é quanto a última leitura vale.
import { useEffect, useMemo, useState } from 'react';
import { gravarNaMetaDosTreinos, lerMetaDosTreinos } from '../lib/metaTreinosApi.js';
import { gruposDosTreinos } from '../lib/metaTreinos.js';
import { useLeadsPorId } from './useLeadsPorId.js';

const VALE_MS = 5 * 60 * 1000;
const guardada = { chave: null, em: 0, dados: null };
export const esquecerMetaDosTreinos = () => { guardada.chave = null; guardada.dados = null; };
const daMemoria = (chave) => (guardada.chave === chave && Date.now() - guardada.em < VALE_MS ? guardada.dados : null);

const NENHUM = [];

// `quem` separa a memória por academia e pessoa. `professorId` null é a
// academia inteira, com as avaliações (coordenação e gestor).
export function useMetaDosTreinos({ db, quem, professorId = null, listenersActive }) {
  const chave = `${quem}:${professorId ?? ''}`;
  const [lido, setLido] = useState(() => ({ dados: daMemoria(chave), erro: '', saiu: NENHUM }));
  const [volta, setVolta] = useState(0);
  const { dados, erro, saiu } = lido;

  useEffect(() => {
    if (!listenersActive || daMemoria(chave)) return undefined;
    let valendo = true;
    lerMetaDosTreinos(professorId).then((novo) => {
      Object.assign(guardada, { chave, em: Date.now(), dados: novo });
      if (valendo) setLido({ dados: novo, erro: '', saiu: NENHUM });
    }, (e) => { if (valendo) setLido((l) => ({ ...l, erro: e.message })); });
    return () => { valendo = false; };
  }, [chave, professorId, listenersActive, volta]);

  useEffect(() => {
    if (!listenersActive) return undefined;
    const conferir = () => { if (!daMemoria(chave)) setVolta((v) => v + 1); };
    window.addEventListener('focus', conferir);
    return () => window.removeEventListener('focus', conferir);
  }, [chave, listenersActive]);

  const grupos = useMemo(() => gruposDosTreinos(dados?.tarefas, saiu), [dados, saiu]);
  // Da academia inteira só as avaliações aparecem: o resto não gasta leitura.
  const ids = useMemo(
    () => (dados?.tarefas ?? NENHUM).filter((t) => professorId || t.grupo === 'avaliacoes').map((t) => t.leadId),
    [dados, professorId],
  );
  const leads = useLeadsPorId({ db, ids, enabled: listenersActive });

  const atualizar = () => { esquecerMetaDosTreinos(); setLido((l) => ({ ...l, erro: '' })); setVolta((v) => v + 1); };
  return {
    // Desligado só quando o Coach disse que não existe para esta academia.
    ligado: dados?.ligado !== false,
    pronto: Boolean(dados), erro, grupos, leads, feitos: dados?.feitos ?? NENHUM, roteiros: dados?.roteiros ?? null, coach: dados?.coach ?? '',
    atualizar,
    // A tarefa feita sai da tela na hora, e a lista é relida. Se a releitura
    // falhar, ela continua fora.
    gravar: async (tarefa, tipo, corpo) => {
      const r = await gravarNaMetaDosTreinos({ leadId: tarefa.leadId, professorId, tipo, dados: corpo });
      setLido((l) => ({ ...l, saiu: [...l.saiu, tarefa.id] }));
      atualizar();
      return r;
    },
  };
}
