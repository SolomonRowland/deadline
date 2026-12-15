# Deadline

Set a big goal and a deadline (e.g. 100,000 push-ups by Dec 31, 2027). Deadline works out what you owe
today, this week, this month and so on, and keeps those numbers honest as life happens.

- **Sub-deadlines:** any mix of every N days, weekly, every 2 weeks, monthly, quarterly, half-year, yearly,
  plus your own dated checkpoints with their own totals.
- **Daily log:** add sets as you go (+10, +25, typed amounts), or edit any past day from the calendar.
- **Days off:** take single days or a range off, or mark weekdays you never train. A day off's share moves to the
  other days before the same checkpoint, so the week/month still adds up.
- **Catch-up:** short days and big days both count. Choose to spread a shortfall over the rest of the period
  or put it all on the next day.
- **Reminders:** export repeating reminders to your phone's calendar; in-app notifications while the app is open.
- **Private and offline:** data lives on the device (localStorage). Backup/restore as a JSON file.

## The math (js/engine.js)

Each checkpoint has a cumulative target: by default the goal split evenly over scheduled days
(standing days off excluded), or the total you typed. One-off rest days don't change a checkpoint's target.

Today's target = (checkpoint total - everything logged before today) / active days left through that checkpoint,
using the nearest checkpoint that still owes something. "Catch up tomorrow" mode instead uses the baseline curve
(each period spread over its active days) minus what you've done.

## Run

Static files, no build. Serve the folder (`python3 -m http.server`) and open it. Tests: `node --test tests/*.test.js`.
Install on a phone: open the hosted URL in Safari, Share, Add to Home Screen.
