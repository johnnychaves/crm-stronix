// A chave do computador (cta_) e a senha do leitor facial, guardadas em
// segredos.json cifradas pelo Windows (safeStorage do Electron, que usa o DPAPI
// do usuário). Quem copia o arquivo para outro computador não consegue ler.
// A cifra vem de fora para o teste rodar sem Electron.
import { gravarAtomico, lerJson } from '../../src/estado.js';

export const CAMPOS_SECRETOS = ['chave', 'senhaLeitor'];

export function criarSegredos(caminho, cifra) {
  function ler() {
    const bruto = lerJson(caminho, null);
    if (!bruto || typeof bruto.dados !== 'string') return {};
    try {
      const obj = JSON.parse(cifra.decifrar(Buffer.from(bruto.dados, 'base64')));
      return Object.fromEntries(CAMPOS_SECRETOS.filter((k) => typeof obj[k] === 'string').map((k) => [k, obj[k]]));
    } catch {
      return {}; // de outro usuário ou outro computador: liga de novo
    }
  }
  function gravar(novos) {
    const atual = { ...ler(), ...novos };
    const limpo = Object.fromEntries(CAMPOS_SECRETOS.filter((k) => typeof atual[k] === 'string' && atual[k]).map((k) => [k, atual[k]]));
    gravarAtomico(caminho, JSON.stringify({ dados: cifra.cifrar(JSON.stringify(limpo)).toString('base64') }));
  }
  return { ler, gravar };
}
