import json,base64
logo=open('out/morceau-logo.svg').read()
zen=base64.b64encode(open('fonts/Zen+Maru+Gothic.ttf','rb').read()).decode()
qs=base64.b64encode(open('fonts/Quicksand.ttf','rb').read()).decode()
FONT=f"""<style>@font-face{{font-family:Zen;src:url(data:font/ttf;base64,{zen})}}@font-face{{font-family:Q;src:url(data:font/ttf;base64,{qs})}}
*{{margin:0;box-sizing:border-box}}body{{font-family:Zen,sans-serif;color:#2A323D}}</style>"""
def sized(svg,w): return svg.replace('<svg ',f'<svg width="{w}" ',1)
# ロゴの右下に添える読み
def yomi(size): return f"<div style='text-align:right;font-size:{size}px;font-weight:700;letter-spacing:.08em;color:#64AFDD;margin-top:8px'>モルソ</div>"
SKY="background:linear-gradient(180deg,#7CC6EE 0%,#BFE3F6 62%,#F7F8F9 100%)"
def cloud(x,y,s): return f"<div style='position:absolute;left:{x}px;top:{y}px;width:{s}px;height:{s*0.34}px;background:#fff;border-radius:{s}px;opacity:.9'><div style='position:absolute;left:{s*0.18}px;top:{-s*0.2}px;width:{s*0.42}px;height:{s*0.42}px;background:#fff;border-radius:50%'></div><div style='position:absolute;left:{s*0.46}px;top:{-s*0.12}px;width:{s*0.3}px;height:{s*0.3}px;background:#fff;border-radius:50%'></div></div>"
DIAL="""<svg width="{s}" height="{s}" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#E0EFF8" stroke-width="10"/>
<path d="M50 6a44 44 0 0 1 41.8 30.4" fill="none" stroke="#FFD84D" stroke-width="12" stroke-linecap="round"/>
<circle cx="50" cy="50" r="31" fill="#2A323D"/><path d="M50 26a24 24 0 0 1 20.8 12" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="4.5" stroke-linecap="round"/><circle cx="50" cy="50" r="5.5" fill="#F7F8F9"/></svg>"""
RX=[("⚡","カッケー！","#FFD84D","#2A323D"),("💧","シミル〜","#CFE8F7","#1E5E8A"),("↑","アガる！","#FFD3C2","#B2441E"),("✦","トリハダ","#E4DDF6","#5B4A9A")]
def bubble(scale):
    k=scale
    chips="".join(f"<div style='display:flex;flex-direction:column;align-items:center;gap:{3*k}px;background:{bg};color:{fg};border-radius:{14*k}px;padding:{8*k}px 0;flex:1;font-size:{13*k}px;font-weight:700'><span style='font-family:Q;font-size:{17*k}px'>{n}</span>{lab}</div>" for (_,lab,bg,fg),n in zip(RX,[12,5,8,3]))
    return f"""<div style='position:relative;transform:rotate(-3deg)'>
<div style='background:#fff;border-radius:{30*k}px;padding:{22*k}px;width:{400*k}px;box-shadow:0 {18*k}px {40*k}px rgba(42,50,61,.16)'>
 <div style='display:flex;gap:{18*k}px;align-items:center'>{DIAL.format(s=int(118*k))}
  <div><div style='font-family:Q;font-weight:700;font-size:{40*k}px;line-height:1'>1:04<span style='color:#64AFDD'>–</span>1:43</div>
  <div style='margin-top:{10*k}px;height:{12*k}px;width:{150*k}px;border-radius:9px;background:#E0EFF8'></div>
  <div style='margin-top:{8*k}px;height:{10*k}px;width:{100*k}px;border-radius:9px;background:#EEF1F4'></div></div></div>
 <div style='display:flex;gap:{8*k}px;margin-top:{18*k}px'>{chips}</div>
</div>
<svg style='position:absolute;right:{-22*k}px;bottom:{0}px' width='{46*k}' height='{40*k}' viewBox='0 0 46 40'><path d='M0 4 C10 6 18 8 22 0 C24 16 32 30 46 38 C26 40 8 32 0 20 Z' fill='#fff'/></svg>
</div>"""
LINE="曲のカッケー区間を、<br>切り抜いて共有。"
wide=FONT+f"""<body style='width:1200px;height:630px;{SKY};position:relative;overflow:hidden'>{cloud(60,50,170)}{cloud(980,500,170)}{cloud(560,40,130)}
<div style='position:absolute;inset:0;display:flex;align-items:center;justify-content:space-between;padding:0 90px 0 96px'>
<div style='display:flex;flex-direction:column;gap:30px'>
 <div style='background:#fff;border-radius:44px;padding:34px 40px 22px;align-self:flex-start'>{sized(logo,400)}{yomi(26)}</div>
 <div style='font-size:36px;font-weight:700;line-height:1.55;letter-spacing:.06em'>{LINE}</div>
 <div style='font-family:Q;font-weight:700;font-size:24px;letter-spacing:.08em;color:#3F86B5'>cool.y4bu.net</div>
</div>
{bubble(1.15)}
</div></body>"""
square=FONT+f"""<body style='width:1080px;height:1080px;{SKY};position:relative;overflow:hidden'>{cloud(60,90,200)}{cloud(830,70,190)}{cloud(840,930,170)}
<div style='position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:54px'>
 <div style='display:flex;flex-direction:column;align-items:center;gap:26px'>
  <div style='background:#fff;border-radius:48px;padding:40px 56px 28px'>{sized(logo,560)}{yomi(36)}</div>
  <div style='font-size:40px;font-weight:700;letter-spacing:.06em'>曲のカッケー区間を、切り抜いて共有。</div>
 </div>
 {bubble(1.35)}
</div></body>"""
json.dump([{"out":"out/morceau-og.png","w":1200,"h":630,"html":wide},{"out":"out/morceau-square.png","w":1080,"h":1080,"html":square}],open('jobs-intro.json','w'))
