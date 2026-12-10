// Os registros de aula experimental e de visita (stronix_aulas) dos próximos
// dias, ao vivo, para o Agendar fechar o horário ocupado na hora
// (src/lib/agenda/horariosExp.js). Só lê com `enabled`: a ficha liga quando a
// academia tem horários e o Agendar está aberto. Range de campo único
// (scheduledFor), índice automático.
//
// Devolve null enquanto a primeira leitura não chegou, e [] quando falha (com
// `erro`), para o Agendar dizer que não deu para ler, nunca "tudo livre".
import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { appId, AULAS_PATH } from '../lib/firebase.js';

const DIAS = 22;

export function useRegistrosDosHorarios({ db, enabled }) {
  const [estado, setEstado] = useState({ chave: null, registros: null, erro: null });
  const ligado = Boolean(enabled && db);
  // A janela começa no início de hoje; muda só quando o dia vira.
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const inicioMs = hoje.getTime();
  const chave = ligado ? `${appId}|${inicioMs}` : null;

  useEffect(() => {
    if (!chave) return undefined;
    const ini = new Date(inicioMs);
    const fim = new Date(inicioMs); fim.setDate(fim.getDate() + DIAS);
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', AULAS_PATH),
      where('scheduledFor', '>=', ini),
      where('scheduledFor', '<', fim),
    );
    return onSnapshot(
      q,
      (snap) => setEstado({ chave, registros: snap.docs.map((d) => ({ id: d.id, ...d.data() })), erro: null }),
      (e) => { console.error('useRegistrosDosHorarios', e); setEstado({ chave, registros: [], erro: e }); },
    );
  }, [chave, db, inicioMs]);

  if (!chave || estado.chave !== chave) return { registros: null, erro: null };
  return { registros: estado.registros, erro: estado.erro };
}
