// Cadastrar indicação na ficha da Gestão: um indicado depois do outro, com a lista
// do que entrou. As regras e a gravação moram no useIndicacaoRapida.
import { ExternalLink, UserPlus } from 'lucide-react';
import { LeadLink } from '../../components/nav/AppLink.jsx';
import { useIndicacaoRapida } from '../../hooks/useIndicacaoRapida.js';
import { formatPhone } from '../../lib/masks.js';
import { CampoDaJanela, Pilulas } from './CamposDaJanela.jsx';
import { Aviso, Grupo, JanelaDaFicha } from './JanelaDaFicha.jsx';

const Interesse = ({ nome, itens, valor, onMudar }) => itens.length > 0 && (
  <div>
    <h4 className="px-1 pb-1.5 text-[14px] font-semibold">{nome}</h4>
    <Pilulas nome={nome} itens={itens.map((i) => i.name)} valor={valor} onMudar={(v) => onMudar(v === valor ? '' : v)} />
  </div>
);

export function IndicacaoDaFicha({ onClose, ...dados }) {
  const { modalities, dores, form, set, created, saving, nameRef, duplicate, issue, hint, handleSubmit } = useIndicacaoRapida(dados);
  const falta = hint
    || (duplicate ? 'Esse número já tem cadastro.' : '')
    || (issue === 'name' ? 'Digite o nome.' : issue === 'whatsapp' ? 'Digite o WhatsApp.' : '');
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); handleSubmit(); } };

  return (
    <JanelaDaFicha
      titulo="Cadastrar indicação"
      sub={`Indicação de ${dados.referrer?.name || 'cliente'}`}
      assunto="ciano"
      Icone={UserPlus}
      botao={created.length ? 'Cadastrar outra' : 'Cadastrar'}
      falta={falta}
      voltar={created.length ? 'Concluir' : 'Voltar'}
      salvando={saving}
      salvandoTexto="Cadastrando…"
      onConfirmar={handleSubmit}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <div data-falta={(issue && issue !== 'whatsapp') || undefined}>
        <CampoDaJanela
          nome="Nome" ref={nameRef} autoFocus value={form.name} onKeyDown={enter}
          onChange={(e) => set({ name: e.target.value })} placeholder="Juliana Prado"
        />
      </div>
      <div data-falta={issue === 'whatsapp' || Boolean(duplicate) || undefined}>
        <CampoDaJanela
          nome="WhatsApp" type="tel" inputMode="numeric" value={formatPhone(form.whatsapp)} onKeyDown={enter}
          onChange={(e) => set({ whatsapp: formatPhone(e.target.value) })} placeholder="(51) 9 9812-4410"
        />
      </div>
      {duplicate && (
        <Aviso titulo="Esse número já tem cadastro">
          <LeadLink leadId={duplicate.id} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1.5 rounded font-medium underline underline-offset-3 outline-none focus-visible:anel-foco pointer-coarse:min-h-11">
            {duplicate.name || 'Sem nome'}<ExternalLink aria-hidden="true" className="size-4" />
          </LeadLink>
        </Aviso>
      )}
      <Interesse nome="Interesse" itens={modalities} valor={form.modalidade} onMudar={(modalidade) => set({ modalidade })} />
      <Interesse nome="Objetivo" itens={dores} valor={form.dor} onMudar={(dor) => set({ dor })} />
      {created.length > 0 && (
        <Grupo titulo={created.length === 1 ? 'Cadastrada agora' : `${created.length} cadastradas agora`}>
          {created.map((c) => (
            <LeadLink key={c.id} leadId={c.id} target="_blank" rel="noopener" className="flex min-h-13 items-center gap-3 px-4 py-2 outline-none hover:bg-foreground/[.04] focus-visible:anel-foco focus-visible:ring-inset">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] leading-5 font-medium">{c.name}</span>{' '}
                <span className="block truncate text-[13px] leading-[18px] text-muted-foreground tabular-nums">{[c.whatsapp, c.modalidade].filter(Boolean).join(' · ')}</span>
              </span>{' '}
              <span className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium">Ver ficha<ExternalLink aria-hidden="true" className="size-4" /></span>
            </LeadLink>
          ))}
        </Grupo>
      )}
    </JanelaDaFicha>
  );
}
