import type { WorkspaceAvatarConfig } from '@synclab/permissions';
import { WorkspaceAvatar, type WorkspaceAvatarProps } from '@synclab/ui';
import {
  avatarConfigToPreferences,
  resolveWorkspaceAvatar,
  useWorkspaceAvatarPreferences,
} from './useWorkspaceAvatarPreferences';

export interface SyncedWorkspaceAvatarProps extends Omit<
  WorkspaceAvatarProps,
  'src' | 'seed' | 'palette' | 'geometry' | 'variant'
> {
  readonly workspaceId: string;
  readonly name: string;
  readonly logoUrl?: string | null | undefined;
  /**
   * Authoritative cloud avatar configuration returned by the API.
   * When provided (including `null` for default), it overrides local cache;
   * when omitted (`undefined`), falls back to browser-local preferences.
   */
  readonly avatarConfig?: WorkspaceAvatarConfig | null | undefined;
}

/**
 * Connects `@synclab/ui` WorkspaceAvatar to authoritative cloud `avatarConfig`
 * (when provided) with reactive local preference fallback for local/offline mode.
 */
export function SyncedWorkspaceAvatar({
  workspaceId,
  name,
  logoUrl,
  avatarConfig,
  ...props
}: SyncedWorkspaceAvatarProps) {
  const { prefs: localPrefs } = useWorkspaceAvatarPreferences(workspaceId);
  const prefs = avatarConfig !== undefined ? avatarConfigToPreferences(avatarConfig) : localPrefs;
  const resolved = resolveWorkspaceAvatar({ workspaceId, name, prefs, logoUrl });

  return (
    <WorkspaceAvatar
      name={name}
      src={resolved.src}
      seed={resolved.seed}
      palette={resolved.palette}
      geometry={resolved.geometry}
      variant={resolved.variant}
      {...props}
    />
  );
}
