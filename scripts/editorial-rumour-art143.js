'use strict';
const covers={
 mysterie:['aa30393dc7ea97a316a493b09f240f288934ce9c8e6d3d987de3c3f21b4aabf3','Een speler met een vraagteken op zijn rug in de spelerstunnel.'],
 radar:['b9f55abc9d6423f492777f85d76c86247a5e251c3dbc3b1337f8eb9aee3e6d0c','Een voetballer in het midden van een scoutingradar.'],
 gesprekken:['2fca3693cdc47b268caaffc9b8e0c5b5f0561de64e921e5486b12215bd47d83c','Een gesloten map, een pen en de Veldio-bal in een lege bestuurskamer.'],
 vertrek:['30a6d730b2835476ea34665d54d25c1b422ffbcd8dbbd5a2bcb9b3d5024d0c76','Een sporttas met voetbalschoenen op een vliegveld.']
};

// Draft suggestion only. Never infer travel from figurative "op weg naar".
function suggestCover(item){
 if(item?.status!=='veelbesproken'||item.transferStatus!=='rumour'||!item.draft)return null;
 const count=subject=>new Set(item.sources.filter(s=>s.counted&&s.subject===subject).map(s=>s.domain)).size;
 const id=count('vertrek')>=2?'vertrek':count('gesprekken')>=2?'gesprekken':
  count('radar')>=1?'radar':'mysterie';
 const [sha256,description]=covers[id];
 return {id,file:'public/rumours143/'+id+'.webp',sha256,generated:true,credit:'Veldio',
  caption:'AI-illustratie bij een onbevestigd transfergerucht. '+description,
  publicationAllowed:false};
}
module.exports={suggestCover,covers};
