import { DependencyGraph, topologicalSort } from '@synclab/algorithms';
import type {
  PluginContext,
  PluginLifecycleState,
  PluginSnapshot,
  SyncPlugin,
} from './contracts.js';
import { SdkError } from './errors.js';

interface ManagedPluginEntry {
  readonly plugin: SyncPlugin;
  state: PluginLifecycleState;
  errorMessage: string | null;
}

/**
 * Controlled local plugin host (`SDK-014`, `SDK-015`).
 * Uses `@synclab/algorithms` `DependencyGraph` & `topologicalSort` for deterministic
 * activation and reverse dependency-safe disposal.
 *
 * TRUST MODEL: Locally installed JavaScript plugins execute with application-level
 * privileges. `PluginContext` is an API boundary — NOT a security sandbox.
 */
export class PluginHost {
  private readonly entries = new Map<string, ManagedPluginEntry>();
  private activationOrder: readonly string[] = [];

  public register(plugin: SyncPlugin): void {
    if (!plugin.name.trim() || !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(plugin.name)) {
      throw new SdkError({
        code: 'CONFIGURATION_INVALID',
        message: `Invalid plugin name "${plugin.name}".`,
      });
    }
    if (this.entries.has(plugin.name)) {
      throw new SdkError({
        code: 'PLUGIN_INITIALIZATION_FAILED',
        message: `Duplicate plugin identity "${plugin.name}" rejected.`,
      });
    }
    this.entries.set(plugin.name, { plugin, state: 'registered', errorMessage: null });
  }

  public async activateAll(context: PluginContext): Promise<void> {
    if (this.entries.size === 0) return;

    const graph = new DependencyGraph();
    for (const [name, entry] of this.entries.entries()) {
      entry.state = 'validating';
      graph.addVertex(name);
      for (const dep of entry.plugin.dependencies ?? []) {
        if (!this.entries.has(dep)) {
          entry.state = 'failed';
          entry.errorMessage = `Missing plugin dependency "${dep}".`;
          if (!entry.plugin.optional) {
            throw new SdkError({
              code: 'PLUGIN_INITIALIZATION_FAILED',
              message: `Plugin "${name}" depends on unregistered plugin "${dep}".`,
            });
          }
          continue;
        }
        // dep must initialize before name
        graph.addDependency(name, dep);
      }
    }

    const cycle = graph.detectCycle();
    if (cycle.hasCycle) {
      throw new SdkError({
        code: 'PLUGIN_INITIALIZATION_FAILED',
        message: `Plugin dependency cycle detected: ${cycle.cycle.join(' -> ')}.`,
      });
    }

    const sorted = topologicalSort(graph);
    if (sorted.hasCycle) {
      throw new SdkError({
        code: 'PLUGIN_INITIALIZATION_FAILED',
        message: 'Failed to resolve plugin initialization order.',
      });
    }

    const activated: string[] = [];
    for (const name of sorted.ordered) {
      const entry = this.entries.get(name);
      if (!entry || entry.state === 'failed') continue;
      entry.state = 'initializing';
      try {
        await entry.plugin.setup(context);
        entry.state = 'active';
        activated.push(name);
      } catch (err) {
        entry.state = 'failed';
        entry.errorMessage = err instanceof Error ? err.message : 'Plugin setup failed.';
        if (!entry.plugin.optional) {
          // Roll back already activated plugins in reverse order before throwing.
          this.activationOrder = activated;
          await this.disposeAll();
          throw new SdkError({
            code: 'PLUGIN_INITIALIZATION_FAILED',
            message: `Required plugin "${name}" failed during setup: ${entry.errorMessage}`,
          });
        }
      }
    }
    this.activationOrder = activated;
  }

  public async disposeAll(): Promise<void> {
    const reverseOrder = [...this.activationOrder].reverse();
    for (const name of reverseOrder) {
      const entry = this.entries.get(name);
      if (!entry || entry.state === 'disposed') continue;
      entry.state = 'disposing';
      try {
        await entry.plugin.dispose?.();
      } catch {
        // Isolate disposal failure so remaining plugins still clean up.
      }
      entry.state = 'disposed';
    }
    this.activationOrder = [];
  }

  public snapshots(): readonly PluginSnapshot[] {
    return [...this.entries.values()].map((e) => ({
      name: e.plugin.name,
      version: e.plugin.version,
      state: e.state,
      dependencies: [...(e.plugin.dependencies ?? [])],
      optional: Boolean(e.plugin.optional),
      errorMessage: e.errorMessage,
    }));
  }
}
