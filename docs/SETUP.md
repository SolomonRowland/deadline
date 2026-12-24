# Setting up Deadline

About 15 minutes, all in a browser. Steps 1 and 2 put the app online. Steps 3 to 6 turn on accounts and sharing.

## 1. Make the repo public

GitHub Pages hosts free sites from public repos only.

1. Open https://github.com/SolomonRowland/deadline/settings
2. Scroll to **Danger Zone**, tap **Change visibility**, pick **Public** and confirm.

Nothing private is in the repo. The Supabase key that goes in it later is the public "publishable" key, and the database rules protect the data.

## 2. Turn on GitHub Pages

1. Open https://github.com/SolomonRowland/deadline/settings/pages
2. Under **Build and deployment**, set Source to **Deploy from a branch**.
3. Pick branch **main** and folder **/ (root)**, then tap **Save**.
4. Wait a minute or two. The app is then at **https://deadline.roveloper.com/**

At this point it already works on one phone, with no account.

## 3. Create the Supabase project

1. Go to https://supabase.com/dashboard and sign in (the same account as Tend is fine).
2. Tap **New project**.
3. Name it `deadline`, set a strong database password (save it in your password manager) and pick the region closest to you (for example East US).
4. Tap **Create new project** and wait about 2 minutes while it sets up.

## 4. Create the database

1. In the project, open **SQL Editor** in the left menu and tap **New query**.
2. Open https://github.com/SolomonRowland/deadline/blob/main/supabase/schema.sql, tap the **Copy raw file** button, and paste it all into the editor.
3. Tap **Run**. It should say "Success. No rows returned." It's safe to run again later.

## 5. Point sign-in emails at the app

1. Open **Authentication > URL Configuration**.
2. Set **Site URL** to `https://deadline.roveloper.com/`
3. Under **Redirect URLs**, add `https://deadline.roveloper.com/**` and save.
4. Optional: under **Authentication > Sign In / Providers > Email**, turn off **Confirm email** if you want friends to start without confirming by email first. Leaving it on is safer.

The built-in email service sends only a few emails an hour. That's enough to start. Later you can connect a free Resend account under **Authentication > Emails > SMTP Settings**.

## 6. Connect the app to the project

1. Open **Project Settings > API Keys** (or **Connect** at the top of the dashboard).
2. Copy the **Project URL** (it looks like `https://abcd1234.supabase.co`) and the **Publishable key** (it starts with `sb_publishable_`). Don't use the secret key.
3. Send both to Claude in this thread and they'll be added for you. Or edit `js/config.js` in the repo yourself:

```js
window.DEADLINE_CLOUD = {
  url: 'https://abcd1234.supabase.co',
  key: 'sb_publishable_...',
  push: '...'   // already filled in; leave it
};
```

After that change is on `main`, Pages updates in a minute or two.

## 7. Turn on notifications (server side)

Daily and weekly notifications and team pings come from two small server functions in Supabase.
You'll need the private keys file Claude gave you (`push-keys.md` in this project's files). Don't put those keys in the repo.

**a. Add the secrets**
1. In Supabase, open **Edge Functions** in the left menu, then **Secrets**.
2. Add these four, one at a time, copying the values from `push-keys.md`: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`. Tap **Save**.

**b. Deploy the two functions**
1. Open **Edge Functions > Functions** and tap **Deploy a new function**, then **Via Editor**.
2. At the bottom left of the editor, set **Function name** to exactly `notify` before deploying. The name can't be changed afterwards (renaming later keeps the old address).
3. Open https://github.com/SolomonRowland/deadline/blob/main/supabase/functions/notify/index.ts, tap **Copy raw file**, and replace everything in the editor with it.
4. Tap **Deploy function**.
5. On the function's **Details** page, turn **off** "Verify JWT with legacy secret" (also called Enforce JWT verification) and save. The schedule uses its own secret instead.
6. Repeat steps 1 to 5 for a function named exactly `team-ping`, using `supabase/functions/team-ping/index.ts`. Turn its JWT setting **off** too: it checks the signed-in user itself, and newer Supabase projects sign sessions with keys the legacy check doesn't accept.

**c. Start the schedule**
1. Open **SQL Editor > New query**.
2. Paste the filled-in schedule from `push-keys.md` (or `supabase/push-schedule.sql` with your project ref and cron secret put in).
3. Tap **Run**. Deadline now checks every 15 minutes for notifications that are due.

**d. On your phone**
1. Open Deadline from the Home Screen icon (iPhone notifications only work from there).
2. Tap the gear, then **Notifications**, then **Turn on notifications**, and allow them.
3. Pick your times. The morning one arrives at the next set time.

## 8. Install it on your phone

1. Open https://deadline.roveloper.com in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen and create your account. Any deadlines you made on that phone before signing in move into your account.

## Sharing, once it's set up

- **Invite someone to one goal:** open it on the Goals tab, then People and sharing. **Invite to do it with me** means they log their own numbers toward the same goal and you each see each other on the Team board. **Invite to watch** means they see everyone's progress but don't log.
- **Invite someone to your account:** the same page, under "Your whole account". They can see all your deadlines, including ones you make later, and can tap **Join in** on any of them to do it too.
- Invite links work once and last 14 days. Send them by text.
- On the Team board, tap anyone to see their calendar and plan. Tap **Back to mine** to return.
- Each person has their own days off, so your rest days never change a friend's targets.

## Upgrading to version 2.5 (goal types and extra numbers)

The app works without this, but new goal types and extra numbers only sync between devices after it.

1. In Supabase, open **SQL Editor**, paste the whole of `supabase/upgrade-2.5.sql` and press **Run**. It is safe to run more than once.
2. Open **Edge Functions**, open `notify`, replace its code with `supabase/functions/notify/index.ts` and deploy. Do the same for `team-ping`. This stops daily nudges for "Count the big ones" goals.

## Upgrading to 2.7 (Delete my account)

Run `supabase/upgrade-2.7.sql` once in the Supabase SQL Editor. It adds one function, `delete_account()`, which removes
the signed-in person's login; every table cascades from `auth.users`, so their goals, logs, invites and phones go with it.
Until it has been run, the Delete my account button says it isn't switched on yet and deletes nothing.

## Releasing a new version

Bump `APP_VERSION` in `js/settings.js`, the `version` in `version.json` (a test checks they match), `VERSION` in `sw.js`,
and add an entry at the top of `WHATS_NEW` in `js/settings.js`. Open phones compare `version.json` with their own
version and show a red dot on the gear when the server is newer. Help Center pictures are regenerated with
`node tools/help_shots.js && python3 tools/help_shots.py`.

## Upgrading to 2.41 (one team alert per workout)

Open **Edge Functions**, replace the code of `notify` and then `team-ping` with the files in `supabase/functions/`, and deploy both.
Team alerts now come from `notify`, grouped per workout. `team-ping` no longer sends anything.
