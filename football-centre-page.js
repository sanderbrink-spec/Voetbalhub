'use strict';
const {labels,createCentre}=require('./sportmonks-centre');
const escape=v=>typeof v==='string'||Number.isFinite(v)?String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'):'';
function render({title,key,view,back,links=[],nav=[],tabs=[],rows=[],notice}){
 const chips=items=>items.length?'<nav>'+items.map(x=>'<a '+(x.active?'aria-current="page" ':'')+'href="'+escape(x.href)+'">'+escape(x.label)+'</a>').join('')+'</nav>':'';
 const competitions=Object.entries(labels).map(([k,label])=>({href:'?league='+k,label,active:key===k}));
 const cards=rows.map(({title,detail,stat,href})=>{
  const shirt=['squad','lineup','expected'].includes(view)&&Number.isSafeInteger(stat)&&stat>0&&stat<=999;
  const body='<div><strong>'+escape(title)+'</strong><small>'+escape(detail)+'</small></div><b'+(shirt?' class="shirt" aria-label="Rugnummer '+stat+'"':'')+'>'+escape(stat)+'</b>';
  return href?'<a class="item" href="'+escape(href)+'">'+body+'<span>›</span></a>':'<div class="item">'+body+'</div>';
 }).join('');
 return `<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 ${view==="live"&&!notice?'<meta http-equiv="refresh" content="60">':""}<title>${escape(title)} | Veldio</title><style>
 *{box-sizing:border-box}body{background:#07120f;color:#f1faf6;margin:auto;padding:20px 16px 40px;max-width:760px;font:16px/1.45 system-ui,sans-serif}
 header,.item{display:flex;align-items:center;gap:12px}header{justify-content:space-between}
 header strong,b,span{color:#54ed98}header strong{letter-spacing:.13em}h1{font-size:clamp(23px,6vw,32px);line-height:1.15;margin:24px 0 16px}
 a{color:inherit;text-decoration:none}a:focus-visible,a:hover{outline:2px solid #54ed98;outline-offset:-2px}
 nav{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}
 body>nav:first-of-type,body>nav:nth-of-type(2){flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin;padding:2px;white-space:nowrap}
 nav a[aria-current]{order:-1}main nav{padding-bottom:8px}nav a,header a{font-size:14px;padding:10px 12px;border-radius:12px;background:#172b23}nav a[aria-current]{background:#54ed98;color:#07120f;font-weight:700}
 section{background:#0e201a;border-radius:16px;overflow:hidden}.item{padding:15px 14px;border-bottom:1px solid #243b32;overflow-wrap:anywhere}.item div{flex:1;min-width:0}b{max-width:43%;text-align:right}span{font-size:22px}
 .shirt{width:46px;height:42px;display:grid;place-items:center;clip-path:polygon(32% 0,42% 9%,58% 9%,68% 0,100% 18%,91% 43%,78% 39%,78% 100%,22% 100%,22% 39%,9% 43%,0 18%);background:#54ed98;color:#07120f;font-size:13px;font-weight:800}
 small,footer,p{display:block;color:#aac0b6;margin-top:5px}footer{margin-top:22px;font-size:13px}
 </style><header>${back?'<a href="'+escape(back)+'">‹ Terug</a>':''}<strong>VELDIO</strong><a href="">Vernieuwen ↻</a></header>
 ${chips(competitions)}${chips(links)}${chips(nav)}
 <main><h1>${escape(title)}</h1>${chips(tabs)}
 ${notice?'<p>'+escape(notice)+'</p>':''}
 <section>${cards}</section>${!cards&&!notice?'<p>Geen gegevens beschikbaar voor deze selectie.</p>':''}</main>
 <footer>Sportmonks Football API · Nederlandse tijd · Gegevens kunnen vertraagd zijn.</footer></html>`;
}
const page=createCentre({token:process.env.SPORTMONKS_API_TOKEN?.trim(),sourceBody:require('./football-data47').sourceBody});
async function serve(res,query){
 let model;
 try{model=await page(query);}
 catch{model={title:'Voetbalcentrum',notice:'Gegevens tijdelijk niet beschikbaar. Kies een competitie of vernieuw de pagina.'};}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"});
 res.end(render(model));
}
module.exports={serve,render};

// Authenticated post-deploy check. Counts only. Exercise the same navigation as the app.
async function inspectCentre(report){
 if(report.status!=='complete'||!process.env.SPORTMONKS_API_TOKEN)return;
 const start=Date.now();
 for(const league of report.leagues){
  const key=Object.keys(labels).find(k=>require('./sportmonks-football').LEAGUES[k]===league.id);
  if(!key||Date.now()-start>23000)continue;
  const counts=league.centre={};
  async function visit(name,href){
   if(!href||Date.now()-start>23000)return;
   try{
    const model=await page(new URLSearchParams(href));
    counts[name]=model.rows.length;
    if(Object.keys(model.coverage).length)counts[name+' bron']=model.coverage;
    return model;
   }catch{counts[name]='unavailable';}
  }
  const main=await visit('schedule','?league='+key);
  if(!main)continue;
  if(key!=='premierleague'){
   await visit('Seizoensprognose',main.nav.find(x=>x.label==='Seizoensprognose')?.href);
   await visit('Bekerschema',main.nav.find(x=>x.label==='Bekerschema')?.href);
   continue;
  }
  for(const item of main.nav)await visit(item.label,item.href);
  const game=await visit('game',main.rows[0]?.href);
  for(const item of game?.tabs||[])await visit(item.label,item.href);
  const club=await visit('club',game?.rows[1]?.href);
  for(const item of club?.tabs||[]){
   const detail=await visit(item.label,item.href);
   if(item.label==='Selectie')await visit('player',detail?.rows[0]?.href);
  }
 }
}
module.exports.inspectCentre=inspectCentre;
