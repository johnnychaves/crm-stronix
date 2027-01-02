// O catraca.log ao lado do .exe, com uma cópia antiga (.1) quando passa de 1 MB.
// Nunca leva nome nem CPF (quem chama só escreve contagens e códigos), e a chave
// ctk_ (e a cta_ do STRONIX Catraca) é mascarada por garantia. Uma falha ao escrever nunca derruba o programa.
import { appendFileSync, renameSync, statSync } from 'node:fs';
import { dataHoraEmBrasilia } from './brasilia.js';

const CHAVE_RE = /ctk_[0-9a-f]{48}|cta_[0-9a-f]{16}_[0-9a-f]{48}/gi;

export function criarLog(caminho, { maximo = 1_000_000, eco = true, agora = () => new Date() } = {}) {
  return (mensagem) => {
    const linha = `${dataHoraEmBrasilia(agora())} ${String(mensagem).replace(CHAVE_RE, (c) => `${c.slice(0, 4)}***`)}\n`;
    try {
      if ((statSync(caminho, { throwIfNoEntry: false })?.size ?? 0) > maximo) renameSync(caminho, `${caminho}.1`);
      appendFileSync(caminho, linha);
    } catch {
      // sem onde escrever, segue sem registro
    }
    if (eco) process.stdout.write(linha);
  };
}
