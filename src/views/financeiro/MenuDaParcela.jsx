// As ações de uma parcela em aberto (spec 2026-12-01, "Aba A receber"): Link
// para pagar, Trocar vencimento, Renegociar (só em contrato), Abrir ficha e
// Cancelar parcela, cada uma pela permissão do perfil (acoesDoFinanceiro). A ação
// roda depois de o menu fechar e devolver o foco ao botão: assim a janela que
// abre guarda o botão para devolver o foco.
import { useRef } from 'react';
import { Ellipsis, Wallet, XCircle } from 'lucide-react';
import { Button } from '../../components/gestao/button.jsx';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../components/gestao/dropdown-menu.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { useLeadProfile } from '../../contexts/LeadProfileContext.jsx';
import { ABRIR_FICHA, LINK_PARA_PAGAR, RENEGOCIAR, TROCAR_VENCIMENTO } from './aparencia.js';

const ITEM = 'min-h-9 text-[15px] pointer-coarse:min-h-11';

// `itens` é [{ nome, Icone, acao, to, perigo }]; o vazio sai. Dividido com as notas.
export function MenuDaLinha({ rotulo, itens }) {
  const depois = useRef(null);
  const { from } = useLeadProfile();
  const lista = itens.filter(Boolean);
  if (!lista.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="text-muted-foreground" aria-label={rotulo}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent
        align="end" sideOffset={6} className="w-60"
        onCloseAutoFocus={() => {
          const run = depois.current;
          depois.current = null;
          if (run) setTimeout(run, 0);
        }}
      >
        {lista.map(({ nome, Icone, acao, to, perigo }, i) => (
          <span key={nome} className="contents">
            {perigo && i > 0 && <DropdownMenuSeparator />}
            {to
              ? <DropdownMenuItem asChild className={ITEM}><AppLink to={to} state={{ from: from ?? null }}><Icone aria-hidden="true" />{nome}</AppLink></DropdownMenuItem>
              : <DropdownMenuItem className={ITEM} variant={perigo ? 'destructive' : 'default'} onSelect={() => { depois.current = acao; }}><Icone aria-hidden="true" />{nome}</DropdownMenuItem>}
          </span>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MenuDaParcela({ titulo, nome, pode, podeLink = false, onAcao }) {
  const { leadHref } = useLeadProfile();
  const ficha = leadHref?.(titulo.leadId);
  const oque = titulo.contratoId ? `da parcela ${titulo.rotulo}` : titulo.descricao ? `da cobrança ${titulo.descricao}` : 'da cobrança avulsa';
  return (
    <MenuDaLinha
      rotulo={`Mais ações ${oque} de ${nome}`}
      itens={[
        pode.receber && { nome: 'Receber', Icone: Wallet, acao: () => onAcao('receber') },
        podeLink && { ...LINK_PARA_PAGAR, acao: () => onAcao('link') },
        pode.vencimento && { ...TROCAR_VENCIMENTO, acao: () => onAcao('trocar') },
        titulo.contratoId && pode.renegociar && { ...RENEGOCIAR, acao: () => onAcao('renegociar') },
        ficha && { ...ABRIR_FICHA, to: `${ficha}/financeiro` },
        pode.cancelar && { nome: 'Cancelar parcela', Icone: XCircle, perigo: true, acao: () => onAcao('cancelar') },
      ]}
    />
  );
}
