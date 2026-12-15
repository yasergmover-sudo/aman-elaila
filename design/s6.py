# -*- coding: utf-8 -*-
from kit import *

# ---------------- 11. child consent log ----------------
def entry(icon, title, sub, state, tone='teal', action=True):
    col = {'teal':('#7FE3CE','rgba(55,203,173,.13)'), 'amber':('#F0BC6E','rgba(230,169,78,.13)'),
           'gray':('#93A5A0','rgba(255,255,255,.06)')}[tone]
    act = '<div class="btn ghost sm" style="height:28px;padding:0 11px;font-size:11px;color:#C9D6D2">إلغاء</div>' if action else ''
    return f'''<div style="display:flex;gap:11px;align-items:flex-start;padding:12px 0;border-bottom:1px solid var(--line)">
  <div style="width:34px;height:34px;border-radius:11px;background:{col[1]};color:{col[0]};display:grid;place-items:center;flex:0 0 auto">{ic(icon,17)}</div>
  <div class="grow"><div style="font-size:13px;font-weight:700">{title}</div>
    <div style="font-size:11px;color:var(--ink3);margin-top:3px;line-height:1.45">{sub}</div></div>
  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:7px;flex:0 0 auto">
    <div style="font-size:10px;color:{col[0]}">{state}</div>{act}</div></div>'''

consent = f'''
<div class="appbar">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="grow"><div class="h2">الموافقات بتاعتك</div>
    <div class="sub" style="font-size:11.5px;margin-top:1px">إنت وافقت على إيه، وامتى</div></div>
  <div class="iconbtn">{ic('doc',18)}</div>
</div>
<div class="body" style="gap:12px">
  <div class="card tight" style="background:rgba(55,203,173,.055);border-color:rgba(55,203,173,.16);font-size:11.5px;color:#A9CFC6;line-height:1.55">
    كل حاجة ماما بتشوفها في تطبيقك مكتوبة هنا. تقدر تلغي أي حاجة في أي وقت، وهي هتعرف إنها اتقفلت.
  </div>
  <div class="card tight" style="overflow:hidden">
    <div class="sec-title" style="margin:0 0 2px;font-size:11.5px">شغال دلوقتي</div>
    {entry('pin','مشاركة الموقع','وافقت ١٢ ديسمبر ٨:٠٤م','شغال')}
    {entry('bell','قراءة الإشعارات','وافقت ١٢ ديسمبر ٨:٠٦م','شغال')}
    {entry('img','معرض الصور','وافقت ١٤ ديسمبر ٩:٠٥م','شغال')}
    {entry('mic','الرسائل الصوتية','وافقت ١٢ ديسمبر ٨:١٠م','شغال')}
  </div>
  <div class="card tight" style="overflow:hidden">
    <div class="sec-title" style="margin:0 0 2px;font-size:11.5px">مرة واحدة</div>
    {entry('screen','مشاهدة الشاشة','١٤ ديسمبر ٥:٢٠م · ٤ دقايق','خلصت','gray',False)}
    {entry('cam','الكاميرا القدامية','١٣ ديسمبر ٧:١٠م · صورة واحدة','خلصت','gray',False)}
  </div>
  <div class="card tight">
    <div style="font-size:12.5px;font-weight:700;margin-bottom:4px">أذونات الموبايل نفسه</div>
    <div class="row" style="padding:8px 0"><div style="width:26px;height:26px;border-radius:9px;background:rgba(55,203,173,.13);color:#7FE3CE;display:grid;place-items:center">{ic('gps',13)}</div>
      <div class="grow" style="font-size:12px">صلاحية الموقع</div><div style="font-size:10.5px;color:#7FE3CE">مسموح دايماً</div></div>
    <div class="row" style="padding:8px 0;border-bottom:0"><div style="width:26px;height:26px;border-radius:9px;background:rgba(55,203,173,.13);color:#7FE3CE;display:grid;place-items:center">{ic('bell',13)}</div>
      <div class="grow" style="font-size:12px">قراءة الإشعارات</div><div style="font-size:10.5px;color:#7FE3CE">مسموح</div></div>
  </div>
  <div style="font-size:11px;color:var(--ink3);text-align:center;line-height:1.6">لو ألغيت حاجة، ماما هتشوف إنها مقفولة — مش إنك رافض.</div>
</div>
'''
write('11-consent', page(consent, '', title='الموافقات'))

# ---------------- 12. location history ----------------
route = ('<path d="M120 250 C 150 210 130 170 168 140 S 250 120 268 84" stroke="rgba(55,203,173,.8)" '
         'stroke-width="3.2" fill="none" stroke-linecap="round" stroke-dasharray="1 0"/>'
         '<circle cx="120" cy="250" r="4" fill="#37CBAD"/><circle cx="268" cy="84" r="4" fill="#37CBAD"/>')
pins = pin(30,84,'ب','','البيت ٦:١٠م') + pin(67,28,'م','b','المدرسة ٨:٠٥ص')
hm = mapbox(pins=pins, route=route, h=230)

def tl(time, place, note, last=False):
    b = '' if last else '<div style="position:absolute;top:22px;bottom:-4px;right:6.5px;width:1px;background:var(--line2)"></div>'
    return f'''<div style="display:flex;gap:12px;position:relative;padding:9px 0">
  {b}<div style="width:14px;height:14px;border-radius:50%;background:rgba(55,203,173,.18);border:2px solid var(--teal);flex:0 0 auto;margin-top:3px"></div>
  <div class="grow"><div style="font-size:13px;font-weight:700">{place}</div>
    <div style="font-size:11px;color:var(--ink3);margin-top:2px">{note}</div></div>
  <div style="font-size:11px;color:var(--ink2)">{time}</div></div>'''

hist = f'''
<div class="appbar">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="grow"><div class="h2">سجل المواقع</div><div class="sub" style="font-size:11.5px;margin-top:1px">يوسف · النهاردة</div></div>
  <div class="iconbtn">{ic('doc',18)}</div>
</div>
<div class="body" style="gap:12px">
  <div style="display:flex;gap:7px">
    <span class="chip teal" style="height:30px;padding:0 14px">النهاردة</span>
    <span class="chip" style="height:30px;padding:0 14px">أمس</span>
    <span class="chip" style="height:30px;padding:0 14px">السبت</span>
    <span class="chip" style="height:30px;padding:0 14px">اختار يوم</span>
  </div>
  {hm}
  <div class="card tight" style="display:flex;justify-content:space-between;text-align:center">
    <div class="stat"><div class="v" style="font-size:16px">٦.٨ كم</div><div class="k">المسافة</div></div>
    <div class="stat"><div class="v" style="font-size:16px">٤</div><div class="k">أماكن</div></div>
    <div class="stat"><div class="v" style="font-size:16px">٧:٢٠ص</div><div class="k">أول حركة</div></div>
    <div class="stat"><div class="v" style="font-size:16px">١١س</div><div class="k">بره البيت</div></div>
  </div>
  <div class="card tight" style="overflow:hidden">
    {tl('٧:٢٠ص','البيت','خرج من النطاق الآمن')}
    {tl('٨:٠٥ص','المدرسة','دخل النطاق · ٦ ساعات')}
    {tl('٣:٣٠م','شارع التحرير','خرج من نطاق المدرسة')}
    {tl('٤:٣٠م','النادي','ساعة و٤٠ دقيقة')}
    {tl('٦:١٠م','البيت','رجع النطاق الآمن',True)}
  </div>
  <div class="card tight">
    <div style="font-size:12.5px;font-weight:700;margin-bottom:4px">التنقلات</div>
    <div class="row" style="padding:8px 0"><div class="grow" style="font-size:12px">البيت ← المدرسة</div><div style="font-size:11px;color:var(--ink2)">١٢ دقيقة</div></div>
    <div class="row" style="padding:8px 0"><div class="grow" style="font-size:12px">المدرسة ← النادي</div><div style="font-size:11px;color:var(--ink2)">٢٥ دقيقة</div></div>
    <div class="row" style="padding:8px 0;border-bottom:0"><div class="grow" style="font-size:12px">النادي ← البيت</div><div style="font-size:11px;color:var(--ink2)">١٨ دقيقة</div></div>
  </div>
</div>
'''
write('12-history', page(hist, '', title='سجل المواقع'))
