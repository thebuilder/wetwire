#!/usr/bin/env python3
"""Draws the research icons that have no source art into art/icons. Then run: python3 scripts/icons.py build"""
from pathlib import Path
from PIL import Image, ImageDraw
A=str(Path(__file__).resolve().parent.parent/'art'/'icons')+'/'; O=(16,18,24); P=[(28,32,40),(40,46,57),(54,62,76),(72,83,100),(96,110,130),(130,147,168),(178,194,208)]; G=(120,220,225)
def new(w,h): i=Image.new('RGBA',(w,h)); return i,ImageDraw.Draw(i)
def hcyl(d,x0,x1,y0,y1,shade=(2,4,5,4,3,2,1,0),r=0):          # lying cylinder, lit from above
    n=y1-y0
    for y in range(y0,y1+1):
        c=P[shade[min(len(shade)-1,(y-y0)*len(shade)//(n+1))]]; e=max(0,r-min(y-y0,y1-y)); d.line([(x0+e//2,y),(x1-e//2,y)],fill=c)
def vcyl(d,x0,x1,y0,y1,shade=(1,3,5,6,4,3,2,1,0)):
    n=x1-x0
    for x in range(x0,x1+1): d.line([(x,y0),(x,y1)],fill=P[shade[min(len(shade)-1,(x-x0)*len(shade)//(n+1))]])
def outline(im):                                               # dark pixel edge around the silhouette, as the other icons have
    a=im.load(); w,h=im.size; o=im.copy(); b=o.load()
    for y in range(h):
        for x in range(w):
            if a[x,y][3]==0 and any(0<=x+i<w and 0<=y+j<h and a[x+i,y+j][3] for i,j in((1,0),(-1,0),(0,1),(0,-1))): b[x,y]=O+(255,)
    return o
def save(im,n): outline(im).save(A+n+'.png',optimize=True)

# EMP grenade: canister, coil window, safety lever and ring
im,d=new(96,44)
hcyl(d,18,72,12,36); hcyl(d,14,18,15,33); hcyl(d,72,78,14,34,(3,5,6,5,4,3,2,1)); hcyl(d,78,86,19,29,(2,4,4,3,2,1))
for x in(24,27,64,67): d.line([(x,12),(x,36)],fill=P[0])
d.rectangle([32,17,59,31],fill=O)
for i,x in enumerate(range(34,58,4)): d.rectangle([x,18,x+1,30],fill=G); d.line([(x+2,18),(x+2,30)],fill=(40,110,120)); d.point((x,20),fill=(225,255,255))
d.line([(32,17),(59,17)],fill=P[1]); d.line([(32,32),(59,32)],fill=P[5])
d.line([(84,18),(84,9),(80,6),(42,6),(38,9),(36,11)],fill=P[5],width=2); d.line([(82,8),(44,8)],fill=P[2])
d.ellipse([84,3,93,12],outline=P[5]); d.point((86,4),fill=P[6]); save(im,'emp')

# Suppressed Uzi: the Uzi with the silenced pistol's can
u=Image.open(A+'uzi.png').convert('RGBA'); s=Image.open(A+'silenced.png').convert('RGBA')
can=s.crop((70,0,120,55)); can=can.crop(can.getbbox()); can=Image.alpha_composite(Image.new('RGBA',can.size),can); c2=Image.new('RGBA',(30,can.height)); c2.paste(can.crop((0,0,16,can.height)),(0,0)); c2.paste(can.crop((can.width-14,0,can.width,can.height)),(16,0)); can=c2; box=u.crop(u.getbbox()).crop((26,0,94,41)); w=box.width+can.width-4; W=w+4; H=max(round(W*44/96),box.height+2)
im=Image.new('RGBA',(W,H)); y=(H-box.height)//2; im.paste(can,(2+box.width-6,y+11-can.height//2+0),can); im.paste(box,(2,y),box); im.save(A+'quietUzi.png',optimize=True)

# Speed loader: two magazines clamped together, one up and one down
def mag():
    m,e=new(26,62); e.rectangle([3,17,20,56],fill=P[3]); e.rectangle([3,17,6,56],fill=P[5]); e.rectangle([17,17,20,56],fill=P[1])
    for y in range(24,52,7): e.rectangle([9,y,14,y+3],fill=P[0]); e.line([(9,y+4),(14,y+4)],fill=P[5])
    e.rectangle([1,56,22,60],fill=P[4]); e.line([(1,56),(22,56)],fill=P[6]); e.rectangle([2,13,21,17],fill=P[4]); e.line([(2,13),(21,13)],fill=O)
    e.rectangle([3,5,15,11],fill=(200,178,120)); e.line([(3,6),(15,6)],fill=(250,236,190)); e.line([(3,11),(15,11)],fill=(110,92,60)); e.line([(5,5),(5,11)],fill=(110,92,60))
    e.polygon([(17,5),(20,5),(24,8),(20,11),(17,11)],fill=(150,130,96)); e.line([(17,6),(20,6)],fill=(226,208,150))
    return m
im,d=new(80,66); m=outline(mag()); im.paste(m,(12,1),m); r=m.rotate(180); im.paste(r,(42,3),r)
d.rectangle([13,27,66,37],fill=P[2]); d.line([(13,27),(66,27)],fill=P[6]); d.line([(13,37),(66,37)],fill=O); d.line([(13,26),(66,26)],fill=O); d.rectangle([35,29,44,35],fill=P[5]); d.rectangle([38,31,41,33],fill=O)
save(im,'loaders')

# Quick connect: a plug on its cable
im,d=new(96,44)
pts=[(4,38),(12,39),(20,37),(26,32),(30,27),(36,23),(42,22)]
d.line(pts,fill=P[2],width=5,joint='curve'); d.line([(x,y-1) for x,y in pts],fill=P[5],width=1)
hcyl(d,40,48,17,27,(3,4,5,3,2,1)); 
for x in(41,44,47): d.line([(x,17),(x,27)],fill=O)
hcyl(d,49,72,11,33,(3,5,6,4,3,3,2,2,1,0)); d.rectangle([54,17,66,26],fill=P[1]); d.rectangle([56,19,58,24],fill=G); d.rectangle([61,19,63,24],fill=G)
hcyl(d,73,77,8,36,(4,6,5,4,3,2,1,0))
for y in(13,20,27): hcyl(d,78,90,y,y+3,(6,5,3,2)); d.point((91,y+1),fill=P[4])
save(im,'plug')

# Remote link: a deck with its aerial up
k=Image.open(A+'deck.png').convert('RGBA'); k=k.crop(k.getbbox()); a=k.split()[3]; k=k.convert('RGB').point(lambda v:min(255,int(v*1.9))).convert('RGBA'); k.putalpha(a); im,d=new(96,60); im.paste(k,((96-k.width)//2,59-k.height),k); x=66; t=59-k.height
vcyl(d,x-3,x+3,t-3,t+1,(2,4,5,3,1)); vcyl(d,x-1,x+1,12,t-3,(4,6,2)); d.ellipse([x-3,7,x+3,13],fill=P[5]); d.point((x-1,9),fill=(240,250,255))
for r in(9,15,21): d.arc([x-r,10-r,x+r,10+r],-42,42,fill=G,width=2); d.arc([x-r,10-r,x+r,10+r],138,222,fill=G,width=2)
save(im,'remote')

# Fast-charge cell
im,d=new(76,64)
vcyl(d,18,57,12,56); hcyl(d,16,59,10,14,(5,6,4,2)); hcyl(d,16,59,54,59,(5,4,3,2,1)); vcyl(d,30,45,4,9,(2,4,6,5,3,1))
d.rectangle([24,19,51,49],fill=O); d.rectangle([24,19,51,49],outline=P[1])
for i,y in enumerate(range(44,21,-6)): d.rectangle([27,y-2,48,y+1],fill=G if i<4 else (40,90,100)); d.line([(27,y-2),(48,y-2)],fill=(215,255,255))
d.polygon([(40,20),(31,36),(37,36),(34,48),(45,31),(39,31)],fill=O); d.polygon([(40,23),(33,35),(38,35),(36,43),(43,32),(38,32)],fill=(250,255,255))
save(im,'cell')
