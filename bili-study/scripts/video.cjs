const req = require("node:module").createRequire(require("node:os").homedir()+"/.local/share/bilibili-reader/package.json");
const {McpServer}=req("@modelcontextprotocol/sdk/server/mcp.js");
const {StdioServerTransport}=req("@modelcontextprotocol/sdk/server/stdio.js");
const {z}=req('zod');
const headers={'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36','Referer':'https://www.bilibili.com/'};
async function view(source) {
 const input=source.trim();
 const id=/^(BV[0-9a-zA-Z]{10}|av\d+)$/.test(input);
 let u=new URL(id?'https://www.bilibili.com/video/'+input:input);
 const originalP=u.searchParams.get('p');
 for(let i=0;i<4;i++){
  if(!['http:','https:'].includes(u.protocol)||u.port||u.username||u.password) throw Error("Invalid link");
  if(!['b23.tv','www.b23.tv','bili2233.cn'].includes(u.hostname)) break;
  if(!/^\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) throw Error("请提供完整视频链接");
  const r=await fetch('https://'+u.hostname+u.pathname,{headers,redirect:'manual',signal:AbortSignal.timeout(9000)});
  if(!r.headers.get('location')) throw Error('短链无法解析，请提供 BV 地址');
  u=new URL(r.headers.get('location'),u);
 }
 const m=u.pathname.match(/^\/video\/(BV[A-Za-z0-9]{10}|av\d+)\/?$/);
 if(!m||!['www.bilibili.com','bilibili.com','m.bilibili.com'].includes(u.hostname)) throw Error("仅支持 B站普通视频");
 const p=Number(originalP??u.searchParams.get('p')??1);
 if(!Number.isSafeInteger(p)||p<1) throw Error('无效分集');
 const query=m[1].startsWith('BV')?'bvid='+m[1]:'aid='+m[1].slice(2);
 const r=await fetch('https://api.bilibili.com/x/web-interface/view?'+query,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok) throw Error('B站 HTTP '+r.status);
 const j=await r.json();
 if(j.code!==0) throw Error('B站 '+j.code+' '+j.message);
 const {bvid,aid,title,owner,pages,desc}=j.data;
 if(m[1]!==bvid && m[1]!=='av'+aid) throw Error('视频编号不一致');
 const page=pages.find(x=>x.page===p);
 if(!page) throw Error('分集不存在，共 '+pages.length+' 集');
 return {bvid,aid,title,author:owner.name,p,total:pages.length,cid:page.cid,part:page.part,seconds:page.duration,url:'https://www.bilibili.com/video/'+bvid+'/?p='+p,description:(desc||'').slice(0,1800)};
}
const fs=require('node:fs');
async function subtitles({url,offset=0,limit=100,lang='',useLogin=false}){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>200) throw Error('无效分页');
 const {bvid,cid,p,aid,seconds}=await view(url);
 const identity={bvid,cid,p,seconds};
 const h={...headers};
 if(useLogin){
  const file=require('node:os').homedir()+'/.local/share/bilibili-reader/session.txt';
  try{
   const st=fs.lstatSync(file);
   if(!st.isFile()||st.uid!==process.getuid()||(st.mode&0o077))throw Error();
   const token=fs.readFileSync(file,'utf8').split(';').map(x=>x.trim()).find(x=>/^SESSDATA=[!-~]+$/.test(x));
   if(!token)throw Error();
   h.Cookie=token;
  }catch{throw Error('无法使用本机 reader 登录状态');}
 }
 const q=new URLSearchParams({aid:String(aid),cid:String(cid),bvid});
 const r=await fetch('https://api.bilibili.com/x/player/v2?'+q,{headers:h,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('字幕索引 HTTP '+r.status);
 const j=await r.json();
 if(j.code!==0)throw Error('字幕索引不可用，B站状态 '+j.code);
 const d=j.data;
 if(!d||Number(d.cid)!==cid||(d.bvid&&d.bvid!==bvid))throw Error('字幕分集校验失败');
 const list=d.subtitle?.subtitles||[];
 const tracks=list.map(t=>({lang:t.lan,label:t.lan_doc}));
 const base={...identity,tracks,needLogin:!!d.subtitle?.need_login_subtitle};
 const t=lang?list.find(x=>x.lan===lang):['zh-CN','zh-Hans','ai-zh','zh-TW'].map(l=>list.find(x=>x.lan===l)).find(Boolean)||list[0];
 if(!t?.subtitle_url)return {...base,status:!list.length?'no_accessible_tracks':!t?'language_unavailable':'track_unavailable'};
 const u=new URL(t.subtitle_url,'https://www.bilibili.com');
 if(u.protocol!=='https:'||u.username||u.password||u.port||!['aisubtitle.hdslb.com','i0.hdslb.com','subtitle.bilibili.com','aisubtitle.bilibili.com'].includes(u.hostname)||!u.pathname.endsWith('.json'))throw Error('非受信字幕 JSON 地址');
 const res=await fetch(u,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!res.ok)throw Error('字幕 HTTP '+res.status);
 if(/^(audio|video)\//i.test(res.headers.get('content-type')||''))throw Error('非字幕响应');
 const {body}=await res.json();
 if(!Array.isArray(body)||body.some(x=>!Number.isFinite(x.from)||!Number.isFinite(x.to)||x.from<0||x.to<x.from||typeof x.content!=='string'))throw Error('字幕格式异常');
 const lines=body.slice(offset,offset+limit).map(({from,to,content})=>({from,to,content}));
 return {...base,status:body.length?'ok':'empty',lang:t.lan,total:body.length,offset,next:offset+limit<body.length?offset+limit:null,lines};
}
async function main(){
 if(process.argv[2]==='--subtitles')return console.log(JSON.stringify(await subtitles({url:process.argv[3],offset:Number(process.argv[4]||0),lang:process.argv[5]||'',useLogin:process.argv[6]==='--reader-login'})));
 if(process.argv[2]==='--lookup')return console.log(JSON.stringify(await view(process.argv[3]),null,2));
 const server=new McpServer({name:'bili-study',version:'1.1.0'});
 server.registerTool('video_info',{title:'查看哔哩哔哩视频与指定分集',description:'按用户指定的 B站视频链接、b23.tv 短链、BV 或 av 号只读获取元数据，返回值不包含视频正文。',inputSchema:{url:z.string().max(2048)},annotations:{readOnlyHint:true,destructiveHint:false}},async({url})=>{
 try{return {content:[{type:'text',text:JSON.stringify(await view(url))}]}}
 catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
 });
 server.registerTool('video_subtitles',{title:'读取指定分集在线字幕',description:'按字幕条目分页读取带秒数的文字，next 为空时结束。默认匿名，不读取音视频。useLogin 仅在用户明确同意复用本机 reader 登录时启用。',inputSchema:{url:z.string().max(2048),offset:z.number().int().nonnegative().optional(),limit:z.number().int().min(1).max(200).optional(),lang:z.string().max(32).optional(),useLogin:z.boolean().optional()},annotations:{readOnlyHint:true,destructiveHint:false}},async args=>{
 try{return {content:[{type:'text',text:JSON.stringify(await subtitles(args))}]}}
 catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
 });
 await server.connect(new StdioServerTransport());
}
module.exports={subtitles};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
