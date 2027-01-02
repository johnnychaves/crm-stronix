// O que o perfil do professor e o do consultor têm igual: a casca, a volta para
// a lista, os avisos e as abas.
import { ChevronLeft, Eye } from 'lucide-react';
import { hrefFor } from '../../lib/routes.js';
import { AppLink } from '../../components/nav/AppLink.jsx';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/gestao/tabs.jsx';
import { NOTA } from '../financeiro/aparencia.js';
import { Vazio } from '../financeiro/pecas.jsx';
import { ABA, ABAS, MIOLO, PAINEL, TELA, VOLTAR } from './aparencia.js';
import { Contagem } from './pecas.jsx';

// `pode` é quem abre a lista da equipe; quem olha o próprio perfil não volta.
export const CascaDoPerfil = ({ pode, tenantId, soLeitura = false, children }) => (
  <div className={`gestao bg-background ${TELA}`}>
    <div className={MIOLO}>
      {pode && <AppLink to={hrefFor(tenantId, 'professores')} aria-label="Voltar para Carreira" className={`-mb-2 ${VOLTAR}`}><ChevronLeft className="size-[18px]" aria-hidden="true" />Carreira</AppLink>}
      {soLeitura && (
        <p className={`flex items-center gap-2 ${NOTA}`}>
          <Eye className="size-4 flex-none" aria-hidden="true" />
          Só leitura. Quem troca trilha, nível e metas é o gestor.
        </p>
      )}
      {children}
    </div>
  </div>
);

export const Esperando = ({ children }) => <p role="status" className={NOTA}>{children}</p>;

export const NaoAchamos = ({ titulo, pode, tenantId }) => (
  <Vazio titulo={titulo} acao={pode && <AppLink to={hrefFor(tenantId, 'professores')} className={VOLTAR}>Ver a lista da equipe</AppLink>} />
);

// abas: [{ id, nome, qtd, conteudo }]. A primeira é a do endereço curto.
export function AbasDoPerfil({ aba, onTab, abas }) {
  return (
    <Tabs value={aba} onValueChange={(id) => onTab?.(id === abas[0].id ? null : id)} className="mt-2 gap-5">
      <TabsList className={ABAS}>
        {abas.map((a) => <TabsTrigger key={a.id} value={a.id} className={ABA}>{a.nome}{a.qtd != null && <> <Contagem>{a.qtd}</Contagem></>}</TabsTrigger>)}
      </TabsList>
      {abas.map((a) => <TabsContent key={a.id} value={a.id} tabIndex={-1} className={PAINEL}>{a.conteudo}</TabsContent>)}
    </Tabs>
  );
}
