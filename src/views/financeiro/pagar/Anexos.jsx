// Os arquivos de uma conta: a lista dentro da linha aberta, o campo de escolher
// e as janelas de anexar e de tirar.
import { useId, useRef, useState } from 'react';
import { FileText, Image as Imagem, Paperclip, X } from 'lucide-react';
import { ChoiceChips, PopupButton, PopupLabel, PopupNote, PopupShell } from '../../../components/dailygoal/popup/PopupShell.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { estaPaga } from '../../../lib/contasPagar/contas.js';
import { ACEITA_ARQUIVO, anexosDa, nomeDoTipo, problemaDeAnexar, problemaDoArquivo, tamanhoTexto, TIPOS_DE_ANEXO } from '../../../lib/contasPagar/anexos.js';
import { abrirAnexo, anexarNaConta, tirarAnexo } from '../../../lib/contasPagar/anexosWrites.js';
import { BOTAO_PEQUENO } from '../estilos.js';
import { useGravar } from './useGravar.js';

const OPCOES_DE_TIPO = TIPOS_DE_ANEXO.map((t) => ({ id: t.id, label: t.nome }));
const REDONDO = 'grid size-8 flex-none cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:anel-foco';

// O arquivo escolhido fica à vista, com o tamanho e o X. O que não serve diz o
// porquê ali mesmo e não é aceito.
export function CampoDoArquivo({ rotulo, dica, arquivo, onChange, opcional = false, autoFocus = false }) {
  const [problema, setProblema] = useState('');
  const entrada = useRef(null);
  const botao = useRef(null);
  const id = useId();
  const escolher = (e) => {
    const novo = e.target.files?.[0] || null;
    e.target.value = '';
    if (!novo) return;
    const p = problemaDoArquivo(novo);
    setProblema(p);
    onChange(p ? null : novo);
  };
  return (
    <div className="min-w-0">
      <span id={id} className="mb-2 block text-[13px] font-medium text-muted-foreground">{rotulo}{opcional && <span className="font-normal"> (opcional)</span>}</span>
      <input ref={entrada} type="file" accept={ACEITA_ARQUIVO} onChange={escolher} tabIndex={-1} aria-hidden="true" className="sr-only" />
      <div className="flex items-center gap-2 rounded-xl border border-border py-1.5 pl-3.5 pr-2">
        <span className="min-w-0 flex-1 truncate text-[13.5px]">{arquivo ? arquivo.name : <span className="text-muted-foreground">PDF, JPG ou PNG, até 10 MB</span>}</span>
        {arquivo && <span className="num flex-none text-[12.5px] text-muted-foreground">{tamanhoTexto(arquivo.size)}</span>}
        <button ref={botao} type="button" data-autofocus={autoFocus ? '' : undefined} aria-describedby={id} onClick={() => entrada.current?.click()} className={BOTAO_PEQUENO}>{arquivo ? 'Trocar' : 'Escolher arquivo'}</button>
        {arquivo && <button type="button" aria-label="Tirar o arquivo escolhido" onClick={() => { onChange(null); botao.current?.focus(); }} className={REDONDO}><X aria-hidden="true" className="size-4" /></button>}
      </div>
      <p aria-live="polite" className={cn('text-[12.5px]', problema || dica ? 'mt-1.5' : '', problema ? 'text-rose-700 dark:text-rose-300' : 'text-muted-foreground')}>{problema || dica}</p>
    </div>
  );
}

export function AnexosDaConta({ conta, pode, onAcao }) {
  const toast = useToast();
  const anexos = anexosDa(conta);
  const mexe = (pode.lancar || pode.pagar) && conta.status !== 'cancelado';
  if (!anexos.length && !mexe) return null;
  const abrir = async (anexo) => {
    try {
      await abrirAnexo({ conta, anexo });
    } catch (e) {
      console.error('Contas a pagar: o arquivo não abriu', e?.code);
      toast.error('Não deu para abrir o arquivo. Confira a internet e tente de novo.');
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {anexos.length > 0 && (
        <ul aria-label="Arquivos da conta" className="divide-y divide-border rounded-xl border border-border">
          {anexos.map((a) => {
            const Icone = a.contentType === 'application/pdf' ? FileText : Imagem;
            return (
              <li key={a.id} className="flex items-center gap-2 py-1 pl-3 pr-1.5">
                <button type="button" onClick={() => abrir(a)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md py-1.5 text-left focus-visible:anel-foco">
                  <Icone aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block font-medium">{nomeDoTipo(a.tipo)}</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{a.nome}</span>
                  </span>
                </button>
                {mexe && <button type="button" aria-label={`Tirar ${nomeDoTipo(a.tipo)}, ${a.nome}`} onClick={() => onAcao({ tipo: 'tirar-anexo', conta, anexo: a })} className={REDONDO}><X aria-hidden="true" className="size-4" /></button>}
              </li>
            );
          })}
        </ul>
      )}
      {mexe && !problemaDeAnexar(conta) && (
        <button type="button" onClick={() => onAcao({ tipo: 'anexar', conta })} className={cn(BOTAO_PEQUENO, 'gap-1.5 self-start')}>
          <Paperclip aria-hidden="true" className="size-3.5" />Anexar arquivo
        </button>
      )}
    </div>
  );
}

export function AnexarModal({ db, appUser, conta, onClose }) {
  const toast = useToast();
  const [arquivo, setArquivo] = useState(null);
  const [tipo, setTipo] = useState(estaPaga(conta) ? 'comprovante' : 'boleto');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const tipoId = useId();
  const confirmar = () => gravar(async () => {
    await anexarNaConta({ db, appUser, conta, arquivo, tipo });
    toast.success('Arquivo guardado na conta.');
  });
  return (
    <PopupShell
      title="Anexar arquivo"
      icone={Paperclip}
      lead={{ name: conta.descricao }}
      context="Boleto, nota ou comprovante."
      busy={busy}
      onClose={onClose}
      hint={erro || (arquivo ? '' : 'Escolha o arquivo.')}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy || !arquivo}>{busy ? 'Enviando…' : 'Anexar'}</PopupButton>
        </>
      )}
    >
      <CampoDoArquivo rotulo="Arquivo" arquivo={arquivo} onChange={(a) => { limparErro(); setArquivo(a); }} autoFocus />
      <div>
        <PopupLabel id={tipoId}>O que é</PopupLabel>
        <ChoiceChips options={OPCOES_DE_TIPO} value={tipo} onChange={setTipo} labelledBy={tipoId} />
      </div>
    </PopupShell>
  );
}

export function TirarAnexoModal({ db, conta, anexo, onClose }) {
  const toast = useToast();
  const { busy, erro, gravar } = useGravar(onClose);
  const confirmar = () => gravar(async () => {
    await tirarAnexo({ db, conta, anexo });
    toast.success('Arquivo tirado da conta.');
  });
  return (
    <PopupShell
      title="Tirar este arquivo?"
      icone={Paperclip}
      lead={{ name: conta.descricao }}
      context={`${nomeDoTipo(anexo.tipo)} · ${anexo.nome}`}
      busy={busy}
      onClose={onClose}
      hint={erro}
      actions={(
        <>
          <PopupButton kind="ghost" onClick={onClose} disabled={busy}>Voltar</PopupButton>
          <PopupButton onClick={confirmar} disabled={busy}>{busy ? 'Tirando…' : 'Tirar arquivo'}</PopupButton>
        </>
      )}
    >
      <PopupNote>O arquivo é apagado e não dá para trazer de volta. A conta continua como está.</PopupNote>
    </PopupShell>
  );
}
