# -*- coding: utf-8 -*-
from kit import *

# ---------------- 9. parent settings ----------------
def setting(icon, title, sub='', right='', tone='#9FD9CC'):
    r = right if right else f'<div class="chev">{ic("chev",16)}</div>'
    s = f'<div class="d" style="font-size:11px">{sub}</div>' if sub else ''
    return f'''<div class="row" style="padding:8.5px 0">
  <div style="width:32px;height:32px;border-radius:11px;background:rgba(255,255,255,.05);color:{tone};display:grid;place-items:center;flex:0 0 auto">{ic(icon,16)}</div>
  <div class="grow"><div class="t" style="font-size:13.5px">{title}</div>{s}</div>{r}</div>'''

settings = f'''
<div class="appbar">
  <div class="grow"><div class="h1" style="font-size:24px">الإعدادات</div><div class="sub">أمان العيلة · نسخة ١.٠</div></div>
  <div class="iconbtn">{ic('bell',18)}<span class="badge" style="background:var(--teal);color:#03201A;font-size:9px">1</span></div>
</div>
<div class="body" style="gap:12px">
  <div class="card tight" style="display:flex;align-items:center;gap:12px">
    <div style="width:42px;height:42px;border-radius:50%;background:#fff;display:grid;place-items:center;font-weight:800;color:#4285F4;font-size:19px">G</div>
    <div class="grow"><div style="font-size:13.5px;font-weight:700">yasser.emad@gmail.com</div>
      <div style="font-size:11px;color:var(--ink3);margin-top:2px">الدخول بحساب جوجل</div></div>
    <div class="chip teal" style="height:24px;font-size:10.5px"><span class="dot"></span>متصل</div>
  </div>
  <div class="card tight" style="overflow:hidden">
    {setting('people','الأطفال','٣ أطفال · كود لكل طفل')}
    {setting('shield','لوحة التحكم','مفتاح لكل خاصية، لكل طفل')}
    {setting('zone','النطاقات الآمنة','٣ نطاقات')}
    {setting('moon','وقت النوم','٩:٣٠م – ٧:٠٠ص')}
    {setting('chart','حدود وقت الشاشة','٣ ساعات يومياً')}
    {setting('bell','التنبيهات','كل التنبيهات شغالة')}
    {setting('doc','سجل الموافقات','شوف الطفل وافق على إيه وامتى')}
    {setting('people','إضافة ولي أمر تاني','بكود دعوة · صلاحيات كاملة')}
  </div>
  <div class="card tight" style="overflow:hidden">
    {setting('share','شارك التطبيق','ابعت اللينك لحد من العيلة')}
    {setting('lock','الخصوصية والبيانات','بنسجل آخر ٣٠ يوم وبس')}
    {setting('chart','التحديثات','نسخة جديدة متاحة', '<div class="chip teal" style="height:24px;font-size:10.5px">حدّث</div>')}
  </div>
</div>
'''
write('09-settings', page(settings, nav('set'), title='الإعدادات'))

# ---------------- 10. child home ----------------
child = f'''
<div class="appbar" style="padding-top:10px">
  <div class="av lg">ي</div>
  <div class="grow"><div class="h1" style="font-size:23px">إزيك يا يوسف</div>
    <div class="sub">متصل · البطارية ٨٢٪ · الموقع شغال</div></div>
  <div class="iconbtn">{ic('chat',18)}</div>
</div>
<div class="body" style="gap:14px;padding-top:6px">
  <div style="display:flex;gap:10px">
    <div style="flex:1;height:74px;border-radius:20px;background:var(--teal);color:#03201A;display:flex;align-items:center;justify-content:center;gap:9px;font-size:17px;font-weight:800;box-shadow:0 10px 26px rgba(55,203,173,.2)">
      {ic('check',20)} أنا بخير</div>
    <div style="flex:1;height:74px;border-radius:20px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;gap:9px;font-size:15px;font-weight:700;color:#E7D3D0">
      {ic('alert',19)} مش بخير</div>
  </div>
  <div style="display:flex;flex-direction:column;align-items:center;gap:12px;padding:6px 0 2px">
    <div style="width:144px;height:144px;border-radius:50%;display:grid;place-items:center;
      background:radial-gradient(circle at 50% 35%,#F06A5E,#C33A31 70%);
      box-shadow:0 18px 46px rgba(228,91,80,.32),0 0 0 12px rgba(228,91,80,.07),0 0 0 26px rgba(228,91,80,.03)">
      <div style="text-align:center;color:#fff"><div style="font-size:31px;font-weight:800;letter-spacing:1px">SOS</div>
        <div style="font-size:11px;opacity:.85;margin-top:-2px">اضغط مطوّل</div></div></div>
    <div style="font-size:11.5px;color:var(--ink3)">بيبعت موقعك ومكالمة لماما على طول</div>
  </div>
  <div class="card tight" style="border-color:rgba(55,203,173,.2);background:rgba(55,203,173,.055)">
    <div style="display:flex;align-items:center;gap:9px">
      <div style="color:#7FE3CE">{ic('screen',18)}</div>
      <div style="font-size:12.5px;font-weight:700">ماما عايزة تشوف شاشتك</div>
      <div style="font-size:10.5px;color:var(--ink3);margin-right:auto">١:٥٩</div></div>
    <div style="font-size:11px;color:var(--ink2);margin:7px 0 11px;line-height:1.5">هتشوف الشاشة لحد ما تدوس «وقف». الموافقة بتتسجل في سجلك.</div>
    <div style="display:flex;gap:8px">
      <div class="btn primary" style="flex:1;height:42px;font-size:13.5px">موافق</div>
      <div class="btn ghost" style="flex:1;height:42px;font-size:13.5px">مش دلوقتي</div></div>
  </div>
  <div style="display:flex;gap:9px">
    <div class="card tight" style="flex:1;text-align:center;padding:11px 6px">
      <div style="color:#7FE3CE;display:flex;justify-content:center">{ic('pin',17)}</div>
      <div style="font-size:10.5px;color:var(--ink2);margin-top:5px">الموقع شغال</div></div>
    <div class="card tight" style="flex:1;text-align:center;padding:11px 6px">
      <div style="color:#7FE3CE;display:flex;justify-content:center">{ic('moon',17)}</div>
      <div style="font-size:10.5px;color:var(--ink2);margin-top:5px">وقت النوم ٩:٣٠</div></div>
    <div class="card tight" style="flex:1;text-align:center;padding:11px 6px">
      <div style="color:#7FE3CE;display:flex;justify-content:center">{ic('doc',17)}</div>
      <div style="font-size:10.5px;color:var(--ink2);margin-top:5px">الموافقات</div></div>
  </div>
  <div class="card tight" style="display:flex;gap:11px;align-items:flex-start">
    <div class="av sm b">م</div>
    <div class="grow"><div style="font-size:11px;color:var(--ink3)">ماما · ٨:٠٤ص</div>
      <div style="font-size:12.5px;margin-top:3px;line-height:1.5">خد بالك من نفسك في المدرسة، وكلمني لما توصل</div></div>
    <div class="chev">{ic('chev',16)}</div>
  </div>

  <div class="card tight">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
      <div style="font-size:12.5px;font-weight:700">أذونات محتاجة منك</div>
      <span class="chip amber" style="height:22px;font-size:10px">٢</span></div>
    <div class="row" style="padding:9px 0">
      <div style="width:28px;height:28px;border-radius:9px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('chart',14)}</div>
      <div class="grow"><div style="font-size:12px">استخدام التطبيقات</div><div style="font-size:10.5px;color:var(--ink3)">عشان وقت الشاشة يتحسب</div></div>
      <div class="btn ghost sm" style="height:27px;padding:0 10px;font-size:10.5px">اسمح</div></div>
    <div class="row" style="padding:9px 0;border-bottom:0">
      <div style="width:28px;height:28px;border-radius:9px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('bell',14)}</div>
      <div class="grow"><div style="font-size:12px">قراءة الإشعارات</div><div style="font-size:10.5px;color:var(--ink3)">ماما بتقراها لك بصوت</div></div>
      <div class="btn ghost sm" style="height:27px;padding:0 10px;font-size:10.5px">اسمح</div></div>
  </div>
</div>
'''
write('10-child-home', page(child, '', title='تطبيق الطفل'))
