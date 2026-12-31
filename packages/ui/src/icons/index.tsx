import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
  Activity01Icon,
  Add01Icon,
  Alert02Icon,
  AlertCircleIcon,
  AnalyticsUpIcon,
  Archive01Icon,
  ArrowDataTransferHorizontalIcon,
  ArrowDown01Icon,
  ArrowExpand01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
  ArrowUpRight01Icon,
  BookOpen01Icon,
  Bookmark01Icon,
  Calendar03Icon,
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
  Download01Icon,
  DragDropVerticalIcon,
  Edit02Icon,
  FilterIcon,
  FlashIcon,
  Folder01Icon,
  GitBranchIcon,
  GitCommitIcon,
  GitCompareIcon,
  GitMergeIcon,
  GithubIcon,
  Globe02Icon,
  HardDriveIcon,
  HierarchySquare01Icon,
  InboxCheckIcon,
  InboxIcon,
  InboxUnreadIcon,
  InformationCircleIcon,
  Layers01Icon,
  LayoutGridIcon,
  ListViewIcon,
  Loading03Icon,
  LockKeyIcon,
  Login01Icon,
  Logout01Icon,
  MailOpen01Icon,
  Menu01Icon,
  Moon01Icon,
  MoonEclipseIcon,
  MoreHorizontalCircle01Icon,
  Notification01Icon,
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
  TextWrapIcon,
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
  download: Download01Icon,
  expand: ArrowExpand01Icon,
  wrap: TextWrapIcon,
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
  calendar: Calendar03Icon,
  dashboard: DashboardSquare01Icon,
  layers: Layers01Icon,
  folder: Folder01Icon,
  apps: LayoutGridIcon,
  list: ListViewIcon,
  sparkles: SparklesIcon,
  testTube: TestTube01Icon,
  rocket: Rocket01Icon,
  globe: Globe02Icon,
  github: GithubIcon,
  externalLink: ArrowUpRight01Icon,
  signIn: Login01Icon,
  signOut: Logout01Icon,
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
  themeAuto: MoonEclipseIcon,
  system: ComputerIcon,
  command: CommandIcon,
  gripVertical: DragDropVerticalIcon,
  play: PlayIcon,
  pause: PauseIcon,
  loading: Loading03Icon,
  inbox: InboxIcon,
  inboxUnread: InboxUnreadIcon,
  inboxCheck: InboxCheckIcon,
  bell: Notification01Icon,
  bookmark: Bookmark01Icon,
  archive: Archive01Icon,
  mailOpen: MailOpen01Icon,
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
