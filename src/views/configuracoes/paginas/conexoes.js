// O que não é tela nas páginas de Conexões.

export const quando = (v, vazio = 'Nenhum ainda') => {
  const d = v?.toDate ? v.toDate() : v instanceof Date ? v : null;
  return d ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : vazio;
};

// O gerar e o revogar de uma chave, com as perguntas. `acoes` são os nomes na api.
export function acoesDaChave({ chamar, executar, confirmar, acoes, temChave, aoTrocar, aoRevogar }) {
  return {
    gerar: async () => {
      if (temChave && !await confirmar({ titulo: 'Gerar outra chave?', frase: `A chave de agora para de funcionar na hora. ${aoTrocar}`, botao: 'Gerar outra', grave: true })) return null;
      let chave = null;
      await executar(async () => { chave = (await chamar(acoes.gerar)).key; }, null);
      return chave;
    },
    revogar: async () => {
      if (!await confirmar({ titulo: 'Revogar a chave?', frase: aoRevogar, botao: 'Revogar', grave: true })) return false;
      return executar(() => chamar(acoes.revogar), 'Chave revogada.');
    },
  };
}
