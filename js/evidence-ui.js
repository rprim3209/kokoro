/* Adapter keeps all existing navigation/profile/scanner flows on one assessment. */
function evidenceProfile(){
  const p=typeof getActiveProfile==='function'?getActiveProfile():null;
  const tags=Array.isArray(p?.tags)?p.tags:(typeof appState!=='undefined'&&Array.isArray(appState.tags)?appState.tags:[]);
  return {
    category:p?.category||(typeof appState!=='undefined'?appState.profile:'adult')||'adult',
    pregnancy:p?.pregnancy===true,
    name:p?.name||'',
    subtitle:p?.subtitle||'',
    tags
  };
}
function evidenceResolve(id){if(id&&typeof id==='object'&&(id.id||id.name))return id;return typeof resolveProfileCabinetProduct==='function'?resolveProfileCabinetProduct(id):resolveCabinetProduct(id);}
function evidenceAssess(ids,candidate,slot){
  const unique=[...new Set(ids||[])];const products=unique.map(evidenceResolve).filter(Boolean);if(candidate&&!products.some(p=>p.id===candidate.id))products.push(candidate);
  const prof=evidenceProfile();
  const isFullCabinet=!candidate&&prof.category==='adult';
  const amIds=typeof appState!=='undefined'&&Array.isArray(appState.am)?appState.am.slice():[];
  const pmIds=typeof appState!=='undefined'?[
    ...(Array.isArray(appState.pm_a)?appState.pm_a:[]),
    ...(appState.useSkinCycling&&Array.isArray(appState.pm_b)?appState.pm_b:[]),
    ...(appState.useSkinCycling&&Array.isArray(appState.pm_c)?appState.pm_c:[])
  ]:[];
  return KokoroEvidence.assess({
    products,
    profile:prof,
    unresolved:unique.filter(id=>!evidenceResolve(id)),
    routineContext:isFullCabinet,
    amIds:isFullCabinet?amIds:(slot==='am'&&candidate?[candidate.id,...amIds]:amIds),
    pmIds:isFullCabinet?pmIds:(slot==='pm'&&candidate?[candidate.id,...pmIds]:pmIds),
    coApplication:(a,b)=>{
      if(candidate&&(a===candidate.id||b===candidate.id))return {together: slot==='am'||slot==='pm'};
      return prof.category==='adult'?getProductCoApplicationInfo(a,b):{together:true};
    }
  });
}
function evidenceCurrentIds(){return getFullCabinetProductIds().filter(id=>!['wasser','water'].includes(id));}
function evidenceResult(candidate,slot){
  let ids=evidenceCurrentIds();
  if(candidate){const category=evidenceProfile().category;if(category==='adult')ids=slot==='am'?(appState.am||[]):getActivePMList();}
  return evidenceAssess(ids,candidate,slot);
}
function evidenceStatus(v){return {passt:'ok',unbekannt:'unknown',hinweis:'info',eher_nicht:'warn',konflikt:'no'}[v]||'unknown';}
function evidenceReason(r){return r.findings[0]?.reason||(!r.empty&&r.checkStatus==='unbekannt'?'Nicht alle Produkte sind ausreichend zugeordnet. Der Check kann deshalb noch kein grünes Ergebnis anzeigen.':r.empty?'Füge deine Produkte hinzu. Danach vergleichen wir ihre Wirkstoffgruppen.':'Die erfassten Wirkstoffgruppen lösen in deiner geplanten Anwendung keine Konfliktregel aus.');}
function evidenceCoverage(r){const c=r.coverage;if(!c||r.empty)return '';return '<dl class="check-coverage"><div><dt>Wirkstoffgruppen</dt><dd>'+c.recognized+' von '+c.total+' Produkten erfasst</dd></div><div><dt>Kombinationen</dt><dd>'+c.paired+' gemeinsam geprüft · '+c.separated+' zeitlich getrennt</dd></div><div><dt>Vollständige Rezeptur</dt><dd>'+c.verified+' von '+c.total+' verifiziert</dd></div></dl>';}
function evidenceCard(r){
  const displayStatus=r.checkStatus||r.verdict;
  const displayTitle=displayStatus==='passt'
    ?'Wirkstoffcheck · kein Konflikt erkannt'
    :(r.empty?r.title:displayStatus==='unbekannt'&&!r.findings.length
      ?'Wirkstoffcheck · Angaben fehlen'
      :(displayStatus==='hinweis'
        ?(r.findings.length===1?r.findings[0].title:'Praxis- & Layering-Tipps')
        :r.title));
  const summaryLabel=r.verdict==='konflikt'
    ?'Warum rot?'
    :(r.findings.length?`Details &amp; Belege (${r.findings.length})`:'Details &amp; Belege');
  const synHtml=(r.synergies&&r.synergies.length)?`<div class="evidence-synergies"><strong>Positive Kombinationen &amp; Mythen-Check</strong>${r.synergies.map(s=>`<article class="evidence-synergy-item"><strong>${escapeHtml(s.title)}</strong><small>${escapeHtml(s.products.join(' + '))}</small><p>${escapeHtml(s.reason)}</p>${s.source?`<small><a href="${escapeHtml(s.source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(s.source.title)}</a></small>`:''}</article>`).join('')}</div>`:'';
  return `<section class="evidence-card ${evidenceStatus(displayStatus)}" aria-label="Kombinationscheck"><div class="evidence-heading"><span class="evidence-dot" aria-hidden="true"></span><strong>${escapeHtml(displayTitle)}</strong><span class="evidence-count">${r.products.length} Produkte</span></div><p>${escapeHtml(evidenceReason(r))}</p>${evidenceCoverage(r)}<details ${r.verdict==='konflikt'?'open':''}><summary>${summaryLabel}</summary><p>Grün: kein Treffer. Blau: Alltags- &amp; Layering-Tipp. Gelb: Vorsicht. Rot: konkrete Gegenanzeige. Grau: Angaben fehlen oder eine Fachprüfung ist nötig.</p><p>Geprüft werden erfasste Wirkstoffgruppen, gemeinsame Anwendung und angegebener persönlicher Kontext. Nicht geprüft werden individuelle Allergien oder die tatsächliche Verträglichkeit.</p>${r.findings.map(f=>`<article class="evidence-finding evidence-sev-${escapeHtml(f.severity)}"><strong>${escapeHtml(f.title)}</strong><small>${escapeHtml(f.products.join(' + '))}</small><p>${escapeHtml(f.reason)}</p><p class="evidence-action">${escapeHtml(f.action)}</p><small>${escapeHtml(f.evidence)}${f.source?` · <a href="${escapeHtml(f.source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(f.source.title)}</a>`:''}</small></article>`).join('')}${synHtml}${r.missing.length?`<div class="evidence-missing"><strong>Was noch fehlt</strong><ul>${r.missing.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul></div>`:''}<p class="evidence-scope">${escapeHtml(r.scope)} · Regelstand ${escapeHtml(r.version)}</p></details></section>`;
}
function evidencePrognosis(r){return {evidence:r,empty:r.empty,status:r.empty?'empty':evidenceStatus(r.verdict),verdict:r.verdict,title:r.title,topAlert:evidenceReason(r),points:[escapeHtml(evidenceReason(r))],shortPoints:[escapeHtml(evidenceReason(r))],whyNotes:r.missing.map(escapeHtml),flagged:r.findings.reduce((flags,f)=>{for(const id of f.productIds){if(!flags[id]||KokoroEvidence.ranks[f.severity]>KokoroEvidence.ranks[flags[id].outcome])flags[id]={outcome:f.severity,reason:f.reason};}return flags;},{}),cabinetHits:r.findings};}
function productIngredients(p){
 const raw=p.inci||p.ingredients_text||p.ingredientsText||p.ingredients;
 return Array.isArray(raw)?raw.map(x=>typeof x==='string'?x:x?.text||x?.name||'').filter(Boolean).join(', '):typeof raw==='string'?raw.trim():'';
}
function evidenceProductModal(prodId,tab){
 const p=evidenceResolve(prodId);if(!p)return;
 const inci=productIngredients(p);const r=evidenceResult(p,tab||appState.tab);
 const cAnal=typeof analyzeInciComedogenicity==='function'?analyzeInciComedogenicity(p):null;
 const tex=cAnal?.textureEval||(typeof classifyProductTexture==='function'?classifyProductTexture(p):null);
 const texHtml=tex?`<section class="detail-section"><h3>Textur &amp; Galenik</h3><p><strong style="color:${tex.color}">${escapeHtml(tex.label)}</strong></p><p>${escapeHtml(tex.explanation||'')}</p>${tex.warning?`<p class="evidence-action" style="color:var(--ios-orange,#b45309)">${escapeHtml(tex.warning)}</p>`:''}${cAnal&&cAnal.hasInci?`<p style="margin-top:6px;font-size:0.86rem"><span class="tag" style="background:${cAnal.badgeColor};color:${cAnal.textColor};font-weight:600">${escapeHtml(cAnal.label)}</span></p><p style="font-size:0.82rem;color:var(--muted)">${escapeHtml(cAnal.summary)}</p>`:'<p style="font-size:0.82rem;color:var(--muted)">Keine INCI hinterlegt — Komedogenitäts-Score nicht berechnet.</p>'}</section>`:'';
 const verifiedBadge=p.evidence?.formulaVerified&&p.evidence?.sourceUrl?`<a class="ios-verified-chip" href="${escapeHtml(p.evidence.sourceUrl)}" target="_blank" rel="noopener noreferrer">✓ INCI verifiziert (${escapeHtml(p.evidence.verifiedAt||'aktuell')})</a>`:'<span class="ios-unverified-chip">INCI nicht verifiziert</span>';
 const priceText = typeof formatLivePrice === 'function' ? formatLivePrice(p.price) : (typeof p.price === 'string' ? p.price : '');
 const imgHtml = p.img ? `<img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" class="detail-thumb" onerror="this.style.display='none'">` : '';
 showModalSheet(`<div class="detail-header-row">${imgHtml}<div class="detail-heading" style="min-width:0;flex:1"><small>${escapeHtml(p.brand||'Produkt')}${priceText?` · <span class="detail-price">${escapeHtml(priceText)}</span>`:''}</small><h2>${escapeHtml(p.name)}</h2><div style="margin-top:4px">${verifiedBadge}</div></div></div>
 <section class="detail-section"><h3>Inhaltsstoffe (INCI)</h3>${inci?`<p class="ingredient-list" translate="no">${escapeHtml(inci)}</p><p class="detail-hint">Erfasste Liste. Die aktuelle Verpackung ist maßgeblich.</p>`:'<p>Keine vollständige Inhaltsstoffliste hinterlegt. Bitte die aktuelle Verpackung prüfen.</p>'}
 <h4>Erfasste Wirkstoffe</h4><p>${escapeHtml(p.wirk||'Wirkstoffangaben fehlen')}</p><p class="detail-hint">Wirkstoffangaben ersetzen keine vollständige Inhaltsstoffliste.</p></section>
 ${texHtml}
 ${evidenceCard(r)}<section class="detail-section"><h3>Produktangaben</h3><p>Parfümfrei: ${p.ff===true?'ja (Angabe erfasst)':p.ff===false?'nein':'unbekannt'} · Nicht komedogen: ${p.nc===true?'Herstellerangabe, keine Garantie':'nicht verifiziert'}</p></section>
 <div class="detail-actions"><button class="detail-secondary" id="detailAlternatives">Ähnliche Alternativen</button><button class="evidence-primary" id="detailAddProduct">Zur Routine hinzufügen</button></div>`);
 document.getElementById('detailAlternatives').onclick=()=>openEvidenceAlternatives(prodId);
 document.getElementById('detailAddProduct').onclick=()=>addCandidateToCabinet(p);
}
function evidenceAlternatives(id){
 const target=evidenceResolve(id);if(!target)return [];
 const pool=getCatalogCandidatesPool(evidenceProfile().category);
 const identity=p=>String((p.brand||'')+' '+(p.name||'')).toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const seen=new Set([identity(target)]);
 const eligible=Object.fromEntries(Object.entries(pool).filter(([key,p])=>{
  if(!p||p.rx||p.schiene==='rx'||['water','wasser'].includes(p.id)||p.kat!==target.kat)return false;
  if(typeof quizCandidateMatches==='function'&&!quizCandidateMatches(p,getActiveProfile()))return false;
  const name=identity(p);if(seen.has(name))return false;seen.add(name);return true;
 }));
 return findSimilarProducts(target,{pool:eligible,limit:6,category:evidenceProfile().category});
}
function openEvidenceAlternatives(id){
 const target=evidenceResolve(id);if(!target)return;
 const matches=evidenceAlternatives(id);
 showModalSheet(`<h2>Ähnliche Alternativen</h2><p class="alternative-name" translate="no">${escapeHtml(target.brand||'')} · ${escapeHtml(target.name)}</p><p>Ähnliche Pflegekategorie und erfasste Wirkstoffe. Keine Garantie für gleiche Wirkung oder Verträglichkeit. Hinterlegte Profilwünsche werden berücksichtigt.</p><div id="alternativeResults">${matches.length?'':'<p>Keine passende Alternative für dieses Profil im Katalog gefunden.</p>'}</div>`);
 const list=document.getElementById('alternativeResults');
 for(const {candidate:p} of matches){
  const button=document.createElement('button');button.className='alternative-product';
  button.innerHTML=`<strong translate="no">${escapeHtml(p.brand||'')} · ${escapeHtml(p.name)}</strong><small>Inhaltsstoffe und Check ansehen →</small>`;
  button.onclick=()=>evidenceProductModal(p.id);list.append(button);
 }
 if(typeof applyI18n==='function')applyI18n(document.body);
}

function openSafetyContext(){const p=getActiveProfile();showModalSheet(`<h2>Persönlicher Prüfkontext</h2><p>Optional und nur auf diesem Gerät gespeichert. Unbekannte Angaben werden nicht als medizinische Freigabe gewertet.</p><label class="safety-toggle ios-switch-row"><span>Schwangerschaft oder Schwangerschaft geplant</span><input type="checkbox" class="ios-switch" id="pregnancyContext" ${p?.pregnancy===true?'checked':''}></label><p class="evidence-scope">Aktiviert die Gegenanzeige zu medizinischen Retinoiden (EMA) und den Vorsichtshinweis zu kosmetischem Retinol/Retinal (Embryotox).</p><button class="evidence-primary" onclick="saveSafetyContext()">Speichern</button>`);}
function saveSafetyContext(){const p=getActiveProfile();const el=document.getElementById('pregnancyContext');if(p&&el)p.pregnancy=el.checked;saveState();closeModal();renderCurrentScreen();}
function openProductDetail(id){evidenceProductModal(id,typeof appState!=='undefined'?appState.tab:'am');}
window.openProductDetail=openProductDetail;
