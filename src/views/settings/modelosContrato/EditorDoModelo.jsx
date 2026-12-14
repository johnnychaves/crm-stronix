// O editor de um modelo de contrato: o documento à esquerda e, à direita, os
// campos, a conferência da prévia e as versões publicadas. O texto é um
// contentEditable desenhado a partir dos blocos (html.js) e lido de volta a
// cada mudança; o rascunho se grava sozinho, e a versão que vale para quem
// recebe o contrato só muda no Publicar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeft, Bold, Eye, History, Italic,
  List, ListOrdered, PencilLine, Redo2, Search, Underline, Undo2,
} from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { useToast } from '../../../contexts/ToastContext.jsx';
import { AppLink } from '../../../components/nav/AppLink.jsx';
import { GRUPOS_DE_CAMPOS } from '../../../lib/contratoModelos/campos.js';
import { camposUsados, NOME_MAX } from '../../../lib/contratoModelos/documento.js';
import { desenharBlocos, etiquetaDoCampo, lerBlocos } from '../../../lib/contratoModelos/html.js';
import {
  arquivarModelo, problemaDoModelo, publicarVersao, salvarModelo,
} from '../../../lib/contratoModelos/modelosWrites.js';
import { useVersoesDoModelo } from '../../../hooks/useModelosDeContrato.js';
import { FormDialog, SettingsBtn } from '../settingsBits.jsx';
import { DocumentoContrato } from './DocumentoContrato.jsx';
import { BLOCOS_DO_DOCUMENTO, FONTE_DO_DOCUMENTO, PAGINA } from './documentoEstilo.js';
import { PainelDaPrevia } from './PreviaDoModelo.jsx';
import { usePrevia } from './usePrevia.js';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';

const ESPERA_MS = 1500;
const hora = (d) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dia = (d) => (d ? d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');

// A etiqueta do campo dentro do editor: mesma cara da leitura.
// Escrito por extenso para o Tailwind achar as classes (CLASSE_DO_CAMPO).
const CAMPO_NO_EDITOR = '[&_.modelo-campo]:mx-0.5 [&_.modelo-campo]:inline-flex [&_.modelo-campo]:items-center [&_.modelo-campo]:rounded-md [&_.modelo-campo]:bg-brand-50 [&_.modelo-campo]:px-1.5 [&_.modelo-campo]:py-px [&_.modelo-campo]:font-sans [&_.modelo-campo]:text-[12.5px] [&_.modelo-campo]:font-semibold [&_.modelo-campo]:leading-snug [&_.modelo-campo]:text-brand-700 [&_.modelo-campo]:ring-1 [&_.modelo-campo]:ring-brand-200 [&_.modelo-campo]:select-all';

const BOTAO = 'grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-muted focus-visible:outline-none focus-visible:anel-foco dark:text-slate-300';
const SEG = 'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold outline-none focus-visible:anel-foco';

function Ferramenta({ titulo, icone: Icone, onAcao }) {
  return (
    <button
      type="button"
      title={titulo}
      aria-label={titulo}
      className={BOTAO}
      // O mousedown não tira o cursor do texto.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onAcao}
    >
      <Icone size={16} />
    </button>
  );
}

function Separador() {
  return <span aria-hidden className="mx-1 h-5 w-px bg-border" />;
}

function PainelDeCampos({ usados, onInserir, desligado }) {
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  return (
    <div className="flex flex-col gap-3">
      <label className="flex h-9 items-center gap-2 rounded-[10px] border border-border bg-card px-3 text-[13px] text-muted-foreground focus-within:border-brand-600">
        <Search size={14} aria-hidden />
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar campo"
          aria-label="Buscar campo"
          className="min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>
      <p className="text-[12.5px] leading-snug text-muted-foreground">
        Clique num campo para pôr onde está o cursor. Quando o contrato for enviado, ele vira o dado do aluno, da venda ou da academia.
      </p>
      {GRUPOS_DE_CAMPOS.map((g) => {
        const campos = g.campos.filter((c) => !termo || c.nome.toLocaleLowerCase('pt-BR').includes(termo));
        if (!campos.length) return null;
        return (
          <div key={g.id}>
            <div className="mb-1.5 text-[12px] font-semibold text-muted-foreground">{g.nome}</div>
            <div className="flex flex-wrap gap-1.5">
              {campos.map((c) => {
                const usado = usados.has(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={desligado}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onInserir(c.id)}
                    aria-label={`Inserir ${c.nome}${usado ? ', já usado no texto' : ''}`}
                    className={cn(
                      'inline-flex h-[26px] items-center gap-1 rounded-md px-2 text-[12.5px] font-semibold ring-1 focus-visible:outline-none focus-visible:anel-foco disabled:opacity-50',
                      usado
                        ? 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-500/15 dark:text-brand-200 dark:ring-brand-500/30'
                        : 'bg-card text-slate-700 ring-border hover:bg-muted dark:text-slate-300',
                    )}
                  >
                    {c.nome}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PainelDeVersoes({ db, modelo, active, onRestaurar }) {
  const { versoes, erro } = useVersoesDoModelo({ db, modeloId: modelo.id, active });
  const [aberta, setAberta] = useState(null);
  if (erro) return <p className="text-[12.5px] text-rose-700 dark:text-rose-300">Não deu para ler as versões. Recarregue a página.</p>;
  if (!versoes) return <p className="text-[12.5px] text-muted-foreground">Lendo as versões…</p>;
  if (!versoes.length) {
    return (
      <p className="text-[12.5px] leading-snug text-muted-foreground">
        Nenhuma versão publicada. Enquanto o modelo é rascunho, nenhum contrato usa esse texto.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12.5px] leading-snug text-muted-foreground">
        Quem assinou fica com a versão que assinou. Publicar uma nova não muda os contratos já enviados.
      </p>
      <ul className="flex flex-col rounded-xl border border-border">
        {versoes.map((v) => (
          <li key={v.id} className="flex items-center gap-2 border-b border-border px-3 py-2.5 last:border-b-0">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-foreground">
                Versão {v.versao}{v.versao === modelo.versao ? <span className="ml-1.5 font-normal text-emerald-700 dark:text-emerald-300">em uso</span> : null}
              </div>
              <div className="text-[12px] text-muted-foreground">{dia(v.publicadoEm)}{v.publicadoPorNome ? ` · ${v.publicadoPorNome}` : ''}</div>
            </div>
            <SettingsBtn size={34} onClick={() => setAberta(v)}>Ver</SettingsBtn>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(aberta)} onOpenChange={(o) => !o && setAberta(null)}>
        <DialogContent className="max-h-[90dvh] gap-4 overflow-y-auto rounded-2xl sm:max-w-3xl">
          <DialogTitle className="text-[16px]">{aberta ? `${aberta.nome}, versão ${aberta.versao}` : ''}</DialogTitle>
          <DialogDescription className="text-[12.5px]">
            Publicada em {dia(aberta?.publicadoEm)}{aberta?.publicadoPorNome ? ` por ${aberta.publicadoPorNome}` : ''}. O texto publicado não muda.
          </DialogDescription>
          {aberta && <div className="rounded-2xl bg-slate-100 px-3 py-6 dark:bg-ink-950/60"><DocumentoContrato blocos={aberta.blocos} /></div>}
          <div className="flex justify-end gap-2">
            {!modelo.arquivado && (
              <SettingsBtn size={36} onClick={() => { onRestaurar(aberta); setAberta(null); }}>Levar este texto ao editor</SettingsBtn>
            )}
            <SettingsBtn kind="primary" size={36} onClick={() => setAberta(null)}>Fechar</SettingsBtn>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function EditorDoModelo({ db, appUser, modelo, listaHref, planos, modalities, tenantName, active }) {
  const toast = useToast();
  const editorRef = useRef(null);
  const intervalo = useRef(null);
  const timer = useRef(null);
  const pendente = useRef(false);
  const nomeRef = useRef(modelo.nome);
  const [nome, setNome] = useState(modelo.nome);
  const [blocos, setBlocos] = useState(modelo.blocos);
  const [status, setStatus] = useState({ tipo: 'ok', em: null, texto: '' });
  const [modo, setModo] = useState('editar');
  const [aba, setAba] = useState('campos');
  const [publicar, setPublicar] = useState(false);
  const [publicando, setPublicando] = useState(false);
  const [alteradoAqui, setAlteradoAqui] = useState(false);
  const somenteLeitura = modelo.arquivado;
  const previa = usePrevia({ planos, modalities, tenantName });

  // O texto entra no editor uma vez, ao abrir o modelo. Depois o editor é dono
  // do texto até sair da tela.
  useEffect(() => {
    if (editorRef.current) desenharBlocos(editorRef.current, modelo.blocos);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir este modelo
  }, [modelo.id]);

  const gravar = useCallback(async () => {
    clearTimeout(timer.current);
    if (!pendente.current || !editorRef.current) return true;
    const atual = { nome: nomeRef.current, blocos: lerBlocos(editorRef.current) };
    const problema = problemaDoModelo(atual);
    if (problema) { setStatus({ tipo: 'aviso', em: null, texto: problema }); return false; }
    pendente.current = false;
    setStatus((s) => ({ ...s, tipo: 'salvando' }));
    try {
      await salvarModelo({ db, id: modelo.id, ...atual, appUser });
      setStatus({ tipo: 'ok', em: new Date(), texto: '' });
      return true;
    } catch (e) {
      console.error('salvar modelo de contrato', e);
      pendente.current = true;
      setStatus({ tipo: 'erro', em: null, texto: 'Não deu para salvar. Confira a internet; tentamos de novo na próxima mudança.' });
      return false;
    }
  }, [db, modelo.id, appUser]);

  const mudou = useCallback(() => {
    if (somenteLeitura) return;
    pendente.current = true;
    setAlteradoAqui(true);
    if (editorRef.current) setBlocos(lerBlocos(editorRef.current));
    setStatus((s) => (s.tipo === 'aviso' ? s : { ...s, tipo: 'mudou' }));
    clearTimeout(timer.current);
    timer.current = setTimeout(gravar, ESPERA_MS);
  }, [gravar, somenteLeitura]);

  // Ao sair da tela, grava o que ficou pendente; com gravação pendente, o
  // navegador pergunta antes de fechar a aba.
  useEffect(() => {
    const antesDeSair = (e) => { if (pendente.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', antesDeSair);
    return () => {
      window.removeEventListener('beforeunload', antesDeSair);
      if (pendente.current) gravar();
    };
  }, [gravar]);

  // Guarda onde estava o cursor no texto, para o clique num campo pôr ali.
  useEffect(() => {
    const guardar = () => {
      const sel = document.getSelection();
      if (sel?.rangeCount && editorRef.current?.contains(sel.anchorNode)) intervalo.current = sel.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', guardar);
    return () => document.removeEventListener('selectionchange', guardar);
  }, []);

  const comando = (cmd, valor = null) => {
    if (somenteLeitura) return;
    editorRef.current?.focus();
    document.execCommand('styleWithCSS', false, false);
    document.execCommand(cmd, false, valor);
    mudou();
  };

  const inserirCampo = (id) => {
    const el = editorRef.current;
    if (!el || somenteLeitura) return;
    el.focus();
    const sel = document.getSelection();
    let range = intervalo.current && el.contains(intervalo.current.startContainer) ? intervalo.current : null;
    if (!range) {
      // Sem cursor no texto: o campo vai para o fim.
      range = document.createRange();
      range.selectNodeContents(el.lastElementChild || el);
      range.collapse(false);
    }
    range.deleteContents();
    const etiqueta = etiquetaDoCampo(document, id);
    const espaco = document.createTextNode(' ');
    range.insertNode(espaco);
    range.insertNode(etiqueta);
    const depois = document.createRange();
    depois.setStartAfter(espaco);
    depois.collapse(true);
    sel.removeAllRanges();
    sel.addRange(depois);
    intervalo.current = depois.cloneRange();
    mudou();
  };

  // Colar entra como texto simples: nada de estilo, imagem ou script de fora.
  const colar = (e) => {
    e.preventDefault();
    if (somenteLeitura) return;
    const texto = e.clipboardData?.getData('text/plain') || '';
    if (texto) document.execCommand('insertText', false, texto);
    mudou();
  };

  const trocarNome = (v) => {
    const valor = v.slice(0, NOME_MAX);
    setNome(valor);
    nomeRef.current = valor;
    mudou();
  };

  const restaurar = (versao) => {
    if (!editorRef.current) return;
    desenharBlocos(editorRef.current, versao.blocos);
    setModo('editar');
    mudou();
    toast.success(`O texto da versão ${versao.versao} está no editor. Publique para valer.`);
  };

  const proxima = modelo.versao + 1;
  const problemaDePublicar = problemaDoModelo({ nome, blocos }, { publicar: true });
  const confirmarPublicacao = async () => {
    setPublicando(true);
    try {
      const atual = { nome: nomeRef.current, blocos: lerBlocos(editorRef.current) };
      clearTimeout(timer.current);
      pendente.current = false;
      const n = await publicarVersao({ db, id: modelo.id, ...atual, appUser });
      setAlteradoAqui(false);
      setStatus({ tipo: 'ok', em: new Date(), texto: '' });
      setPublicar(false);
      toast.success(`Versão ${n} publicada.`);
    } catch (e) {
      console.error('publicar modelo de contrato', e);
      pendente.current = true;
      toast.error(e?.code === 'invalido' || e?.code === 'nao-existe' ? e.message : 'Não deu para publicar. Tente de novo.');
    } finally {
      setPublicando(false);
    }
  };

  const desarquivar = async () => {
    try { await arquivarModelo({ db, id: modelo.id, arquivado: false, appUser }); toast.success('Modelo de volta à lista.'); }
    catch (e) { console.error('desarquivar modelo', e); toast.error('Não deu para desarquivar. Tente de novo.'); }
  };

  const usados = useMemo(() => new Set(camposUsados(blocos)), [blocos]);
  const temMudanca = alteradoAqui || modelo.alterado;

  let linha;
  if (status.tipo === 'aviso' || status.tipo === 'erro') linha = <span className="font-semibold text-rose-700 dark:text-rose-300">{status.texto}</span>;
  else if (status.tipo === 'salvando') linha = 'Salvando…';
  else if (status.tipo === 'mudou') linha = 'Mudanças por salvar';
  else if (status.em) linha = `Salvo às ${hora(status.em)}`;
  else if (modelo.atualizadoEm) linha = `Salvo em ${dia(modelo.atualizadoEm)}${modelo.atualizadoPorNome ? ` por ${modelo.atualizadoPorNome}` : ''}`;

  const situacao = modelo.arquivado
    ? 'Arquivado'
    : modelo.versao === 0
      ? 'Rascunho, ainda sem versão publicada'
      : `Versão ${modelo.versao} publicada`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card px-5 py-3.5 shadow-card">
        <AppLink
          to={listaHref}
          onNavigate={() => { if (pendente.current) gravar(); }}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-semibold text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:anel-foco"
        >
          <ArrowLeft size={15} aria-hidden /> Modelos de contrato
        </AppLink>
        <span aria-hidden className="hidden h-6 w-px bg-border sm:block" />
        <div className="min-w-0 flex-1">
          <input
            value={nome}
            onChange={(e) => trocarNome(e.target.value)}
            readOnly={somenteLeitura}
            aria-label="Nome do modelo"
            placeholder="Nome do modelo"
            className="w-full min-w-0 rounded-md bg-transparent px-1 font-display text-[18px] font-bold leading-tight text-foreground outline-none hover:bg-muted/60 focus:bg-muted/60"
          />
          <div className="mt-0.5 px-1 text-[12.5px] text-muted-foreground" aria-live="polite">
            {situacao}
            {!modelo.arquivado && modelo.versao > 0 && temMudanca && <> · <span className="font-semibold text-amber-700 dark:text-amber-300">mudanças ainda não publicadas</span></>}
            {linha && <> · {linha}</>}
          </div>
        </div>
        <div role="group" aria-label="Ver" className="inline-flex rounded-full border border-border bg-card p-[3px]">
          <button type="button" aria-pressed={modo === 'editar'} onClick={() => setModo('editar')} className={cn(SEG, modo === 'editar' ? 'bg-foreground text-background' : 'text-muted-foreground')}>
            <PencilLine size={14} aria-hidden /> Editar
          </button>
          <button type="button" aria-pressed={modo === 'previa'} onClick={() => { if (editorRef.current) setBlocos(lerBlocos(editorRef.current)); setModo('previa'); }} className={cn(SEG, modo === 'previa' ? 'bg-foreground text-background' : 'text-muted-foreground')}>
            <Eye size={14} aria-hidden /> Prévia
          </button>
        </div>
        {modelo.arquivado ? (
          <SettingsBtn kind="primary" size={36} onClick={desarquivar}>Desarquivar</SettingsBtn>
        ) : (
          <SettingsBtn
            kind="primary"
            size={36}
            aria-disabled={Boolean(problemaDePublicar) || (!temMudanca && modelo.versao > 0)}
            title={problemaDePublicar || (!temMudanca && modelo.versao > 0 ? 'Nada mudou desde a última versão.' : undefined)}
            className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
            onClick={() => {
              if (problemaDePublicar) { toast.error(problemaDePublicar); return; }
              if (!temMudanca && modelo.versao > 0) return;
              setPublicar(true);
            }}
          >
            Publicar versão {proxima}
          </SettingsBtn>
        )}
      </div>

      {modelo.arquivado && (
        <p className="rounded-2xl border border-border bg-muted/60 px-4 py-3 text-[13px] text-muted-foreground">
          Este modelo está arquivado e não pode ser editado. Desarquive para mexer no texto.
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-3">
          {modo === 'editar' && !somenteLeitura && (
            <div role="toolbar" aria-label="Formatação" className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card px-2 py-1.5 shadow-card">
              <Ferramenta titulo="Desfazer" icone={Undo2} onAcao={() => comando('undo')} />
              <Ferramenta titulo="Refazer" icone={Redo2} onAcao={() => comando('redo')} />
              <Separador />
              <select
                aria-label="Tipo de texto"
                defaultValue=""
                onChange={(e) => { const v = e.target.value; e.target.value = ''; if (v) comando('formatBlock', v); }}
                className="h-8 rounded-lg bg-transparent px-2 text-[13px] font-semibold text-slate-700 outline-none hover:bg-muted focus-visible:anel-foco dark:text-slate-300"
              >
                <option value="" disabled>Tipo de texto</option>
                <option value="<p>">Parágrafo</option>
                <option value="<h1>">Título</option>
                <option value="<h2>">Subtítulo</option>
              </select>
              <Separador />
              <Ferramenta titulo="Negrito" icone={Bold} onAcao={() => comando('bold')} />
              <Ferramenta titulo="Itálico" icone={Italic} onAcao={() => comando('italic')} />
              <Ferramenta titulo="Sublinhado" icone={Underline} onAcao={() => comando('underline')} />
              <Separador />
              <Ferramenta titulo="Lista com marcador" icone={List} onAcao={() => comando('insertUnorderedList')} />
              <Ferramenta titulo="Lista numerada" icone={ListOrdered} onAcao={() => comando('insertOrderedList')} />
              <Separador />
              <Ferramenta titulo="Alinhar à esquerda" icone={AlignLeft} onAcao={() => comando('justifyLeft')} />
              <Ferramenta titulo="Centralizar" icone={AlignCenter} onAcao={() => comando('justifyCenter')} />
              <Ferramenta titulo="Alinhar à direita" icone={AlignRight} onAcao={() => comando('justifyRight')} />
              <Ferramenta titulo="Justificar" icone={AlignJustify} onAcao={() => comando('justifyFull')} />
            </div>
          )}
          <div className="rounded-2xl bg-slate-100 px-3 py-6 sm:px-6 sm:py-8 dark:bg-ink-950/60">
            <div hidden={modo !== 'editar'} className={PAGINA} style={FONTE_DO_DOCUMENTO}>
              <div
                ref={editorRef}
                role="textbox"
                aria-multiline="true"
                aria-label="Texto do modelo"
                contentEditable={!somenteLeitura}
                suppressContentEditableWarning
                spellCheck
                onInput={mudou}
                onPaste={colar}
                onDrop={(e) => e.preventDefault()}
                className={cn(BLOCOS_DO_DOCUMENTO, CAMPO_NO_EDITOR, 'min-h-[420px] outline-none [&>*:first-child]:mt-0')}
              />
            </div>
            {modo === 'previa' && <DocumentoContrato blocos={blocos} valores={previa.valores} />}
          </div>
        </div>
        <aside className="rounded-2xl border border-border bg-card p-4 shadow-card xl:sticky xl:top-4">
          <div role="tablist" aria-label="Painel" className="mb-3 flex gap-1 border-b border-border">
            {[
              ['campos', modo === 'previa' ? 'Conferência' : 'Campos'],
              ['versoes', 'Versões'],
            ].map(([id, rotulo]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                onClick={() => setAba(id)}
                className={cn('-mb-px inline-flex items-center gap-1.5 border-b-2 px-2 pb-2 text-[13px] font-semibold focus-visible:outline-none focus-visible:anel-foco',
                  aba === id ? 'border-brand-600 text-foreground' : 'border-transparent text-muted-foreground')}
              >
                {id === 'versoes' && <History size={13} aria-hidden />}{rotulo}
              </button>
            ))}
          </div>
          {aba === 'campos' && modo === 'editar' && <PainelDeCampos usados={usados} onInserir={inserirCampo} desligado={somenteLeitura} />}
          {aba === 'campos' && modo === 'previa' && <PainelDaPrevia db={db} blocos={blocos} previa={previa} />}
          {aba === 'versoes' && <PainelDeVersoes db={db} modelo={modelo} active={active} onRestaurar={restaurar} />}
        </aside>
      </div>

      <FormDialog
        open={publicar}
        onOpenChange={(o) => { if (!publicando) setPublicar(o); }}
        title={`Publicar a versão ${proxima}?`}
        description={modelo.versao === 0
          ? 'A partir daqui este texto passa a ser a versão que vale para o modelo. Depois de publicada, a versão não muda mais.'
          : `Os contratos que já foram enviados ou assinados ficam com a versão que receberam. A versão ${proxima} vale para os próximos envios.`}
        submitLabel={`Publicar versão ${proxima}`}
        submitting={publicando}
        onSubmit={confirmarPublicacao}
      >
        <p className="text-[12.5px] text-muted-foreground">
          Campos no texto: {usados.size}. Confira na Prévia se nada ficou faltando.
        </p>
      </FormDialog>
    </div>
  );
}
