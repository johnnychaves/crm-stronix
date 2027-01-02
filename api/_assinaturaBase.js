// O que o envio (api/_assinatura.js) e a página pública
// (api/_assinaturaPublica.js) dividem, sem levar a página a carregar o envio.
import crypto from 'node:crypto';
import { textoParaConferir } from '../src/lib/contratoModelos/assinatura.js';

export const ASSINATURAS = 'stronix_assinaturas';

// O código de verificação do texto: SHA-256 do texto congelado, em hexadecimal.
export const hashDoTexto = (congelados) => crypto.createHash('sha256').update(textoParaConferir(congelados), 'utf8').digest('hex');
