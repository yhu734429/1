"""Validate locally by default. --publish writes only to the user's Feishu personal library."""
import argparse,json,re,subprocess,hashlib,os,fcntl
from pathlib import Path
CLI=Path.home()/'.local/bin/lark-cli'
SCOPES='docx:document:create docx:document:readonly docx:document:write_only docs:document.media:upload'
def need(ok,msg):
    if not ok: raise SystemExit(msg)
def run(*args,body=None):
    proc=subprocess.run([str(CLI),*args],input=body,capture_output=True,text=True,timeout=160)
    try:r=json.loads(proc.stdout)
    except ValueError:raise SystemExit('飞书未返回 JSON，检查权限和网络，写入结果未知时先核对飞书。')
    if proc.returncode or r.get('ok') is False:
        error=r.get('error',{})
        raise SystemExit(str(error.get('message','权限或命令失败'))[:250])
    d=r.get('data',r)
    if isinstance(d,dict) and d.get('warnings'):print('飞书提示',str(d['warnings'])[:300])
    return d
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('--publish',action='store_true')
    a=parser.parse_args()
    os.chdir(a.folder)
    doc=Path('学习笔记.md')
    need(not doc.is_symlink(),'笔记不能是符号链接')
    title,body=doc.read_text().split('\n',1)
    need(title.startswith('# 【B站学习】'),'缺少学习笔记标题')
    title=title[2:]
    key=re.search(r'(BV[A-Za-z0-9]{10}) P(\d+)$',title)
    need(key and f'/video/{key[1]}/?p={key[2]})' in body,'视频编号必须一致')
    attachments=re.findall(r'^!\[([^\n]*)\]\((思维导图\.png|frame_\d+\.jpg)\)$',body,re.M)
    need(attachments and attachments[0][1]=='思维导图.png','缺少导图')
    body=re.sub(r'^!\[.*\]\((?:思维导图\.png|frame_\d+\.jpg)\)$','',body,flags=re.M).strip()
    need('![' not in body and '<img' not in body.lower(),'不可嵌入未知图片')
    digest=hashlib.sha256(doc.read_bytes())
    for label,name in attachments:
        file=Path(name)
        need(not file.is_symlink() and file.is_file() and file.stat().st_size>0,'缺少图片 '+name)
        digest.update(file.read_bytes())
    print('个人文档库', title, len(body),'字，图片',len(attachments))
    if not a.publish:return
    need('格式演示' not in body,'禁止发布演示数据')
    os.umask(0o077)
    directory=Path.home()/'.local/share/bili-study/receipts'
    directory.mkdir(parents=True,exist_ok=True)
    record=directory/f'{key[1]}-P{key[2]}.json'
    lock=record.with_suffix('.lock').open('a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    state=json.loads(record.read_text()) if record.exists() else {'hash':digest.hexdigest(),'done':0}
    def save():
        temp=record.with_suffix('.tmp')
        temp.write_text(json.dumps(state,ensure_ascii=False))
        temp.replace(record)
    if state.get('url'):print(state['url'],flush=True)
    need(state['hash']==digest.hexdigest(),'同一视频分集已有不同版本记录，先核对现有笔记，避免重复建档。')
    need(not state.get('pending'),'上次写入结果不确定。先在飞书核对再恢复，不要重复创建。')
    run('auth','check','--scope',SCOPES,'--json')
    if 'id' not in state:
        state['pending']='create'
        save()
        result=run('docs','+create','--as','user','--parent-position','my_library','--doc-format','markdown','--title',title,'--content','-',body=body)
        info=result.get('document',result)
        state.update(id=info['document_id'],url=info.get('url') or 'https://www.feishu.cn/docx/'+info['document_id'],pending=None)
        save()
        print(state['url'],flush=True)
    for label,name in attachments[state['done']:]:
        state['pending']=name
        save()
        run('docs','+media-insert','--as','user','--doc',state['id'],'--file','./'+name,'--type','image','--caption',label,'--align','center')
        state.update(done=state['done']+1,pending=None)
        save()
    check=json.dumps(run('docs','+fetch','--doc',state['id'],'--as','user','--doc-format','xml'),ensure_ascii=False)
    need(all(x in check for x in [key[1],'实操步骤','工具清单','思维导图']) and len(re.findall(r'<(?:image|img)\b',check))>=len(attachments),'已提交，回读尚未确认全部正文和图片。请核对链接。')
    print('个人文档归档及回读成功',state['url'])
if __name__=='__main__':main()
