# -*- coding: utf-8 -*-
from kit import *

# ---------------- 3. family chat ----------------
bub_other = lambda name,txt,time: f'''
<div style="align-self:flex-start;max-width:270px">
  <div style="font-size:11px;color:var(--ink3);margin:0 6px 4px">{name}</div>
  <div style="background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:18px 18px 18px 6px;padding:10px 13px">
    <div style="font-size:13.5px;line-height:1.5">{txt}</div>
    <div style="font-size:10px;color:var(--ink3);text-align:left;margin-top:4px">{time}</div></div></div>'''

bub_mine = lambda txt,time: f'''
<div style="align-self:flex-end;max-width:270px">
  <div style="background:rgba(55,203,173,.15);border:1px solid rgba(55,203,173,.2);border-radius:18px 18px 6px 18px;padding:10px 13px">
    <div style="font-size:13.5px;line-height:1.5">{txt}</div>
    <div style="font-size:10px;color:#79C9B8;text-align:left;margin-top:4px">{time} ✓✓</div></div></div>'''

voice = '''
<div style="align-self:flex-start;max-width:270px">
  <div style="font-size:11px;color:var(--ink3);margin:0 6px 4px">سلمى</div>
  <div style="background:rgba(255,255,255,.06);border:1px solid var(--line);border-radius:18px 18px 18px 6px;padding:11px 13px;display:flex;align-items:center;gap:11px">
    <div style="width:32px;height:32px;border-radius:50%;background:var(--teal);color:#03201A;display:grid;place-items:center;flex:0 0 auto">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13l11-6.5Z"/></svg></div>
    <div style="display:flex;align-items:center;gap:2.5px;height:26px">
      <i style="width:2.5px;height:8px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:14px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:20px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:11px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:22px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:16px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:9px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:18px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:12px;background:#8FB7AE;border-radius:2px;display:block"></i>
      <i style="width:2.5px;height:6px;background:#8FB7AE;border-radius:2px;display:block"></i>
    </div>
    <div style="font-size:11px;color:var(--ink3);margin-right:auto">٠:١٢</div></div></div>'''

okcard = '''
<div style="align-self:center;display:flex;align-items:center;gap:9px;background:rgba(55,203,173,.12);
 border:1px solid rgba(55,203,173,.22);border-radius:999px;padding:8px 15px;margin:2px 0">
 <div style="width:20px;height:20px;border-radius:50%;background:var(--teal);color:#03201A;display:grid;place-items:center">
   <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3"><path d="M5 12.5l4.5 4.5L19 7"/></svg></div>
 <div style="font-size:12.5px;color:#9BEBD8;font-weight:500">مريم قالت «أنا بخير» · ٨:٤٠ص</div></div>'''

photo = '''
<div style="align-self:flex-start;max-width:200px">
  <div style="font-size:11px;color:var(--ink3);margin:0 6px 4px">مريم</div>
  <div style="border-radius:16px;overflow:hidden;border:1px solid var(--line);height:120px;
   background:linear-gradient(135deg,#1D3A33,#2C4A3F 55%,#3E5A46);display:grid;place-items:center;color:#9FC7BC">
   ''' + ic('img',30) + '''
  </div>
  <div style="font-size:10px;color:var(--ink3);margin:4px 6px 0">صورة من الكاميرا · ٨:٤٦ص</div></div>'''

chat = f'''
<div class="appbar" style="padding-top:4px">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="av sm" style="border-radius:50%">ع</div>
  <div class="grow"><div class="h2" style="font-size:15.5px">العيلة</div>
    <div class="sub" style="font-size:11.5px;margin-top:1px">٤ أعضاء · ٣ متصلين</div></div>
  <div class="iconbtn">{ic('phone',18)}</div>
</div>
<div class="body" style="gap:12px;padding-bottom:0">
  <div style="flex:1;display:flex;flex-direction:column;gap:11px;justify-content:flex-end;padding-top:10px">
    <div style="align-self:center;font-size:10.5px;color:var(--ink3);background:rgba(255,255,255,.05);padding:4px 13px;border-radius:999px">أمس</div>
    {bub_other('سلمى','وصلت النادي، هرجع الساعة ٦','٧:١٠م')}
    {bub_mine('تمام يا حبيبتي، خدي بالك من نفسك','٧:١٢م')}
    <div style="align-self:center;font-size:10.5px;color:var(--ink3);background:rgba(255,255,255,.05);padding:4px 13px;border-radius:999px">النهاردة</div>
    {bub_other('يوسف','صباح الخير يا ماما','٨:٠٢ص')}
    {bub_mine('صباح النور يا حبيبي، خد بالك من نفسك في المدرسة','٨:٠٤ص')}
    {okcard}
    {voice}
    {bub_mine('سلمى، ابعتيلي عنوان النادي بالظبط','٨:٥٥ص')}
    {photo}
  </div>
  <div style="display:flex;align-items:center;gap:9px;padding:10px 0 18px">
    <div class="iconbtn" style="width:42px;height:42px">{ic('plus',18)}</div>
    <div style="flex:1;height:44px;border-radius:15px;background:rgba(255,255,255,.05);border:1px solid var(--line);
      display:flex;align-items:center;padding:0 15px;color:var(--ink3);font-size:13px">اكتب رسالة…</div>
    <div class="iconbtn" style="width:42px;height:42px;background:rgba(55,203,173,.14);border-color:rgba(55,203,173,.22);color:#7FE3CE">{ic('mic',19)}</div>
  </div>
</div>
'''
write('03-chat', page(chat, '', title='العيلة'))

# ---------------- 4. alerts ----------------
def alert(tone, icon, title, sub, time, action=None, done=False):
    col = {'red':('#F0897F','rgba(228,91,80,.14)'), 'amber':('#F0BC6E','rgba(230,169,78,.14)'),
           'teal':('#7FE3CE','rgba(55,203,173,.13)'), 'gray':('#93A5A0','rgba(255,255,255,.06)')}[tone]
    act = f'<div class="btn ghost sm" style="height:31px;padding:0 12px;font-size:11.5px">{action}</div>' if action else ''
    op = '.55' if done else '1'
    return f'''<div style="display:flex;gap:12px;align-items:flex-start;padding:11px 0;border-bottom:1px solid var(--line);opacity:{op}">
  <div style="width:36px;height:36px;border-radius:12px;background:{col[1]};color:{col[0]};display:grid;place-items:center;flex:0 0 auto">{ic(icon,18)}</div>
  <div class="grow"><div style="font-size:13.5px;font-weight:700;line-height:1.35">{title}</div>
    <div style="font-size:11.5px;color:var(--ink3);margin-top:3px;line-height:1.45">{sub}</div></div>
  <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:0 0 auto">
    <div style="font-size:10.5px;color:var(--ink3)">{time}</div>{act}</div></div>'''

alerts = f'''
<div class="appbar">
  <div class="grow"><div class="h1" style="font-size:24px">التنبيهات</div>
    <div class="sub">٣ محتاجين ردك</div></div>
  <div class="iconbtn">{ic('check',18)}</div>
</div>
<div class="body" style="gap:12px">
  <div style="display:flex;gap:8px">
    <span class="chip teal" style="height:30px;padding:0 14px">الكل</span>
    <span class="chip" style="height:30px;padding:0 14px">مهم</span>
    <span class="chip" style="height:30px;padding:0 14px">تم</span>
  </div>
  <div style="overflow:hidden">
    <div class="sec-title" style="margin-bottom:8px">النهاردة</div>
    {alert('red','alert','مريم قالت إنها مش بخير','٩:١٢ص · من تطبيقها · محتاجة تطمن عليها','٩:١٢ص','اتصل')}
    {alert('amber','gps','سلمى قفلت الـ GPS','٦:٤٠م · الموقع اتوقف عند النادي','٦:٤٠م','افتح')}
    {alert('amber','lock','يوسف فتح تطبيق مقفول','٥:٢٠م · تيك توك · التطبيق اتقفل تاني','٥:٢٠م')}
    {alert('teal','plus','مريم نزّلت تطبيق جديد','٤:١٢م · «Roblox» · محتاج موافقتك','٤:١٢م','راجع')}
    {alert('amber','zone','يوسف خرج من نطاق المدرسة','٣:٣٠م · كان في شارع التحرير','٣:٣٠م')}
    {alert('gray','bat','بطارية سلمى ١٥٪','٢:١٠م · آخر موقع: النادي','٢:١٠م',None,True)}
    <div class="sec-title" style="margin:14px 0 4px">أمس</div>
    {alert('gray','moon','وقت النوم بدأ عند يوسف','٩:٣٠م · القفل اتشغّل تلقائياً','٩:٣٠م',None,True)}
    {alert('red','lock','يوسف حاول يحذف التطبيق','٨:٥٠م · محتاج يتأكد منك قبل الحذف','٨:٥٠م','اقفل')}
    {alert('teal','screen','مريم وافقت على مشاركة الشاشة','٧:١٠م · ٤ دقايق · اتقفلت','٧:١٠م',None,True)}
  </div>
</div>
'''
write('04-alerts', page(alerts, nav('bell'), title='التنبيهات'))
