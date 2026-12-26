// Os arquivos de uma conta a pagar: o boleto, a nota e o comprovante. Puro. O
// arquivo mora no Storage, em tenants/<academia>/pagar/<conta>/, e a conta guarda
// só o caminho: o endereço de abrir é pedido na hora do clique, então ele nunca
// fica gravado. Os tipos e o tamanho são os mesmos da regra do Storage
// (docs/superpowers/specs/2026-12-26-contas-a-pagar-storage.rules).
import { STATUS_CONTA } from './contas.js';

export const TIPOS_DE_ANEXO = [
  { id: 'boleto', nome: 'Boleto ou conta' },
  { id: 'nota', nome: 'Nota fiscal' },
  { id: 'comprovante', nome: 'Comprovante' },
];
export const EXTENSOES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
export const ACEITA_ARQUIVO = Object.keys(EXTENSOES).join(',');
export const TAMANHO_MAX = 10 * 1024 * 1024;
export const ANEXOS_MAX = 10;
export const NOME_DO_ARQUIVO_MAX = 120;

export const nomeDoTipo = (tipo) => TIPOS_DE_ANEXO.find((t) => t.id === tipo)?.nome || 'Arquivo';
export const anexosDa = (conta) => (Array.isArray(conta?.anexos) ? conta.anexos : []);

export function problemaDoArquivo(arquivo) {
  if (!arquivo) return 'Escolha o arquivo.';
  if (!Object.hasOwn(EXTENSOES, arquivo.type)) return 'Esse arquivo não serve. Mande um PDF ou uma foto em JPG ou PNG.';
  if (!arquivo.size) return 'Esse arquivo está vazio.';
  if (arquivo.size > TAMANHO_MAX) return 'Esse arquivo passa de 10 MB. Mande um menor.';
  return '';
}

export function problemaDeAnexar(conta) {
  if (!conta || conta.status === STATUS_CONTA.CANCELADO) return 'Essa conta foi cancelada e não recebe arquivo.';
  if (anexosDa(conta).length >= ANEXOS_MAX) return `Cada conta guarda até ${ANEXOS_MAX} arquivos. Tire um para pôr outro.`;
  return '';
}

export const caminhoDoAnexo = ({ tenantId, contaId, id, contentType }) => `tenants/${tenantId}/pagar/${contaId}/${id}.${EXTENSOES[contentType]}`;

// O caminho gravado só vale dentro da pasta da própria conta: nada fora dela se
// abre nem se apaga por aqui.
export const caminhoServe = ({ tenantId, contaId, path }) => {
  const pasta = `tenants/${tenantId}/pagar/${contaId}/`;
  return typeof path === 'string' && path.startsWith(pasta) && /^[a-f0-9-]{36}\.(pdf|jpg|png)$/.test(path.slice(pasta.length));
};

export function montarAnexo({ id, tipo, arquivo, path, quem, agora }) {
  return {
    id,
    tipo: TIPOS_DE_ANEXO.some((t) => t.id === tipo) ? tipo : 'boleto',
    nome: String(arquivo.name || '').trim().slice(0, NOME_DO_ARQUIVO_MAX) || 'arquivo',
    path,
    contentType: arquivo.type,
    tamanho: arquivo.size,
    porId: quem.porId,
    porNome: quem.porNome,
    em: new Date(agora).toISOString(),
  };
}

export function tamanhoTexto(bytes) {
  const mb = (Number(bytes) || 0) / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round((Number(bytes) || 0) / 1024))} KB`;
}
