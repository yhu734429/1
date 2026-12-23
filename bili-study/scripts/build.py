"""Render the agent's grounded course outline as Markdown, PNG and portable OPML."""
import json, re, sys, shutil
from pathlib import Path
import xml.etree.ElementTree as ET
from PIL import Image,ImageDraw,ImageFont
def need(test, hint):
    if not test: raise SystemExit(hint)
def render(root, groups, dest):
    def font(s):return ImageFont.truetype('/System/Library/Fonts/Hiragino Sans GB.ttc',s)
    f0,f1,f2=map(font,(40,34,29))
    def wrap(s,f,w):
        lines=['']
        for c in s:
            if c=='\n' or f.getlength(lines[-1]+c)>w: lines.append('')
            if c!='\n': lines[-1]+=c
        return '\n'.join(lines)
    def block(x,y,w,h,text,f,fill):
        draw.multiline_text((x+w/2,y+h/2),text,fill=fill,font=f,anchor='mm',spacing=12,align='center')
    data=[]
    for name,tips in groups.items():
        lab=wrap(name,f1,320)
        leaves=[wrap(s,f2,760) for s in tips]
        heights=[46*(s.count('\n')+1)+22 for s in leaves]
        data.append((lab,leaves,heights,max(80+lab.count('\n')*54,sum(heights)+16*(len(tips)-1))))
    main=wrap(root,f0,364)
    hh=120+main.count('\n')*58
    H=max(hh+120,sum(b[-1]+48 for b in data)+64)
    im=Image.new('RGB',(1880,H),'#f7f9fc')
    draw=ImageDraw.Draw(im)
    colors=['#0A766F','#2752A2','#9B461D','#704998','#904063','#32627B']
    y=56
    for n,(label,leaves,heights,h) in enumerate(data):
        col=colors[n%len(colors)]
        mid=y+h//2
        draw.line([(420,H//2),(490,H//2),(490,mid),(560,mid)],'#a9bacc',5)
        lh=80+label.count('\n')*54
        draw.rounded_rectangle((560,mid-lh//2,928,mid+lh//2),radius=18,fill=col)
        block(560,mid-lh/2,368,lh,label,f1,'white')
        top=y+(h-sum(heights)-16*(len(leaves)-1))//2
        for leaf,size in zip(leaves,heights):
            cy=top+size//2
            draw.line([(928,mid),(982,mid),(982,cy),(1036,cy)],col,3)
            draw.rounded_rectangle((1036,top,1832,top+size),14,'white','#d5dfec',2)
            draw.ellipse((1029,cy-7,1043,cy+7),fill=col)
            block(1036,top,796,size,leaf,f2,'#18334a')
            top+=size+16
        y+=h+48
    draw.rounded_rectangle((38,H//2-hh//2,444,H//2+hh//2),24,'#112c42')
    block(38,H/2-hh/2,406,hh,main,f0,'white')
    im.save(dest)
def build(src,out):
    d=json.loads(src.read_text())
    v=d['video']
    p,sec=v['p'],v['seconds']
    bv=v['bvid']
    need(re.fullmatch('BV[a-zA-Z0-9]{10}',bv) and 1<=p<=v['total'] and sec>0,'检查视频元数据')
    root=d['topic']
    groups=d['map']
    need(0<len(root)<=32 and 2<=len(groups)<=9,'导图标题不超过32字，分支2至9个')
    for k,items in groups.items():
        need(0<len(k)<=20 and isinstance(items,list) and 1<=len(items)<=6 and all(isinstance(t,str) and 0<len(t)<=58 for t in items),'检查导图分支或叶子长度')
    url=f'https://www.bilibili.com/video/{bv}/?p={p}'
    title=f'【B站学习】{root} · {bv} P{p}'
    def stamp(t):
        need(type(t) is int and 0<=t<sec,'回看时间超出分集范围')
        return f'[{t//3600:02}:{t//60%60:02}:{t%60:02}]({url}&t={t})'
    lines=[f"[{v['title']}]({url}) · {v['author']} · P{p}/{v['total']} {v.get('part','')} · {sec//60} 分 {sec%60} 秒",d['coverage'],'## 一句话总结',d['summary']]
    need(d['topics'],'缺少核心知识')
    lines+=['## 核心知识与回看']
    for t,name,why in d['topics']:lines.extend([f'### {name}  {stamp(t)}',why])
    lines+=['## 实操步骤',d['prerequisites']]
    if not d['steps']:lines.append('视频未演示实操步骤。')
    for i,(t,action,result) in enumerate(d['steps'],1):lines.append(f'{i}. {action}  {stamp(t)}  \n   完成标志为{result}')
    lines+=['## 工具清单']
    for tool,purpose,condition in d['tools']:lines.append(f'- **{tool}**　{purpose}（{condition}）')
    if not d['tools']:lines.append('未识别出明确的工具。')
    lines+=['## 复习与练习（学习建议）',d['practice'],'## 思维导图']
    need(not any('![' in s or '<img' in s.lower() for s in lines),'正文不应包含外部图片')
    out.mkdir(parents=True,exist_ok=False)
    xml=ET.Element('opml',version='2.0')
    ET.SubElement(ET.SubElement(xml,'head'),'title').text=root
    tree=ET.SubElement(ET.SubElement(xml,'body'),'outline',text=root)
    for name,leaves in groups.items():
        node=ET.SubElement(tree,'outline',text=name)
        for s in leaves:ET.SubElement(node,'outline',text=s)
        lines.append(f"- **{name}**　"+' · '.join(leaves))
    ET.ElementTree(xml).write(out/'思维导图.opml',encoding='utf-8',xml_declaration=True)
    render(root,groups,out/'思维导图.png')
    images=['![思维导图](思维导图.png)']
    if d.get('frames'):lines.append('## 关键画面索引')
    for frame,description in d.get('frames',[]):
        need(re.fullmatch(r'frame_\d+\.jpg',frame),'帧名不合法')
        f=src.parent/'images'/frame
        need(not f.is_symlink() and f.is_file(),'缺少原始截图')
        shutil.copyfile(f,out/frame)
        images.append(f'![{frame}: {description}]({frame})')
        lines.append(f'- {frame}　{description}')
    body='\n\n'.join(lines)
    (out/'学习笔记.md').write_text('# '+title+'\n\n'+body+'\n\n'+'\n\n'.join(images)+'\n')
    print(out)
if __name__=='__main__':build(Path(sys.argv[1]),Path(sys.argv[2]))
