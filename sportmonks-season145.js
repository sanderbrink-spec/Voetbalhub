'use strict';
const valid=n=>Number.isSafeInteger(n)&&n>0;
const list=value=>Array.isArray(value)?value.filter(x=>x&&typeof x==='object'):[];
const decimal=new Intl.NumberFormat('nl-NL',{maximumFractionDigits:1});
function distribution(probs,count){
 if(!probs||typeof probs!=='object'||!valid(count))return null;
 const entries=Object.entries(probs).map(([k,p])=>[Number(k)+(Array.isArray(probs)?1:0),p]);
 if(!entries.length||entries.some(([i,p])=>!valid(i)||i>count||!Number.isFinite(p)||p<0))return null;
 const total=entries.reduce((sum,[,p])=>sum+p,0);
 if(Math.abs(total-1)>.02&&Math.abs(total-100)>2)return null;
 return {expected:entries.reduce((sum,[i,p])=>sum+i*p,0)/total,
  first:100*(entries.find(([i])=>i===1)?.[1]||0)/total};
}
function simulation(data,teams,league,season){
 if(data?.season_id!==season||data?.league_id!==league)return [];
 const names=new Map(list(teams).filter(t=>valid(t.id)&&t.name).map(t=>[t.id,t.name]));
 const group=list(data.teams);
 const ids=new Set(group.map(x=>x.team_id));
 if(ids.size!==group.length||ids.size<2)return [];
 const rows=[];
 for(const t of group){
  const name=names.get(t.team_id);
  const model=distribution(t.position_probs,group.length);
  if(!name||!model)continue;
  const chance=model.first>0&&model.first<.05?'<0,1':decimal.format(model.first);
  const projections=['Gemiddelde eindpositie '+decimal.format(model.expected)];
  const points=t.projected_points?.expected;
  if(Number.isFinite(points)&&points>=0)projections.push(decimal.format(points)+' punten verwacht');
  const mode=t.projected_finish?.mode;
  if(valid(mode)&&mode<=group.length)projections.push('Meest waarschijnlijke plek '+mode);
  rows.push({team:t.team_id,name,expected:model.expected,detail:projections.join(' · '),stat:chance+'% kans op plek 1'});
 }
 return rows.sort((a,b)=>a.expected-b.expected);
}
// Resolve IDs using only the subscribed provider. Absence of a label does not prove a title.
async function honours(t,read,known){
 const records=list(t.trophies).filter(x=>!x.participant_id||x.participant_id===t.id);
 const leagues=new Map(known);
 // Competition IDs are metadata, not proof of a winning finish.
 const labels={2:'Champions League',5:'Europa League',8:'Premier League',9:'Championship',24:'FA Cup',27:'League Cup',72:'Eredivisie',74:'Eerste Divisie',78:'KNVB Beker',1353:'Play-offs',2286:'Conference League'};
 const unknown=[...new Set(records.map(x=>x.league_id).filter(v=>valid(v)&&!leagues.has(v)))];
 for(const id of unknown.slice(0,5)){
  const league=await read('leagues/'+id,'seasons',21600).catch(()=>null);
  if(league?.id===id)leagues.set(id,league);
 }
 const rows=[];
 for(const x of records){
  const league=leagues.get(x.league_id);
  const season=list(league?.seasons).find(s=>s.id===x.season_id&&s.league_id===x.league_id);
  const competition=(x.league?.id===x.league_id?x.league?.name:null)||league?.name||x.league_name||x.name||x.trophy?.name||labels[x.league_id];
  const year=season?.name||x.season?.name||x.year;
  if(!competition&&!year)continue;
  rows.push({title:competition||'Erelijst',detail:[year,x.type?.name,x.position?'Positie '+x.position:null].filter(Boolean).join(' · '),stat:x.times??x.count??x.total,sort:season?.starting_at||String(year||'')});
 }
 const grouped=new Map();
 for(const x of rows){
  if(x.detail||x.stat!=null)continue;
  grouped.set(x.title,(grouped.get(x.title)||0)+1);
 }
 const named=rows.filter(x=>x.detail||x.stat!=null).sort((a,b)=>b.sort.localeCompare(a.sort));
 for(const [title,count] of grouped)named.push({title,detail:'Erelijst · seizoen niet geleverd',stat:count+'×'});
 return named;
}
module.exports={honours,simulation,distribution};
