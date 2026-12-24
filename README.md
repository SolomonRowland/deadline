# Deadline

Set a big total and a date, such as 100,000 push-ups by Dec 31, 2027. Deadline works out what today needs
and keeps every week, month and the final total honest as life happens.

Live at https://deadline.roveloper.com. Setup steps for hosting and accounts are in [docs/SETUP.md](docs/SETUP.md).

## What it does

- **Sub-deadlines:** any mix of every N days, weekly, every 2 weeks, monthly, quarterly, half-year and yearly,
  plus your own dated checkpoints with their own totals.
- **Daily log:** add as you go, or fix any past day from the calendar.
- **Days off:** single days, a range, or weekdays that are always off. A day off's share moves to the other
  days before the same checkpoint, so each period still adds up.
- **Catch-up:** spread a shortfall over the rest of the period, or put it all on the next day.
- **Notifications:** morning number, evening nudge only when short, Sunday recap, sub-deadline heads-ups, team pings,
  one-time reminders from the calendar, and what's left today on the app icon. Push comes from two Supabase Edge Functions.
- **Accounts and sharing (optional, Supabase):** sync across phones, invite people to one deadline or to the
  whole account, and see everyone on a Team board.
- **Offline first:** changes wait in an outbox and sync later. With no Supabase project it runs on one phone,
  with backup and restore as a file.
- **Goals tab:** each goal has its own page with a 30-day chart, sub-deadlines, the week ahead and days off.
- **Settings (gear, top right):** notifications, three looks (Black, Graphite, White), account, backup and a Help Center.

## How the numbers work (`js/engine.js`)

1. **Pace line.** The total is spread evenly over every scheduled day (weekdays that are always off are
   skipped). A checkpoint with its own total bends the line to pass through it.
2. **Checkpoints.** Each sub-deadline end date has a running total read from the pace line. Single days off
   do not change it.
3. **Today's target.** What is still needed for the nearest checkpoint that isn't covered yet, divided by the
   active days left before it, rounded up. In "add it all to my next day" mode it is the shortfall against
   the pace line plus today's share of the current period.
4. **Ahead or behind.** The total as of last night compared with the pace line as of last night.

## Files

| File | What it holds |
| --- | --- |
| `index.html` | The page shell, background smoke and laser lines |
| `css/styles.css` | All styles, in numbered sections, with the three looks as variables at the top |
| `js/engine.js` | The plan math. No screen code, so it runs in tests and on the server |
| `js/notify.js` | What each notification says and when it's due. Shared with the server |
| `js/store.js` | Saved data, on-screen state, formatting helpers, who can do what |
| `js/views.js` | Today, Calendar, Plan, the deadline form and the slide-up sheets |
| `js/settings.js` | The Settings list and its pages |
| `js/help.js` | Help Center guides |
| `js/reminders.js` | Notification settings, calendar files, the app icon badge and backups |
| `js/cloud.js` | Accounts, syncing and invites |
| `js/app.js` | Draws the current screen, handles taps, starts the app |
| `js/config.js` | Supabase project URL and publishable key (blank means this phone only) |
| `supabase/schema.sql` | Tables and access rules. Safe to run more than once |
| `supabase/functions/` | `notify` (every 15 minutes, team alerts included) and `team-ping` (retired, answers older app versions). Built from `js/` by `tools/build_functions.py` |
| `supabase/push-schedule.sql` | Runs `notify` every 15 minutes |
| `sw.js` | Offline cache. Bump `VERSION` whenever a file changes |
| `tools/build_preview.py` | Builds a single-file preview with no account features |
| `img/`, `fonts/` | The still smoke image and the bundled Chakra Petch font |

## Run and test

No build step. Serve the folder and open it:

```
python3 -m http.server 8765
```

```
npm test            # plan math
npm run test:app    # every screen at phone size, in all three looks (server must be running)
npm run test:share  # two phones sharing a deadline against a fake Supabase (server must be running)
npm run test:db     # database access rules (needs a local Postgres with a scratch database)
npm run test:fn     # both server functions in Deno, with a fake Supabase and push service
```
