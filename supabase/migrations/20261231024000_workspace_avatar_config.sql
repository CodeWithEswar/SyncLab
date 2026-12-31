-- SyncLab — Cloud Persistence for Generated Workspace Avatar Configuration
--
-- Adds a strictly validated nullable `avatar_config jsonb` column to `public.workspaces`,
-- grants column-level UPDATE to `authenticated` (RLS `workspaces_update_admin_owner`
-- enforces owner/admin authorization), extends `public.create_workspace_tx` with an
-- optional `p_avatar_config`, and updates `private.record_workspace_audit()` to emit
-- `workspace.avatar_updated` atomically when only `avatar_config` changes.

alter table public.workspaces
  add column if not exists avatar_config jsonb null;

alter table public.workspaces
  drop constraint if exists workspaces_avatar_config_valid;

alter table public.workspaces
  add constraint workspaces_avatar_config_valid check (
    avatar_config is null
    or (
      jsonb_typeof(avatar_config) = 'object'
      and pg_column_size(avatar_config) <= 512
      and (avatar_config - array['palette', 'geometry', 'variation']) = '{}'::jsonb
      and (
        not (avatar_config ? 'palette')
        or avatar_config -> 'palette' = 'null'::jsonb
        or (
          jsonb_typeof(avatar_config -> 'palette') = 'string'
          and (avatar_config ->> 'palette') = any (array[
            'indigo','teal','rose','sunset','violet','ocean','emerald','amber','slate','graphite',
            'cyan','azure','amethyst','forest','copper','coral','crimson','ruby','magenta','orchid',
            'cobalt','cerulean','mint','olive','bronze','obsidian'
          ])
        )
      )
      and (
        not (avatar_config ? 'geometry')
        or avatar_config -> 'geometry' = 'null'::jsonb
        or (
          jsonb_typeof(avatar_config -> 'geometry') = 'string'
          and (avatar_config ->> 'geometry') = any (array[
            'cubes','blocks','panels','orbit','prism','grid','ribbon','diamond','waves','beacon'
          ])
        )
      )
      and (
        not (avatar_config ? 'variation')
        or (
          jsonb_typeof(avatar_config -> 'variation') = 'number'
          and (avatar_config ->> 'variation') ~ '^[0-9]{1,4}$'
          and ((avatar_config ->> 'variation')::integer between 0 and 9999)
        )
      )
    )
  );

grant update (avatar_config) on public.workspaces to authenticated;

drop function if exists public.create_workspace_tx(text, text, text, public.workspace_type, text);

create or replace function public.create_workspace_tx(
  p_name text,
  p_slug text,
  p_description text default null,
  p_type public.workspace_type default 'team',
  p_request_id text default 'rpc-create-workspace',
  p_avatar_config jsonb default null
)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_ws public.workspaces;
begin
  if v_actor is null then
    raise exception 'AUTH_REQUIRED' using errcode = '28000';
  end if;

  insert into public.workspaces (name, slug, description, type, created_by, avatar_config)
  values (btrim(p_name), lower(btrim(p_slug)), p_description, p_type, v_actor, p_avatar_config)
  returning * into v_ws;

  insert into public.workspace_members (workspace_id, user_id, role, status)
  values (v_ws.id, v_actor, 'owner', 'active');

  insert into public.workspace_settings (workspace_id, settings, schema_version)
  values (v_ws.id, '{}'::jsonb, 1);

  insert into public.workspace_audit_events (
    workspace_id,
    actor_id,
    action,
    resource_type,
    resource_id,
    outcome,
    metadata,
    request_id
  )
  values (
    v_ws.id,
    v_actor,
    'workspace.created',
    'workspace',
    v_ws.id,
    'success',
    jsonb_build_object('name', v_ws.name, 'slug', v_ws.slug),
    left(p_request_id, 128)
  );

  return v_ws;
end;
$$;

revoke all on function public.create_workspace_tx(text, text, text, public.workspace_type, text, jsonb) from public, anon;
grant execute on function public.create_workspace_tx(text, text, text, public.workspace_type, text, jsonb) to authenticated;

create or replace function private.record_workspace_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_action text;
  v_metadata jsonb;
begin
  if old.name is not distinct from new.name
    and old.description is not distinct from new.description
    and old.status is not distinct from new.status
    and old.avatar_config is not distinct from new.avatar_config
  then
    return new;
  end if;

  if old.status is distinct from new.status then
    v_action := case when new.status = 'archived' then 'workspace.archived' else 'workspace.restored' end;
    v_metadata := jsonb_build_object('name', new.name, 'slug', new.slug);
  elsif old.name is not distinct from new.name
    and old.description is not distinct from new.description
    and old.avatar_config is distinct from new.avatar_config
  then
    v_action := 'workspace.avatar_updated';
    v_metadata := jsonb_strip_nulls(jsonb_build_object(
      'name', new.name,
      'slug', new.slug,
      'geometry', case when new.avatar_config is not null then new.avatar_config ->> 'geometry' else null end,
      'palette', case when new.avatar_config is not null then new.avatar_config ->> 'palette' else null end,
      'variation', case when new.avatar_config is not null and new.avatar_config ? 'variation' then (new.avatar_config ->> 'variation')::integer else null end
    ));
  else
    v_action := 'workspace.updated';
    v_metadata := jsonb_build_object('name', new.name, 'slug', new.slug);
  end if;

  insert into public.workspace_audit_events (
    workspace_id,
    actor_id,
    action,
    resource_type,
    resource_id,
    outcome,
    metadata,
    request_id
  )
  values (
    new.id,
    v_actor,
    v_action,
    'workspace',
    new.id,
    'success',
    v_metadata,
    'db-trigger'
  );

  return new;
end;
$$;

revoke all on function private.record_workspace_audit() from public, anon, authenticated;
