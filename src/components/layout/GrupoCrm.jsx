// O grupo CRM do menu da STRONIX Gestão: Pipeline, Leads, Automações, Clube de
// recompensas, Feed e Pesquisas dos alunos (lista e travas em src/lib/menuCrm.js).
import { useState } from 'react';
import { Handshake } from 'lucide-react';
import { acesoNoCrm, itensDoCrm, telaDoCrm } from '../../lib/menuCrm.js';
import { isNewFeatureOn } from '../../lib/newFeature.js';
import { NewFeatureBadge } from '../NewFeatureBadge.jsx';
import { SidebarGroup, SidebarSubItem } from './Sidebar.jsx';

export function GrupoCrm({ nav, ligados, tela, menuHref, onNavigate }) {
  // Abre sozinho quando uma tela dele acende; depois a pessoa pode recolher.
  const naTela = telaDoCrm(tela);
  const [menu, setMenu] = useState({ open: naTela, tela: naTela });
  if (menu.tela !== naTela) setMenu({ open: menu.open || naTela, tela: naTela });
  const itens = itensDoCrm(nav, ligados);
  if (!itens.length) return null;
  return (
    <SidebarGroup icon={<Handshake className="w-[18px] h-[18px]" />} label="CRM" active={naTela} open={menu.open} onToggle={() => setMenu((m) => ({ ...m, open: !m.open }))}>
      {itens.map((i) => (
        <SidebarSubItem
          key={i.id}
          label={i.label}
          href={menuHref(i.id)}
          onNavigate={onNavigate}
          active={acesoNoCrm(i, tela)}
          novo={i.novo && isNewFeatureOn(i.novo.ate) ? <NewFeatureBadge soPonto until={i.novo.ate} tone="alert" title={i.novo.titulo} description={i.novo.texto} /> : null}
        />
      ))}
    </SidebarGroup>
  );
}
