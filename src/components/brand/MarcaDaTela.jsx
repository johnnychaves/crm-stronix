import { telaDaStronix } from '../../lib/marca.js';
import { LogoStronix } from './LogoStronix.jsx';

// O logo da STRONIX na academia dela; nas outras, a marca que a tela já tinha (children).
export function MarcaDaTela({ academia, className, children }) {
  return telaDaStronix(academia) ? <LogoStronix className={className} /> : children;
}
