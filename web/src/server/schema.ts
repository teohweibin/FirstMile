/** Idempotent DDL. Runs once per server instance, inside the bootstrap lock (see db.ts). */
export const SCHEMA = `
create table if not exists account (
  id text primary key,
  name text not null,
  domain text unique,
  industry text,
  region text,
  employees int,
  monthly_orders int,
  is_strategic boolean not null default false,
  is_customer boolean not null default false,
  open_opportunity_owner text
);

create table if not exists contact (
  id text primary key,
  account_id text references account(id),
  name text not null,
  email text unique,
  title text,
  region text,
  do_not_contact boolean not null default false,
  last_contacted_at timestamptz
);

create table if not exists enrichment_data (
  domain text primary key,
  company_name text,
  industry text,
  region text,
  employees int,
  monthly_orders int,
  is_competitor boolean not null default false
);

create table if not exists consent_register (
  id serial primary key,
  contact_id text not null references contact(id),
  region text not null,
  basis text not null,
  status text not null,
  recorded_at timestamptz not null,
  expires_at timestamptz
);

create table if not exists sdr_roster (
  id text primary key,
  name text not null,
  region text not null,
  base_load int not null default 0,
  max_capacity int not null,
  active boolean not null default true
);

create table if not exists icp_rules (
  id serial primary key,
  label text not null,
  field text not null,
  operator text not null,
  value text not null,
  weight double precision not null
);

create table if not exists visitor_activity (
  id serial primary key,
  email text,
  company_domain text,
  url text not null,
  duration_seconds int not null default 0,
  country text,
  user_agent text,
  created_at timestamptz not null default now(),
  processed boolean not null default false
);
create index if not exists visitor_unprocessed on visitor_activity (created_at) where not processed;

create table if not exists identification_results (
  visitor_activity_id int primary key references visitor_activity(id),
  run_id text not null,
  match_type text not null,
  contact_id text,
  account_id text,
  company_domain text,
  is_competitor boolean not null,
  is_bot boolean not null,
  do_not_contact boolean not null,
  identified_at timestamptz not null
);

create table if not exists scoring_results (
  visitor_activity_id int primary key references visitor_activity(id),
  run_id text not null,
  contact_id text,
  account_id text,
  icp_score double precision not null,
  breakdown jsonb not null,
  context jsonb not null,
  scored_at timestamptz not null,
  routing_decision text not null,
  routing_reason text not null,
  assigned_to text,
  routed_at timestamptz,
  speed_to_lead_minutes double precision
);
create index if not exists scoring_routing on scoring_results (routing_decision, icp_score desc);

create table if not exists suppression_results (
  visitor_activity_id int primary key references visitor_activity(id),
  run_id text not null,
  status text not null,
  reason text not null,
  checked_at timestamptz not null
);

create table if not exists consent_results (
  visitor_activity_id int primary key references visitor_activity(id),
  run_id text not null,
  consent_status text not null,
  outcome text not null,
  reason text not null,
  checked_at timestamptz not null
);

create table if not exists operator_run_log (
  id serial primary key,
  run_id text not null,
  operator_name text not null,
  run_at timestamptz not null,
  fetched_count int not null,
  processed_count int not null,
  match_count int not null,
  failure_count int not null default 0,
  records_processed int not null,
  avg_score double precision,
  max_score double precision
);

create table if not exists notification_log (
  id serial primary key,
  run_id text,
  channel text not null,
  ok boolean not null,
  detail text not null,
  sent_at timestamptz not null default now()
);

create table if not exists policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  natural_language text not null,
  summary text,
  policy_type text not null,
  dsl jsonb not null,
  refined_instruction text,
  ai_instruction text,
  entity_name text,
  applies_to text not null default 'route',
  action_on_match text not null,
  is_active boolean not null default true,
  priority int not null default 50,
  tags jsonb not null default '[]',
  execution_count int not null default 0,
  last_executed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists policy_evaluations (
  id serial primary key,
  policy_id uuid not null references policies(id) on delete cascade,
  policy_name text not null,
  run_id text,
  visitor_activity_id int,
  operator_source text not null,
  context jsonb not null,
  decision text not null,
  reason text not null,
  evaluated_at timestamptz not null default now()
);

create table if not exists workbench_decisions (
  id serial primary key,
  visitor_activity_id int not null references visitor_activity(id),
  contact_id text,
  account_id text,
  previous_routing text not null,
  action text not null,
  new_routing text not null,
  notes text,
  decided_at timestamptz not null default now()
);

create table if not exists role_permissions (
  role_id text primary key,
  permissions jsonb not null
);

create table if not exists app_settings (
  id int primary key check (id = 1),
  value jsonb not null
);
`

/** Child tables first, so a reset can truncate in one statement. */
export const ALL_TABLES = [
  'workbench_decisions', 'policy_evaluations', 'policies', 'notification_log', 'operator_run_log',
  'consent_results', 'suppression_results', 'scoring_results', 'identification_results',
  'visitor_activity', 'icp_rules', 'sdr_roster', 'consent_register', 'enrichment_data',
  'contact', 'account', 'role_permissions', 'app_settings',
]
