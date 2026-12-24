import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronRight, CreditCard, Lock, QrCode } from 'lucide-react';
import { formatCPF } from '../../lib/masks.js';
import { accentVars } from '../../lib/accentColor.js';
import { fmtBRL } from '../../lib/format.js';

// A página PÚBLICA do cartão do plano recorrente (/cartao/<academia>/<id>,
// STRONIX Pay), aberta pelo link que a academia manda, sem login. Quem decide
// tudo é o servidor (api/_payRecorrencia.js). O número do cartão é digitado na
// página da Stripe, nunca aqui.

async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

const reais = (c) => fmtBRL((c || 0) / 100);
const data = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const FOCO = 'outline-none focus-visible:ring-2 focus-visible:ring-[var(--ur-acc)] focus-visible:ring-offset-2';
const BOTAO = `flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-[var(--ur-acc)] px-5 text-[16px] font-semibold text-[var(--ur-acc-ink)] transition hover:brightness-110 aria-disabled:opacity-60 ${FOCO}`;
const CAMPO = 'h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-[17px] text-slate-900 outline-none focus:border-[var(--ur-acc)] focus:ring-2 focus:ring-[var(--ur-acc)]/30';
const TITULO = 'text-[27px] font-bold leading-[1.12] tracking-tight text-balance outline-none';

const Linhas = ({ itens }) => (
  <dl className="mt-3 divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
    {itens.filter((i) => i[1]).map(([r, v]) => (
      <div key={r} className="flex items-baseline justify-between gap-4 px-4 py-3 text-[15px]">
        <dt className="text-slate-500">{r}</dt><dd className="text-right font-semibold tabular-nums">{v}</dd>
      </div>
    ))}
  </dl>
);

const Valor = ({ rotulo, centavos, porMes }) => (
  <div className="mt-5 rounded-2xl bg-white px-4 py-4 ring-1 ring-slate-200">
    <p className="text-[14px] text-slate-500">{rotulo}</p>
    <p className="mt-0.5 text-[32px] font-bold leading-none tracking-tight tabular-nums">
      {reais(centavos)}{porMes && <span className="text-[15px] font-medium tracking-normal text-slate-500"> por mês</span>}
    </p>
  </div>
);

function Opcao({ Icone, titulo, texto, cheio, ...props }) {
  return (
    <button type="button" className={`flex w-full items-center gap-3.5 rounded-2xl px-4 py-4 text-left ${FOCO} ${cheio ? 'bg-[var(--ur-acc)] text-[var(--ur-acc-ink)]' : 'bg-white ring-1 ring-slate-200'}`} {...props}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${cheio ? 'bg-white/20' : 'bg-slate-100 text-slate-700'}`}><Icone size={21} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <b className="block text-[16px] font-semibold">{titulo}</b>
        <span className={`block text-[13.5px] leading-snug ${cheio ? '' : 'text-slate-500'}`}>{texto}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
}

function Formulario({ p, ids, ir, enviando, erro, setErro }) {
  const [concordo, setConcordo] = useState(false);
  const [outro, setOutro] = useState(false);
  const [nome, setNome] = useState('');
  const [cpf, setCpf] = useState('');
  const id = useId();
  const trocar = p.situacao !== 'cadastrar';

  const enviar = (e) => {
    e.preventDefault();
    if (!concordo) { setErro('Marque que autoriza a cobrança.'); return; }
    if (outro && (!nome.trim().includes(' ') || cpf.replace(/\D/g, '').length !== 11)) { setErro('Digite o nome completo e o CPF do dono do cartão.'); return; }
    ir({ action: 'cartao-comecar', ...ids, concordo: true, ...(outro ? { titular: { nome, cpf } } : {}) });
  };

  return (
    <form onSubmit={enviar} noValidate>
      <Valor rotulo={p.plano} centavos={p.valorCentavos} porMes />
      <Linhas itens={[
        trocar && p.cartao?.final ? ['Cartão de hoje', `${p.cartao.bandeira} final ${p.cartao.final}`] : ['', null],
        [trocar ? 'Cobrança agora' : 'Primeira cobrança', p.agoraCentavos ? (trocar ? reais(p.agoraCentavos) : 'Hoje') : null],
        ['Depois', p.proxima ? `Todo dia ${p.dia}` : null],
        p.renova ? ['Renova sozinho em', data(p.renovaEm)] : ['Última cobrança', data(p.ultima)],
      ]} />
      <label className="mt-5 flex cursor-pointer items-start gap-3 text-[15px] leading-snug">
        <input type="checkbox" checked={concordo} onChange={(e) => { setConcordo(e.target.checked); setErro(''); }} className={`mt-px size-6 shrink-0 cursor-pointer rounded-lg accent-[var(--ur-acc)] ${FOCO}`} />
        <span>{p.aceite}</span>
      </label>
      <details className="mt-3 text-[14px]">
        <summary className={`inline-flex min-h-11 cursor-pointer list-none items-center rounded-lg font-semibold text-[var(--ur-acc)] ${FOCO}`}>Regras de cancelamento</summary>
        <ul className="list-disc space-y-1.5 pb-2 pl-5 leading-snug text-slate-600">{p.regras.map((r) => <li key={r}>{r}</li>)}</ul>
      </details>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
        <input type="checkbox" checked={outro} onChange={(e) => { setOutro(e.target.checked); setErro(''); }} className={`size-6 shrink-0 cursor-pointer accent-[var(--ur-acc)] ${FOCO}`} />
        O cartão é de outra pessoa
      </label>
      {outro && (
        <div className="mt-2 flex flex-col gap-3">
          <label htmlFor={`${id}-n`} className="flex flex-col gap-1.5 text-[14px] font-semibold">Nome do dono do cartão
            <input id={`${id}-n`} className={`${CAMPO} font-normal`} autoComplete="off" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label htmlFor={`${id}-c`} className="flex flex-col gap-1.5 text-[14px] font-semibold">CPF do dono do cartão
            <input id={`${id}-c`} className={`${CAMPO} font-normal tabular-nums`} autoComplete="off" inputMode="numeric" maxLength={14} placeholder="000.000.000-00" value={cpf} onChange={(e) => setCpf(formatCPF(e.target.value))} />
          </label>
        </div>
      )}
      <p role="alert" className="min-h-6 pt-2 text-[14px] font-medium text-rose-700">{erro}</p>
      <button type="submit" className={BOTAO} aria-disabled={enviando}>{enviando ? 'Abrindo…' : 'Continuar para o cartão'}</button>
      <p className="mt-3 flex items-start gap-1.5 text-[13px] leading-snug text-slate-500"><Lock size={14} className="mt-px shrink-0" aria-hidden="true" />O cartão é digitado na página da Stripe. A academia não vê o número.</p>
    </form>
  );
}

const FIM = {
  encerrado: ['Este plano não é mais cobrado no cartão.', 'Se tiver dúvida, fale com a academia.'],
  vencido: ['O link passou do prazo.', 'Peça um novo à academia.'],
  processando: ['Estamos conferindo a cobrança.', 'Abra este link de novo em alguns minutos.'],
};

export function CartaoScreen({ slug, id }) {
  const [p, setP] = useState(null);
  const [trocando, setTrocando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const titulo = useRef(null);
  const [voltou] = useState(() => new URLSearchParams(window.location.search).has('volta'));

  useEffect(() => {
    let vivo = true;
    let relogio = null;
    // Quem volta da Stripe pode chegar antes da confirmação: pergunta de novo por
    // até 20 segundos.
    const ler = (vez) => chamar({ action: 'cartao-info', slug, id })
      .then((r) => {
        if (!vivo) return;
        const ok = r.status === 200 && r.found;
        if (ok && voltou && ['cadastrar', 'trocar', 'recusado'].includes(r.situacao) && vez < 8) {
          setP({ found: true, situacao: 'esperando', academia: r.academia, logoUrl: r.logoUrl, cor: r.cor });
          relogio = setTimeout(() => ler(vez + 1), 2500);
          return;
        }
        setP(ok ? r : { found: false, limite: r.status === 429, falhou: r.status >= 500 });
      })
      .catch(() => { if (vivo) setP({ found: false, falhou: true }); });
    ler(0);
    return () => { vivo = false; clearTimeout(relogio); };
  }, [slug, id, voltou]);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  useEffect(() => { document.title = p?.found ? `Cartão do plano · ${p.academia}` : 'Cartão do plano'; }, [p]);
  useEffect(() => { titulo.current?.focus(); }, [p?.situacao, trocando]);

  const ir = async (body) => {
    if (enviando) return;
    setErro('');
    setEnviando(true);
    try {
      const r = await chamar(body);
      if (r.status === 200 && typeof r.ir === 'string' && r.ir.startsWith('https://')) { window.location.assign(r.ir); return; }
      if (r.status === 200) { setP(r.found ? r : { found: false }); setTrocando(false); } else setErro(r.message || 'Não deu para abrir agora. Tente de novo em instantes.');
    } catch {
      setErro('Não deu para abrir agora. Confira a internet e tente de novo.');
    }
    setEnviando(false);
  };

  const moldura = (filhos) => (
    <main style={accentVars(p?.cor)} className="min-h-dvh bg-slate-50 px-5 pb-10 pt-8 text-slate-900">
      <div className="mx-auto w-full max-w-[440px]">
        {p?.found && (p.logoUrl ? <img src={p.logoUrl} alt={p.academia} className="h-9 max-w-[180px] object-contain object-left" /> : <b className="text-[16px]">{p.academia}</b>)}
        {filhos}
      </div>
    </main>
  );
  const recado = (t, texto) => moldura(
    <div className="mt-24 text-center"><h1 ref={titulo} tabIndex={-1} className={TITULO}>{t}</h1>{texto && <p className="mt-2 text-[16px] text-slate-600">{texto}</p>}</div>,
  );

  if (!p) return moldura(<p role="status" className="mt-24 text-center text-[15px] text-slate-600">Abrindo…</p>);
  if (!p.found) {
    if (p.limite) return recado('Muitas tentativas.', 'Aguarde um pouco e abra o link de novo.');
    if (p.falhou) return recado('Não deu para abrir agora.', 'Tente de novo em instantes.');
    return recado('Não encontramos este link.', 'Ele pode ter sido trocado por um mais novo. Use o último que a academia mandou.');
  }
  if (p.situacao === 'esperando') return moldura(<p role="status" className="mt-24 text-center text-[16px] text-slate-600">Confirmando com o banco…</p>);
  if (FIM[p.situacao]) return recado(...FIM[p.situacao]);

  if (p.situacao === 'pronto') {
    return moldura(
      <>
        <div className="mt-16 flex flex-col items-center text-center">
          <span className="grid size-[84px] place-items-center rounded-full bg-emerald-600 text-white motion-safe:animate-in motion-safe:zoom-in-75" aria-hidden="true"><Check size={44} strokeWidth={3} /></span>
          <h1 ref={titulo} tabIndex={-1} className={`mt-6 ${TITULO}`}>{p.primeiroNome ? `Tudo certo, ${p.primeiroNome}` : 'Tudo certo'}</h1>
          <p className="mt-2 text-[16px] text-slate-600">{p.cobradoCentavos ? `A cobrança de ${reais(p.cobradoCentavos)} foi aprovada.` : 'O cartão novo já vale para as próximas cobranças.'}</p>
        </div>
        <div className="mt-8" />
        <Linhas itens={[
          ['Cartão', p.cartao?.final ? `${p.cartao.bandeira} final ${p.cartao.final}` : null],
          ['Próxima cobrança', data(p.proxima)],
          ['Última cobrança', p.renova ? null : data(p.ultima)],
        ]} />
        <p className="mt-4 text-center text-[14px] text-slate-500">Você já pode fechar esta página.</p>
      </>,
    );
  }

  const formulario = <Formulario p={p} ids={{ slug, id }} ir={ir} enviando={enviando} erro={erro} setErro={setErro} />;
  if (p.situacao === 'recusado' && !trocando) {
    return moldura(
      <>
        <h1 ref={titulo} tabIndex={-1} className={`mt-6 ${TITULO}`}>Seu cartão não passou</h1>
        <p className="mt-2 text-[16px] leading-snug text-slate-600">
          O banco recusou a cobrança de {data(p.recusada.dia).slice(0, 5)}{p.cartao?.final ? ` no ${p.cartao.bandeira} final ${p.cartao.final}` : ''}.
        </p>
        <Valor rotulo={`${p.plano}, parcela ${p.recusada.rotulo}`} centavos={p.agoraCentavos} />
        <div className="mt-5 flex flex-col gap-2.5">
          <Opcao Icone={CreditCard} titulo="Trocar o cartão" texto="Paga agora e segue no cartão novo" cheio onClick={() => { setErro(''); setTrocando(true); }} />
          <Opcao Icone={QrCode} titulo="Pagar só este mês por Pix" texto="O cartão de hoje continua para os próximos" aria-disabled={enviando} onClick={() => ir({ action: 'cartao-pix', slug, id })} />
        </div>
        <p role="alert" className="min-h-6 pt-2 text-[14px] font-medium text-rose-700">{erro}</p>
        {p.recusada.proximaEm && <p className="text-center text-[14px] leading-snug text-slate-500">Se preferir não fazer nada, tentamos de novo no mesmo cartão em {data(p.recusada.proximaEm).slice(0, 5)}.</p>}
      </>,
    );
  }
  return moldura(
    <>
      <h1 ref={titulo} tabIndex={-1} className={`mt-6 ${TITULO}`}>
        {p.situacao === 'cadastrar' ? `${p.primeiroNome ? `${p.primeiroNome}, cadastre` : 'Cadastre'} o cartão do seu plano` : 'Troque o cartão do seu plano'}
      </h1>
      {formulario}
    </>,
  );
}
