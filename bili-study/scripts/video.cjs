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
async function main(){
 if(process.argv[2]==='--lookup')return console.log(JSON.stringify(await view(process.argv[3]),null,2));
 const server=new McpServer({name:'bili-study',version:'1.0.0'});
 server.registerTool('video_info',{title:'查看哔哩哔哩视频与指定分集',description:'按用户指定的 B站视频链接、b23.tv 短链、BV 或 av 号只读获取元数据，返回值不包含视频正文。',inputSchema:{url:z.string().max(2048)},annotations:{readOnlyHint:true,destructiveHint:false}},async({url})=>{
 try{return {content:[{type:'text',text:JSON.stringify(await view(url))}]}}
 catch(e){return {isError:true,content:[{type:'text',text:e.message}]}}
 });
 await server.connect(new StdioServerTransport());
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
