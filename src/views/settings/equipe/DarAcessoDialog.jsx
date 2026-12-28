import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { modosDeAcesso } from '../../../lib/equipe/cadastro.js';
import { EMAIL_RE, nomeLimpo } from '../../../lib/equipe/ficha.js';
import { gravarBloco } from '../../../lib/equipe/equipeWrites.js';
import { Fld } from '../../../components/profile/cadastro/CadastroForms.jsx';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { PassoAcesso, ResultadoAcesso } from './PassoAcesso.jsx';
import { SOME, pedirAcesso } from './pedirAcesso.js';
import { usePerfis } from '../../../hooks/usePerfis.js';
import { isGestor, ROLES } from '../../../lib/acesso.js';
import { perfilCombina } from '../../../lib/perfis.js';

// "Dar acesso" da ficha: o passo de acesso da gaveta, para quem já está na
// equipe. Com convite pendente é o "Gerar outro convite", já no convite. Sem ficha (o professor que só existe no catálogo), a ficha nasce
// antes, com o id da pessoa, porque o servidor liga o login novo a ela.
export function DarAcessoDialog({ open, onOpenChange, db, appUser, pessoa, professorEnabled, extra: extraDaVaga = null }) {
  const toast = useToast();
  const convite = pessoa.ficha?.convite || null;
  const modos = modosDeAcesso(pessoa.funcao, professorEnabled).filter((m) => m !== 'sem');
  const [modo, setModo] = useState(modos.length === 1 ? modos[0] : convite && modos.includes('convite') ? 'convite' : '');
  const [email, setEmail] = useState(convite?.email || pessoa.ficha?.emailPessoal || '');
  const [fim, setFim] = useState(null); // { senha?, link?, semLigar? } ou { erroAcesso, extra? }
  const [salvando, setSalvando] = useState(false);
  const [extraAceito, setExtraAceito] = useState(false);
  const [perguntando, setPerguntando] = useState(false);
  const abridorRef = useRef(null);
  const focoAntes = useRef(null);
  // Com o Stronix 2.0, ninguém entra sem perfil (spec 2026-12-01): a escolha
  // fica entre os perfis que combinam com a função da ficha (o professor só
  // nos que não atendem leads). O gestor não tem perfil.
  const comPerfil = professorEnabled && pessoa.funcao !== 'gestor';
  const role = pessoa.funcao === 'professor' ? ROLES.PROFESSOR : ROLES.CONSULTOR;
  const { perfis } = usePerfis({ db, enabled: comPerfil && open });
  // Sem ser gestor, só o perfil Consultor (perfis de acesso, PR 4c).
  const opcoes = (perfis || []).filter((p) => perfilCombina(p, role) && (isGestor(appUser) || p.id === 'consultor'));
  const [perfilId, setPerfilId] = useState(role === ROLES.PROFESSOR ? 'professor' : 'consultor');
  // O perfil que não atende leads não ocupa vaga, então não há extra a pagar
  // (perfis livres, PR 3).
  const extra = comPerfil && opcoes.find((p) => p.id === perfilId)?.atende === false ? null : extraDaVaga;
  const pronto = EMAIL_RE.test(email.trim()) && modos.includes(modo) && (!comPerfil || opcoes.some((p) => p.id === perfilId));

  const enviar = async () => {
    if (salvando || !pronto) return;
    setSalvando(true);
    try {
      if (!pessoa.ficha) await gravarBloco(db, pessoa, {}, { id: appUser?.id ?? null });
      const r = await pedirAcesso({
        fichaId: pessoa.id, nome: nomeLimpo(pessoa.nome), email: email.trim().toLowerCase(), funcao: pessoa.funcao,
        professorId: pessoa.professor?.id ?? null, modo, allowExtra: extra != null || extraAceito,
        perfilId: comPerfil ? perfilId : null,
        tenantModules: appUser?.tenantModules,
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
  // Com a senha temporária ou o link na tela, fechar pergunta antes, porque não voltam.
  const voltar = () => { setPerguntando(false); setTimeout(() => focoAntes.current?.focus?.(), 0); };
  const pedirFechar = () => {
    if (salvando) return;
    if (perguntando) { voltar(); return; }
    if (fim?.senha || fim?.link) { focoAntes.current = document.activeElement; setPerguntando(true); return; }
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
        <DialogTitle>{convite ? `Gerar outro convite para ${pessoa.nome}` : `Dar acesso a ${pessoa.nome}`}</DialogTitle>
        <DialogDescription>{convite ? 'O link anterior deixa de valer.' : 'Convite por link ou senha temporária.'}</DialogDescription>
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
              {comPerfil && (
                <Fld label="Perfil de acesso">
                  <select name="perfil" className={FIELD_INPUT} value={perfilId} disabled={!perfis} onChange={(e) => setPerfilId(e.target.value)}>
                    {!perfis && <option value={perfilId}>Carregando…</option>}
                    {opcoes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                </Fld>
              )}
              <PassoAcesso funcao={pessoa.funcao} email={email.trim()} professorEnabled={professorEnabled} value={modo} onChange={setModo} extra={extra} modos={modos} />
            </div>
            {fim?.extra != null ? (
              <p className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] gestao:text-[14px] text-amber-800 dark:text-amber-300">{fim.erroAcesso}</p>
            ) : fim?.erroAcesso && <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-400">{fim.erroAcesso}</p>}
            <div className="flex justify-end gap-2">
              <SettingsBtn size={38} onClick={pedirFechar} disabled={salvando}>Cancelar</SettingsBtn>
              <SettingsBtn size={38} kind="primary" disabled={!pronto} onClick={enviar}>{salvando ? 'Enviando…' : fim?.extra != null ? 'Confirmar o extra' : convite ? 'Gerar convite' : 'Dar acesso'}</SettingsBtn>
            </div>
          </div>
        )}
        </div>
        {perguntando && (
          <div role="alertdialog" aria-labelledby="senha-acesso-titulo" aria-describedby="senha-acesso-texto"
            className="absolute inset-0 z-30 grid place-items-center rounded-lg bg-white/85 px-6 backdrop-blur-[2px] dark:bg-ink-900/85 dark:gestao:bg-background/85">
            <div className="w-full rounded-2xl border border-border bg-white p-5 shadow-card-lg dark:bg-ink-800 dark:gestao:bg-popover">
              <h3 id="senha-acesso-titulo" className="font-display text-[18px] font-bold">{fim?.senha ? SOME.senha[0] : SOME.link[0]}</h3>
              <p id="senha-acesso-texto" className="mt-1 text-[13.5px] text-muted-foreground">{fim?.senha ? SOME.senha[1] : SOME.link[1]}</p>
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
