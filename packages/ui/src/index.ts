// Brand
export {
  SyncLabLogo,
  SyncLabMark,
  SyncLabWordmark,
  type BrandVariant,
  type SyncLabLogoProps,
  type SyncLabMarkProps,
  type SyncLabWordmarkProps,
} from './brand/index.js';

// Foundations
export {
  ALL_SYNC_STATES,
  BREAKPOINTS,
  CONTROL_HEIGHTS,
  GRAPHITE_DARK_TOKENS,
  GRAPHITE_LIGHT_TOKENS,
  SYNC_STATE_META,
  Z_INDEX,
  type SemanticTone,
  type SyncState,
  type SyncStateMetadata,
} from './foundations/tokens/index.js';
export { TYPOGRAPHY_SCALE } from './foundations/typography/index.js';
export {
  MOTION_DURATIONS,
  MOTION_EASING,
  baseTransition,
  dialogVariants,
  drawerVariants,
  fadeVariants,
  listItemVariants,
  motionPresets,
  panelExpansionVariants,
  subtleEntranceVariants,
  toastVariants,
} from './foundations/motion/index.js';
export {
  THEME_STORAGE_KEY,
  applyDocumentTheme,
  getSystemTheme,
  persistTheme,
  readStoredTheme,
  resolveTheme,
  type ResolvedTheme,
  type ThemeMode,
} from './foundations/themes/index.js';

// Providers & Hooks
export {
  ThemeProvider,
  useTheme,
  type ThemeContextValue,
  type ThemeProviderProps,
} from './providers/ThemeProvider.js';
export { MotionProvider, type MotionProviderProps } from './providers/MotionProvider.js';
export {
  ToastProvider,
  useToast,
  type SyncNotificationEvent,
  type ToastAction,
  type ToastContextValue,
  type ToastInput,
  type ToastProviderProps,
  type ToastVariant,
} from './providers/ToastProvider.js';
export {
  useCopyToClipboard,
  type CopyStatus,
  type UseCopyToClipboardResult,
} from './hooks/useCopyToClipboard.js';

// Icons
export { ICONS, Icon, type IconProps, type SyncLabIconName } from './icons/index.js';

// Utils
export { cn } from './utils/cn.js';
export {
  formatByteSize,
  formatDuration,
  formatTimestamp,
  safeJsonStringify,
} from './utils/format.js';

// Primitives
export {
  Button,
  IconButton,
  buttonVariants,
  type ButtonProps,
  type IconButtonProps,
} from './components/primitives/Button.js';
export { Badge, badgeVariants, type BadgeProps } from './components/primitives/Badge.js';
export {
  Heading,
  MonoText,
  Text,
  type HeadingProps,
  type MonoTextProps,
  type TextProps,
} from './components/primitives/Typography.js';
export {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Surface,
  type SurfaceProps,
} from './components/primitives/Card.js';
export {
  Avatar,
  Progress,
  Separator,
  Skeleton,
  Spinner,
  type AvatarProps,
  type ProgressProps,
  type SeparatorProps,
  type SpinnerProps,
} from './components/primitives/Misc.js';
export { Kbd, type KbdProps } from './components/primitives/Kbd.js';
export {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from './components/primitives/Collapsible.js';

// Forms
export {
  Checkbox,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  NumberInput,
  RadioGroup,
  RadioGroupItem,
  SearchInput,
  Select,
  Slider,
  Switch,
  Textarea,
  type CheckboxProps,
  type FieldLabelProps,
  type FormFieldProps,
  type InputProps,
  type RadioGroupItemProps,
  type RadioGroupProps,
  type SearchInputProps,
  type SelectOption,
  type SelectProps,
  type SliderProps,
  type SwitchProps,
  type TextareaProps,
} from './components/forms/index.js';

// Overlays
export {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  CommandDialog,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  Tooltip,
  TooltipProvider,
  type AlertDialogContentProps,
  type CommandDialogProps,
  type CommandItem,
  type DialogContentProps,
  type DrawerContentProps,
  type TooltipProps,
} from './components/overlays/index.js';

// Navigation
export {
  Breadcrumb,
  NavigationItem,
  Pagination,
  SegmentedControl,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Toolbar,
  ToolbarGroup,
  type BreadcrumbItem,
  type NavigationItemProps,
  type PaginationProps,
  type SegmentedControlProps,
  type SegmentedOption,
} from './components/navigation/index.js';

// Feedback
export {
  Alert,
  ConfirmationFeedback,
  ConnectionIndicator,
  EmptyState,
  ErrorState,
  InlineError,
  LoadingState,
  RetryAction,
  StatusIndicator,
  type AlertProps,
  type EmptyStateProps,
  type ErrorStateProps,
  type StatusIndicatorProps,
} from './components/feedback/index.js';

// Data Display
export {
  CopyableValue,
  DescriptionList,
  KeyValueList,
  MetricDisplay,
  ScrollArea,
  StatCard,
  StatusCell,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TimelineItem,
  Timestamp,
  type KeyValueItem,
} from './components/data-display/index.js';

// Technical
export {
  ByteSizeDisplay,
  CodeBlock,
  ConnectionStatus,
  DeviceIdentifier,
  DurationDisplay,
  InlineCode,
  JsonPreview,
  KeyboardShortcut,
  LogEntry,
  LogLevelIndicator,
  OperationIdentifier,
  TechnicalLabel,
  TechnicalTooltip,
  VersionLabel,
  type LogLevel,
} from './components/technical/index.js';

// Unified Code & Syntax System (Phase 40-R4)
export {
  ApiRequestBlock,
  CodeEditor,
  CodeTabs,
  CodeWorkspace,
  CopyCodeButton,
  DiffBlock,
  JsonViewer,
  PackageManagerTabs,
  TerminalBlock,
  useCodeTheme,
  type ApiRequestBlockProps,
  type CodeBlockProps,
  type CodeEditorProps,
  type CodeLineTone,
  type CodeTabItem,
  type CodeTabsProps,
  type CodeWorkspaceProps,
  type CopyCodeButtonProps,
  type DiffBlockProps,
  type HttpMethod,
  type JsonViewerProps,
  type PackageManagerId,
  type PackageManagerTabsProps,
  type TerminalBlockProps,
  type WorkspaceFileItem,
} from './components/code/index.js';
export {
  BoundedHighlightCache,
  HIGHLIGHT_MAX_CHARS,
  HIGHLIGHT_MAX_LINES,
  LANGUAGE_REGISTRY,
  REDACTED_MARKER,
  SYNCLAB_GRAPHITE_DARK,
  SYNCLAB_GRAPHITE_LIGHT,
  buildPlainTokenLines,
  clearHighlightCache,
  computeLineDiff,
  getHighlightCacheSize,
  isSensitiveKey,
  isSensitiveStringValue,
  redactSensitiveValue,
  resolveLanguage,
  sanitizeDownloadFilename,
  stripAnsi,
  toJsonPointer,
  tokenizeCode,
  type CanonicalLanguage,
  type DiffComputation,
  type DiffLineKind,
  type DiffLineRow,
  type HighlightLine,
  type HighlightToken,
  type LanguageMeta,
  type SyntaxThemeName,
  type TokenizeResult,
} from './foundations/syntax/index.js';

// Layout
export {
  Container,
  Grid,
  Inline,
  Panel,
  PanelBody,
  PanelFooter,
  PanelHeader,
  ResponsiveGrid,
  ScrollContainer,
  Section,
  SplitLayout,
  Stack,
  StickyToolbar,
} from './components/layout/index.js';
export {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
  type ResizableHandleProps,
  type ResizablePanelGroupProps,
} from './components/layout/Resizable.js';
export {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
  type SidebarContextValue,
  type SidebarMenuButtonProps,
  type SidebarProps,
  type SidebarProviderProps,
} from './components/layout/Sidebar.js';
