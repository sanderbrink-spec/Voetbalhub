'use strict';
// Positions are schematic province locations. Articles follow the clubs involved.
const regionalNews = (() => {
 const provinces = [
  ['Groningen',78,10,['FC Groningen']],
  ['Friesland',50,12,['SC Heerenveen','SC Cambuur']],
  ['Drenthe',77,28,['FC Emmen']],
  ['Overijssel',75,44,['FC Twente','Heracles Almelo','Go Ahead Eagles','PEC Zwolle']],
  ['Flevoland',53,36,['Almere City','Almere City FC']],
  ['Gelderland',65,60,['NEC','N.E.C.','Vitesse','De Graafschap']],
  ['Utrecht',40,56,['FC Utrecht','Jong FC Utrecht']],
  ['Noord-Holland',28,34,['Ajax','Jong Ajax','AZ','Jong AZ','Telstar','FC Volendam']],
  ['Zuid-Holland',21,61,['Feyenoord','Sparta Rotterdam','Excelsior','ADO Den Haag','FC Dordrecht']],
  ['Zeeland',13,82,['HSV Hoek']],
  ['Noord-Brabant',44,78,['PSV','Jong PSV','FC Eindhoven','FC Den Bosch','Willem II','Helmond Sport','NAC Breda','TOP Oss','RKC Waalwijk']],
  ['Limburg',67,90,['Fortuna Sittard','Roda JC','Roda JC Kerkrade','VVV-Venlo','MVV Maastricht']]
 ];
 const names=new Map(provinces.flatMap(([province,,,clubs])=>clubs.map(club=>[club.toLowerCase(),province])));
 function group(articles){
  const groups=new Map(provinces.map(([name])=>[name,[]]));
  const seen=new Set();
  for(const a of articles){
   if(a?.status!=='published'||!a.id||seen.has(a.id))continue;
   seen.add(a.id);
   const regions=new Set([a.match?.homeTeam,a.match?.awayTeam].map(team=>names.get(String(team).trim().toLowerCase())));
   for(const region of regions)if(region)groups.get(region).push(a);
  }
  return groups;
 }
 function view(articles,selected,renderNews){
  const groups=group(articles);
  const buttons=provinces.map(([name,x,y])=>{
   const count=groups.get(name).length;
   return '<button type="button" data-province="'+name+'" aria-pressed="'+(selected===name)+'" style="position:absolute;left:'+x+'%;top:'+y+'%;transform:translate(-50%,-50%);padding:4px;border-radius:6px;background:#163529;font-size:12px">'+name+' ('+count+')</button>';
  }).join('');
  return '<details'+(selected?' open':'')+'><summary>Voetbalnieuws per provincie</summary><p>Wedstrijden van clubs uit de gekozen provincie.</p><div aria-label="Schematische provinciekaart" style="position:relative;height:330px">'+buttons+'</div>'+
    (groups.has(selected)?renderNews(groups.get(selected),'Nog geen artikelen voor '+selected):'')+'</details>';
 }
 return {group,view};
})();
if(typeof module!=='undefined')module.exports=regionalNews;
