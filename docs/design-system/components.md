# Component Inventory (`@synclab/ui`)

All components are exported from `@synclab/ui` (with subpath exports for `./brand`, `./icons`, `./motion`, `./tokens`, `./tokens.css`, `./styles.css`).

- **Primitives:** `Button` (7 variants × 4 sizes, width-preserving `loading`), `IconButton`, `Badge`, `Separator`, `Heading`, `Text`, `MonoText`, `Avatar`, `Card` family, `Surface`, `Skeleton`, `Spinner`, `Progress`.
- **Forms:** `FormField`, `FieldLabel`, `FieldDescription`, `FieldError`, `Input`, `Textarea`, `NumberInput`, `SearchInput`, `Checkbox`, `RadioGroup`/`RadioGroupItem`, `Switch`, `Select`, `Slider`.
- **Overlays:** `Dialog`, `AlertDialog`, `Drawer`, `Sheet`, `Popover`, `Tooltip`/`TooltipProvider`, `DropdownMenu`, `ContextMenu`, `CommandDialog`.
- **Navigation:** `Tabs`, `Breadcrumb`, `Pagination`, `SegmentedControl`, `NavigationItem`, `Toolbar`, `ToolbarGroup`.
- **Feedback:** `Alert`, `ToastProvider`/`useToast` (with `SyncNotificationEvent` contract), `EmptyState`, `ErrorState`, `LoadingState`, `InlineError`, `StatusIndicator` (all 13 sync states), `ConnectionIndicator`, `RetryAction`, `ConfirmationFeedback`.
- **Data Display:** `Table` family, `ScrollArea`, `KeyValueList`, `DescriptionList`, `MetricDisplay`, `StatCard`, `TimelineItem`, `CopyableValue`, `Timestamp`, `StatusCell`.
- **Technical:** `CodeBlock`, `InlineCode`, `JsonPreview` (circular-safe), `DeviceIdentifier`, `OperationIdentifier`, `VersionLabel`, `TechnicalLabel`, `LogEntry`, `LogLevelIndicator`, `DurationDisplay`, `ByteSizeDisplay`, `ConnectionStatus`, `KeyboardShortcut`, `TechnicalTooltip`.
- **Layout:** `Container`, `Stack`, `Inline`, `Grid`, `ResponsiveGrid`, `Section`, `Panel` family, `SplitLayout`, `ScrollContainer`, `StickyToolbar`.

## Security Guarantees

- `CodeBlock` and `JsonPreview` render escaped text only (never `dangerouslySetInnerHTML`).
- `CopyableValue` reports success only after `navigator.clipboard.writeText` resolves.
- `ToastProvider` caps visible notifications (`5`) and cleans up all timers on unmount.
