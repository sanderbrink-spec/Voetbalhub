'use strict';
// Discovery feeds contribute titles only. Never fetch linked media pages or pass
// titles to the writer, verification ledger or primary authority checks.
const feeds=[
 {id:'bbc',url:'https://feeds.bbci.co.uk/sport/football/rss.xml',host:/^(?:www\.)?bbc\.(?:co\.uk|com)$/,path:/^\/sport\/football\/(?:articles\/[a-z0-9]+|\d+)\/?$/},
 {id:'nu',url:'https://www.nu.nl/rss/Voetbal',host:/^(?:www\.)?nu\.nl$/,path:/^\/(?:voetbal|sport|sport-overig)\/\d+\/[^/]+\.html$/},
 {id:'nos',url:'https://feeds.nos.nl/nosvoetbal',host:/^(?:www\.)?nos\.nl$/,path:/^\/(?:(?:sport\/)?artikel\/\d+(?:-[^/]+)?|l\/\d+)\/?$/},
 {id:'guardian',url:'https://www.theguardian.com/football/rss',host:/^www\.theguardian\.com$/,path:/^\/football\/\d{4}\/[a-z]{3}\/\d{2}\/[^/]+\/?$/},
 {id:'sky',url:'https://www.skysports.com/rss/12040',host:/^www\.skysports\.com$/,path:/^\/football\/news\/\d+\/\d+\/[^/]+\/?$/}
];
function parse(xml,source,now){
 if(typeof xml!=='string'||xml.length>1500000||!/<rss\b/i.test(xml))return [];
 const found=new Map();
 for(const [,raw] of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  if(found.size>=35)break;
  const field=name=>((raw.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>','i'))||[])[1]||'')
   .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const title=field('title'),at=Date.parse(field('pubDate'));
  if(title.length<12||title.length>220||!(at<=now&&now-at<=36*36e5))continue;
  try{
   const url=new URL(field('link'));
   if(url.protocol!=='https:'||url.port||url.username||url.password||!source.host.test(url.hostname)||!source.path.test(url.pathname))continue;
   found.set(url.pathname,{publisher:source.id,title,publishedAt:new Date(at).toISOString()});
  }catch{}
 }
 return [...found.values()];
}
async function scout(fetcher,read,now){
 const reports=await Promise.all(feeds.map(async source=>{
  try{
   const response=await fetcher(source.url,{redirect:'error',headers:{Accept:'application/rss+xml, application/xml, text/xml','User-Agent':'VeldioEditorial/2.0'},signal:AbortSignal.timeout(9000)});
   if(!response.ok){await response.body?.cancel();return {id:source.id,status:'http_'+response.status,items:[]};}
   const items=parse(await read(response),source,now);
   return {id:source.id,status:items.length?'ok':'empty',items};
  }catch{return {id:source.id,status:'unavailable',items:[]};}
 }));
 return {leads:reports.flatMap(x=>x.items),stats:reports.map(({id,status,items})=>({id,status,signals:items.length}))};
}
function coverage(indexes,docs,now){
 return indexes.filter((x,i)=>x.expanded149&&!indexes.slice(0,i).some(y=>new URL(y.url).origin===new URL(x.url).origin)).map(index=>{
  const domain=new URL(index.url).hostname.replace(/^www\./,'');
  const pages=docs.filter(d=>new URL(d.url).hostname.replace(/^www\./,'')===domain);
  return {domain,readable:pages.length,dated:pages.filter(d=>Number.isFinite(Date.parse(d.publishedAt))).length,
    current:pages.filter(d=>{const age=now-Date.parse(d.publishedAt);return age>=0&&age<=72*36e5;}).length};
 });
}
// Round-robin within each scan to avoid sending six simultaneous requests to one publisher.
function spread(urls){
 const lists=new Map();
 for(const url of urls){
  const host=new URL(url).hostname.replace(/^www\./,'');
  if(!lists.has(host))lists.set(host,[]);
  lists.get(host).push(url);
 }
 const result=[];
 while(lists.size)for(const [host,list] of lists){result.push(list.shift());if(!list.length)lists.delete(host);}
 return result;
}
function published149(domain,html){
 const iso=s=>/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,19)===s.slice(0,19)?s:'';
 if(domain==='sportingkc.com'){
  const stamp=html.match(/<p\b[^>]*data-datetime=["'](\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d)["'][^>]*js-date-time-to-convert/i);
  if(!stamp)return '';
  const utc=iso(stamp[3]+'-'+stamp[1]+'-'+stamp[2]+'T'+stamp[4]+'Z');
  return utc&&html.includes('"datePublished":"'+utc+'"')?utc:'';
 }
 if(domain==='leedsunited.com'){
  const values=[...html.replace(/\\"/g,'"').matchAll(/"publishDate":\{"date":"([^"]+)"/g)].map(m=>m[1]);
  const heading=html.split('articleCard_')[0].match(/data-testid="publish-date"[^>]*>[\s\S]{0,250}?>(\d\d?) ([A-Za-z]{3}) (\d\d)<\/span>/);
  if(!heading)return new Set(values).size===1?iso(values[0]):'';
  const day=heading[1].padStart(2,'0')+' '+heading[2]+' '+heading[3];
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'2-digit',month:'short',year:'2-digit'});
  return iso(values[0])&&fmt.format(new Date(values[0])).replace('Sept','Sep')===day?values[0]:'';

 }
 const labels={
  'fcvolendam.nl':/<span class=["']subtitle orange["']>([^<]{1,50})<\/span>/i,
  'nac.nl':/<div class=["']page-header__date["']>([\s\S]{1,240}?)<\/div>/i,
  'sparta-rotterdam.nl':/<p class=["']datetime["']>([^<]{1,70})<\/p>/i
 };
 if(!Object.hasOwn(labels,domain))return '';
 const label=html.match(labels[domain])?.[1]?.replace(/<[^>]+>/g,' ').trim();
 const m=label?.match(/^(\d\d?)\s+([a-z]+)\.?\s+(\d{4})(?: - (\d\d):(\d\d))?$/i);
 if(!m)return '';
 const month='januari februari maart april mei juni juli augustus september oktober november december'.split(' ').findIndex(t=>t===m[2].toLowerCase()||t.slice(0,3)===m[2].toLowerCase())+1;
 if(!month)return '';
 const date=m[3]+'-'+String(month).padStart(2,'0')+'-'+m[1].padStart(2,'0');
 if(!iso(date+'T00:00:00Z'))return '';
 if(!m[4])return date;
 const wall=date+'T'+m[4]+':'+m[5]+':00';
 const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Amsterdam',dateStyle:'short',timeStyle:'medium'});
 const times=['+01:00','+02:00'].map(offset=>Date.parse(wall+offset)).filter(t=>Number.isFinite(t)&&formatter.format(t).replace(' ','T')===wall);
 return times.length===1?new Date(times[0]).toISOString():'';
}
// Treat first-party feed dates as metadata only for the exact canonical item.
// Never evaluate inline application code or use an index date for a different URL.
function indexMetadata(index,html,canonical){
 const rows=new Map();
 function add(raw,date){
  const url=canonical(raw,[index]);
  if(!url)return;
  const stamp=Number.isFinite(Date.parse(date))?new Date(date).toISOString():'';
  rows.set(url,rows.has(url)&&rows.get(url)!==stamp?'':stamp);
 }
 const teamIndex=index.url==='https://villarrealcf.es/en/noticias-primer-equipo/';
 if(teamIndex||index.url==='https://villarrealcf.es/en/actualidad/'){
  // The English overview uses language-relative links. Only dated news
  // entries with a matching article card are eligible, never the main menu.
  const cards=new Set([...html.matchAll(/<a class="group flex h-full flex-col no-underline" href="\/([a-z0-9-]+)\/"/g)].map(m=>m[1]));
  for(const [,slug,day] of html.replace(/\\"/g,'"').matchAll(/"slug":"([a-z0-9-]+)","title":.{1,450}?,"date":"(\d{4}-\d\d-\d\d)T/g)){
   if(teamIndex||cards.has(slug))add('https://villarrealcf.es/en/'+slug+'/',day);
  }
  return rows;
 }
 if(index.url==='https://www.cambuur.nl/nieuws/'){
  for(const [,dd,mm,yyyy,link] of html.matchAll(/<span class="a-date u-upper">(\d\d)-(\d\d)-(\d{4})<\/span>(?:<\/(?:span|div)>|\s)*<h3 class="m-article__title[^"]*">\s*<a href="([^"]+)"/gi)){
   const stamp=yyyy+'-'+mm+'-'+dd;
   if(Number.isFinite(Date.parse(stamp))&&new Date(stamp).toISOString().startsWith(stamp))add(link,stamp);
  }
 }
 if(index.url==='https://www.fcdenbosch.nl/feed/'){
  for(const [,item] of html.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
   const link=item.match(/<link>\s*([^<>]+?)\s*<\/link>/i)?.[1];
   const date=item.match(/<pubDate>\s*([^<>]+?)\s*<\/pubDate>/i)?.[1];
   if(link&&date)add(link,date);
  }
 }
 if(index.url==='https://www.brightonandhovealbion.com/latest-news-men'){
  const groups=new Map();
  for(const [,id,field,value] of html.matchAll(/\b([a-zA-Z0-9_$]{1,12})\.(slug|mediaType|publishDateTime)="([^"\\]{1,220})"/g)){
   const row=groups.get(id)||{};
   if(row[field]&&row[field]!==value)row.conflict=true;
   row[field]=value;groups.set(id,row);
  }
  for(const row of groups.values())if(!row.conflict&&row.mediaType==='Article'&&/^[a-z0-9-]+$/.test(row.slug||''))
   add('https://www.brightonandhovealbion.com/media-article/'+row.slug,row.publishDateTime);
 }
 if(index.url==='https://fcvolendam.nl/nieuws/'){
  for(const [,slug] of html.matchAll(/<a\s+href=(\/nieuws\/[a-z0-9-]+\/)(?=\s|>)/gi))add('https://fcvolendam.nl'+slug,'');
 }
 return rows;
}
function richText149(raw){
 if(!raw?.startsWith('{'))return '';
 const at=raw.indexOf('body:{nodeType:"document",data:{},content:[');
 if(at<0||at>1000)return '';
 const input=raw.slice(at);
 const start=input.indexOf('[');
 let level=0,quote=false;
 // Delimit just the document's content array, excluding the next card or tags.
 for(let i=start;i<input.length;i++){
  const ch=input[i];
  if(quote&&ch==='\\'){i++;continue;}
  if(ch==='"'){quote=!quote;continue;}
  if(quote)continue;
  if(ch==='[')level++;
  if(ch===']'&&--level===0){
   const lines=[];
   for(const [,literal] of input.slice(start,i).matchAll(/\{nodeType:"text",value:("(?:[^"\\]|\\.)*")(?=[,}])/g)){
    try{lines.push(JSON.parse(literal));}catch{return '';}
   }
   return lines.join(' ');
  }
 }
 return '';
}
function article149(domain,html,url){
 if(domain==='villarrealcf.es'){
  const slug=new URL(url).pathname.split('/').filter(Boolean).at(-1);
  const title=html.match(/<meta property="og:title" content="([^"]+)"/i)?.[1];
  if(!title||!html.includes('property="og:url" content="https://villarrealcf.es/'+slug+'/"')||
    !html.includes('property="article:published_time"'))return {body:''};
  const page=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||'';
  const paragraphs=[...page.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>m[1]).join(' ');
  if(paragraphs.replace(/<[^>]*>/g,'').trim().length>=300)return {title,body:paragraphs};
  // Isolated markup payloads only. Do not execute code or merge related stories.
  const bodies=[];
  for(const [,literal] of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)){
   try{
    const body=JSON.parse(literal);
    if(/^<(?:p|h2|h3)\b/i.test(body)&&/<\/p>/i.test(body))bodies.push(body);
   }catch{}
  }
  return {title,body:bodies.length===1?bodies[0]:''};
 }
 if(domain==='cambuur.nl'){
  const body=html.match(/<main\b[^>]*>[\s\S]*?<div class=["']m-text u-wysiwygLarge [^"']*["']>([\s\S]*?)<\/div>/i)?.[1];
  return {body:body||'',title:html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]};
 }
 if(domain==='fcvolendam.nl'){
  const body=html.match(/<div class=["']col-md-9 col-sm-12["']>\s*(<h1>[\s\S]*?)<\/div>/i)?.[1];
  return {body:body||''};
 }
 if(domain==='brightonandhovealbion.com'){
  const slug=new URL(url).pathname.split('/').filter(Boolean).at(-1);
  // Read a string literal only. Do not execute scripts or follow embedded references.
  for(const [,id,value] of html.matchAll(/\b([a-zA-Z0-9_$]{1,12})\.slug="([a-z0-9-]+)"/g)){
   if(value!==slug)continue;
   const start=html.indexOf(id+'.slug="'+slug+'"');
   const end=html.indexOf(id+'.slug=',start+12);
   const item=html.slice(start,end<0?start+250000:Math.min(start+250000,end));
   if(!item.includes(id+'.mediaType="Article"'))continue;
   const literal=item.split(id+'.articleBody=')[1]?.match(/^("(?:[^"\\]|\\.)*")/)?.[1];
   const rich=richText149(item.split(id+'.articleBody=')[1]);
   if(rich)return {body:rich,title:html.match(/<meta property="og:title" content="([^"]+)"/i)?.[1]};
   if(literal)try{return {body:JSON.parse(literal),title:html.match(/<meta property="og:title" content="([^"]+)"/i)?.[1]};}catch{}
  }
 }
 return null;
}
module.exports={article149,indexMetadata,published149,feeds,parse,scout,coverage,spread};
