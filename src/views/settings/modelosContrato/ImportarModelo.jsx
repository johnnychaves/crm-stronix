// Importar um contrato que a academia já tem: um arquivo do Word, um PDF com
// texto ou o texto colado. Os espaços em branco e os pontinhos do arquivo
// viram campos (com a sugestão marcada), e o modelo novo abre no editor.
import { useRef, useState } from 'react';
import { ArrowRight, Check, ClipboardPaste, FileText, FileType2, Upload } from 'lucide-react';
import { cn } from '../../../lib/utils.js';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../components/ui/dialog.jsx';
import { GRUPOS_DE_CAMPOS, nomeDoCampo } from '../../../lib/contratoModelos/campos.js';
import { aplicarLacunas, documentoVazio, marcarLacunas, NOME_MAX, textoParaBlocos } from '../../../lib/contratoModelos/documento.js';
import { criarModelo, problemaDoModelo } from '../../../lib/contratoModelos/modelosWrites.js';
import { SettingsBtn, FIELD_INPUT } from '../settingsBits.jsx';

const TIPOS = [
  { id: 'word', titulo: 'Arquivo do Word', dica: '.docx, até 10 MB', icone: FileText },
  { id: 'pdf', titulo: 'PDF', dica: 'Com texto, não escaneado. Até 15 MB.', icone: FileType2 },
  { id: 'texto', titulo: 'Colar o texto', dica: 'Copie do lugar onde o contrato está.', icone: ClipboardPaste },
];

const MENSAGENS = {
  grande: 'O arquivo é grande demais.',
  'nao-e-docx': 'Esse arquivo não parece um .docx. No Word, use Arquivo, Salvar como, Documento do Word (.docx).',
  'docx-invalido': 'Não deu para abrir esse arquivo do Word. Ele pode estar corrompido.',
  'docx-vazio': 'O arquivo do Word está sem texto.',
  'pdf-sem-texto': 'Esse PDF não tem texto para copiar (deve ser uma imagem escaneada). Cole o texto ou use o arquivo do Word.',
};

const semExtensao = (nome) => String(nome || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, NOME_MAX);

export function ImportarModelo({ open, onOpenChange, db, appUser, onCriado }) {
  const [passo, setPasso] = useState('arquivo');
  const [tipo, setTipo] = useState('word');
  const [texto, setTexto] = useState('');
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState('');
  const [lido, setLido] = useState(null);
  const [nome, setNome] = useState('');
  const [escolhas, setEscolhas] = useState({});
  const [criando, setCriando] = useState(false);
  const arquivoRef = useRef(null);

  const recomecar = () => {
    setPasso('arquivo'); setErro(''); setLido(null); setNome(''); setEscolhas({}); setTexto('');
  };
  const fechar = (o) => {
    if (criando) return;
    onOpenChange(o);
    if (!o) { recomecar(); setTipo('word'); }
  };

  const seguir = (blocos, nomeSugerido, info) => {
    if (documentoVazio(blocos)) { setErro('Não achamos texto para importar.'); return; }
    const marcado = marcarLacunas(blocos);
    setLido({ ...marcado, info, origem: tipo });
    setNome(nomeSugerido || 'Contrato importado');
    setEscolhas(Object.fromEntries(marcado.lacunas.map((l) => [l.n, l.sugestao || ''])));
    setPasso('campos');
  };

  const lerArquivo = async (arquivo) => {
    if (!arquivo) return;
    setErro('');
    setLendo(true);
    try {
      const buffer = await arquivo.arrayBuffer();
      const ehPdf = tipo === 'pdf' || /\.pdf$/i.test(arquivo.name);
      const blocos = ehPdf
        ? await (await import('../../../lib/contratoModelos/pdf.js')).lerPdf(buffer)
        : await (await import('../../../lib/contratoModelos/docx.js')).lerDocx(buffer);
      seguir(blocos, semExtensao(arquivo.name), arquivo.name);
    } catch (e) {
      console.error('importar modelo de contrato', e);
      setErro(MENSAGENS[e?.code] || e?.message || 'Não deu para ler o arquivo.');
    } finally {
      setLendo(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  };

  const lerTexto = () => {
    setErro('');
    seguir(textoParaBlocos(texto), '', null);
  };

  const trocas = lido ? lido.lacunas.filter((l) => escolhas[l.n]).length : 0;
  const criar = async () => {
    const blocos = aplicarLacunas(lido.blocos, escolhas);
    const problema = problemaDoModelo({ nome, blocos });
    if (problema) { setErro(problema); return; }
    setCriando(true);
    setErro('');
    try {
      const id = await criarModelo({ db, nome, blocos, origem: lido.origem, appUser });
      onOpenChange(false);
      recomecar();
      onCriado(id);
    } catch (e) {
      console.error('criar modelo importado', e);
      setErro('Não deu para criar o modelo. Tente de novo.');
    } finally {
      setCriando(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[760px]">
        <div className="border-b border-border px-6 pb-4 pt-5">
          <div className="mb-3 flex items-center gap-2 text-[12px] font-semibold">
            <span className={cn('inline-flex items-center gap-1', passo === 'arquivo' ? 'text-brand-700 dark:text-brand-300' : 'text-emerald-700 dark:text-emerald-300')}>
              {passo !== 'arquivo' && <Check size={13} aria-hidden />} 1. Arquivo
            </span>
            <span aria-hidden className="h-px w-6 bg-border" />
            <span className={passo === 'campos' ? 'text-brand-700 dark:text-brand-300' : 'text-muted-foreground'}>2. Campos</span>
            <span aria-hidden className="h-px w-6 bg-border" />
            <span className="text-muted-foreground">3. Editor</span>
          </div>
          {passo === 'arquivo' ? (
            <>
              <DialogTitle className="font-display text-[20px] font-bold text-foreground">Importar um contrato</DialogTitle>
              <DialogDescription className="mt-1 text-[13px]">
                Traga o contrato que a academia já usa. Negrito, títulos e listas vêm junto; imagens e tabelas viram texto.
              </DialogDescription>
            </>
          ) : (
            <>
              <DialogTitle className="font-display text-[20px] font-bold text-foreground">
                {lido?.lacunas.length
                  ? (lido.lacunas.length === 1 ? 'Achamos 1 lugar para preencher' : `Achamos ${lido.lacunas.length} lugares para preencher`)
                  : 'Nenhum espaço em branco no texto'}
              </DialogTitle>
              <DialogDescription className="mt-1 text-[13px]">
                {lido?.lacunas.length
                  ? 'Os espaços em branco e os pontinhos viram campos que o sistema preenche na venda. Escolha "Deixar como está" no que não for dado do aluno.'
                  : 'Você pode pôr os campos no editor, clicando onde cada dado entra.'}
              </DialogDescription>
            </>
          )}
        </div>

        {passo === 'arquivo' && (
          <div className="flex flex-col gap-4 px-6 py-5">
            <div role="radiogroup" aria-label="De onde vem o contrato" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TIPOS.map((t) => {
                const Icone = t.icone;
                const on = tipo === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => { setTipo(t.id); setErro(''); }}
                    className={cn('flex flex-col items-start gap-1 rounded-xl border px-3.5 py-3 text-left transition focus-visible:outline-none focus-visible:anel-foco',
                      on ? 'border-brand-600 bg-brand-50/70 dark:bg-brand-500/10' : 'border-border hover:bg-muted/60')}
                  >
                    <Icone size={18} aria-hidden className={on ? 'text-brand-700 dark:text-brand-300' : 'text-muted-foreground'} />
                    <span className="text-[13.5px] font-semibold text-foreground">{t.titulo}</span>
                    <span className="text-[12px] text-muted-foreground">{t.dica}</span>
                  </button>
                );
              })}
            </div>
            {tipo === 'texto' ? (
              <textarea
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                rows={10}
                aria-label="Texto do contrato"
                placeholder="Cole aqui o texto do contrato"
                className="w-full rounded-[10px] border border-border bg-card px-3 py-2.5 text-[13px] leading-relaxed outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20"
              />
            ) : (
              <label className={cn('flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-10 text-center transition hover:border-brand-600 focus-within:anel-foco',
                lendo && 'pointer-events-none opacity-60')}
              >
                <Upload size={20} aria-hidden className="text-muted-foreground" />
                <span className="text-[13.5px] font-semibold text-foreground">{lendo ? 'Lendo o arquivo…' : `Escolher o ${tipo === 'pdf' ? 'PDF' : 'arquivo do Word'}`}</span>
                <span className="text-[12px] text-muted-foreground">O arquivo fica só no seu computador; guardamos o texto do modelo.</span>
                <input
                  ref={arquivoRef}
                  type="file"
                  className="sr-only"
                  accept={tipo === 'pdf' ? 'application/pdf,.pdf' : '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'}
                  onChange={(e) => lerArquivo(e.target.files?.[0])}
                />
              </label>
            )}
          </div>
        )}

        {passo === 'campos' && lido && (
          <div className="flex max-h-[52dvh] flex-col gap-3 overflow-y-auto px-6 py-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-semibold text-slate-700 dark:text-slate-300">Nome do modelo</span>
              <input className={FIELD_INPUT} value={nome} maxLength={NOME_MAX} onChange={(e) => setNome(e.target.value)} />
            </label>
            {lido.info && (
              <div className="flex items-center gap-2.5 rounded-xl bg-muted/70 px-3 py-2 text-[12.5px] text-slate-700 dark:text-slate-300">
                <FileText size={16} aria-hidden className="shrink-0 text-blue-600 dark:text-blue-400" />
                <span className="min-w-0 truncate"><b>{lido.info}</b></span>
              </div>
            )}
            {lido.lacunas.length > 0 && (
              <ul className="flex flex-col">
                {lido.lacunas.map((l) => (
                  <li key={l.n} className="flex flex-col gap-2 border-b border-border py-3 last:border-b-0 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1 truncate text-[13px] text-slate-600 dark:text-slate-400" style={{ fontFamily: 'Georgia, serif' }}>
                      …{l.antes} <span className="rounded bg-amber-100 px-1 font-semibold text-amber-900 dark:bg-amber-500/25 dark:text-amber-100">____</span>
                    </div>
                    <ArrowRight size={14} aria-hidden className="hidden shrink-0 text-muted-foreground sm:block" />
                    <select
                      aria-label={`Campo para o espaço depois de "${l.antes.slice(-30)}"`}
                      value={escolhas[l.n] || ''}
                      onChange={(e) => setEscolhas((s) => ({ ...s, [l.n]: e.target.value }))}
                      className={cn(FIELD_INPUT, 'h-9 sm:w-[230px]', !escolhas[l.n] && 'text-muted-foreground')}
                    >
                      <option value="">Deixar como está</option>
                      {GRUPOS_DE_CAMPOS.map((g) => (
                        <optgroup key={g.id} label={g.nome}>
                          {g.campos.map((c) => <option key={c.id} value={c.id}>{nomeDoCampo(c.id)}</option>)}
                        </optgroup>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {erro && <p role="alert" className="mx-6 mb-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12.5px] text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100">{erro}</p>}

        <div className="flex flex-wrap items-center gap-2 border-t border-border px-6 py-3.5">
          <span className="text-[12.5px] text-muted-foreground">Dá para pôr outros campos depois, no editor.</span>
          <span className="flex-1" />
          {passo === 'campos'
            ? <SettingsBtn size={36} onClick={recomecar} disabled={criando}>Voltar</SettingsBtn>
            : <SettingsBtn size={36} onClick={() => fechar(false)}>Cancelar</SettingsBtn>}
          {passo === 'arquivo' && tipo === 'texto' && (
            <SettingsBtn kind="primary" size={36} onClick={lerTexto} disabled={!texto.trim()}>Continuar</SettingsBtn>
          )}
          {passo === 'campos' && (
            <SettingsBtn kind="primary" size={36} onClick={criar} disabled={criando}>
              {criando ? 'Criando…' : trocas ? `Trocar ${trocas} e abrir no editor` : 'Abrir no editor'}
            </SettingsBtn>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
