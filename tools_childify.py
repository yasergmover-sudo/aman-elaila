"""Child build only: make sure nothing on the child's phone names or points to the parent side.

Runs on a copy of the web assets at build time. If any forbidden word survives, the build fails,
so a leak can never ship by accident.
"""
import os, re, sys, glob

root = sys.argv[1]
www = os.path.join(root, 'www')

REPL = [
    ('اتصل بولي أمرك', 'اطلب مساعدة من الشخص المسؤول'),
    ('كلّم ولي أمرك', 'اطلب مساعدة'),
    ('ولي أمرك', 'الشخص المسؤول'),
    ('ولي الأمر', 'الشخص المسؤول'),
    ('ولي أمر', 'الشخص المسؤول'),
    ('ماما', 'الشخص المسؤول'),
    ('بابا', 'الشخص المسؤول'),
    ('طمنّي', 'التطبيق'),
]

# parent-only screens are not shipped to a child phone at all
PARENT_ONLY = ['01-home.html', '02-child.html', '04-alerts.html', '05-control.html', '06-zones.html',
               '07-screentime.html', '08-weekly.html', '09-settings.html', '12-history.html',
               '16-gallery.html']
for name in PARENT_ONLY:
    pth = os.path.join(www, name)
    if os.path.exists(pth):
        os.remove(pth)

files = glob.glob(os.path.join(www, '*.html')) + [os.path.join(www, 'app.js')]
for f in files:
    s = open(f, encoding='utf-8').read()
    orig = s
    for a, b in REPL:
        s = s.replace(a, b)
    # the child's bottom bar leads only to child pages, with child words
    s = s.replace('<div class="lbl">الخريطة</div>', '<div class="lbl">الرئيسية</div>')
    s = s.replace('<div class="lbl">التنبيهات</div>', '<div class="lbl">موافقاتي</div>')
    s = s.replace('<div class="lbl">الإعدادات</div>', '<div class="lbl">الصلاحيات</div>')
    if s != orig:
        open(f, 'w', encoding='utf-8').write(s)

# the pairing code box never exists on a child phone
p = os.path.join(www, '14-family.html')
s = open(p, encoding='utf-8').read()
s = re.sub(r'<div id="fam-code-box".*?</div>\s*</div>', '', s, flags=re.S)
# creating a family is a parent action: the child's screen only joins
s = re.sub(r'<div[^>]*data-fam-create[^>]*>.*?</div>', '', s, flags=re.S)
s = re.sub(r'<div style="font-size:12\.5px;font-weight:700;margin-bottom:8px">(ولي الأمر|الشخص المسؤول): اعمل عيلة</div>.*?(?=<div style="font-size:12\.5px;font-weight:700;margin-bottom:8px">)',
           '', s, flags=re.S)
s = s.replace('لو انت الشخص المسؤول اعمل عيلة جديدة وادّي الكود لموبايل الطفل. لو انت الطفل اكتب الكود اللي وصلك.',
              'اكتب الكود اللي وصلك من الشخص المسؤول.')
s = s.replace('لو انت ولي الأمر اعمل عيلة جديدة وادّي الكود لموبايل الطفل. لو انت الطفل اكتب الكود اللي وصلك.',
              'اكتب الكود اللي وصلك من الشخص المسؤول.')
s = s.replace('الكود هو الطريقة الوحيدة اللي بيها موبايل تاني يدخل عيلتك. من غير الكود محدش بيشوف حاجة.',
              'الكود هو الطريقة الوحيدة اللي بيها الموبايل ده يتوصل. من غير الكود محدش بيشوف حاجة.')
open(p, 'w', encoding='utf-8').write(s)

# the child's family screen never renders a code, not even after a successful join
p = os.path.join(www, 'app.js')
s = open(p, encoding='utf-8').read()
old = s[s.index('  function famShow('):s.index('  window.amanEvent = function')]
s = s.replace(old, '''  function famShow(title, line, code) {
    var t = document.getElementById('fam-status-title');
    var l = document.getElementById('fam-status-line');
    if (t) t.textContent = title;
    if (l) l.textContent = line;
  }

''')
# child tabs: every nav tap lands on a child page
s = s.replace("var TABS = { map: '01-home.html', chat: '03-chat.html', bell: '04-alerts.html', set: '09-settings.html' };",
              "var TABS = { map: '10-child-home.html', chat: '03-chat.html', bell: '11-consent.html', set: '13-setup.html' };")
open(p, 'w', encoding='utf-8').write(s)

# a back arrow on a child screen goes to the child's home, never to a parent screen
for f in glob.glob(os.path.join(www, '*.html')):
    s0 = open(f, encoding='utf-8').read()
    s1 = s0.replace('data-go="09-settings.html"', 'data-go="10-child-home.html"')
    if s1 != s0:
        open(f, 'w', encoding='utf-8').write(s1)

bad = ['ماما', 'بابا', 'ولي أمر', 'ولي الأمر', 'fam-code', '01-home.html', '04-alerts.html', '05-control.html',
       '09-settings.html', '07-screentime.html', '12-history.html', '16-gallery.html']
leaks = []
for f in glob.glob(os.path.join(www, '*.html')) + [os.path.join(www, 'app.js')]:
    s = open(f, encoding='utf-8').read()
    for w in bad:
        if w in s:
            leaks.append('%s:%s' % (os.path.basename(f), w))
if leaks:
    print('CHILD LEAK: ' + ', '.join(leaks))
    sys.exit(1)
print('childify ok')
