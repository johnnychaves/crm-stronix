import { useId } from 'react';
import { TrendingDown } from 'lucide-react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { appId, CONFIG_PATH, CONFIG_FALTOSOS_ID } from '../../lib/firebase.js';
import { configDasTelas } from '../../lib/faltosos/configFaltosos.js';
import { normalizarRisco } from '../../lib/faltosos/risco.js';
import { validarCampoDoRisco } from '../../lib/faltosos/configuracoes.js';
import { importaFaltosos } from '../../lib/faltosos/abaFaltosos.js';
import { useGeneralConfig } from '../../contexts/GeneralConfigContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel } from '../../components/ui/SettingsCard.jsx';

const PROXIMA = 'Vale a partir da próxima conta.';

// Um campo numérico: rótulo, o número com a unidade e a explicação. Salva ao
// sair do campo, como a janela do urgente; o valor recusado volta ao salvo.
function CampoDoRisco({ rotulo, valor, unidade, ajuda, onSalvar }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[12.5px] font-medium">{rotulo}</label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          key={valor}
          type="number" step="1"
          defaultValue={valor}
          aria-describedby={ajuda ? `${id}-ajuda` : undefined}
          onBlur={(e) => onSalvar(e.currentTarget)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
          className="w-[88px] h-9 px-3 rounded-[10px] text-[12.5px] num text-center bg-muted/60 border border-border outline-none transition focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
        />
        <span className="text-[12.5px] text-muted-foreground">{unidade}</span>
      </div>
      {ajuda && <p id={`${id}-ajuda`} className="text-[11.5px] text-muted-foreground text-pretty">{ajuda}</p>}
    </div>
  );
}

function Grupo({ titulo, hint, children }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 px-5 py-4 border-t border-border">
      <legend className="float-left text-[13px] font-semibold">{titulo}</legend>
      {hint && <p className="clear-left -mt-2 text-[11.5px] text-muted-foreground max-w-[460px] text-pretty">{hint}</p>}
      <div className="clear-left grid gap-4 sm:grid-cols-3">{children}</div>
    </fieldset>
  );
}

// Bloco "Risco de abandono" de Configurações → Metas & ritmo, logo abaixo do
// Faltosos (spec docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md,
// seções 1 e 4). Os limites que a conta diária usa (risco.js), por cima dos
// padrões. Grava stronix_config/faltosos.risco com merge, um campo por vez,
// como o bloco Faltosos; o validarCampoDoRisco recusa o que o normalizarRisco
// trocaria pelo padrão.
//
// Quem vê: o gestor, com o módulo, a configuração lida e o modo catraca
// (ultimaContaCatraca), porque o risco só é medido pela catraca.
export function RiscoPanel({ db, appUser }) {
  const toast = useToast();
  const { faltosos } = useGeneralConfig();
  const { ultimaContaCatraca = null, pronta, erro, risco: lido } = configDasTelas(faltosos);
  if (!importaFaltosos(appUser) || !pronta || erro || !ultimaContaCatraca) return null;
  const risco = normalizarRisco(lido);

  // A ref é montada na hora de gravar, não no render: render não toca no SDK.
  const salvar = (campos) => setDoc(
    doc(db, 'artifacts', appId, 'public', 'data', CONFIG_PATH, CONFIG_FALTOSOS_ID),
    { risco: campos, updatedAt: serverTimestamp() },
    { merge: true }
  );

  const salvarCampo = (campo) => async (el) => {
    const r = validarCampoDoRisco(risco, campo, el.value);
    if (r.erro) {
      toast.warning(r.erro);
      el.value = String(risco[campo]);
      return;
    }
    if (r.valor === risco[campo]) return;
    try {
      await salvar({ [campo]: r.valor });
      toast.success(`Salvo. ${PROXIMA}`);
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível salvar o risco de abandono.');
      el.value = String(risco[campo]);
    }
  };

  const trocarTarefaMedio = async (ligado) => {
    try {
      await salvar({ tarefaMedio: ligado });
      toast.success(`Salvo. ${PROXIMA}`);
    } catch (err) {
      console.error(err);
      toast.error('Não foi possível salvar o risco de abandono.');
    }
  };

  const campo = (nome, rotulo, unidade, ajuda) => (
    <CampoDoRisco rotulo={rotulo} valor={risco[nome]} unidade={unidade} ajuda={ajuda} onSalvar={salvarCampo(nome)} />
  );

  return (
    <SettingsPanel
      icon={<TrendingDown size={16} />}
      iconTone="danger"
      title="Risco de abandono"
      hint={`O risco é recalculado todo dia de manhã, junto com os faltosos, a partir das presenças da catraca. Quem já é faltoso não entra no risco. ${PROXIMA}`}
    >
      <Grupo titulo="Frequência caindo" hint="Compara as últimas 2 semanas com a média de 2 semanas nas 4 anteriores.">
        {campo('quedaAlto', 'Risco alto a partir de uma queda de', '%')}
        {campo('quedaMedio', 'Risco médio a partir de uma queda de', '%')}
        {campo('baseMinima', 'Só conta quem vinha pelo menos', 'vezes', 'A cada 2 semanas, para não marcar quem sempre veio pouco.')}
      </Grupo>
      <Grupo titulo="Aluno novo sem ritmo">
        {campo('diasNovo', 'É aluno novo até', 'dias', 'Depois da primeira matrícula.')}
        {campo('novoAlto', 'Risco alto com até', 'vezes', 'Nas últimas 2 semanas.')}
        {campo('novoMedio', 'Risco médio com até', 'vezes', 'Nas últimas 2 semanas.')}
      </Grupo>
      <section aria-labelledby="risco-tarefa" className="flex flex-col gap-2 px-5 py-4 border-t border-border">
        <h4 id="risco-tarefa" className="text-[13px] font-semibold">Tarefa na Meta do professor</h4>
        <p className="text-[11.5px] text-muted-foreground max-w-[460px] text-pretty">O risco alto vira tarefa de contato na Meta do professor do aluno.</p>
        <label className="inline-flex w-fit items-center gap-2 text-[12.5px] font-medium">
          <input
            type="checkbox"
            checked={risco.tarefaMedio}
            onChange={(e) => trocarTarefaMedio(e.currentTarget.checked)}
            className="size-4 accent-brand-600 rounded focus-visible:outline-none focus-visible:anel-foco"
          />
          Também o risco médio
        </label>
      </section>
    </SettingsPanel>
  );
}
