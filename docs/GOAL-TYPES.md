# Goal types and extra numbers (version 2.5)

Deadline started with one kind of goal: a big total reached a little each day. Version 2.5 adds two more
kinds and lets any goal track up to two more numbers. This page says what each kind is, why it exists,
and where it lives in the code.

## Why three kinds

Most goal apps offer some mix of four trackers: a target value by a date, a daily habit, a running
average, and a project made of milestones. Training apps add a fifth: a plan that builds week by week
toward one event, with lighter weeks and a taper. Deadline is for big, hard, countable goals, so it
takes the three that fit and skips the daily-chore habit tracker on purpose.

| Kind | Stored as | For | What the app asks each day |
| --- | --- | --- | --- |
| Add it up | `kind: 'total'` | 100,000 push-ups, 1,000 miles, 50 books | A daily number that adjusts as you go |
| Train for the day | `kind: 'event'` | A marathon, a century ride, a big climb | This week's amount, shared over the days you train |
| Count the big ones | `kind: 'count'` | 14 summits, 12 races, 6 personal records | Nothing. It says when the next one is due |

## How each kind works

**Add it up** is unchanged. See the notes at the top of `js/engine.js`.

**Train for the day** takes what you do in a week now (`train.from`) and your biggest week (`train.peak`).
`E.trainingWeeks(goal)` builds the weeks: a straight climb to the peak, every fourth week 20% lighter
(`train.cutback`), then 0 to 3 easier weeks before the day (`train.taper`, automatic by default: 2 weeks
for plans of 12 weeks or more, 1 week for 6 or more). `E.applyTraining(goal)` then writes the plan into
the goal as ordinary data: the total, a weekly cadence, and one checkpoint per week with its running
total (`custom` entries marked `auto: true`). Because the plan is plain checkpoints, the pace line, daily
targets, notifications and the server all follow the ramp with no special case. The app cannot know
whether the day itself happened, so the report asks. "Yes, I did it" sets `goal.completed` (and an
optional `goal.result`, such as a finish time), which turns the final report into a certificate.

**Count the big ones** has no daily target (`plan.loose`). `E.summary` adds `nextDue`, the first day the
pace line reaches one more than is done, and `overdue`. Days with nothing logged are never "missed".
Each one logged can carry a name, kept in `goal.more[day].note`.

**Extra numbers** (`goal.extras`, up to two) are logged next to the main amount and kept per day in
`goal.more[day]` under the ids `a` and `b`. Each is summed, averaged, or its best taken in the report.

## Where things live

| Piece | File |
| --- | --- |
| Plan math, training weeks, count goals | `js/engine.js` |
| Notification wording per kind | `js/notify.js` |
| Report numbers, the six tiles per kind, the goal ring | `js/report.js` |
| Kind picker, forms, Today, calendar, report page | `js/views.js` |
| Saving, logging with extras, "I did it" | `js/app.js` |
| Account sync | `js/cloud.js` |
| Certificate and record PDFs | `js/pdf.js` |

## The database

Two columns were added (`supabase/upgrade-2.5.sql`, also in `supabase/schema.sql`):

- `deadlines.settings` holds `{ kind, train, extras, completed, result }`.
- `logs.extra` holds that person's extras and name for the day.

The app checks once per visit whether the columns exist. Until the upgrade has been run, nothing new is
sent, and the kind, extras and names are kept on the phone (`deadline.keep` in local storage) so a sync
cannot drop them. The first visit after the upgrade sends them up. The server functions read
`settings.kind` so that count goals get no daily nudge; redeploy both after the upgrade
(`python3 tools/build_functions.py` rebuilds them).

## The certificate

The layout did not change. What it shows depends on the kind (`DeadlineReport.tiles`):

- Add it up: days hit, days missed, days off, longest streak, best day, daily average.
- Train for the day: weeks hit, biggest week, longest day, days trained, days off, weekly average. The
  headline is the result when one was entered.
- Count the big ones: days out, best month, biggest day, average gap, first and last (with their names).

The ring is the goal itself (`report.ring`): 100% when it was finished. Good and bad days are plain
numbers under it.

## Ideas not built yet

- A long-session target inside each training week (the long run), with a per-weekday pattern.
- A fourth kind, "Show up every day": a fixed minimum per day where the score is days kept, not a total.
- A result field with a goal to beat (finish under 4 hours).
