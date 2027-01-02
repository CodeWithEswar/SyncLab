-- Additive, idempotent backfill ensuring previously committed operation receipts
-- appear in public.sync_operations for Operation Inspector & Project Overview counts.
-- Safe to run repeatedly; never modifies or deletes existing rows.

insert into public.sync_operations (
  operation_id,
  workspace_id,
  project_id,
  collection_id,
  record_id,
  device_id,
  operation_type,
  base_revision,
  payload,
  payload_hash,
  protocol_version,
  status,
  result_revision,
  received_at,
  processed_at,
  error_code
)
select
  r.operation_id,
  r.workspace_id,
  r.project_id,
  r.collection_id,
  r.record_id,
  r.device_id,
  case rv.change_type
    when 'insert' then 'create'::public.operation_type
    when 'delete' then 'delete'::public.operation_type
    else 'update'::public.operation_type
  end as operation_type,
  case
    when rv.change_type = 'insert' then null
    when r.resulting_revision is not null and r.resulting_revision > 1 then r.resulting_revision - 1
    else null
  end as base_revision,
  coalesce(rv.payload_snapshot, '{}'::jsonb) as payload,
  r.operation_fingerprint as payload_hash,
  coalesce(rv.schema_version, 1) as protocol_version,
  case r.outcome
    when 'applied' then 'applied'::public.operation_status
    when 'conflict' then 'conflicted'::public.operation_status
    else 'rejected'::public.operation_status
  end as status,
  case
    when r.resulting_revision is not null and r.resulting_revision >= 1 then r.resulting_revision
    else null
  end as result_revision,
  r.committed_at as received_at,
  r.committed_at as processed_at,
  r.error_code
from public.operation_receipts r
join public.collections c
  on c.workspace_id = r.workspace_id
 and c.project_id = r.project_id
 and c.id = r.collection_id
left join public.record_versions rv
  on rv.workspace_id = r.workspace_id
 and rv.project_id = r.project_id
 and rv.operation_id = r.operation_id
left join public.sync_operations existing
  on existing.workspace_id = r.workspace_id
 and existing.project_id = r.project_id
 and existing.operation_id = r.operation_id
where existing.operation_id is null
on conflict (workspace_id, project_id, operation_id) do nothing;
