'use strict';
const $ = id => document.getElementById(id);
const M = window.DeskModel;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let items = [], visible = [], activeFilter = 'all', selected = null, published = false, publishing = false;
let loadedOnce = false, serverClockOffset = 0, recoveryNotice = '', generating = false;
let ownRecords=[],savedRecord=null,lastSavedSnapshot='',saving=false;
const queueNow = () => Date.now() + serverClockOffset;
const fields = ['category','headline','standfirst','body','fact1','fact2','extraFacts','source1','source2','extraSources','reviewNotes','imageUrl','imageSource','imageCredit','imageRights','homeTeam','awayTeam','homeScore','awayScore','playedAt'];
const textChecks = ['sourceCheck','factCheck','duplicateCheck','languageCheck'];
const imageChecks = ['kitCheck','identityCheck','aiDisclosure'];
const factCheckIds=['resultVerified','namesVerified','dateVerified','timelineVerified'];
const draftKey = 'voetbalhubDeskWorkingDraftV2';
function safeLink(value) { return M.host(value) ? value : ''; }
async function request(path, options = {}) {
  let response;
  try { response = await fetch(path, {cache:'no-store', ...options, signal:AbortSignal.timeout(30000)}); }
  catch { throw Error('Geen antwoord binnen 30 seconden. Je bewerking blijft bewaard; probeer opnieuw.'); }
  let data;
  try { data = await response.json(); } catch { throw Error('De server gaf geen geldig antwoord. Probeer opnieuw.'); }
  if (!response.ok) throw Error(data.error || `Aanvraag mislukt (${response.status}).`);
  return data;
}
function preferences() {
  return {hours:$('ageWindow').value === 'all' ? 'all' : Number($('ageWindow').value),undated:$('includeUndated').checked,rss:$('includeRss').checked,english:$('includeEnglish').checked,search:$('searchDrafts').value,filter:activeFilter,sort:$('queueSort').value};
}
try {
  const p = JSON.parse(localStorage.getItem('voetbalhubDeskSettings') || '{}');
  if (p.ageWindow === 'all' || [24,36,48,72,168].includes(Number(p.ageWindow))) $('ageWindow').value = p.ageWindow;
  for (const id of ['includeUndated','includeRss','includeEnglish']) if (typeof p[id] === 'boolean') $(id).checked = p[id];
} catch { $('settingsStatus').textContent = 'Standaardinstellingen actief; browseropslag niet beschikbaar.'; }
$('saveSettings').onclick = () => {
  const p=preferences();
  try { localStorage.setItem('voetbalhubDeskSettings',JSON.stringify({ageWindow:p.hours,includeUndated:p.undated,includeRss:p.rss,includeEnglish:p.english})); $('settingsStatus').textContent='Instellingen opgeslagen op dit apparaat.'; }
  catch { $('settingsStatus').textContent='Instellingen gelden deze sessie; bewaren is niet toegestaan door de browser.'; }
  renderQueue();
};
function showAllSelection() {
  $('ageWindow').value='all';
  ['includeUndated','includeRss','includeEnglish'].forEach(id=>$(id).checked=true);
  $('searchDrafts').value='';activeFilter='all';
}
function renderQueue(recoverEmpty=false) {
  const now=queueNow(), p=preferences();
  visible = M.queue(items, p, now);
  const hiddenReasons = {};
  for (const item of items) {
    const reason=M.excludedBy(item,p,now);
    if(reason)hiddenReasons[reason]=(hiddenReasons[reason]||0)+1;
  }
  const labels={date:'nieuwsvenster of ontbrekende brondatum',rss:'RSS-filter',english:'taalfilter',search:'zoekopdracht',type:'gekozen overzicht',invalid:'onvolledige gegevens'};
  const reasonText=Object.entries(hiddenReasons).map(([key,count])=>`${count} door ${labels[key]}`).join(' · ');
  if (recoverEmpty && items.length && !visible.length) {
    showAllSelection();visible=M.queue(items,preferences(),now);
    recoveryNotice=`Je vorige selectie verborg alle ${items.length} geladen concepten${reasonText ? ': '+reasonText : ''}. Alle opgeslagen concepten worden nu getoond. Oudere berichten zijn als archief gemarkeerd.`;
  }
  $('queueNotice').hidden=!recoveryNotice;
  $('queueNotice').textContent=recoveryNotice;
  $('showAllDrafts').hidden=!items.length || (!Object.keys(hiddenReasons).length && preferences().hours==='all');
  $('queueTools').hidden = !items.length;
  $('queueCount').textContent = `${visible.length} zichtbaar · ${items.length} geladen${!visible.length && reasonText ? ' · Verborgen: '+reasonText : ''} · ${visible.filter(x=>M.paragraphs(x).length).length} met artikeltekst · ${visible.filter(M.rssOnly).length} alleen broninformatie`;
  document.querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===activeFilter));
  $('queue').innerHTML = visible.length ? visible.map((x,i) => {
    const paragraphs=M.paragraphs(x), warnings=M.warnings(x), link=safeLink(x.source?.url || x.sourceUrl || ''), date=M.date(x);
    const ageLabel=!date?'Brondatum onbekend':date>now?'Toekomstige brondatum, controleren':now-date>36*3600000?'Archief · ouder dan 36 uur':'';
    return `<article class="card"><div class="queue-meta">${ageLabel ? `<span class="badge warn">${esc(ageLabel)}</span>` : ''}<span class="badge">${paragraphs.length?'Artikelconcept':'Nieuwsaanleiding'}</span><span class="badge">${esc(x.category||'Voetbal')}</span><span class="badge ${warnings.length?'warn':''}">${warnings.length} controlesignalen</span></div><h2>${esc(x.headline)}</h2><p class="muted">${date?new Date(date).toLocaleString('nl-NL'):'Brondatum onbekend'} · ${esc(M.host(link)||'Bron onbekend')}</p><p>${esc(x.standfirst||'Nog geen eigen intro geschreven.')}</p><p class="muted">${esc(x.sourcePolicy?.label || 'Bronbeleid nog beoordelen')} · ${paragraphs.length?'Artikeltekst nog beoordelen.':'Alleen broninformatie; schrijf een eigen artikel na feitencontrole.'}</p><details><summary>Controles en broninformatie</summary><p class="muted">Kwaliteitssignaal: ${esc(x.qualityReview?.qualityScore??'onbekend')}/100. Dit is geen feitencontrole.</p>${warnings.length?'<ul>'+warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul>':'<p>Geen automatische waarschuwingen. Handmatige controle blijft nodig.</p>'}<p>${esc(x.qualityReview?.leadReviewReason||x.verification_notes||'Controleer de oorspronkelijke bron en concrete feiten.')}</p>${link?`<p><a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Open oorspronkelijke bron ↗</a></p>`:''}${paragraphs.length?'<div class="article-text">'+paragraphs.map(p=>'<p>'+esc(p)+'</p>').join('')+'</div>':''}</details><button data-open="${i}" class="secondary">${paragraphs.length?'Bewerken en beoordelen':'Eigen artikel voorbereiden'}</button></article>`;
  }).join('') : '<div class="card">Geen concepten binnen deze selectie. Pas het nieuwsvenster of de filters aan.</div>';
  document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openItem(visible[Number(b.dataset.open)]));
}
$('load').onclick = async () => {
  const key=$('secret').value.trim();
  if (!key) { $('status').textContent='Vul eerst de redactiesleutel in.'; return; }
  $('load').disabled=true; $('status').textContent='Concepten ophalen…';
  try {
    const headers={Authorization:'Bearer '+key};
    const results=await Promise.allSettled([request('/inbox',{headers}),request('/editorial-drafts',{headers})]);
    if(results[1].status==='fulfilled'){ownRecords=results[1].value.items||[];renderOwnDrafts();}else{$('ownDraftStatus').textContent='Eigen artikelen konden niet worden geladen: '+results[1].reason.message;}
    if(results[0].status==='rejected')throw results[0].reason;
    const d=results[0].value;
    if (!Array.isArray(d.items)) throw Error('De server gaf geen conceptenlijst terug.');
    items=d.items;
    const serverTime=Date.parse(d.serverTime||'');
    serverClockOffset=Number.isFinite(serverTime)?serverTime-Date.now():0;
    recoveryNotice='';renderQueue(!loadedOnce);loadedOnce=true;
    $('status').textContent=`${items.length} concepten geladen om ${new Date().toLocaleTimeString('nl-NL')}. Publicatie blijft handmatig.`;
  } catch(e) { $('status').textContent=e.message; }
  finally { $('load').disabled=false; }
};
function applySelection(){recoveryNotice='';renderQueue();}
$('showAllDrafts').onclick=()=>{showAllSelection();recoveryNotice='Alle opgeslagen concepten worden getoond. Oudere berichten zijn als archief gemarkeerd.';renderQueue();};
$('searchDrafts').oninput=applySelection; $('queueSort').onchange=applySelection;
for (const id of ['ageWindow','includeUndated','includeRss','includeEnglish']) $(id).onchange=applySelection;
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{activeFilter=b.dataset.filter;applySelection();});
$('exportDrafts').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(visible,null,2)],{type:'application/json;charset=utf-8'}));
  const a=document.createElement('a'); a.href=url;a.download='voetbalhub-concepten-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('copyHeadlines').onclick=async()=>{try{await navigator.clipboard.writeText(visible.map(x=>x.headline).join('\n'));$('queueCount').textContent=`${visible.length} zichtbare koppen gekopieerd.`;}catch{$('queueCount').textContent='Kopiëren niet beschikbaar; gebruik JSON-export.';}};
function resetChecks() { [...textChecks,...imageChecks,...factCheckIds,'generationFactCheck'].forEach(id=>$(id).checked=false); }
function checkedFacts() {
  return [...new Set([$ ('fact1').value,$ ('fact2').value,...$('extraFacts').value.split(/\n+/)].map(f=>f.trim()).filter(Boolean))].slice(0,20);
}
function readMatch(){
 const values=Object.fromEntries(['homeTeam','awayTeam','homeScore','awayScore','playedAt'].map(id=>[id,$(id).value.trim()]));
 if(!Object.values(values).some(Boolean))return null;
 return {...values,homeScore:/^\d{1,2}$/.test(values.homeScore)?Number(values.homeScore):null,awayScore:/^\d{1,2}$/.test(values.awayScore)?Number(values.awayScore):null};
}
function sourceLinks(){return [...new Set([$ ('source1').value,$ ('source2').value,...$('extraSources').value.split(/\n+/)].map(s=>s.trim()).filter(Boolean))].slice(0,10);}
let transferCase=null;
function setTransfer(p){
 transferCase=p?.articleKind==='transfer_news'?p:null;
 $('transferReview').hidden=!transferCase;
 if(!transferCase)return;
 const t=p.transfer;
 $('transferTitle').textContent=t.player+' · '+t.club;
 $('transferDecision').value=p.transferStatus;
 $('transferDecision').disabled=!t.previousDraft;
 $('transferPicture').value=t.cover;
 $('transferWriting').value=p.journalismScore??'';
 $('transferTrust').value=p.reliabilityScore??'';
 $('transferScore').value=p.editorialScore??'';
 showTransferSources(t.sourceChecks);
}
function showTransferSources(checks=[]){
 if(!transferCase)return;
 const previous=new Map(transferChecks().map(s=>[s.url,s]));
 for(const s of checks)previous.set(s.url,s);
 $('transferSources').replaceChildren();
 for(const url of sourceLinks()){
  const prior=previous.get(url)||{};
  const row=document.createElement('fieldset');
  row.dataset.link=url;
  row.innerHTML='<legend></legend><label>Publicatietijd met tijdzone<input type="text" placeholder="2026-12-26T14:00:00+01:00"></label><label>Oorspronkelijke link<input type="url"></label><label>Onderwerp<select><option value="mysterie">Algemeen</option><option value="radar">Interesse</option><option value="gesprekken">Gesprekken</option><option value="vertrek">Reis</option></select></label><label><input type="checkbox"> Bron ondersteunt deze status</label>';
  row.querySelector('legend').textContent=url;
  const [stamp,origin,support]=row.querySelectorAll('input');
  stamp.value=prior.publishedAt||'';
  origin.value=prior.original||'';
  support.checked=prior.supports===true;
  row.querySelector('select').value=prior.subject||'mysterie';
  $('transferSources').append(row);
 }
}
function transferChecks(){
 return [...$('transferSources').children].map(row=>{
  const [stamp,origin,support]=row.querySelectorAll('input');
  return {url:row.dataset.link,original:origin.value.trim(),publishedAt:stamp.value.trim(),
   supports:support.checked,subject:row.querySelector('select').value};
 });
}
function transferFields(){
 if(!transferCase)return {};
 return {articleKind:'transfer_news',transferStatus:$('transferDecision').value,
  transfer:{...transferCase.transfer,cover:$('transferPicture').value,sourceChecks:transferChecks()},
  journalismScore:Number($('transferWriting').value),editorialScore:Number($('transferScore').value),
  reliabilityScore:Number($('transferTrust').value)};
}
for(const id of ['source1','source2','extraSources'])$(id).addEventListener('change',()=>showTransferSources());
$('transferReview').addEventListener('input',()=>{
 if(!transferCase)return;
 resetChecks();updatePreflight();saveDraft();
});
function payload() {
  return {...transferFields(),approved:true,reviewNotes:$('reviewNotes').value.trim(),match:readMatch(),factChecks:Object.fromEntries(factCheckIds.map(id=>[id,$(id).checked])), category:$('category').value.trim()||'Voetbal',draft:{headline:$('headline').value.trim(),standfirst:$('standfirst').value.trim(),body:$('body').value.split(/\n\s*\n/).map(s=>s.trim()).filter(Boolean),why_it_matters:''},verifiedFacts:checkedFacts(),sources:sourceLinks().map(url=>({url})),imageUrl:$('imageUrl').value.trim(),imageSource:$('imageSource').value.trim(),imageCredit:$('imageCredit').value.trim(),imageRights:$('imageRights').value,imageReview:{kitVerified:$('kitCheck').checked,playerIdentityVerified:$('identityCheck').checked,aiDisclosureVerified:$('aiDisclosure').checked},editorialChecks:{originalSourceReviewed:$('sourceCheck').checked,claimsIndependentlyChecked:$('factCheck').checked,duplicateChecked:$('duplicateCheck').checked,languageChecked:$('languageCheck').checked}};
}
function preview() {
  const d=payload().draft;
  $('articlePreview').innerHTML=`<p class="muted">Volledig eigen artikel · ${savedRecord?.status==='published'?'gepubliceerd':savedRecord?.status==='approved'?'deze versie is goedgekeurd':'nog te beoordelen'}</p><h2>${esc(d.headline||'Nog geen kop')}</h2>${payload().reviewNotes?`<div class="card warn"><strong>Eindcontrole</strong><p>${esc(payload().reviewNotes)}</p></div>`:''}<p><strong>${esc(d.standfirst)}</strong></p>${d.body.map(p=>'<p>'+esc(p)+'</p>').join('')}${payload().match?`<h3>Vastgelegde wedstrijdfeiten</h3><p>${esc(payload().match.homeTeam)} – ${esc(payload().match.awayTeam)}<br>Eindstand thuis-uit: ${esc(payload().match.homeScore)}-${esc(payload().match.awayScore)}<br>Datum: ${esc(payload().match.playedAt)}</p>`:''}<h3>Gecontroleerde feiten</h3><ul>${checkedFacts().map(f=>'<li>'+esc(f)+'</li>').join('')}</ul><h3>Bronnen controleren</h3>${payload().sources.filter(s=>safeLink(s.url)).map(s=>`<p><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(M.host(s.url))} ↗</a></p>`).join('')}`;
}
function updatePreflight() {
  const p=payload(), issues=M.publicationIssues(p);
  $('preflight').innerHTML=`<strong>${issues.length?'Nog '+issues.length+' punten afronden':'Formulier compleet voor handmatige eindcontrole'}</strong>${issues.length?'<ul>'+issues.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'<p>De server controleert inhoud en dubbele publicatie opnieuw wanneer je publiceert.</p>'}<p class="muted">${p.draft.headline.split(/\s+/).filter(Boolean).length} woorden in de kop · ${p.draft.body.length} alinea’s · ${p.verifiedFacts.length} gecontroleerde feiten${M.requiresFlashscore(p.draft)?' · Flashscore-controle vereist':''}</p>`;
  $('publish').disabled=published||publishing||saving||issues.length>0||!approvalCurrent();
  $('approveServerDraft').disabled=published||publishing||saving;
  $('saveServerDraft').disabled=published||publishing||saving;
  $('generateDraft').disabled=!!transferCase||published||publishing||saving||generating;
  for(const id of [...fields,...textChecks,...imageChecks,'generationFactCheck'])$(id).disabled=published||publishing||saving||generating;
  if(savedRecord?.status==='approved'&&!approvalCurrent())$('reviewStatus').textContent='De tekst of controles zijn gewijzigd. Keur deze versie opnieuw goed.';
  preview();
}
function saveDraft() {
  if ($('editor').hidden || published) return;
  const values=Object.fromEntries(fields.map(id=>[id,$(id).value]));
  try {
    sessionStorage.setItem(draftKey,JSON.stringify({values,transferCase:transferCase?{...transferFields(),transfer:{...transferFields().transfer,sourceChecks:transferChecks().map(s=>({...s,supports:false}))}}:null,id:selected?.id||null,savedRecord:savedRecord?{id:savedRecord.id,revision:savedRecord.revision,status:savedRecord.status}:null,savedAt:new Date().toISOString()}));
    $('draftSaveStatus').textContent='Bewerking tijdelijk bewaard in dit browsertabblad. Sleutel en goedkeuringsvinkjes worden niet bewaard.';
    $('restoreDraft').hidden=false;
  } catch { $('draftSaveStatus').textContent='Bewerking kon niet worden bewaard. Houd deze pagina open totdat je klaar bent.'; }
}
function openItem(item, restoring=false) {
  if (publishing || generating || saving) return false;
  if (!$('editor').hidden && !published && !confirm('Open een ander concept? De huidige bewerking wordt vervangen.')) return false;
  setTransfer(null);selected=item; published=false;savedRecord=null;lastSavedSnapshot='';
  fields.forEach(id=>$(id).value=''); $('imageRights').value='not_needed';resetChecks();
  $('category').value=item.category||'Voetbal';$('headline').value=item.headline||'';$('standfirst').value=item.standfirst||'';$('body').value=M.paragraphs(item).join('\n\n');
  $('source1').value=safeLink(item.source?.url||item.sourceUrl||'');
  $('editor').hidden=false;$('articlePreview').hidden=true;
  $('generationStatus').textContent='Maakt een concept en herstelt zo nodig één keer de tekst. API-kosten kunnen ontstaan. Het concept blijft privé.';
  $('publishStatus').textContent='Controleer de feiten en schrijf uitsluitend eigen tekst. Er is niets gepubliceerd.';
  updatePreflight();if(!restoring)saveDraft();$('editor').scrollIntoView({behavior:'smooth',block:'start'});$('headline').focus({preventScroll:true});return true;
}
$('newDraft').onclick=()=>openItem({});
$('restoreDraft').onclick=()=>{
  try {
    const d=JSON.parse(sessionStorage.getItem(draftKey)||'null');if(!d?.values)return;
    if(!openItem({id:d.id},true))return;
    for (const id of fields) if(typeof d.values[id]==='string')$(id).value=d.values[id];
    setTransfer(d.transferCase);savedRecord=d.savedRecord||null;lastSavedSnapshot='';resetChecks();published=false;updatePreflight();$('publishStatus').textContent='Bewerking hersteld. Voer de controles opnieuw uit vóór publicatie.';
  } catch { $('draftSaveStatus').textContent='Geen herstelbare bewerking gevonden.'; }
};
try { $('restoreDraft').hidden=!sessionStorage.getItem(draftKey); } catch {}
for(const id of fields) $(id).addEventListener('input',()=>{if(published)return;resetChecks();updatePreflight();saveDraft();});
[...textChecks,...imageChecks,...factCheckIds].forEach(id=>$(id).onchange=updatePreflight);
$('previewToggle').onclick=()=>{$('articlePreview').hidden=!$('articlePreview').hidden;preview();};
$('cancel').onclick=()=>{if(publishing||generating||saving)return;saveDraft();$('editor').hidden=true;selected=null;};
$('publish').onclick=async()=>{
  if(publishing||published||generating||saving)return;
  const p=payload(),issues=M.publicationIssues(p),key=$('secret').value.trim();
  if(!approvalCurrent()){$('publishStatus').textContent='Keur eerst de huidige versie inhoudelijk goed met Goedkeuren voor de app.';return;}
  if(!key){$('publishStatus').textContent='Vul eerst de redactiesleutel in.';return;}
  if(issues.length){$('publishStatus').textContent='Publicatie geblokkeerd. Rond de bovenstaande punten af.';updatePreflight();return;}
  if(!confirm('Publiceer dit gecontroleerde artikel in de Veldio-app?'))return;
  publishing=true;updatePreflight();
  // Freeze the form while the exact reviewed payload is submitted.
  const controls=[...$('editor').querySelectorAll('input,textarea,select,button')];controls.forEach(e=>e.disabled=true);
  try {
    const d=await request('/publish',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({...p,editorialDraftId:savedRecord.id,expectedRevision:savedRecord.revision})});
    published=true;
    if(savedRecord){savedRecord={...savedRecord,status:'published'};ownRecords=ownRecords.map(r=>r.id===savedRecord.id?{...r,status:'published'}:r);renderOwnDrafts();}
    try{sessionStorage.removeItem(draftKey);}catch{}
    $('restoreDraft').hidden=true;
    $('publishStatus').textContent='Gepubliceerd. Artikel-ID: '+d.article.id;
    $('draftSaveStatus').textContent='Artikel gepubliceerd; tijdelijke bewerking verwijderd.';
    $('status').textContent='Publicatie geslaagd. Het artikel is beschikbaar voor de app.';
  }catch(e){$('publishStatus').textContent=e.message;}
  finally{publishing=false;controls.forEach(e=>e.disabled=false);updatePreflight();}
};

$("existingImageUrl").oninput=()=>{const url=$("existingImageUrl").value.trim(),preview=$("imagePreview");preview.replaceChildren();if(!safeLink(url)){preview.textContent="Voeg een HTTPS-fotolink toe om een voorbeeld te zien.";return}const img=document.createElement("img");img.alt="Voorbeeld van de gekozen foto";img.style.cssText="width:100%;max-height:260px;object-fit:cover;border-radius:12px";img.onerror=()=>{preview.textContent="Afbeelding kon niet geladen worden."};img.src=url;preview.appendChild(img)};
$("imageLoad").onclick=async()=>{try{const d=await request("/articles");const select=$("existingArticle");select.replaceChildren();for(const a of d.articles||[]){const option=document.createElement("option");option.value=a.id;option.textContent=a.headline;option.dataset.imageUrl=a.imageUrl||"";option.dataset.imageSource=a.imageSource||"";option.dataset.imageCredit=a.imageCredit||"";option.dataset.imageRights=a.imageRights||"cleared";select.appendChild(option)}$("imageLoading").textContent=(d.articles||[]).length+" artikelen beschikbaar";$("imageStatus").textContent="Kies een artikel en bekijk of er al een foto gekoppeld is.";select.onchange=()=>{const option=select.selectedOptions[0];if(!option)return;["existingKit","existingIdentity","existingDisclosure"].forEach(id=>$(id).checked=false);$("existingImageUrl").value=option.dataset.imageUrl||"";$("existingImageSource").value=option.dataset.imageSource||"";$("existingImageCredit").value=option.dataset.imageCredit||"";$("existingImageRights").value=["cleared","licensed"].includes(option.dataset.imageRights)?option.dataset.imageRights:"cleared";$("existingImageUrl").oninput();};select.onchange();}catch(e){$("imageStatus").textContent=e.message}};
$("existingArticle").closest("details").addEventListener("toggle",e=>{if(e.target.open&&!$("existingArticle").value)$("imageLoad").click()});
$("imageSave").onclick=async()=>{const id=$("existingArticle").value,key=$("secret").value.trim(),imageUrl=$("existingImageUrl").value.trim(),imageSource=$("existingImageSource").value.trim(),imageCredit=$("existingImageCredit").value.trim(),imageRights=$("existingImageRights").value;if(!id||!key||!imageUrl.startsWith("https://")||!imageSource||!imageCredit||!$("existingKit").checked||!$("existingIdentity").checked||!$("existingDisclosure").checked){$("imageStatus").textContent="Vul de redactiesleutel, beeldgegevens en alle controles in.";return}if(!confirm("Koppel deze goedgekeurde afbeelding aan het bestaande artikel?"))return;$("imageSave").disabled=true;try{const r=await fetch("/article-image",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify({approved:true,articleId:id,imageUrl,imageSource,imageCredit,imageRights,imageReview:{kitVerified:true,playerIdentityVerified:true,aiDisclosureVerified:true}})});const d=await r.json();if(!r.ok)throw Error(d.error||"Koppelen mislukt");$("imageStatus").textContent="Afbeelding gekoppeld. Ververs de app om het resultaat te zien."}catch(e){$("imageStatus").textContent=e.message}finally{$("imageSave").disabled=false}};

["existingImageUrl","existingImageSource","existingImageCredit","existingImageRights"].forEach(id=>$(id).addEventListener("input",()=>["existingKit","existingIdentity","existingDisclosure"].forEach(k=>$(k).checked=false)));

async function refreshService() {
  $('refreshService').disabled=true;
  try {
    const d=await request('/health');
    $('serviceStatus').textContent=(d.storage==='connected'?'Opslag verbonden. ':'Opslag tijdelijk niet bereikbaar; laden en publiceren zijn niet beschikbaar. ')+(d.aiConfigured?'AI-dienst ingesteld. ':'AI-dienst nog niet ingesteld. ')+(d.automaticSourceIngestion===false?'Automatische broninname staat uit. Maak een eigen concept uit gecontroleerde feiten.':'');
  } catch(e) { $('serviceStatus').textContent='Status niet beschikbaar. '+e.message; }
  finally { $('refreshService').disabled=false; }
}
$('refreshService').onclick=refreshService;
refreshService();
$('generateDraft').onclick=async()=>{
  if(generating||publishing||published||saving)return;
  const key=$('secret').value.trim(),topic=$('headline').value.trim();
  const facts=checkedFacts();
  const sourceUrls=sourceLinks();
  if(!key||!topic||new Set(facts).size<2||sourceUrls.length<2||sourceUrls.some(u=>!M.host(u))||new Set(sourceUrls.map(M.host)).size<2||!$('generationFactCheck').checked){
    $('generationStatus').textContent='Vul je redactiesleutel, onderwerp, twee verschillende gecontroleerde feiten en twee HTTPS-bronlinks van verschillende websites in. Bevestig de feitencontrole.';return;
  }
  if(($('body').value.trim()||$('standfirst').value.trim())&&!confirm('Vervang de huidige kop, intro en tekst door een nieuw AI-concept op basis van deze feiten?'))return;
  saveDraft();generating=true;
  const controls=[...$('editor').querySelectorAll('input,textarea,select,button')];controls.forEach(e=>e.disabled=true);
  $('generationStatus').textContent='AI-concept wordt gemaakt. Je huidige bewerking blijft bewaard.';
  try{
    const d=await request('/draft',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({topic,category:$('category').value.trim()||'Voetbal',facts,sourceUrls,match:readMatch(),reviewNotes:$('reviewNotes').value.trim()})});
    if(!d.draft||M.draftIssues(d.draft).length)throw Error('Geen volledig en bruikbaar concept ontvangen. Je vorige tekst blijft staan.');
    $('headline').value=d.draft.headline;$('standfirst').value=d.draft.standfirst;$('body').value=d.draft.body.join('\n\n');
    resetChecks();
    savedRecord=d.savedDraft||null;lastSavedSnapshot=JSON.stringify(payload());
    if(savedRecord){upsertOwnRecord(savedRecord);$('reviewStatus').textContent='Volledig concept op de server opgeslagen. Lees en controleer deze tekst vóór goedkeuring.';}
    saveDraft();preview();$('articlePreview').hidden=false;
    $('generationStatus').textContent='Nieuw concept gereed en tijdelijk bewaard. '+(d.draft.qualityReview?.revisionApplied?'De tekst is na de eerste controle gericht hersteld. ':'')+'De tekstcontroles zijn geslaagd; controleer de uiteindelijke feiten en bronnen vóór publicatie.';
    $('publishStatus').textContent=d.storageWarning||'AI-concept ontvangen. Nog niet goedgekeurd en niet gepubliceerd.';
  }catch(e){$('generationStatus').textContent=e.message;}
  finally{generating=false;controls.forEach(e=>e.disabled=false);updatePreflight();}
};

function approvalCurrent(){return savedRecord?.status==='approved'&&lastSavedSnapshot===JSON.stringify(payload());}
function upsertOwnRecord(record){ownRecords=[record,...ownRecords.filter(r=>r.id!==record.id)];renderOwnDrafts();}
function editorialScoreLine(payload) {
 const scores=[['Redactie',payload.editorialScore],['Journalistiek',payload.journalismScore],['Betrouwbaarheid',payload.reliabilityScore]]
  .filter(([,value])=>Number.isInteger(value)&&value>=0&&value<=100);
 return scores.length?'<p class="muted">'+scores.map(([label,value])=>label+' '+value+'/100').join(' · ')+'</p>':'';
}
function renderOwnDrafts(){
 $('ownDraftStatus').textContent=ownRecords.length?`${ownRecords.length} eigen artikelen opgeslagen. Volledige tekst, feiten en bronnen blijven bij ieder concept bewaard.`:'Nog geen volledige eigen artikelen opgeslagen. Maak een eigen artikel of herstel een bestaande bewerking en kies Concept opslaan.';
 $('ownDraftQueue').innerHTML=ownRecords.map((r,i)=>{
  const p=r.payload||{},d=p.draft||{};
  const label=r.status==='published'?'Gepubliceerd':r.status==='approved'?(M.factAuditIssues(p).length?'Aanvullende feitencontrole nodig':'Goedgekeurd voor de app'):'Inhoudelijk beoordelen';
  return `<article class="card"><span class="badge">${esc(label)}</span><h3>${esc(d.headline)}</h3><p>${esc(d.standfirst)}</p>${editorialScoreLine(p)}<details><summary>Volledige tekst lezen</summary><div class="article-text">${(d.body||[]).map(t=>'<p>'+esc(t)+'</p>').join('')}</div></details>${r.status==='published'?'<p class="muted">Dit artikel is beschikbaar voor de app.</p>'+ (p.articleKind==='transfer_news'&&p.transferStatus==='rumour'?'<button data-transfer-update="'+i+'">Clubreactie verwerken</button>':'')+'':`<button data-own-open="${i}">Lees en beoordeel</button>`}</article>`;
 }).join('');
 document.querySelectorAll('[data-transfer-update]').forEach(b=>b.onclick=()=>{
  const record=ownRecords[Number(b.dataset.transferUpdate)],original=record.payload;
  if(!openItem({category:'Transfers'},true))return;
  setTransfer({articleKind:'transfer_news',transferStatus:'denied',transfer:{
   player:original.transfer.player,club:original.transfer.club,cover:'radar',previousDraft:record.id,sourceChecks:[]}});
  updatePreflight();saveDraft();
 });
 document.querySelectorAll('[data-own-open]').forEach(b=>b.onclick=()=>openOwnRecord(ownRecords[Number(b.dataset.ownOpen)]));
}
function openOwnRecord(record){
 const p=record.payload||{},d=p.draft||{};
 if(!openItem({...d,category:p.category},true))return;
 savedRecord=record;selected={id:record.id,own:true};
 $('fact1').value=p.verifiedFacts?.[0]||'';$('fact2').value=p.verifiedFacts?.[1]||'';$('extraFacts').value=(p.verifiedFacts||[]).slice(2).join('\n');
 $('source1').value=p.sources?.[0]?.url||'';$('source2').value=p.sources?.[1]?.url||'';
 $('extraSources').value=(p.sources||[]).slice(2).map(s=>s.url).join('\n');$('reviewNotes').value=p.reviewNotes||'';
 for(const id of ['homeTeam','awayTeam','homeScore','awayScore','playedAt'])$(id).value=p.match?.[id]??'';
 $('matchFields').open=M.needsMatch(d);
 for(const id of ['imageUrl','imageSource','imageCredit','imageRights'])if(typeof p[id]==='string')$(id).value=p[id];
 setTransfer(p);
 if(record.status==='approved'){
  const mapping={sourceCheck:'originalSourceReviewed',factCheck:'claimsIndependentlyChecked',duplicateCheck:'duplicateChecked',languageCheck:'languageChecked'};
  factCheckIds.forEach(id=>$(id).checked=p.factChecks?.[id]===true);
  Object.entries(mapping).forEach(([id,key])=>$(id).checked=p.editorialChecks?.[key]===true);
  $('kitCheck').checked=p.imageReview?.kitVerified===true;$('identityCheck').checked=p.imageReview?.playerIdentityVerified===true;$('aiDisclosure').checked=p.imageReview?.aiDisclosureVerified===true;
 }
 lastSavedSnapshot=JSON.stringify(payload());
 $('reviewStatus').textContent=record.status==='approved'?'Deze opgeslagen versie is inhoudelijk goedgekeurd. Je kunt haar publiceren.':'Lees de volledige tekst, open de bronnen en voer de controles uit. Kies daarna Goedkeuren voor de app.';
 updatePreflight();$('articlePreview').hidden=false;saveDraft();
}
async function persistReviewedDraft(approve){
 if(saving||publishing||generating||published)return;
 const key=$('secret').value.trim(),p=payload();
 if(!key){$('reviewStatus').textContent='Vul eerst de redactiesleutel in.';return;}
 if(approve&&p.transfer)p.transfer.reviewedAt=new Date().toISOString();
 const issues=approve?M.publicationIssues(p):[];
 if(issues.length){$('reviewStatus').textContent='Goedkeuren geblokkeerd: '+issues.join(' ');return;}
 if(approve&&!confirm('Heb je de volledige tekst en feiten gecontroleerd en keur je deze versie goed voor publicatie in de app?'))return;
 saving=true;const controls=[...$('editor').querySelectorAll('input,textarea,select,button')];controls.forEach(e=>e.disabled=true);
 try{
  const d=await request('/editorial-drafts',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify({id:savedRecord?.id,expectedRevision:savedRecord?.revision,payload:p,approve})});
  savedRecord=d.record;if(transferCase)setTransfer(savedRecord.payload);lastSavedSnapshot=JSON.stringify(payload());upsertOwnRecord(savedRecord);saveDraft();
  $('reviewStatus').textContent=approve?'Deze versie is inhoudelijk goedgekeurd en op de server bewaard. Kies Publiceer in de app om haar live te zetten.':'Concept op de server opgeslagen. Je kunt dit artikel later opnieuw openen en beoordelen.';
 }catch(e){$('reviewStatus').textContent=e.message;}
 finally{saving=false;controls.forEach(e=>e.disabled=false);updatePreflight();}
}
$('saveServerDraft').onclick=()=>persistReviewedDraft(false);
$('approveServerDraft').onclick=()=>persistReviewedDraft(true);



// Deze handmatige intake maakt uitsluitend een SHA-gebonden beoordelingsdossier.
// Zonder GitHub-review, CI en nieuwe Render-release komt geen pending beeld in de app.
function addStadiumReviewExport(card,asset,image,slot){
 const details=document.createElement('details');
 const summary=document.createElement('summary');
 summary.textContent='Beoordeling vastleggen voor individuele vrijgave';details.appendChild(summary);
 const instructions=document.createElement('p');instructions.className='muted';
 instructions.textContent='Bekijk het volledige beeld. Vul een score, controlebevindingen en concrete rechtenonderbouwing in. Download het JSON-dossier voor gecontroleerde GitHub-vrijgave. Dit geeft nog niets automatisch vrij.';
 details.appendChild(instructions);
 const field=(label,type='text')=>{
  const lbl=document.createElement('label');lbl.textContent=label;
  const input=document.createElement(type==='textarea'?'textarea':'input');
  if(type!=='textarea')input.type=type;
  lbl.appendChild(input);details.appendChild(lbl);return input;
 };
 const reviewer=field('Naam van de onafhankelijke reviewer');
 const reviewedAt=field('Datum van beoordeling','date');
 const score=field('Beeldkwaliteit (8,5 tot 10)','number');
 score.min='8.5';score.max='10';score.step='0.1';score.placeholder='8.5';
 const notes=field('Beeldspecifieke bevindingen: stadion, publiek, context, spelling','textarea');
 const rights=field('Rechtenbewijs: herkomst, commercieel gebruik, merken/sponsors','textarea');
 const flags=[
  ['photorealism','Fotorealistische kwaliteit persoonlijk gecontroleerd'],
  ['clubNames','Clubnamen en spelling gecontroleerd'],
  ['stadiumContext','Thuisstadion, daglicht/publiek en wedstrijdcontext gecontroleerd'],
  ['rights','Afbeeldingsrechten, logo’s en sponsoren gecontroleerd'],
  ['aiNotDocumentary','AI-illustratie wordt niet als echte wedstrijdfoto gepresenteerd']
 ];
 const checks={};
 for(const [id,caption] of flags){
  const lbl=document.createElement('label');const cb=document.createElement('input');
  cb.type='checkbox';cb.style.width='auto';checks[id]=cb;
  lbl.appendChild(cb);lbl.appendChild(document.createTextNode(' '+caption));details.appendChild(lbl);
 }
 const confirmation=field('Typ letterlijk: Ik heb dit exacte beeld zelf gecontroleerd');
 const button=document.createElement('button');button.type='button';button.className='secondary';
 button.textContent='Download beoordelingsdossier (.json)';
 details.appendChild(button);
 const feedback=document.createElement('p');feedback.className='muted';feedback.setAttribute('role','status');
 details.appendChild(feedback);
 button.onclick=()=>{
  const rating=Number(score.value);
  const done=Object.values(checks).every(c=>c.checked);
  if(!image.dataset.previewUrl||!score.value||!Number.isFinite(rating)||rating<8.5||rating>10||
    reviewer.value.trim().length<3||!reviewedAt.value||
    notes.value.trim().length<30||rights.value.trim().length<40||!done||
    confirmation.value.trim()!=='Ik heb dit exacte beeld zelf gecontroleerd'){
   feedback.textContent='Niet compleet. Bekijk eerst het beveiligde beeld, controleer alle punten en vul concrete bewijsgegevens in.';return;
  }
  const review={assetId:asset.id,assetSha256:asset.sha256,club:slot.club,kind:slot.kind,
   score:rating,reviewer:reviewer.value.trim(),reviewedAt:reviewedAt.value,
   notes:notes.value.trim(),rightsEvidence:rights.value.trim(),
   humanConfirmation:confirmation.value.trim(),
   checked:Object.fromEntries(Object.entries(checks).map(([k,c])=>[k,c.checked]))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(review,null,2)+'\n'],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='veldio-review-'+asset.id+'.json';
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  feedback.textContent='Dossier gedownload. De redactie moet dit nog afzonderlijk in GitHub vrijgeven. Geen automatische goedkeuring.';
 };
 card.appendChild(details);
}

// Fase 78: protected staging-gallery. Pending files are never linked publicly.
const stadiumPreviewObjectUrls=new Set();
function clearStadiumPreviews(){
 for(const url of stadiumPreviewObjectUrls)URL.revokeObjectURL(url);
 stadiumPreviewObjectUrls.clear();
}
$('loadStadiumReview').onclick=async()=>{
 const key=$('secret').value.trim(),status=$('stadiumReviewStatus'),grid=$('stadiumReviewGrid');
 if(!key){status.textContent='Voer de redactiesleutel bovenaan in.';return;}
 $('loadStadiumReview').disabled=true;
 status.textContent='De 36 beeldvarianten worden gecontroleerd…';
 clearStadiumPreviews();grid.replaceChildren();
 try{
  const data=await request('/editorial/stadium-review74',{headers:{Authorization:'Bearer '+key}});
  const slots=Array.isArray(data.slots)?data.slots:[];
  if(slots.length!==36)throw Error('Onvolledige redactiebeeldbibliotheek; geen beelden vrijgeven.');
  status.textContent=slots.length+' beeldvarianten: '+(data.reviewPlan?.firstReview||0)+' ter beoordeling, '+(data.reviewPlan?.repairFirst||0)+' voor herstel en '+(data.reviewPlan?.approved||0)+' afzonderlijk vrijgegeven. Geen automatische goedkeuring.';
  const reviewNow=slots.filter(s=>s.pendingImages?.some(a=>a.reviewPriority==='first-review'));
  const repairLater=slots.filter(s=>s.pendingImages?.some(a=>a.reviewPriority==='repair-first'));
  const released=slots.filter(s=>s.state==='approved-for-use'&&s.approvedImages?.length);
  if(reviewNow.length+repairLater.length+released.length!==slots.length)throw Error('Onvolledige fasering; geen vrijgave toegestaan.');
  for(const [groupName,group] of [['Prioriteit 1: afzonderlijk beoordelen',reviewNow],['Prioriteit 2: eerst herstellen',repairLater],['Afzonderlijk goedgekeurd voor publicatie',released]]){
   const groupHeading=document.createElement('h3');groupHeading.textContent=groupName+' ('+group.length+')';grid.appendChild(groupHeading);
   for(const slot of group){
   const card=document.createElement('article');card.className='card';
   const heading=document.createElement('strong');heading.textContent=slot.club+' · '+(slot.kind==='preview'?'Voorbeschouwing':'Wedstrijdverslag');card.appendChild(heading);
   const caption=document.createElement('p');caption.className='muted';caption.textContent='Status: '+slot.state+' · '+(slot.kind==='preview'?'Leeg stadion, daglicht':'Volle tribunes, wedstrijdsfeer');card.appendChild(caption);
   const asset=Array.isArray(slot.pendingImages)?slot.pendingImages[0]:null;
   if(asset){
    const info=document.createElement('p');info.className='muted';
    info.textContent='Beeldscore minimaal '+asset.minQualityScore+' · rechtencontrole vereist';
    card.appendChild(info);
    if(asset.fullResolutionAssessment){
     const assessment=asset.fullResolutionAssessment;
     const review=document.createElement('p');review.className='muted';
     review.textContent='Beoordeeld op volledige resolutie · '+assessment.score.toLocaleString('nl-NL')+' / 10 · '+assessment.visualNote;
     card.appendChild(review);
     const rights=document.createElement('p');rights.className='warn';
     rights.textContent='Vrijgave geblokkeerd. '+assessment.rightsNote;
     card.appendChild(rights);
     const reference=document.createElement('a');reference.href=assessment.referenceUrl;
     reference.textContent='Bekijk de stadionreferentie';card.appendChild(reference);
    }else if(asset.preliminaryScreening){
     const preliminary=document.createElement('p');preliminary.className='muted';
     preliminary.textContent='Voorlopige beeldscreening: '+asset.preliminaryScreening.note+' Geen eindscore of rechtenvrijgave.';
     card.appendChild(preliminary);
    }
    const stage=document.createElement('p');stage.className='muted';
    stage.textContent=asset.reviewPriority==='first-review'?'Prioriteit 1: afzonderlijke eindcontrole vereist vóór publicatie.':'Prioriteit 2: eerst herstellen, vervolgens opnieuw beoordelen.';
    card.appendChild(stage);
    if(asset.reviewBlockReason){
     const block=document.createElement('p');block.className='warn';
     block.textContent='Niet vrijgeven: '+asset.reviewBlockReason;card.appendChild(block);
    }
    if(asset.knownIssue){
     const warning=document.createElement('p');warning.className='warn';
     warning.textContent='Extra controle ('+asset.knownIssue.level+'): '+asset.knownIssue.reason;
     card.appendChild(warning);
    }
    const show=document.createElement('button');show.type='button';show.className='secondary';show.textContent='Bekijk beveiligd beeld';card.appendChild(show);
    const image=document.createElement('img');image.alt='AI-stadionillustratie voor '+slot.club+', '+slot.kind;image.loading='lazy';
    image.style.cssText='width:100%;max-height:240px;object-fit:cover;border-radius:10px;display:none';
    card.appendChild(image);
    if(asset.canRequestApproval)addStadiumReviewExport(card,asset,image,slot);
    const message=document.createElement('p');message.className='muted';message.setAttribute('role','status');card.appendChild(message);
    show.onclick=async()=>{
     const secret=$('secret').value.trim();if(!secret){message.textContent='Redactiesleutel ontbreekt.';return;}
     show.disabled=true;message.textContent='Beveiligde afbeelding ophalen…';
     try{
      const response=await fetch(asset.reviewUrl,{headers:{Authorization:'Bearer '+secret},cache:'no-store',signal:AbortSignal.timeout(30000)});
      if(!response.ok||!response.headers.get('content-type')?.startsWith('image/webp'))throw Error('Afbeelding niet toegankelijk of integriteitscontrole mislukt.');
      const blob=await response.blob();
      if(blob.size<20000||blob.size>2000000)throw Error('Ongeldige bestandsgrootte.');
      if(image.dataset.previewUrl){URL.revokeObjectURL(image.dataset.previewUrl);stadiumPreviewObjectUrls.delete(image.dataset.previewUrl);}
      const localUrl=URL.createObjectURL(blob);stadiumPreviewObjectUrls.add(localUrl);
      image.dataset.previewUrl=localUrl;image.src=localUrl;image.style.display='block';
      message.textContent='Alleen bekijken. Nog niet goedgekeurd voor publicatie.';
     }catch(error){message.textContent=error.message||'Beeld niet beschikbaar.';}
     finally{show.disabled=false;}
    };
   }else if(slot.approvedImages?.length){
    const ready=slot.approvedImages[0];
    const stamp=document.createElement('p');stamp.className='good';
    stamp.textContent='Individueel vrijgegeven na controle · score '+ready.visualScore+' / 10 · '+ready.reviewer;
    card.appendChild(stamp);
    const pic=document.createElement('img');pic.alt='Vrijgegeven Veldio-illustratie '+slot.club;
    pic.loading='lazy';pic.src=ready.publicImageUrl;
    pic.style.cssText='width:100%;max-height:240px;object-fit:cover;border-radius:10px';card.appendChild(pic);
   }else{
    const msg=document.createElement('p');msg.className='warn';msg.textContent='Geen beeld beschikbaar voor controle.';card.appendChild(msg);
   }
   grid.appendChild(card);
   }
  }
 }catch(error){status.textContent='Laden mislukt: '+(error.message||'onbekende fout');}
 finally{$('loadStadiumReview').disabled=false;}
};
window.addEventListener('pagehide',clearStadiumPreviews);
