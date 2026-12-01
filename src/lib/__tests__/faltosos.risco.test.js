// O risco de abandono (src/lib/faltosos/risco.js), no fuso da máquina. O
// faltosos.risco.utc.test.js roda os mesmos casos em UTC.
// Spec: docs/superpowers/specs/2026-12-01-risco-de-abandono-design.md.
import { casosRisco } from './riscoCasos.js';

casosRisco('máquina');
