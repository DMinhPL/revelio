import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight,
  CalendarCog,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  ChartLine,
  ChartPie,
  CircleHelp,
  CreditCard,
  HandCoins,
  Landmark,
  Layers,
  LayoutDashboard,
  PiggyBank,
  Receipt,
  Repeat,
  Settings,
  Settings2,
  Tags,
  Upload,
  Wallet,
} from 'lucide-react';

export type NavLink = { href: string; label: string; icon: LucideIcon; tile: string };
export type NavStack = { label: string; icon: LucideIcon; tile: string; items: NavLink[] };
export type DockEntry = NavLink | NavStack;

const tile = (from: string, to: string) => `linear-gradient(160deg, ${from}, ${to})`;

const SUMMARY_TILE = tile('#22d3ee', '#2563eb');
const MANAGE_TILE = tile('#94a3b8', '#475569');

/** Dock layout: groups are split by a separator; a stack opens as a popover above its icon. */
export const DOCK: DockEntry[][] = [
  [
    {
      href: '/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      tile: tile('#818cf8', '#6d28d9'),
    },
  ],
  [
    { href: '/expenses', label: 'Expenses', icon: Receipt, tile: tile('#fb7185', '#e11d48') },
    { href: '/income', label: 'Income', icon: HandCoins, tile: tile('#34d399', '#059669') },
    {
      href: '/transfers',
      label: 'Transfers',
      icon: ArrowLeftRight,
      tile: tile('#38bdf8', '#0369a1'),
    },
    { href: '/calendar', label: 'Calendar', icon: CalendarDays, tile: tile('#fb923c', '#dc2626') },
  ],
  [
    { href: '/wallets', label: 'Wallets', icon: Wallet, tile: tile('#2dd4bf', '#0f766e') },
    { href: '/cards', label: 'Credit cards', icon: CreditCard, tile: tile('#60a5fa', '#1e3a8a') },
  ],
  [
    { href: '/budgets', label: 'Budgets', icon: PiggyBank, tile: tile('#f9a8d4', '#db2777') },
    {
      href: '/subscriptions',
      label: 'Subscriptions',
      icon: Repeat,
      tile: tile('#c084fc', '#7e22ce'),
    },
  ],
  [
    {
      label: 'Summary',
      icon: ChartColumn,
      tile: SUMMARY_TILE,
      items: [
        { href: '/summary', label: 'Overview summary', icon: ChartPie, tile: SUMMARY_TILE },
        {
          href: '/summary/monthly',
          label: 'Monthly summary',
          icon: CalendarRange,
          tile: SUMMARY_TILE,
        },
        { href: '/summary/annual', label: 'Annual dashboard', icon: ChartLine, tile: SUMMARY_TILE },
        { href: '/summary/groups', label: 'Group summary', icon: Layers, tile: SUMMARY_TILE },
      ],
    },
    {
      label: 'Manage',
      icon: Settings2,
      tile: MANAGE_TILE,
      items: [
        { href: '/manage/categories', label: 'Categories & groups', icon: Tags, tile: MANAGE_TILE },
        { href: '/manage/wallets', label: 'Wallet setup', icon: Landmark, tile: MANAGE_TILE },
        { href: '/manage/years', label: 'Year setup', icon: CalendarCog, tile: MANAGE_TILE },
        { href: '/manage/import', label: 'Import & sync', icon: Upload, tile: MANAGE_TILE },
        { href: '/settings', label: 'Settings', icon: Settings, tile: MANAGE_TILE },
        { href: '/help', label: 'Help', icon: CircleHelp, tile: MANAGE_TILE },
      ],
    },
  ],
];

export const isStack = (e: DockEntry): e is NavStack => 'items' in e;

export function isActive(path: string, href: string) {
  if (href === '/summary') return path === '/summary';
  return path === href || path.startsWith(`${href}/`);
}

/** Label of the page at `path` (longest matching link), for the menu bar. */
export function navTitle(path: string): string {
  const links = DOCK.flat().flatMap((e) => (isStack(e) ? e.items : [e]));
  const match = links
    .filter((l) => isActive(path, l.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match?.label ?? '';
}
