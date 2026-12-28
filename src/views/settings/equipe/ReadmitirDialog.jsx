import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { Fld } from '../../../components/profile/cadastro/CadastroForms.jsx';
import { VINCULOS, dataBR, hojeIso, isDia, isVinculo, periodoNaEquipe } from '../../../lib/equipe/ficha.js';
import { JA_VOLTOU, readmitir } from '../../../lib/equipe/equipeWrites.js';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { focoAoFecharDialogo } from './focoAoFechar.js';

const PILULA = (on) => cn('h-9 rounded-full border px-3 text-[13px] font-semibold',
  on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : 'border-border bg-card text-muted-foreground hover:bg-muted/60');

// Readmitir (spec "Readmitir"): data e vínculo. O acesso volta depois, pelo
// "Dar acesso". Montado só aberto, então cada abertura começa limpa.
export function ReadmitirDialog({ open, onOpenChange, db, appUser, pessoa, agora = new Date() }) {
  const toast = useToast();
  const hoje = hojeIso(agora);
  const saiu = periodoNaEquipe(pessoa.ficha)?.ate ?? null;
  const [data, setData] = useState(hoje);
  const [vinculo, setVinculo] = useState(pessoa.ficha?.vinculo || '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const abridorRef = useRef(null);
  const falta = !isDia(data) ? 'Escolha a data.'
    : !isVinculo(vinculo) ? 'Escolha o vínculo'
    : data > hoje ? 'A data precisa ser hoje ou antes'
      // O mesmo dia vale, para desfazer na hora um desligamento feito por engano.
      : saiu && data < saiu ? `A readmissão não pode ser antes do desligamento, em ${dataBR(saiu)}` : null;

  const salvar = async () => {
    if (salvando || falta) return;
    setSalvando(true);
    setErro('');
    try {
      await readmitir(db, pessoa, { data, vinculo }, { id: appUser?.id ?? null, nome: appUser?.name ?? null }, agora);
      toast.success(`${pessoa.nome} voltou para a equipe. Dê acesso na aba Acesso ao app, se precisar.`);
      onOpenChange(false);
    } catch (e) {
      console.error('Erro ao readmitir:', e?.code || e);
      // No diálogo, e não no toast, que fica escondido do leitor de tela com ele aberto.
      setErro(e?.code === JA_VOLTOU ? e.message : 'Não deu para readmitir. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !salvando && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[520px]"
        onOpenAutoFocus={() => { abridorRef.current = document.activeElement; }}
        onCloseAutoFocus={(e) => focoAoFecharDialogo(e, abridorRef.current)}>
        <DialogTitle>Readmitir {pessoa.nome}</DialogTitle>
        <DialogDescription>A pessoa volta para a lista de ativos. O acesso ao app é dado depois, na ficha.</DialogDescription>
        <div className="flex flex-col gap-4" inert={salvando || undefined}>
          <div className="max-w-[220px]">
            <Fld label="Data da readmissão">
              <input name="data" type="date" max={hoje} className={FIELD_INPUT} value={data} onChange={(e) => setData(e.target.value)} />
            </Fld>
          </div>
          <div className="flex flex-col gap-1.5">
            <span id="readmitir-vinculo" className="text-[12.5px] gestao:text-[14px] font-medium text-muted-foreground">Vínculo</span>
            <RadioGroup aria-labelledby="readmitir-vinculo" value={vinculo} onValueChange={setVinculo} className="flex flex-wrap gap-2">
              {VINCULOS.map((v) => <RadioGroupOption key={v.id} value={v.id} className={PILULA(vinculo === v.id)}>{v.label}</RadioGroupOption>)}
            </RadioGroup>
          </div>
        </div>
        {erro && <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-400">{erro}</p>}
        {/* Fora do inert e sem disabled na gravação: o foco fica no botão clicado, e não cai no body. */}
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="min-w-0 flex-1 text-[13px] text-muted-foreground">{falta || 'Pronto para readmitir.'}</p>
          <SettingsBtn size={38} disabled={salvando} onClick={() => onOpenChange(false)}>Cancelar</SettingsBtn>
          <SettingsBtn size={38} kind="primary" disabled={!!falta} aria-disabled={salvando || undefined} onClick={salvar}>{salvando ? 'Salvando…' : 'Readmitir'}</SettingsBtn>
        </div>
      </DialogContent>
    </Dialog>
  );
}
