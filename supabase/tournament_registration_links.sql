-- Additive migration applied to the Mattabel project. Existing tournaments keep NULL.
alter table public.tournaments add column if not exists registration_url text;
alter table public.tournaments add constraint tournaments_registration_url_check check (registration_url is null or (char_length(registration_url) <= 2048 and (registration_url ~ '^https://forms[.]gle/[A-Za-z0-9_-]+/?([?#].*)?$' or registration_url ~ '^https://docs[.]google[.]com/forms/(u/[0-9]+/)?d/(e/)?[A-Za-z0-9_-]+/viewform/?([?#].*)?$')));
comment on column public.tournaments.registration_url is 'Optional public Google Forms registration link for the tournament.';
