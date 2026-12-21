// Weekly price check: reads today's prices from the Decking Perth online shop and updates the
// PRODUCTS list in the given file (index.html on the board, price-engine.js on the website).
// Usage: node tools/price-check.mjs <file> <report.md>
// Products the file doesn't have are skipped. A price that moves by more than half is not applied,
// only reported, in case the shop listing changed to a different product or pack size.
import fs from 'node:fs';

const SHOP = 'https://shop.deckingperth.com.au/products/';
// key: [shop product handle, variant title (blank = first variant)]
const SINGLE = {
  merbau140rl: ['140-x-19-merbau-decking-r-l', '140 x 19mm / Raw'],
  merbau140rlo: ['140-x-19-merbau-decking-r-l', '140 x 19mm / Pre-oiled'],
  merbau140fj: ['140-x-19-merbau-decking-f-j', '140 x 19mm / 5.7m / Raw'],
  spotgum135rl: ['spotted-gum-135-x-19-r-l-decking'],
  blackbutt136rl: ['blackbutt-136-x-22mm-decking'],
  jarrah135rl: ['jarrah-decking-135-x-19'],
  trexTranscend: ['trex-transcend-tiki-torch'],
  trexLineage: ['trex-transcend-lineage-decking-carmel'],
  trexSelect: ['trex-select-decking-millstone'],
  msMeridian: ['moisture-shield-meridian-shoreside'],
  msVision: ['moisture-shield-vision-composite-decking-cold-brew'],
  msElevate: ['moisture-shield-elevate-decking-lake-fog'],
  evaInfinity: ['eva-last-infinity-is-decking-coastal-blackbutt-135-x-25mm-5-4m'],
  evaPioneer: ['eva-last-pioneer-decking-blackbutt'],
  evaApex: ['eva-last-apex-plus-decking-himalayan-cedar'],
  everdeck: ['everdeck-wheatfield-brown'],
  modwoodNG: ['modwood-natural-grain-decking-jarrah', '137 x 23mm'],
  modwoodXG: ['modwood-xtreme-guard-decking-golden-sand'],
  deckoVoyage: ['deckorators-surestone-amalfi'],
  concrete: ['westbuild-general-purpose-concrete-20-kg', '20kg bag'],
  mungo135: ['hobson-mungo-ramplug-hex-head-10mm', 'M10 x 135mm Each'],
  bolts: ['hobson-bolt-m10-x-120mm', 'M10 x 100mm - Box of 50'],
  tripleGrip: ['pryda-triple-grip-galvanised'],
  tape: ['vapourseal', '50mm x 20m'],
  screwSS65: ['hobson-decking-screws', '10g 65mm 304SS - box of 1000'],
  camoClips: ['camo-edgeclip-fastener-for-timber-joists', 'box of 450'],
  capTor: ['starborn-cap-tor-xd-epoxy-screws-timber'],
  oil10: ['intergrain-ultradeck-timber-oil'],
  cutekCD50: ['cutek-extreme-cd50', '10 litres'],
  equisolE365: ['equisol-pro-e365', '10L'],
  ultraprep: ['intergrain-ultraprep-timber-cleaner', 'Garden Safe'],
  cdPedExt: ['clickdeck-adjustable-pedestals', 'Adds 80mm'],
  cdPostBase: ['clickdeck-aluminium-post-post-brackets', 'Post Base Bracket'],
  cdPostTop: ['clickdeck-aluminium-post-post-brackets', 'Post Top Bracket'],
  cdClip: ['clickdeck-decking-frame-fixings-connectors', 'Hold Down Clip'],
  cdCorner: ['clickdeck-decking-frame-fixings-connectors', 'Corner Brackets'],
  cdJoiner: ['clickdeck-decking-frame-fixings-connectors', 'Joiners for 55/110'],
  cdHex: ['clickdeck-decking-frame-fixings-connectors', '20mm Hex Screw'],
  cdAlufix: ['clickdeck-general-accessories', 'Alufix']
};
// lengths or sizes whose shop variant titles don't start with the size: [handle, {size in the file: start of the variant title}]
const NAMED = {
  h4x88: ['pine-h4-treated-5-4m-extreme-joist', {5.4: '88 x 44mm'}],
  cd55: ['clickdeck-aluminium-joist-bearers-55mm-profile', {3.6: '3600mm', 4.8: '4800mm', 6.0: '6000mm'}],
  cd110: ['clickdeck-aluminium-joist-bearers-110mm-profile', {3.6: '3600mm', 4.8: '4800mm', 6.0: '6000mm'}],
  cdPost: ['clickdeck-aluminium-post-post-brackets', {6.0: 'Aluminium Post'}],
  cdPed: ['clickdeck-adjustable-pedestals', {25: '10 - 25mm', 35: '24 - 35mm', 47: '33 - 47mm', 70: '45 - 70mm', 109: '67 - 109mm', 190: '95 - 190mm'}]
};
// priced by length or size: the variant title starts with the length ("3.6m") or size ("100mm")
const MULTI = {
  pine90x45: 'pine-h3-treated-45-x-90mm',
  pine90x35: 'pine-h3-treated-35-x-90mm',
  pine140x45: 'pine-h3-treated-45-x-140mm',
  pine190x45: 'pine-h3-treated-45-x-190mm',
  postH4: 'pine-h4-treated-90-x-90mm',
  fasciaMerbau188: 'prolam-merbau-188-x-30mm-fascia',
  fasciaPine188: 'design-pine-fascia-30-x-188mm',
  stirrupL: 'maxi-metal-galvanised-stirrups'
};
// one length only, the variants are colours
const FIXED = { fasciaEva150: ['eva-last-infinity-fascia-board', '4.8'] };

const [file, reportFile] = process.argv.slice(2);
let lines = fs.readFileSync(file, 'utf8').split('\n');
const changes = [], problems = [], fetchErrors = [];
process.on('uncaughtException', e => {
  const msg = 'The price checker crashed: ' + (e && e.stack || e) + '\n';
  fs.writeFileSync(reportFile, msg);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '```\n' + msg + '```\n');
  console.error(msg); process.exit(1);
});
const cache = {};

async function product(h) {
  if (!(h in cache)) {
    try {
      const r = await fetch(SHOP + h + '.js', { headers: { 'user-agent': 'Mozilla/5.0 (price-check)', accept: 'application/json' } });
      const txt = await r.text();
      if (!r.ok) { fetchErrors.push(`${h}: shop answered ${r.status}`); cache[h] = null; }
      else { try { cache[h] = JSON.parse(txt); } catch (e) { fetchErrors.push(`${h}: not a product (${txt.slice(0, 80).replace(/\s+/g, ' ')})`); cache[h] = null; } }
    } catch (e) { fetchErrors.push(`${h}: ${e.message}`); cache[h] = null; }
  }
  return cache[h];
}
const money = c => +(c / 100).toFixed(2);
const fmt = n => '$' + n.toFixed(2);
const lineOf = k => lines.findIndex(l => new RegExp("^\\s*'?" + k + "'?\\s*:\\s*\\{").test(l));
const nameOf = i => (lines[i].match(/name:'([^']*)'/) || [])[1] || '';

function apply(k, i, what, oldV, newV, edit) {
  const label = nameOf(i) + (what ? ', ' + what : '');
  if (Math.round(oldV * 100) === Math.round(newV * 100)) return;
  if (oldV > 0 && Math.abs(newV - oldV) / oldV > 0.5) {
    problems.push(`${label}: shop now says ${fmt(newV)} (was ${fmt(oldV)}). That's a big jump, so it was NOT changed. Check it and set it by hand if it's right.`);
    return;
  }
  lines[i] = edit(lines[i]);
  changes.push(`${label}: ${fmt(oldV)} → ${fmt(newV)}`);
}

function setEntry(line, size, val) {
  return line.replace(/(lengths|sizes):\{([^}]*)\}/, (m, kind, body) => kind + ':{' + body.split(',').map(e => {
    const [a, b] = e.split(':'); if (b == null || +a.trim() !== +size) return e;
    return a + ':' + val.toFixed(2);
  }).join(',') + '}');
}

for (const [k, [h, vt]] of Object.entries(SINGLE)) {
  const i = lineOf(k); if (i < 0) continue;
  const p = await product(h);
  if (!p) { problems.push(`${nameOf(i)}: couldn't find it in the shop any more (${SHOP + h}).`); continue; }
  const v = vt ? p.variants.find(x => x.title === vt) || p.variants.find(x => x.title.toLowerCase().includes(vt.toLowerCase())) : p.variants[0];
  if (!v) { problems.push(`${nameOf(i)}: the shop no longer lists "${vt}" (${SHOP + h}).`); continue; }
  const oldV = +(lines[i].match(/price:\s*([\d.]+)/) || [])[1];
  const newV = money(v.price);
  apply(k, i, '', oldV, newV, l => l.replace(/price:\s*[\d.]+/, 'price:' + newV.toFixed(2)));
}

for (const [k, h] of Object.entries(MULTI)) {
  const i = lineOf(k); if (i < 0) continue;
  const p = await product(h);
  if (!p) { problems.push(`${nameOf(i)}: couldn't find it in the shop any more (${SHOP + h}).`); continue; }
  const body = (lines[i].match(/(?:lengths|sizes):\{([^}]*)\}/) || [])[1] || '';
  const unit = /sizes:/.test(lines[i]) ? 'mm' : 'm';
  for (const e of body.split(',')) {
    const [a, b] = e.split(':'); if (b == null) continue;
    const size = +a.trim(), oldV = +b;
    const v = p.variants.find(x => parseFloat(x.title) === size);
    if (!v) { problems.push(`${nameOf(i)}, ${size}${unit}: the shop no longer lists this ${unit === 'mm' ? 'size' : 'length'}.`); continue; }
    apply(k, i, size + unit, oldV, money(v.price), l => setEntry(l, size, money(v.price)));
  }
}

for (const [k, [h, map]] of Object.entries(NAMED)) {
  const i = lineOf(k); if (i < 0) continue;
  const p = await product(h);
  if (!p) { problems.push(`${nameOf(i)}: couldn't find it in the shop any more (${SHOP + h}).`); continue; }
  const unit = /sizes:/.test(lines[i]) ? 'mm' : 'm';
  const body = (lines[i].match(/(?:lengths|sizes):\{([^}]*)\}/) || [])[1] || '';
  for (const e of body.split(',')) {
    const [a, b] = e.split(':'); if (b == null) continue;
    const size = +a.trim(), oldV = +b, vt = Object.entries(map).find(([s]) => +s === size);
    if (!vt) continue;
    const v = p.variants.find(x => x.title.toLowerCase().startsWith(vt[1].toLowerCase()));
    if (!v) { problems.push(`${nameOf(i)}, ${size}${unit}: the shop no longer lists "${vt[1]}" (${SHOP + h}).`); continue; }
    apply(k, i, size + unit, oldV, money(v.price), l => setEntry(l, size, money(v.price)));
  }
}

for (const [k, [h, size]] of Object.entries(FIXED)) {
  const i = lineOf(k); if (i < 0) continue;
  const p = await product(h);
  if (!p) { problems.push(`${nameOf(i)}: couldn't find it in the shop any more (${SHOP + h}).`); continue; }
  const oldV = +((lines[i].match(new RegExp('[{,]\\s*' + size.replace('.', '\\.') + '\\s*:\\s*([\\d.]+)')) || [])[1]);
  apply(k, i, size + 'm', oldV, money(p.variants[0].price), l => setEntry(l, size, money(p.variants[0].price)));
}

if (changes.length) fs.writeFileSync(file, lines.join('\n'));
let md = '';
if (changes.length) md += `### Prices updated (inc GST)\n\n${changes.map(c => '- ' + c).join('\n')}\n\nThese are already live. Online quote links you've already sent keep the prices they were sent with.\n\n`;
if (problems.length) md += `### Needs a look\n\n${problems.map(c => '- ' + c).join('\n')}\n`;
if (fetchErrors.length) md += `\n<details><summary>Shop lookups that failed</summary>\n\n${fetchErrors.map(c => '- ' + c).join('\n')}\n</details>\n`;
if (!md) md = 'All prices match the Decking Perth shop. Nothing changed.\n';
fs.writeFileSync(reportFile, md);
console.log(md);
const out = process.env.GITHUB_OUTPUT;
if (out) fs.appendFileSync(out, `changed=${changes.length > 0}\nreport=${changes.length + problems.length > 0}\n`);
