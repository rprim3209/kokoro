const {test}=require('node:test');const assert=require('node:assert/strict');const E=require('../js/evidence-engine.js');const D=require('../js/data-safety.js');
const p=(id,classes,name=id)=>({id,name,klassen:classes});
test('unknown is preserved, including empty routines',()=>{assert.equal(E.assess().verdict,'unbekannt');assert.equal(E.assess({products:[p('serum',[])]}).verdict,'unbekannt');});
test('Epiduo alone is not a stacking conflict',()=>{const r=E.assess({products:[{...p('epiduo',['retinoid_rx','bpo'],'Epiduo'),rx:true}]});assert.equal(r.findings.some(f=>f.id==='ret-bpo'),false);assert.notEqual(r.verdict,'konflikt');});
test('vitamin C derivatives do not inherit L-ascorbic acid warning',()=>{const r=E.assess({products:[p('c',['ascorbic'],'Ascorbyl Glucoside Serum'),p('b',['bpo'])]});assert.equal(r.findings.some(f=>f.id==='bpo-laa'),false);});
test('same-session acid and retinoid is caution, not contraindication',()=>{const r=E.assess({products:[p('a',['aha']),p('r',['retinoid_cos'])]});assert.equal(r.verdict,'eher_nicht');assert.ok(r.findings[0].source.url);});
test('AM/PM and alternating evenings do not create same-session flags',()=>{for(const co of [{together:false,dayNightSplit:true},{together:false,cyclingSeparated:true}]){const r=E.assess({products:[p('a',['aha']),p('r',['retinoid_cos'])],coApplication:()=>co});assert.equal(r.findings.length,0);}});
test('pregnancy contraindication is red with reason, action and source',()=>{const r=E.assess({products:[p('rx',['retinoid_rx'])],profile:{pregnancy:true}});assert.equal(r.verdict,'konflikt');assert.ok(r.findings[0].reason&&r.findings[0].action&&r.findings[0].source.url);});
test('red has priority over missing information',()=>{assert.equal(E.assess({products:[p('rx',['retinoid_rx']),p('u',[])],profile:{pregnancy:true}}).verdict,'konflikt');});
test('children require age review, not invented contraindications',()=>{assert.equal(E.assess({products:[p('ret',['retinoid_cos'])],profile:{category:'child'}}).findings[0].id,'age-review');});
test('reviewed formula with no warning only means no recorded conflict',()=>{const r=E.assess({products:[{...p('x',[]),evidence:{formulaVerified:true,sourceUrl:'https://example.org'}}]});assert.equal(r.verdict,'passt');assert.match(r.scope,/Keine Garantie/);});
test('no ingredient-based comedogenicity or cystic-acne score',()=>{const r=E.assess({products:[{...p('x',[]),inci:'Carrageenan, Cocos Nucifera Oil'}]});assert.equal(r.verdict,'unbekannt');assert.equal(r.findings.length,0);});
test('import rejects prototype pollution and malformed lists',()=>{assert.throws(()=>D.snapshot(JSON.parse('{"__proto__":{"polluted":true}}')));assert.throws(()=>D.snapshot({am:['x\x27);alert(1)//']}));assert.throws(()=>D.snapshot({am:'wrong'}));});
test('import normalizes display text, removes JS URLs and untrusted verification',()=>{const s=D.snapshot({customProducts:{x:{id:'x',name:'<img onerror="alert(1)">',url:'javascript:alert(1)',evidence:{formulaVerified:true}}}});assert.ok(!s.customProducts.x.name.includes('<'));assert.equal(s.customProducts.x.url,'');assert.equal(s.customProducts.x.evidence,undefined);});
const B=require('../js/budget-planner.js');
const candidates=[{id:'spf',slot:'spf',price:6},{id:'wash',slot:'reiniger',price:3},{id:'cream',slot:'creme',price:4},{id:'serum',slot:'active',price:20},{id:'rx',slot:'active',price:1,rx:true}];
test('2 products remain 2 when budget changes from 20 to 75',()=>{const a=B.plan({budget:20,maxProducts:2,candidates});const b=B.plan({budget:75,maxProducts:2,candidates});assert.equal(b.products.length,2);assert.deepEqual(a.products.map(p=>p.id),b.products.map(p=>p.id));assert.ok(b.missing.length);});
test('never exceeds budget even when essentials cannot fit',()=>{const r=B.plan({budget:1,maxProducts:3,candidates});assert.equal(r.products.length,0);assert.equal(r.totalCost,0);});
test('owned products preserved within cap, unknown prices never invented',()=>{const r=B.plan({budget:75,maxProducts:2,candidates:[{id:'owned',slot:'creme'},...candidates,{id:'unknown',slot:'active'}],owned:['owned']});assert.equal(r.products[0].id,'owned');assert.equal(r.products[0].cost,0);assert.ok(!r.products.some(x=>x.id==='unknown'||x.id==='rx'));});
test('green rule result is separate from formula verification',()=>{const r=E.assess({products:[p('wash',['support']),p('spf',['uv'])]});assert.equal(r.checkStatus,'passt');assert.equal(r.verdict,'unbekannt');assert.equal(r.coverage.verified,0);assert.equal(r.coverage.paired,1);assert.ok(r.missing.length);});
test('missing groups and unresolved products cannot produce a green rule result',()=>{assert.equal(E.assess({products:[p('x',[])]}).checkStatus,'unbekannt');assert.equal(E.assess({products:[p('x',['support'])],unresolved:['missing']}).checkStatus,'unbekannt');});
test('coverage reports separated applications and warnings still win',()=>{const r=E.assess({products:[p('a',['aha']),p('r',['retinoid_cos'])],coApplication:()=>({together:false})});assert.equal(r.coverage.separated,1);assert.equal(r.coverage.paired,0);assert.equal(E.assess({products:[p('a',['aha']),p('r',['retinoid_cos'])]}).checkStatus,'eher_nicht');});
test('acne profile receives evidence-based follicular and texture guidance',()=>{const r=E.assess({products:[{...p('balsam',[],'Schwerer Cica Balsam'),kat:'creme',inci:'Aqua, Cocos Nucifera Oil, Carrageenan'}],profile:{category:'adult',tags:['akne']}});assert.equal(r.verdict,'eher_nicht');assert.ok(r.findings.some(f=>f.id==='acne-cystic-trigger'));assert.ok(r.findings.some(f=>f.id==='acne-occlusion-risk'));});
test('acne profile with clean hydrogel has no pore warning',()=>{const r=E.assess({products:[{...p('gel',['feuchte'],'Aloe Vera Hydrogel'),kat:'creme',inci:'Aqua, Glycerin, Sodium Hyaluronate, Panthenol'}],profile:{category:'adult',tags:['akne']}});assert.equal(r.checkStatus,'passt');assert.equal(r.findings.length,0);});

// --- evidence-2.0.0 & catalog integrity regression tests ---
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
function loadCatalogCtx(){
  const cat=fs.readFileSync(path.join(__dirname,'../js/catalog.js'),'utf8');
  const ctx={window:{},console,globalThis:{},fetch:()=>Promise.resolve({ok:false})};
  vm.createContext(ctx);
  vm.runInContext(cat.slice(0,cat.indexOf('// Exports')),ctx);
  vm.runInContext(cat.slice(cat.indexOf('function parseCSV('),cat.indexOf('function applyKatalogRows(')),ctx);
  return vm.runInContext('({DB, BABY_DB, TEEN_DB, classifyProductClasses, analyzeInciComedogenicity, parseCSV})',ctx);
}
function gtinOk(ean){
  const d=String(ean||'').replace(/\D/g,'');
  if(![8,12,13,14].includes(d.length))return false;
  let sum=0;for(let i=0;i<d.length-1;i++){const n=+d[d.length-2-i];sum+=n*(i%2===0?3:1);}
  return ((10-(sum%10))%10)===+d[d.length-1];
}

test('Ethylhexyl Salicylate sunscreen is NOT classified as BHA',()=>{
  const {DB,classifyProductClasses}=loadCatalogCtx();
  const cl=classifyProductClasses(DB.anthelios);
  assert.equal(cl.kat,'spf');
  assert.ok(!cl.klassen.includes('bha'));
  assert.ok(cl.klassen.includes('uv'));
});

test('Butylene Glycol and Bio-Mandel are NOT classified as AHA',()=>{
  const {DB,classifyProductClasses}=loadCatalogCtx();
  assert.ok(!classifyProductClasses(DB.m_terra_mizell).klassen.includes('aha'));
  assert.ok(!classifyProductClasses({name:'Feuchtigkeitsserum',inci:'Aqua, Butylene Glycol, Propylene Glycol'}).klassen.includes('aha'));
  assert.ok(classifyProductClasses({name:'Glycolic Acid 7% Toning Solution'}).klassen.includes('aha'));
});

test('Purito trace last-position Copper Tripeptide-1 does NOT conflict; The Ordinary top-4 DOES',()=>{
  const {DB}=loadCatalogCtx();
  const puritoRes=E.assess({products:[DB.purito,DB.cGlow]});
  assert.ok(!puritoRes.findings.some(f=>f.id==='copper-acid-laa'));
  const ordRes=E.assess({products:[DB.ordinaryCopper,DB.cGlow]});
  assert.ok(ordRes.findings.some(f=>f.id==='copper-acid-laa'));
  const ordAha=E.assess({products:[DB.ordinaryCopper,DB.glycolic]});
  assert.ok(ordAha.findings.some(f=>f.id==='copper-acid-laa'));
});

test('analyzeInciComedogenicity returns hasInci:false and maxScore:null without real INCI',()=>{
  const {DB,analyzeInciComedogenicity}=loadCatalogCtx();
  const res=analyzeInciComedogenicity(DB.ha);
  assert.equal(res.hasInci,false);
  assert.equal(res.maxScore,null);
  const res2=analyzeInciComedogenicity(DB.baleaWash);
  assert.equal(res2.hasInci,true);
  assert.equal(res2.maxScore,0);
});

test('evidence-2.0.0 single & profile rules (HQ ban, cos-ret pregnancy, EU BHA <3y, EU 2024/996 retinol cap, fragrance)',()=>{
  assert.equal(E.assess({products:[{id:'hq',name:'Hydroquinone 2% Cream'}]}).verdict,'konflikt');
  assert.ok(E.assess({products:[p('r',['retinoid_cos'],'Retinol 0.2%')],profile:{pregnancy:true}}).findings.some(f=>f.id==='cos-retinoid-pregnancy'));
  assert.ok(E.assess({products:[{id:'bha',name:'2% BHA Leave-On',klassen:['bha']}],profile:{category:'baby'}}).findings.some(f=>f.id==='eu-bha-under3'));
  assert.ok(E.assess({products:[{id:'r1',name:'Retinol 1% Serum',klassen:['retinoid_cos']}]}).findings.some(f=>f.id==='eu-retinol-cap'));
  assert.ok(!E.assess({products:[{id:'r02',name:'Retinol 0.2% Serum',klassen:['retinoid_cos']}]}).findings.some(f=>f.id==='eu-retinol-cap'));
  assert.ok(!E.assess({products:[{id:'ret05',name:'Retinal 0.5% Serum',klassen:['retinoid_cos']}]}).findings.some(f=>f.id==='eu-retinol-cap'));
  assert.ok(E.assess({products:[{id:'pf',name:'Perfumed Cream',ff:false,kat:'creme'}],profile:{category:'baby'}}).findings.some(f=>f.id==='fragrance-baby-sensitive'));
});

test('evidence-2.0.0 pairwise & routineContext rules and synergies',()=>{
  assert.ok(E.assess({products:[p('d',['dapsone'],'Dapson Gel'),p('b',['bpo'],'BPO 5%')]}).findings.some(f=>f.id==='dapsone-bpo'));
  assert.ok(E.assess({products:[p('c',['ascorbic'],'C-Glow'),p('b',['bpo'],'BPO 5%')]}).findings.some(f=>f.id==='bpo-laa'));
  assert.ok(E.assess({products:[p('c',['ascorbic'],'C-Glow'),p('a',['aha'],'AHA 7%')]}).findings.some(f=>f.id==='laa-acid'));
  assert.ok(E.assess({products:[p('c',['ascorbic'],'C-Glow'),p('r',['retinoid_cos'],'Retinol 0.2%')]}).findings.some(f=>f.id==='laa-retinoid'));
  assert.ok(E.assess({products:[p('s',['physical_scrub'],'Walnuss Scrub'),p('r',['retinoid_cos'],'Retinol')]}).findings.some(f=>f.id==='scrub-active'));
  assert.ok(!E.assess({products:[p('a',['aha'],'AHA 7%')]}).findings.some(f=>f.id==='photosensitizer-no-spf'));
  assert.ok(E.assess({products:[p('a',['aha'],'AHA 7%')],routineContext:true}).findings.some(f=>f.id==='photosensitizer-no-spf'));
  assert.ok(E.assess({products:[p('r',['retinoid_cos'],'Retinol 0.2%')],routineContext:true,amIds:['r']}).findings.some(f=>f.id==='retinoid-am'));
  assert.ok(!E.assess({products:[p('ad',['retinoid_rx'],'Adapalen 0.1%')],routineContext:true,amIds:['ad']}).findings.some(f=>f.id==='retinoid-am'));
  const synRes=E.assess({products:[p('c',['ascorbic'],'C-Glow'),p('s',['uv'],'SPF 50'),p('n',['niacinamide'],'Nia 10%'),p('az',['azelaic'],'Azelain'),p('r',['retinoid_cos'],'Retinol'),p('sup',['support'],'Cica Balm'),p('ab',['ab_top'],'Clinda'),p('b',['bpo'],'BPO')],coApplication:()=>({together:false})});
  for(const sid of ['vitc-spf','myth-nia-vitc','aza-nia','ret-barrier','bpo-ab'])assert.ok(synRes.synergies.some(s=>s.id===sid),'Missing synergy: '+sid);
});

test('no broken prodIds in IDEAL_ROUTINES / BUDGET_ROUTINE_TIERS and zero invalid/fake EANs in CSV/DB',()=>{
  const {DB,BABY_DB,TEEN_DB,parseCSV}=loadCatalogCtx();
  const ir=fs.readFileSync(path.join(__dirname,'../js/ideal-routines.js'),'utf8');
  for(const m of ir.matchAll(/prodId:\s*"([^"]+)"/g)){
    const id=m[1];
    assert.ok(DB[id]||BABY_DB[id]||TEEN_DB[id],'Broken prodId: '+id);
  }
  assert.equal(DB.cleanGlow,undefined);
  assert.equal(DB.sebium.ff,false);
  for(const [label,map] of [['DB',DB],['BABY_DB',BABY_DB],['TEEN_DB',TEEN_DB]]){
    for(const [id,prod] of Object.entries(map)){
      if(prod.ean){
        assert.ok(!/^40684000/.test(prod.ean)&&!/^9005800[234]1/.test(prod.ean),`Fake EAN in ${label}.${id}: ${prod.ean}`);
      }
    }
  }
  const rows=parseCSV(fs.readFileSync(path.join(__dirname,'../data/katalog-produkte.csv'),'utf8'));
  assert.equal(rows.length,941);
  assert.ok(!rows[0].hasOwnProperty('\uFEFFean'),'BOM header leaked');
  for(const r of rows){
    if(r.ean)assert.ok(gtinOk(r.ean),'Invalid EAN in CSV: '+r.ean);
  }
});

test('adult routine suggestions enforce exact total caps (2, 3, <=5) with zero Rx auto-suggestions',()=>{
  const catCode=fs.readFileSync(path.join(__dirname,'../js/catalog.js'),'utf8');
  const rulesCode=fs.readFileSync(path.join(__dirname,'../js/rules.js'),'utf8');
  const irCode=fs.readFileSync(path.join(__dirname,'../js/ideal-routines.js'),'utf8');
  const ctx={
    window:{location:{protocol:'https:'}},
    console,
    globalThis:{},
    fetch:()=>Promise.resolve({ok:false}),
    saveState:()=>{},
    renderMain:()=>{},
    showToast:()=>{},
    getActiveProfile:()=>({id:'p1',category:'adult',tags:[]}),
    getActiveProfileCategory:()=>'adult',
    resolveProfileCabinetProduct:null,
    resolveCabinetProduct:null,
    sortRoutine:(arr)=>arr,
    appState:{
      profile:'adult',
      routineComplexity:'minimal',
      useSkinCycling:false,
      pmMode:'a',
      am:[],
      pm_a:[],
      pm_b:[],
      pm_c:[],
      customProducts:{},
      tags:[]
    }
  };
  ctx.window.window=ctx.window;
  vm.createContext(ctx);
  vm.runInContext(catCode,ctx);
  vm.runInContext('resolveProfileCabinetProduct = (id) => DB[id] || BABY_DB[id] || TEEN_DB[id] || null; resolveCabinetProduct = resolveProfileCabinetProduct;',ctx);
  vm.runInContext(rulesCode,ctx);
  vm.runInContext(irCode,ctx);

  const countUnique=()=>vm.runInContext('getFullCabinetProductIds()',ctx);
  const checkNoRx=(ids)=>ids.forEach(id=>{
    const p=vm.runInContext(`DB[${JSON.stringify(id)}]`,ctx);
    assert.ok(p&&!p.rx, 'Auto-suggested Rx product found: '+id);
  });

  for(const routineId of ['acne_barrier','oily_pores','dry_fragile','healthy_glow']){
    ctx.appState.am=[];ctx.appState.pm_a=[];ctx.appState.pm_b=[];ctx.appState.pm_c=[];ctx.appState.useSkinCycling=false;
    vm.runInContext(`syncAdultRoutineToComplexity('minimal', '${routineId}', true)`,ctx);
    let ids=countUnique();
    assert.equal(ids.length,2,`${routineId} minimal expected 2 unique, got ${ids.length}: ${ids}`);
    assert.equal(ctx.appState.useSkinCycling,false);
    assert.equal(ctx.appState.pm_b.length,0);
    assert.equal(ctx.appState.pm_c.length,0);
    checkNoRx(ids);

    vm.runInContext(`syncAdultRoutineToComplexity('basis', '${routineId}', true)`,ctx);
    ids=countUnique();
    assert.equal(ids.length,3,`${routineId} basis expected 3 unique, got ${ids.length}: ${ids}`);
    assert.equal(ctx.appState.useSkinCycling,false);
    assert.equal(ctx.appState.pm_b.length,0);
    assert.equal(ctx.appState.pm_c.length,0);
    checkNoRx(ids);

    vm.runInContext(`syncAdultRoutineToComplexity('comprehensive', '${routineId}', true)`,ctx);
    ids=countUnique();
    assert.ok(ids.length>=4&&ids.length<=5,`${routineId} comprehensive expected 4-5 unique, got ${ids.length}: ${ids}`);
    checkNoRx(ids);
  }

  // Simulate user flow: minimal (2) -> switch to basis (3) & adoptAllMissingProducts -> comprehensive (5) -> minimal (2)
  ctx.appState.am=[];ctx.appState.pm_a=[];ctx.appState.pm_b=[];ctx.appState.pm_c=[];
  ctx.window.selectedIdealRoutineId='acne_barrier';
  vm.runInContext(`syncAdultRoutineToComplexity('minimal', 'acne_barrier', true)`,ctx);
  assert.equal(countUnique().length,2);

  vm.runInContext(`setIdealRoutineComplexity('basis'); adoptAllMissingProducts('am');`,ctx);
  let flowIds=countUnique();
  assert.equal(flowIds.length,3,`Expected 3 unique after 2->3 flow, got ${flowIds.length}: ${flowIds}`);
  assert.equal(ctx.appState.useSkinCycling,false);
  checkNoRx(flowIds);

  vm.runInContext(`setIdealRoutineComplexity('comprehensive'); adoptAllMissingProducts('am');`,ctx);
  flowIds=countUnique();
  assert.ok(flowIds.length>=4&&flowIds.length<=5,`Expected 4-5 unique in comprehensive, got ${flowIds.length}: ${flowIds}`);
  checkNoRx(flowIds);

  vm.runInContext(`setIdealRoutineComplexity('minimal'); adoptAllMissingProducts('am');`,ctx);
  flowIds=countUnique();
  assert.equal(flowIds.length,2,`Expected 2 unique after scaling back to minimal, got ${flowIds.length}: ${flowIds}`);
  checkNoRx(flowIds);
});

test('direct raw-object assess() detects AHA/BHA safely without false positives',()=>{
  const pair=E.assess({products:[{id:'g',name:'Glycolic Acid 7% Toner'},{id:'r',name:'Retinol 0.2% Serum'}]});
  assert.equal(pair.verdict,'eher_nicht');
  assert.ok(pair.findings.some(f=>f.id==='ret-acid'));

  const babyBha=E.assess({products:[{id:'s',name:'BHA 2% Salicylic Acid Liquid'}],profile:{category:'baby'}});
  assert.equal(babyBha.verdict,'konflikt');
  assert.ok(babyBha.findings.some(f=>f.id==='eu-bha-under3'));

  const spf=E.assess({products:[{id:'spf',name:'Anthelios Fluid',inci:'Aqua, Ethylhexyl Salicylate, Butylene Glycol, Citric Acid'}]});
  assert.ok(!E.normalize({id:'spf',name:'Anthelios Fluid',inci:'Aqua, Ethylhexyl Salicylate, Butylene Glycol, Citric Acid'}).groups.has('bha'));
  assert.ok(!E.normalize({id:'spf',name:'Anthelios Fluid',inci:'Aqua, Ethylhexyl Salicylate, Butylene Glycol, Citric Acid'}).groups.has('aha'));
  assert.equal(spf.findings.length,0);
});

test('evidence-2.1.0 blue hinweis tier ranking and everyday basic-routine rules',()=>{
  // Severity ranking order
  assert.ok(E.ranks.passt < E.ranks.unbekannt);
  assert.ok(E.ranks.unbekannt < E.ranks.hinweis);
  assert.ok(E.ranks.hinweis < E.ranks.eher_nicht);
  assert.ok(E.ranks.eher_nicht < E.ranks.konflikt);

  // Pairwise everyday rules
  const oilSpf=E.assess({products:[{id:'oil',name:'Calendula Pflegeöl',kat:'creme'},{id:'spf',name:'Sonnenfluid LSF 50+',kat:'spf'}]});
  assert.equal(oilSpf.verdict,'hinweis');
  assert.ok(oilSpf.findings.some(f=>f.id==='oil-under-spf'));

  const dupSpf=E.assess({products:[{id:'s1',name:'Fluid LSF 50+',kat:'spf'},{id:'s2',name:'Creme LSF 30',kat:'spf'}]});
  assert.ok(dupSpf.findings.some(f=>f.id==='duplicate-spf'));

  const order=E.assess({products:[{id:'oil',name:'Calendula Pflegeöl',kat:'creme'},{id:'ser',name:'Hyaluron Serum',kat:'serum'}]});
  assert.ok(order.findings.some(f=>f.id==='layering-order-hint'));

  const dupClean=E.assess({products:[{id:'c1',name:'Waschgel Mild',kat:'reiniger'},{id:'c2',name:'Reinigungsschaum',kat:'reiniger'}]});
  assert.ok(dupClean.findings.some(f=>f.id==='duplicate-cleanser'));

  // Oil cleanser + water/gel cleanser = valid Double Cleansing (NO duplicate-cleanser tip!)
  const dblClean=E.assess({products:[{id:'c1',name:'Reinigungsöl',kat:'reiniger'},{id:'c2',name:'Waschgel Mild',kat:'reiniger'}]});
  assert.ok(!dblClean.findings.some(f=>f.id==='duplicate-cleanser'));

  const dupMoist=E.assess({products:[{id:'m1',name:'Tagescreme',kat:'creme'},{id:'m2',name:'Nachtcreme',kat:'creme'}]});
  assert.ok(dupMoist.findings.some(f=>f.id==='duplicate-moisturizer'));

  const niaStack=E.assess({products:[{id:'n1',name:'B-Bomb 10% Niacinamide',kat:'serum',klassen:['niacinamide']},{id:'n2',name:'Creme mit Niacinamid',kat:'creme',klassen:['niacinamide']}]});
  assert.ok(niaStack.findings.some(f=>f.id==='niacinamide-stacking'));

  const fragStack=E.assess({products:[{id:'f1',name:'Aqua Serum',kat:'serum',ff:false},{id:'f2',name:'Tagescreme',kat:'creme',ff:false}]});
  assert.ok(fragStack.findings.some(f=>f.id==='fragrance-stacking'));

  // Profile rules (dry/sensitive only)
  const dryBase=E.assess({products:[{id:'f',name:'Reinigungsschaum',kat:'reiniger'}],profile:{category:'adult',tags:['Trocken']}});
  assert.ok(dryBase.findings.some(f=>f.id==='drying-base-for-dry'));
  assert.ok(!E.assess({products:[{id:'f',name:'Reinigungsschaum',kat:'reiniger'}],profile:{category:'adult'}}).findings.some(f=>f.id==='drying-base-for-dry'));

  const micellar=E.assess({products:[{id:'m',name:'Mizellenwasser Sensitiv',kat:'reiniger'}],profile:{category:'adult',subtitle:'Trocken & Sensibel'}});
  assert.ok(micellar.findings.some(f=>f.id==='micellar-rinse-tip'));

  // Routine context rules
  const spfPm=E.assess({products:[{id:'spf',name:'LSF 50+',kat:'spf'}],routineContext:true,pmIds:['spf']});
  assert.ok(spfPm.findings.some(f=>f.id==='spf-in-pm'));

  const amNoSpf=E.assess({products:[{id:'w',name:'Waschgel',kat:'reiniger'},{id:'c',name:'Creme',kat:'creme'}],routineContext:true,amIds:['w','c']});
  assert.ok(amNoSpf.findings.some(f=>f.id==='am-missing-spf'));

  const actNoMoist=E.assess({products:[{id:'r',name:'Retinol 0.2%',kat:'active',klassen:['retinoid_cos']},{id:'s',name:'LSF 50+',kat:'spf'}],routineContext:true,amIds:['s'],pmIds:['r']});
  assert.ok(actNoMoist.findings.some(f=>f.id==='active-without-moisturizer'));

  // Clean 2-product minimal routine stays green (0 findings, no oil-under-spf / no active-without-moisturizer!)
  const {DB}=loadCatalogCtx();
  const minimalClean=E.assess({products:[DB.baleaWash,DB.baleaSpf],routineContext:true,amIds:['baleaWash','baleaSpf'],pmIds:['baleaWash'],coApplication:()=>({together:true})});
  assert.equal(minimalClean.checkStatus,'passt');
  assert.equal(minimalClean.findings.length,0);

  // Clean 3-product basis routine stays green (ordinary cream under SPF is NOT oil-under-spf!)
  const basisClean=E.assess({products:[DB.baleaWash,DB.baleaCreme,DB.baleaSpf],routineContext:true,amIds:['baleaWash','baleaCreme','baleaSpf'],pmIds:['baleaWash','baleaCreme'],coApplication:()=>({together:true})});
  assert.equal(basisClean.checkStatus,'passt');
  assert.equal(basisClean.findings.length,0);
});




