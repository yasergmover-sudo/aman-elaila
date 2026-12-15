# -*- coding: utf-8 -*-
import os

I = {
 'pin':'<path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
 'bell':'<path d="M18 8a6 6 0 1 0-12 0c0 6.6-2.6 7-2.6 8.6h17.2C20.6 15 18 14.6 18 8"/><path d="M10.2 20.4a2 2 0 0 0 3.6 0"/>',
 'chat':'<path d="M20.5 11.6a8 8 0 0 1-11.4 7.2L4 20.4l1.7-4.8A8 8 0 1 1 20.5 11.6Z"/>',
 'sliders':'<path d="M4 7h9M17 7h3M4 17h4M12 17h8"/><circle cx="15" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>',
 'phone':'<path d="M6.6 3.5h3l1.4 3.6-2 1.4a11 11 0 0 0 5.5 5.5l1.4-2 3.6 1.4v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z"/>',
 'mic':'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
 'cam':'<path d="M3.5 8.5A2 2 0 0 1 5.5 6.5h1.6l1.2-2h7.4l1.2 2h1.6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.5" r="3.4"/>',
 'screen':'<rect x="3" y="4.5" width="18" height="12" rx="2.2"/><path d="M9 20.5h6"/>',
 'img':'<rect x="3.5" y="4.5" width="17" height="15" rx="2.4"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17.5 10 12l4 3.6 2.6-2.2 3 3"/>',
 'shield':'<path d="M12 3.2 19 6v6c0 4.4-3 7.6-7 8.8-4-1.2-7-4.4-7-8.8V6Z"/><path d="M9.2 11.8l2 2 3.6-3.8"/>',
 'moon':'<path d="M20 14.5A8.2 8.2 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
 'bat':'<rect x="2.5" y="7.5" width="16" height="9" rx="2.4"/><path d="M21 10.8v2.4"/><rect x="5" y="10" width="5" height="4" rx="1" fill="currentColor" stroke="none"/>',
 'wifi':'<path d="M4.5 9.5a11 11 0 0 1 15 0M7.5 13a7 7 0 0 1 9 0M10.4 16.4a3 3 0 0 1 3.2 0"/><circle cx="12" cy="19.2" r=".9" fill="currentColor" stroke="none"/>',
 'chart':'<path d="M4 19.5V10M9.3 19.5V5M14.6 19.5v-6M20 19.5V8"/>',
 'chev':'<path d="M14 6l-6 6 6 6"/>',
 'back':'<path d="M9 6l6 6-6 6"/>',
 'plus':'<path d="M12 5v14M5 12h14"/>',
 'send':'<path d="M20.5 3.5 3.8 10.4l6.6 2.4 2.4 6.6Z"/><path d="M10.4 12.8 20.5 3.5"/>',
 'check':'<path d="M5 12.8l4.6 4.6L19 7"/>',
 'lock':'<rect x="4.5" y="10" width="15" height="10.5" rx="2.6"/><path d="M8.2 10V7.6a3.8 3.8 0 0 1 7.6 0V10"/>',
 'gps':'<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/><circle cx="12" cy="12" r="7.5" opacity=".45"/>',
 'people':'<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M16 5.8a3.2 3.2 0 0 1 0 6M17.5 14.6a5.5 5.5 0 0 1 3 4.9"/>',
 'zone':'<path d="M12 21s6.5-5.2 6.5-10a6.5 6.5 0 1 0-13 0C5.5 15.8 12 21 12 21Z"/><circle cx="12" cy="10.6" r="2.4"/>',
 'doc':'<path d="M6.5 3.5h7l4 4v13h-11Z"/><path d="M13.5 3.5v4h4M9 12h6M9 15.5h4"/>',
 'share':'<circle cx="6" cy="12" r="2.4"/><circle cx="17.5" cy="6.5" r="2.4"/><circle cx="17.5" cy="17.5" r="2.4"/><path d="M8.2 10.9 15.3 7.6M8.2 13.1l7.1 3.3"/>',
 'google':'',
 'alert':'<path d="M12 4.2 21 20H3Z"/><path d="M12 9.5v4.2M12 16.6v.2"/>',
 'play':'<path d="M8 5.5v13l11-6.5Z" fill="currentColor" stroke="none"/>',
 'game':'<rect x="3" y="7" width="18" height="11" rx="5"/><path d="M8 10.5v4M6 12.5h4M15.5 11.5h.1M18 13.5h.1"/>',
 'music':'<path d="M9 18V6.5l9-2V16"/><circle cx="6.8" cy="18.2" r="2.4"/><circle cx="15.8" cy="16.2" r="2.4"/>',
 'clock':'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
}

def ic(name, size=20, sw=1.7, fill='none'):
    return (f'<svg viewBox="0 0 24 24" width="{size}" height="{size}" fill="{fill}" stroke="currentColor" '
            f'stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">{I[name]}</svg>')

def statusbar(t='٩:٤١'):
    return (f'<div class="statusbar"><div class="icons">'
            f'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9a11 11 0 0 1 15 0M7.5 13a7 7 0 0 1 9 0"/><circle cx="12" cy="18" r="1.4" fill="currentColor"/></svg>'
            f'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="8" width="17" height="8" rx="2.2" opacity=".9"/><rect x="21" y="10.5" width="1.6" height="3" rx=".8"/></svg>'
            f'</div><div>{t}</div></div>')

def nav(active='map'):
    items=[('map','الخريطة','pin'),('chat','المحادثات','chat'),('bell','التنبيهات','bell'),('set','الإعدادات','sliders')]
    h=('<div style="position:absolute;left:0;right:0;bottom:78px;height:46px;pointer-events:none;'
       'background:linear-gradient(180deg,rgba(8,12,11,0),rgba(8,12,11,.92) 80%)"></div><div class="nav">')
    for k,label,icn in items:
        on=' on' if k==active else ''
        h+=f'<div class="item{on}" data-nav="{k}">{ic(icn,21)}<div class="lbl">{label}</div></div>'
    return h+'</div>'

def appbar(right='', left=''):
    return f'<div class="appbar">{right}<div class="grow"></div>{left}</div>'

def page(body, navhtml='', css='app.css', title='screen'):
    cls = ' hasnav' if navhtml else ''
    return f'''<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<link rel="stylesheet" href="{css}"><title>{title}</title></head><body>
<div class="phone"><div class="screen{cls}">{statusbar()}{body}</div>{navhtml}</div></body></html>'''

def write(name, html):
    p=os.path.join(os.path.dirname(os.path.abspath(__file__)), name+'.html')
    open(p,'w',encoding='utf-8').write(html)
    print('wrote', p)

# ---------- map ----------
ROADS = ('<path d="M-10 62 L410 92"/><path d="M-10 176 L410 202"/><path d="M64 -10 L92 310"/>'
         '<path d="M226 -10 L248 310"/><path d="M332 -10 L302 310"/><path d="M-10 246 L410 262"/>')

def mapbox(pins='', route='', zones='', h=300, cls='', label=''):
    svg=f'''<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">
<rect width="400" height="300" fill="#0B1412"/>
<g fill="#0F1C18"><rect x="96" y="98" width="118" height="66" rx="6"/><rect x="258" y="104" width="62" height="60" rx="6"/>
<rect x="100" y="206" width="110" height="40" rx="6"/><rect x="262" y="208" width="58" height="38" rx="6"/><rect x="96" y="14" width="118" height="36" rx="6"/></g>
<path d="M-20 268 C 80 232 140 250 230 178 S 330 74 420 46" stroke="#0A2230" stroke-width="30" fill="none" stroke-linecap="round"/>
<path d="M-20 268 C 80 232 140 250 230 178 S 330 74 420 46" stroke="#0D2C3E" stroke-width="22" fill="none" stroke-linecap="round"/>
<path d="M244 196 q 58 -18 82 34 q -44 38 -86 8 z" fill="#102A20" opacity=".85"/>
<g stroke="#1B2724" stroke-width="13" stroke-linecap="round" fill="none">{ROADS}</g>
<g stroke="#25332F" stroke-width="1.4" opacity=".55" fill="none">{ROADS}</g>
<g stroke="#151F1D" stroke-width="4.5" stroke-linecap="round" fill="none" opacity=".9">
<path d="M-10 120 L410 136"/><path d="M150 -10 L164 310"/><path d="M286 -10 L276 310"/><path d="M-10 288 L410 300"/></g>
{zones}
{route}
<g fill="#5B6E69" font-family="Tajawal" font-size="8.5" opacity=".85">
<text x="112" y="128">شارع التحرير</text><text x="270" y="222">حديقة الطفل</text><text x="182" y="196" transform="rotate(88 182 196)">كورنيش النيل</text></g>
</svg>'''
    return f'<div class="mapbox {cls}" style="height:{h}px">{svg}{pins}{label}</div>'

def pin(x,y,ini,tint='',label='',me=False):
    c=' me' if me else (' '+tint if tint else '')
    tag=f'<div class="tag">{label}</div>' if label else ''
    return f'<div class="pin{c}" style="left:{x}%;top:{y}%"><div class="ph">{ini}</div>{tag}</div>'
