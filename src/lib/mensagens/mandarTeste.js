// "Mandar um teste para mim": manda o texto do editor, com os valores de
// exemplo, para o e-mail de login e o celular da ficha de quem está logado
// (ação mensagens-teste do api/zap.js). O app fica de fora até a parte 4.
import { auth } from '../firebase.js';

export const CANAIS_DO_TESTE = Object.freeze(['zap', 'email']);

// { resultado: { email?, zap? } } ou lança um erro com a frase do servidor.
export async function mandarTeste({ rascunho, tipo }) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Entre de novo na Gestão.');
  const canais = CANAIS_DO_TESTE.filter((c) => rascunho.canais.includes(c));
  const r = await fetch('/api/zap', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: 'mensagens-teste', canais, automacao: { tipo, textos: rascunho.textos } }),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof dados.message === 'string' ? dados.message : 'Não deu para mandar o teste agora.');
  return dados;
}

// As linhas que a tela mostra depois do teste, uma por canal.
export function linhasDoTeste(resultado = {}) {
  const linhas = [];
  if (resultado.email) linhas.push({ canal: 'email', ok: resultado.email.ok, texto: resultado.email.ok ? `E-mail mandado para ${resultado.email.para}.` : resultado.email.motivo });
  if (resultado.zap) linhas.push({ canal: 'zap', ok: resultado.zap.ok, texto: resultado.zap.ok ? `WhatsApp mandado para o celular de ${resultado.zap.para}.` : resultado.zap.motivo });
  return linhas;
}
