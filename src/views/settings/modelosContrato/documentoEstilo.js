// A cara do documento do contrato: página branca e letra de documento, igual
// no editor, na prévia e nas versões.
import { cn } from '../../../lib/utils.js';

export const PAGINA = 'mx-auto w-full max-w-[720px] rounded-md bg-white px-6 py-8 text-left text-[#1f2937] shadow-[0_1px_3px_rgba(15,23,42,.08),0_12px_32px_-12px_rgba(15,23,42,.25)] ring-1 ring-slate-200 sm:px-14 sm:py-12 dark:ring-white/10';
export const FONTE_DO_DOCUMENTO = { fontFamily: 'Georgia, "Times New Roman", serif' };
// Os blocos do documento, iguais no editor e na leitura.
export const BLOCOS_DO_DOCUMENTO = cn(
  'text-[14px] leading-[1.75]',
  '[&_h1]:text-center [&_h1]:text-[16px] [&_h1]:font-bold [&_h1]:uppercase [&_h1]:tracking-wide [&_h1]:text-[#111827]',
  '[&_h2]:mt-5 [&_h2]:text-[14.5px] [&_h2]:font-bold [&_h2]:text-[#111827]',
  '[&_p]:mt-3 [&_ul]:mt-3 [&_ol]:mt-3 [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_li]:mt-1',
  '[&_strong]:font-bold [&_u]:underline',
);
export const ETIQUETA_DO_CAMPO = 'mx-0.5 inline-flex items-center rounded-md bg-brand-50 px-1.5 py-px font-sans text-[12.5px] font-semibold leading-snug text-brand-700 ring-1 ring-brand-200';
