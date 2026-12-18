-- Fall week: scores also carry what the teacher view counts (bugs seen and
-- busted, "What's wrong?" answers, line questions), by student code only.
alter table public.scores add column if not exists student_code text;
alter table public.scores add column if not exists class_points integer not null default 0 check (class_points >= 0);
alter table public.scores add column if not exists stats jsonb;
alter table public.scores add column if not exists done boolean not null default false;
