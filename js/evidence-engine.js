/* One deterministic compatibility model for scan, product details and routines.
 * Sources justify the stated scope, never a guarantee of individual tolerance.
 */
(function(root) {
  'use strict';
  const sources = {
    differin: {title:'Differin · Fachinformation, 4.5',url:'https://www.medicines.org.uk/emc/product/921/smpc',kind:'Fachinformation'},
    nice: {title:'NICE NG198 · Akne',url:'https://www.nice.org.uk/guidance/ng198/chapter/Recommendations',kind:'Leitlinie'},
    aad: {title:'AAD · Akneleitlinie 2024 (JAAD)',url:'https://pubmed.ncbi.nlm.nih.gov/38300170/',kind:'Leitlinie'},
    ema: {title:'EMA · Retinoide und Schwangerschaft',url:'https://www.ema.europa.eu/en/news/updated-measures-pregnancy-prevention-during-retinoid-use',kind:'Behörde'},
    embryotox: {title:'Embryotox · Tretinoin (topisch)',url:'https://www.embryotox.de/arzneimittel/details/ansicht/medikament/tretinoin',kind:'Fachstelle Schwangerschaft'},
    eu2024_996: {title:'EU-VO 2024/996 · Retinol-Höchstmengen',url:'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=OJ:L_202400996',kind:'EU-Verordnung'},
    eu1223: {title:'EU 1223/2009 / SCCS 2025 · Salicylsäure <3J',url:'https://health.ec.europa.eu/publications/sccs-opinion-salicylic-acid-cas-no-69-72-7-ec-no-200-712-3-childrens-exposure_en',kind:'EU-Recht & SCCS'},
    fda_aha: {title:'FDA · Alpha-Hydroxy-Säuren & UV-Schutz',url:'https://www.fda.gov/cosmetics/cosmetic-ingredients/alpha-hydroxy-acids',kind:'Behörde'},
    dailymed_dapsone: {title:'FDA DailyMed · Dapson topisch (7.2)',url:'https://dailymed.nlm.nih.gov/dailymed/fda/fdaDrugXsl.cfm?setid=6ad0a949-3563-4cec-b0f1-87e2e9893693&type=display',kind:'US-Fachinformation'},
    comedo: {title:'Draelos & DiNardo 2006 · fertige Formulierungen',url:'https://pubmed.ncbi.nlm.nih.gov/16488305/',kind:'Humanstudie · begrenzter Umfang'},
    twyneo: {title:'TWYNEO · formulierte Tretinoin/BPO-Kombination',url:'https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=27208dff-e376-4c18-b56e-0a260f685a39',kind:'US-Fachinformation · keine EU-Freigabe'},
    fulton: {title:'Fulton 1989 · Komedogenitäts-Index & Follikelschwellung',url:'https://pubmed.ncbi.nlm.nih.gov/2529713/',kind:'Dermatologische Studie'},
    occlusion: {title:'Kligman 1972 · Acne cosmetica & Okklusions-Hypoxie',url:'https://pubmed.ncbi.nlm.nih.gov/4263158/',kind:'Dermatologische Grundlagenarbeit'}
  };
  const labels={konflikt:'Nicht anwenden · Grund beachten',eher_nicht:'Mit Vorsicht kombinieren',hinweis:'Praxis- & Layering-Tipp',unbekannt:'Basischeck · kein bekannter Konflikt',passt:'Kein hinterlegter Konflikt erkannt'};
  const ranks={passt:0,unbekannt:1,hinweis:2,eher_nicht:3,konflikt:4};

  function isAcneProfile(profile) {
    if (!profile) return false;
    const tags = Array.isArray(profile.tags) ? profile.tags.map(t => String(t).toLowerCase()) : [];
    const text = [profile.name, profile.subtitle, profile.skinType, ...tags].join(' ').toLowerCase();
    return tags.includes('akne') || tags.includes('oily') || tags.includes('mischhaut') || tags.includes('pickel') ||
           /akne|unrein|oily|talg|seborrh|mischhaut|pickel|mitesser/i.test(text);
  }
  function isSensitiveProfile(profile) {
    if (!profile) return false;
    const tags = Array.isArray(profile.tags) ? profile.tags.map(t => String(t).toLowerCase()) : [];
    const text = [profile.name, profile.subtitle, profile.skinType, ...tags].join(' ').toLowerCase();
    return /sensibel|sensitive|barriere-?fragil|parf[üu]mfrei|duftstofffrei|rosazea|rosacea|atop/i.test(text);
  }
  function isDryProfile(profile) {
    if (!profile) return false;
    const tags = Array.isArray(profile.tags) ? profile.tags.map(t => String(t).toLowerCase()) : [];
    const text = [profile.name, profile.subtitle, profile.skinType, ...tags].join(' ').toLowerCase();
    return /trocken|dry|barriere-?fragil|sensibel|sensitive|schupp|dehydr/i.test(text);
  }

  function normalize(p) {
    p=p||{};
    const inciRaw = Array.isArray(p.inci)?p.inci.join(', '):(p.inci||p.ingredients_text||'');
    const nameWirk = [p.name, p.wirk].filter(Boolean).join(' ').toLowerCase();
    const normNameWirk = nameWirk.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const text=[p.name,p.wirk,inciRaw].filter(Boolean).join(' ').toLowerCase();
    const normText=text.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const groups=new Set(p.klassen||p.groups||[]);
    if(p.kat==='reiniger'||p.slot==='reiniger')groups.add('cleansing');
    if(p.kat==='spf'||p.slot==='spf'||groups.has('uv'))groups.add('sunscreen');
    const derivative=/ascorbyl|ethyl.?ascorb|ascorbyl glucoside|magnesium ascorbyl|sodium ascorbyl/.test(normText);
    if(derivative){groups.delete('ascorbic');groups.add('vitamin_c_derivative');}
    else if(/\(l-\)ascorbic|\bl-ascorbic acid\b|\bascorbic acid\b|\bascorbinsaure\b|\bl-aa\b|\bc-glow\b/.test(normText)){groups.add('ascorbic');}
    if(/\badapalen[e]?\b|\bepiduo\b|\bdifferin\b/.test(normText)) {groups.add('retinoid_rx');groups.add('adapalene');}
    if(/\btretinoin\b|\bcordes\s*vas\b|\bretin-?a\b|\bacnatac\b/.test(normText)){groups.add('retinoid_rx');groups.add('tretinoin');}
    if(/\b(retinol|retinaldehyd|retinaldehyde|retinal|retinyl|a-game)\b/.test(normText) && !groups.has('retinoid_rx')) groups.add('retinoid_cos');
    if(/\b(benzoyl|bpo|benzaknen)\b/.test(normText)) groups.add('bpo');
    if(/\b(azelain|azelaic|azeloyl|\bapad\b)\b/.test(normText)) groups.add('azelaic');
    if(/\b(niacinamid|niacinamide)\b/.test(normText)) groups.add('niacinamide');
    if(/\b(dapsone|dapson|aczone)\b/.test(normText)) groups.add('dapsone');
    if(/\b(hydrochinon|hydroquinone)\b/.test(normText)) groups.add('hq_banned');
    if(/\b(gluconolacton|gluconolactone|lactobionic\s*acid|\bpha\b)\b/.test(normText)) groups.add('pha');
    const strippedSalicylate = normText.replace(/\b(?:ethylhexyl|benzyl|methyl|amyl|homomenthyl|octyl|butyloctyl)\s*salicylat[e]?\b/g, '');
    if(/\b(salicylic\s*acid|salicylsaure|salizylsaure|betaine\s*salicylate|bha)\b/.test(strippedSalicylate)) groups.add('bha');
    const strippedGlycol = normText.replace(/\b(?:butylene|propylene|pentylene|caprylyl|dipropylene|hexylene|polyethylene)\s*glycol\b/g, '').replace(/\b(?:mandelol|bio-?mandel|prunus\s*amygdalus)\b/g, '');
    if(/\b(glycolic\s*acid|glykolsaure|lactic\s*acid|milchsaure|mandelic\s*acid|mandelsaure|aha)\b/.test(strippedGlycol)) groups.add('aha');
    if(/\b(physical\s*scrub|peeling\s*korner|walnuss|aprikosenkern|sugar\s*scrub|zuckerpeeling)\b/.test(normText)) groups.add('physical_scrub');
    // Copper peptides: explicit name/wirk OR top-10 INCI positions only (ignore trace last-position Copper Tripeptide-1 in barrier creams like Purito Mighty Bamboo)
    const topInci = String(inciRaw).split(',').slice(0,10).join(',').toLowerCase();
    if(/copper\s*peptid|kupferpeptid|\bghk-cu\b|copper\s*tripeptide/.test(nameWirk) || /copper\s*tripeptide|bis\(tripeptide-1\)\s*copper/.test(topInci)){
      groups.add('copper_peptide');
    }
    // Extract explicit retinol % (EU 2024/996 covers Retinol, Retinyl Acetate, Retinyl Palmitate — NOT Retinal)
    let retinolPct = null;
    if(/\bretinol\b/.test(nameWirk) && !/\bretinal\b/.test(nameWirk)) {
      const m = nameWirk.match(/(\d+(?:[.,]\d+)?)\s*%\s*retinol|retinol\s*(\d+(?:[.,]\d+)?)\s*%/);
      if(m) retinolPct = parseFloat((m[1]||m[2]).replace(',','.'));
    }
    const ret=groups.has('retinoid_rx')||groups.has('retinoid_cos')||groups.has('retinoid');
    const photolabileRet = ret && !groups.has('adapalene') && /\b(retinol|retinal|tretinoin)\b/.test(normText);
    const hasBarrierSupport = groups.has('support') || /\b(ceramid|ceramide|panthenol|madecassoside|centella|cica|beta-?glucan|ectoin|squalan|squalane)\b/.test(normText);
    const rinse = p.rinseOff===true||p.kat==='reiniger'||p.slot==='reiniger';
    const isSpf = groups.has('sunscreen') || groups.has('uv');
    const isMoisturizer = (p.kat==='creme'||p.slot==='creme') && !isSpf;
    const isOilCleanser = rinse && /(?:reinigungs|cleansing)[\s-]*(?:ol|oil|balm|balsam)|\b(?:oil|ol|balm|balsam)\b/i.test(normNameWirk);
    const isMicellar = rinse && /(?:mizell|micell)/i.test(normNameWirk);
    const isFoamingCleanser = rinse && !isOilCleanser && !isMicellar && /(?:schaum|foam|mousse|sodium\s*lauryl|sodium\s*laureth|\bsls\b|\bsles\b)/i.test(normText);
    const isOilOrBalm = !rinse && !isSpf && !/\b(hydrogel|gel-?creme|water\s*gel|fluid)\b/i.test(normNameWirk) &&
      (/(?:pflege|haut|gesichts|mandel|jojoba|argan|rosen|hagebutten)?\bol\b|(?:pflege|haut|gesichts|mandel|jojoba|argan|rosen|hagebutten)ol\b|\b(?:oil|squalane|squalan|salbe|ointment|vaseline|petrolatum|cold-?cream)\b|(?:balsam|balm|baume)\b/i.test(normNameWirk) ||
       /^\s*(?:squalane|petrolatum|paraffinum liquidum|butyrospermum parkii|simmondsia chinensis|helianthus annuus|prunus amygdalus)/i.test(inciRaw));
    const isWaterySerum = !rinse && !isOilOrBalm && (p.kat==='serum'||groups.has('humectant')) && !/\b(squalane|in\s*oil|\bol\b)\b/i.test(normNameWirk);
    const hasTopAlcoholDenat = /\balcohol\s*denat\.?\b/i.test(String(inciRaw).split(',').slice(0,4).join(','));
    const isHighNiacinamide = !rinse && groups.has('niacinamide') && /\b(?:5|8|10|12|15|20)\s*%\b|niacinamide\s*(?:5|8|10)|b-?bomb|nia\s*10/i.test(normNameWirk);
    return {
      raw:p, id:p.id||'', name:p.name||'Produkt ohne Namen', groups, ret,
      rx:!!p.rx||groups.has('retinoid_rx'),
      rinse,
      isSpf, isMoisturizer, isOilCleanser, isMicellar, isFoamingCleanser,
      isOilOrBalm, isWaterySerum, hasTopAlcoholDenat, isHighNiacinamide,
      complete:p.evidence?.formulaVerified===true&&!!p.evidence?.sourceUrl,
      derivative, retinolPct, photolabileRet, hasBarrierSupport, ff:p.ff
    };
  }

  function assess(input={}) {
    const items=(input.products||[]).filter(Boolean).filter((p,i,a)=>!p.id||a.findIndex(x=>x.id===p.id)===i).map(normalize);
    const profile=input.profile||{};
    const findings=[]; const missing=[]; const synergies=[];
    let paired=0, separated=0;
    const amSet = new Set(Array.isArray(input.amIds) ? input.amIds : []);
    const pmSet = new Set(Array.isArray(input.pmIds) ? input.pmIds : []);
    const add=(id,severity,title,reason,action,ps,source,evidence='Vorsichtshinweis')=>findings.push({id,severity,title,reason,action,productIds:ps.map(p=>p.id),products:ps.map(p=>p.name),source:source?sources[source]:null,evidence,reviewedAt:'2027-01-01'});
    const addSyn=(id,title,reason,ps,source)=>synergies.push({id,title,reason,productIds:ps.map(p=>p.id),products:ps.map(p=>p.name),source:source?sources[source]:null});

    for(const p of items){
      if(!p.complete) missing.push(p.name+': Rezeptur und Datenstand nicht vollständig verifiziert.');
      if(p.groups.has('hq_banned') && !p.rx) {
        add('hq-eu-banned','konflikt','Hydrochinon in Kosmetika (EU-Verbot)',p.name+' enthält Hydrochinon. In der EU ist Hydrochinon in freiverkäuflichen Kosmetika verboten (VO 1223/2009 Anhang II) und nur als verschreibungspflichtiges Arzneimittel zulässig.','Nicht als Kosmetikprodukt anwenden; Hautarzt oder Apotheke konsultieren.',[p],'eu1223','EU-Verbot');
      }
      if(profile.pregnancy===true && p.groups.has('retinoid_rx')) {
        add('rx-pregnancy','konflikt','Medizinisches Retinoid bei Schwangerschaft',p.name+' enthält ein medizinisches Retinoid. Diese Arzneistoffe dürfen in Schwangerschaft und bei Schwangerschaftsplanung nicht angewendet werden.','Nicht anwenden und die behandelnde Praxis kontaktieren.',[p],'ema','Dokumentierte Gegenanzeige');
      } else if(profile.pregnancy===true && p.groups.has('retinoid_cos')) {
        add('cos-retinoid-pregnancy','eher_nicht','Kosmetisches Retinoid in der Schwangerschaft',p.name+' enthält kosmetisches Vitamin A (z. B. Retinol/Retinal). Topische Aufnahme ist sehr gering (keine belegte Fehlbildungsrate laut Metaanalyse), aus Vorsichtsgründen wird dennoch zum Verzicht geraten.','Vorsichtshalber pausieren; Alternativen wie Azelainsäure oder Niacinamid mit Praxis/Hebamme besprechen.',[p],'embryotox','Vorsichtsmaßnahme');
      }
      if(profile.category==='baby' && p.groups.has('bha') && !p.rinse) {
        add('eu-bha-under3','konflikt','Salicylsäure (BHA) für Kinder unter 3 Jahren verboten',p.name+' enthält Salicylsäure als Leave-on-Produkt. Nach EU-KosmetikVO 1223/2009 (Anhang III Nr. 98) ist Salicylsäure in Mitteln für Kinder unter 3 Jahren untersagt.','Nicht für Babys/Kleinkinder unter 3 Jahren anwenden.',[p],'eu1223','EU-Verordnung');
      }
      if(!p.rx && p.retinolPct !== null && p.retinolPct > 0.3) {
        add('eu-retinol-cap','eher_nicht','Retinol über EU-Grenzwert (0,3% RE)',p.name+' weist '+p.retinolPct+'% Retinol aus. Seit VO (EU) 2024/996 liegt die EU-Höchstmenge für Gesichtspflege bei 0,3% Retinol-Äquivalent (Abverkaufsfrist bis 1. Mai 2027). Hinweis: Retinal ist nicht umfasst.','Konzentration und Produktstatus (Altabverkauf vs. Import) prüfen; ggf. mildere EU-konforme Formel wählen.',[p],'eu2024_996','EU-Verordnung 2024/996');
      }
      if(['baby','child','teen'].includes(profile.category)&&(p.ret||p.groups.has('bpo')||p.groups.has('aha')||p.groups.has('bha'))) {
        add('age-review','unbekannt','Altersfreigabe prüfen','Für '+p.name+' ist hier keine verifizierte, altersbezogene Anwendung hinterlegt.','Packungsangaben und bei Arzneimitteln den ärztlichen Plan prüfen. Keine automatische Wirkstoffempfehlung.',[p],null,'Prüfgrenze');
      }
      if((profile.category==='baby' || isSensitiveProfile(profile)) && p.ff === false && !p.rinse) {
        add('fragrance-baby-sensitive','eher_nicht','Duftstoffe bei sensibler Haut / Babyhaut',p.name+' ist nicht parfümfrei deklariert (enthält Duftstoffe/Parfum). Bei Babyhaut oder sensibler Barriere erhöht das Risiko für Kontaktallergien und Reizungen.','Für empfindliche oder Babyhaut parfümfreie Formulierungen bevorzugen.',[p],null,'Dermatologischer Vorsichtshinweis');
      }
      if(isDryProfile(profile) && (p.hasTopAlcoholDenat || p.isFoamingCleanser)) {
        add('drying-base-for-dry','hinweis','Austrocknende Basis bei trockener/sensibler Haut',p.name+' enthält viel Alcohol denat. in den oberen INCI-Plätzen oder schäumende Tenside. Das kann trockene oder barriereschwache Haut spannen lassen.','Bei Trockenheit oder Brennen lieber zu einer alkoholfreien Lotion/Gel-Reinigung wechseln.',[p],null,'Praxis- & Galenik-Tipp');
      }
      if((isDryProfile(profile) || isSensitiveProfile(profile)) && p.isMicellar) {
        add('micellar-rinse-tip','hinweis','Mizellenwasser lieber mit Wasser abspülen','Tensidrückstände aus Mizellenwasser ('+p.name+') können empfindliche Haut über Nacht austrocknen.','Kurz mit lauwarmem Wasser abspülen, bevor Serum oder Creme aufgetragen wird.',[p],null,'Praxis- & Alltags-Tipp');
      }
      if(p.groups.has('ab_top')&&!items.some(x=>x.groups.has('bpo'))) {
        add('antibiotic-plan','eher_nicht','Behandlungsplan prüfen','Ein topisches Antibiotikum ist erfasst. Laut AAD-Leitlinie 2024 sollten Antibiotika nie als Monotherapie gegen Akne eingesetzt werden (Resistenzrisiko).','Verordnung mit der Praxis abgleichen; BPO nicht eigenständig hinzufügen.',[p],'aad','Leitlinienhinweis · AAD 2024');
      }
      if(p.rx) add('rx-plan','unbekannt','Arzneimittel: Verordnung hat Vorrang','Die App prüft keine Dosierung, vollständigen Wechselwirkungen oder persönliche Arzneimittel-Eignung.','Anwendung nach Fachinformation und ärztlichem Plan.',[p],null,'Prüfgrenze');
      if(!p.rinse && isAcneProfile(profile)){
        const raw = p.raw || {};
        const cAnal = typeof root.analyzeInciComedogenicity === 'function' ? root.analyzeInciComedogenicity(raw) : null;
        const inciOnly = [Array.isArray(raw.inci) ? raw.inci.join(', ') : raw.inci, raw.ingredients_text].filter(Boolean).join(' ').toLowerCase();
        const hasCystic = (cAnal && cAnal.hasInci && cAnal.hasCysticTrigger && cAnal.cysticTriggers.length > 0) ||
          (!!inciOnly && /\b(carrageenan|chondrus\s*crispus|laminaria\s*(?:digitata|saccharina|ochroleuca)|algae\s*extract|kelp\s*extract|squalene\b(?!ane)|isopropyl\s*(?:myristate|isostearate)|myristyl\s*myristate|wheat\s*germ\s*oil)\b/i.test(inciOnly));
        if(hasCystic){
          const triggers = cAnal?.cysticTriggers?.length ? cAnal.cysticTriggers.map(x=>x.name).join(', ') : 'Rotalgen/Ester/Squalen';
          add('acne-cystic-trigger','eher_nicht','Follikelreizung & Zysten-Trigger möglich',p.name+' enthält Inhaltsstoffe ('+triggers+'), die in dermatologischen Studien als starke Auslöser für Follikelschwellungen und Mikrokomedonen beschrieben sind (Fulton 1989). Die tatsächliche Auswirkung hängt von der Konzentration im Endprodukt ab (Draelos 2006).','Bei Neigung zu zystischen Entzündungen oder verstopften Poren vorab an einer kleinen Stelle testen oder eine leichtere Alternative wählen.',[p],'fulton','Evidenzbasierte Inhaltsstoff-Heuristik');
        } else if(cAnal && cAnal.hasInci && cAnal.maxScore >= 4){
          const highRisk = cAnal.highRisk.map(x=>x.name).join(', ');
          add('acne-comedogenic-high','eher_nicht','Komponenten mit erhöhtem Komedogenitäts-Index',p.name+' enthält Einzelstoffe mit höherem Komedogenitäts-Index ('+highRisk+'). Gesamtformel & Konzentration sind ausschlaggebend (Draelos 2006).','Vorab Verträglichkeit testen oder eine leichtere Formulierung wählen.',[p],'comedo','Inhaltsstoff-Heuristik · Draelos 2006');
        }
        const texText = [p.name, raw.wirk, raw.notes, raw.textur, inciOnly].filter(Boolean).join(' ').toLowerCase();
        const tex = cAnal?.textureEval || (typeof root.classifyProductTexture === 'function' ? root.classifyProductTexture(raw) : null) ||
          (/\b(balsam|balm|baume|cica-?balm|cica-?balsam|cold-?cream|barrier\s*balm)\b/i.test(texText) ? {isContraindicatedForAcne:true, shortLabel:'Balsam (Sehr reichhaltig)'} :
           /\b(salbe|ointment|fettsalbe|wundsalbe|paste)\b/i.test(texText) ? {isContraindicatedForAcne:true, shortLabel:'Salbe (Okklusiv)'} : null);
        if(tex && tex.isContraindicatedForAcne){
          add('acne-occlusion-risk','eher_nicht','Textur-Warnung: '+(tex.shortLabel||'Schwere Okklusion'),p.name+' weist eine schwere, okklusive Textur auf. Ein dichter Fettfilm kann bei Akne/öliger Haut Verhornungen und Entzündungen begünstigen (Kligman 1972).','Für das Gesicht bei Akne und öliger Haut zu einem leichten Hydrogel oder einer ölfreien Gel-Creme wechseln (Balsam eher punktuell).',[p],'occlusion','Dermatologischer Galenik-Grundsatz');
        }
      }
    }

    for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
      const a=items[i],b=items[j];
      const co=input.coApplication?input.coApplication(a.id,b.id):{together:true};
      const g=(p,k)=>p.groups.has(k), acid=p=>g(p,'aha')||g(p,'bha'), leaveOnAcid=p=>acid(p)&&!p.rinse;
      const pair=[a,b];

      // Synergies (recorded even across AM/PM routine!)
      if((g(a,'bpo')&&g(b,'ab_top'))||(g(b,'bpo')&&g(a,'ab_top'))) {
        addSyn('bpo-ab','Sinnvolle Kombination gegen Resistenzen','Benzoylperoxid senkt das Risiko bakterieller Resistenzen unter topischem Antibiotikum (AAD 2024).',pair,'aad');
      }
      if(((g(a,'ascorbic')||g(a,'vitamin_c_derivative'))&&g(b,'sunscreen'))||((g(b,'ascorbic')||g(b,'vitamin_c_derivative'))&&g(a,'sunscreen'))) {
        addSyn('vitc-spf','Starke Morgen-Synergie (Vitamin C + LSF)','Antioxidantien neutralisieren freie Radikale ergänzend zum UV-Filter.',pair,null);
      }
      if((a.ret&&b.hasBarrierSupport&&!b.ret)||(b.ret&&a.hasBarrierSupport&&!a.ret)) {
        addSyn('ret-barrier','Gute Begleitpflege zu Retinoid','Ceramide, Panthenol oder Cica stützen die Hautbarriere unter Retinoid-Anwendung.',pair,null);
      }
      if((g(a,'azelaic')&&g(b,'niacinamide'))||(g(b,'azelaic')&&g(a,'niacinamide'))) {
        addSyn('aza-nia','Sanfte Kombination bei Rötungen & PIH','Azelainsäure und Niacinamid ergänzen sich verträglich bei Rötungen und Pickelmalen.',pair,null);
      }
      if(((g(a,'ascorbic')||g(a,'vitamin_c_derivative'))&&g(b,'niacinamide'))||((g(b,'ascorbic')||g(b,'vitamin_c_derivative'))&&g(a,'niacinamide'))) {
        addSyn('myth-nia-vitc','Kein Konflikt (Mythos widerlegt)','Moderne Niacinamid- und Vitamin-C-Formulierungen lassen sich bei normaler Haut in derselben Routine kombinieren.',pair,null);
      }

      if(!co.together){separated++;continue;}
      paired++;

      if((g(a,'dapsone')&&g(b,'bpo'))||(g(b,'dapsone')&&g(a,'bpo'))) {
        add('dapsone-bpo','eher_nicht','Vorübergehende Gelb-/Orangefärbung möglich','Topisches Dapson und BPO können bei gemeinsamer Anwendung Haut und Haare vorübergehend gelb/orange verfärben (FDA DailyMed 7.2).','Zeitlich trennen (z. B. morgens/abends) oder mit der Praxis abstimmen.',pair,'dailymed_dapsone','Dokumentierte Wechselwirkung');
      }
      if((g(a,'tretinoin')&&g(b,'bpo'))||(g(b,'tretinoin')&&g(a,'bpo'))) {
        add('tret-bpo','eher_nicht','Formulierung entscheidet','BPO kann die Stabilität ungeschützter Tretinoin-Formulierungen beeinträchtigen. Stabilisierte Kombinationen existieren; für diese beiden Produkte fehlt der passende Nachweis.','Konkrete Präparate und Anwendung in der Apotheke oder Praxis prüfen (oft morgens/abends trennen).',pair,'twyneo','Formulierungsabhängig');
      } else if((a.ret&&g(b,'bpo'))||(b.ret&&g(a,'bpo'))) {
        add('ret-bpo','eher_nicht','Zusätzliche Reizung möglich','Zwei getrennte Produkte mit Retinoid und BPO sind derselben Anwendung zugeordnet. Reizung und Trockenheit können zunehmen.','Verordneten Plan beachten; ggf. zeitlich trennen oder abwechseln.',pair,'differin');
      }
      if((a.ret&&acid(b))||(b.ret&&acid(a))) {
        const acidItem = acid(a) ? a : b;
        add('ret-acid','eher_nicht','Peeling neben Retinoid',acidItem.rinse ? 'Ein Säure-Reiniger (rinse-off) neben Retinoid ist milder als ein Leave-on-Peeling, kann bei sensibler Barriere aber zusätzlich reizen.' : 'Zusätzliche Leave-on-Peelings können Reizung und Barrierestress unter Retinoiden deutlich verstärken.','An getrennten Abenden (Skin Cycling) nutzen oder bei Therapie mit der Praxis abstimmen.',pair,'differin');
      }
      if((a.ret&&b.ret)||(leaveOnAcid(a)&&leaveOnAcid(b))) {
        add('duplicate-active','eher_nicht','Wirkstoffwirkung überschneidet sich','Mehrere Retinoid- oder Leave-on-Säureprodukte in einer Anwendung erhöhen das Reizpotenzial meist ohne Zusatznutzen.','Konzentration vergleichen; nur ein Produkt pro Schritt bzw. im Wechsel nutzen.',pair,null,'Vorsichtsheuristik');
      }
      if((g(a,'bpo')&&g(b,'ascorbic'))||(g(b,'bpo')&&g(a,'ascorbic'))) {
        add('bpo-laa','eher_nicht','BPO oxidiert reines Vitamin C','Benzoylperoxid kann reine L-Ascorbinsäure bei direktem Kontakt oxidieren (Wirkverlust/Reizung; Vitamin-C-Derivate sind stabiler).','Zeitlich trennen: Vitamin C morgens unter LSF, BPO abends oder auf andere Tage.',pair,null,'Chemische Inkompatibilität');
      }
      if((g(a,'copper_peptide')&&(leaveOnAcid(b)||g(b,'ascorbic')))||(g(b,'copper_peptide')&&(leaveOnAcid(a)||g(a,'ascorbic')))) {
        add('copper-acid-laa','eher_nicht','Kupferpeptid + niedriger pH (Säure/L-AA)','Starke Säuren (AHA/BHA) oder reine L-Ascorbinsäure (niedriger pH) können Kupfer-Ionen (GHK-Cu) destabilisieren und die Peptidwirkung mindern.','Zeitlich trennen: z. B. Vitamin C/Säure morgens oder an anderen Abenden als Kupferpeptid.',pair,null,'Formulierungs- & pH-Hinweis');
      }
      if((g(a,'ascorbic')&&leaveOnAcid(b))||(g(b,'ascorbic')&&leaveOnAcid(a))) {
        add('laa-acid','eher_nicht','Saurer pH-Stack (Vitamin C + AHA/BHA)','Reine L-Ascorbinsäure (pH ~3,0–3,5) und Leave-on-AHA/BHA senken beide den pH — erhöhtes Risiko für Brennen und Rötungen.','Bei sensibler Haut zeitlich trennen (Vitamin C morgens, Peeling abends).',pair,null,'pH- & Reiz-Hinweis');
      }
      if((g(a,'ascorbic')&&b.ret)||(g(b,'ascorbic')&&a.ret)) {
        add('laa-retinoid','eher_nicht','Reines Vitamin C + Retinoid schichten','Direkte Schichtung kombiniert zwei aktive pH-/Reizprofile; optimal wirkt reines Vitamin C morgens und Retinoid abends.','Tageszeit trennen: Vitamin C morgens unter LSF, Retinoid abends.',pair,null,'Layering-Empfehlung');
      }
      if((g(a,'physical_scrub')&&(b.ret||leaveOnAcid(b)||g(b,'bpo')))||(g(b,'physical_scrub')&&(a.ret||leaveOnAcid(a)||g(a,'bpo')))) {
        add('scrub-active','eher_nicht','Mechanisches Peeling + starker Wirkstoff','Schleifpartikel neben Retinoid, Säure oder BPO können Mikroverletzungen und Barrierestress verstärken.','An Tagen mit starken Wirkstoffen auf mechanische Peelings verzichten.',pair,null,'Barriere-Schutz');
      }

      // Everyday non-medical layering & redundancy tips (blue "hinweis" tier)
      if((a.isOilOrBalm&&b.isSpf)||(b.isOilOrBalm&&a.isSpf)) {
        add('oil-under-spf','hinweis','Öl oder schwerer Balsam unter LSF','Öle und schwere Balsame können die gleichmäßige Filmbildung des UV-Schutzes stören (Abrollen, Lücken im Schutzfilm).','Öl oder Balsam lieber abends verwenden; morgens unter LSF ein leichtes Gel oder Serum nutzen.',pair,null,'Layering- & Formulierungstipp');
      }
      if(a.isSpf&&b.isSpf) {
        add('duplicate-spf','hinweis','Zwei Sonnenschutz-Produkte kombiniert','LSF addiert sich nicht (50 + 50 ≠ 100); unterschiedliche Filtersysteme können abrollen oder sich gegenseitig schwächen.','Einen Sonnenschutz auswählen und in ausreichender Menge auftragen.',pair,null,'Layering- & Formulierungstipp');
      }
      if((a.isOilOrBalm&&b.isWaterySerum)||(b.isOilOrBalm&&a.isWaterySerum)) {
        add('layering-order-hint','hinweis','Schichtfolge beachten: Wasser vor Öl/Balsam','Wasserfreie Öle oder schwere Balsame vor wässrigen Seren behindern die Aufnahme und können zu Abrollen führen.','Immer zuerst das wässrige Serum auftragen, danach Creme oder Öl.',pair,null,'Schichtfolge-Tipp');
      }
      if(a.rinse&&b.rinse&&!(a.isOilCleanser!==b.isOilCleanser)) {
        add('duplicate-cleanser','hinweis','Zwei Reiniger im selben Schritt','Zwei wässrige Reiniger hintereinander entfetten meist unnötig (Ausnahme: Öl-/Balsam-Reiniger + mildes Gel beim Double Cleansing).','Einen milden Reiniger wählen oder abends auf Öl + Gel kombinieren.',pair,null,'Redundanz-Tipp');
      }
      if(a.isMoisturizer&&b.isMoisturizer) {
        add('duplicate-moisturizer','hinweis','Zwei Cremes im selben Schritt','Zwei Feuchtigkeitscremes übereinander bringen selten Zusatznutzen, kosten mehr und können schwer aufliegen oder abrollen.','Eine passende Creme je Tageszeit nutzen oder gezielt auf trockene Stellen beschränken.',pair,null,'Redundanz-Tipp');
      }
      if(!a.rinse&&!b.rinse&&((a.isHighNiacinamide&&b.groups.has('niacinamide'))||(b.isHighNiacinamide&&a.groups.has('niacinamide')))) {
        add('niacinamide-stacking','hinweis','Hohes Niacinamid doppelt geschichtet','Studien sehen den Nutzen meist bei 2–5 %. Zwei Produkte mit höherem Niacinamid-Anteil erhöhen eher das Risiko für Flush/Reizung ohne Mehrwert.','Ein Niacinamid-Serum reicht in der Regel pro Anwendung.',pair,null,'Dosierungs- & Alltagstipp');
      }
      if(!a.rinse&&!b.rinse&&a.ff===false&&b.ff===false) {
        add('fragrance-stacking','hinweis','Mehrere parfümierte Produkte gestapelt','Zwei beduftete Leave-on-Produkte summieren die Duftstoff-Allergenlast (EU 2023/1545) unnötig auf der Haut.','Mindestens ein Produkt durch eine parfümfreie Basis ersetzen.',pair,null,'Alltags- & Allergentipp');
      }
    }

    // Routine-context checks (gated so standalone pairwise tests are untouched)
    if(input.routineContext === true && items.length > 0) {
      const hasSpf = items.some(p => p.isSpf);
      const photoItems = items.filter(p => (p.groups.has('aha') && !p.rinse) || p.ret);
      if(photoItems.length > 0 && !hasSpf) {
        add('photosensitizer-no-spf','eher_nicht','UV-Schutz fehlt bei AHA/Retinoid','AHA-Säuren und Retinoide erhöhen die UV-Empfindlichkeit (FDA AHA-Hinweis). In dieser Routine ist aktuell kein LSF hinterlegt.','Täglich Breitband-Sonnenschutz (LSF 30–50+) morgens ergänzen.',photoItems,'fda_aha','Behördenhinweis · FDA');
      } else if(amSet.size > 0 && !hasSpf) {
        add('am-missing-spf','hinweis','Morgen-Routine ohne Sonnenschutz (LSF)','In deiner Morgen-Routine ist aktuell kein LSF hinterlegt. UV-Schutz ist die wirksamste tägliche Basis-Pflege gegen Hautalterung und Pickelmale.','Morgens einen passenden Breitband-LSF (30–50+) ergänzen.',items.filter(p => amSet.has(p.id)).slice(0, 1),null,'Basis-Routine-Tipp');
      }
      if(amSet.size > 0) {
        const amPhotoRet = items.filter(p => amSet.has(p.id) && p.photolabileRet);
        if(amPhotoRet.length > 0) {
          add('retinoid-am','eher_nicht','Lichtempfindliches Retinoid morgens','Retinol, Retinal und Tretinoin sind lichtempfindlich und können durch UV-Licht an Wirksamkeit verlieren (Adapalen ist photostabiler).','In der Regel abends anwenden und morgens LSF nutzen.',amPhotoRet,'differin','Anwendungshinweis');
        }
      }
      if(pmSet.size > 0) {
        const pmSpf = items.filter(p => pmSet.has(p.id) && p.isSpf);
        if(pmSpf.length > 0) {
          add('spf-in-pm','hinweis','Sonnenschutz in der Abend-Routine','UV-Filter bringen nachts keinen Nutzen und legen sich unnötig als Film auf die Haut.','LSF nur morgens nutzen und abends abwaschen.',pmSpf,null,'Routine-Tipp');
        }
      }
      const hasMoistOrBalm = items.some(p => p.isMoisturizer || p.isOilOrBalm);
      const harshOrActive = items.filter(p => p.isFoamingCleanser || p.ret || p.groups.has('bpo') || p.groups.has('aha') || p.groups.has('bha') || p.groups.has('ascorbic'));
      if(!hasMoistOrBalm && harshOrActive.length > 0) {
        add('active-without-moisturizer','hinweis','Wirkstoff / Schaumreiniger ohne Feuchtigkeitspflege','Aktive Wirkstoffe oder schäumende Reiniger ohne anschließende Creme können die Hautbarriere leichter austrocknen.','Eine leichte Feuchtigkeits- oder Barrierecreme ergänzen.',harshOrActive.slice(0, 2),null,'Basis-Routine-Tipp');
      }
    }

    if(!items.length) missing.push('Noch keine Produkte für einen Kombinationscheck vorhanden.');
    if(input.unresolved?.length) missing.push('Gespeicherte Produkte konnten noch nicht geladen werden.');
    const baseline=missing.length?'unbekannt':'passt';
    const verdict=findings.reduce((v,f)=>ranks[f.severity]>ranks[v]?f.severity:v,baseline);
    findings.sort((a,b)=>ranks[b.severity]-ranks[a.severity]);
    const uniqueSynergies = synergies.filter((syn, idx, arr) => arr.findIndex(x => x.id === syn.id) === idx);
    const basicChecked=items.length>0&&items.every(p=>p.groups.size>0)&&!input.unresolved?.length;
    const checkStatus=findings.length?verdict:(basicChecked?'passt':'unbekannt');
    return {
      coverage:{recognized:items.filter(p=>p.groups.size>0).length,total:items.length,paired,separated,verified:items.filter(p=>p.complete).length},
      checkStatus,basicChecked,version:'evidence-2.1.0',verdict,
      title:!items.length?'Deine Routine ist noch leer':(verdict==='unbekannt'&&findings.length?findings[0].title:labels[verdict]),
      findings,synergies:uniqueSynergies,missing,products:items.map(x=>x.raw),
      scope:'Orientierung zu hinterlegten Regeln (EU 2024/996, EU 1223/2009, AAD 2024, FDA, Embryotox) sowie praxisnahen Alltags- & Layering-Tipps. Keine Garantie individueller Verträglichkeit.',
      empty:!items.length
    };
  }
  const api={assess,normalize,labels,sources,ranks};
  root.KokoroEvidence=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
