import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { modosDeAcesso } from '../../../lib/equipe/cadastro.js';
import { EMAIL_RE } from '../../../lib/equipe/ficha.js';
import { gravarBloco } from '../../../lib/equipe/equipeWrites.js';
import { Fld } from '../../../components/profile/cadastro/CadastroForms.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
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
  const [perguntando, setPerguntando] = useState(false);
  const abridorRef = useRef(null);
  const focoAntes = useRef(null);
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
  // Com a senha temporária na tela, fechar pergunta antes, porque ela não volta.
  const voltar = () => { setPerguntando(false); setTimeout(() => focoAntes.current?.focus?.(), 0); };
  const pedirFechar = () => {
    if (salvando) return;
    if (perguntando) { voltar(); return; }
    if (fim?.senha) { focoAntes.current = document.activeElement; setPerguntando(true); return; }
    onOpenChange(false);
  };
  // Sem gatilho, o Radix devolveria o foco ao body: volta ao "Dar acesso" ou,
  // se ele sumiu (a pessoa ganhou o login), ao bloco de acesso da ficha.
  const focoAoFechar = (e) => {
    e.preventDefault();
    const el = abridorRef.current;
    const alvo = el && el !== document.body && el.isConnected ? el : document.querySelector('section[aria-label="Acesso ao app"]');
    alvo?.focus();
  };
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) pedirFechar(); else onOpenChange(v); }}>
      <DialogContent className="sm:max-w-[520px]"
        onOpenAutoFocus={() => { abridorRef.current = document.activeElement; }}
        onCloseAutoFocus={focoAoFechar}>
        <div className="contents" inert={perguntando || undefined}>
        <DialogTitle>Dar acesso a {pessoa.nome}</DialogTitle>
        <DialogDescription>Convite por link ou senha temporária.</DialogDescription>
        {feito ? (
          <div className="flex flex-col gap-3">
            <ResultadoAcesso fim={fim} />
            <div className="flex justify-end"><SettingsBtn size={38} kind="primary" autoFocus onClick={pedirFechar}>Fechar</SettingsBtn></div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3" inert={salvando || undefined}>
              <Fld label="E-mail de login">
                <input name="email" type="email" className={FIELD_INPUT} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Fld>
              <PassoAcesso funcao={pessoa.funcao} email={email.trim()} professorEnabled={professorEnabled} value={modo} onChange={setModo} extra={extra} modos={modos} />
            </div>
            {fim?.extra != null ? (
              <p className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] text-amber-800 dark:text-amber-300">{fim.erroAcesso}</p>
            ) : fim?.erroAcesso && <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-400">{fim.erroAcesso}</p>}
            <div className="flex justify-end gap-2">
              <SettingsBtn size={38} onClick={pedirFechar} disabled={salvando}>Cancelar</SettingsBtn>
              <SettingsBtn size={38} kind="primary" disabled={!pronto} onClick={enviar}>{salvando ? 'Enviando…' : fim?.extra != null ? 'Confirmar o extra' : 'Dar acesso'}</SettingsBtn>
            </div>
          </div>
        )}
        </div>
        {perguntando && (
          <div role="alertdialog" aria-labelledby="senha-acesso-titulo" aria-describedby="senha-acesso-texto"
            className="absolute inset-0 z-30 grid place-items-center rounded-lg bg-white/85 px-6 backdrop-blur-[2px] dark:bg-ink-900/85">
            <div className="w-full rounded-2xl border border-border bg-white p-5 shadow-card-lg dark:bg-ink-800">
              <h3 id="senha-acesso-titulo" className="font-display text-[18px] font-bold">A senha temporária some ao fechar. Copiou?</h3>
              <p id="senha-acesso-texto" className="mt-1 text-[13.5px] text-muted-foreground">Ela só aparece aqui. Sem ela, a pessoa precisa de uma senha nova pela ficha.</p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <SettingsBtn size={38} kind="primary" autoFocus onClick={voltar}>Ainda não</SettingsBtn>
                <SettingsBtn size={38} onClick={() => onOpenChange(false)}>Sim, fechar</SettingsBtn>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
