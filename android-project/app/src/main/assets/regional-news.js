'use strict';
// Positions are schematic province locations. Articles follow the clubs involved.
const regionalNews = (() => {
 const provinces = [
  ['Groningen',79,6,['FC Groningen']],
  ['Friesland',42,9,['SC Heerenveen','SC Cambuur']],
  ['Drenthe',79,20,['FC Emmen']],
  ['Overijssel',79,40,['FC Twente','Heracles Almelo','Go Ahead Eagles','PEC Zwolle']],
  ['Flevoland',55,30,['Almere City','Almere City FC']],
  ['Gelderland',73,55,['NEC','N.E.C.','NEC Nijmegen','Vitesse','De Graafschap']],
  ['Utrecht',40,48,['FC Utrecht','Jong FC Utrecht']],
  ['Noord-Holland',20,36,['Ajax','Jong Ajax','AZ','AZ Alkmaar','Jong AZ','Telstar','FC Volendam']],
  ['Zuid-Holland',21,61,['Feyenoord','Sparta Rotterdam','Excelsior','ADO Den Haag','FC Dordrecht']],
  ['Zeeland',16,75,['HSV Hoek']],
  ['Noord-Brabant',50,79,['PSV','Jong PSV','FC Eindhoven','FC Den Bosch','Willem II','Helmond Sport','NAC Breda','TOP Oss','RKC Waalwijk']],
  ['Limburg',72,92,['Fortuna Sittard','Roda JC','Roda JC Kerkrade','VVV-Venlo','MVV Maastricht']]
 ];
 const names=new Map(provinces.flatMap(([province,,,clubs])=>clubs.map(club=>[club.toLowerCase(),province])));
 function group(articles){
  const groups=new Map(provinces.map(([name])=>[name,[]]));
  const seen=new Set();
  for(const a of articles){
   if(a?.status!=='published'||a.feedState==='archived'||!a.id||seen.has(a.id))continue;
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
   return '<button type="button" data-province="'+name+'" aria-pressed="'+(selected===name)+'" style="white-space:nowrap;box-sizing:border-box;min-width:0;width:auto;line-height:1.3;position:absolute;left:clamp(62px,'+x+'%,100% - 62px);top:'+y+'%;transform:translate(-50%,-50%);padding:4px;border-radius:6px;background:#163529;font-size:12px">'+name+' ('+count+')</button>';
  }).join('');
  return '<style>@media(max-width:420px){.regional-list143{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;height:auto!important}.regional-list143 button[data-province]{position:static!important;transform:none!important;white-space:normal!important;min-height:44px;overflow-wrap:anywhere}}</style><details'+(selected?' open':'')+'><summary>Voetbalnieuws per provincie</summary><p>Wedstrijden van clubs uit de gekozen provincie.</p><div class="regional-list143" aria-label="Schematische provinciekaart" style="position:relative;height:500px">'+buttons+'</div>'+
    (groups.has(selected)?renderNews(groups.get(selected),'Nog geen artikelen voor '+selected):'')+'</details>';
 }
 return {group,view};
})();
if(typeof module!=='undefined')module.exports=regionalNews;
