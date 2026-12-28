import type { DatabaseSync } from 'node:sqlite';
import type { TopologyLayoutMode } from '@synclab/algorithms';
import type { TopologyLayoutNodeEntry, TopologyLayoutV1 } from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

/**
 * Durable SQLite store for versioned topology presentation layouts (`TOP-004`, `TOP-014`).
 * Never stores credentials, device database handles, or transient animation state.
 */
export class NodeSqliteTopologyStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public saveLayout(layout: TopologyLayoutV1): void {
    if (
      layout.workspaceId !== this.adapter.scope.workspaceId ||
      layout.projectId !== this.adapter.scope.projectId
    ) {
      throw new Error('Cross-tenant topology layout save prohibited (TOP-012, TOP-025).');
    }

    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_topology_layouts (
             layout_id, workspace_id, project_id, name, format_version,
             revision, layout_mode, nodes_json, updated_at
           ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
           ON CONFLICT (layout_id) DO UPDATE SET
             name = excluded.name,
             revision = excluded.revision,
             layout_mode = excluded.layout_mode,
             nodes_json = excluded.nodes_json,
             updated_at = excluded.updated_at`,
        )
        .run(
          layout.layoutId,
          layout.workspaceId,
          layout.projectId,
          layout.name,
          layout.revision,
          layout.layoutMode,
          JSON.stringify(layout.nodes),
          layout.updatedAt,
        );
    });
  }

  public loadLatestLayout(): TopologyLayoutV1 | null {
    const row = this.getDb()
      .prepare(
        `SELECT * FROM local_topology_layouts
         WHERE workspace_id = ? AND project_id = ?
         ORDER BY updated_at DESC
         LIMIT 1`,
      )
      .get(this.adapter.scope.workspaceId, this.adapter.scope.projectId) as
      Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      layoutId: String(row['layout_id']),
      workspaceId: String(row['workspace_id']),
      projectId: String(row['project_id']),
      name: String(row['name']),
      formatVersion: 1,
      revision: Number(row['revision']),
      layoutMode: String(row['layout_mode']) as TopologyLayoutMode,
      nodes: JSON.parse(String(row['nodes_json'])) as TopologyLayoutNodeEntry[],
      updatedAt: String(row['updated_at']),
    };
  }
}
