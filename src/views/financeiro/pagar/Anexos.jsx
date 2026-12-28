// Os arquivos de uma conta: a lista dentro da linha aberta, o campo de escolher
// e as janelas de anexar e de tirar.
import { useId, useRef, useState } from 'react';
import { FileText, Image as Imagem, Paperclip, X } from 'lucide-react';
import { Button } from '../../../components/gestao/button.jsx';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { cn } from '../../../lib/utils.js';
import { estaPaga } from '../../../lib/contasPagar/contas.js';
import { ACEITA_ARQUIVO, anexosDa, nomeDoTipo, problemaDeAnexar, problemaDoArquivo, tamanhoTexto, TIPOS_DE_ANEXO } from '../../../lib/contasPagar/anexos.js';
import { abrirAnexo, anexarNaConta, tirarAnexo } from '../../../lib/contasPagar/anexosWrites.js';
import { Pilulas } from '../../ficha/CamposDaJanela.jsx';
import { JanelaDaFicha } from '../../ficha/JanelaDaFicha.jsx';
import { FOCO } from '../aparencia.js';
import { useGravar } from './useGravar.js';

const OPCOES_DE_TIPO = TIPOS_DE_ANEXO.map((t) => [t.id, t.nome]);

// O arquivo escolhido fica à vista, com o tamanho e o X. O que não serve diz o
// porquê ali mesmo e não é aceito.
export function CampoDoArquivo({ rotulo, dica, arquivo, onChange }) {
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
      <h4 id={id} className="px-1 pb-1.5 text-[14px] font-semibold">{rotulo}</h4>
      <input ref={entrada} type="file" accept={ACEITA_ARQUIVO} onChange={escolher} tabIndex={-1} aria-hidden="true" className="sr-only" />
      <div className="flex min-h-12 items-center gap-2 rounded-[14px] bg-muted py-1.5 pr-2 pl-4">
        <span className="min-w-0 flex-1 truncate text-[15px]">{arquivo ? arquivo.name : <span className="text-muted-foreground">PDF, JPG ou PNG, até 10 MB</span>}</span>
        {arquivo && <span className="flex-none text-[13px] text-muted-foreground tabular-nums">{tamanhoTexto(arquivo.size)}</span>}
        <Button ref={botao} type="button" variant="secondary" className="bg-background dark:bg-secondary" aria-describedby={id} onClick={() => entrada.current?.click()}>{arquivo ? 'Trocar' : 'Escolher arquivo'}</Button>
        {arquivo && <Button type="button" size="icon" variant="ghost" aria-label="Tirar o arquivo escolhido" onClick={() => { onChange(null); botao.current?.focus(); }}><X aria-hidden="true" /></Button>}
      </div>
      <p aria-live="polite" className={cn('px-1 text-[13px] leading-[18px]', (problema || dica) && 'pt-1.5', problema ? 'text-grave-texto' : 'text-muted-foreground')}>{problema || dica}</p>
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
        <ul aria-label="Arquivos da conta" className="divide-y divide-border rounded-2xl bg-muted">
          {anexos.map((a) => {
            const Icone = a.contentType === 'application/pdf' ? FileText : Imagem;
            return (
              <li key={a.id} className="flex items-center gap-2 py-1 pr-1.5 pl-3.5">
                <button type="button" onClick={() => abrir(a)} className={cn('flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-1.5 text-left', FOCO)}>
                  <Icone aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block font-medium">{nomeDoTipo(a.tipo)}</span>
                    <span className="block truncate text-[13px] text-muted-foreground">{a.nome}</span>
                  </span>
                </button>
                {mexe && <Button size="icon" variant="ghost" aria-label={`Tirar ${nomeDoTipo(a.tipo)}, ${a.nome}`} onClick={() => onAcao({ tipo: 'tirar-anexo', conta, anexo: a })}><X aria-hidden="true" /></Button>}
              </li>
            );
          })}
        </ul>
      )}
      {mexe && !problemaDeAnexar(conta) && (
        <Button variant="secondary" className="self-start" onClick={() => onAcao({ tipo: 'anexar', conta })}><Paperclip data-icon="inline-start" aria-hidden="true" />Anexar arquivo</Button>
      )}
    </div>
  );
}

export function AnexarModal({ db, appUser, conta, onClose }) {
  const toast = useToast();
  const [arquivo, setArquivo] = useState(null);
  const [tipo, setTipo] = useState(estaPaga(conta) ? 'comprovante' : 'boleto');
  const { busy, erro, limparErro, gravar } = useGravar(onClose);
  const confirmar = () => gravar(async () => {
    await anexarNaConta({ db, appUser, conta, arquivo, tipo });
    toast.success('Arquivo guardado na conta.');
  });
  return (
    <JanelaDaFicha
      titulo="Anexar arquivo"
      sub={conta.descricao}
      assunto="ciano"
      Icone={Paperclip}
      botao="Anexar"
      falta={arquivo ? '' : 'Escolha o arquivo.'}
      salvando={busy}
      salvandoTexto="Enviando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <div data-falta={arquivo ? undefined : ''}><CampoDoArquivo rotulo="Arquivo" arquivo={arquivo} onChange={(a) => { limparErro(); setArquivo(a); }} /></div>
      <section>
        <h4 className="px-1 pb-1.5 text-[14px] font-semibold">O que é</h4>
        <Pilulas nome="O que é" itens={OPCOES_DE_TIPO} valor={tipo} onMudar={setTipo} />
      </section>
    </JanelaDaFicha>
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
    <JanelaDaFicha
      titulo="Tirar este arquivo?"
      sub={`${nomeDoTipo(anexo.tipo)} · ${anexo.nome}`}
      assunto="grave"
      Icone={Paperclip}
      botao="Tirar arquivo"
      salvando={busy}
      salvandoTexto="Tirando…"
      erro={erro}
      onConfirmar={confirmar}
      onVoltar={onClose}
      onFechar={onClose}
    >
      <p className="px-1 text-[15px] leading-6">O arquivo é apagado e não dá para trazer de volta. A conta {conta.descricao} continua como está.</p>
    </JanelaDaFicha>
  );
}
