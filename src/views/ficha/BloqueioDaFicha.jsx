// O motivo do bloqueio por inadimplência, no balão da etiqueta ao lado do nome
// (pedido do Johnny, 27/12/2026: sem a faixa no topo da ficha). A conta é a do
// bloqueioInadimplencia.js, sobre as parcelas que a ficha já lê.
import { useState } from 'react';
import { Button } from '../../components/gestao/button.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { bloquearDeNovo } from '../../lib/bloqueioInadimplenciaWrites.js';
import { ddmm } from '../../lib/faltosos/dias.js';
import { BLOQUEIO_LUGARES, configBloqueio } from '../../lib/financeiro/config.js';

const ONDE = { recepcao: 'aparece bloqueado na recepção', app: 'não marca aula pelo app', equipe: 'a equipe também não marca' };
const emLista = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`);

export function BloqueioDaFicha({ bloqueio, config, db, lead, appUser, podeLiberar, onLiberar, onVerParcela, fechar }) {
  const toast = useToast();
  const [gravando, setGravando] = useState(false);
  const { bloqueado, vencimento, atraso, liberadoAte } = bloqueio;
  const regra = configBloqueio(config?.bloqueio);
  const efeitos = emLista(BLOQUEIO_LUGARES.filter((l) => regra[l]).map((l) => ONDE[l]));

  const voltarABloquear = async () => {
    if (gravando) return;
    setGravando(true);
    try {
      await bloquearDeNovo({ db, lead, appUser });
      toast.success('O bloqueio voltou a valer.');
      fechar();
    } catch (e) {
      if (e?.code !== 'ja-bloqueado') console.error('Erro ao bloquear de novo:', e?.code);
      toast.error(e?.code === 'ja-bloqueado' ? e.message : 'Não foi possível bloquear. Tente de novo.');
    } finally {
      setGravando(false);
    }
  };

  return (
    <>
      <p className="mt-1.5 text-[15px] leading-snug">Parcela vencida em {ddmm(vencimento)}, há {atraso} {atraso === 1 ? 'dia' : 'dias'}.</p>
      {bloqueado && efeitos && <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground">Enquanto não paga, {efeitos}.</p>}
      {!bloqueado && (
        <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground">
          Liberado até {ddmm(liberadoAte)}.{lead.bloqueioLiberado?.motivo ? ` Motivo: ${lead.bloqueioLiberado.motivo}` : ''}
        </p>
      )}
      <div className="mt-4 grid gap-2">
        {onVerParcela && <Button size="lg" onClick={() => { fechar(); onVerParcela(); }}>Ver a parcela</Button>}
        {podeLiberar && bloqueado && <Button size="lg" variant="secondary" onClick={() => { fechar(); onLiberar(); }}>Liberar por alguns dias</Button>}
        {podeLiberar && !bloqueado && <Button size="lg" variant="secondary" aria-disabled={gravando || undefined} onClick={voltarABloquear}>Bloquear de novo</Button>}
      </div>
    </>
  );
}
