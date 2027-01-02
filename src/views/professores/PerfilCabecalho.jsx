import { useRef, useState } from 'react';
import { Camera, Copy, QrCode, RefreshCw } from 'lucide-react';
import { getSafeDateOrNull } from '../../lib/dates.js';
import { Button } from '../../components/gestao/button.jsx';
import { useConfirmar } from '../configuracoes/confirmar.jsx';
import { CAIXA, FOCO, NOTA } from '../financeiro/aparencia.js';
import { Foto } from '../financeiro/pecas.jsx';
import { TrilhaNivelPopover } from './TrilhaNivelPopover.jsx';
import { SeloDoNivel } from './ProfessoresTabela.jsx';

// O alto do perfil: a foto, o nome, a trilha, o nível com a data, as
// modalidades, o tempo no nível e, só para o gestor, a câmera e o "Trilha e
// nível".
// Embaixo, o link do NPS: o professor copia e baixa o QR code; só o gestor
// gera o link (e um novo, que derruba o antigo). O consultor não tem foto nem
// NPS: sem `onFoto` não há câmera, e sem `onCopiar` não há a linha do link.
// `semNome` é o texto de quem não tem nome.
export function PerfilCabecalho({ prof, modalidades = [], pode, fotoOcupada, onFoto = null, trilhas, trilha, sugeridaId, tempo, onSalvarTrilha, link, onCopiar = null, onBaixarQr, onGerarLink, semNome = 'Professor sem nome' }) {
  const desde = getSafeDateOrNull(prof.nivelDesde)?.toLocaleDateString('pt-BR') ?? null;
  const sobre = [trilha && `Trilha ${trilha.nome}`, ...modalidades].filter(Boolean);
  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        <div className="relative flex-none">
          <Foto lead={prof} nome={prof.nome} className="size-[76px] text-[24px] [&_[data-slot=avatar-fallback]]:text-[24px]" />
          {pode && onFoto && (
            <button
              type="button"
              aria-label="Trocar a foto do professor"
              title="Trocar a foto"
              disabled={fotoOcupada}
              onClick={onFoto}
              className={`absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full border-2 border-background bg-secondary text-secondary-foreground hover:bg-muted disabled:opacity-60 pointer-coarse:size-11 ${FOCO}`}
            >
              <Camera className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="min-w-0 flex-[1_1_260px]">
          <h1 className="truncate text-[30px] leading-9 font-semibold tracking-tight @3xl:text-[34px] @3xl:leading-10">{prof.nome || semNome}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[15px]">
            <SeloDoNivel nome={trilha?.niveis.find((n) => n.id === prof.nivel)?.nome ?? null} desde={desde} />
            {sobre.length > 0 && <span className="text-muted-foreground">{sobre.join(', ')}</span>}
          </div>
          {tempo && <p className={`mt-1 ${NOTA}`}>{tempo.texto}{tempo.falta ? `. ${tempo.falta}.` : ''}</p>}
        </div>
        {pode && onSalvarTrilha && <TrilhaNivelPopover trilhas={trilhas} trilhaId={trilha?.id ?? null} nivel={prof.nivel} nivelDesde={prof.nivelDesde ?? null} sugeridaId={sugeridaId} onSalvar={onSalvarTrilha} />}
      </div>
      {onCopiar && <LinhaDoLink link={link} pode={pode} onCopiar={onCopiar} onBaixarQr={onBaixarQr} onGerarLink={onGerarLink} />}
    </header>
  );
}

function LinhaDoLink({ link, pode, onCopiar, onBaixarQr, onGerarLink }) {
  const { confirmar, pergunta } = useConfirmar();
  const [ocupado, setOcupado] = useState(false);
  const gerarRef = useRef(null);
  const gerar = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await onGerarLink();
    } finally {
      setOcupado(false);
      requestAnimationFrame(() => gerarRef.current?.focus());
    }
  };
  const gerarOutro = async () => {
    if (ocupado) return;
    const sim = await confirmar({
      titulo: 'Gerar um link novo?',
      frase: 'O link antigo e o QR code que já foi impresso param de funcionar. Quem for responder precisa do link novo.',
      botao: 'Gerar novo link',
      grave: true,
    });
    if (sim) gerar();
  };
  const semProtocolo = link ? link.replace(/^https?:\/\//, '') : null;
  return (
    <div className={`${CAIXA} flex min-w-0 flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5`} data-assunto="neutro">
      <span className="text-[15px] font-semibold whitespace-nowrap">Link do NPS</span>
      {link ? (
        <>
          <span title={semProtocolo} className="block min-w-0 flex-[1_1_220px] truncate text-[14px] text-muted-foreground">{semProtocolo}</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="lg" className="bg-background dark:bg-secondary pointer-coarse:h-11" onClick={onCopiar}><Copy aria-hidden="true" />Copiar link</Button>
            <Button variant="secondary" size="lg" className="bg-background dark:bg-secondary pointer-coarse:h-11" onClick={onBaixarQr}><QrCode aria-hidden="true" />Baixar QR code</Button>
            {pode && (
              <Button ref={gerarRef} variant="ghost" size="lg" className="pointer-coarse:h-11" title="O link antigo para de funcionar" aria-disabled={ocupado || undefined} onClick={gerarOutro}>
                <RefreshCw aria-hidden="true" />{ocupado ? 'Gerando…' : 'Gerar novo link'}
              </Button>
            )}
          </div>
        </>
      ) : pode ? (
        <Button ref={gerarRef} variant="secondary" size="lg" className="bg-background dark:bg-secondary pointer-coarse:h-11" aria-disabled={ocupado || undefined} onClick={gerar}>
          <RefreshCw aria-hidden="true" />{ocupado ? 'Gerando…' : 'Gerar link'}
        </Button>
      ) : (
        <span className={NOTA}>O gestor ainda não gerou o link.</span>
      )}
      {pergunta}
    </div>
  );
}
