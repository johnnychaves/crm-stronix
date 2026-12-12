// O balão de novidade do Registro geral (registroTutorial.js): ao abrir uma
// ficha, um passo só que acende o "Mais ações" e conta que o Registro geral
// existe. "Abrir o Registro geral" abre a gaveta (que então mostra o tutorial
// dela); "Entendi" só fecha. Fechar de qualquer jeito grava a marca de "já
// viu" e devolve o foco ao botão.
import { useEffect, useMemo, useState } from 'react';
import { Passeio } from '../../tutorial/Passeio.jsx';
import { dismissIntro } from '../../../lib/rotinasWrites.js';
import {
  NOVIDADE_REGISTRO_ID, marcarNovidadeVistaNaSessao, mostrarNovidadeDoRegistro, passosDaNovidade,
} from '../../../lib/registroTutorial.js';

const ESPERA = 800;

export function NovidadeDoRegistro({ db, appUser, pode, gestao = false, registroAberto = false, onAbrirRegistro, botaoRef }) {
  const [aberta, setAberta] = useState(false);
  const [vista, setVista] = useState(() => !mostrarNovidadeDoRegistro(appUser, { pode }));
  useEffect(() => {
    if (vista || registroAberto) return undefined;
    // Confere de novo na hora: quem abriu o Registro geral pelo menu antes do
    // balão já viu o tutorial da gaveta, e aí a novidade não aparece.
    const t = window.setTimeout(() => {
      if (mostrarNovidadeDoRegistro(appUser, { pode })) setAberta(true);
      else setVista(true);
    }, ESPERA);
    return () => window.clearTimeout(t);
  }, [vista, registroAberto, appUser, pode]);
  const passos = useMemo(() => passosDaNovidade({ gestao }), [gestao]);

  const marcar = () => {
    setAberta(false);
    setVista(true);
    marcarNovidadeVistaNaSessao(appUser);
    if (db && appUser?.id) dismissIntro({ db, userId: appUser.id, introId: NOVIDADE_REGISTRO_ID }).catch(() => {});
  };
  const fechar = () => { marcar(); botaoRef?.current?.focus(); };
  const abrir = () => { marcar(); onAbrirRegistro?.(); };

  if (!aberta || vista) return null;
  return (
    <Passeio
      passos={passos}
      i={0}
      onIr={() => {}}
      onFechar={fechar}
      acao={{ texto: 'Abrir o Registro geral', onClick: abrir }}
    />
  );
}
