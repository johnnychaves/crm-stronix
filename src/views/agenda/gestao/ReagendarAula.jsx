// Reagendar pela Agenda diária: escolhe a nova aula da mesma modalidade, nesta
// semana ou na outra, e as duas mudam de uma vez no servidor (api/_aulaDaEquipe.js).
// Quem diz o que cabe é o servidor, com as contas do Marcar.
import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { lerDestinos, pedirReagendar } from '../../../lib/agenda/aulaDaEquipeApi.js';
import { erroConhecido, fraseDoErro } from '../../../lib/agenda/errosDaAgenda.js';
import { segundaDe } from '../../../lib/agenda/semana.js';
import { ddmm, somarDias } from '../../../lib/faltosos/dias.js';
import { Grupo, JanelaDaFicha, Opcao } from '../../ficha/JanelaDaFicha.jsx';
import { Alerta } from './PartesDaAgenda.jsx';

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const diaDaSemana = (dia) => DIAS[new Date(`${dia}T12:00:00Z`).getUTCDay()];
const primeiroNome = (nome) => String(nome || 'Aluno').trim().split(/\s+/)[0];

function notaDe(a, comProfessor) {
  if (!a.pode) return a.texto;
  return [comProfessor && a.professor && `com ${a.professor}`, `${a.ocupadas} de ${a.vagas} vagas`, a.origem === 'reposicao' && 'usa a reposição'].filter(Boolean).join(', ');
}

export function ReagendarAula({ aula, pessoa, modalidade, assunto, nomeNaFila, onFeito, onFechar }) {
  const nome = pessoa.nome || 'Aluno';
  const [tentativa, setTentativa] = useState(0);
  const [lido, setLido] = useState(null);
  const [para, setPara] = useState(null);
  const [gravando, setGravando] = useState(false);
  const [erro, setErro] = useState('');
  const segunda = segundaDe(aula.dia);
  const { chave } = aula;
  const { leadId } = pessoa;

  useEffect(() => {
    let vivo = true;
    Promise.all([segunda, somarDias(segunda, 7)].map((s) => lerDestinos({ chave, leadId, segunda: s }))).then(
      ([esta, outra]) => { if (vivo) setLido({ noPrazo: esta.noPrazo, aviso: esta.aviso, semanas: [esta.aulas, outra.aulas] }); },
      (e) => { if (!erroConhecido(e)) console.error(e); if (vivo) setLido({ erro: fraseDoErro(e) }); },
    );
    return () => { vivo = false; };
  }, [chave, leadId, segunda, tentativa]);

  const semanas = lido?.semanas ?? [];
  const todas = semanas.flat();
  const comProfessor = new Set(todas.map((a) => a.professor)).size > 1;
  const nova = todas.find((a) => a.chave === para && a.pode);

  async function gravar() {
    if (gravando || !nova) return;
    setGravando(true);
    setErro('');
    try {
      const r = await pedirReagendar({ chave, para: nova.chave, leadId, foraDoPrazo: !lido.noPrazo });
      const subiu = r.subiu && nomeNaFila?.(r.subiu.leadId);
      onFeito([
        `${primeiroNome(nome)} foi para ${diaDaSemana(nova.dia).toLowerCase()}, ${ddmm(nova.dia)} às ${nova.inicio}.`,
        r.subiu && `${subiu ? primeiroNome(subiu) : 'O primeiro da fila'} entrou na vaga que abriu.`,
        r.filaFalhou && 'Não deu para conferir a fila. A vaga ficou aberta.',
      ].filter(Boolean).join(' '));
    } catch (e) {
      if (!erroConhecido(e)) console.error(e);
      setErro(fraseDoErro(e));
      setGravando(false);
      // O que mudou no meio (a vaga, o prazo, a própria aula) aparece na lista de novo.
      setPara(null);
      setTentativa((n) => n + 1);
    }
  }

  return (
    <JanelaDaFicha
      titulo={`Reagendar ${nome}`} sub={`Sai de ${modalidade}, ${diaDaSemana(aula.dia).toLowerCase()}, ${ddmm(aula.dia)} às ${aula.inicio}`} assunto={assunto} Icone={CalendarClock}
      botao="Reagendar" falta={nova ? '' : 'Escolha a nova aula'} salvando={gravando} salvandoTexto="Reagendando…" erro={erro}
      nota="Troca as duas aulas de uma vez. Se a nova não couber, a vaga de agora continua."
      voltar="Cancelar" onVoltar={onFechar} onFechar={onFechar} onConfirmar={gravar} acima
    >
      {!lido && <p role="status" className="px-1 text-[15px] text-muted-foreground">Procurando as aulas…</p>}
      {lido?.erro && (
        <div className="flex flex-col items-start gap-3">
          <Alerta assunto="grave">{lido.erro}</Alerta>
          <Button size="lg" variant="secondary" onClick={() => { setLido(null); setTentativa((n) => n + 1); }}>Tentar de novo</Button>
        </div>
      )}
      {lido?.semanas && !lido.noPrazo && lido.aviso && <Alerta>{lido.aviso}</Alerta>}
      {lido?.semanas && todas.length === 0 && <p className="px-1 text-[15px] text-muted-foreground">{`Não há outra aula de ${modalidade} nesta semana nem na seguinte.`}</p>}
      {semanas.map((aulas, i) => aulas.length > 0 && (
        <Grupo key={i} titulo={i ? 'Na semana seguinte' : 'Na mesma semana'} falta={!nova}>
          {aulas.map((a) => (
            <Opcao
              key={a.chave} fica nome={`${diaDaSemana(a.dia)}, ${ddmm(a.dia)} às ${a.inicio}`} nota={notaDe(a, comProfessor)}
              ligada={para === a.chave} desligada={!a.pode} onClick={() => { setPara(a.chave); setErro(''); }}
            />
          ))}
        </Grupo>
      ))}
    </JanelaDaFicha>
  );
}
