import { useEffect, useState } from 'react';

// A página PÚBLICA do "Não quero mais receber" (/sair/<academia>/<token>), que
// chega no fim do e-mail de relacionamento das mensagens automáticas. Pergunta
// antes de gravar, porque o leitor de links do e-mail abre o link sozinho.
// Quem decide é o servidor (api/_mensagensSair.js); a página não mostra nome
// do aluno, e nenhum buscador a indexa.

async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

const BOTAO = 'inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-900 px-5 text-[15px] font-semibold text-white transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 aria-disabled:opacity-60';

function Cartao({ titulo, children }) {
  return (
    <div className="w-full max-w-[440px] rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
      <h1 className="text-[21px] font-bold text-slate-900">{titulo}</h1>
      {children}
    </div>
  );
}

export function SairScreen({ slug, token }) {
  const teste = slug === 'teste' && !token;
  // null carregando; { found, academia } ou { found: false, limite, falhou }.
  const [capa, setCapa] = useState(teste ? { found: false, teste: true } : null);
  const [estado, setEstado] = useState('pergunta');
  const [erro, setErro] = useState('');

  useEffect(() => {
    if (teste) return undefined;
    let cancelado = false;
    chamar({ action: 'mensagens-sair-info', slug, token })
      .then((r) => { if (!cancelado) setCapa(r.status === 200 && r.found ? r : { found: false, limite: r.status === 429, falhou: r.status >= 500 }); })
      .catch(() => { if (!cancelado) setCapa({ found: false, falhou: true }); });
    return () => { cancelado = true; };
  }, [slug, token, teste]);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    document.title = 'Mensagens da academia';
    return () => meta.remove();
  }, []);

  const confirmar = async () => {
    if (estado === 'gravando') return;
    setEstado('gravando');
    setErro('');
    try {
      const r = await chamar({ action: 'mensagens-sair', slug, token });
      if (r.status === 200 && r.saiu) { setEstado('feito'); return; }
      setEstado('pergunta');
      setErro(r.status === 404 ? 'Este link não vale mais.' : r.message || 'Não deu agora. Tente de novo daqui a pouco.');
    } catch {
      setEstado('pergunta');
      setErro('Não deu agora. Confira a internet e tente de novo.');
    }
  };

  let corpo;
  if (capa === null) corpo = <p className="text-[15px] text-slate-500" role="status">Carregando…</p>;
  else if (capa.teste) {
    corpo = (
      <Cartao titulo="Este é um e-mail de teste">
        <p className="mt-2 text-[15px] text-slate-600">No e-mail de verdade, este link tira o aluno da lista das mensagens de relacionamento.</p>
      </Cartao>
    );
  } else if (!capa.found) {
    corpo = (
      <Cartao titulo={capa.limite ? 'Muitos pedidos seguidos' : capa.falhou ? 'Não deu para abrir agora' : 'Este link não vale'}>
        <p className="mt-2 text-[15px] text-slate-600">
          {capa.limite || capa.falhou ? 'Tente de novo daqui a pouco.' : 'Confira se o endereço veio inteiro do e-mail ou fale com a academia.'}
        </p>
      </Cartao>
    );
  } else if (estado === 'feito') {
    corpo = (
      <Cartao titulo="Pronto">
        <p className="mt-2 text-[15px] text-slate-600" role="status">
          Você não vai mais receber por e-mail as mensagens de relacionamento da {capa.academia}. As mensagens do seu contrato, como parcela e vencimento, continuam chegando.
        </p>
      </Cartao>
    );
  } else {
    corpo = (
      <Cartao titulo="Não quer mais receber esses e-mails?">
        <p className="mt-2 text-[15px] text-slate-600">
          Para de chegar por e-mail as mensagens de relacionamento da {capa.academia}, como aniversário e boas-vindas. As do seu contrato continuam.
        </p>
        <button type="button" onClick={confirmar} aria-disabled={estado === 'gravando' || undefined} className={`${BOTAO} mt-5`}>
          {estado === 'gravando' ? 'Gravando…' : 'Não quero mais receber'}
        </button>
        <p className="mt-3 min-h-5 text-[14px] text-rose-700" role="alert">{erro}</p>
      </Cartao>
    );
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10 text-slate-900" lang="pt-BR">
      {corpo}
    </main>
  );
}
