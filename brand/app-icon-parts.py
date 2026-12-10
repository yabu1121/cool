import json
B='/private/tmp/claude-501/-/408826e3-0304-4d52-b09c-b98b05f9d2b5/scratchpad/brand'
logo=open('/Users/nasuhayato/Developer/projects/cool/brand/cool-logo.svg').read()
WAVE='<path d="M2 8c5-6 9-6 14 0s9 6 14 0 9-6 14 0 7 4 8 2" fill="none" stroke="{c}" stroke-width="{w}" stroke-linecap="round"/>'
def disc(cx,cy,r,arc=True,ink="#2A323D",ring="#E0EFF8",hole="#F7F8F9"):
    k=r/50
    t=lambda v: "%.2f"%(v*k)
    arcp=('<path d="M%s %sa%s %s 0 0 1 %s %s" fill="none" stroke="#FFD84D" stroke-width="%s" stroke-linecap="round"/>'%(t(50),t(6),t(44),t(44),t(40),t(26),t(14))) if arc else ''
    return ('<g transform="translate(%d %d)"><circle cx="%s" cy="%s" r="%s" fill="none" stroke="%s" stroke-width="%s"/>%s'
            '<circle cx="%s" cy="%s" r="%s" fill="%s"/><path d="M%s %sa%s %s 0 0 1 %s %s" fill="none" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="%s" stroke-linecap="round"/>'
            '<circle cx="%s" cy="%s" r="%s" fill="%s"/></g>')%(cx-r,cy-r,t(50),t(50),t(44),ring if arc else ink,t(12),arcp,t(50),t(50),t(28),ink,t(50),t(28),t(22),t(22),t(19),t(11),t(5),t(50),t(50),t(6),hole)
def svg(bg,inner): return '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="%s"/>%s</svg>'%(bg,inner)
def wave(x,y,s,c,w): return '<g transform="translate(%d %d) scale(%s)">%s</g>'%(x,y,s,WAVE.format(c=c,w=w))
c={}
c['record-sky']=svg('#7CC6EE', wave(232,120,10.4,'#FFFFFF','3.2')+disc(512,630,300))
c['record-navy']=svg('#2A323D', wave(232,120,10.4,'#7CC6EE','3.2')+disc(512,630,300,ring="#3D4856"))
c['oo-sky']=svg('#7CC6EE', wave(150,190,13.4,'#FFFFFF','3')+disc(320,600,200,arc=False)+disc(704,600,200))
card="<body style='margin:0;width:1024px;height:1024px;background:#7CC6EE;display:grid;place-items:center'><div style='background:#fff;border-radius:140px;width:900px;height:900px;display:grid;place-items:center'>"+logo.replace('<svg ','<svg width="780" ',1)+"</div></body>"
jobs=[]
for k,v in c.items():
    jobs.append({"out":B+"/out/ic3-"+k+".png","w":1024,"h":1024,"html":"<body style='margin:0'>"+v+"</body>"})
jobs.append({"out":B+"/out/ic3-card.png","w":1024,"h":1024,"html":card})
json.dump(jobs,open(B+'/jobs-ic3.json','w'))
