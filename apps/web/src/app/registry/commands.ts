import type { SyncLabIconName } from '@synclab/ui';

export type CommandCategory =
  'Recent' | 'Navigation' | 'Appearance' | 'Workspace' | 'Developer' | 'Help';

export const COMMAND_CATEGORY_ORDER: readonly CommandCategory[] = [
  'Recent',
  'Navigation',
  'Appearance',
  'Workspace',
  'Developer',
  'Help',
];

export interface AppCommand {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly keywords?: readonly string[];
  readonly category: CommandCategory;
  readonly icon: SyncLabIconName;
  readonly shortcutKeys?: readonly string[];
  readonly isAvailable: () => boolean;
  readonly execute: () => void | Promise<void>;
}

/**
 * Filters and ranks available commands by case-insensitive title, description,
 * and keyword match. Excludes unavailable commands strictly.
 */
export function filterCommands(
  commands: readonly AppCommand[],
  query: string,
): readonly AppCommand[] {
  const available = commands.filter((cmd) => cmd.isAvailable());
  const normalized = query.trim().toLowerCase();
  if (!normalized) return available;

  return available
    .map((cmd) => {
      const title = cmd.title.toLowerCase();
      const description = (cmd.description ?? '').toLowerCase();
      const keywords = (cmd.keywords ?? []).map((kw) => kw.toLowerCase());

      let score = 0;
      if (title === normalized) score = 100;
      else if (title.startsWith(normalized)) score = 80;
      else if (title.includes(normalized)) score = 60;
      else if (keywords.some((kw) => kw.startsWith(normalized))) score = 45;
      else if (keywords.some((kw) => kw.includes(normalized))) score = 30;
      else if (description.includes(normalized)) score = 15;

      return { cmd, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.cmd);
}
