// Leads e alunos → Ritmo do atendimento: os dias em que a equipe é cobrada, a
// prospecção de cada consultor e quando um lead vira atrasado.
import { useRitmo } from '../../../hooks/useRitmo.js';
import { DIA, DIAS_DA_SEMANA } from '../estilos.js';
import { Bloco, CampoQueGrava, Linha } from '../pecas.jsx';

const DIAS = [
  ['D', 'Domingo'], ['S', 'Segunda'], ['T', 'Terça'], ['Q', 'Quarta'], ['Q', 'Quinta'], ['S', 'Sexta'], ['S', 'Sábado'],
];

export function RitmoPagina({ db, usersList, metaWeekdays }) {
  const { slaOverdueDays, sellers, activeDays, toggleWeekday, saveSla, saveUserTarget } = useRitmo({ db, usersList, metaWeekdays });
  return (
    <>
      <Bloco solto nome="Dias de meta" ajuda="Nos outros dias ninguém é cobrado.">
        <div role="group" aria-label="Dias de meta" className={DIAS_DA_SEMANA}>
          {DIAS.map(([letra, nome], i) => {
            const ligado = activeDays.includes(i);
            return (
              <button
                key={nome} type="button" aria-label={nome} aria-pressed={ligado} onClick={() => toggleWeekday(i)}
                className={DIA}
              >
                {letra}
              </button>
            );
          })}
        </div>
      </Bloco>

      <Bloco nome="Contatos novos por dia" ajuda="A meta de prospecção de cada consultor. Em branco, fica desligada.">
        {sellers.length === 0 && <p className="py-3 text-[15px] text-muted-foreground">Ninguém da equipe atende leads ainda.</p>}
        {sellers.map((u) => (
          <Linha key={u.id} nome={u.name}>
            <CampoQueGrava
              numero nome={`Contatos novos de ${u.name}`} sufixo="por dia" placeholder="0"
              valor={u.dailyVolumeTarget ? String(u.dailyVolumeTarget) : ''} gravar={(t) => saveUserTarget(u, t)}
            />
          </Linha>
        ))}
      </Bloco>

      <Bloco nome="Lead parado">
        <Linha nome="Avisar depois de" ajuda="A Meta diária marca em vermelho.">
          <CampoQueGrava
            numero nome="Avisar depois de" sufixo="dias"
            valor={String(slaOverdueDays ?? '')} gravar={(t) => saveSla(Math.floor(Number(t)))}
          />
        </Linha>
      </Bloco>
    </>
  );
}
