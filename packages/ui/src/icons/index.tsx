import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  Activity01Icon,
  Add01Icon,
  Alert02Icon,
  AlertCircleIcon,
  AnalyticsUpIcon,
  ArrowDataTransferHorizontalIcon,
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
  BookOpen01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Clock04Icon,
  CodeIcon,
  CommandIcon,
  ComputerIcon,
  ComputerTerminal01Icon,
  Copy01Icon,
  CubeIcon,
  DashboardSpeed01Icon,
  DashboardSquare01Icon,
  Database01Icon,
  Delete02Icon,
  Edit02Icon,
  FilterIcon,
  FlashIcon,
  Folder01Icon,
  GitBranchIcon,
  GitCommitIcon,
  GitCompareIcon,
  GitMergeIcon,
  Globe02Icon,
  HardDriveIcon,
  HierarchySquare01Icon,
  InformationCircleIcon,
  Layers01Icon,
  LayoutGridIcon,
  Loading03Icon,
  LockKeyIcon,
  Menu01Icon,
  Moon01Icon,
  MoreHorizontalCircle01Icon,
  PackageIcon,
  PauseIcon,
  PlayIcon,
  Queue01Icon,
  RefreshIcon,
  Rocket01Icon,
  RotateClockwiseIcon,
  Search01Icon,
  Settings01Icon,
  Share08Icon,
  Shield01Icon,
  SidebarLeft01Icon,
  SidebarLeftIcon,
  SortByDown01Icon,
  SparklesIcon,
  Sun01Icon,
  Task01Icon,
  TestTube01Icon,
  Tick02Icon,
  UserCircleIcon,
  Wifi01Icon,
  WifiDisconnected01Icon,
  WorkflowSquare01Icon,
} from '@hugeicons/core-free-icons';
import { cn } from '../utils/cn.js';

/**
 * Centralized semantic icon registry importing individual Hugeicons glyphs
 * to preserve strict tree-shaking across SyncLab packages (SHELL-004).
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
  storage: HardDriveIcon,
  device: ComputerIcon,
  network: Wifi01Icon,
  networkOff: WifiDisconnected01Icon,
  topology: Share08Icon,
  syncArrows: ArrowDataTransferHorizontalIcon,
  conflict: GitBranchIcon,
  merge: GitMergeIcon,
  convergence: GitCompareIcon,
  commit: GitCommitIcon,
  recovery: RotateClockwiseIcon,
  replay: Clock04Icon,
  chaos: FlashIcon,
  queue: Task01Icon,
  queueStack: Queue01Icon,
  cube: CubeIcon,
  workflow: WorkflowSquare01Icon,
  code: CodeIcon,
  activity: Activity01Icon,
  speed: DashboardSpeed01Icon,
  analytics: AnalyticsUpIcon,
  package: PackageIcon,
  hierarchy: HierarchySquare01Icon,
  book: BookOpen01Icon,
  dashboard: DashboardSquare01Icon,
  layers: Layers01Icon,
  folder: Folder01Icon,
  apps: LayoutGridIcon,
  sparkles: SparklesIcon,
  testTube: TestTube01Icon,
  rocket: Rocket01Icon,
  globe: Globe02Icon,
  user: UserCircleIcon,
  lock: LockKeyIcon,
  sidebarOpen: SidebarLeftIcon,
  sidebarClose: SidebarLeft01Icon,
  menu: Menu01Icon,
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
