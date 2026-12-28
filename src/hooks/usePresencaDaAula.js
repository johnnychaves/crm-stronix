// A chamada de uma aula da Agenda diária: a catraca deixa a lista pronta, e quem
// confirma toca só no que mudou. Regras em src/lib/agenda/presenca.js; gravação
// em api/_aulaPresenca.js.
import { useEffect, useRef, useState } from 'react';
import { alunosDaAula } from '../lib/agenda/presenca.js';
import { confirmarPresenca, lerChegadas } from '../lib/agenda/presencaApi.js';

export function usePresencaDaAula({ aula, onPronto }) {
  const [catraca, setCatraca] = useState(null);
  const [erroCatraca, setErroCatraca] = useState(false);
  // Só o que a pessoa tocou. Sem toque, vale a confirmação de antes ou a catraca.
  const [toques, setToques] = useState({});
  const [extras, setExtras] = useState([]);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState(null);
  const vivo = useRef(true);
  const { chave } = aula;
  const alunos = alunosDaAula(aula);

  useEffect(() => {
    vivo.current = true;
    lerChegadas(chave)
      .then((r) => { if (vivo.current) setCatraca(r); })
      .catch(() => { if (vivo.current) setErroCatraca(true); });
    return () => { vivo.current = false; };
  }, [chave]);

  const lendo = !catraca && !erroCatraca;
  const hora = (r) => catraca?.chegadas?.[r.leadId] ?? r.chegou ?? null;
  const fez = (r) => toques[r.leadId] ?? (aula.concluidaEm && r.status !== 'marcada' ? r.status === 'presente' : Boolean(hora(r)));
  const novos = extras.filter((e) => !alunos.some((r) => r.leadId === e.leadId));
  const presentes = alunos.filter(fez);
  const faltas = alunos.length - presentes.length;
  const total = presentes.length + novos.length;
  const semCatraca = erroCatraca || (catraca && !catraca.catraca?.emDia);

  async function confirmar() {
    if (gravando || lendo) return;
    setGravando(true);
    setErro(null);
    try {
      await confirmarPresenca({
        chave,
        presentes: presentes.map((r) => r.leadId),
        faltas: alunos.filter((r) => !fez(r)).map((r) => r.leadId),
        extras: novos.map((e) => e.leadId),
      });
      if (vivo.current) onPronto();
    } catch (e) {
      if (vivo.current) { setErro(e.message); setGravando(false); }
    }
  }

  const alternar = (r) => setToques((t) => ({ ...t, [r.leadId]: !fez(r) }));
  const porExtra = (e) => setExtras((l) => [...l, e]);
  const tirarExtra = (e) => setExtras((l) => l.filter((x) => x.leadId !== e.leadId));
  return { alunos, novos, lendo, hora, fez, alternar, porExtra, tirarExtra, total, faltas, semCatraca, gravando, erro, confirmar };
}
