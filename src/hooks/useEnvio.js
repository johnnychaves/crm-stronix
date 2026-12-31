import { useState } from 'react';

// O envio das janelas da Meta: grava, tira a tarefa da tela e fecha; o que falhou
// fica escrito na janela. Aluno que mudou em outra tela relê a lista.
export function useEnvio(gravar, onFeito, onMudou) {
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const enviar = async (dados) => {
    if (salvando) return;
    setSalvando(true);
    setErro('');
    try { onFeito(await gravar(dados)); } catch (e) { setErro(e.message); setSalvando(false); if (e.mudou) onMudou?.(); }
  };
  return { erro, salvando, enviar };
}
