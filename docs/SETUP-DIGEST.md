# Weekly email digest — setup

Every Sunday evening, each signed-in student who has not turned it off gets an email:
cards reviewed, streak, how much they remembered, cards due, tests in the next 2 weeks,
and one encouraging line in their own language.

1. **Resend:** create an account, verify a sending domain, and create an API key.
2. **Secrets:**
   ```bash
   supabase secrets set RESEND_API_KEY=re_xxx DIGEST_FROM="Recall <hello@yourdomain.com>" DIGEST_SECRET=<long random string>
   ```
3. **Deploy:** `supabase db push`, then `supabase functions deploy digest --no-verify-jwt`
4. **Schedule** (SQL editor; enable the `pg_cron` and `pg_net` extensions first). Sunday 17:00 UTC = 6 PM Lagos:
   ```sql
   select cron.schedule('weekly-digest', '0 17 * * 0', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/digest',
       headers := jsonb_build_object('x-digest-secret', '<same DIGEST_SECRET>', 'Content-Type', 'application/json'),
       timeout_milliseconds := 120000
     )
   $$);
   ```
5. **Test once by hand:**
   `curl -X POST https://<project-ref>.supabase.co/functions/v1/digest -H "x-digest-secret: <secret>"`
   Running it twice in one week sends nothing new (`digest_log`).

Students who have not opened the app for 14 days are skipped. The numbers come from the
phone (review history is not synced) and are uploaded to `study_stats` on every sync.

The email layout is in English; the encouraging line is written in the student's chosen language.
With many students, the function loops one by one; past a few hundred users, split it into batches.
