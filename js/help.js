// Help Center: short how-to guides, grouped. Plain data plus two small screens.
(function () {
  'use strict';
  var D = window.Deadline, esc = D.fmt.esc;

  // Each guide: id, title, a one-line summary, numbered steps, and optional notes underneath.
  var GROUPS = [
    { title: 'Getting started', guides: [
      { id: 'start', img: 'start', alt: 'The New goal form with name, unit and total filled in', title: 'Set up a goal', summary: 'Name it, set the total and pick the dates.',
        steps: [
          'Open the Goals tab and tap Add Goal at the top right.',
          'Give it a name, the total you want to reach and the unit you\'re counting, such as push-ups, pages or miles.',
          'Pick the start date and the deadline date.',
          'Tick any sub-deadlines you want, such as every week or every month.',
          'Tap Start at the bottom. The Today tab now shows your number for today.'
        ],
        notes: ['Every field starts empty on purpose. Deadline never guesses a goal for you.',
          'To change it later, open the goal on the Goals tab and tap Edit at the top right. Your logged days are kept.'] },
      { id: 'kinds', img: 'kinds', alt: 'The three kinds of goal to pick from', title: 'The three kinds of goal', summary: 'Add it up, train for a day, or count the big ones.',
        steps: [
          'Add it up: a big number built a little every day, like 100,000 push-ups or 1,000 miles. You get a number for each day, and it adjusts as you go.',
          'Train for the day: one big day at the end, like a marathon. Enter what you do in a week now and your biggest week. The weeks climb, every fourth week is lighter, and the last weeks ease off.',
          'Count the big ones: a handful of big wins, like 14 summits or 12 races. There is no daily number and no missed days. The app tells you when the next one is due, and you can name each one.',
          'Any goal can also track up to two more numbers, like minutes or elevation. Add them under Also track when you set up or edit the goal.'
        ],
        notes: ['The kind is chosen when a goal is created and stays with it.', 'On a training goal, open the report on the big day and tap Yes, I did it to turn it into a certificate.'] },
      { id: 'log', img: 'log', alt: 'The Today tab with the ring, the Add box and quick buttons', title: 'Log what you did', summary: 'Add as you go, or fix any day afterwards.',
        steps: [
          'On the Today tab, type a number and tap Add. It adds to what you\'ve already logged today.',
          'Use the quick buttons for common sets. Change them from the goal\'s page, under Quick-add buttons.',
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
      { id: 'subs', img: 'subs', alt: 'Sub-deadline cards for this week, this month and the full goal', title: 'Sub-deadlines and checkpoints', summary: 'Smaller finish lines on the way to the big one.',
        steps: [
          'Open the goal on the Goals tab and tap Edit.',
          'Under Sub-deadlines, tick every few days, every week, two weeks, month, quarter, half-year or year. You can tick several.',
          'Under Your own checkpoints, add any date. Enter a total to reach by then if you want the plan to bend toward it, or leave the total empty for an even split.',
          'Tap Save at the bottom. Each sub-deadline gets its own progress line on the Today tab. Tap a line to see its days.'
        ],
        notes: ['Weekly periods end the day before your "Weeks start on" day. Monthly, quarterly and yearly ones end on the last day of the calendar period.'] },
      { id: 'short', img: 'calendar', alt: 'The Calendar tab with hit, partial and missed days', title: 'Falling short or getting ahead', summary: 'Nothing is lost. The rest of the plan absorbs it.',
        steps: [
          'Miss part of a day and the shortfall is shared across the remaining active days before the nearest checkpoint.',
          'Prefer to make it up at once? Edit the goal and choose "Add it all to my next day".',
          'Miss a whole checkpoint and what\'s owed rolls into the next period.',
          'Do extra and it comes off the days ahead.'
        ],
        notes: ['The Ahead or Behind tag on the Today tab compares your total as of last night with the pace line.'] },
      { id: 'rest', img: 'rest', alt: 'A day opened from the Calendar with Take this day off', title: 'Days off and breaks', summary: 'Take a day or a whole trip off without breaking the plan.',
        steps: [
          'For today, tap Take today off on the Today tab.',
          'For another day, tap it on the Calendar tab, then Take this day off.',
          'For a stretch, open the goal on the Goals tab, choose From and To under Plan days off, and tap Take off.',
          'For weekdays you never work on it, edit the goal and tick them under Always off.'
        ],
        notes: ['A day off moves its share to the other days before the same checkpoint, so the weekly, monthly and final totals still add up.',
          'Days off don\'t break your streak. Anything you log on a day off still counts.'] }
    ] },
    { title: 'Notifications and reminders', guides: [
      { id: 'remind', img: 'remind', alt: 'The Notifications page in Settings', title: 'Get daily and weekly notifications', summary: 'Morning number, evening nudge, Sunday recap.',
        steps: [
          'Tap the gear at the top right, then Notifications.',
          'Tap Turn on notifications. On iPhone, add Deadline to your Home Screen first and open it from there.',
          'Pick what you want: the morning number, the evening nudge, the weekly recap, sub-deadline heads-ups and team activity.',
          'Set the times. The weekly recap also lets you pick the day.'
        ],
        notes: ['The evening nudge only comes if today isn\'t covered yet, and nothing comes on days off.',
          'The number on the app icon is how many goals still need something today.',
          'Add to calendar puts your morning and evening times in your phone\'s calendar too, which works even without an account.'] },
      { id: 'once', img: 'once', alt: 'The Add reminder form', title: 'Add a one-time reminder', summary: 'Any date and time, with a note.',
        steps: [
          'Open the Calendar tab and tap Add reminder, or tap a day and then Add reminder.',
          'Pick the date and time and add a note if you like.',
          'Tap Save. The day shows a small bell, and the reminder is listed under the calendar.',
          'Tap Calendar next to a reminder to also put it in your phone\'s calendar.'
        ] }
    ] },
    { title: 'Sharing', guides: [
      { id: 'share', title: 'Invite people to a goal', summary: 'Do it together or let someone watch.',
        steps: [
          'Sign in: tap the gear at the top right, then Account.',
          'Open the goal on the Goals tab, then People and sharing.',
          'Tap Invite to do it with me, or Invite to watch.',
          'Send the link. It works once and lasts 14 days.',
          'When they join, a Team board appears on the Today tab. Tap a name to see that person\'s days.'
        ],
        notes: ['Everyone on a shared goal works toward the same total and dates, each with their own count and days off.',
          'Only the owner can change the goal or remove people.'] },
      { id: 'account', title: 'Share your whole account', summary: 'Let someone see every goal you own.',
        steps: [
          'Open any goal on the Goals tab, then People and sharing.',
          'Under Your whole account, tap Invite to my account and send the link.',
          'They can see all your goals, including new ones, and can join any of them.'
        ],
        notes: ['Remove someone from the same page at any time.'] }
    ] },
    { title: 'Your data', guides: [
      { id: 'backup', img: 'backup', alt: 'The Backup page in Settings', title: 'Back up or move to a new phone', summary: 'Keep a copy of everything you\'ve logged.',
        steps: [
          'Signed in: your goals are saved in your account. Sign in on the new phone and they appear.',
          'Not signed in: tap the gear, then Backup, and tap Save backup. Keep the file somewhere safe.',
          'On the new phone, tap the gear, then Backup, tap Restore backup and choose the file.'
        ],
        notes: ['Without an account, everything lives on this phone only. Clearing your browser\'s data clears it, so save a backup now and then.'] },
      { id: 'report', img: 'report', alt: 'A completion report', title: 'Your completion report and certificate', summary: 'A summary of the whole goal, with PDFs to keep.',
        steps: [
          'When you reach your total, or the deadline passes, a "See your completion report" row appears on Today and on the goal\'s page.',
          'The report shows how many days you hit, missed and took off, your longest streak, your best day and each month and week.',
          'Tap Download certificate for a one-page sideways certificate of completion, or Download full record for every day, week and month.'
        ],
        notes: ['On an iPhone the PDF opens in the share sheet. Choose Save to Files or Print from there.', 'The first PDF needs a connection. After that they work offline.'] },
      { id: 'trouble', title: 'Something looks wrong', summary: 'Quick fixes for the common ones.',
        steps: [
          'Target looks too high: check the goal\'s page for days off, and the Calendar tab for missed days being made up.',
          'Wrong number on a past day: tap that day on the Calendar tab and save the right total.',
          'Not syncing: check your connection, then tap the gear, Account, and Sync now. Changes made offline are kept and sent later.',
          'Not seeing the newest version: pull down from the top of any screen until it says Release to update.'
        ] },
      { id: 'update', img: 'update', alt: 'Settings with an Update ready row and a red dot on the gear', title: 'Get the newest version', summary: 'A red dot on the gear means an update is ready.',
        steps: [
          'When a new version is out, a red dot appears on the gear at the top right.',
          'Tap the gear, then tap Update ready at the top of Settings.',
          'Deadline reloads on the newest version and shows a short What\'s new list on the Today tab.'
        ],
        notes: ['You can also pull down from the top of any screen to update at any time.', 'The full What\'s new list is under Settings, then About.'] },
      { id: 'delete', title: 'Delete your account', summary: 'Remove your account and everything in it for good.',
        steps: [
          'Tap the gear at the top right, then Account.',
          'Scroll to the bottom and tap Delete my account.',
          'Type DELETE and tap Delete forever.'
        ],
        notes: ['This deletes every goal you own and everything you logged, on every phone. Goals you own disappear for the people you shared them with too.',
          'It can\'t be undone. Save a certificate or full record of any goal you want to keep first.'] }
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
    // Pictures live in help/img and load only when a guide is opened.
    var shot = g.img && !D.reminders.framed ? '<figure class="guide-shot"><img src="help/img/' + g.img + '.webp" alt="' + esc(g.alt || '') + '" width="390" height="' + (g.h || 560) + '" loading="lazy" decoding="async" onerror="this.parentNode.hidden=true"></figure>' : '';
    return '<section class="card guide"><h2>' + esc(g.title) + '</h2><p class="muted">' + esc(g.summary) + '</p>' + shot + '<ol>' +
      g.steps.map(function (step) { return '<li>' + esc(step) + '</li>'; }).join('') + '</ol>' +
      (g.notes || []).map(function (note) { return '<p class="note">' + esc(note) + '</p>'; }).join('') + '</section>';
  }

  D.help = { GROUPS: GROUPS, find: find, list: list, guide: guide };
})();
