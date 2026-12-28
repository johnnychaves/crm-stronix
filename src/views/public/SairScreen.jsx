import { useEffect, useRef, useState } from 'react';
import { Alert } from './IndicacaoPartes.jsx';
import { Abrindo, PaginaClara, Recado } from './PorLinkPartes.jsx';

// A página PÚBLICA do "Não quero mais receber" (/sair/<academia>/<token>), que
// chega no fim do e-mail de relacionamento das mensagens automáticas. Pergunta
// antes de gravar, porque o leitor de links do e-mail abre o link sozinho.
// Quem decide é o servidor (api/_mensagensSair.js); a página não mostra nome
// do aluno, e nenhum buscador a indexa. O visual é o das páginas abertas por link.

async function chamar(body) {
  const r = await fetch('/api/tenant-resolve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const dados = await r.json().catch(() => ({}));
  return { status: r.status, ...dados };
}

export function SairScreen({ slug, token }) {
  const teste = slug === 'teste' && !token;
  // null carregando; { found, academia } ou { found: false, limite, falhou }.
  const [capa, setCapa] = useState(teste ? { found: false, teste: true } : null);
  const [estado, setEstado] = useState('pergunta');
  const [erro, setErro] = useState('');
  const pronto = useRef(null);

  // Depois de gravar, o foco vai para o Pronto, que é o que o leitor de tela lê.
  useEffect(() => { if (estado === 'feito') pronto.current?.focus(); }, [estado]);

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
  if (capa === null) corpo = <Abrindo>Carregando…</Abrindo>;
  else if (capa.teste) corpo = <Recado titulo="Este é um e-mail de teste" texto="No e-mail de verdade, este link tira o aluno da lista das mensagens de relacionamento." />;
  else if (!capa.found) {
    corpo = (
      <Recado
        titulo={capa.limite ? 'Muitos pedidos seguidos' : capa.falhou ? 'Não deu para abrir agora' : 'Este link não vale'}
        texto={capa.limite || capa.falhou ? 'Tente de novo daqui a pouco.' : 'Confira se o endereço veio inteiro do e-mail ou fale com a academia.'}
      />
    );
  } else if (estado === 'feito') {
    corpo = (
      <Recado
        tituloRef={pronto}
        titulo="Pronto"
        texto={`Você não vai mais receber por e-mail as mensagens de relacionamento da ${capa.academia}. As mensagens do seu contrato, como parcela e vencimento, continuam chegando.`}
      />
    );
  } else {
    corpo = (
      <>
        <Recado
          titulo="Não quer mais receber esses e-mails?"
          texto={`Para de chegar por e-mail as mensagens de relacionamento da ${capa.academia}, como aniversário e boas-vindas. As do seu contrato continuam.`}
        />
        <div className="ur-acao">
          {erro && <Alert>{erro}</Alert>}
          <button type="button" onClick={confirmar} aria-disabled={estado === 'gravando' || undefined} className="ur-btn">
            {estado === 'gravando' ? 'Gravando…' : 'Não quero mais receber'}
          </button>
        </div>
      </>
    );
  }

  return <PaginaClara info={capa}>{corpo}</PaginaClara>;
}
