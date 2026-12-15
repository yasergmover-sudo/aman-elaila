# -*- coding: utf-8 -*-
from kit import *
def sw(on=True): return '<div class="sw on"></div>' if on else '<div class="sw"></div>'

# ---------------- 7. screen time ----------------
def approw(ini, tint, name, time, chip=None, bar=0):
    ch = f'<span class="chip" style="height:22px;font-size:10px;padding:0 8px;background:rgba(255,255,255,.06)">{chip}</span>' if chip else ''
    return f'''<div class="row" style="padding:10px 0">
  <div style="width:38px;height:38px;border-radius:12px;background:{tint};color:#0A1412;display:grid;place-items:center;font-weight:700;font-size:15px;flex:0 0 auto">{ini}</div>
  <div class="grow"><div style="display:flex;justify-content:space-between;align-items:center">
      <div class="t" style="font-size:13px">{name}</div><div style="font-size:11.5px;color:var(--ink2)">{time}</div></div>
    <div class="bar" style="margin-top:7px;height:5px"><i style="width:{bar}%;background:rgba(55,203,173,.55)"></i></div></div>
  {ch}</div>'''

stime = f'''
<div class="appbar">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="grow"><div class="h2">وقت الشاشة</div><div class="sub" style="font-size:11.5px;margin-top:1px">يوسف · النهاردة</div></div>
  <div class="iconbtn">{ic('chart',18)}</div>
</div>
<div class="body" style="gap:12px">
  <div class="card">
    <div style="display:flex;align-items:flex-end;justify-content:space-between">
      <div><div style="font-size:34px;font-weight:800;letter-spacing:-1px">٢س ١٥د</div>
        <div style="font-size:11.5px;color:var(--ink3);margin-top:2px">من حد ٣ ساعات</div></div>
      <div class="chip teal" style="height:26px">فاضل ٤٥ دقيقة</div></div>
    <div class="bar" style="margin-top:14px;height:9px"><i style="width:75%"></i></div>
    <div style="display:flex;justify-content:space-between;margin-top:9px;font-size:11px;color:var(--ink3)">
      <span>١٢:٠٠ص</span><span>١٢:٠٠م</span><span>دلوقتي</span></div>
  </div>
  <div class="card tight">
    <div class="row" style="padding-top:2px">
      <div style="width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.05);color:#9FD9CC;display:grid;place-items:center">{ic('moon',17)}</div>
      <div class="grow"><div class="t" style="font-size:13.5px">قفل وقت النوم</div><div class="d" style="font-size:11px">٩:٣٠م – ٧:٠٠ص · قفل تلقائي</div></div>{sw()}
    </div>
    <div class="row" style="border-bottom:0;padding-bottom:2px">
      <div style="width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.05);color:#9FD9CC;display:grid;place-items:center">{ic('chart',17)}</div>
      <div class="grow"><div class="t" style="font-size:13.5px">الحد اليومي</div><div class="d" style="font-size:11px">بيتوقف لما يخلص</div></div>
      <div style="display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.05);border-radius:12px;padding:5px 10px">
        <span style="color:var(--ink3)">−</span><span style="font-size:13px;font-weight:700">٣ ساعات</span><span style="color:var(--teal)">+</span></div>
    </div>
  </div>
  <div class="card tight" style="display:flex;align-items:center;gap:12px">
    <div style="width:34px;height:34px;border-radius:11px;background:rgba(255,255,255,.05);color:#9FD9CC;display:grid;place-items:center">{ic('bell',17)}</div>
    <div class="grow"><div class="t" style="font-size:13px">تنبيه قبل ما الوقت يخلص</div><div class="d" style="font-size:11px">بعد ١٥ دقيقة من الحد</div></div><div class="sw on"></div>
  </div>
  <div class="sec-title">التطبيقات</div>
  <div class="card tight" style="overflow:hidden">
    {approw('▶','linear-gradient(160deg,#F28B82,#C4453C)','يوتيوب','٤٨ دقيقة','مفتوح',72)}
    {approw('☎','linear-gradient(160deg,#7DE3A8,#2E9E5F)','واتساب','٣٢ دقيقة','',48)}
    {approw('◆','linear-gradient(160deg,#9FB6F5,#4B62B8)','Roblox','٢٥ دقيقة','مقفول',38)}
    {approw('♪','linear-gradient(160deg,#8FE4E0,#1E9C97)','تيك توك','٠','محتاج موافقة',0)}
  </div>
</div>
'''
write('07-screentime', page(stime, '', title='وقت الشاشة'))

# ---------------- 8. weekly summary ----------------
days = [('س',58),('ح',72),('ن',40),('ث',86),('ر',64),('خ',30),('ج',95)]
bars = ''.join(f'''<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:7px">
  <div style="width:100%;height:{h}px;border-radius:7px 7px 3px 3px;background:linear-gradient(180deg,{'#3ED4B6' if h==95 else 'rgba(55,203,173,.35)'},rgba(55,203,173,.12))"></div>
  <div style="font-size:10px;color:var(--ink3)">{d}</div></div>''' for d,h in days)

stat = lambda v,k: f'<div style="flex:1"><div style="font-size:20px;font-weight:800;letter-spacing:-.5px">{v}</div><div style="font-size:10.5px;color:var(--ink3);margin-top:3px">{k}</div></div>'

week = f'''
<div class="appbar">
  <div class="iconbtn">{ic('back',19)}</div>
  <div class="grow"><div class="h2">ملخص الأسبوع</div><div class="sub" style="font-size:11.5px;margin-top:1px">٨ – ١٤ ديسمبر · يوسف</div></div>
  <div class="iconbtn">{ic('share',18)}</div>
</div>
<div class="body" style="gap:12px">
  <div class="card">
    <div style="display:flex;gap:6px">{stat('١٨س ٤٠د','وقت الشاشة')}{stat('٤٢ كم','المسافة')}{stat('٩','تنبيهات')}</div>
    <div class="sep" style="margin:14px 0"></div>
    <div style="font-size:11.5px;color:var(--ink2)">وقت الشاشة كل يوم</div>
    <div style="display:flex;gap:7px;align-items:flex-end;margin-top:12px;height:132px">{bars}</div>
    <div style="font-size:10.5px;color:var(--ink3);margin-top:9px">أطول يوم: الجمعة ٣س ١٠د · أقصر يوم: الخميس ساعة</div>
  </div>
  <div class="card tight">
    <div style="font-size:12.5px;font-weight:700;margin-bottom:4px">أكتر التطبيقات</div>
    <div class="row" style="padding:9px 0"><div style="width:26px;height:26px;border-radius:9px;background:linear-gradient(160deg,#F28B82,#C4453C);display:grid;place-items:center;font-size:11px;font-weight:700;color:#2A0A08">ي</div>
      <div class="grow" style="font-size:12.5px">يوتيوب</div><div style="font-size:11.5px;color:var(--ink2)">٦س ١٠د</div></div>
    <div class="row" style="padding:9px 0"><div style="width:26px;height:26px;border-radius:9px;background:linear-gradient(160deg,#9FB6F5,#4B62B8);display:grid;place-items:center;font-size:11px;font-weight:700;color:#0B1230">R</div>
      <div class="grow" style="font-size:12.5px">Roblox</div><div style="font-size:11.5px;color:var(--ink2)">٣س ٢٠د</div></div>
    <div class="row" style="padding:9px 0;border-bottom:0"><div style="width:26px;height:26px;border-radius:9px;background:linear-gradient(160deg,#7DE3A8,#2E9E5F);display:grid;place-items:center;font-size:11px;font-weight:700;color:#062315">و</div>
      <div class="grow" style="font-size:12.5px">واتساب</div><div style="font-size:11.5px;color:var(--ink2)">٢س ٥د</div></div>
  </div>
  <div class="card tight">
    <div style="font-size:12.5px;font-weight:700;margin-bottom:10px">أماكن اتزارها</div>
    <div style="display:flex;flex-wrap:wrap;gap:7px">
      <span class="chip">البيت · ٣٢ ساعة</span><span class="chip">المدرسة · ٢٦ ساعة</span>
      <span class="chip">النادي · ٤ ساعات</span><span class="chip">بيت جدو · ساعتين</span></div>
  </div>
  <div class="card tight">
    <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">تنبيهات الأسبوع</div>
    <div class="row" style="padding:8px 0"><div style="width:26px;height:26px;border-radius:9px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('zone',13)}</div>
      <div class="grow" style="font-size:12px">خرج من النطاق الآمن</div><div style="font-size:11px;color:var(--ink2)">٣ مرات</div></div>
    <div class="row" style="padding:8px 0"><div style="width:26px;height:26px;border-radius:9px;background:rgba(230,169,78,.13);color:#F0BC6E;display:grid;place-items:center">{ic('lock',13)}</div>
      <div class="grow" style="font-size:12px">فتح تطبيق مقفول</div><div style="font-size:11px;color:var(--ink2)">مرة</div></div>
    <div class="row" style="padding:8px 0;border-bottom:0"><div style="width:26px;height:26px;border-radius:9px;background:rgba(228,91,80,.13);color:#F0897F;display:grid;place-items:center">{ic('bat',13)}</div>
      <div class="grow" style="font-size:12px">بطارية قليلة</div><div style="font-size:11px;color:var(--ink2)">مرتين</div></div>
  </div>
  <div style="font-size:11.5px;color:var(--ink3);text-align:center">الملخص بيوصل كل يوم حد السبت ٨ الصبح.</div>
</div>
'''
write('08-weekly', page(week, '', title='ملخص الأسبوع'))
