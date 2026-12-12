-- Automatic publication also runs without an athlete visiting the site.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('mattabel-auto-publish-groups','* * * * *','select public.mattabel_auto_publish_groups(null,null)');
