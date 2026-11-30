'use strict';
// Restricted evidence compiler. No generative text is ever inserted into the
// article. The model chooses among independently built complete variants.
// Unknown evidence shapes fail closed; this is not a general news writer.
function bank(c){
 const facts=Array.isArray(c?.facts)?c.facts:[];
 const text=facts.join('\n');
 const entries=[];
 const add=(headline,standfirst,body)=>{entries.push({id:'A'+(entries.length+1),draft:{headline,standfirst,body}});};
 const one=re=>{const rows=facts.map(f=>re.exec(f)).filter(Boolean);return rows.length===1?rows[0]:null;};
 if(c.kind==='score_update'){
  const m=c.match;
  if(!m||!Number.isInteger(m.homeScore)||!Number.isInteger(m.awayScore)||m.homeScore+m.awayScore!==1)return [];
  const h=m.homeTeam,a=m.awayTeam,score=m.homeScore+'-'+m.awayScore,w=m.homeScore===1?h:a,l=m.homeScore===1?a:h;
  if(![h,a].every(s=>typeof s==='string'&&s.trim())||!facts.includes(h+' – '+a+' eindigde in '+score+'.'))return [];
  const goal=one(/^Volgens de Sportmonks-wedstrijdregistratie viel in minuut (\d+(?:\+\d+)?) een (doelpunt|benutte strafschop) van (.+?), waarna de stand (0-1|1-0) was\. De Sportmonks-participantregistratie koppelt (.+?) als doelpuntenmaker aan (.+?)\.$/);
  if(!goal||goal[3]!==goal[5]||goal[4]!==score||goal[6]!==w)return [];
  // Preserve the registered minute, player and penalty classification exactly.
  const minute=goal[1],name=goal[3],penalty=goal[2]==='benutte strafschop';
  const event=penalty?name+' benutte in minuut '+minute+' een strafschop, het enige doelpunt van het duel.':name+' maakte in minuut '+minute+' het enige doelpunt van de wedstrijd.';
  const cards=facts.filter(f=>/\b(?:rode kaart|tweede gele kaart)\b/.test(f));
  const cardSentences=[];
  for(const f of cards){
   const card=/^Volgens de Sportmonks-wedstrijdregistratie kreeg (.+?) (een tweede gele kaart|een directe rode kaart|een rode kaart) in minuut (\d+(?:\+\d+)?)\.$/.exec(f);
   if(!card)return [];
   cardSentences.push(card[1]+' kreeg in minuut '+card[3]+' '+card[2]+'.');
  }
  // Unknown significant incidents must not disappear from the report.
  if(/\b(?:VAR|miste .*strafschop|onderbrak .*aanval)\b/i.test(text))return [];
  const stat=kind=>{
   const prefix='Sportmonks registreerde voor '+h+' ';
   const mid=' en voor '+a+' ';
   const end=' bij '+kind+'.';
   const row=facts.find(f=>f.startsWith(prefix)&&f.endsWith(end)&&f.includes(mid));
   if(!row)return null;
   const [x,y]=row.slice(prefix.length,-end.length).split(mid);
   return /^\d+$/.test(x)&&/^\d+$/.test(y)?{home:Number(x),away:Number(y)}:null;
  };
  const shots=stat('schoten'),target=stat('schoten op doel');
  const losingShots=shots&&(l===h?shots.home:shots.away),winningShots=shots&&(w===h?shots.home:shots.away);
  const statSentence=target?h+' kwam tot '+target.home+' schoten op doel, '+a+' tot '+target.away+'.':null;
  const result=m.homeScore===1?h+' won in eigen huis met '+score+' van '+a+'.':a+' won op bezoek bij '+h+'; de eindstand was '+score+'.';
  const incidentParagraph=[event,...cardSentences].join(' ');
  if(shots&&losingShots>=12&&losingShots>=2*winningShots){
   const intro=result+' '+l+' noteerde '+losingShots+' schoten, tegenover '+winningShots+' voor '+w+'.';
   add(w+' wint bij '+l+' met minder schoten',intro,[incidentParagraph+(statSentence?' '+statSentence:'')]);
  }
  add(w+' wint van '+l+' door één doelpunt',result,[incidentParagraph,...(statSentence?[statSentence]:[])]);
  add(name+' bezorgt '+w+' de overwinning tegen '+l,result,[incidentParagraph,...(statSentence?[statSentence]:[])]);
  return entries;
 }
 if(c.kind==='announcement'&&c.primaryAuthority==='club_decision'){
  // Only this exact supported appointment evidence shape. No assumptions
  // about sporting ambitions, chronology, dates or club relationships.
  const appointed=one(/^(.+?) heeft (.+?) aangesteld als nieuwe trainer\.$/);
  const contract=one(/^De (\d+)-jarige Nederlander tekent een contract tot ([a-z]+ \d{4})\.$/);
  const assistant=one(/^Afgelopen seizoen was (.+?) assistent-trainer bij (.+?)\.$/);
  const successor=one(/^Hij volgt de naar (.+?) vertrokken (.+?) op\.$/);
  const career=one(/^Zijn trainerscarrière startte (.+?) bij (.+?), waarna hij naar (.+?) vertrok\.$/);
  const next=one(/^Na het avontuur in België trok de trainer terug naar Nederland waar hij aan de slag ging bij (.+?)\.$/);
  if(!appointed||!contract||!assistant||!successor||!career||!next)return [];
  const [,club,name]=appointed;
  if(!name.endsWith(' '+assistant[1])||assistant[1]!==career[1])return [];
  const surname=assistant[1];
  const intro=club+' bevestigt de aanstelling van '+name+' als trainer. Hij tekent tot '+contract[2]+'.';
  const age='De '+contract[1]+'-jarige Nederlander is de opvolger van '+successor[2]+', die volgens de bekendmaking van '+club+' naar '+successor[1]+' is vertrokken.';
  const last='Afgelopen seizoen was '+surname+' assistent-trainer bij '+assistant[2]+'.';
  const first=surname+' begon zijn loopbaan als trainer bij '+career[2]+'. Daarna ging hij in België aan de slag bij '+career[3]+'.';
  const later='Na die periode in België ging hij in Nederland aan de slag bij '+next[1]+'.';
  add(name+' wordt de nieuwe trainer van '+club,intro,[age,first,later+' '+last]);
  add(club+' stelt '+name+' aan als trainer',intro,[age,last+' '+later,first]);
  // Only add a long format if each paragraph can stand on its own.
  return entries;
 }
 return [];
}
function select(entries,choice){
 if(!Array.isArray(entries)||typeof choice!=='string')return null;
 const selected=entries.find(x=>x.id===choice);
 return selected?JSON.parse(JSON.stringify(selected.draft)):null;
}
module.exports={bank,select};
