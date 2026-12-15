// Help Center: short how-to guides, grouped. Plain data plus two small screens.
(function () {
  'use strict';
  var D = window.Deadline, esc = D.fmt.esc;

  // Each guide: id, title, a one-line summary, numbered steps, and optional notes underneath.
  var GROUPS = [
    { title: 'Getting started', guides: [
      { id: 'start', title: 'Set up your first deadline', summary: 'Name it, set the total and pick the dates.',
        steps: [
          'Tap the deadline name at the top of the screen, then New deadline.',
          'Give it a name, the total you want to reach and what you\'re counting, such as push-ups, pages or miles.',
          'Pick the start date and the deadline date.',
          'Tick any sub-deadlines you want, such as every week or every month.',
          'Tap Start. The Today tab now shows your number for today.'
        ],
        notes: ['Every field starts empty on purpose. Deadline never guesses a goal for you.',
          'You can change anything later from Settings, then Edit this deadline. Your logged days are kept.'] },
      { id: 'log', title: 'Log what you did', summary: 'Add as you go, or fix any day afterwards.',
        steps: [
          'On the Today tab, type a number and tap Add. It adds to what you\'ve already logged today.',
          'Use the +10, +25, +50 and +100 buttons for quick sets.',
          'Made a mistake? Tap Undo on the message that appears, or tap Edit today and type the right total.',
          'To fill in an earlier day, open the Calendar tab and tap that day.'
        ],
        notes: ['The ring shows what\'s left today. It turns into a tick when today is covered.'] },
      { id: 'install', title: 'Put Deadline on your home screen', summary: 'Opens full screen like any other app and works offline.',
        steps: [
          'iPhone: open Deadline in Safari, tap the Share button, then Add to Home Screen.',
          'Android: open Deadline in Chrome, tap the three dots, then Add to Home screen or Install app.',
          'Open it from the new icon from now on.'
        ] }
    ] },
    { title: 'How the numbers work', guides: [
      { id: 'math', title: 'How your daily target is worked out', summary: 'An even pace, adjusted for what you\'ve actually done.',
        steps: [
          'Deadline spreads your total evenly across every active day between the start and the deadline. That is your pace line.',
          'Each checkpoint, such as the end of a week, has a running total taken from that pace line.',
          'Today\'s target is what you still need for the nearest checkpoint, divided by the active days left before it.',
          'Log more than the target and the following days get lighter. Log less and they get heavier.',
          'Once the nearest checkpoint is covered, extra work counts toward the next one.'
        ],
        notes: ['Example: 2,500 in a week with two days off leaves five active days, so 500 a day.',
          'Targets are rounded up to a whole number so you never finish a hair short.'] },
      { id: 'subs', title: 'Sub-deadlines and checkpoints', summary: 'Smaller finish lines on the way to the big one.',
        steps: [
          'Open Settings, then Edit this deadline.',
          'Under Sub-deadlines, tick every few days, every week, two weeks, month, quarter, half-year or year. You can tick several.',
          'Under Your own checkpoints, add any date. Enter a total to reach by then if you want the plan to bend toward it, or leave the total empty for an even split.',
          'Tap Save. Each sub-deadline gets its own progress line on the Today tab. Tap a line to see its days.'
        ],
        notes: ['Weekly periods end the day before your "Weeks start on" day. Monthly, quarterly and yearly ones end on the last day of the calendar period.'] },
      { id: 'short', title: 'Falling short or getting ahead', summary: 'Nothing is lost. The rest of the plan absorbs it.',
        steps: [
          'Miss part of a day and the shortfall is shared across the remaining active days before the nearest checkpoint.',
          'Prefer to make it up at once? In Edit this deadline, choose "Add it all to my next day".',
          'Miss a whole checkpoint and what\'s owed rolls into the next period.',
          'Do extra and it comes off the days ahead.'
        ],
        notes: ['The Ahead or Behind tag on the Today tab compares your total as of last night with the pace line.'] },
      { id: 'rest', title: 'Days off and breaks', summary: 'Take a day or a whole trip off without breaking the plan.',
        steps: [
          'For today, tap Take today off on the Today tab.',
          'For another day, tap it on the Calendar tab, then Take this day off.',
          'For a stretch, open the Plan tab, choose From and To under Plan days off, and tap Take off.',
          'For weekdays you never work on it, tick them under Always off in Edit this deadline.'
        ],
        notes: ['A day off moves its share to the other days before the same checkpoint, so the weekly, monthly and final totals still add up.',
          'Days off don\'t break your streak. Anything you log on a day off still counts.'] }
    ] },
    { title: 'Reminders', guides: [
      { id: 'remind', title: 'Get reminded every day', summary: 'Calendar reminders ring even when the app is closed.',
        steps: [
          'Open Settings, then Reminders.',
          'Tap Add a time and set when you want a nudge. Add as many as you like.',
          'Tap Add to calendar and open the file. Your phone adds a repeating reminder that runs through the deadline date.',
          'Optional: tap Turn on app notifications to also see today\'s number while Deadline is open or was used recently.'
        ],
        notes: ['Changed your times? Delete the old Deadline events from your calendar, then add the new file.',
          'Calendar reminders skip your Always off weekdays.'] }
    ] },
    { title: 'Sharing', guides: [
      { id: 'share', title: 'Invite people to a deadline', summary: 'Do it together or let someone watch.',
        steps: [
          'Sign in from Settings, then Account.',
          'Open Settings, then People and sharing.',
          'Tap Invite to do it with me, or Invite to watch.',
          'Send the link. It works once and lasts 14 days.',
          'When they join, a Team board appears on the Today tab. Tap a name to see that person\'s days.'
        ],
        notes: ['Everyone on a shared deadline works toward the same total and dates, each with their own count and days off.',
          'Only the owner can change the deadline or remove people.'] },
      { id: 'account', title: 'Share your whole account', summary: 'Let someone see every deadline you own.',
        steps: [
          'Open Settings, then People and sharing.',
          'Under Your whole account, tap Invite to my account and send the link.',
          'They can see all your deadlines, including new ones, and can join any of them.'
        ],
        notes: ['Remove someone from the same page at any time.'] }
    ] },
    { title: 'Your data', guides: [
      { id: 'backup', title: 'Back up or move to a new phone', summary: 'Keep a copy of everything you\'ve logged.',
        steps: [
          'Signed in: your deadlines are saved in your account. Sign in on the new phone and they appear.',
          'Not signed in: open Settings, then Backup, and tap Save backup. Keep the file somewhere safe.',
          'On the new phone, open Settings, then Backup, tap Restore backup and choose the file.'
        ],
        notes: ['Without an account, everything lives on this phone only. Clearing your browser\'s data clears it, so save a backup now and then.'] },
      { id: 'trouble', title: 'Something looks wrong', summary: 'Quick fixes for the common ones.',
        steps: [
          'Target looks too high: check the Plan tab for days off, and the Calendar tab for missed days being made up.',
          'Wrong number on a past day: tap that day on the Calendar tab and save the right total.',
          'Not syncing: check your connection, then tap Sync now under Settings, then Account. Changes made offline are kept and sent later.',
          'Not seeing the newest version: close Deadline completely and open it again.'
        ] }
    ] }
  ];

  function find(id) {
    for (var i = 0; i < GROUPS.length; i++) for (var j = 0; j < GROUPS[i].guides.length; j++) if (GROUPS[i].guides[j].id === id) return GROUPS[i].guides[j];
    return null;
  }
  // The list of guides.
  function list() {
    return GROUPS.map(function (group) {
      return '<h2 class="group">' + esc(group.title) + '</h2><section class="rows">' + group.guides.map(function (guide) {
        return '<button class="set-row" data-act="guide" data-id="' + guide.id + '"><span class="set-text"><b>' + esc(guide.title) + '</b>' +
          '<span>' + esc(guide.summary) + '</span></span>' + D.views.icon('chevron') + '</button>';
      }).join('') + '</section>';
    }).join('');
  }
  // One guide.
  function guide(id) {
    var g = find(id);
    if (!g) return list();
    return '<section class="card guide"><h2>' + esc(g.title) + '</h2><p class="muted">' + esc(g.summary) + '</p><ol>' +
      g.steps.map(function (step) { return '<li>' + esc(step) + '</li>'; }).join('') + '</ol>' +
      (g.notes || []).map(function (note) { return '<p class="note">' + esc(note) + '</p>'; }).join('') + '</section>';
  }

  D.help = { GROUPS: GROUPS, find: find, list: list, guide: guide };
})();
