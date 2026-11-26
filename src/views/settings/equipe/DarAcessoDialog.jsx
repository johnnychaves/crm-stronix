import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { modosDeAcesso } from '../../../lib/equipe/cadastro.js';
import { EMAIL_RE } from '../../../lib/equipe/ficha.js';
import { gravarBloco } from '../../../lib/equipe/equipeWrites.js';
import { DialogField, FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { PassoAcesso, ResultadoAcesso } from './PassoAcesso.jsx';
import { pedirAcesso } from './pedirAcesso.js';

// "Dar acesso" da ficha: o passo de acesso da gaveta, para quem já está na
// equipe. Sem ficha (o professor que só existe no catálogo), a ficha nasce
// antes, com o id da pessoa, porque o servidor liga o login novo a ela.
export function DarAcessoDialog({ open, onOpenChange, db, appUser, pessoa, professorEnabled, extra = null }) {
  const toast = useToast();
  const modos = modosDeAcesso(pessoa.funcao, professorEnabled).filter((m) => m !== 'sem');
  const [modo, setModo] = useState(modos.length === 1 ? modos[0] : '');
  const [email, setEmail] = useState(pessoa.ficha?.emailPessoal || '');
  const [fim, setFim] = useState(null); // { senha?, link?, semLigar? } ou { erroAcesso, extra? }
  const [salvando, setSalvando] = useState(false);
  const [extraAceito, setExtraAceito] = useState(false);
  const pronto = EMAIL_RE.test(email.trim()) && modos.includes(modo);

  const enviar = async () => {
    if (salvando || !pronto) return;
    setSalvando(true);
    try {
      if (!pessoa.ficha) await gravarBloco(db, pessoa, {}, { id: appUser?.id ?? null });
      const r = await pedirAcesso({
        fichaId: pessoa.id, nome: pessoa.nome, email: email.trim().toLowerCase(), funcao: pessoa.funcao,
        professorId: pessoa.professor?.id ?? null, modo, allowExtra: extra != null || extraAceito,
      });
      if (r.extra != null) setExtraAceito(true);
      setFim(r);
    } catch (e) {
      console.error('Erro ao dar acesso:', e?.code || e?.name);
      toast.error('Não deu para dar acesso. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  };

  const feito = fim && !fim.erroAcesso;
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!salvando) onOpenChange(v); }}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogTitle>Dar acesso a {pessoa.nome}</DialogTitle>
        <DialogDescription>Convite por link ou senha temporária.</DialogDescription>
        {feito ? (
          <div className="flex flex-col gap-3">
            <ResultadoAcesso fim={fim} />
            <div className="flex justify-end"><SettingsBtn size={38} kind="primary" autoFocus onClick={() => onOpenChange(false)}>Fechar</SettingsBtn></div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3" inert={salvando || undefined}>
              <DialogField label="E-mail de login">
                <input name="email" type="email" className={FIELD_INPUT} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
              </DialogField>
              <PassoAcesso funcao={pessoa.funcao} email={email.trim()} professorEnabled={professorEnabled} value={modo} onChange={setModo} extra={extra} modos={modos} />
            </div>
            {fim?.erroAcesso && <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-400">{fim.erroAcesso}</p>}
            <div className="flex justify-end gap-2">
              <SettingsBtn size={38} onClick={() => onOpenChange(false)} disabled={salvando}>Cancelar</SettingsBtn>
              <SettingsBtn size={38} kind="primary" disabled={!pronto} onClick={enviar}>{salvando ? 'Enviando…' : 'Dar acesso'}</SettingsBtn>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
