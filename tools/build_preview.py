# Builds a single-file, phone-only preview of the app (no Supabase) for sandboxed viewers.
# Usage: python3 tools/build_preview.py <repo dir> <output index.html>
import base64, re, sys
d = sys.argv[1].rstrip('/') + '/'
h = open(d + 'index.html').read()
read = lambda f: open(d + f).read()
ico = base64.b64encode(open(d + 'icons/favicon-32.png', 'rb').read()).decode()
h = h.replace('<link rel="stylesheet" href="css/styles.css">', '<style>\n' + read('css/styles.css') + '\n</style>')
for f in ['vendor/supabase.js', 'js/config.js']:
    h = h.replace('<script src="%s"></script>\n' % f, '')
for f in ['js/engine.js', 'js/notify.js', 'js/report.js', 'js/store.js', 'js/views.js', 'js/help.js', 'js/reminders.js', 'js/settings.js', 'js/cloud.js', 'js/pdf.js', 'js/app.js']:
    h = h.replace('<script src="%s"></script>' % f, '<script>\n' + read(f) + '\n</script>')
smoke = base64.b64encode(open(d + 'img/smoke.webp', 'rb').read()).decode()
h = h.replace('src="img/smoke.webp"', 'src="data:image/webp;base64,' + smoke + '"')
css_fonts = {w: base64.b64encode(open(d + 'fonts/chakra-petch-%d.woff2' % w, 'rb').read()).decode() for w in (500, 600, 700)}
for w, data in css_fonts.items():
    h = h.replace('url(../fonts/chakra-petch-%d.woff2)' % w, 'url(data:font/woff2;base64,' + data + ')')
h = re.sub(r'<link rel="preload"[^>]*>\n', '', h)
h = re.sub(r'<link rel="manifest"[^>]*>\n', '', h)
h = re.sub(r'<link rel="apple-touch-icon"[^>]*>\n', '', h)
h = h.replace('href="icons/favicon-32.png"', 'href="data:image/png;base64,' + ico + '"')
h = h.replace('<title>Deadline</title>', '<title>Deadline</title>\n<meta name="claude:search" content="Deadline is a goal tracker app: set a big total and a deadline, add weekly, monthly or quarterly sub-deadlines, and log what you do each day. Targets recalculate as you fall short, get ahead or take days off. Black app with faint smoke, glowing red laser lines and laser progress bars.">')
assert 'src="js/' not in h and 'src="vendor' not in h
open(sys.argv[2], 'w').write(h)
