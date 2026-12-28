import { useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { Fld } from '../../../components/profile/cadastro/CadastroForms.jsx';
import { hrefFor } from '../../../lib/routes.js';
import { leadsWhere } from '../../../lib/settingsLeads.js';
import { TIPOS_DESLIGAMENTO, admissaoDe, dataBR, hojeIso, isDia } from '../../../lib/equipe/ficha.js';
import { substitutosPossiveis, modalidadesComAluno } from '../../../lib/equipe/desligamento.js';
import { desligarPessoa } from '../../../lib/equipe/acessoApi.js';
import { gravarBloco } from '../../../lib/equipe/equipeWrites.js';
import { FIELD_INPUT, SettingsBtn } from '../settingsBits.jsx';
import { focoAoFecharDialogo } from './focoAoFechar.js';

const PILULA = (on) => cn('h-9 rounded-full border px-3 text-[13px] font-semibold',
  on ? 'border-brand-600 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : 'border-border bg-card text-muted-foreground hover:bg-muted/60');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

// O que o servidor já fez quando a gravação cai no meio (o feito da resposta).
function feitoTexto(feito, primeiro) {
  if (!feito) return '';
  const partes = [
    feito.alunosPassados > 0 && `${plural(feito.alunosPassados, 'aluno passado', 'alunos passados')} ao substituto`,
    feito.professorInativo && `${primeiro} fora da agenda`,
    feito.acessoExcluido && 'acesso ao app excluído',
  ].filter(Boolean);
  return partes.length ? ` Já foi feito: ${partes.join(', ')}.` : '';
}

// O desligamento (spec "Desligar", mockup A). Conta, ao abrir, os leads do
// consultor e os alunos do professor, lidos na hora. O servidor confere tudo
// de novo. Montado só aberto, então cada abertura começa limpa.
export function DesligarDialog({ open, onOpenChange, db, appUser, tenantId, pessoa, professores, modalities, planos = [], contratos = [], agora = new Date(), onDesligada }) {
  const toast = useToast();
  const primeiro = pessoa.nome.split(' ')[0];
  const hoje = hojeIso(agora);
  const desde = admissaoDe(pessoa.ficha);
  const [data, setData] = useState(hoje);
  const [tipo, setTipo] = useState('pedido_demissao');
  const [motivo, setMotivo] = useState('');
  const [subs, setSubs] = useState({});
  const [contagem, setContagem] = useState(null); // { leads, alunos: [lead] } ou { erro: true }
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null); // { texto, parcial }
  const abridorRef = useRef(null);

  const userId = pessoa.user?.id ?? null;
  const profId = pessoa.professor?.id ?? null;
  useEffect(() => {
    let vivo = true;
    Promise.all([
      userId ? leadsWhere(db, 'consultantId', '==', userId) : [],
      profId ? leadsWhere(db, 'professorId', '==', profId) : [],
    ]).then(([leads, alunos]) => { if (vivo) setContagem({ leads: leads.length, alunos }); })
      .catch((e) => { console.error('Erro ao contar a carteira:', e?.code || e); if (vivo) setContagem({ erro: true }); });
    return () => { vivo = false; };
  }, [db, userId, profId]);

  const modsNome = new Map((modalities || []).map((m) => [m.id, m.name]));
  const nomeMod = (id) => modsNome.get(id) || 'Modalidade';
  const profNome = new Map((professores || []).map((p) => [p.id, p.nome]));
  // Só as modalidades com aluno pedem substituto, pela mesma conta do servidor.
  const alunos = contagem?.alunos || [];
  const contratoPorId = new Map((contratos || []).map((c) => [c.id, c]));
  const comAluno = modalidadesComAluno({
    alunos, contratoDe: (a) => contratoPorId.get(a.currentContractId) ?? null, planos, modalidades: modalities, professor: pessoa.professor,
  });
  const possiveis = pessoa.professor ? substitutosPossiveis(pessoa.professor, professores).filter((s) => comAluno.has(s.modalidadeId)) : [];
  const bloqueado = contagem?.leads > 0;
  const precisaSub = alunos.length > 0;
  const semModalidade = precisaSub && !(pessoa.professor?.modalidadeIds || []).length;
  const semColega = precisaSub ? possiveis.find((s) => s.opcoes.length === 0) : null;
  const faltaSub = precisaSub && possiveis.some((s) => !subs[s.modalidadeId]);
  const falta = !isDia(data) ? 'Escolha a data.'
    : !contagem ? 'Conferindo a carteira…'
    : contagem.erro ? 'Não deu para conferir a carteira. Feche e abra de novo.'
      : bloqueado ? `Passe os leads de ${primeiro} antes`
        : semModalidade ? 'Escolha as modalidades na ficha antes'
          : semColega ? `Nenhum outro professor ativo dá ${nomeMod(semColega.modalidadeId)}.`
            : faltaSub ? 'Escolha quem fica com os alunos'
              : data > hoje ? 'A data precisa ser hoje ou antes'
                : desde && data < desde ? `A data precisa ser depois da admissão, em ${dataBR(desde)}` : null;

  const desligar = async () => {
    if (salvando || falta) return;
    setSalvando(true);
    setErro(null);
    try {
      // O servidor desliga uma ficha: quem ainda não tem ganha a dela antes.
      if (!pessoa.ficha) await gravarBloco(db, pessoa, {}, { id: appUser?.id ?? null });
      const r = await desligarPessoa({ fichaId: pessoa.id, data, tipoDesligamento: tipo, motivo, substitutos: precisaSub ? subs : {} });
      if (r.erro) {
        const parcial = feitoTexto(r.feito, primeiro);
        setErro({ texto: r.feito ? `${r.erro}${parcial} Desligar de novo termina o que falta.` : r.erro, parcial: !!r.feito });
        return;
      }
      toast.success(`${pessoa.nome} saiu da equipe.`);
      onOpenChange(false);
      onDesligada?.();
    } catch (e) {
      console.error('Erro ao desligar:', e?.code || e);
      setErro({ texto: 'Não deu para desligar. Tente de novo.', parcial: false });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !salvando && onOpenChange(v)}>
      <DialogContent className="sm:max-w-[580px]"
        onOpenAutoFocus={() => { abridorRef.current = document.activeElement; }}
        onCloseAutoFocus={(e) => focoAoFecharDialogo(e, abridorRef.current)}>
        <DialogTitle>Desligar {pessoa.nome}</DialogTitle>
        <DialogDescription>O acesso sai na hora. A ficha e o histórico ficam guardados em Desligados.</DialogDescription>
        <div className="flex flex-col gap-4" inert={salvando || undefined}>
          {bloqueado && (
            <p className="rounded-xl bg-rose-500/10 p-3 text-[13px] gestao:text-[14px] text-rose-700 dark:text-rose-300">
              {primeiro} ainda é dono de {plural(contagem.leads, 'lead', 'leads')}, contando clientes e perdas. Passe a carteira em{' '}
              <AppLink to={hrefFor(tenantId, 'settings', { sub: 'transfer' })} onNavigate={() => onOpenChange(false)}
                className="rounded font-semibold underline outline-none focus-visible:anel-foco">Transferir carteira</AppLink>
              , marcando Leads em aberto, Clientes ativos e Perdas, e volte aqui.
            </p>
          )}
          <div className="max-w-[220px]">
            <Fld label="Data do desligamento">
              <input name="data" type="date" min={desde || undefined} max={hoje} className={FIELD_INPUT} value={data} onChange={(e) => setData(e.target.value)} />
            </Fld>
          </div>
          <div className="flex flex-col gap-1.5">
            <span id="desligar-tipo" className="text-[12.5px] gestao:text-[14px] font-medium text-muted-foreground">Tipo</span>
            <RadioGroup aria-labelledby="desligar-tipo" value={tipo} onValueChange={setTipo} className="flex flex-wrap gap-2">
              {TIPOS_DESLIGAMENTO.map((t) => <RadioGroupOption key={t.id} value={t.id} className={PILULA(tipo === t.id)}>{t.label}</RadioGroupOption>)}
            </RadioGroup>
          </div>
          <Fld label="Motivo (opcional, só o gestor vê)">
            <textarea name="motivo" rows={2} maxLength={500} className={cn(FIELD_INPUT, 'h-auto py-2')} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: mudou de cidade" />
          </Fld>
          {precisaSub && (
            <div className="flex flex-col gap-2 rounded-xl bg-brand-50 p-3 text-[13px] gestao:text-[14px] dark:bg-brand-500/15">
              <p>{primeiro} tem {plural(alunos.length, 'aluno na carteira', 'alunos na carteira')}, contando ex-alunos. Quem fica com eles?</p>
              {semModalidade && <p className="font-semibold">{primeiro} não tem modalidade no cadastro. Escolha as modalidades na ficha, no bloco Trabalho, e volte aqui.</p>}
              {possiveis.map(({ modalidadeId, opcoes }) => (opcoes.length === 0 ? (
                <p key={modalidadeId} className="font-semibold">Nenhum outro professor ativo dá {nomeMod(modalidadeId)}. Cadastre ou reative um antes de desligar.</p>
              ) : (
                <Fld key={modalidadeId} label={possiveis.length > 1 ? `Alunos de ${nomeMod(modalidadeId)}` : 'Novo professor dos alunos'}>
                  <select name={`sub-${modalidadeId}`} className={FIELD_INPUT} value={subs[modalidadeId] || ''} onChange={(e) => setSubs((s) => ({ ...s, [modalidadeId]: e.target.value }))}>
                    <option value="">Escolha o professor</option>
                    {opcoes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </select>
                </Fld>
              )))}
              {possiveis.filter((s) => subs[s.modalidadeId]).map((s) => (
                <p key={s.modalidadeId}>Os alunos de {nomeMod(s.modalidadeId)} vão para {profNome.get(subs[s.modalidadeId])}.</p>
              ))}
              <p className="text-[12.5px] gestao:text-[14px] text-muted-foreground">A troca entra no histórico de cada aluno, e a renovação de antes do desligamento continua contando para {primeiro}.</p>
            </div>
          )}
          {contagem && !contagem.erro && (
            <p className="rounded-xl bg-amber-500/[0.14] p-3 text-[13px] gestao:text-[14px] text-amber-800 dark:text-amber-300">
              {[
                pessoa.user && contagem.leads === 0 && `${primeiro} não tem leads na carteira.`,
                pessoa.user ? `O acesso de ${primeiro} ao app sai agora e as sessões abertas caem.` : `${primeiro} não tem acesso ao app.`,
                pessoa.acesso === 'convite' && 'O convite pendente deixa de valer.',
                pessoa.professor && `${primeiro} sai da agenda das aulas experimentais. O perfil e o NPS continuam guardados.`,
                'A ficha vai para Desligados.',
              ].filter(Boolean).join(' ')}
            </p>
          )}
        </div>
        {erro && <p role="alert" className="text-[13px] font-semibold text-rose-700 dark:text-rose-400">{erro.texto}</p>}
        {/* Fora do inert e sem disabled na gravação: o foco fica no botão clicado, e não cai no body. */}
        <div className="flex flex-wrap items-center gap-2">
          <p role="status" className="min-w-0 flex-1 text-[13px] text-muted-foreground">{falta || 'Pronto para desligar.'}</p>
          <SettingsBtn size={38} disabled={salvando} onClick={() => onOpenChange(false)}>Cancelar</SettingsBtn>
          <SettingsBtn size={38} kind="danger" disabled={!!falta} aria-disabled={salvando || undefined} onClick={desligar}>
            {salvando ? 'Desligando…' : erro?.parcial ? 'Desligar de novo' : `Desligar ${primeiro}`}
          </SettingsBtn>
        </div>
      </DialogContent>
    </Dialog>
  );
}
