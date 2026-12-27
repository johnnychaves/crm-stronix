import {
  ArrowRightLeft, ArrowUpRight, Briefcase, Building2, CalendarClock, ClipboardCheck, CreditCard, DoorOpen, Dumbbell,
  FileSignature, FileSpreadsheet, FileText, Frown, Gauge, HandCoins, Handshake, Kanban, KeyRound, Library, ListChecks, Megaphone,
  PlugZap, Tag, Target, TrendingUp, Trophy, Tv, Users, Wallet, Wrench, XCircle,
} from 'lucide-react';

// O ícone de cada destino do trilho das Configurações, pelo id do item, e o de
// cada grupo, pelo id do grupo. A ordem, os rótulos e os ids moram em
// src/lib/settingsRail.js (puro, com teste de contrato); aqui fica só o
// desenho, em JS sem JSX para o teste importar o mapa em vez de ler o texto da
// view. Destino ou grupo novo entra nos dois lugares.
export const SETTINGS_ITEM_ICONS = Object.freeze({
  overview: Gauge,
  profile: Building2,
  billing: CreditCard,
  team: Users,
  carreira: TrendingUp,
  perfis: KeyRound,
  pace: Target,
  sched: CalendarClock,
  rotinas: ListChecks,
  funnels: Kanban,
  catalogs: Library,
  // Itens só do trilho do Stronix 2.0.
  contratos: FileText,
  modelosContrato: FileSignature,
  modalidades: Dumbbell,
  metas: Trophy,
  comissoes: HandCoins,
  financeiro: Wallet,
  cadastro: ClipboardCheck,
  tags: Tag,
  sources: Megaphone,
  loss: XCircle,
  dores: Frown,
  zap: PlugZap,
  catraca: DoorOpen,
  coach: Dumbbell,
  tv: Tv,
  pay: CreditCard,
  transfer: ArrowRightLeft,
  'referral-owners': Handshake,
  import: FileSpreadsheet,
});

export const SETTINGS_GROUP_ICONS = Object.freeze({
  overview: Gauge,
  academia: Building2,
  equipe: Users,
  dia: Target,
  funil: Kanban,
  adm: Briefcase,
  crm: Kanban,
  conexoes: PlugZap,
  base: Wrench,
});

// A marca de "este item abre outra tela" (Rotinas).
export const EXTERNAL_ICON = ArrowUpRight;
