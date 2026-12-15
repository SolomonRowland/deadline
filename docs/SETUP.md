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
  key: 'sb_publishable_...'
};
```

After that change is on `main`, Pages updates in a minute or two.

## 7. Install it on your phone

1. Open https://solomonrowland.github.io/deadline/ in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open it from the Home Screen and create your account. Any deadlines you made on that phone before signing in move into your account.

## Sharing, once it's set up

- **Invite someone to one deadline:** Settings, then People and sharing. **Invite to do it with me** means they log their own numbers toward the same goal and you each see each other on the Team board. **Invite to watch** means they see everyone's progress but don't log.
- **Invite someone to your account:** Settings, then People and sharing, under "Your whole account". They can see all your deadlines, including ones you make later, and can tap **Join in** on any of them to do it too.
- Invite links work once and last 14 days. Send them by text.
- On the Team board, tap anyone to see their calendar and plan. Tap **Back to mine** to return.
- Each person has their own days off, so your rest days never change a friend's targets.
