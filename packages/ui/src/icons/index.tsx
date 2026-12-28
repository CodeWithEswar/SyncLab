import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  Add01Icon,
  Alert02Icon,
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  CommandIcon,
  ComputerIcon,
  ComputerTerminal01Icon,
  Copy01Icon,
  Database01Icon,
  Delete02Icon,
  Edit02Icon,
  FilterIcon,
  GitBranchIcon,
  InformationCircleIcon,
  Loading03Icon,
  Moon01Icon,
  MoreHorizontalCircle01Icon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  Search01Icon,
  Settings01Icon,
  Shield01Icon,
  SortByDown01Icon,
  Sun01Icon,
  Tick02Icon,
  Wifi01Icon,
  WifiDisconnected01Icon,
} from '@hugeicons/core-free-icons';
import { cn } from '../utils/cn.js';

/**
 * Centralized semantic icon registry importing individual Hugeicons glyphs
 * to preserve strict tree-shaking across SyncLab packages.
 */
export const ICONS = {
  add: Add01Icon,
  delete: Delete02Icon,
  edit: Edit02Icon,
  search: Search01Icon,
  filter: FilterIcon,
  sort: SortByDown01Icon,
  copy: Copy01Icon,
  check: Tick02Icon,
  close: Cancel01Icon,
  refresh: RefreshIcon,
  settings: Settings01Icon,
  terminal: ComputerTerminal01Icon,
  database: Database01Icon,
  device: ComputerIcon,
  network: Wifi01Icon,
  networkOff: WifiDisconnected01Icon,
  conflict: GitBranchIcon,
  recovery: RefreshIcon,
  shield: Shield01Icon,
  warning: Alert02Icon,
  alert: AlertCircleIcon,
  error: CancelCircleIcon,
  success: CheckmarkCircle02Icon,
  info: InformationCircleIcon,
  clock: Clock01Icon,
  arrowRight: ArrowRight01Icon,
  arrowLeft: ArrowLeft01Icon,
  chevronDown: ArrowDown01Icon,
  chevronUp: ArrowUp01Icon,
  more: MoreHorizontalCircle01Icon,
  sun: Sun01Icon,
  moon: Moon01Icon,
  system: ComputerIcon,
  command: CommandIcon,
  play: PlayIcon,
  pause: PauseIcon,
  loading: Loading03Icon,
} as const satisfies Record<string, IconSvgElement>;

export type SyncLabIconName = keyof typeof ICONS;

export interface IconProps {
  readonly name: SyncLabIconName;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly className?: string;
  /** Accessible label. Omit when decorative or paired with adjacent text. */
  readonly label?: string;
}

/**
 * Standardized Hugeicons wrapper enforcing consistent stroke weight and
 * accessibility attributes (decorative icons are hidden from screen readers).
 */
export function Icon({ name, size = 16, strokeWidth = 1.75, className, label }: IconProps) {
  const iconData = ICONS[name];
  const isDecorative = !label;

  return (
    <HugeiconsIcon
      icon={iconData}
      size={size}
      strokeWidth={strokeWidth}
      className={cn('shrink-0', className)}
      role={isDecorative ? undefined : 'img'}
      aria-label={label}
      aria-hidden={isDecorative ? true : undefined}
    />
  );
}
