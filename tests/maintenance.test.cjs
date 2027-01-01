const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'maintain_catalog.py');

function runMaintainer(args) {
  const out = execFileSync('python3', [SCRIPT, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 15000,
  });
  return JSON.parse(out);
}

test('maintain_catalog offline audit validates EANs, staleness, hazards, and compliance', () => {
  const report = runMaintainer(['--json', '--as-of', '2026-12-30', '--strict-eans']);

  assert.equal(report.schema_version, 'kokoro-maintenance-1.0');
  assert.equal(report.mode, 'offline');
  assert.equal(report.summary.total_invalid_eans, 0);

  const katalog = report.csvs.find((c) => c.file === 'data/katalog-produkte.csv');
  const dmPilot = report.csvs.find((c) => c.file === 'data/dm-pilot-produkte.csv');
  assert.ok(katalog && dmPilot);
  assert.equal(katalog.total_rows, 941);
  assert.equal(dmPilot.total_rows, 187);
  assert.equal(katalog.invalid_eans_count, 0);
  assert.equal(dmPilot.invalid_eans_count, 0);

  // Staleness detection (>90d as of 2026-12-30)
  assert.ok(katalog.stale_rows >= 880, `Expected >=880 stale rows in katalog, got ${katalog.stale_rows}`);
  assert.equal(dmPilot.stale_rows, 187);

  // Cleaned production catalog must have zero OBF noise or baby safety hazards
  assert.equal(katalog.obf_noise_count, 0);
  assert.equal(katalog.baby_safety_misclassifications_count, 0);

  // Curated verified INCI coverage & allergen/retinoid detection
  assert.equal(report.summary.verified_inci_count, 14);
  const baleaAqua = report.curated_verified_inci.find((p) => p.id === 'baleaAqua');
  const baleaWash = report.curated_verified_inci.find((p) => p.id === 'baleaWash');
  const retinol = report.curated_verified_inci.find((p) => p.id === 'retinol');
  const aGame5 = report.curated_verified_inci.find((p) => p.id === 'aGame5');

  assert.ok(baleaAqua);
  assert.ok(baleaAqua.new_2026_allergens.includes('Tetramethyl Acetyloctahydronaphthalenes'));
  assert.ok(baleaAqua.new_2026_allergens.includes('Geranyl Acetate'));
  assert.ok(baleaAqua.flags.includes('FRAGRANCE_DECLARED'));

  assert.ok(baleaWash);
  assert.equal(baleaWash.classic_24_allergens.length, 0);
  assert.equal(baleaWash.new_2026_allergens.length, 0);
  assert.equal(baleaWash.flags.length, 0);

  assert.ok(retinol);
  assert.ok(retinol.eu_2024_996_retinoids.includes('Retinol'));
  assert.ok(retinol.flags.includes('EU_2024_996_RETINOL_CAP'));

  assert.ok(aGame5);
  assert.ok(aGame5.retinoids_outside_2024_996.includes('Retinal'));
  assert.equal(aGame5.eu_2024_996_retinoids.length, 0);

  // Rollout compliance checks
  assert.equal(report.compliance.unofficial_dmtech_gated_off_by_default, true);
  assert.equal(report.compliance.settings_has_odbl_and_cc_by_sa_attribution, true);
  assert.equal(report.compliance.retailer_cdn_hotlinks_total, 0);
});

test('maintain_catalog --scan-inci detects classic and EU 2023/1545 allergens accurately', () => {
  const res = runMaintainer([
    '--scan-inci',
    'Aqua, Linalool, Limonene, Linalyl Acetate, Retinyl Palmitate, Parfum',
  ]);
  assert.equal(res.ok, true);
  assert.deepEqual(res.scan.classic_24_allergens, ['Limonene', 'Linalool']);
  assert.deepEqual(res.scan.new_2026_allergens, ['Linalyl Acetate']);
  assert.deepEqual(res.scan.eu_2024_996_retinoids, ['Retinyl Palmitate']);
  assert.ok(res.scan.generic_fragrance.includes('Parfum'));
});

test('maintain_catalog audit_csv flags synthetic baby foot peel and non-cosmetic noise', () => {
  const py = `
import csv, datetime as dt, json, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path('scripts').resolve()))
import maintain_catalog as mc
with tempfile.TemporaryDirectory() as td:
    p = pathlib.Path(td) / 'synthetic.csv'
    with p.open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=['ean','name','katalog','age_band','flag_under3_intended','source_url','checked_at','source_file'])
        w.writeheader()
        w.writerow({'ean':'4533213040984','name':'Baby Foot Masque Chaussette Pour Les Pieds Liberta','katalog':'baby_kind','age_band':'baby_0_36m','flag_under3_intended':'yes','source_url':'https://world.openbeautyfacts.org/product/4533213040984','checked_at':'2026-12-30','source_file':'synthetic'})
        w.writerow({'ean':'9782253122111','name':'Doliprane bebe','katalog':'baby_kind','age_band':'baby_0_36m','flag_under3_intended':'yes','source_url':'https://world.openbeautyfacts.org/product/9782253122111','checked_at':'2026-12-30','source_file':'synthetic'})
    mc.ROOT = pathlib.Path(td)
    print(json.dumps(mc.audit_csv(p, dt.date(2026, 12, 30), 90)))
`;
  const out = execFileSync('python3', ['-c', py], { cwd: ROOT, encoding: 'utf8', timeout: 10000 });
  const res = JSON.parse(out);
  assert.equal(res.baby_safety_misclassifications_count, 1);
  assert.equal(res.baby_safety_misclassifications[0].ean, '4533213040984');
  assert.equal(res.obf_noise_count, 1);
  assert.equal(res.obf_noise[0].ean, '9782253122111');
});
