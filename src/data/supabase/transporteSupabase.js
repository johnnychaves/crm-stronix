// O transporte de verdade do banco da Gestão: o supabase-js com o token do login.
// Fica num arquivo à parte para os testes do tradutor rodarem sem rede.
//
// O token é o ID token do Firebase (passo 4 do plano: o Firebase como login de
// terceiro do Supabase). O Supabase confere a assinatura e as regras leem sub e
// tenantId dele. Sem o claim role 'authenticated' (src/lib/loginSupabase.js), o
// Supabase trata o token como anônimo: o leitorDoToken renova o token uma vez
// quando a marca falta, para pegar a que foi posta depois do login.
//
// Precisa, no projeto stronix-2-0: VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no
// build da Gestão, o schema acoes exposto na API e as tabelas do schema gestao na
// publicação do tempo real (migration gestao_tempo_real).
import { createClient } from '@supabase/supabase-js';
import { getAuth } from 'firebase/auth';
import { definirTransporte } from './firestore.js';
import { temAcessoAoSupabase } from '../../lib/loginSupabase.js';

export function transporteSupabase({ url, chave, token }) {
  const cliente = createClient(url, chave, {
    accessToken: token,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const acoes = cliente.schema('acoes');
  let canais = 0;

  return {
    async rpc(nome, p) {
      const { data, error } = await acoes.rpc(nome, nome === 'lote' ? { p_ops: p } : { p });
      if (error) throw Object.assign(new Error(error.message), { status: error.code === 'PGRST301' ? 401 : undefined, detalhe: error.details });
      return data;
    },
    // Avisa quando a tabela muda na academia. O DELETE vem sem filtro (o tempo
    // real não filtra apagados): basta ler de novo.
    assinar({ tabela, academia }, { mudou, voltou }) {
      canais += 1;
      let entrou = false;
      const filtro = academia ? { filter: `academia_id=eq.${academia}` } : {};
      const canal = cliente.channel(`gestao-${tabela}-${academia ?? 'todas'}-${canais}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'gestao', table: tabela, ...filtro }, mudou)
        .on('postgres_changes', { event: 'UPDATE', schema: 'gestao', table: tabela, ...filtro }, mudou)
        .on('postgres_changes', { event: 'DELETE', schema: 'gestao', table: tabela }, mudou)
        .subscribe((estado) => {
          // Na volta de uma queda, o que mudou no meio não chegou: lê de novo.
          if (estado === 'SUBSCRIBED') { if (entrou) voltou(); entrou = true; }
        });
      return () => { cliente.removeChannel(canal); };
    },
  };
}

// O ID token de quem está logado, com a marca do Supabase. O supabase-js pede o
// token a cada chamada; o Firebase devolve o guardado e renova sozinho perto de
// vencer. A marca posta depois do login só chega num token novo: sem ela, renova
// uma vez por conta (a segunda falta é de quem não é da Gestão, e fica anônimo).
export function leitorDoToken(contaAtual) {
  let renovouPara = null;
  return async () => {
    const conta = contaAtual();
    if (!conta) return null;
    const lido = await conta.getIdTokenResult();
    if (temAcessoAoSupabase(lido.claims) || renovouPara === conta.uid) return lido.token;
    renovouPara = conta.uid;
    return (await conta.getIdTokenResult(true)).token;
  };
}

// O build da Gestão registra o transporte com o login do Firebase.
export function ligarBancoDaGestao(env = import.meta.env) {
  definirTransporte((app) => transporteSupabase({
    url: env.VITE_SUPABASE_URL,
    chave: env.VITE_SUPABASE_ANON_KEY,
    token: leitorDoToken(() => getAuth(app).currentUser),
  }));
}
