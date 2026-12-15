# -*- coding: utf-8 -*-
from kit import *

# ---------------- 1. parent home ----------------
zones = ('<circle cx="118" cy="192" r="44" fill="rgba(55,203,173,.06)" stroke="rgba(55,203,173,.32)" stroke-dasharray="4 4"/>')
pins = (pin(64,40,'ي','','يوسف · المدرسة') + pin(28,64,'م','b','مريم · البيت')
        + pin(82,78,'س','c','سلمى · 6:40م'))
m = mapbox(pins=pins, zones=zones, h=298)

home = f'''
<div class="appbar">
  <div class="av round" style="width:38px;height:38px;font-size:14px">ي</div>
  <div class="grow"><div class="h1" style="font-size:22px">العيلة دلوقتي</div>
    <div class="sub">٣ متصلين · سلمى آخر ظهور ٦:٤٠م</div></div>
  <div class="iconbtn">{ic('bell',19)}<span class="badge">3</span></div>
</div>
<div class="body">
  {m}
  <div class="card tight" style="border-color:rgba(228,91,80,.22);background:linear-gradient(180deg,rgba(228,91,80,.1),rgba(228,91,80,.03));display:flex;align-items:center;gap:12px">
    <div style="width:36px;height:36px;border-radius:12px;background:rgba(228,91,80,.16);color:#F0897F;display:grid;place-items:center">{ic('alert',19)}</div>
    <div class="grow"><div style="font-size:13.5px;font-weight:700">مريم قالت إنها مش بخير</div>
      <div style="font-size:11.5px;color:#C6A5A1;margin-top:2px">٩:١٢ ص · محتاجة تطمن عليها</div></div>
    <div class="btn danger sm" style="height:34px;padding:0 14px">اتصل</div>
  </div>
  <div class="sec-title">الأطفال</div>
  <div style="display:flex;gap:9px">
    <div class="card tight" style="flex:1;padding:11px 9px;text-align:center">
      <div class="av sm " style="margin:0 auto">ي</div>
      <div style="font-size:12.5px;font-weight:700;margin-top:8px">يوسف</div>
      <div style="font-size:10px;color:var(--ink3);margin-top:2px">٢.٤ كم</div>
      <div class="chip teal" style="height:19px;font-size:9px;padding:0 6px;margin-top:7px"><span class="dot"></span>متصل</div>
    </div>
    <div class="card tight" style="flex:1;padding:11px 9px;text-align:center">
      <div class="av sm b" style="margin:0 auto">م</div>
      <div style="font-size:12.5px;font-weight:700;margin-top:8px">مريم</div>
      <div style="font-size:10px;color:var(--ink3);margin-top:2px">٣٠٠ م</div>
      <div class="chip teal" style="height:19px;font-size:9px;padding:0 6px;margin-top:7px"><span class="dot"></span>متصل</div>
    </div>
    <div class="card tight" style="flex:1;padding:11px 9px;text-align:center">
      <div class="av sm c" style="margin:0 auto">س</div>
      <div style="font-size:12.5px;font-weight:700;margin-top:8px">سلمى</div>
      <div style="font-size:10px;color:var(--ink3);margin-top:2px">٥.١ كم</div>
      <div class="chip " style="height:19px;font-size:9px;padding:0 6px;margin-top:7px"><span class="dot"></span>٦:٤٠م</div>
    </div>
  </div>
  <div class="card tight" style="display:flex;align-items:center;gap:12px">
    <div style="width:36px;height:36px;border-radius:12px;background:rgba(255,255,255,.05);color:#9FD9CC;display:grid;place-items:center">{ic('moon',18)}</div>
    <div class="grow"><div style="font-size:13px;font-weight:700">وقت النوم بدأ عند يوسف</div>
      <div style="font-size:11px;color:var(--ink3);margin-top:2px">٩:٣٠م · القفل اشتغل تلقائياً</div></div>
    <div class="chip" style="height:23px;font-size:10.5px">تم</div>
  </div>
  <div class="card tight" style="display:flex;align-items:center;gap:12px">
    <div style="width:36px;height:36px;border-radius:12px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('gps',18)}</div>
    <div class="grow"><div style="font-size:13px;font-weight:700">سلمى قفلت الـ GPS</div>
      <div style="font-size:11px;color:var(--ink3);margin-top:2px">٦:٤٠م · آخر موقع: النادي</div></div>
    <div class="chev">{ic('chev',16)}</div>
  </div>
</div>
'''
write('01-home', page(home, nav('map'), title='العيلة دلوقتي'))

# ---------------- 2. child detail ----------------
route = ('<path d="M150 250 C 190 220 210 150 262 118" stroke="rgba(55,203,173,.85)" stroke-width="3.4" '
         'fill="none" stroke-dasharray="7 6" stroke-linecap="round"/>')
pins2 = pin(66,40,'ي','','يوسف') + pin(36,84,'أ','me','أنت')
m2 = mapbox(pins=pins2, route=route, h=196,
            label='<div class="chip teal" style="position:absolute;top:12px;right:12px;background:rgba(8,20,17,.86)">٢.٤ كم · ٧ دقايق بالعربية</div>')

acts = [('phone','اتصال'),('chat','رسالة'),('mic','صوت'),('cam','كاميرا'),('screen','الشاشة'),('img','الصور')]
acthtml = ''.join(f'''<div style="display:flex;flex-direction:column;align-items:center;gap:6px;width:52px">
<div style="width:46px;height:46px;border-radius:16px;background:rgba(255,255,255,.055);border:1px solid var(--line);display:grid;place-items:center;color:#D8E6E2">{ic(i,20)}</div>
<div style="font-size:10.5px;color:var(--ink2)">{l}</div></div>''' for i,l in acts)

cell = lambda v,k: f'<div class="stat"><div class="v">{v}</div><div class="k">{k}</div></div>'

detail = f'''
<div class="appbar">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="av">ي</div>
  <div class="grow"><div class="h2">يوسف</div><div class="sub" style="margin-top:1px">١٢ سنة · المدرسة</div></div>
  <div class="iconbtn">{ic('phone',18)}</div>
</div>
<div class="body">
  {m2}
  <div class="card tight" style="display:flex;justify-content:space-between;text-align:center">
    {cell('٨٢٪','البطارية')}<div style="width:1px;background:var(--line)"></div>
    {cell('٤G','الشبكة')}<div style="width:1px;background:var(--line)"></div>
    {cell('الآن','آخر ظهور')}<div style="width:1px;background:var(--line)"></div>
    {cell('داخل','النطاق الآمن')}
  </div>
  <div style="display:flex;justify-content:space-between">{acthtml}</div>
  <div class="card tight">
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div style="font-size:13.5px;font-weight:700">وقت الشاشة النهاردة</div>
      <div style="font-size:12px;color:var(--ink3)">٢س ١٥د / الحد ٣س</div></div>
    <div class="bar" style="margin-top:11px"><i style="width:75%"></i></div>
    <div style="display:flex;justify-content:space-between;margin-top:9px;font-size:11.5px;color:var(--ink3)">
      <span>أكتر تطبيق: يوتيوب ٤٨د</span><span>وقت النوم ٩:٣٠م</span></div>
  </div>
  <div class="card tight" style="display:flex;align-items:center;gap:12px">
    <div style="width:36px;height:36px;border-radius:12px;background:var(--teal-soft);color:#7FE3CE;display:grid;place-items:center">{ic('pin',19)}</div>
    <div class="grow"><div style="font-size:13.5px;font-weight:700">سجل المواقع</div>
      <div style="font-size:11.5px;color:var(--ink3);margin-top:2px">٤ أماكن النهاردة · ٦.٨ كم</div></div>
    <div class="chev">{ic('chev',16)}</div>
  </div>
  <div class="card tight">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px">
      <div style="font-size:13px;font-weight:700">آخر التنبيهات</div><div style="font-size:11px;color:var(--ink3)">النهاردة</div></div>
    <div class="row" style="padding:9px 0">
      <div style="width:28px;height:28px;border-radius:9px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('zone',14)}</div>
      <div class="grow" style="font-size:12px">خرج من نطاق المدرسة</div><div style="font-size:10.5px;color:var(--ink3)">٣:٣٠م</div></div>
    <div class="row" style="padding:9px 0;border-bottom:0">
      <div style="width:28px;height:28px;border-radius:9px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('lock',14)}</div>
      <div class="grow" style="font-size:12px">فتح تطبيق مقفول: تيك توك</div><div style="font-size:10.5px;color:var(--ink3)">٥:٢٠م</div></div>
  </div>
  <div class="card tight">
    <div style="font-size:13px;font-weight:700;margin-bottom:6px">الأذونات على جهاز يوسف</div>
    <div style="display:flex;flex-wrap:wrap;gap:7px">
      <span class="chip teal" style="height:25px;font-size:11px"><span class="dot"></span>الموقع</span>
      <span class="chip teal" style="height:25px;font-size:11px"><span class="dot"></span>الاستخدام</span>
      <span class="chip amber" style="height:25px;font-size:11px">الإشعارات مرفوض</span>
      <span class="chip" style="height:25px;font-size:11px">الكاميرا</span></div>
  </div>
</div>
'''
write('02-child', page(detail, '', title='يوسف'))
