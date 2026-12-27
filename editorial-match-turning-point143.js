'use strict';

const {goalFacts,goalSequenceIssues}=require('./editorial-chronology139');
const plain=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

function checkedGoals(record={}){
 const facts=record.verifiedFacts||[], match=record.match;
 if(record.articleKind!=='match_report'||!match||!Array.isArray(facts)||
    facts[0]!==match.homeTeam+' – '+match.awayTeam+' eindigde in '+match.homeScore+'-'+match.awayScore+'.')return [];
 const goals=facts.flatMap((f,i)=>{
  if(typeof f!=='string'||!f.startsWith('Volgens de Sportmonks-wedstrijdregistratie viel in minuut '))return [];
  const [goal]=goalFacts({verifiedFacts:[f]});
  return goal?[{...goal,id:'F'+(i+1),penalty:f.includes('een benutte strafschop van '),ownGoal:f.includes('een eigen doelpunt van ')}]:[];
 });
 return goals.length===match.homeScore+match.awayScore&&!goalSequenceIssues(record,goals).length?goals:[];
}

function leadContext(record={}){
 const events=checkedGoals(record), last=events.at(-1);
 if(!last||last.home===last.away)return null;
 const direction=Math.sign(last.home-last.away);
 const idx=events.findLastIndex(e=>Math.sign(e.home-e.away)!==direction)+1;
 const decisive=events[idx], previous=events[idx-1], opener=events[0];
 const groups=new Map();
 for(const e of events){
  if(e.ownGoal)continue;
  const fact=record.verifiedFacts[Number(e.id.slice(1))-1];
  if(!fact.includes(' koppelt '+e.player+' als doelpuntenmaker aan '+(direction>0?record.match.homeTeam:record.match.awayTeam)+'.'))continue;
  const key=plain(e.player);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(e);
 }
 const hatTrick=[...groups.values()].find(group=>group.length===3);
 return {decisive,previous,opener,hatTrick:hatTrick||null,
  canceledEarlyPenalty:idx>0&&opener.penalty&&opener.minute<=30&&Math.sign(opener.home-opener.away)===direction};
}

function leadIssue(record,draft={}){
 const lead=leadContext(record);
 if(!lead?.canceledEarlyPenalty)return null;
 const headline=plain(draft.headline);
 if(!/\b(?:wint|verslaat|klopt|beslist)\b[^.!?]{0,80}\b(?:na|door|dankzij) (?:een |de )?(?:vroege|eerste) (?:strafschop|penalty)\b/.test(headline))return null;
 return 'De kop gebruikt de vroege strafschop als invalshoek voor de zege, maar de tegenstander maakte daarna gelijk. Kies een sterker bewezen feit, bijvoorbeeld '+lead.decisive.id+' (definitieve voorsprong), of apart bewezen sportieve inzet.';
}

const smallNumbers={een:1,twee:2,drie:3,vier:4,vijf:5,zes:6,zeven:7,acht:8,negen:9,tien:10};
function repairSameHalfInterval(record,draft){
 const events=checkedGoals(record);
 if(!events.length||!Array.isArray(draft?.body))return draft;
 const nameIn=(text,player)=>new RegExp('(?:^|[^\\p{L}\\p{N}])'+escape(plain(player))+'(?![\\p{L}\\p{N}])','u').test(plain(text));
 const absolute=(text,min)=>new RegExp('\\b(?:minuut '+min+'|'+min+'(?:e|ste|de) minuut)(?![\\d+])','i').test(text);
 let changed=false;
 const body=draft.body.map(paragraph=>{
  if(typeof paragraph!=='string')return paragraph;
  const sentences=paragraph.split(/(?<=[.!?])\s+/u);
  const updated=sentences.map((sentence,i)=>{
   const phrase=/^(?:Slechts )?(een|twee|drie|vier|vijf|zes|zeven|acht|negen|tien|[1-9]|10) minut(?:en|e) later\s+(?=(?:verdubbelde|vergrootte|scoorde|maakte|benutte|bracht)\b)/i.exec(sentence);
   if(!i||!phrase||/\b(?:na (?:de )?(?:rust|pauze)|blessuretijd|tweede helft|voor rust|(?:minuut \d+|\d+(?:e|ste|de) minuut))\b/i.test(sentence))return sentence;
   const gap=smallNumbers[plain(phrase[1])]||Number(phrase[1]), prior=sentences[i-1];
   const pairs=events.slice(0,-1).flatMap((before,j)=>{
    const after=events[j+1];
    return !before.extra&&!after.extra&&after.minute<=90&&
     (before.minute<=45)===(after.minute<=45)&&
     after.minute-before.minute===gap&&absolute(prior,before.minute)&&nameIn(prior,before.player)&&
     nameIn(sentence,after.player)&&!absolute(sentence,after.minute)?[after]:[];
   });
   if(pairs.length!==1)return sentence;
   changed=true;
   return 'In de '+pairs[0].minute+'e minuut '+sentence.slice(phrase[0].length);
  });
  return updated.some((s,i)=>s!==sentences[i])?updated.join(' '):paragraph;
 });
 return changed?{...draft,body}:draft;
}
module.exports={checkedGoals,leadContext,leadIssue,repairSameHalfInterval};
