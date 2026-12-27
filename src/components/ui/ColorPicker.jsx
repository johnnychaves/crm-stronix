/* eslint-disable react-refresh/only-export-components */
import { Check } from 'lucide-react';
import { settingsColorTone, SETTINGS_COLOR_OPTIONS } from '../../lib/coresDoCadastro.js';

function ColorBadge({ color, name, size = 'md' }) {
  const t = settingsColorTone(color);
  const sizing = size === 'sm' ? 'text-[11px] px-2 py-0.5' : 'text-[12px] px-2.5 py-1';
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold rounded-md whitespace-nowrap ${sizing} ${t.soft} ${t.text} ${t.darkSoft} ${t.darkText}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`}></span>
      {name}
    </span>
  );
}

function ColorDot({ color, active, onClick, size = 22 }) {
  const t = settingsColorTone(color);
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ width: size, height: size }}
      className={`rounded-full grid place-items-center transition ${t.strong} ${active ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-neutral-900 scale-110' : 'ring-1 ring-black/[0.06] hover:scale-105'}`}
      title={color}
    >
      {active && <Check size={12} className="text-white" />}
    </button>
  );
}
export { settingsColorTone, ColorBadge, SETTINGS_COLOR_OPTIONS, ColorDot };
