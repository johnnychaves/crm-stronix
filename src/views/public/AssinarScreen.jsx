import { useEffect, useId, useRef, useState } from 'react';
import { formatCPF } from '../../lib/masks.js';
import { accentVars } from '../../lib/accentColor.js';
import { mascaraDeData, quandoAssinou, rotulosDaConferencia } from '../../lib/contratoModelos/assinatura.js';
import { DocumentoContrato } from '../settings/modelosContrato/DocumentoContrato.jsx';
import { QuadroDeAssinatura } from '../../components/assinatura/QuadroDeAssinatura.jsx';

// A página PÚBLICA do contrato para assinar (/assinar/<academia>/<id>; etapa 2
// dos modelos de contrato), aberta pelo link que chega por e-mail ou WhatsApp,
// sem login. Quem decide tudo é o servidor (api/_assinaturaPublica.js): a
// página pergunta o CPF e a data de nascimento, mostra o texto, recebe o
// desenho e mostra o registro. O CPF e a data ficam só na memória da página.
// O título da aba não leva nome, e nenhum buscador indexa a página.

async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

const BOTAO = 'inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-[15px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[var(--ur-acc)] disabled:opacity-50';
const BOTAO_PRI = `${BOTAO} bg-[var(--ur-acc)] text-[var(--ur-acc-ink)] hover:brightness-110`;
const BOTAO_SEC = `${BOTAO} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
const CAMPO = 'h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[17px] tabular-nums text-slate-900 outline-none focus:border-[var(--ur-acc)] focus:ring-2 focus:ring-[var(--ur-acc)]/30';

function Topo({ capa }) {
  return (
    <header className="flex items-center justify-between gap-4 print:hidden">
      {capa.logoUrl
        ? <img src={capa.logoUrl} alt={capa.academia} className="h-9 max-w-[180px] object-contain" />
        : <b className="text-[17px] text-slate-900">{capa.academia}</b>}
      {capa.codigo && <span className="text-[12px] tabular-nums text-slate-500">{capa.codigo}</span>}
    </header>
  );
}

function Mensagem({ titulo, texto }) {
  return (
    <div className="mt-10 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
      <h1 className="text-[20px] font-bold text-slate-900">{titulo}</h1>
      {texto && <p className="mt-2 text-[15px] text-slate-600">{texto}</p>}
    </div>
  );
}

function Conferir({ capa, onAberto }) {
  const [cpf, setCpf] = useState('');
  const [nasc, setNasc] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const id = useId();
  const rot = rotulosDaConferencia(capa.papel);
  const assinado = capa.situacao === 'assinado';

  const abrir = async (e) => {
    e.preventDefault();
    if (enviando) return;
    if (cpf.replace(/\D/g, '').length !== 11) { setErro('Digite o CPF com os 11 números.'); return; }
    if (nasc.length !== 10) { setErro('Digite a data no formato dia/mês/ano.'); return; }
    setErro('');
    setEnviando(true);
    try {
      const r = await chamar({ action: 'assinatura-abrir', slug: capa.slug, id: capa.id, cpf, nascimento: nasc });
      if (r.status === 200 && r.found && r.documento) { onAberto(r, { cpf, nascimento: nasc }); return; }
      if (r.status === 200 && !r.found) { setErro('Este link não vale mais. Peça um novo à academia.'); return; }
      setErro(r.message || 'Não deu para abrir agora. Tente de novo em instantes.');
    } catch {
      setErro('Não deu para abrir agora. Confira a internet e tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={abrir} noValidate className="mt-8 flex flex-col gap-5">
      <div>
        <h1 className="text-[24px] font-bold leading-tight text-slate-900">
          {assinado ? 'Este contrato já foi assinado.' : `Olá, ${capa.primeiroNome || 'tudo bem'}.`}
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate-600">
          {assinado
            ? 'Para ver o contrato e o registro da assinatura, confirme quem é você.'
            : capa.papel === 'responsavel'
              ? `A ${capa.academia} mandou o contrato de matrícula do aluno que você é responsável. Para abrir, confirme quem é você.`
              : `A ${capa.academia} mandou o seu contrato para assinar. Para abrir, confirme quem é você.`}
        </p>
      </div>
      <label className="flex flex-col gap-1.5" htmlFor={`${id}-cpf`}>
        <span className="text-[14px] font-semibold text-slate-800">{rot.cpf}</span>
        <input
          id={`${id}-cpf`} className={CAMPO} inputMode="numeric" autoComplete="off" placeholder="000.000.000-00"
          value={cpf} onChange={(e) => setCpf(formatCPF(e.target.value))} maxLength={14}
        />
      </label>
      <label className="flex flex-col gap-1.5" htmlFor={`${id}-nasc`}>
        <span className="text-[14px] font-semibold text-slate-800">{rot.nascimento}</span>
        <input
          id={`${id}-nasc`} className={CAMPO} inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa"
          value={nasc} onChange={(e) => setNasc(mascaraDeData(e.target.value))} maxLength={10}
        />
      </label>
      <p role="alert" className="min-h-5 text-[14px] font-medium text-rose-700">{erro}</p>
      <button type="submit" className={BOTAO_PRI} aria-disabled={enviando}>
        {enviando ? 'Conferindo…' : assinado ? 'Ver o contrato' : 'Abrir o contrato'}
      </button>
      <p className="text-center text-[12.5px] text-slate-500">Os dados servem só para conferir que é você. A academia já tem o seu cadastro.</p>
    </form>
  );
}

function Registro({ doc }) {
  const a = doc.assinatura;
  return (
    <section aria-labelledby="registro-titulo" className="mx-auto mt-6 w-full max-w-[720px] rounded-2xl bg-white p-6 ring-1 ring-emerald-200 print:break-inside-avoid print:ring-slate-300">
      <h2 id="registro-titulo" className="text-[17px] font-bold text-emerald-800">Assinado eletronicamente</h2>
      <img src={a.desenho} alt={`Assinatura de ${a.nome}`} className="mt-4 h-24 max-w-full object-contain" />
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2">
        <div><dt className="text-slate-500">Quem assinou</dt><dd className="font-semibold text-slate-900">{a.nome}</dd></div>
        <div><dt className="text-slate-500">CPF</dt><dd className="tabular-nums text-slate-900">{a.cpfFinal}</dd></div>
        <div><dt className="text-slate-500">Quando</dt><dd className="tabular-nums text-slate-900">{quandoAssinou(a.em)} (horário de Brasília)</dd></div>
        <div><dt className="text-slate-500">Código do contrato</dt><dd className="tabular-nums text-slate-900">{doc.codigo}{doc.versao ? ` · versão ${doc.versao}` : ''}</dd></div>
      </dl>
      <p className="mt-4 text-[12.5px] leading-relaxed text-slate-500">
        Assinatura eletrônica com a conferência do CPF e da data de nascimento, guardada com a hora do servidor, o aparelho e o código de verificação do texto (MP 2.200-2/2001, art. 10, § 2º, e Lei 14.063/2020).
      </p>
    </section>
  );
}

function Assinar({ capa, doc, conferencia, onAssinado }) {
  const [concordo, setConcordo] = useState(false);
  const [desenho, setDesenho] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const id = useId();

  const assinar = async () => {
    if (enviando) return;
    if (!concordo) { setErro('Marque que leu e concorda com o contrato.'); return; }
    if (!desenho) { setErro('Desenhe a sua assinatura no quadro.'); return; }
    setErro('');
    setEnviando(true);
    try {
      const r = await chamar({
        action: 'assinatura-assinar', slug: capa.slug, id: capa.id, ...conferencia, desenho, concordo: true, hash: doc.hash,
      });
      if (r.status === 200 && r.documento?.assinatura) { onAssinado(r); return; }
      setErro(r.message || 'Não deu para assinar agora. Tente de novo em instantes.');
    } catch {
      setErro('Não deu para assinar agora. Confira a internet e tente de novo.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-t`} className="mx-auto mt-6 flex w-full max-w-[720px] flex-col gap-4 rounded-2xl bg-white p-6 ring-1 ring-slate-200 print:hidden">
      <h2 id={`${id}-t`} className="text-[18px] font-bold text-slate-900">Assinar</h2>
      <label className="flex items-start gap-3 text-[15px] leading-snug text-slate-800">
        <input type="checkbox" checked={concordo} onChange={(e) => setConcordo(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--ur-acc)]" />
        <span>
          Li o contrato e concordo com ele
          {doc.papel === 'responsavel' && doc.nomeDoAluno ? `, como responsável por ${doc.nomeDoAluno}` : ''}.
        </span>
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold text-slate-800">Sua assinatura</span>
        <QuadroDeAssinatura onChange={setDesenho} desabilitado={enviando} />
      </div>
      <p role="alert" className="min-h-5 text-[14px] font-medium text-rose-700">{erro}</p>
      <button type="button" onClick={assinar} className={BOTAO_PRI} aria-disabled={enviando}>
        {enviando ? 'Assinando…' : 'Assinar o contrato'}
      </button>
      <p className="text-[12.5px] text-slate-500">Ao assinar, guardamos o seu nome, o final do CPF, a hora, o aparelho e o desenho, junto com o código do texto que você leu.</p>
    </section>
  );
}

export function AssinarScreen({ slug, id }) {
  const [capa, setCapa] = useState(null);
  const [aberto, setAberto] = useState(null); // { doc, conferencia }
  const [acabouDeAssinar, setAcabouDeAssinar] = useState(false);
  const topo = useRef(null);

  useEffect(() => {
    let cancelado = false;
    chamar({ action: 'assinatura-info', slug, id })
      .then((r) => {
        if (cancelado) return;
        setCapa(r.status === 200 && r.found ? { ...r, slug, id } : { found: false, limite: r.status === 429, falhou: r.status >= 500 || r.status === 0 });
      })
      .catch(() => { if (!cancelado) setCapa({ found: false, falhou: true }); });
    return () => { cancelado = true; };
  }, [slug, id]);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    document.title = capa?.found ? `Contrato · ${capa.academia}` : 'Contrato';
  }, [capa]);

  const doc = aberto?.doc;
  useEffect(() => {
    if (doc) topo.current?.focus();
  }, [doc, acabouDeAssinar]);

  const vars = accentVars(capa?.cor);
  const moldura = (filhos) => (
    <main style={vars} className="min-h-dvh bg-slate-50 px-4 py-6 text-slate-900 sm:px-6 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-[760px]">{filhos}</div>
    </main>
  );

  if (!capa) return moldura(<p role="status" className="mt-16 text-center text-[15px] text-slate-600">Abrindo o contrato…</p>);
  if (!capa.found) {
    const [titulo, texto] = capa.limite
      ? ['Muitas tentativas.', 'Aguarde um pouco e abra o link de novo.']
      : capa.falhou
        ? ['Não deu para abrir agora.', 'Tente de novo em instantes.']
        : ['Não encontramos este contrato.', 'O link pode ter sido trocado por um mais novo. Use o último que a academia mandou.'];
    return moldura(<Mensagem titulo={titulo} texto={texto} />);
  }

  if (!doc) {
    if (capa.situacao === 'vencido') {
      return moldura(<><Topo capa={capa} /><Mensagem titulo="O link passou do prazo." texto={`Peça um novo à ${capa.academia}.`} /></>);
    }
    return moldura(<><Topo capa={capa} /><Conferir capa={capa} onAberto={(r, conferencia) => setAberto({ doc: r.documento, conferencia })} /></>);
  }

  const assinado = Boolean(doc.assinatura);
  return moldura(
    <>
      <Topo capa={capa} />
      <div ref={topo} tabIndex={-1} className="mt-6 outline-none print:hidden">
        {assinado ? (
          <div className="rounded-2xl bg-emerald-50 p-5 ring-1 ring-emerald-200" role={acabouDeAssinar ? 'status' : undefined}>
            <h1 className="text-[20px] font-bold text-emerald-900">{acabouDeAssinar ? 'Pronto, contrato assinado.' : 'Contrato assinado.'}</h1>
            <p className="mt-1 text-[14.5px] text-emerald-900/80">Você pode salvar uma cópia em PDF. A academia também fica com a cópia.</p>
            <button type="button" className={`${BOTAO_SEC} mt-4`} onClick={() => window.print()}>Salvar em PDF</button>
          </div>
        ) : doc.situacao === 'vencido' ? (
          <Mensagem titulo="O link passou do prazo." texto={`Peça um novo à ${capa.academia}.`} />
        ) : (
          <>
            <h1 className="text-[20px] font-bold text-slate-900">Leia o contrato até o fim</h1>
            <p className="mt-1 text-[14.5px] text-slate-600">A assinatura fica no final da página.</p>
          </>
        )}
      </div>
      <div className="mt-6">
        <DocumentoContrato blocos={doc.blocos} className="print:shadow-none print:ring-0" />
      </div>
      {assinado
        ? <Registro doc={doc} />
        : doc.situacao !== 'vencido' && (
          <Assinar
            capa={capa} doc={doc} conferencia={aberto.conferencia}
            onAssinado={(r) => { setAberto((v) => ({ ...v, doc: r.documento })); setAcabouDeAssinar(true); }}
          />
        )}
      <p className="mt-8 text-center text-[12px] text-slate-400 print:mt-4">Contrato enviado pela {capa.academia} pelo STRONIX Gestão</p>
    </>,
  );
}
