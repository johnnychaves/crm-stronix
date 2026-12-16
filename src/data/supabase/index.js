// O que o build da Gestão usa no lugar de 'firebase/firestore' (vite.config.js):
// a API do tradutor com o transporte do Supabase ligado.
import { ligarBancoDaGestao } from './transporteSupabase.js';

ligarBancoDaGestao();

export * from './firestore.js';
