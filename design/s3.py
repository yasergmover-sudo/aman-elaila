# -*- coding: utf-8 -*-
from kit import *

# ---------------- 5. control panel ----------------
def sw(on=True): return '<div class="sw on"></div>' if on else '<div class="sw"></div>'

def opt(icon, title, sub, on=True, tint='#9FD9CC'):
    return f'''<div class="row">
  <div style="width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.05);color:{tint};display:grid;place-items:center;flex:0 0 auto">{ic(icon,17)}</div>
  <div class="grow"><div class="t" style="font-size:13.5px">{title}</div><div class="d" style="font-size:11px">{sub}</div></div>
  {sw(on)}</div>'''

panel = f'''
<div class="appbar">
  <div class="grow"><div class="h1" style="font-size:24px">التحكم</div>
    <div class="sub">كل مفتاح لوحده، لكل طفل لوحده</div></div>
  <div class="iconbtn">{ic('shield',18)}</div>
</div>
<div class="body" style="gap:11px">
  <div style="display:flex;gap:7px">
    <span class="chip teal" style="height:30px;padding:0 13px"><span class="dot"></span>يوسف</span>
    <span class="chip" style="height:30px;padding:0 13px">مريم</span>
    <span class="chip" style="height:30px;padding:0 13px">سلمى</span>
    <span class="chip" style="height:30px;padding:0 13px">الكل</span>
  </div>
  <div class="card tight" style="display:flex;gap:11px;align-items:center;background:rgba(55,203,173,.06);border-color:rgba(55,203,173,.16)">
    <div style="color:#7FE3CE">{ic('shield',20)}</div>
    <div style="font-size:11.5px;color:#A9CFC6;line-height:1.5">أي مفتاح تقفله بيوقف عند يوسف فوراً، وهو شايف في تطبيقه إيه اللي شغال وإيه اللي مقفول.</div>
  </div>
  <div class="card tight" style="overflow:hidden">
    <div class="sec-title" style="margin:0 0 2px;font-size:11.5px">الموقع والتتبع</div>
    {opt('pin','الموقع المباشر','بيتبعت كل ٣٠ ثانية',True)}
    {opt('doc','سجل المواقع','بنحفظ آخر ٣٠ يوم',True)}
    {opt('zone','النطاقات الآمنة','تنبيه لما يخرج أو يرجع',True)}
    {opt('gps','تنبيه لو قفل الـ GPS','يوصل على طول',True)}
    {opt('wifi','تنبيه لو قفل النت','آخر ظهور بيظهر بدل الموقع',True)}
  </div>
  <div class="card tight" style="overflow:hidden">
    <div class="sec-title" style="margin:0 0 2px;font-size:11.5px">الحماية</div>
    {opt('chart','تقرير وقت الشاشة','تقرير يومي وأسبوعي',True)}
    {opt('moon','قفل وقت النوم','٩:٣٠م – ٧:٠٠ص',True)}
    {opt('lock','إيقاف أو حذف تطبيق','محتاج صلاحية مدير الجهاز',False,'#F0BC6E')}
    {opt('bell','قراءة الإشعارات','يوسف بيوافق من الإعدادات',False,'#F0BC6E')}
    {opt('img','معرض الصور','يوسف بيوافق على كل صورة',True)}
  </div>
</div>
<div class="scrollfade" style="bottom:0;height:90px"></div>
'''
write('05-control', page(panel, nav('set'), title='التحكم'))

# ---------------- 6. safe zones ----------------
zones = ('<circle cx="112" cy="90" r="52" fill="rgba(55,203,173,.07)" stroke="rgba(55,203,173,.45)" stroke-dasharray="5 5"/>'
         '<circle cx="292" cy="150" r="58" fill="rgba(108,147,216,.07)" stroke="rgba(108,147,216,.4)" stroke-dasharray="5 5"/>'
         '<circle cx="180" cy="245" r="46" fill="rgba(230,169,78,.06)" stroke="rgba(230,169,78,.38)" stroke-dasharray="5 5"/>')
pins = (pin(30,30,'🏠','','البيت') if False else pin(30,30,'ب','','البيت')
        + pin(73,50,'م','b','المدرسة') + pin(45,82,'ج','c','بيت جدو'))
zm = mapbox(pins=pins, zones=zones, h=300)

def zrow(name, meta, on=True, note=''):
    n = f'<div style="font-size:10.5px;color:var(--ink3);margin-top:3px">{note}</div>' if note else ''
    return f'''<div class="row">
  <div style="width:38px;height:38px;border-radius:13px;background:rgba(55,203,173,.1);color:#7FE3CE;display:grid;place-items:center;flex:0 0 auto">{ic('zone',18)}</div>
  <div class="grow"><div class="t" style="font-size:13.5px">{name}</div><div class="d" style="font-size:11px">{meta}</div>{n}</div>
  {sw(on)}</div>'''

zones_html = f'''
<div class="appbar">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="grow"><div class="h2">النطاقات الآمنة</div><div class="sub" style="font-size:11.5px;margin-top:1px">٣ نطاقات · تنبيه فوراً عند الخروج</div></div>
  <div class="iconbtn">{ic('plus',19)}</div>
</div>
<div class="body" style="gap:13px">
  {zm}
  <div class="card tight" style="overflow:hidden">
    {zrow('البيت','٢٠٠ متر · يوسف ومريم',True)}
    {zrow('المدرسة','٣٠٠ متر · يوسف',True,'خرج من النطاق ٣:٣٠م النهاردة')}
    {zrow('بيت جدو','٢٥٠ متر · الكل',False)}
  </div>
  <div class="card tight">
    <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">آخر حركة</div>
    <div class="row" style="padding:8px 0"><div class="av sm b" style="width:26px;height:26px;border-radius:9px;font-size:10px">م</div>
      <div class="grow" style="font-size:12px">مريم دخلت نطاق البيت</div><div style="font-size:10.5px;color:var(--ink3)">٦:١٠م</div></div>
    <div class="row" style="padding:8px 0;border-bottom:0"><div class="av sm" style="width:26px;height:26px;border-radius:9px;font-size:10px">ي</div>
      <div class="grow" style="font-size:12px">يوسف خرج من نطاق المدرسة</div><div style="font-size:10.5px;color:var(--ink3)">٣:٣٠م</div></div>
  </div>
  <div style="font-size:11.5px;color:var(--ink3);text-align:center;line-height:1.6">التنبيه بيوصل على طول لو الطفل خرج من النطاق أو رجع له.</div>
</div>
'''
write('06-zones', page(zones_html, '', title='النطاقات الآمنة'))
