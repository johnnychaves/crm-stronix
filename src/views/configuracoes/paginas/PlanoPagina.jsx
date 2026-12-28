// Configurações → Plano e faturas, na STRONIX Gestão. Ela não tem mensalidade
// por enquanto (`semCobranca`, em src/lib/produto.js), então a página diz isso.
// A academia que veio do Stronilead pode ter faturas antigas no Asaas: elas
// aparecem para abrir, e a mais antiga em aberto vem primeiro.
import { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/gestao/badge';
import { Button } from '@/components/gestao/button';
import { auth } from '../../../lib/firebase.js';
import { Aviso, Bloco, Linha } from '../pecas.jsx';

const reais = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dia = (ymd) => (ymd ? ymd.split('-').reverse().join('/') : 'sem data');

const SITUACAO = {
  RECEIVED: ['Paga', 'tranquilo'], CONFIRMED: ['Paga', 'tranquilo'], RECEIVED_IN_CASH: ['Paga', 'tranquilo'],
  OVERDUE: ['Vencida', 'grave'], PENDING: ['Em aberto', 'atencao'], REFUNDED: ['Devolvida', null],
};
const COR = { tranquilo: 'text-tranquilo-texto', grave: 'text-grave-texto', atencao: 'text-atencao-texto' };

function Fatura({ fatura }) {
  const [nome, cor] = SITUACAO[String(fatura.status || '').toUpperCase()] || ['Sem situação', null];
  return (
    <Linha nome={reais(fatura.value)} ajuda={`Vencimento em ${dia(fatura.dueDate)}`}>
      <div className="flex items-center gap-2">
        <Badge variant="secondary" className={COR[cor]}>{nome}</Badge>
        {fatura.invoiceUrl && (
          <Button asChild variant="secondary">
            <a href={fatura.invoiceUrl} target="_blank" rel="noreferrer" aria-label={`Abrir a fatura de ${dia(fatura.dueDate)}`}>
              Abrir<ExternalLink data-icon="inline-end" aria-hidden="true" />
            </a>
          </Button>
        )}
      </div>
    </Linha>
  );
}

export function PlanoPagina() {
  const [dados, setDados] = useState(null); // null enquanto lê, false na falha
  useEffect(() => {
    let vivo = true;
    (async () => {
      let lido = false;
      try {
        const token = await auth.currentUser.getIdToken();
        const res = await fetch('/api/asaas', { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) lido = await res.json();
      } catch (err) {
        console.error('Plano e faturas: não leu', err);
      }
      if (vivo) setDados(lido);
    })();
    return () => { vivo = false; };
  }, []);

  if (dados === null) return <p role="status" className="text-[15px] text-muted-foreground">Carregando…</p>;
  if (!dados) return <Aviso>Não deu para ler o plano. Recarregue a página.</Aviso>;

  const faturas = dados.invoices || [];
  return (
    <>
      <Bloco nome="STRONIX Gestão">
        <p className="text-[15px] text-pretty text-muted-foreground">
          {dados.hasSubscription
            ? 'A STRONIX Gestão não tem mensalidade por enquanto, mas ainda existe uma assinatura antiga ativa. Fale com o suporte para cancelar.'
            : `Sem mensalidade por enquanto. ${dados.openInvoice ? 'Ainda há uma fatura antiga em aberto.' : 'Não há nada a pagar.'}`}
        </p>
      </Bloco>
      {dados.invoicesError && <Aviso>Não deu para buscar as faturas agora. Tente de novo em alguns minutos.</Aviso>}
      {faturas.length > 0 && (
        <Bloco nome="Faturas anteriores">
          {faturas.map((f) => <Fatura key={f.id} fatura={f} />)}
        </Bloco>
      )}
    </>
  );
}
