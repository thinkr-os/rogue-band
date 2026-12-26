/** Splits words into singable syllables by spelling rules: English first, with vowel groups of other European languages. No dictionary beyond the words songs use most and rules get wrong. */
const V = 'aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿœıăąęěůűőāēīōūий', isV = (c) => V.includes(c);
// hyphenated by ear; anything not listed goes through the rules
const EX = {}; for (const w of `ev-ery ev-ery-thing ev-ery-one ev-ery-bod-y ev-ery-day ev-ery-where ev-ery-time ev-er nev-er for-ev-er what-ev-er how-ev-er peo-ple lit-tle fi-re busi-ness some-thing some-one some-times some-where some-bod-y some-how some a-ny-thing a-ny-one a-ny-bod-y a-ny-more an-y man-y bod-y no-bod-y
come be-come wel-come love loved lov-er lov-ing gone done none one once lone-ly lone-some a-lone be-fore there-fore where-fore a-way al-ways be-ing do-ing go-ing see-ing i-de-a i-de-as real real-ly re-al-ize re-al-ized re-al-i-ty cre-ate cre-at-ed cre-a-tion cre-a-tor cre-a-tive po-et po-em po-e-try qui-et sci-ence di-et li-on ri-ot vi-o-lence vi-o-lent di-a-mond di-a-monds vi-o-lin pi-an-o ra-di-o vid-e-o vid-e-os stu-di-o au-di-o ra-tio
heav-en sev-en e-lev-en e-ven e-vil dev-il hav-ing mov-ing mov-ie mov-ies mon-ey hon-ey ba-by ba-bies la-dy la-dies cra-zy la-zy on-ly o-ver un-der o-pen o-cean to-day to-night to-geth-er to-mor-row toward towards moth-er fa-ther broth-er oth-er an-oth-er wheth-er weath-er feath-er leath-er noth-ing sum-mer win-ter
lan-guage beau-ti-ful beau-ty beau-ties house hous-es use used us-er us-ing cause be-cause please leave live lives liv-ing alive a-live life-time life-style time-less home-less hope-less name-less use-less price-less love-less shame-less care-ful care-less more more-o-ver sure-ly tru-ly ti-tle bat-tle bot-tle set-tle set-tled trou-ble trou-bled dou-ble sam-ple sim-ple peo-ple's cou-ple peb-ble
hour hours our ours your yours four pour sour flow-er flow-ers pow-er pow-ers show-er tow-er low-er high-er fly-er buy-er prayer prayers world worlds girl girls curl pearl earl wire tire ti-red de-si-re en-ti-re em-pi-re
poi-son per-son les-son rea-son sea-son pris-on cous-in jeans means reached watched a-gain a-gainst cap-tain moun-tain foun-tain cur-tain cer-tain bar-gain
whole here there where were are have give gave given giv-en driv-en ris-en cho-sen fro-zen bro-ken spo-ken wo-ken to-ken tak-en shak-en
i'm i'll i'd i've you're you'll you'd you've we're we'll we'd we've they're they'll they'd they've he's he'll he'd she's she'll she'd it's it'll that's that'll what's there's here's let's don't won't can't ain't aren't weren't isn't wasn't doesn't didn't hadn't hasn't haven't couldn't wouldn't shouldn't mustn't y'all
is-n't was-n't does-n't did-n't had-n't has-n't have-n't could-n't would-n't should-n't must-n't it-'ll that-'ll could-'ve would-'ve should-'ve
gon-na wan-na got-ta kin-da sor-ta out-ta fi-nna trynna tryn-na lem-me gim-me dun-no hus-tle hus-tler hus-tlers hus-tlin mus-cle whis-tle cas-tle wres-tle this-tle sub-tle
u-su-al u-su-al-ly ca-su-al ac-tu-al ac-tu-al-ly vis-u-al per-pet-u-al sit-u-a-tion grad-u-ate e-val-u-ate man-u-al an-nu-al ru-in ru-ined flu-id su-i-cide gen-u-ine cru-el fu-el du-el je-wel jew-els tow-el vow-el tri-al di-al vi-al de-ni-al so-cial spe-cial of-fi-cial
the-o-ry the-a-ter the-a-tre re-act re-ac-tion be-yond be-hind be-low be-side be-sides be-tween be-lieve be-lieved be-lie-ver be-liev-er be-gin be-gan pre-tend re-mem-ber re-mem-bered sep-a-rate dif-ferent dif-fer-ence fa-vor-ite cam-era fam-i-ly fam-i-lies choc-o-late veg-e-ta-ble com-fort-a-ble in-ter-est-ing in-ter-est
area a-re-a ar-e-a ar-e-as i-ron i-ro-ny sta-di-um pre-mi-um a-li-en a-li-ens me-di-a me-di-um ma-ni-ac bru-tal-i-ty lo-yal loy-al loy-al-ty roy-al roy-al-ty roy-al-ties voy-age play-er play-ers pay-ing say-ing pray-ing stay-ing lay-ing play-ing may-be be-ings see-ings ca-re-er
nigga nig-ga nig-gas nig-ga's bitch bitch-es moth-er-fuck-er moth-er-fuck-ers moth-er-fuck-in moth-er-fuck-ing o-kay al-right al-read-y al-most al-though all-right hal-le-lu-jah
mister mis-ter mr mrs doc-tor dr jesus je-sus christ-mas wednes-day tues-day thurs-day fri-day sat-ur-day sun-day mon-day choir choirs squirrel through though thought eight eight-een eight-y height weight straight
naive na-ive na-ked wick-ed sa-cred ha-tred kin-dred hun-dred hun-dreds rug-ged jag-ged crook-ed learn-ed bless-ed be-lov-ed ag-ed dog-ged two-faced shit-faced safe-ty nine-teen nine-ty some-what else-where rec-ipe rec-i-pe rec-i-pes a-pos-tro-phe ka-ra-te ca-fe finale fi-nal-e co-yo-te sim-i-le vi-ce ver-sa mach-e-te adi-os a-di-os per-suade co-op co-op-er-ate co-in-ci-dence re-in-force`.split(/\s+/)) if (w) EX[w.replace(/-/g, '')] ??= w.split('-');
for (const [k, v] of Object.entries({ desire: 'de-sire', entire: 'en-tire', empire: 'em-pire', tired: 'tired', fire: 'fire', different: 'dif-fer-ent', career: 'ca-reer', vice: 'vice', isnt: 'is-nt', "ain't": "ain't", given: 'giv-en', nigga: 'nig-ga', trynna: 'tryn-na', area: 'ar-e-a', theatre: 'the-a-tre', naive: 'na-ive', mister: 'mis-ter', jesus: 'je-sus', alive: 'a-live', recipe: 'rec-i-pe', finale: 'fi-na-le', adios: 'a-di-os', loyal: 'loy-al', persuade: 'per-suade', coeur: 'coeur', "this'll": "this-'ll", happier: 'hap-pi-er', soldier: 'sol-dier', soldiers: 'sol-diers', peyote: 'pe-yo-te', nuevo: 'nue-vo', valuable: 'val-ua-ble', realtime: 'real-time', "didn't": "did-n't", "wasn't": "was-n't", "doesn't": "does-n't", "isn't": "is-n't", "hadn't": "had-n't", "hasn't": "has-n't", "haven't": "have-n't", "couldn't": "could-n't", "wouldn't": "would-n't", "shouldn't": "should-n't", "mustn't": "must-n't", "it'll": "it-'ll", "that'll": "that-'ll", everybody: 'ev-ery-bod-y' })) EX[k] = v.split('-');
const PAIR = new Set('bl br ch cl cr dr dw fl fr gh gl gn gr kl kn kr ph pl pr ps qu rh sc sh sk sl sm sn sp sq st sw th tr tw wh wr'.split(' ')), DIG = new Set('ch sh th ph gh wh ck ng qu'.split(' ')), TRI = new Set('scr spr str shr thr spl sch chr'.split(' '));
const TWO = { en: /^(ia|io|iu|ea[^dnrstlkpmcfvgbz]|eo|ua|uo|iou|eou|uou|yi|ii|uu|aa|ao|ae)$/, xx: /^(ia|io|iu|eo|ea|ua|oa|ae|ao|ue|uo|ie)$/ };
/** Vowel groups that make one sound in a language; everything else between two consonants that has two vowels is split. */
const ONE = { de: /^(ei|ai|au|eu|äu|ie|aa|ee|oo|ih|ey|ay|ou|oi|oo|ieh)$/, fr: /^(ai|au|eau|ei|eu|ie|oe|oi|ou|ui|œu|aî|oî|où|oû|ay|ey|oy|io|ia|ieu|iai|oui|uei|iè|ié|éa|ue|ué|ui|ua)$/, es: /^(ai|ei|oi|au|eu|ou|ia|ie|io|iu|ua|ue|ui|uo|ay|ey|oy|uy|iá|ié|ió|ué|uá|ái|éi|ói|áu|éu|ya|ye|yo|yu)$/, it: /^(ai|ei|oi|ui|au|eu|ia|ie|io|iu|ua|ue|uo|iù|ià|iò|iè|uò|iei|uoi|iai)$/, pt: /^(ai|ei|oi|ui|au|eu|iu|ou|ão|õe|ãe|ia|io|ua|ue|ié|iá)$/, nl: /^(aa|ee|oo|uu|ie|oe|eu|ui|ou|au|ij|ei|aai|ooi|oei|ieu|eeu)$/ };

/** @returns {string[]} the parts, which join to the word as written */
export function syllabify(word, lang = 'en') {
  const lead = /^[^\p{L}\p{N}']*/u.exec(word)[0], tail = /[^\p{L}\p{N}']*$/u.exec(word.slice(lead.length))[0], core = word.slice(lead.length, word.length - tail.length); if (!core) return [word];
  let parts; if (/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(core)) parts = [...core].reduce((a, c) => (/[ゃゅょぁぃぅぇぉャュョっッー]/.test(c) && a.length ? a[a.length - 1] += c : a.push(c), a), []); // one sign, one syllable
  else if (/\p{N}/u.test(core)) parts = digits(core); else if (/[-–]/.test(core)) parts = core.split(/(?<=[-–])/).flatMap(p => syllabify(p, lang)); else parts = split(core, lang);
  parts[0] = lead + parts[0]; parts[parts.length - 1] += tail; return parts;
}
export const countSyllables = (w, lang) => syllabify(w, lang).length;
const NUM = [1, 1, 1, 1, 1, 1, 1, 2, 1, 1]; /** Numbers stay whole: nobody wants "2-4". */ const digits = (s) => [s];
export const spokenWeight = (w, lang) => { const m = /\d+/.exec(w); return m ? Math.max(1, [...m[0]].reduce((s, d) => s + NUM[+d], 0)) : countSyllables(w, lang); };
function split(core, lang) {
  const low = core.toLowerCase().replace(/\u2019/g, "'"); if (lang === 'en' || !lang) { const e = known(low); if (e) return cutLike(core, e); const m = /^(.*)('s|'d|s')$/.exec(low); if (m && known(m[1])) { const p = [...known(m[1])]; p[p.length - 1] += m[2]; return cutLike(core, p); } }
  const w = low, n = w.length, nuc = []; const en = lang === 'en' || !lang;
  for (let i = 0; i < n; i++) {
    if (!isV(w[i])) continue; if (w[i] === 'y' && i === 0 && isV(w[1] || '')) continue; if (w[i] === 'u' && w[i - 1] === 'q') continue; if (w[i] === 'y' && i > 0 && isV(w[i + 1] || '') && isV(w[i - 1]) && en) continue;
    let j = i; while (j + 1 < n && isV(w[j + 1]) && !(w[j + 1] === 'y' && isV(w[j + 2] || '') && en)) j++;
    let a = i; if (en && w[i] === 'u' && w[i - 1] === 'g' && j > i) a = i + 1; // guess, guitar
    for (; a <= j;) { let z = j; if (en) z = groupEn(w, a, j, n); else { const one = ONE[lang]; let k = Math.min(j, a + 2); while (k > a && !(one ? one.test(w.slice(a, k + 1)) : !TWO.xx.test(w.slice(a, k + 1)))) k--; z = k; } nuc.push([a, z]); a = z + 1; } i = j;
  }
  if (en) silent(w, nuc, n); else if (lang === 'fr' && nuc.length > 1) { const [a, z] = nuc.at(-1); if (a === z && w[a] === 'e' && (z === n - 1 || (z === n - 2 && w[n - 1] === 's') || /ent$/.test(w) && z === n - 3)) nuc.pop(); }
  if (nuc.length < 2) return [core]; const cuts = [];
  for (let i = 0; i + 1 < nuc.length; i++) { const a = nuc[i][1] + 1, b = nuc[i + 1][0], c = w.slice(a, b).replace(/'/g, ''), L = b - a; let k; if (L === 0) k = a; else if (L === 1) k = en && w[a] === 'x' ? a + 1 : a; else if (en && L > 1 && w[a] !== w[a + 1] && /^(ed|ing|in'?|er|ers|est)$/.test(w.slice(b))) k = b; else if (L === 2) k = DIG.has(c) && c !== 'ck' && c !== 'ng' ? a : c === 'ck' || c === 'ng' ? b : PAIR.has(c) && c[1] !== 's' && !/^s[^h]/.test(c) ? a : /l$/.test(c) && b === n - 2 && w.endsWith('le') ? a : a + 1; else k = TRI.has(w.slice(b - 3, b)) ? b - 3 : PAIR.has(w.slice(b - 2, b)) ? b - 2 : b - 1; if (w[k] === "'" && k < b) k++; cuts.push(Math.min(b, Math.max(a, k))); }
  const out = []; let p = 0; for (const c of cuts) { out.push(core.slice(p, c)); p = c; } out.push(core.slice(p)); return out.filter(Boolean);
}
function known(w) { return Object.hasOwn(EX, w) ? EX[w] : /in'?$/.test(w) && Object.hasOwn(EX, w.replace(/'?$/, 'g')) ? trim(EX[w.replace(/'?$/, 'g')], w) : null; }
const trim = (p, w) => { const q = [...p]; q[q.length - 1] = q.at(-1).slice(0, -1) + (w.endsWith("'") ? "'" : ''); return q; };
function cutLike(core, parts) { const o = []; let p = 0; for (const s of parts) { o.push(core.slice(p, p + s.length)); p += s.length; } if (p < core.length) o[o.length - 1] += core.slice(p); return o.filter(Boolean); }
/** End of the nucleus that starts at a inside the vowel run a..j. */
function groupEn(w, a, j, n) {
  if (a === j) return a; const two = w.slice(a, a + 2), at = a + 1, prev = w[a - 1] || '', next = w[a + 2] || '';
  if (/^(ia|io|iu|ie)$/.test(two) || (two === 'ea' && false)) { if (/^[tcs]$/.test(prev) && /^(ia|io|iou)/.test(w.slice(a, a + 3)) && a > 1 && !/^(ia)$/.test(w.slice(a)) ) return Math.min(j, w.slice(a, a + 3) === 'iou' ? a + 2 : at); if (/^g(ia|io|iou)/.test(w.slice(a - 1, a + 3)) && a > 2) return w.slice(a, a + 3) === 'iou' ? Math.min(j, a + 2) : at; if (prev === 'x' || (prev === 'n' && /^io/.test(w.slice(a)) && w.endsWith('nion'))) return at; if (two === 'ie') return next === 't' && prev === 'i' ? a : /^(r|st)$/.test(w.slice(a + 2)) && /[^aeiou]i/.test(w.slice(a - 1, a + 1)) && a > 1 && !/(t|p|f)ier$/.test(w) ? a : at; return a; }
  if (/^(eo|ua|uo|ii|uu|ao|yo|ya)$/.test(two)) { if (two === 'eo' && /^(peo|leo|geo)/.test(prev + two) && a > 1) return at; if (two === 'ua' && prev === 'g') return at; return a; }
  if (two === 'ue' && next && !/^(s|d)$/.test(w.slice(a + 2)) && prev !== 'g' && prev !== 'q') return a; if (two === 'ui' && /^(b|g|j|s|r|q)$/.test(prev) === false && prev !== 'l') return a; if (two === 'oi' && w.slice(a, a + 3) === 'oin' && /^(go|do)/.test(w)) return a; if (two === 'ei' && prev === 'b' && next === 'n') return a; if (two === 'yi') return a;
  return j - a > 1 && /^(eau|ieu|iou|you|eye|oui|uay|uoy)$/.test(w.slice(a, a + 3)) ? a + 2 : at;
}
/** English vowels that are written but not sung. */
function silent(w, nuc, n) {
  const last = () => nuc.at(-1), drop = () => { if (nuc.length > 1) nuc.pop(); }; if (nuc.length < 2) return; const [a, z] = last(); if (w[a] !== 'e' || a !== z) return inside(w, nuc);
  if (z === n - 1) { if (/[^aeiouylr]le$/.test(w) || /[^aeiou]re$/.test(w) && /[cbt]re$/.test(w)) return; if (/[^aeiouy]$/.test(w[a - 1]) || w[a - 1] === 'u' || w[a - 1] === 'q') { drop(); inside(w, nuc); } return; }
  const end = w.slice(z + 1); if (end === 'd' && !/[td]$/.test(w[a - 1])) { if (!/[^aeiou](l|r)ed$/.test(w) || /[lr][lr]ed$/.test(w) || true) drop(); } else if ((end === 's' || end === "'s") && !/(s|x|z|ch|sh|c|g)$/.test(w.slice(0, a)) && !/[^aeiouylr]les$/.test(w)) drop(); inside(w, nuc);
}
/** some-one, care-ful, move-ment: a silent e before a suffix. */
function inside(w, nuc) { for (let i = 1; i < nuc.length - 1; i++) { const [a, z] = nuc[i]; if (a === z && w[a] === 'e' && /^(ful|less|ly|ment|ness|thing|one|time|where|body|man|men|way|side|line|work|town|land|boy|girl|day|night|light|house|some)/.test(w.slice(a + 1)) && !isV(w[a - 1])) { nuc.splice(i, 1); i--; } } }
