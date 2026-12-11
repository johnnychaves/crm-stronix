import { useState } from 'react';
import { ExternalLink, PlugZap, Store } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { SettingsPanel, SettingsSectionHeader } from '../../components/ui/SettingsCard.jsx';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { PanelNote, SettingsBtn } from './settingsBits.jsx';
import { abrirStronizap, chamarLoja, useLoja } from '../../hooks/useLoja.js';
import { hrefFor } from '../../lib/routes.js';
import { ENTRA_NO_STRONIZAP, ESTADO_DA_LOJA, estadoDaLoja, notaDoEstado, seloDoEstado } from '../../lib/loja.js';

// Configurações → Stronizap no Stronilead com a Loja aberta (Johnny,
// 11/12/2026, resposta 6): sem chave na tela. Mostra se está conectado, abre
// o Stronizap e deixa o gestor desligar e ligar de novo. A chave vai de
// servidor para servidor (api/_loja.js). Sem conta, aponta para a Loja.

const TOM = {
  [ESTADO_DA_LOJA.TESTE]: 'bg-emerald-500',
  [ESTADO_DA_LOJA.ATIVA]: 'bg-emerald-500',
  [ESTADO_DA_LOJA.DESLIGADA]: 'bg-slate-400',
  [ESTADO_DA_LOJA.BLOQUEADA]: 'bg-rose-500',
  [ESTADO_DA_LOJA.SUSPENSA]: 'bg-rose-500',
};

export function ZapLojaSection({ appUser }) {
  const toast = useToast();
  const tenantId = appUser?.tenantId;
  const loja = useLoja(tenantId);
  const [ocupado, setOcupado] = useState(false);
  const estado = estadoDaLoja(loja.dados, { carregando: loja.carregando, erro: loja.erro });
  const podeMexer = loja.dados?.podeAtivar === true;
  const conectado = estado === ESTADO_DA_LOJA.TESTE || estado === ESTADO_DA_LOJA.ATIVA || estado === ESTADO_DA_LOJA.BLOQUEADA;

  const executar = async (fn) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await fn();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setOcupado(false);
    }
  };

  const abrir = () => executar(abrirStronizap);
  const ligar = () => executar(async () => {
    const { conta } = await chamarLoja('loja-ligar');
    loja.comConta(conta, { conectado: true });
    toast.success('O Stronizap está ligado ao Stronilead de novo.');
  });
  const desligar = () => {
    if (!window.confirm(
      'Desligar o Stronizap do Stronilead?\n\nO Stronizap continua funcionando, mas para de mostrar a ficha dos contatos e de agendar pelo Stronilead até você ligar de novo.',
    )) return;
    executar(async () => {
      await chamarLoja('loja-desligar');
      await loja.recarregar();
      toast.success('Stronizap desligado do Stronilead.');
    });
  };

  if (estado === ESTADO_DA_LOJA.CARREGANDO) {
    return <div className="py-12 text-center text-[13px] text-muted-foreground">Carregando o Stronizap…</div>;
  }

  const semConta = estado === ESTADO_DA_LOJA.TESTAR || estado === ESTADO_DA_LOJA.PEDIR_AO_GESTOR;
  return (
    <div className="flex flex-col gap-5">
      <SettingsSectionHeader
        title="Stronizap"
        hint="O WhatsApp da academia, ligado ao Stronilead. A ligação é feita entre os dois sistemas: não há chave para copiar."
      />
      <SettingsPanel icon={<PlugZap size={16} />} title="Ligação">
        <div className="flex flex-col gap-3 px-5 pb-5">
          {semConta ? (
            <>
              <p className="text-[13px] text-muted-foreground">A academia ainda não tem o Stronizap. O teste grátis é ativado pela Loja.</p>
              <AppLink
                to={hrefFor(tenantId, 'loja', { sub: 'stronizap' })}
                className="inline-flex h-9 w-fit items-center gap-2 rounded-lg bg-brand-600 px-3.5 text-[13px] font-semibold text-white hover:bg-brand-700 focus-visible:anel-foco focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Store className="size-4" /> Conhecer na Loja
              </AppLink>
            </>
          ) : (
            <>
              {TOM[estado] && (
                <div className="flex items-center gap-2" role="status">
                  <span className={cn('size-[7px] shrink-0 rounded-full', TOM[estado])} />
                  <span className="text-[12.5px] font-semibold">{conectado ? 'Conectado' : seloDoEstado(estado, loja.dados)}</span>
                  {conectado && <span className="text-[12px] text-muted-foreground">{seloDoEstado(estado, loja.dados)}</span>}
                </div>
              )}
              {notaDoEstado(estado, loja.dados) && estado !== ESTADO_DA_LOJA.TESTE && (
                <p className="text-[12.5px] text-muted-foreground">{notaDoEstado(estado, loja.dados)}</p>
              )}
              <div className="flex flex-wrap gap-2">
                {ENTRA_NO_STRONIZAP.has(estado) && (
                  <SettingsBtn kind="primary" onClick={abrir} disabled={ocupado}>
                    <ExternalLink className="size-3.5" /> Abrir o Stronizap
                  </SettingsBtn>
                )}
                {podeMexer && estado === ESTADO_DA_LOJA.DESLIGADA && (
                  <SettingsBtn onClick={ligar} disabled={ocupado}>Ligar ao Stronilead</SettingsBtn>
                )}
                {podeMexer && conectado && (
                  <SettingsBtn onClick={desligar} disabled={ocupado}>Desligar</SettingsBtn>
                )}
              </div>
            </>
          )}
        </div>
        <PanelNote>
          Desligar não apaga nada no Stronizap: as conversas e os agendamentos já feitos continuam lá.
        </PanelNote>
      </SettingsPanel>
    </div>
  );
}
