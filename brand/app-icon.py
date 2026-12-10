import json, base64
exec(open('app-icon-parts.py').read().split('c={}')[0])
qs=base64.b64encode(open('fonts/Quicksand.ttf','rb').read()).decode()
FONT="<style>@font-face{font-family:Q;src:url(data:font/ttf;base64,"+qs+")}</style>"
SKY,NAVY,SUN,PAPER,DEEP='#7CC6EE','#2A323D','#FFD84D','#F7F8F9','#64AFDD'
def cloud(x,y,s,o=0.95): return '<g opacity="%s" fill="#fff"><rect x="%d" y="%d" width="%d" height="%d" rx="%d"/><circle cx="%d" cy="%d" r="%d"/><circle cx="%d" cy="%d" r="%d"/></g>'%(o,x,y,s,int(s*.34),int(s*.17),x+int(s*.38),y,int(s*.22),x+int(s*.62),y+int(s*.04),int(s*.15))
c={}
c['01 oo 空']=svg(SKY, wave(150,190,13.4,'#FFFFFF','3')+disc(320,600,200,arc=False)+disc(704,600,200))
c['02 oo 紺']=svg(NAVY, wave(150,190,13.4,SKY,'3')+disc(320,600,200,arc=False,ink=PAPER,hole=NAVY)+disc(704,600,200,ink=PAPER,hole=NAVY,ring='#3D4856'))
c['03 oo 黄']=svg(SUN, wave(150,190,13.4,'#FFFFFF','3')+disc(320,600,200,arc=False)+disc(704,600,200))
c['04 oo 白']=svg('#FFFFFF', wave(150,190,13.4,DEEP,'3')+disc(320,600,200,arc=False)+disc(704,600,200))
c['05 oo 寄せ']=svg(SKY, wave(110,150,14.8,'#FFFFFF','3.4')+disc(300,640,250,arc=False)+disc(724,640,250))
c['06 oo 雲']=svg(SKY, cloud(90,170,260)+cloud(650,120,300)+disc(320,620,200,arc=False)+disc(704,620,200))
c['07 レコード はみ出し']=svg(SKY, wave(90,140,11,'#FFFFFF','3.4')+disc(640,700,470))
c['08 レコード 黄']=svg(SUN, wave(232,120,10.4,'#FFFFFF','3.4')+disc(512,630,300))
c['09 太陽レコード']='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+DEEP+'"/><stop offset="1" stop-color="#BFE3F6"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/>'+disc(512,470,280)+cloud(120,760,330)+cloud(560,820,360)+'</svg>'
c['10 co']=FONT+'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="'+SKY+'"/>'+wave(150,170,13.4,'#FFFFFF','3')+'<text x="90" y="830" font-family="Q" font-weight="700" font-size="620" fill="'+NAVY+'">c</text>'+disc(700,640,230)+'</svg>'
c['11 弧だけ']=svg(NAVY, '<circle cx="512" cy="540" r="300" fill="none" stroke="#3D4856" stroke-width="70"/><path d="M512 240a300 300 0 0 1 285 205" fill="none" stroke="'+SUN+'" stroke-width="86" stroke-linecap="round"/>'+wave(232,90,10.4,SKY,'3.4')+'<circle cx="512" cy="540" r="40" fill="'+PAPER+'"/>')
c['12 oo 小さい字']=FONT+'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="'+SKY+'"/>'+wave(190,150,12,'#FFFFFF','3')+disc(330,520,180,arc=False)+disc(694,520,180)+'<text x="512" y="900" text-anchor="middle" font-family="Q" font-weight="700" font-size="150" letter-spacing="10" fill="'+NAVY+'">cool</text></svg>'
jobs=[]
for k,v in c.items():
    jobs.append({"out":B+"/out/ic4-"+k.split()[0]+".png","w":1024,"h":1024,"html":"<body style='margin:0'>"+v+"</body>","label":k})
json.dump(jobs,open(B+'/jobs-ic4.json','w'))
