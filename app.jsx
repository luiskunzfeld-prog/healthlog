const { useState, useEffect, useRef, useMemo, useCallback } = React;

// ── Palette ───────────────────────────────────────────────────────────────────
let C = {
  bg:'#0A0806', card:'#131008', cardAlt:'#181410', border:'#26201A',
  accent:'#C8B89A', sport:'#9A8462', mood:'#A09080', water:'#B4ACA0',
  sleep:'#8A7E96', steps:'#7A9080', text:'#EAE0D0', muted:'#A2988C', faint:'#3A3028', hint:'#8A8176',
  danger:'#B87060', success:'#7A9A7A',
  heart:'#D07878', bp:'#9A6890', mass:'#6890A0',
  zyklus:'#C87A9A',
};

// ── Akzentfarben-Presets ──────────────────────────────────────────────────────
const ACCENT_PRESETS = [
  {label:'Sand',      color:'#C8B89A'},
  {label:'Rose',      color:'#C8847A'},
  {label:'Stein',     color:'#7A9EC8'},
  {label:'Salbei',    color:'#7A9A7A'},
  {label:'Lavendel',  color:'#9A7AB4'},
  {label:'Gold',      color:'#C8A84A'},
  {label:'Terrakotta',color:'#C8704A'},
  {label:'Nebel',     color:'#8A9EB4'},
];

// ── Einheiten (v9.10) ─────────────────────────────────────────────────────────
// Gespeichert wird immer in kg und cm. Nur Anzeige und Eingabe wechseln auf lb und Zoll.
const IMP = (()=>{
  let u=null; try { u=(JSON.parse(localStorage.getItem('settings')||'null')||{}).units||null; } catch {}
  if (u==='imperial') return true;
  if (u==='metric') return false;
  return /^en(-US|-PR|-LR)?$/i.test((typeof navigator!=='undefined' && navigator.language) || '');
})();
const LB_PRO_KG = 2.2046226218, CM_PRO_ZOLL = 2.54;
const wU = IMP ? 'lb' : 'kg', lU = IMP ? 'in' : 'cm';
// Getränke: gespeichert in ml, bei Imperial Anzeige und Eingabe in US fl oz
const ML_PRO_FLOZ = 29.5735, vU = IMP ? 'fl oz' : 'ml';
const istZahl = v => v!=null && v!=='' && Number.isFinite(+v);
const wAnz = kg => !IMP || !istZahl(kg) ? kg : +(kg*LB_PRO_KG).toFixed(1);
const wEin = v => IMP ? +(+v/LB_PRO_KG).toFixed(2) : +v;
const lAnz = cm => !IMP || !istZahl(cm) ? cm : +(cm/CM_PRO_ZOLL).toFixed(1);
const lEin = v => IMP ? +(+v*CM_PRO_ZOLL).toFixed(2) : +v;
const vAnz = ml => !IMP || !istZahl(ml) ? ml : +(ml/ML_PRO_FLOZ).toFixed(1);
const vEin = v => IMP ? Math.round(+v*ML_PRO_FLOZ) : +v;
// Unverändertes Feld beim Bearbeiten: gespeicherten Wert behalten, sonst verschiebt ihn die Umrechnung
const wBleibt = (eingabe, alt) => alt!=null && eingabe===String(wAnz(alt)) ? alt : wEin(eingabe);
const lBleibt = (eingabe, alt) => alt!=null && eingabe===String(lAnz(alt)) ? alt : lEin(eingabe);

const METRICS = {
  gewicht:    { label:'Gewicht',   unit:wU,        color:C.accent  },
  sport:      { label:'Sport',     unit:'min',     color:C.sport   },
  stimmung:   { label:'Stimmung',  unit:'/10',     color:C.mood    },
  ernaehrung: { label:'Ernährung', unit:vU,        color:C.water   },
  schlaf:     { label:'Schlaf',    unit:'Std',     color:C.sleep   },
  schritte:   { label:'Schritte',  unit:'Schr.',   color:C.steps   },
  herz:       { label:'Herzfrequenz', unit:'bpm',  color:C.heart   },
  blutdruck:  { label:'Blutdruck', unit:'mmHg',    color:C.bp      },
  koerpermass:{ label:'Körpermaße',unit:lU,        color:C.mass    },
  zyklus:     { label:'Zyklus',    unit:'Phase',   color:C.zyklus  },
};

// ── Utils ─────────────────────────────────────────────────────────────────────
const skripte = {};
const ladeSkript = src => skripte[src] || (skripte[src] = new Promise((ok,fehler)=>{
  const el = document.createElement('script');
  el.src = src;
  el.onload = ok;
  el.onerror = () => { delete skripte[src]; el.remove(); fehler(new Error('Konnte nicht geladen werden. Bitte mit Internet erneut versuchen.')); };
  document.head.appendChild(el);
}));

// ── Sprache (v9.7) ────────────────────────────────────────────────────────────
// Gespeicherte Daten bleiben sprachunabhängig (deutsche Werte). Übersetzt wird nur die Anzeige.
const LANG = (()=>{
  let l=null;
  try { l=(JSON.parse(localStorage.getItem('settings')||'null')||{}).lang||null; } catch {}
  if (l==='de'||l==='en') return l;
  const nav=(typeof navigator!=='undefined' && (navigator.language||'')) || 'de';
  return /^de/i.test(nav) ? 'de' : 'en';
})();
const LOC = LANG==='de' ? 'de-DE' : (/^en-(GB|AU|IE|NZ|ZA|IN)/i.test((typeof navigator!=='undefined' && navigator.language)||'') ? 'en-GB' : 'en-US');
const IST_EN = LANG==='en';
const FEHLT = new Set();
const tr = (()=>{
  if (!IST_EN) return s=>s;
  const dict = new Map(), numDict = new Map(), pats = [];
  const enSet = new Set(), enWords = new Set();
  const alle = new Map();   // spätere Einträge überschreiben frühere
  (window.EN_PAIRS||[]).forEach(([de0,en0])=>alle.set(de0.trim().replace(/\u00ad/g,''), en0.trim()));
  alle.forEach((en,de)=>{
    enSet.add(en); en.toLowerCase().split(/[^a-zäöüß]+/).forEach(w=>w&&enWords.add(w));
    if (de.includes('{}')) {
      numDict.set(de,en);
      const teile = de.split('{}').map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
      pats.push({ re:new RegExp('^'+teile.join('([\\s\\S]+?)')+'$'), en, lit:de.replace(/\{\}/g,'').length });
    } else dict.set(de,en);
  });
  pats.sort((x,y)=>y.lit-x.lit);
  const cache = new Map();
  const tr = s => {
    if (typeof s!=='string' || s.length<2 || s.length>1200) return s;
    if (cache.has(s)) return cache.get(s);
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    const core = m[2].replace(/\u00ad/g,'');
    let out = null;
    if (core) {
      if (dict.has(core)) out = dict.get(core);
      else {
        const nums = core.match(/\d+(?:[.,]\d+)*/g);
        if (nums) {
          const k = core.replace(/\d+(?:[.,]\d+)*/g,'{}');
          if (numDict.has(k)) { let i=0; out = numDict.get(k).replace(/\{\}/g,()=>nums[i++]??''); }
        }
        if (out===null) for (const p of pats) {
          const r = p.re.exec(core);
          if (r) { let i=0; out = p.en.replace(/\{(l?)\}/g,(_,l)=>{ const t=tr(r[++i]); return l ? t.charAt(0).toLowerCase()+t.slice(1) : t; }); break; }
        }
        if (out===null && /^Ø /.test(core)) out = 'Avg '+tr(core.slice(2));
        if (out===null && /\s·\s/.test(core)) {
          out = core.split(/(\s+·\s+)/).map(t=>/^\s+·\s+$/.test(t)?t:tr(t)).join('');
        }
      }
    }
    const res = out===null ? s : m[1]+out+m[3];
    if (out!==null) enSet.add(res.trim());
    else if (core && /[A-Za-zÄÖÜäöü]{3}/.test(core) && !enSet.has(core) && !(core.toLowerCase().match(/[a-zäöüß]+/g)||[]).every(w=>enWords.has(w)) && !/^[\d\s.,:;%/()+\-–·×Ø]*(kcal|bpm|min|mmHg|cm|kg|ml|g|h|Std|am|Uhr)?[\d\s.,:;%/()+\-–·×Ø]*$/.test(core)) FEHLT.add(core);
    if (cache.size<4000) cache.set(s,res);
    return res;
  };
  return tr;
})();
if (IST_EN) {
  window.__fehlt = FEHLT;
  document.documentElement.lang = 'en';
  const PROPS_DOM = ['placeholder','title','aria-label','alt'];
  const PROPS_COMP = ['label','title','text','hinweis','sub','placeholder','empty','stat','hint','desc','msg'];
  const orig = React.createElement;
  React.createElement = function(type, props, ...kids) {
    if (props) {
      const liste = typeof type==='string' ? PROPS_DOM : (typeof type==='function' ? PROPS_COMP : null);
      if (liste) for (const k of liste) if (typeof props[k]==='string') { props = {...props, [k]:tr(props[k])}; }
    }
    if (typeof type==='string' && type!=='script' && type!=='style') {
      kids = kids.map(k=>typeof k==='string' ? tr(k) : (Array.isArray(k) ? k.map(x=>typeof x==='string'?tr(x):x) : k));
    }
    return orig.call(React, type, props, ...kids);
  };
  const _c=window.confirm.bind(window), _a=window.alert.bind(window);
  window.confirm = m=>_c(tr(m)); window.alert = m=>_a(tr(m));
}

// Diagrammzahlen in der App-Sprache, nicht in der Gerätesprache (v9.14)
if (window.Chart) window.Chart.defaults.locale = LOC;

const uid     = () => Math.random().toString(36).slice(2,9);
const anzEintraege = n => n===1 ? '1 Eintrag' : `${n.toLocaleString(LOC)} Einträge`;
const anzTage      = n => n===1 ? '1 Tag' : `${n} Tage`;
// Datum in Ortszeit (toISOString wäre UTC und damit nachts noch „gestern“)
const isoLocal = d => {
  if (isNaN(d)) throw new RangeError('Ungültiges Datum');
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const toDay   = () => isoLocal(new Date());
const fmtD    = d => { const [y,m,dd]=d.split('-'); return LANG==='de' ? `${dd}.${m}.${y.slice(2)}` : (LOC==='en-US' ? `${m}/${dd}/${y.slice(2)}` : `${dd}/${m}/${y.slice(2)}`); };
const zahl    = v => typeof v==='number' ? v.toLocaleString(LOC,{maximumFractionDigits:2}) : v;
const datumText = d => {
  if (d===toDay()) return 'Heute';
  const g=new Date(); g.setDate(g.getDate()-1);
  if (d===isoLocal(g)) return 'Gestern';
  return new Date(d+'T12:00:00').toLocaleDateString(LOC,{weekday:'short',day:'2-digit',month:'2-digit',...(d.slice(0,4)===toDay().slice(0,4)?{}:{year:'2-digit'})});
};
const calcBMI = (w,h) => h&&w ? +(w/((h/100)**2)).toFixed(1) : null;
const avg     = arr => arr.length ? +(arr.reduce((a,b)=>a+b,0)/arr.length).toFixed(1) : null;

const store = {
  problem: null,      // 'speichern' | 'defekt'
  onProblem: null,
  report: p => { store.problem=p; if(store.onProblem) store.onProblem(p); },
  get: k => {
    let v=null;
    try{ v=localStorage.getItem(k); return v?JSON.parse(v):null; }
    catch{
      // Unlesbare Daten sichern, bevor die App sie überschreibt
      if(v){ try{localStorage.setItem(k+'_defekt',v);}catch{} store.report('defekt'); }
      return null;
    }
  },
  set: (k,v) => { try{localStorage.setItem(k,JSON.stringify(v));}catch{ store.report('speichern'); } },
};

// Neuester Eintrag einer Liste desselben Tages (zuletzt erfasst)
const latest = list => list.reduce((a,b)=>!a || (b.createdAt||0)>(a.createdAt||0) ? b : a, undefined);
// Aktuelles Gewicht = jüngstes Datum, nicht zuletzt eingetippt
const latestWeight = entries => {
  const w = entries.filter(e=>e.type==='gewicht');
  const day = w.reduce((m,e)=>e.date>m?e.date:m, '');
  return latest(w.filter(e=>e.date===day))?.data.weight;
};
const byNewest = (a,b) => ((b.ts||0)-(a.ts||0)) || ((b.createdAt||0)-(a.createdAt||0));

// ── Beschädigte Daten abfangen ───────────────────────────────────────────────
// Ein kaputtes Backup oder ein kaputter Speicher darf die App nicht leer lassen.
const istObjekt = v => !!v && typeof v==='object' && !Array.isArray(v);
const zahlOderNull = v => { if(typeof v==='string'){ const n=Number(v.trim().replace(',','.')); return v.trim()&&Number.isFinite(n)?n:null; } return Number.isFinite(v)?v:null; };
const ZAHLFELDER = ['weight','fat','bmi','duration','intensity','calories','hours','quality','steps','mood','energy','stress','bpm','sys','dia','pulse','water','mealQ','protein','carbs','taille','hufte','brust','arm','whr','bbt','blutung','zyklusTag','quantity'];
// Beim Laden wird nur aussortiert, was die Anzeige abstürzen lässt; beim Import auch Unvollständiges
const PFLICHT_LADEN  = { schritte:['steps'] };
const PFLICHT_IMPORT = { gewicht:['weight'], sport:['duration'], schlaf:['hours'], schritte:['steps'], stimmung:['mood'], herz:['bpm'], blutdruck:['sys','dia'] };
const pruefeEintrag = (e, pflicht) => {
  if (!istObjekt(e) || !Object.prototype.hasOwnProperty.call(METRICS,e.type) || !istObjekt(e.data)) return null;
  const d = typeof e.date==='string' && /^\d{4}-\d\d-\d\d$/.test(e.date) ? new Date(e.date+'T12:00:00Z') : null;
  if (!d || isNaN(d) || d.toISOString().slice(0,10)!==e.date) return null;
  let data = e.data;
  const setze = (k,v) => { if(data===e.data) data={...data}; data[k]=v; };
  ZAHLFELDER.forEach(k=>{ const v=data[k]; if(v!=null && zahlOderNull(v)!==v) setze(k,zahlOderNull(v)); });
  if (data.symptome!=null && !Array.isArray(data.symptome)) setze('symptome',[]);
  if (data.note!=null && typeof data.note!=='string') setze('note',String(data.note));
  if (data.sportType!=null && typeof data.sportType!=='string') setze('sportType','Sonstiges');
  if ((pflicht[e.type]||[]).some(k=>data[k]==null)) return null;
  const ts = Number.isFinite(e.ts) ? e.ts : d.getTime();
  return data===e.data && ts===e.ts && e.id ? e : {...e, id:e.id||uid(), ts, data};
};
const ladeEintraege = () => {
  const roh = store.get('entries');
  if (roh==null) return [];
  const gut = (Array.isArray(roh)?roh:[]).map(e=>pruefeEintrag(e,PFLICHT_LADEN)).filter(Boolean);
  if (!Array.isArray(roh) || gut.length<roh.length) {
    // Original aufheben, bevor die App ohne die kaputten Einträge speichert
    try{ localStorage.setItem('entries_defekt',JSON.stringify(roh)); }catch{}
    store.report('teilweise');
  }
  return gut;
};
const ZAHL_EINSTELLUNGEN = ['height','alter','zielgewicht','startWeight','kalorienZiel','wasserZiel','schritteZiel','schlafZiel','sportZiel','proteinZiel','kohlenhydrateZiel','fettZiel','ballaststoffeZiel'];
const saubereEinstellungen = s => {
  if (!istObjekt(s)) return null;
  const n = {...s};
  // Gültige Werte bleiben, wie sie gespeichert sind (auch als Text oder leer)
  ZAHL_EINSTELLUNGEN.forEach(k=>{ if(n[k]!=null && n[k]!=='' && zahlOderNull(n[k])==null) delete n[k]; });
  ['bereiche','ruhetage','chartOrder'].forEach(k=>{ if(n[k]!=null && !Array.isArray(n[k])) delete n[k]; });
  ['userName','accentColor','sex'].forEach(k=>{ if(n[k]!=null && typeof n[k]!=='string') delete n[k]; });
  return n;
};
const saubereRezepte = l => (Array.isArray(l)?l:[]).filter(r=>istObjekt(r) && r.id!=null && typeof r.name==='string' && Array.isArray(r.zutaten) && r.zutaten.every(istObjekt) && istObjekt(r.gesamt));

// ── Import zusammenführen ────────────────────────────────────────────────────
// Gleicher Inhalt = gleicher Typ, Tag und Werte. Gezählt wird pro Vorkommen,
// damit z. B. zwei echte Gläser Wasser am selben Tag erhalten bleiben.
const stableJSON = v => Array.isArray(v) ? '['+v.map(stableJSON).join(',')+']'
  : v && typeof v==='object' ? '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stableJSON(v[k])).join(',')+'}'
  : JSON.stringify(v) ?? 'null';
const entryKey = e => `${e.type}|${e.date}|${stableJSON(e.data)}`;
const KURZ = {gewicht:'in '+wU, sport:'Art und Dauer', stimmung:'mit Energie und Stress', ernaehrung:'Essen und Wasser', schlaf:'Dauer und Qualität', schritte:'Anzahl am Tag', herz:'Puls in bpm', blutdruck:'in mmHg', koerpermass: lU==='in' ? 'Umfang in Zoll' : 'Umfang in cm', zyklus:'Phase und Symptome'};
// Weitere Bereiche (standardmäßig aus, damit es übersichtlich bleibt): Ernährung, Blutdruck, Zyklus.
// Sichtbar, wenn der Nutzer sie eingeschaltet hat (settings.bereiche) oder schon Einträge dazu existieren.
const WEITERE_BEREICHE = ['ernaehrung','blutdruck','zyklus'];
const bereichAn = (settings, entries, k) => !WEITERE_BEREICHE.includes(k) || (settings.bereiche||[]).includes(k) || entries.some(e=>e.type===k);
const sichtbareMetriken = (settings, entries) => Object.entries(METRICS).filter(([k])=>bereichAn(settings,entries,k));
const ausgeblendeteMetriken = (settings, entries) => WEITERE_BEREICHE.filter(k=>!bereichAn(settings,entries,k)).map(k=>[k,METRICS[k]]);
const ONE_PER_DAY = ['gewicht','schlaf','schritte']; // nur bei Importen aus anderen Apps

// ── Apple Health / Health Connect (nur in der App) ─────────────────────────────────
const nativ = name => (window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.[name]) || null;
const HEALTH_SPORT = {running:'Laufen',runningTreadmill:'Laufen',cycling:'Radfahren',bikingStationary:'Radfahren',
  swimming:'Schwimmen',swimmingPool:'Schwimmen',swimmingOpenWater:'Schwimmen',yoga:'Yoga',hiking:'Wandern',
  strengthTraining:'Gym',traditionalStrengthTraining:'Gym',functionalStrengthTraining:'Gym',weightlifting:'Gym',highIntensityIntervalTraining:'HIIT',crossTraining:'HIIT'};
const SCHLAF_PHASEN = ['asleep','light','deep','rem'];
const istAndroid = () => window.Capacitor?.getPlatform?.()==='android';
const healthName = () => istAndroid() ? 'Health Connect' : 'Apple Health';

// Uhr und Handy melden dieselbe Nacht doppelt → überlappende Abschnitte nur einmal zählen.
// Eine Nacht gehört zum Aufwachtag (Grenze 18 Uhr).
function healthNaechte(samples) {
  // iPhone liefert je Abschnitt einen Wert, Android je Nacht eine Sitzung mit (optionalen) Phasen
  const iv = samples.flatMap(x=>x.stages?.length ? x.stages.map(t=>[t.startDate,t.endDate,t.stage]) : [[x.startDate,x.endDate,x.sleepState||'asleep']])
    .filter(t=>SCHLAF_PHASEN.includes(t[2])).map(t=>[+new Date(t[0]),+new Date(t[1])]).sort((a,b)=>a[0]-b[0]);
  const zus = [];
  iv.forEach(([a,b])=>{ const l=zus.at(-1); if(l&&a<=l[1]) l[1]=Math.max(l[1],b); else zus.push([a,b]); });
  const tage = {};
  zus.forEach(([a,b])=>{ const d=isoLocal(new Date(b+6*36e5)); tage[d]=(tage[d]||0)+(b-a); });
  return Object.entries(tage).map(([date,ms])=>({date,hours:+(ms/36e5).toFixed(1)})).filter(x=>x.hours>=1&&x.hours<=20);
}

// Apple-Export (export.xml): "2026-12-01 23:10:00 +0100" als ISO lesen, damit jeder Browser es versteht
const appleZeit = s => (s||'').replace(/^(\S+) (\S+) ([+-]\d\d)(\d\d)$/,'$1T$2$3:$4');

// Große Apple-Exporte (200 MB und mehr) nie ganz in den Speicher laden: stückweise lesen und
// nur die Zeilen behalten, die parseApple auswertet. Ergebnis ist ein kleines XML.
const APPLE_TYPEN = /\stype="HK(?:QuantityTypeIdentifier(?:BodyMass|BodyFatPercentage|StepCount|BasalBodyTemperature)|CategoryTypeIdentifier(?:SleepAnalysis|MenstrualFlow|OvulationTestResult|CervicalMucusQuality|IntermenstrualBleeding))"/;
const APPLE_FELDER = /\s(?:type|sourceName|unit|value|startDate|endDate|workoutActivityType|duration|totalEnergyBurned|totalEnergyBurnedUnit|sum)="[^"]*"/g;
function appleSammler() {
  const dec = new TextDecoder(), teile = [];
  let rest = '', kopf = false, training = -1; // Stelle des letzten Trainings in teile
  const lies = s => {
    kopf = kopf || s.includes('<HealthData');
    for (const [,name,attr] of s.matchAll(/<(Record|WorkoutStatistics|Workout)(\s[^>"]*(?:"[^"]*"[^>"]*)*)>/g)) {
      const tag = `<${name}${(attr.match(APPLE_FELDER)||[]).join('')}/>`;
      if (name==='Workout') training = teile.push(tag)-1;
      // Neuere Exporte nennen die Kalorien erst in einem Kind-Element des Trainings
      else if (name==='WorkoutStatistics') { if (training>=0 && /ActiveEnergyBurned"/.test(attr))
        teile[training] = teile[training].replace(/\/>$|<\/Workout>$/, m => m==='/>' ? '>' : '') + tag + '</Workout>'; }
      else if (APPLE_TYPEN.test(attr)) teile.push(tag);
    }
  };
  return {
    stueck(bytes) {
      const s = rest + dec.decode(bytes,{stream:true});
      const schnitt = Math.max(0, s.lastIndexOf('<')); // ab hier evtl. noch unvollständig
      lies(s.slice(0,schnitt)); rest = s.slice(schnitt);
    },
    xml() {
      rest += dec.decode();
      if (!kopf || !/<\/HealthData>\s*$/.test(rest)) throw new Error('XML konnte nicht gelesen werden');
      return '<HealthData>'+teile.join('')+'</HealthData>';
    },
  };
}
async function appleAusDatei(datei) {
  const sammler = appleSammler(), schritt = 4<<20;
  for (let i=0; i<datei.size; i+=schritt) sammler.stueck(new Uint8Array(await datei.slice(i,i+schritt).arrayBuffer()));
  return sammler.xml();
}
const appleAusZip = eintrag => new Promise((ok,fehler)=>{
  const sammler = appleSammler();
  eintrag.internalStream('uint8array').on('data',b=>sammler.stueck(b)).on('error',fehler)
    .on('end',()=>{ try { ok(sammler.xml()); } catch(e) { fehler(e); } }).resume();
});

// Uhr und Handy zählen dieselben Schritte. Pro Tag zählt die Quelle mit den meisten Schritten ganz,
// jede weitere nur anteilig für die Zeit, die noch nicht abgedeckt ist.
function exportSchritte(samples) {
  const tage = {};
  samples.forEach(x=>((tage[x.date]||={})[x.quelle]||=[]).push(x));
  const summe = liste=>liste.reduce((n,x)=>n+x.steps,0);
  return Object.entries(tage).map(([date,quellen])=>{
    let belegt = [], steps = 0;
    Object.values(quellen).sort((a,b)=>summe(b)-summe(a)).forEach(liste=>{
      liste.forEach(x=>{
        const doppelt = x.bis>x.von
          ? belegt.reduce((ms,[a,b])=>ms+Math.max(0,Math.min(x.bis,b)-Math.max(x.von,a)),0)/(x.bis-x.von)
          : belegt.some(([a,b])=>x.von>=a&&x.von<=b) ? 1 : 0;
        steps += x.steps*(1-doppelt);
      });
      const zus = [];
      [...belegt,...liste.filter(x=>x.bis>x.von).map(x=>[x.von,x.bis])].sort((a,b)=>a[0]-b[0])
        .forEach(([a,b])=>{ const l=zus.at(-1); if(l&&a<=l[1]) l[1]=Math.max(l[1],b); else zus.push([a,b]); });
      belegt = zus;
    });
    return {date, steps:Math.round(steps)};
  });
}

async function leseHealth(h, tage, height, kg) {
  const von = new Date(); von.setHours(0,0,0,0); von.setDate(von.getDate()-(istAndroid()?Math.min(tage,28):tage)); // Health Connect gibt ohne Zusatzrecht nur ca. 30 Tage frei
  const startDate = von.toISOString(), endDate = new Date().toISOString(), ab = isoLocal(von);
  const items = [];
  const lies = [
    async () => (await h.queryAggregated({dataType:'steps',startDate,endDate,bucket:'day',aggregation:'sum'})).samples.forEach(x=>{
      const date=isoLocal(new Date(x.startDate)), steps=Math.round(x.value);
      if (steps>0) items.push({hk:'schritte:'+date,date,type:'schritte',data:{steps,note:healthName()}});
    }),
    async () => healthNaechte((await h.readSamples({dataType:'sleep',startDate:new Date(+von-12*36e5).toISOString(),endDate,limit:5000})).samples)
      .forEach(({date,hours})=>items.push({hk:'schlaf:'+date,date,type:'schlaf',data:{hours,note:healthName()}})),
    async () => (await h.queryWorkouts({startDate,endDate,limit:500})).workouts.forEach(w=>{
      const duration=Math.round(w.duration/60); if (duration<1) return;
      const sportType=HEALTH_SPORT[w.workoutType]||'Sonstiges';
      const gemessen=w.totalEnergyBurned>0;
      items.push({hk:'sport:'+(w.platformId||w.startDate),date:isoLocal(new Date(w.startDate)),type:'sport',
        data:{sportType,duration,intensity:3,calories:gemessen?Math.round(w.totalEnergyBurned):schaetzeKcal(sportType,duration,3,kg||75),
          note:healthName(),...(gemessen?{}:{kcalAuto:true,kcalKg:kg||75})}});
    }),
    async () => (await h.readSamples({dataType:'weight',startDate,endDate,limit:500})).samples.forEach(x=>{
      const date=isoLocal(new Date(x.startDate)), weight=+x.value.toFixed(1);
      if (!items.some(i=>i.hk==='gewicht:'+date)) items.push({hk:'gewicht:'+date,date,type:'gewicht',data:{weight,fat:null,bmi:calcBMI(weight,height),note:healthName()}});
    }),
    async () => (await h.readSamples({dataType:'restingHeartRate',startDate,endDate,limit:500})).samples.forEach(x=>{
      const date=isoLocal(new Date(x.startDate)), bpm=Math.round(x.value);
      if (!items.some(i=>i.hk==='herz:'+date)) items.push({hk:'herz:'+date,date,type:'herz',data:{bpm,context:'Ruhe',category:classifyHR(bpm)?.label||'',note:healthName()}});
    }),
  ];
  const ergebnis = await Promise.allSettled(lies.map(f=>f()));
  return { items: items.filter(i=>i.date>=ab), fehler: ergebnis.filter(r=>r.status==='rejected').length };
}

// Selbst Eingetragenes geht immer vor. Importe werden aktualisiert statt verdoppelt.
function mischeHealth(entries, items, weg=[]) {
  const tabu = new Set([...weg, ...entries.map(e=>e.herkunft).filter(Boolean)]);
  const selbst = new Set(entries.filter(e=>!e.hk && !(e.type==='herz'&&e.data.context!=='Ruhe')).map(e=>e.type+'|'+e.date));
  const neu = new Map(items.filter(i=>!tabu.has(i.hk)).map(i=>[i.hk,i]));
  const bleibt = []; let geaendert = false;
  entries.forEach(e=>{
    if (!e.hk) { bleibt.push(e); return; }
    // Beim Sport zählen Importe und eigene Einheiten zusammen, sonst ersetzt der eigene Wert den Import
    if (e.type!=='sport' && selbst.has(e.type+'|'+e.date)) { geaendert=true; neu.delete(e.hk); return; }
    const n = neu.get(e.hk);
    if (!n) { bleibt.push(e); return; }
    neu.delete(e.hk);
    const data = {...n.data, ...(e.data.quality!=null?{quality:e.data.quality}:{})};
    if (stableJSON(data)!==stableJSON(e.data)) { geaendert=true; bleibt.push({...e,data}); } else bleibt.push(e);
  });
  const dazu = [...neu.values()].filter(i=>!selbst.has(i.type+'|'+i.date))
    .map(i=>({id:uid(),date:i.date,ts:new Date(i.date+'T12:00:00').getTime(),type:i.type,data:i.data,hk:i.hk,createdAt:Date.now()}));
  return geaendert||dazu.length ? [...dazu,...bleibt].sort(byNewest) : entries;
}

function HealthKarte({ an, stand, onVerbinden, onSync, onTrennen }) {
  const knopf = {minHeight:40,padding:'0 14px',borderRadius:8,fontSize:13,fontWeight:600,border:`1px solid ${C.accent}`,background:'transparent',color:C.accent};
  return <div style={ST.card}>
    <div style={{fontSize:15,fontWeight:600,color:C.text,marginBottom:6}}>{healthName()}</div>
    <div style={{fontSize:13,color:C.muted,marginBottom:10}}>{stand || (an ? 'Verbunden.' : 'Schlaf, Schritte, Workouts, Gewicht und Ruhepuls kommen dann von selbst. Die Daten bleiben auf deinem Handy.')}</div>
    {an ? <div style={{display:'flex',gap:10}}><button style={knopf} onClick={onSync}>Aktualisieren</button>
        <button style={{...knopf,borderColor:C.border,color:C.hint}} onClick={onTrennen}>Trennen</button></div>
      : <button style={ST.btn(C.accent)} onClick={onVerbinden}>{healthName()} verbinden</button>}
  </div>;
}

function mergeImport(existing, incoming, isBackup) {
  const ids  = new Set(existing.map(e=>e.id));
  const days = new Set(existing.map(e=>`${e.type}|${e.date}`));
  const count = new Map();
  existing.forEach(e=>count.set(entryKey(e),(count.get(entryKey(e))||0)+1));
  const take = k => { const n=count.get(k)||0; if(n>0) count.set(k,n-1); return n>0; };
  // Zuerst alle Einträge, die über die ID schon bekannt sind
  const rest = incoming.filter(e=>{
    if(isBackup && ids.has(e.id)){ take(entryKey(e)); return false; }
    return true;
  });
  return rest.filter(e=>{
    if(take(entryKey(e))) return false;
    if(!isBackup && ONE_PER_DAY.includes(e.type) && days.has(`${e.type}|${e.date}`)) return false;
    return true;
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// REFERENZ-PORTIONEN-SYSTEM
//
// Datenmodell: Pro Produkt können mehrere benannte Portionen hinterlegt sein.
// Jede Portion definiert:
//   label  — Anzeigename ("1 Tasse", "1 Becher")
//   g      — Gramm- oder ml-Äquivalent für die Berechnung
//   icon   — Emoji für schnelle visuelle Erkennung
//
// Umrechnungsformel (gilt für alle Portionen):
//   nährwert = (nährwert_pro_100g × portionGramm × anzahl) / 100
//
// Auflösungsreihenfolge in getPortionsForProduct():
//   1. Explizites `portions`-Feld im Produkteintrag (höchste Priorität)
//   2. Name-basierter Match gegen PORTIONS_CATALOG (partial, case-insensitive)
//   3. Kategorie-basierter Fallback
//   4. Flüssigkeits-Fallback (liq:true)
//   5. Keine Portionen → nur Gramm-Eingabe
// ══════════════════════════════════════════════════════════════════════════════

// ── Portionen-Katalog — Name-basierte Lookups ─────────────────────────────────
// Key: Kleinbuchstaben-Substring des Produktnamens
// Value: Array von {label, g, icon}
const PORTIONS_CATALOG = {
  // ── Getreide & Brot ─────────────────────────────────────────────────────
  'haferflocken':    [{ label:'1 Portion (40g)', g:40, icon:'🥣' }, { label:'1 Portion (60g)', g:60, icon:'🥣' }, { label:'1 Portion (80g)', g:80, icon:'🥣' }],
  'müsli':          [{ label:'1 Portion (50g)', g:50, icon:'🥣' }, { label:'1 Portion (70g)', g:70, icon:'🥣' }],
  'cornflakes':     [{ label:'1 Portion (30g)', g:30, icon:'🥣' }, { label:'1 Portion (50g)', g:50, icon:'🥣' }],
  'granola':        [{ label:'1 Portion (50g)', g:50, icon:'🥣' }],
  'toastbrot':      [{ label:'1 Scheibe (25g)', g:25, icon:'🍞' }, { label:'2 Scheiben', g:50, icon:'🍞' }],
  'vollkornbrot':   [{ label:'1 Scheibe (40g)', g:40, icon:'🍞' }, { label:'2 Scheiben', g:80, icon:'🍞' }],
  'roggenbrot':     [{ label:'1 Scheibe (40g)', g:40, icon:'🍞' }, { label:'2 Scheiben', g:80, icon:'🍞' }],
  'brötchen':       [{ label:'1 Brötchen', g:60, icon:'🫓' }],
  'semmel':         [{ label:'1 Semmel', g:60, icon:'🫓' }],
  'brezel':         [{ label:'1 Brezel', g:100, icon:'🥨' }],
  'pasta':          [{ label:'1 Portion roh (80g)', g:80, icon:'🍝' }, { label:'1 Portion (100g)', g:100, icon:'🍝' }, { label:'1 Portion (120g)', g:120, icon:'🍝' }],
  'reis':           [{ label:'1 Portion roh (75g)', g:75, icon:'🍚' }, { label:'1 Portion (100g)', g:100, icon:'🍚' }],
  'kartoffel':      [{ label:'1 kl. Kartoffel (100g)', g:100, icon:'🥔' }, { label:'1 gr. Kartoffel (200g)', g:200, icon:'🥔' }],

  // ── Milchprodukte ───────────────────────────────────────────────────────
  'joghurt':        [{ label:'1 Becher (150g)', g:150, icon:'🥛' }, { label:'1 Becher (200g)', g:200, icon:'🥛' }],
  'skyr':           [{ label:'1 Becher (150g)', g:150, icon:'🥛' }, { label:'1 Becher (500g)', g:500, icon:'🥛' }],
  'quark':          [{ label:'1 Becher (250g)', g:250, icon:'🥛' }, { label:'1 Portion (150g)', g:150, icon:'🥛' }],
  'frischkäse':     [{ label:'1 EL (15g)', g:15, icon:'🧀' }, { label:'1 Portion (30g)', g:30, icon:'🧀' }],
  'butter':         [{ label:'1 TL (5g)', g:5, icon:'🧈' }, { label:'1 EL (15g)', g:15, icon:'🧈' }],
  'parmesan':       [{ label:'1 EL gerieben (10g)', g:10, icon:'🧀' }, { label:'2 EL gerieben (20g)', g:20, icon:'🧀' }],
  'mozzarella':     [{ label:'½ Kugel (60g)', g:60, icon:'🧀' }, { label:'1 Kugel (125g)', g:125, icon:'🧀' }],
  'gouda':          [{ label:'1 Scheibe (25g)', g:25, icon:'🧀' }, { label:'2 Scheiben', g:50, icon:'🧀' }],
  'emmentaler':     [{ label:'1 Scheibe (25g)', g:25, icon:'🧀' }, { label:'2 Scheiben', g:50, icon:'🧀' }],
  'feta':           [{ label:'1 Portion (50g)', g:50, icon:'🧀' }, { label:'1 Würfel (30g)', g:30, icon:'🧀' }],
  'sahne':          [{ label:'1 EL (15ml)', g:15, icon:'🥛' }, { label:'1 Portion (30ml)', g:30, icon:'🥛' }],
  'milch':          [{ label:'1 Glas (200ml)', g:200, icon:'🥛' }, { label:'1 Tasse (150ml)', g:150, icon:'🥛' }, { label:'1 Schluck (50ml)', g:50, icon:'🥛' }],

  // ── Eier ────────────────────────────────────────────────────────────────
  'eiklar':         [{ label:'1 Eiklar (35g)', g:35, icon:'🥚' }, { label:'2 Eiklar', g:70, icon:'🥚' }],
  ' ei ':           [{ label:'1 Ei (S, 45g)', g:45, icon:'🥚' }, { label:'1 Ei (M, 60g)', g:60, icon:'🥚' }, { label:'1 Ei (L, 70g)', g:70, icon:'🥚' }],
  'ei (':           [{ label:'1 Ei (S, 45g)', g:45, icon:'🥚' }, { label:'1 Ei (M, 60g)', g:60, icon:'🥚' }, { label:'1 Ei (L, 70g)', g:70, icon:'🥚' }],

  // ── Fleisch & Fisch ─────────────────────────────────────────────────────
  'hähnchenbrust':  [{ label:'½ Brust (100g)', g:100, icon:'🍗' }, { label:'1 Brust (150g)', g:150, icon:'🍗' }, { label:'1 gr. Brust (200g)', g:200, icon:'🍗' }],
  'putenbrust':     [{ label:'1 Scheibe (50g)', g:50, icon:'🥩' }, { label:'1 Portion (120g)', g:120, icon:'🥩' }],
  'lachs':          [{ label:'1 Portion (100g)', g:100, icon:'🐟' }, { label:'1 Filet (150g)', g:150, icon:'🐟' }],
  'thunfisch':      [{ label:'1 Dose (140g)', g:140, icon:'🐟' }, { label:'½ Dose (70g)', g:70, icon:'🐟' }],
  'garnelen':       [{ label:'1 Portion (100g)', g:100, icon:'🦐' }, { label:'1 Portion (150g)', g:150, icon:'🦐' }],
  'hackfleisch':    [{ label:'1 Portion (100g)', g:100, icon:'🥩' }, { label:'1 Burger-Patty (120g)', g:120, icon:'🥩' }],
  'würstchen':      [{ label:'1 Würstchen (70g)', g:70, icon:'🌭' }, { label:'2 Würstchen', g:140, icon:'🌭' }],
  'kochschinken':   [{ label:'1 Scheibe (30g)', g:30, icon:'🥩' }, { label:'2 Scheiben', g:60, icon:'🥩' }],
  'salami':         [{ label:'1 Scheibe (10g)', g:10, icon:'🥩' }, { label:'3 Scheiben', g:30, icon:'🥩' }],
  'leberwurst':     [{ label:'1 Portion (30g)', g:30, icon:'🥩' }],

  // ── Obst ────────────────────────────────────────────────────────────────
  'apfel':          [{ label:'1 kl. Apfel (120g)', g:120, icon:'🍎' }, { label:'1 gr. Apfel (180g)', g:180, icon:'🍎' }],
  'banane':         [{ label:'1 kl. Banane (100g)', g:100, icon:'🍌' }, { label:'1 gr. Banane (150g)', g:150, icon:'🍌' }],
  'orange':         [{ label:'1 Orange (180g)', g:180, icon:'🍊' }],
  'kiwi':           [{ label:'1 Kiwi (70g)', g:70, icon:'🥝' }],
  'erdbeeren':      [{ label:'1 Handvoll (80g)', g:80, icon:'🍓' }, { label:'1 Portion (150g)', g:150, icon:'🍓' }],
  'blaubeeren':     [{ label:'1 Handvoll (70g)', g:70, icon:'🫐' }, { label:'1 Portion (125g)', g:125, icon:'🫐' }],
  'mango':          [{ label:'½ Mango (150g)', g:150, icon:'🥭' }, { label:'1 Mango (300g)', g:300, icon:'🥭' }],
  'avocado':        [{ label:'½ Avocado (75g)', g:75, icon:'🥑' }, { label:'1 Avocado (150g)', g:150, icon:'🥑' }],
  'trauben':        [{ label:'1 Handvoll (80g)', g:80, icon:'🍇' }, { label:'1 Portion (150g)', g:150, icon:'🍇' }],
  'wassermelone':   [{ label:'1 Scheibe (300g)', g:300, icon:'🍉' }],
  'ananas':         [{ label:'1 Scheibe (80g)', g:80, icon:'🍍' }, { label:'1 Portion (150g)', g:150, icon:'🍍' }],

  // ── Nüsse & Samen ───────────────────────────────────────────────────────
  'mandeln':        [{ label:'1 Handvoll (30g)', g:30, icon:'🥜' }, { label:'10 Mandeln (12g)', g:12, icon:'🥜' }],
  'walnüsse':       [{ label:'3 Hälften (15g)', g:15, icon:'🥜' }, { label:'1 Handvoll (30g)', g:30, icon:'🥜' }],
  'cashew':         [{ label:'1 Handvoll (30g)', g:30, icon:'🥜' }, { label:'10 Stück (15g)', g:15, icon:'🥜' }],
  'erdnuss':        [{ label:'1 Handvoll (30g)', g:30, icon:'🥜' }],
  'erdnussbutter':  [{ label:'1 TL (10g)', g:10, icon:'🥜' }, { label:'1 EL (20g)', g:20, icon:'🥜' }, { label:'2 EL (40g)', g:40, icon:'🥜' }],

  // ── Öle & Fette ─────────────────────────────────────────────────────────
  'olivenöl':       [{ label:'1 TL (5ml)', g:5, icon:'🫙' }, { label:'1 EL (15ml)', g:15, icon:'🫙' }],
  'rapsöl':         [{ label:'1 TL (5ml)', g:5, icon:'🫙' }, { label:'1 EL (15ml)', g:15, icon:'🫙' }],

  // ── Süßes & Snacks ──────────────────────────────────────────────────────
  'schokolade':     [{ label:'1 Riegel (25g)', g:25, icon:'🍫' }, { label:'3 Stücke (15g)', g:15, icon:'🍫' }, { label:'½ Tafel (50g)', g:50, icon:'🍫' }],
  'nutella':        [{ label:'1 TL (10g)', g:10, icon:'🍫' }, { label:'1 EL (20g)', g:20, icon:'🍫' }],
  'chips':          [{ label:'1 Portion (25g)', g:25, icon:'🥔' }, { label:'1 Portion (40g)', g:40, icon:'🥔' }],
  'gummibärchen':   [{ label:'1 Handvoll (30g)', g:30, icon:'🍬' }, { label:'5 Stück (10g)', g:10, icon:'🍬' }],
  'keks':           [{ label:'1 Keks (10g)', g:10, icon:'🍪' }, { label:'3 Kekse (30g)', g:30, icon:'🍪' }],
  'butterkeks':     [{ label:'1 Keks (8g)', g:8, icon:'🍪' }, { label:'3 Kekse (24g)', g:24, icon:'🍪' }],
  'müsliriegel':    [{ label:'1 Riegel (35g)', g:35, icon:'🍫' }],
  'snickers':       [{ label:'1 Riegel (50g)', g:50, icon:'🍫' }, { label:'½ Riegel (25g)', g:25, icon:'🍫' }],
  'kitkat':         [{ label:'1 Finger (15g)', g:15, icon:'🍫' }, { label:'2 Finger (30g)', g:30, icon:'🍫' }],
  'twix':           [{ label:'1 Riegel (50g)', g:50, icon:'🍫' }],

  // ── Getränke ────────────────────────────────────────────────────────────
  'kaffee':         [{ label:'1 Espresso (30ml)', g:30, icon:'☕' }, { label:'1 Tasse (150ml)', g:150, icon:'☕' }, { label:'1 Kaffee (200ml)', g:200, icon:'☕' }],
  'latte':          [{ label:'1 Glas kl. (200ml)', g:200, icon:'☕' }, { label:'1 Glas gr. (350ml)', g:350, icon:'☕' }],
  'cola':           [{ label:'1 Dose (330ml)', g:330, icon:'🥤' }, { label:'1 Glas (200ml)', g:200, icon:'🥤' }, { label:'1 Flasche (500ml)', g:500, icon:'🥤' }],
  'fanta':          [{ label:'1 Dose (330ml)', g:330, icon:'🥤' }, { label:'1 Glas (200ml)', g:200, icon:'🥤' }],
  'sprite':         [{ label:'1 Dose (330ml)', g:330, icon:'🥤' }, { label:'1 Glas (200ml)', g:200, icon:'🥤' }],
  'pepsi':          [{ label:'1 Dose (330ml)', g:330, icon:'🥤' }, { label:'1 Glas (200ml)', g:200, icon:'🥤' }],
  'red bull':       [{ label:'1 Dose (250ml)', g:250, icon:'🥤' }],
  'orangensaft':    [{ label:'1 Glas (200ml)', g:200, icon:'🧃' }, { label:'1 Glas (250ml)', g:250, icon:'🧃' }],
  'apfelsaft':      [{ label:'1 Glas (200ml)', g:200, icon:'🧃' }, { label:'1 Glas (250ml)', g:250, icon:'🧃' }],
  'bier':           [{ label:'1 Flasche (330ml)', g:330, icon:'🍺' }, { label:'½ Liter', g:500, icon:'🍺' }, { label:'1 Maß (1000ml)', g:1000, icon:'🍺' }],
  'rotwein':        [{ label:'1 Glas (125ml)', g:125, icon:'🍷' }, { label:'1 Glas gr. (200ml)', g:200, icon:'🍷' }],
  'weißwein':       [{ label:'1 Glas (125ml)', g:125, icon:'🥂' }, { label:'1 Glas gr. (200ml)', g:200, icon:'🥂' }],
  'haferdrink':     [{ label:'1 Glas (200ml)', g:200, icon:'🥛' }, { label:'1 Portion (250ml)', g:250, icon:'🥛' }],
  'sojamilch':      [{ label:'1 Glas (200ml)', g:200, icon:'🥛' }, { label:'1 Tasse (150ml)', g:150, icon:'🥛' }],
  'mandeldrink':    [{ label:'1 Glas (200ml)', g:200, icon:'🥛' }, { label:'1 Tasse (150ml)', g:150, icon:'🥛' }],

  // ── Sonstiges ───────────────────────────────────────────────────────────
  'ketchup':        [{ label:'1 EL (15g)', g:15, icon:'🍅' }, { label:'1 Portion (25g)', g:25, icon:'🍅' }],
  'mayonnaise':     [{ label:'1 TL (5g)', g:5, icon:'🫙' }, { label:'1 EL (15g)', g:15, icon:'🫙' }],
  'tofu':           [{ label:'½ Block (100g)', g:100, icon:'🫙' }, { label:'1 Portion (150g)', g:150, icon:'🫙' }],
};

// ── Kategorie-Fallbacks ───────────────────────────────────────────────────────
const PORTIONS_BY_CAT = {
  'Milch & Käse': [{ label:'1 Portion (100g)', g:100, icon:'🥛' }, { label:'1 Becher (200g)', g:200, icon:'🥛' }],
  'Getränke':     [{ label:'1 Glas (200ml)', g:200, icon:'🥤' }, { label:'1 Flasche (330ml)', g:330, icon:'🥤' }, { label:'1 Flasche (500ml)', g:500, icon:'🥤' }],
  'Obst':         [{ label:'1 Portion (100g)', g:100, icon:'🍎' }, { label:'1 Portion (150g)', g:150, icon:'🍎' }],
  'Gemüse':       [{ label:'1 Portion (80g)', g:80, icon:'🥗' }, { label:'1 Portion (150g)', g:150, icon:'🥗' }],
  'Eier':         [{ label:'1 Ei (M, 60g)', g:60, icon:'🥚' }, { label:'2 Eier', g:120, icon:'🥚' }],
  'Brot & Getreide': [{ label:'1 Portion (50g)', g:50, icon:'🍞' }, { label:'1 Portion (80g)', g:80, icon:'🍞' }],
  'Süßes & Snacks':  [{ label:'1 Stück (15g)', g:15, icon:'🍪' }, { label:'1 Portion (30g)', g:30, icon:'🍪' }],
  'Nüsse & Samen':   [{ label:'1 Handvoll (30g)', g:30, icon:'🥜' }],
  'Fleisch & Fisch': [{ label:'1 Portion (100g)', g:100, icon:'🍗' }, { label:'1 Portion (150g)', g:150, icon:'🍗' }],
  'Wurst & Aufschnitt': [{ label:'1 Scheibe (30g)', g:30, icon:'🥩' }, { label:'2 Scheiben', g:60, icon:'🥩' }],
};

// ── Portionen-Auflösung ───────────────────────────────────────────────────────
// Gibt Array von {label, g, icon} zurück, oder [] wenn keine Portionen gefunden
function getPortionsForProduct(product) {
  // 1. Explizites portions-Feld (höchste Prio — z.B. aus OpenFoodFacts)
  if (product.portions?.length) return product.portions;

  // 2. Name-basierter Match (partial, case-insensitive)
  const name = (product.name || product.n || '').toLowerCase();
  for (const [key, portions] of Object.entries(PORTIONS_CATALOG)) {
    if (name.includes(key)) return portions;
  }

  // 3. Kategorie-Match
  const cat = product.cat || product.category || '';
  if (PORTIONS_BY_CAT[cat]) return PORTIONS_BY_CAT[cat];

  // 4. Flüssigkeits-Fallback
  if (product.isLiq || product.liq) {
    return [
      { label:'1 Glas (200ml)', g:200, icon:'🥤' },
      { label:'1 Flasche (330ml)', g:330, icon:'🥤' },
      { label:'1 Flasche (500ml)', g:500, icon:'🥤' },
    ];
  }

  // 5. Keine Portionen → nur manuelle Gramm-Eingabe
  return [];
}

// Hilfsfunktion: Nährwert aus per-100-Wert und Gramm berechnen
// formula: nutrient = (value_per_100 × grams) / 100
function calcNutrientFromGrams(per100, grams) {
  return {
    kcal:    Math.round(per100.kcal    * grams / 100),
    protein: +((per100.protein || 0) * grams / 100).toFixed(1),
    carbs:   +((per100.carbs   || 0) * grams / 100).toFixed(1),
    fat:     +((per100.fat     || 0) * grams / 100).toFixed(1),
    sugar:   +((per100.sugar   || 0) * grams / 100).toFixed(1),
    fiber:   +((per100.fiber   || 0) * grams / 100).toFixed(1),
  };
}


// ══════════════════════════════════════════════════════════════════════════════
// INTERNE LEBENSMITTEL-DATENBANK
// Basiert auf: Bundeslebensmittelschlüssel (BLS), USDA FoodData, DGE-Richtwerte
// Format: { n, syn, cat, liq, per100:{kcal,protein,carbs,sugar,fat,satFat,fiber,salt} }
//   n       — Anzeigename
//   syn     — Suchbegriffe / Synonyme (deutsch, Kleinbuchstaben)
//   cat     — Kategorie für Portionen-Fallback
//   liq     — true wenn Flüssigkeit (ml statt g)
//   per100  — Nährwerte pro 100g oder 100ml (Schätzwerte aus Referenztabellen)
// ══════════════════════════════════════════════════════════════════════════════
// Sicheres Parsen von Nährwerten (string ODER number)
const pn = v => +(parseFloat(v)||0);

// Online-Textsuche. Die alte Such-Adresse von Open Food Facts verlangt inzwischen ein Login.
async function sucheProdukte(q, anzahl, signal) {
  await new Promise(ok => setTimeout(ok, 300)); // nicht bei jedem Tastendruck anfragen
  if (signal.aborted) return [];
  const par = new URLSearchParams({ q: q.replace(/[^\p{L}\p{N} %.-]/gu,' ').trim(), langs:LANG, page_size:String(anzahl),
    sort_by:'-unique_scans_n', fields:'code,product_name,brands,nutriments,product_quantity_unit' });
  const r = await fetch('https://search.openfoodfacts.org/search?'+par, { signal });
  const json = await r.json();
  return (json.hits||[])
    .filter(p=>typeof p?.product_name==='string' && p.product_name.trim() && p.nutriments?.['energy-kcal_100g']!==undefined)
    .map(p=>({
      code:p.code||'', name:p.product_name.trim(),
      brand:String([].concat(p.brands||[])[0]||'').split(',')[0].replace(/^[a-z]{2}:/,'').trim(),
      isLiq:(p.product_quantity_unit||'').toLowerCase().includes('ml'),
      kcal:Math.round(pn(p.nutriments['energy-kcal_100g'])),
      nutriments:p.nutriments, pqu:p.product_quantity_unit||'',
    }));
}

const LOCAL_FOOD_DB = [
  // ── FRÜHSTÜCK & GETREIDE ───────────────────────────────────────────────
  { n:'Haferflocken',          syn:['hafer','oat','porridge','overnight oats'],        cat:'Brot & Getreide', per100:{kcal:364,protein:13,carbs:58,sugar:1,fat:7,satFat:1.4,fiber:10,salt:0} },
  { n:'Müsli (klassisch)',     syn:['müsli','muesli','bircher'],                       cat:'Brot & Getreide', per100:{kcal:370,protein:9,carbs:65,sugar:22,fat:7,satFat:1,fiber:7,salt:0.1} },
  { n:'Granola',               syn:['granola','knuspermüsli','crunchy'],               cat:'Brot & Getreide', per100:{kcal:450,protein:8,carbs:62,sugar:18,fat:18,satFat:3,fiber:5,salt:0.2} },
  { n:'Cornflakes',            syn:['cornflakes','maisflocken','cerealien'],           cat:'Brot & Getreide', per100:{kcal:378,protein:7,carbs:84,sugar:7,fat:1,satFat:0.2,fiber:3,salt:1} },
  { n:'Toastbrot',             syn:['toast','toastbrot','weißbrot'],                   cat:'Brot & Getreide', per100:{kcal:265,protein:8,carbs:48,sugar:4,fat:3,satFat:0.7,fiber:3,salt:1.1} },
  { n:'Vollkornbrot',          syn:['vollkorn','vollkornbrot','roggenbrot','schwarzbrot'], cat:'Brot & Getreide', per100:{kcal:222,protein:8,carbs:40,sugar:3,fat:2,satFat:0.4,fiber:7,salt:1} },
  { n:'Brötchen (hell)',       syn:['brötchen','semmel','schrippe','wecken'],          cat:'Brot & Getreide', per100:{kcal:285,protein:9,carbs:55,sugar:3,fat:2,satFat:0.4,fiber:3,salt:1.2} },
  { n:'Brezel',                syn:['brezel','bretzel','laugenbrezel'],                cat:'Brot & Getreide', per100:{kcal:340,protein:9,carbs:67,sugar:2,fat:3,satFat:0.5,fiber:3,salt:2.5} },
  { n:'Croissant',             syn:['croissant','hörnchen','gipfeli'],                 cat:'Brot & Getreide', per100:{kcal:406,protein:9,carbs:46,sugar:9,fat:21,satFat:12,fiber:2,salt:1.2} },
  { n:'Pfannkuchen',           syn:['pfannkuchen','pancakes','crêpes','palatschinken'], cat:'Brot & Getreide', per100:{kcal:215,protein:7,carbs:30,sugar:5,fat:8,satFat:2,fiber:1,salt:0.5} },

  // ── EIER ──────────────────────────────────────────────────────────────
  { n:'Ei (gekocht)',          syn:['ei','eier','hartgekochtes ei','rührei','spiegelei','omelett'], cat:'Eier', per100:{kcal:143,protein:13,carbs:1,sugar:0,fat:10,satFat:3,fiber:0,salt:0.4} },
  { n:'Rührei (mit Butter)',   syn:['rührei','scrambled egg','rühreier'],              cat:'Eier',            per100:{kcal:170,protein:12,carbs:1,sugar:0,fat:13,satFat:4,fiber:0,salt:0.5} },

  // ── MILCHPRODUKTE ─────────────────────────────────────────────────────
  { n:'Vollmilch (3,5%)',      syn:['milch','vollmilch','kuhmilch'],                   cat:'Milch & Käse', liq:true, per100:{kcal:64,protein:3.4,carbs:4.8,sugar:4.8,fat:3.5,satFat:2.2,fiber:0,salt:0.1} },
  { n:'Fettarme Milch (1,5%)', syn:['fettarme milch','halbfette milch','1,5% milch'], cat:'Milch & Käse', liq:true, per100:{kcal:46,protein:3.4,carbs:4.8,sugar:4.8,fat:1.5,satFat:1,fiber:0,salt:0.1} },
  { n:'Joghurt (3,5%)',        syn:['joghurt','naturjoghurt','joghurt natur'],         cat:'Milch & Käse', per100:{kcal:65,protein:4,carbs:4.7,sugar:4.7,fat:3.5,satFat:2.2,fiber:0,salt:0.1} },
  { n:'Joghurt (0,1% fettfrei)',syn:['fettarmer joghurt','0% joghurt','magerjogurt'], cat:'Milch & Käse', per100:{kcal:38,protein:4,carbs:5.5,sugar:5.5,fat:0.1,satFat:0,fiber:0,salt:0.1} },
  { n:'Skyr',                  syn:['skyr','isländischer quark'],                      cat:'Milch & Käse', per100:{kcal:62,protein:11,carbs:4,sugar:4,fat:0.2,satFat:0.1,fiber:0,salt:0.1} },
  { n:'Quark (Magerquark)',    syn:['quark','magerquark','topfen'],                    cat:'Milch & Käse', per100:{kcal:68,protein:12,carbs:3.7,sugar:3.7,fat:0.3,satFat:0.2,fiber:0,salt:0.1} },
  { n:'Frischkäse (Doppelrahm)',syn:['frischkäse','doppelrahm','philadelphia'],       cat:'Milch & Käse', per100:{kcal:340,protein:7,carbs:3.5,sugar:3.5,fat:33,satFat:21,fiber:0,salt:0.4} },
  { n:'Butter',                syn:['butter','süßrahmbutter'],                         cat:'Milch & Käse', per100:{kcal:741,protein:0.7,carbs:0.6,sugar:0.6,fat:83,satFat:52,fiber:0,salt:0.1} },
  { n:'Gouda',                 syn:['gouda','gouda käse','scheibenkäse'],              cat:'Milch & Käse', per100:{kcal:356,protein:25,carbs:0.5,sugar:0,fat:28,satFat:18,fiber:0,salt:1.7} },
  { n:'Mozzarella',            syn:['mozzarella'],                                     cat:'Milch & Käse', per100:{kcal:255,protein:19,carbs:2,sugar:0,fat:19,satFat:12,fiber:0,salt:0.6} },
  { n:'Parmesan',              syn:['parmesan','parmigiano'],                          cat:'Milch & Käse', per100:{kcal:431,protein:38,carbs:0,sugar:0,fat:30,satFat:19,fiber:0,salt:1.6} },
  { n:'Sahne (30%)',           syn:['sahne','schlagsahne','obers'],                    cat:'Milch & Käse', liq:true, per100:{kcal:300,protein:2.4,carbs:3.4,sugar:3.4,fat:30,satFat:19,fiber:0,salt:0.1} },

  // ── FLEISCH & FISCH ───────────────────────────────────────────────────
  { n:'Hähnchenbrust (roh)',   syn:['hähnchen','hühnerbrust','chicken','geflügel','pute'], cat:'Fleisch & Fisch', per100:{kcal:110,protein:22,carbs:0,sugar:0,fat:2,satFat:0.5,fiber:0,salt:0.1} },
  { n:'Hähnchenbrust (gegart)',syn:['gebratenes hähnchen','gegrilltes hähnchen','hähnchenfleisch'], cat:'Fleisch & Fisch', per100:{kcal:165,protein:31,carbs:0,sugar:0,fat:3.5,satFat:1,fiber:0,salt:0.4} },
  { n:'Rinderhack (20% Fett)', syn:['hackfleisch','rinderhack','gemischtes hack','faschiertes'], cat:'Fleisch & Fisch', per100:{kcal:240,protein:17,carbs:0,sugar:0,fat:19,satFat:7,fiber:0,salt:0.1} },
  { n:'Lachs (roh)',           syn:['lachs','lachsfilet','salmon'],                    cat:'Fleisch & Fisch', per100:{kcal:208,protein:20,carbs:0,sugar:0,fat:13,satFat:3,fiber:0,salt:0.1} },
  { n:'Thunfisch (Dose, Wasser)',syn:['thunfisch','thunfischdose','tuna'],             cat:'Fleisch & Fisch', per100:{kcal:97,protein:22,carbs:0,sugar:0,fat:0.5,satFat:0.2,fiber:0,salt:0.4} },
  { n:'Bratwurst',             syn:['bratwurst','wurst','würstchen','weißwurst'],      cat:'Fleisch & Fisch', per100:{kcal:305,protein:14,carbs:2,sugar:0,fat:27,satFat:9,fiber:0,salt:1.7} },
  { n:'Kochschinken',          syn:['kochschinken','schinken','aufschnitt'],           cat:'Fleisch & Fisch', per100:{kcal:108,protein:18,carbs:1,sugar:1,fat:3,satFat:1,fiber:0,salt:1.8} },
  { n:'Salami',                syn:['salami','pepperoni'],                             cat:'Fleisch & Fisch', per100:{kcal:425,protein:23,carbs:1,sugar:0,fat:37,satFat:13,fiber:0,salt:3.5} },

  // ── PASTA & REIS & KARTOFFELN ─────────────────────────────────────────
  { n:'Pasta (roh)',           syn:['pasta','nudeln','spaghetti','penne','linguine','farfalle','rigatoni'], cat:'Brot & Getreide', per100:{kcal:355,protein:12,carbs:71,sugar:2,fat:2,satFat:0.4,fiber:3,salt:0} },
  { n:'Pasta (gekocht)',       syn:['gekochte nudeln','gekochte pasta','nudeln gekocht'], cat:'Brot & Getreide', per100:{kcal:131,protein:5,carbs:26,sugar:1,fat:1,satFat:0.2,fiber:1,salt:0} },
  { n:'Reis (roh)',            syn:['reis','basmatireis','jasminreis','braunreis'],     cat:'Brot & Getreide', per100:{kcal:356,protein:7,carbs:79,sugar:0,fat:1,satFat:0.2,fiber:1,salt:0} },
  { n:'Reis (gekocht)',        syn:['gekochter reis'],                                  cat:'Brot & Getreide', per100:{kcal:130,protein:2.7,carbs:28,sugar:0,fat:0.3,satFat:0.1,fiber:0.4,salt:0} },
  { n:'Kartoffeln (roh)',      syn:['kartoffel','kartoffeln','erdäpfel'],              cat:'Gemüse',          per100:{kcal:77,protein:2,carbs:17,sugar:1,fat:0.1,satFat:0,fiber:2,salt:0} },
  { n:'Kartoffeln (gekocht)',  syn:['pellkartoffeln','gekochte kartoffeln','salzkartoffeln'], cat:'Gemüse',   per100:{kcal:86,protein:2,carbs:19,sugar:1,fat:0.1,satFat:0,fiber:2,salt:0.1} },
  { n:'Pommes Frites',        syn:['pommes','fritten','fries','chips pommes'],         cat:'Gemüse',          per100:{kcal:312,protein:4,carbs:41,sugar:0.5,fat:15,satFat:2,fiber:3,salt:0.8} },

  // ── TYPISCHE GERICHTE ─────────────────────────────────────────────────
  { n:'Pizza Margherita',      syn:['pizza','pizza margherita','pizza käse'],          cat:'Fertiggerichte',  per100:{kcal:244,protein:10,carbs:29,sugar:3,fat:10,satFat:4.5,fiber:2,salt:1.5} },
  { n:'Pizza Salami',          syn:['pizza salami','pizza pepperoni'],                 cat:'Fertiggerichte',  per100:{kcal:272,protein:12,carbs:28,sugar:3,fat:13,satFat:5,fiber:2,salt:2} },
  { n:'Burger (klassisch)',    syn:['burger','hamburger','cheeseburger'],              cat:'Fertiggerichte',  per100:{kcal:256,protein:15,carbs:23,sugar:5,fat:11,satFat:4,fiber:2,salt:1.3} },
  { n:'Döner Kebab',           syn:['döner','kebab','dürüm'],                          cat:'Fertiggerichte',  per100:{kcal:230,protein:13,carbs:22,sugar:3,fat:10,satFat:3,fiber:2,salt:1.2} },
  { n:'Spaghetti Bolognese',   syn:['bolognese','spagetti','spaghetti bolognese','pasta bolognese'], cat:'Fertiggerichte', per100:{kcal:145,protein:9,carbs:15,sugar:2,fat:5,satFat:2,fiber:2,salt:0.6} },
  { n:'Pasta Carbonara',       syn:['carbonara','pasta carbonara'],                    cat:'Fertiggerichte',  per100:{kcal:220,protein:10,carbs:22,sugar:1,fat:11,satFat:5,fiber:1,salt:0.8} },
  { n:'Lasagne',               syn:['lasagne','lasagna'],                              cat:'Fertiggerichte',  per100:{kcal:165,protein:9,carbs:15,sugar:3,fat:7,satFat:3,fiber:1.5,salt:0.7} },
  { n:'Currywurst mit Pommes', syn:['currywurst','curry wurst'],                       cat:'Fertiggerichte',  per100:{kcal:220,protein:8,carbs:20,sugar:6,fat:12,satFat:4,fiber:2,salt:1.5} },
  { n:'Schnitzel (paniert)',   syn:['schnitzel','wiener schnitzel','paniertes schnitzel'], cat:'Fertiggerichte', per100:{kcal:250,protein:18,carbs:14,sugar:1,fat:13,satFat:3,fiber:1,salt:1} },
  { n:'Käsespätzle',          syn:['spätzle','käsespätzle','swabian noodles'],         cat:'Fertiggerichte',  per100:{kcal:200,protein:9,carbs:27,sugar:1,fat:7,satFat:4,fiber:1,salt:0.9} },
  { n:'Gulasch',               syn:['gulasch','rindergulasch','szegediner'],           cat:'Fertiggerichte',  per100:{kcal:130,protein:14,carbs:6,sugar:2,fat:6,satFat:2,fiber:1,salt:0.8} },
  { n:'Chili con Carne',       syn:['chili','chili con carne'],                        cat:'Fertiggerichte',  per100:{kcal:140,protein:9,carbs:13,sugar:3,fat:5,satFat:2,fiber:4,salt:0.6} },
  { n:'Sushi (Maki-Mix)',      syn:['sushi','maki','nigiri','temaki'],                  cat:'Fertiggerichte',  per100:{kcal:140,protein:6,carbs:24,sugar:3,fat:2,satFat:0.4,fiber:1,salt:0.6} },
  { n:'Fried Rice',            syn:['gebratener reis','fried rice','wok reis'],        cat:'Fertiggerichte',  per100:{kcal:180,protein:5,carbs:28,sugar:2,fat:6,satFat:1,fiber:1,salt:0.8} },
  { n:'Chicken Wrap',          syn:['wrap','chicken wrap','tortilla wrap'],             cat:'Fertiggerichte',  per100:{kcal:215,protein:12,carbs:23,sugar:3,fat:8,satFat:2,fiber:2,salt:0.9} },
  { n:'Caesar Salat',          syn:['caesar salad','caesar salat','salat mit croutons'], cat:'Fertiggerichte', per100:{kcal:130,protein:8,carbs:8,sugar:2,fat:8,satFat:2,fiber:2,salt:0.9} },
  { n:'Gemischter Salat',      syn:['salat','grüner salat','blattsalat','feldsalat'],  cat:'Gemüse',          per100:{kcal:20,protein:1.5,carbs:2,sugar:1,fat:0.2,satFat:0,fiber:2,salt:0.1} },

  // ── GEMÜSE ────────────────────────────────────────────────────────────
  { n:'Brokkoli',              syn:['brokkoli','broccoli'],                             cat:'Gemüse', per100:{kcal:34,protein:3,carbs:4,sugar:2,fat:0.4,satFat:0,fiber:3,salt:0.1} },
  { n:'Möhren / Karotten',     syn:['karotte','möhre','karotten','möhren'],            cat:'Gemüse', per100:{kcal:41,protein:0.9,carbs:9,sugar:5,fat:0.2,satFat:0,fiber:3,salt:0.1} },
  { n:'Spinat (roh)',          syn:['spinat','babyspinat'],                             cat:'Gemüse', per100:{kcal:23,protein:2.9,carbs:1.6,sugar:0.4,fat:0.4,satFat:0,fiber:2,salt:0.1} },
  { n:'Tomate',                syn:['tomate','tomaten'],                                cat:'Gemüse', per100:{kcal:18,protein:0.9,carbs:3.5,sugar:2.3,fat:0.2,satFat:0,fiber:1,salt:0} },
  { n:'Gurke',                 syn:['gurke','salatgurke'],                              cat:'Gemüse', per100:{kcal:14,protein:0.6,carbs:2.4,sugar:1.5,fat:0.1,satFat:0,fiber:0.5,salt:0} },
  { n:'Paprika (rot)',         syn:['paprika','rote paprika','peperoni'],               cat:'Gemüse', per100:{kcal:31,protein:1,carbs:6,sugar:5,fat:0.3,satFat:0,fiber:2,salt:0} },
  { n:'Zwiebel',               syn:['zwiebel','rote zwiebel','schalotte'],             cat:'Gemüse', per100:{kcal:40,protein:1,carbs:9,sugar:4,fat:0.1,satFat:0,fiber:2,salt:0} },
  { n:'Zucchini',              syn:['zucchini','courgette'],                           cat:'Gemüse', per100:{kcal:17,protein:1.2,carbs:2.6,sugar:2,fat:0.3,satFat:0,fiber:1,salt:0} },
  { n:'Champignons',           syn:['champignon','pilze','pilz','mushrooms'],          cat:'Gemüse', per100:{kcal:22,protein:3.1,carbs:2.4,sugar:1.4,fat:0.3,satFat:0,fiber:1,salt:0} },

  // ── OBST ──────────────────────────────────────────────────────────────
  { n:'Apfel',                 syn:['apfel','äpfel','apple'], cat:'Obst', per100:{kcal:52,protein:0.3,carbs:14,sugar:10,fat:0.2,satFat:0,fiber:2.4,salt:0} },
  { n:'Banane',                syn:['banane','bananen','banana'],       cat:'Obst', per100:{kcal:89,protein:1.1,carbs:23,sugar:12,fat:0.3,satFat:0.1,fiber:2.6,salt:0} },
  { n:'Orange',                syn:['orange','orangen','apfelsine','apelsin','zitrusfrucht'], cat:'Obst', per100:{kcal:47,protein:0.9,carbs:12,sugar:9,fat:0.1,satFat:0,fiber:2,salt:0} },
  { n:'Mandarine',             syn:['mandarine','mandarinen','clementine','clementinen'], cat:'Obst', per100:{kcal:53,protein:0.8,carbs:13,sugar:11,fat:0.3,satFat:0,fiber:1.7,salt:0} },
  { n:'Zitrone',               syn:['zitrone','zitronen','lemon','limette','limone'],  cat:'Obst', per100:{kcal:29,protein:1.1,carbs:9,sugar:2.5,fat:0.3,satFat:0,fiber:2.8,salt:0} },
  { n:'Erdbeeren',             syn:['erdbeere','erdbeeren','erdbeer','strawberry','strawberries'], cat:'Obst', per100:{kcal:32,protein:0.7,carbs:7.7,sugar:4.9,fat:0.3,satFat:0,fiber:2,salt:0} },
  { n:'Himbeeren',             syn:['himbeere','himbeeren','raspberry','raspberries'], cat:'Obst', per100:{kcal:52,protein:1.2,carbs:12,sugar:4.4,fat:0.7,satFat:0,fiber:6.7,salt:0} },
  { n:'Blaubeeren',            syn:['blaubeere','blaubeeren','heidelbeere','heidelbeeren','blueberry','blueberries'], cat:'Obst', per100:{kcal:57,protein:0.7,carbs:14,sugar:10,fat:0.3,satFat:0,fiber:2.4,salt:0} },
  { n:'Trauben',               syn:['traube','trauben','weintrauben','weintraube','grapes'], cat:'Obst', per100:{kcal:69,protein:0.7,carbs:18,sugar:16,fat:0.2,satFat:0,fiber:0.9,salt:0} },
  { n:'Kirsche',               syn:['kirsche','kirschen','cherry','cherries','sauerkirsche'], cat:'Obst', per100:{kcal:63,protein:1.1,carbs:16,sugar:13,fat:0.2,satFat:0,fiber:2.1,salt:0} },
  { n:'Pflaume',               syn:['pflaume','pflaumen','zwetschge','zwetschke','plum'], cat:'Obst', per100:{kcal:46,protein:0.7,carbs:11,sugar:10,fat:0.3,satFat:0,fiber:1.6,salt:0} },
  { n:'Pfirsich',              syn:['pfirsich','pfirsiche','peach','nektarine'],       cat:'Obst', per100:{kcal:39,protein:0.9,carbs:10,sugar:8,fat:0.1,satFat:0,fiber:1.5,salt:0} },
  { n:'Birne',                 syn:['birne','birnen','pear'],                          cat:'Obst', per100:{kcal:57,protein:0.4,carbs:15,sugar:10,fat:0.1,satFat:0,fiber:3.1,salt:0} },
  { n:'Avocado',               syn:['avocado','avocados'],                             cat:'Obst', per100:{kcal:160,protein:2,carbs:9,sugar:0.7,fat:15,satFat:2.1,fiber:7,salt:0} },
  { n:'Mango',                 syn:['mango','mangos','mangoes'],                       cat:'Obst', per100:{kcal:60,protein:0.8,carbs:15,sugar:14,fat:0.4,satFat:0.1,fiber:1.6,salt:0} },
  { n:'Ananas',                syn:['ananas','pineapple'],                             cat:'Obst', per100:{kcal:50,protein:0.5,carbs:13,sugar:10,fat:0.1,satFat:0,fiber:1.4,salt:0} },
  { n:'Melone (Wassermelone)', syn:['wassermelone','melone','watermelon'],             cat:'Obst', per100:{kcal:30,protein:0.6,carbs:8,sugar:6,fat:0.2,satFat:0,fiber:0.4,salt:0} },
  { n:'Melone (Honigmelone)',  syn:['honigmelone','cantaloupe','galiamelone'],         cat:'Obst', per100:{kcal:34,protein:0.8,carbs:8,sugar:8,fat:0.2,satFat:0,fiber:0.9,salt:0} },
  { n:'Kiwi',                  syn:['kiwi','kiwis','kiwifruit'],                       cat:'Obst', per100:{kcal:61,protein:1.1,carbs:15,sugar:9,fat:0.5,satFat:0,fiber:3,salt:0} },
  { n:'Granatapfel',           syn:['granatapfel','pomegranate','granate'],            cat:'Obst', per100:{kcal:83,protein:1.7,carbs:19,sugar:14,fat:1.2,satFat:0.1,fiber:4,salt:0} },
  { n:'Papaya',                syn:['papaya','papayas'],                               cat:'Obst', per100:{kcal:43,protein:0.5,carbs:11,sugar:8,fat:0.3,satFat:0,fiber:1.7,salt:0} },

  // ── NÜSSE & SAMEN ─────────────────────────────────────────────────────
  { n:'Mandeln',               syn:['mandel','mandeln','almonds'],                     cat:'Nüsse & Samen', per100:{kcal:579,protein:21,carbs:22,sugar:4.4,fat:50,satFat:3.8,fiber:13,salt:0} },
  { n:'Walnüsse',              syn:['walnuss','walnüsse'],                             cat:'Nüsse & Samen', per100:{kcal:654,protein:15,carbs:14,sugar:2.6,fat:65,satFat:6.1,fiber:7,salt:0} },
  { n:'Cashewkerne',           syn:['cashew','cashews'],                               cat:'Nüsse & Samen', per100:{kcal:553,protein:18,carbs:33,sugar:5.9,fat:44,satFat:7.8,fiber:3,salt:0} },
  { n:'Erdnussbutter',         syn:['erdnussbutter','peanutbutter','peanut butter'],   cat:'Nüsse & Samen', per100:{kcal:588,protein:25,carbs:20,sugar:9,fat:50,satFat:10,fiber:6,salt:0.7} },
  { n:'Chiasamen',             syn:['chia','chiasamen'],                               cat:'Nüsse & Samen', per100:{kcal:486,protein:17,carbs:42,sugar:0,fat:31,satFat:3.3,fiber:34,salt:0.1} },

  // ── GETRÄNKE ──────────────────────────────────────────────────────────
  { n:'Kaffee (schwarz)',       syn:['kaffee','schwarzer kaffee','espresso','americano','lungo'], cat:'Getränke', liq:true, per100:{kcal:2,protein:0.3,carbs:0,sugar:0,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Kaffee mit Milch',       syn:['kaffee mit milch','milchkaffee','café au lait','kaffee milch'], cat:'Getränke', liq:true, per100:{kcal:30,protein:1.5,carbs:2.8,sugar:2.8,fat:1.4,satFat:0.9,fiber:0,salt:0.1} },
  { n:'Cappuccino',             syn:['cappuccino','kaffee'],                        cat:'Getränke', liq:true, per100:{kcal:45,protein:2.5,carbs:4,sugar:4,fat:2,satFat:1.2,fiber:0,salt:0.1} },
  { n:'Latte Macchiato',        syn:['latte','latte macchiato','flat white'],           cat:'Getränke', liq:true, per100:{kcal:52,protein:2.8,carbs:5,sugar:5,fat:2.5,satFat:1.5,fiber:0,salt:0.1} },
  { n:'Tee (ungesüßt)',         syn:['tee','grüntee','schwarztee','kräutertee','pfefferminztee'], cat:'Getränke', liq:true, per100:{kcal:1,protein:0,carbs:0.2,sugar:0,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Orangensaft (frisch)',   syn:['orangensaft','oj','o-saft','fruchtsaft'],        cat:'Getränke', liq:true, per100:{kcal:45,protein:0.7,carbs:10,sugar:8,fat:0.2,satFat:0,fiber:0.2,salt:0} },
  { n:'Apfelsaft',              syn:['apfelsaft','apfelsaft trüb','apfelsaft klar'],   cat:'Getränke', liq:true, per100:{kcal:46,protein:0.1,carbs:11,sugar:10,fat:0.1,satFat:0,fiber:0.1,salt:0} },
  { n:'Smoothie (Obst)',        syn:['smoothie','frucht-smoothie','fruchtshake'],      cat:'Getränke', liq:true, per100:{kcal:60,protein:0.8,carbs:13,sugar:11,fat:0.3,satFat:0,fiber:1,salt:0} },
  { n:'Cola',                   syn:['cola','coca cola','coke','pepsi'],               cat:'Getränke', liq:true, per100:{kcal:42,protein:0,carbs:11,sugar:11,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Cola Zero / Light',      syn:['cola zero','diet coke','cola light','zero sugar'], cat:'Getränke', liq:true, per100:{kcal:1,protein:0,carbs:0.1,sugar:0,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Bier (5%)',              syn:['bier','pils','lager','weizen','weißbier','helles'], cat:'Getränke', liq:true, per100:{kcal:43,protein:0.5,carbs:3.6,sugar:0,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Rotwein',                syn:['rotwein','wein','wine','bordeaux','merlot'],     cat:'Getränke', liq:true, per100:{kcal:85,protein:0.1,carbs:2.6,sugar:0.6,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Weißwein',               syn:['weißwein','riesling','weißer wein'],             cat:'Getränke', liq:true, per100:{kcal:82,protein:0.1,carbs:2.6,sugar:0.6,fat:0,satFat:0,fiber:0,salt:0} },
  { n:'Proteinshake (Wasser)',  syn:['proteinshake','eiweißshake','protein shake','whey','protein pulver'], cat:'Getränke', liq:true, per100:{kcal:40,protein:7,carbs:2,sugar:1,fat:0.5,satFat:0.2,fiber:0,salt:0.1} },
  { n:'Proteinshake (Milch)',   syn:['protein mit milch','eiweißshake milch'],         cat:'Getränke', liq:true, per100:{kcal:75,protein:8,carbs:6,sugar:5,fat:1.5,satFat:0.9,fiber:0,salt:0.2} },
  { n:'Haferdrink',             syn:['haferdrink','hafermilch','oat milk','oatly'],    cat:'Getränke', liq:true, per100:{kcal:45,protein:1,carbs:8,sugar:4,fat:1.5,satFat:0.2,fiber:0.8,salt:0.1} },

  // ── SNACKS & SÜSSES ───────────────────────────────────────────────────
  { n:'Schokolade (Vollmilch)', syn:['schokolade','schoki','milchschokolade','vollmilch schokolade'], cat:'Süßes & Snacks', per100:{kcal:535,protein:7,carbs:59,sugar:52,fat:30,satFat:18,fiber:2,salt:0.2} },
  { n:'Schokolade (Zartbitter)',syn:['zartbitter','dark chocolate','dunkle schokolade'], cat:'Süßes & Snacks', per100:{kcal:545,protein:5,carbs:49,sugar:28,fat:35,satFat:21,fiber:10,salt:0} },
  { n:'Gummibärchen',          syn:['gummibärchen','haribo','gummis'],                cat:'Süßes & Snacks', per100:{kcal:330,protein:6.9,carbs:76,sugar:46,fat:0.5,satFat:0,fiber:0.1,salt:0.1} },
  { n:'Chips (Kartoffel)',      syn:['chips','kartoffelchips'],                        cat:'Süßes & Snacks', per100:{kcal:536,protein:7,carbs:49,sugar:0.5,fat:35,satFat:3,fiber:4,salt:1.3} },
  { n:'Nutella',                syn:['nutella','nuss-nougat','haselnusskrem'],         cat:'Süßes & Snacks', per100:{kcal:530,protein:6,carbs:57,sugar:56,fat:31,satFat:10.6,fiber:3,salt:0.1} },
  { n:'Müsliriegel',            syn:['müsliriegel','riegel','nature valley'],          cat:'Süßes & Snacks', per100:{kcal:390,protein:6,carbs:67,sugar:25,fat:11,satFat:2,fiber:5,salt:0.4} },
  { n:'Proteinriegel',          syn:['proteinriegel','protein bar','eiweißriegel'],    cat:'Süßes & Snacks', per100:{kcal:380,protein:30,carbs:40,sugar:5,fat:10,satFat:4,fiber:5,salt:0.5} },

  // ── ÖLE & SAUCEN ──────────────────────────────────────────────────────
  { n:'Olivenöl',               syn:['olivenöl','olive oil'],                          cat:'Öle & Fette', per100:{kcal:884,protein:0,carbs:0,sugar:0,fat:100,satFat:14,fiber:0,salt:0} },
  { n:'Ketchup',                syn:['ketchup','tomatenketchup'],                      cat:'Öle & Fette',  per100:{kcal:100,protein:1.5,carbs:24,sugar:22,fat:0.1,satFat:0,fiber:1,salt:2} },
  { n:'Mayonnaise',             syn:['mayo','mayonnaise'],                              cat:'Öle & Fette',  per100:{kcal:681,protein:1,carbs:2.7,sugar:1,fat:75,satFat:11,fiber:0,salt:1.2} },

  // ── VEGANE / VEGETARISCHE PROTEINE ────────────────────────────────────
  { n:'Tofu (natur)',           syn:['tofu','soja tofu'],                              cat:'Fleisch & Fisch', per100:{kcal:76,protein:8,carbs:1.9,sugar:0.5,fat:4.3,satFat:0.6,fiber:0.3,salt:0} },
  { n:'Tempeh',                 syn:['tempeh'],                                         cat:'Fleisch & Fisch', per100:{kcal:193,protein:19,carbs:9,sugar:0,fat:11,satFat:2,fiber:5,salt:0} },
  { n:'Linsen (gekocht)',       syn:['linsen','rote linsen','braune linsen','lentils'], cat:'Hülsenfrüchte', per100:{kcal:116,protein:9,carbs:20,sugar:1.8,fat:0.4,satFat:0,fiber:8,salt:0} },
  { n:'Kichererbsen (Dose)',    syn:['kichererbsen','chickpeas','hummus basis'],       cat:'Hülsenfrüchte', per100:{kcal:139,protein:7,carbs:22,sugar:4,fat:2,satFat:0.2,fiber:7,salt:0.3} },
  { n:'Schwarze Bohnen',        syn:['bohnen','schwarze bohnen','kidney bohnen','weiße bohnen'], cat:'Hülsenfrüchte', per100:{kcal:132,protein:8.9,carbs:24,sugar:0.3,fat:0.5,satFat:0.1,fiber:8.7,salt:0} },
];

// ── Lokale Suche ──────────────────────────────────────────────────────────────
// Lieber kein Treffer als ein falscher: Jedes Suchwort muss zum Eintrag passen.
// Unbekannte Marken liefern so nichts Lokales, die Online-Treffer stehen dann oben.
const suchform = t => t.toLowerCase().replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const woerter = t => suchform(t).split(/[^a-z0-9]+/).filter(Boolean);

// Ein Tippfehler: Buchstabe falsch, fehlt, zu viel oder zwei vertauscht
function einTippfehler(a, b) {
  if (a===b || Math.abs(a.length-b.length)>1) return false;
  let i=0; while (i<a.length && a[i]===b[i]) i++;
  const vertauscht = a.length===b.length && a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2);
  if (vertauscht) return a.length>=4;
  if (a.length<5 || b.length<5) return false;
  return a.slice(i+1)===b.slice(i+1) || a.slice(i)===b.slice(i+1) || a.slice(i+1)===b.slice(i);
}

// Wie gut passt ein Suchwort zu den Wörtern eines Namens? 0 = gar nicht
function wortTreffer(w, liste) {
  let best = 0;
  for (const t of liste) {
    const wert = t===w ? 80
      : t.startsWith(w) ? 70
      : w.length>=4 && t.endsWith(w) ? 50          // „brot" in „Vollkornbrot"
      : einTippfehler(w,t) ? 30 : 0;
    if (wert>best) best = wert;
  }
  return best;
}

function searchLocalFoods(query, limit=6) {
  const q = woerter(query||'');
  if (!q.length) return [];
  const ganz = q.join(' ');
  const alle = LOCAL_FOOD_DB.map(item => {
    const nameDe = woerter(item.n), nameEn = IST_EN ? woerter(tr(item.n)) : [];
    const name = nameDe.concat(nameEn);
    const syn = item.syn.flatMap(woerter).concat(IST_EN ? woerter((window.EN_FOOD_SYN||{})[item.n]||'') : []);
    const je = q.map(w => Math.max(wortTreffer(w,name), wortTreffer(w,syn)-5));
    let score = Math.min(...je);
    if (nameDe.join(' ')===ganz || nameEn.join(' ')===ganz) score = 100;
    else if (item.syn.some(x=>woerter(x).join(' ')===ganz)) score = 90;
    else if (nameDe.join(' ').startsWith(ganz) || (nameEn.length && nameEn.join(' ').startsWith(ganz))) score = Math.max(score, 85);
    // „vollkorn brot" passt zu „Vollkornbrot"
    else if (q.length>1 && [item.n, ...item.syn].some(x=>woerter(x).join('').startsWith(q.join('')))) score = Math.max(score, 80);
    // Teiltreffer für „Marke + Lebensmittel" (z. B. „Dr. Oetker Pizza")
    const teil = Math.max(0, ...q.map((w,i)=> w.length>=4 && je[i]>=75 ? je[i] : 0));
    return { item, score, teil };
  });
  let treffer = alle.filter(x=>x.score>0);
  if (!treffer.length && q.length>1) treffer = alle.filter(x=>x.teil>0).map(x=>({...x,score:x.teil}));
  treffer.sort((a,b) => b.score-a.score || a.item.n.length-b.item.n.length);
  return treffer.slice(0, limit).map(x => x.item);
}

// ── Workout type → label ──────────────────────────────────────────────────────
const ACTIVITY_MAP = {
  HKWorkoutActivityTypeRunning:'Laufen', HKWorkoutActivityTypeCycling:'Radfahren',
  HKWorkoutActivityTypeSwimming:'Schwimmen', HKWorkoutActivityTypeYoga:'Yoga',
  HKWorkoutActivityTypeTraditionalStrengthTraining:'Gym',
  HKWorkoutActivityTypeFunctionalStrengthTraining:'Gym',
  HKWorkoutActivityTypeHighIntensityIntervalTraining:'HIIT',
  HKWorkoutActivityTypeHiking:'Wandern', HKWorkoutActivityTypeWalking:'Wandern',
};

// ── Style helpers ─────────────────────────────────────────────────────────────
const ST = {
  card:   { background:C.card, border:`1px solid ${C.border}`, borderRadius:12, padding:16, marginBottom:10 },
  grid2:  { display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:14 },
  lbl:    { fontSize:11, color:C.muted, letterSpacing:0.8, textTransform:'uppercase', marginBottom:5, display:'block' },
  inp:    { width:'100%', background:'#0D0A07', border:`1px solid ${C.border}`, borderRadius:8, padding:'11px 13px', color:C.text, fontSize:15, fontFamily:'inherit', boxSizing:'border-box', marginBottom:12 },
  btn:    (bg,fg=C.bg)=>({ width:'100%',background:bg,color:fg,border:'none',borderRadius:8,padding:14,fontSize:15,fontWeight:600,letterSpacing:0.2 }),
  outbtn: clr=>({ width:'100%',background:'transparent',color:clr,border:`1px solid ${clr}44`,borderRadius:8,padding:14,fontSize:15,fontWeight:500 }),
  rng:    act=>({ padding:'5px 14px',borderRadius:6,fontSize:12,letterSpacing:0.4,textTransform:'uppercase', border:`1px solid ${act?C.accent:C.border}`, background:act?`${C.accent}14`:'transparent', color:act?C.accent:C.muted, fontWeight:act?600:400 }),
  secttl: { fontSize:10, color:C.muted, letterSpacing:1.2, textTransform:'uppercase', marginBottom:14, marginTop:4 },
  sld:    clr=>({ '--knopf':clr||C.accent, width:'100%', marginBottom:12 }),
  pill:   clr=>({ display:'inline-block', padding:'2px 8px', borderRadius:20, fontSize:11, background:`${clr}18`, color:clr, fontWeight:500 }),
  datePicker: { width:'100%', background:'#0D0A07', border:`1px solid ${C.border}`, borderRadius:8, padding:'11px 13px', color:C.text, fontSize:15, fontFamily:'inherit', boxSizing:'border-box', marginBottom:12, colorScheme:'dark' },
};

function Bar({ color }) {
  return <div style={{ width:20, height:2, background:color, borderRadius:1, marginBottom:10 }} />;
}

// ── Chart.js wrapper (fixed mobile sizing) ────────────────────────────────────
function CJSChart({ type='line', labels, datasets, height=170, yMin, yMax, yTicks }) {
  const chartType = type==='area' ? 'line' : type;
  const isArea    = type==='area';
  const ref  = useRef(null);
  const inst = useRef(null);
  const key  = useMemo(()=>JSON.stringify({labels,datasets,type}),[labels,datasets,type]);

  useEffect(()=>{
    if (!ref.current) return;
    if (inst.current) { inst.current.destroy(); inst.current=null; }

    inst.current = new Chart(ref.current, {
      type: chartType,
      data: {
        labels,
        datasets: datasets.map(ds=>({
          label: tr(ds.label),
          data: ds.data,
          borderColor: ds.color,
          backgroundColor: chartType==='bar' ? ds.color+'85' : (isArea||ds.fill) ? ds.color+'28' : 'transparent',
          borderWidth: chartType==='bar' ? 0 : ds.isAvg ? 1 : 1.5,
          pointBackgroundColor: ds.color,
          pointRadius: chartType==='bar' ? 0 : ds.isAvg ? 0 : 3,
          pointHoverRadius: ds.isAvg ? 0 : 5,
          tension: 0.35,
          fill: isArea || ds.fill || false,
          borderRadius: chartType==='bar' ? [3,3,0,0] : 0,
          borderDash: ds.dashed||ds.isAvg ? [5,4] : undefined,
          order: ds.isAvg ? 0 : 1,
        }))
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration:250 },
        plugins: {
          legend: { display:false },
          tooltip: {
            backgroundColor:C.cardAlt, borderColor:C.border, borderWidth:1,
            titleColor:C.muted, bodyColor:C.text, padding:9, cornerRadius:8, displayColors:false,
            filter: item => !datasets[item.datasetIndex]?.isAvg,
          },
        },
        scales: {
          x: {
            grid:{ color:C.border+'66', drawTicks:false },
            ticks:{ color:C.muted, font:{size:10}, maxRotation:0, maxTicksLimit:7 },
            border:{ display:false },
          },
          y: {
            grid:{ color:C.border+'66', drawTicks:false },
            ticks:{ color:C.muted, font:{size:10}, ...(yTicks?{callback:v=>yTicks.includes(v)?v:null}:{}) },
            border:{ display:false },
            ...(yMin!=null?{min:yMin}:{}),
            ...(yMax!=null?{max:yMax}:{}),
          },
        },
      },
    });
    return ()=>{ inst.current?.destroy(); inst.current=null; };
  },[key, chartType, isArea]);

  // Fixed-height container — critical for mobile
  return (
    <div style={{ position:'relative', width:'100%', height:`${height}px` }}>
      <canvas ref={ref} style={{ position:'absolute', top:0, left:0, width:'100%', height:'100%' }} />
    </div>
  );
}

// ── Farb-Palette für Diagramme ────────────────────────────────────────────────
const CHART_COLORS = [
  // Warm earth
  '#C8B89A','#D4956A','#C87B6A','#D4A48A','#B89070',
  // Cool blue
  '#7A9EC8','#6A8CB8','#8AAEC8','#5A88B4','#7AA8C0',
  // Nature green
  '#7A9A7A','#8AAA88','#6A9478','#9AAA70','#7AB08A',
  // Soft purple
  '#9A7AB4','#B490B0','#8A6EA8','#A880A4','#B09AC8',
  // Neutral warm
  '#A09888','#C0B8A8','#907870','#B0A898','#888078',
];

function ChartCard({ title, color, empty, stat, children, chartId, chartOpts, onOptsChange, avgVal }) {
  const [open, setOpen] = useState(false);
  // draftOpts: temporärer Bearbeitungs-State — wird erst beim Speichern übernommen
  const [draftOpts, setDraftOpts] = useState(null);

  // Gespeicherte Optionen (aus settings)
  const savedOpts = chartOpts || { type: null, color: null, showAvg: false };
  // Aktive Optionen: im Edit-Modus der Draft, sonst die gespeicherten
  const opts = open && draftOpts ? draftOpts : savedOpts;
  // Farbe im Header zeigt immer die gespeicherte Farbe (kein Live-Preview im Header)
  const activeColor = savedOpts.color || color;

  const TYPES = [
    { id: null,   label: 'Standard' },
    { id: 'line', label: 'Linie'    },
    { id: 'bar',  label: 'Balken'   },
    { id: 'area', label: 'Fläche'   },
  ];

  // Panel öffnen → Draft mit aktuellen gespeicherten Werten initialisieren
  const handleToggle = () => {
    if (!open) {
      setDraftOpts({ type: null, color: null, showAvg: false, ...savedOpts });
    }
    setOpen(o => !o);
  };

  // Änderungen nur im Draft speichern (kein sofortiges Persistieren)
  const set = (patch) => setDraftOpts(d => ({ ...(d || savedOpts), ...patch }));

  // Explizites Speichern → Draft in settings übernehmen
  const handleSave = () => {
    onOptsChange && onOptsChange(draftOpts);
    setOpen(false);
    setDraftOpts(null);
  };

  // Abbrechen → Draft verwerfen, Panel schließen
  const handleCancel = () => {
    setDraftOpts(null);
    setOpen(false);
  };

  return (
    <div style={{ ...ST.card, marginBottom:16, padding:'16px 16px 12px' }}>
      {/* ── Header ── */}
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <div style={{ width:3, height:14, background:activeColor, borderRadius:2 }} />
          <div style={{ fontSize:12, fontWeight:500, color:C.text }}>{title}</div>
        </div>
        <div style={{display:'flex',gap:6,alignItems:'center'}}>
          {stat && <div style={ST.pill(activeColor)}>{stat}</div>}
          {chartId && (
            <button onClick={handleToggle}
              style={{background:open?`${C.accent}15`:'transparent',border:`1px solid ${open?C.accent:C.border}`,
                borderRadius:6,padding:'3px 8px',fontSize:10,color:open?C.accent:C.hint,
                cursor:'pointer',letterSpacing:0.4,fontFamily:'inherit'}}>
              {open ? '✕' : '⚙'}
            </button>
          )}
        </div>
      </div>

      {/* ── Settings Panel (Draft-Modus) ── */}
      {open && chartId && (
        <div style={{background:C.cardAlt,borderRadius:10,padding:'14px',marginBottom:14,
          border:`1px solid ${C.accent}44`}}>

          {/* Diagramm-Typ */}
          <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:8}}>
            Diagrammtyp
          </div>
          <div style={{display:'flex',gap:5,marginBottom:14,flexWrap:'wrap'}}>
            {TYPES.map(t=>(
              <button key={String(t.id)} onClick={()=>set({type:t.id})}
                style={{padding:'5px 12px',borderRadius:6,fontSize:11,cursor:'pointer',fontFamily:'inherit',
                  border:`1px solid ${opts.type===t.id?C.accent:C.border}`,
                  background:opts.type===t.id?`${C.accent}18`:'transparent',
                  color:opts.type===t.id?C.accent:C.muted}}>
                {t.label}
              </button>
            ))}
          </div>

          {/* Durchschnittslinie */}
          {avgVal!=null && <>
            <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:8}}>
              Durchschnittslinie
            </div>
            <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:14}}>
              <button onClick={()=>set({showAvg:!opts.showAvg})}
                style={{width:36,height:20,borderRadius:10,border:'none',cursor:'pointer',
                  background:opts.showAvg?C.accent:C.border,position:'relative',transition:'background 0.2s',flexShrink:0}}>
                <div style={{position:'absolute',top:3,left:opts.showAvg?18:3,width:14,height:14,
                  borderRadius:'50%',background:'#fff',transition:'left 0.2s'}}/>
              </button>
              <span style={{fontSize:11,color:C.muted}}>
                {opts.showAvg ? `Ø ${avgVal} eingeblendet` : 'Aus'}
              </span>
            </div>
          </>}

          {/* Farbe */}
          <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:8}}>
            Farbe
          </div>
          {/* Preset-Palette */}
          <div style={{display:'flex',gap:5,flexWrap:'wrap',marginBottom:10}}>
            {CHART_COLORS.map(c=>(
              <button key={c} onClick={()=>set({color:c})}
                style={{width:22,height:22,borderRadius:5,border:`2px solid ${opts.color===c?'#fff':'transparent'}`,
                  background:c,cursor:'pointer',outline:opts.color===c?`2px solid ${c}`:'none',
                  outlineOffset:1,flexShrink:0}}/>
            ))}
          </div>
          {/* Hex + Color Picker */}
          <div style={{display:'flex',gap:8,alignItems:'center',marginBottom:14}}>
            <div style={{position:'relative',flexShrink:0}}>
              <input type="color" value={opts.color||color}
                onChange={e=>set({color:e.target.value})}
                style={{width:32,height:32,borderRadius:6,border:`1px solid ${C.border}`,
                  cursor:'pointer',background:'transparent',padding:2}}/>
            </div>
            <input type="text" maxLength={7}
              value={opts.color||color}
              onChange={e=>{ const v=e.target.value; if(/^#[0-9a-fA-F]{0,6}$/.test(v)) set({color:v}); }}
              placeholder="#C8B89A"
              style={{...ST.inp,marginBottom:0,flex:1,fontSize:13,fontFamily:'monospace',padding:'7px 10px'}}/>
            <button onClick={()=>set({color:null})}
              style={{fontSize:11,color:C.hint,background:'none',border:`1px solid ${C.border}`,
                borderRadius:6,padding:'6px 10px',cursor:'pointer',flexShrink:0,fontFamily:'inherit'}}>
              Reset
            </button>
          </div>

          {/* ── Speichern / Abbrechen ── */}
          <div style={{display:'flex',gap:8,marginTop:4}}>
            <button onClick={handleCancel}
              style={{flex:1,background:'transparent',color:C.muted,border:`1px solid ${C.border}`,
                borderRadius:8,padding:'9px 0',fontSize:13,fontWeight:500,cursor:'pointer',fontFamily:'inherit'}}>
              Abbrechen
            </button>
            <button onClick={handleSave}
              style={{flex:2,background:C.accent,color:C.bg,border:'none',
                borderRadius:8,padding:'9px 0',fontSize:13,fontWeight:600,cursor:'pointer',fontFamily:'inherit'}}>
              Speichern
            </button>
          </div>
        </div>
      )}

      {empty
        ? <div style={{ textAlign:'center', color:C.muted, fontSize:12, padding:'20px 0' }}>Keine Daten im Zeitraum</div>
        : children}
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// KORRELATIONS-ENGINE
//
// Algorithmus: Pearson-Korrelationskoeffizient (r)
//   r =  Σ[(xi − x̄)(yi − ȳ)]  /  √[Σ(xi−x̄)² · Σ(yi−ȳ)²]
//
//   r = +1.0  perfekte positive Korrelation
//   r = -1.0  perfekte negative Korrelation
//   r =  0.0  keine lineare Korrelation
//
// Signifikanz-Schwellen (konservativ, da n meist < 100):
//   |r| >= 0.5  → stark    (signifikant ab n ≥ 7)
//   |r| >= 0.3  → mittel   (signifikant ab n ≥ 10)
//   |r| >= 0.15 → schwach  (nur info, ab n ≥ 20)
//   n < 7       → zu wenig Daten, nicht zeigen
//
// Ziel-Variablen (Y): mood, energy, stress
// Prädiktor-Variablen (X): alle anderen messbaren Tageswerte
// ══════════════════════════════════════════════════════════════════════════════

// ── Faktor-Definitionen ───────────────────────────────────────────────────────
const CORR_FACTORS = {
  mood:         { label:'Stimmung',        unit:'/10',  color:'#A09080', group:'mental'  },
  energy:       { label:'Energie',          unit:'/10',  color:'#9A8462', group:'mental'  },
  stress:       { label:'Stress',           unit:'/10',  color:'#B87060', group:'mental'  },
  sleepHours:   { label:'Schlafdauer',      unit:'Std',  color:'#8A7E96', group:'schlaf'  },
  sleepQuality: { label:'Schlafqualität',   unit:'/5',   color:'#9A8EB0', group:'schlaf'  },
  sportMinutes: { label:'Sport',            unit:'min',  color:'#9A8462', group:'aktivität'},
  calories:     { label:'Kalorien',         unit:'kcal', color:'#C8B89A', group:'ernährung'},
  protein:      { label:'Eiweiß',           unit:'g',    color:'#9A8462', group:'ernährung'},
  carbs:        { label:'Kohlenhydrate',    unit:'g',    color:'#B4ACA0', group:'ernährung'},
  fat:          { label:'Fett',             unit:'g',    color:'#A09080', group:'ernährung'},
  water:        { label:'Wasser',           unit:vU,     color:'#B4ACA0', group:'ernährung'},
  steps:        { label:'Schritte',         unit:'',     color:'#7A9080', group:'aktivität'},
  heartRate:    { label:'Herzfrequenz',     unit:'bpm',  color:'#D07878', group:'vitalwerte'},
  weight:       { label:'Gewicht',          unit:wU,     color:'#C8B89A', group:'körper'  },
};

// Die Ziel-Variablen für Korrelationsberechnung
const CORR_TARGETS = ['mood','energy','stress'];

// ── Pearson-Korrelationskoeffizient ──────────────────────────────────────────
// Gibt r ∈ [-1, 1] zurück oder null bei zu wenig Daten / konstanten Werten
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 7) return null;
  // Mittelwerte
  const mx = xs.reduce((a,b)=>a+b,0) / n;
  const my = ys.reduce((a,b)=>a+b,0) / n;
  // Kovarianz und Varianzen
  let num=0, dx2=0, dy2=0;
  for (let i=0; i<n; i++) {
    const dx=xs[i]-mx, dy=ys[i]-my;
    num += dx*dy;
    dx2 += dx*dx;
    dy2 += dy*dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  if (denom === 0) return null; // konstante Variable → keine Aussage möglich
  return +(num / denom).toFixed(3);
}

// ── Tages-Matrix aufbauen ────────────────────────────────────────────────────
// Gibt Map<date, {mood, energy, stress, sleepHours, ...}> zurück
// Nur Tage wo der Zielwert (mood/energy/stress) vorhanden ist, sind relevant
function buildDailyMatrix(entries, ruhetage=[]) {
  const map = {}; // date → factor values

  const ensure = (date) => {
    if (!map[date]) map[date] = {};
    return map[date];
  };

  entries.forEach(e => {
    const d = e.data;
    const row = ensure(e.date);
    switch(e.type) {
      case 'stimmung':
        if (row.mood != null) break;   // Liste ist neueste-zuerst
        row.mood   = d.mood;
        row.energy = d.energy;
        row.stress = d.stress;
        // Am selben Tag vor 14 Uhr eingetragen → Sport/Schritte vom Vortag zählen
        if (e.createdAt && isoLocal(new Date(e.createdAt))===e.date && new Date(e.createdAt).getHours()<14) row.frueh = true;
        break;
      case 'schlaf':
        if (row.sleepHours != null) break;
        row.sleepHours   = d.hours;
        row.sleepQuality = d.quality;
        break;
      case 'sport':
        row.sportMinutes = (row.sportMinutes||0) + (d.duration||0);
        break;
      case 'ernaehrung':
        row.calories = (row.calories||0) + (d.calories||0);
        row.protein  = (row.protein||0)  + (d.protein||0);
        row.carbs    = (row.carbs||0)    + (d.carbs||0);
        row.fat      = (row.fat||0)      + (d.fat||0);
        row.water    = (row.water||0)    + (d.water||0);
        break;
      case 'schritte':
        row.steps = (row.steps||0) + (d.steps||0);
        break;
      case 'herz':
        // Durchschnitt über mehrere BPM-Messungen am gleichen Tag
        row._herzN = (row._herzN||0) + 1;
        row.heartRate = ((row.heartRate||0) * (row._herzN-1) + d.bpm) / row._herzN;
        break;
      case 'gewicht':
        if (row.weight == null) row.weight = d.weight;
        break;
    }
  });

  ruhetage.forEach(tag => { const row = ensure(tag); if (row.sportMinutes == null) row.sportMinutes = 0; });

  // Wer Sport überhaupt einträgt (mind. 3 Tage), bei dem ist ein abgeschlossener Tag mit anderen
  // Einträgen und ohne Sport ein Tag mit 0 min. Heute zählt nicht, der Tag ist noch offen.
  const heute = isoLocal(new Date());
  if (Object.values(map).filter(r => r.sportMinutes > 0).length >= 3) {
    Object.entries(map).forEach(([tag, row]) => { if (tag < heute && row.sportMinutes == null) row.sportMinutes = 0; });
  }

  return map;
}

const VORHER_FAKTOREN = ['sportMinutes','steps','calories','water']; // passieren erst im Lauf des Tages
const vortag = d => { const x=new Date(d+'T12:00:00'); x.setDate(x.getDate()-1); return isoLocal(x); };
const faktorWert = (matrix, d, factor) => {
  const v = (matrix[d].frueh && VORHER_FAKTOREN.includes(factor) ? matrix[vortag(d)] : matrix[d])?.[factor];
  return ERNAEHRUNG_MIN[factor] && !(v >= ERNAEHRUNG_MIN[factor]) ? null : v;
};

// ── Wochenbericht ────────────────────────────────────────────────────────────
// Nur Zahlen aus den eigenen Einträgen, alles auf dem Gerät. Ein Schnitt braucht 3 Tage.
const tageZurueck = (heute,n) => { const d=new Date(heute+'T12:00:00'); d.setDate(d.getDate()-n); return isoLocal(d); };
const komma = (v,n=1) => v.toLocaleString(LOC,{maximumFractionDigits:n});
const WOCHEN_WERTE = [
  // feld, Name, Einheit, gut wenn (1 höher, -1 tiefer), ab wann eine Änderung erwähnenswert ist
  ['sleepHours','Schlaf','Std',1,0.5], ['sleepQuality','Schlafqualität','/5',1,0.5], ['energy','Energie','/10',1,0.7],
  ['mood','Stimmung','/10',1,0.7], ['stress','Stress','/10',-1,0.7], ['sportMinutes','Sport','min',1,30], ['steps','Schritte','am Tag',1,1000],
];

function wochenbericht(matrix, heute) {
  const tage = (ab,anzahl) => [...Array(anzahl)].map((_,i)=>matrix[tageZurueck(heute,ab+i)]);
  const zeilen = WOCHEN_WERTE.map(([feld,name,einheit,richtung,schwelle]) => {
    // Schritte: der laufende Tag ist noch nicht fertig und zählt nicht mit
    const versatz = feld==='steps' ? 1 : 0;
    const wert = ab => {
      const woche = tage(ab+versatz,7), v = woche.map(r=>r?.[feld]).filter(x=>x!=null);
      if (feld==='sportMinutes') {   // Summe, sobald die Woche genug Einträge hat
        const summe = v.reduce((a,b)=>a+b,0);
        return { v: woche.filter(Boolean).length>=3 && v.length ? summe : null, n: v.filter(x=>x>0).length };
      }
      return { v: v.length>=3 ? v.reduce((a,b)=>a+b,0)/v.length : null, n: v.length };
    };
    const jetzt = wert(0), davor = wert(7);
    if (jetzt.v==null) return null;
    const runde = x => feld==='steps'||feld==='sportMinutes' ? Math.round(x) : Math.round(x*10)/10;
    const diff = davor.v==null ? null : runde(runde(jetzt.v)-runde(davor.v));
    return { feld, name, einheit, wert:runde(jetzt.v), n:jetzt.n, diff,
      gut: diff ? Math.sign(diff)===richtung : null, gewicht: diff==null ? 0 : Math.abs(diff)/schwelle };
  }).filter(Boolean);
  const groesste = zeilen.filter(z=>z.gewicht>=1).sort((a,b)=>b.gewicht-a.gewicht)[0] || null;

  // Gewicht: letzter Wert der Woche gegen letzten der Vorwoche
  const gw = ab => tage(ab,7).find(r=>r?.weight!=null)?.weight;
  const gewicht = gw(0)!=null ? { wert:wAnz(gw(0)), diff: gw(7)!=null ? Math.round((wAnz(gw(0))-wAnz(gw(7)))*10)/10 : null } : null;

  // Eine Beobachtung aus 4 Wochen: Nächte ab 7 Std gegen kürzere
  let schlaf = null;
  for (const [ziel,name] of [['energy','Energie'],['mood','Stimmung'],['stress','Stress']]) {
    const paare = tage(0,28).filter(r=>r?.sleepHours!=null && r[ziel]!=null);
    const lang = paare.filter(r=>r.sleepHours>=7), kurz = paare.filter(r=>r.sleepHours<7);
    if (lang.length<5 || kurz.length<5) continue;
    const schnitt = l => l.reduce((a,r)=>a+r[ziel],0)/l.length;
    const diff = Math.round((schnitt(lang)-schnitt(kurz))*10)/10;
    if (Math.abs(diff)>=1 && (!schlaf || Math.abs(diff)>Math.abs(schlaf.diff))) schlaf = { name, diff, lang:lang.length, kurz:kurz.length };
  }
  const eingetragen = tage(0,7).filter(Boolean).length;
  return { eingetragen, zeilen, groesste, gewicht, schlaf };
}

// ── Wochenbild zum Teilen ────────────────────────────────────────────────────
// Erzeugt ein PNG nur aus den gewählten Werten. Name, Datum der Einträge und Rohdaten kommen nicht darauf.
const TEILEN_GRUPPEN = [
  { id:'streak',   label:'Streak',                    an:true },
  { id:'schlaf',   label:'Schlaf',                    felder:['sleepHours','sleepQuality'], an:true },
  { id:'stimmung', label:'Stimmung, Energie, Stress', felder:['mood','energy','stress'],   an:true },
  { id:'sport',    label:'Sport',                     felder:['sportMinutes'],             an:true },
  { id:'schritte', label:'Schritte',                  felder:['steps'],                    an:true },
  { id:'gewicht',  label:'Gewicht',                   an:false },
];
const teilenVerfuegbar = (g,b,streak) => g.id==='streak' ? streak>0 : g.id==='gewicht' ? !!b.gewicht : b.zeilen.some(z=>g.felder.includes(z.feld));

async function zeichneKarte(b, streak, wahl, heute) {
  try { await Promise.all([document.fonts.load("48px 'DM Serif Display'"), document.fonts.load("32px 'DM Sans'")]); } catch {}
  const zeichen = d => d>0 ? '+'+komma(d) : d<0 ? '−'+komma(-d) : '±0';
  const wert = z => tr(`${komma(z.wert)}${z.einheit[0]==='/'?'':' '}${z.einheit}`);
  const zeilen = [];
  TEILEN_GRUPPEN.forEach(g=>{
    if (!wahl[g.id] || !g.felder) return;
    b.zeilen.filter(z=>g.felder.includes(z.feld)).forEach(z=>zeilen.push({ name:tr(z.name), text:wert(z), diff:z.diff, farbe:z.gut==null?C.hint:z.gut?C.success:C.danger }));
  });
  if (wahl.gewicht && b.gewicht) zeilen.push({ name:tr('Gewicht'), text:`${komma(b.gewicht.wert)} ${wU}`, diff:b.gewicht.diff, farbe:C.hint });
  const mitStreak = !!wahl.streak && streak>0;
  const W=1080, zeileH=104, kopf=340, streakH=mitStreak?210:0, fuss=170;
  const H = kopf + streakH + Math.max(zeilen.length,1)*zeileH + fuss;
  const cv = document.createElement('canvas'); cv.width=W; cv.height=H;
  const x = cv.getContext('2d');
  if (!x.roundRect) x.roundRect = function(px,py,w,h){ this.rect(px,py,w,h); };
  const serif = "'DM Serif Display',Georgia,serif", sans = "'DM Sans',Helvetica,Arial,sans-serif";
  x.fillStyle=C.bg; x.fillRect(0,0,W,H);
  x.fillStyle=C.card; x.beginPath(); x.roundRect(36,36,W-72,H-72,36); x.fill();
  x.strokeStyle=C.border; x.lineWidth=2; x.stroke();
  x.textBaseline='alphabetic';
  x.fillStyle=C.accent; x.font=`600 38px ${sans}`; x.textAlign='left'; x.fillText('Vohla',84,128);
  x.fillStyle=C.text; x.font=`84px ${serif}`; x.fillText(tr('Meine Woche'),84,236);
  const von = new Date(heute+'T12:00:00'); von.setDate(von.getDate()-6);
  x.fillStyle=C.muted; x.font=`32px ${sans}`; x.fillText(`${fmtD(isoLocal(von))} – ${fmtD(heute)}`,84,292);
  let y = kopf;
  if (mitStreak) {
    x.fillStyle=C.cardAlt; x.beginPath(); x.roundRect(84,y,W-168,160,28); x.fill();
    x.fillStyle=C.accent; x.font=`96px ${serif}`; x.fillText(String(streak),124,y+112);
    const w = x.measureText(String(streak)).width;
    x.fillStyle=C.text; x.font=`600 38px ${sans}`; x.fillText(tr(streak===1?'Tag Streak':'Tage Streak'),124+w+24,y+104);
    y += streakH;
  }
  if (!zeilen.length && !mitStreak) { x.fillStyle=C.muted; x.font=`34px ${sans}`; x.fillText(tr('Nichts ausgewählt'),84,y+70); }
  zeilen.forEach((z,i)=>{
    const t = y + i*zeileH;
    x.strokeStyle=C.border; x.lineWidth=2; x.beginPath(); x.moveTo(84,t); x.lineTo(W-84,t); x.stroke();
    x.textAlign='left'; x.fillStyle=C.muted; x.font=`36px ${sans}`; x.fillText(z.name,84,t+66);
    x.textAlign='right'; x.fillStyle=C.text; x.font=`600 42px ${sans}`; x.fillText(z.text,W-84-190,t+68);
    if (z.diff!=null) { x.fillStyle=z.farbe; x.font=`34px ${sans}`; x.fillText(zeichen(z.diff),W-84,t+66); }
  });
  x.textAlign='left'; x.fillStyle=C.hint; x.font=`28px ${sans}`;
  x.fillText(tr('Mein Verlauf bleibt auf meinem Gerät.'),84,H-96);
  return cv;
}

async function bildTeilen(blob, name) {
  const fs = nativ('Filesystem'), sh = nativ('Share');
  if (fs && sh) {
    const data = await new Promise((ok,fehler)=>{ const r=new FileReader(); r.onload=()=>ok(String(r.result).split(',')[1]); r.onerror=fehler; r.readAsDataURL(blob); });
    const { uri } = await fs.writeFile({ path:name, data, directory:'CACHE' });
    await sh.share({ files:[uri] });
    return 'geteilt';
  }
  const datei = new File([blob], name, { type:'image/png' });
  if (navigator.canShare?.({ files:[datei] })) {
    try { await navigator.share({ files:[datei] }); return 'geteilt'; }
    catch (e) { if (e?.name==='AbortError') return 'abgebrochen'; }
  }
  const a = document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  return 'geladen';
}

function TeilenBild({ b, streak, heute, onClose }) {
  const [wahl,setWahl] = useState(()=>Object.fromEntries(TEILEN_GRUPPEN.map(g=>[g.id,g.an])));
  const [vorschau,setVorschau] = useState(null);
  const [meldung,setMeldung] = useState('');
  useEffect(()=>{
    let weg=false;
    zeichneKarte(b,streak,wahl,heute).then(cv=>{ if(!weg) setVorschau(cv.toDataURL('image/png')); }).catch(()=>{});
    return ()=>{ weg=true; };
  },[wahl]);
  const teilen = async () => {
    setMeldung('');
    try {
      const cv = await zeichneKarte(b,streak,wahl,heute);
      const blob = await new Promise(ok=>cv.toBlob(ok,'image/png'));
      const r = await bildTeilen(blob, `Vohla-Woche-${heute}.png`);
      if (r==='geladen') setMeldung('Bild wurde gespeichert.');
    } catch (e) { if (!/cancel|abort/i.test(e?.message||e?.name||'')) setMeldung('Teilen hat nicht geklappt.'); }
  };
  return (
    <div role="dialog" aria-label="Als Bild teilen" style={{position:'fixed',inset:0,zIndex:1000,background:C.bg,overflowY:'auto',
      padding:'calc(16px + env(safe-area-inset-top,0px)) 20px calc(32px + env(safe-area-inset-bottom,0px))'}}>
      <div style={{maxWidth:480,margin:'0 auto'}}>
        <button style={ST.outbtn(C.accent)} onClick={onClose}>Schließen</button>
        <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:22,color:C.text,margin:'18px 0 4px'}}>Als Bild teilen</div>
        <div style={{fontSize:13,color:C.muted,lineHeight:1.6,marginBottom:12}}>Wähle, was auf dem Bild stehen soll. Dein Name und deine Einträge stehen nicht darauf.</div>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:14}}>
          {TEILEN_GRUPPEN.filter(g=>teilenVerfuegbar(g,b,streak)).map(g=>{
            const an = !!wahl[g.id];
            return <button key={g.id} aria-pressed={an} onClick={()=>setWahl(w=>({...w,[g.id]:!w[g.id]}))}
              style={{padding:'8px 14px',borderRadius:20,border:`1px solid ${an?C.accent:C.border}`,background:an?C.accent+'22':'transparent',color:an?C.accent:C.muted,fontSize:13,fontWeight:an?700:500,cursor:'pointer',fontFamily:'inherit'}}>{an?'✓ ':''}{g.label}</button>;
          })}
        </div>
        {vorschau && <img src={vorschau} alt="Vorschau" style={{width:'100%',borderRadius:12,border:`1px solid ${C.border}`,display:'block',marginBottom:14}}/>}
        <button style={{...ST.btn(C.accent),width:'100%'}} onClick={teilen}>Teilen</button>
        {meldung && <div role="status" style={{fontSize:13,color:C.muted,marginTop:10}}>{meldung}</div>}
      </div>
    </div>
  );
}

function Wochenbericht({ matrix, heute, streak=0 }) {
  const b = wochenbericht(matrix, heute);
  const [teilenOffen,setTeilenOffen] = useState(false);
  const zeichen = d => d>0 ? '+'+komma(d) : d<0 ? '−'+komma(-d) : '±0';
  const zeile = (name, text, diff, farbe) => <div key={name} style={{display:'flex',alignItems:'baseline',gap:8,padding:'7px 0',borderTop:`1px solid ${C.border}`}}>
    <span style={{flex:1,fontSize:13,color:C.muted}}>{name}</span>
    <span style={{fontSize:14,color:C.text,fontWeight:600}}>{text}</span>
    <span style={{width:64,textAlign:'right',fontSize:12,color:farbe}}>{diff==null?'':zeichen(diff)}</span>
  </div>;
  return <div style={ST.card}>
    <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:18,color:C.text}}>Dein Wochenbericht</div>
    <div style={{fontSize:12,color:C.hint,marginBottom:10}}>Letzte 7 Tage, rechts der Unterschied zur Woche davor · an {b.eingetragen} von 7 Tagen eingetragen</div>
    {!b.zeilen.length && <div style={{fontSize:13,color:C.muted,lineHeight:1.6}}>Noch zu wenig für einen Bericht. Ab 3 Tagen mit Einträgen erscheint er hier.</div>}
    {b.groesste && <div style={{fontSize:13,color:C.text,lineHeight:1.6,marginBottom:10}}>
      Größte Veränderung: <strong>{b.groesste.name}</strong> {komma(Math.abs(b.groesste.diff))} {b.groesste.einheit==='/10'||b.groesste.einheit==='/5'?(Math.abs(b.groesste.diff)===1?'Punkt':'Punkte'):b.groesste.einheit} {b.groesste.diff>0?'mehr':'weniger'} als in der Woche davor.
    </div>}
    {b.zeilen.map(z=>zeile(z.name, `${komma(z.wert)}${z.einheit[0]==='/'?'':' '}${z.einheit}`, z.diff, z.gut==null?C.hint:z.gut?C.success:C.danger))}
    {b.gewicht && zeile('Gewicht', `${komma(b.gewicht.wert)} ${wU}`, b.gewicht.diff, C.hint)}
    {b.schlaf && <div style={{marginTop:10,padding:'10px 12px',borderRadius:8,background:C.cardAlt,fontSize:13,color:C.text,lineHeight:1.6}}>
      Nach mindestens 7 Std Schlaf war dein Wert für {LANG==='en'?tr(b.schlaf.name).toLowerCase():b.schlaf.name} im Schnitt {komma(Math.abs(b.schlaf.diff))} {komma(Math.abs(b.schlaf.diff))==='1'?'Punkt':'Punkte'} {b.schlaf.diff>0?'höher':'niedriger'} als nach kürzeren Nächten.
      <div style={{fontSize:11,color:C.hint,marginTop:4}}>{b.schlaf.lang} gegen {b.schlaf.kurz} Tage aus den letzten 4 Wochen. Eine Beobachtung, kein Beweis, sie kann auch Zufall sein.</div>
    </div>}
    {(b.zeilen.length>0 || streak>0) && <button style={{...ST.outbtn(C.accent),marginTop:12}} onClick={()=>setTeilenOffen(true)}>Als Bild teilen</button>}
    {teilenOffen && <TeilenBild b={b} streak={streak} heute={heute} onClose={()=>setTeilenOffen(false)}/>}
  </div>;
}

// ── Alle Korrelationen berechnen ─────────────────────────────────────────────
// Schlaf, Sport, Schritte, Essen und Trinken. Angezeigt wird ein Zusammenhang erst, wenn er
// auch nach Korrektur für die Zahl der Vergleiche kaum durch Zufall entsteht.
const CORR_FACTOR_KEYS = ['sleepHours','sleepQuality','sportMinutes','steps','calories','water'];
// Ernährung zählt nur an Tagen, die vollständig genug eingetragen wirken (sonst täuscht ein halber Tag)
const ERNAEHRUNG_MIN = { calories:800, water:500 };
const CORR_MIN_DAYS  = 14;   // gemeinsame Tage je Vergleich
const CORR_MIN_GROUP = 4;    // Tage je Vergleichsgruppe
const CORR_ALPHA     = 0.05; // Fehlalarm-Risiko über ALLE Vergleiche zusammen

// Regularisierte unvollständige Betafunktion (für den p-Wert)
function lnGamma(x) {
  const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,0.001208650973866179,-0.000005395239384953];
  let y=x, t=x+5.5; t-=(x+0.5)*Math.log(t);
  let ser=1.000000000190015;
  for (let j=0;j<6;j++) ser+=c[j]/++y;
  return -t+Math.log(2.5066282746310005*ser/x);
}
function betaCF(a,b,x) {
  const tiny=1e-30, fix=v=>Math.abs(v)<tiny?tiny:v;
  let c=1, d=1/fix(1-(a+b)*x/(a+1)), h=d;
  for (let m=1;m<=200;m++) {
    let aa=m*(b-m)*x/((a-1+2*m)*(a+2*m));
    d=1/fix(1+aa*d); c=fix(1+aa/c); h*=d*c;
    aa=-(a+m)*(a+b+m)*x/((a+2*m)*(a+1+2*m));
    d=1/fix(1+aa*d); c=fix(1+aa/c);
    const del=d*c; h*=del;
    if (Math.abs(del-1)<1e-10) break;
  }
  return h;
}
function betaInc(a,b,x) {
  if (x<=0) return 0;
  if (x>=1) return 1;
  const f=Math.exp(lnGamma(a+b)-lnGamma(a)-lnGamma(b)+a*Math.log(x)+b*Math.log(1-x));
  return x<(a+1)/(a+b+2) ? f*betaCF(a,b,x)/a : 1-f*betaCF(b,a,1-x)/b;
}

// Aufeinanderfolgende Tage ähneln sich oft. Dann zählen sie weniger.
function lag1(v) {
  const m=v.reduce((a,b)=>a+b,0)/v.length;
  let num=0, den=0;
  for (let i=0;i<v.length;i++) {
    den+=(v[i]-m)**2;
    if (i) num+=(v[i]-m)*(v[i-1]-m);
  }
  return den ? num/den : 0;
}
function pValue(r, xs, ys) {
  const n=xs.length, k=lag1(xs)*lag1(ys);
  const nEff=Math.max(3, Math.min(n, n*(1-k)/(1+k)));
  return betaInc((nEff-2)/2, 0.5, Math.max(0, 1-r*r));
}

// Teilt die Tage am Median in zwei Gruppen
function splitByFactor(pairs) {
  const s=[...pairs].sort((a,b)=>a.x-b.x), mid=Math.floor(s.length/2);
  const median=s.length%2===0 ? (s[mid-1].x+s[mid].x)/2 : s[mid].x;
  let low=s.filter(p=>p.x<=median), high=s.filter(p=>p.x>median), strictHigh=true;
  if (high.length<CORR_MIN_GROUP) {
    low=s.filter(p=>p.x<median); high=s.filter(p=>p.x>=median); strictHigh=false;
  }
  return { median, low, high, strictHigh };
}

function computeAllCorrelations(matrix) {
  const dates = Object.keys(matrix).sort();
  const tests = [];

  CORR_TARGETS.forEach(target => {
    CORR_FACTOR_KEYS.forEach(factor => {
      // Nur Tage nehmen wo BEIDE Werte vorhanden sind
      const pairs = dates
        .filter(d => matrix[d][target] != null && faktorWert(matrix,d,factor) != null)
        .map(d => ({ x: faktorWert(matrix,d,factor), y: matrix[d][target], date: d }));
      if (pairs.length < CORR_MIN_DAYS) return;

      const { low, high } = splitByFactor(pairs);
      if (low.length < CORR_MIN_GROUP || high.length < CORR_MIN_GROUP) return;

      const xs = pairs.map(p=>p.x), ys = pairs.map(p=>p.y);
      const r = pearson(xs, ys);
      if (r === null) return;
      tests.push({ target, factor, r, n: pairs.length, pairs, p: pValue(r, xs, ys) });
    });
  });

  return tests
    .filter(t => t.p <= CORR_ALPHA / tests.length)
    .sort((a,b) => Math.abs(b.r) - Math.abs(a.r));
}

// ── Insight-Text generieren ───────────────────────────────────────────────────
const fmtDE = (v, d=1) => v.toLocaleString(LOC, { maximumFractionDigits: d });

function generateInsightText(corr) {
  const { target, factor, r, pairs } = corr;
  const { median, low, high, strictHigh } = splitByFactor(pairs);
  if (!low.length || !high.length) return null;

  const avg = g => fmtDE(g.reduce((s,p)=>s+p.y,0) / g.length);
  const up = r > 0;
  const med = fmtDE(factor==='water' ? vAnz(median) : median, ['steps','sportMinutes','calories','water'].includes(factor) ? 0 : 1);
  const over  = strictHigh ? 'mehr als' : 'mindestens';
  const under = strictHigh ? 'höchstens' : 'weniger als';

  const F = {
    sleepHours:   { head:'Längerer Schlaf',  hi:`${over} ${med} Std Schlaf`,  lo:`${under} ${med} Std Schlaf` },
    sleepQuality: { head:'Besserer Schlaf',  hi:`Schlafqualität ${strictHigh?'über':'ab'} ${med}/5`, lo:`Schlafqualität ${strictHigh?'bis':'unter'} ${med}/5` },
    sportMinutes: { head:'Längerer Sport',   hi:`${over} ${med} min Sport`,   lo:`${under} ${med} min Sport` },
    steps:        { head:'Mehr Schritte',    hi:`${over} ${med} Schritten`,   lo:`${under} ${med} Schritten` },
    calories:     { head:'Mehr gegessen',    hi:`${over} ${med} kcal gegessen`, lo:`${under} ${med} kcal gegessen` },
    water:        { head:'Mehr getrunken',   hi:`${over} ${med} ${vU} getrunken`,  lo:`${under} ${med} ${vU} getrunken` },
  }[factor];
  const T = {
    mood:   up ? 'besserer Stimmung' : 'schlechterer Stimmung',
    energy: up ? 'mehr Energie'      : 'weniger Energie',
    stress: up ? 'mehr Stress'       : 'weniger Stress',
  }[target];
  const tLabel = CORR_FACTORS[target].label;

  return {
    headline: `${F.head} fällt mit ${T} zusammen`,
    body: `An Tagen mit ${F.hi} liegt ${tLabel} im Schnitt bei ${avg(high)}/10, an Tagen mit ${F.lo} bei ${avg(low)}/10.`,
  };
}

// ── r-Wert Hilfsfunktionen ────────────────────────────────────────────────────
function rStrength(r) {
  const a = Math.abs(r);
  if (a >= 0.6) return 'stark';
  if (a >= 0.4) return 'mittel';
  if (a >= 0.2) return 'schwach';
  return 'sehr schwach';
}

function rColorScale(r) {
  const a = Math.abs(r);
  if (r > 0) {
    if (a >= 0.5) return '#7A9A7A';  // strong positive → green
    if (a >= 0.3) return '#9AB890';  // medium positive
    return '#B4C8B4';                 // weak positive
  } else {
    if (a >= 0.5) return '#B87060';  // strong negative → red
    if (a >= 0.3) return '#C8907A';  // medium negative
    return '#C8B0A8';                 // weak negative
  }
}

// ── Scatter Chart Komponente (Chart.js scatter type) ─────────────────────────
function ScatterChart({ pairs, targetLabel, factorLabel, factorUnit, r }) {
  const ref  = useRef(null);
  const inst = useRef(null);
  const col  = r >= 0 ? '#7A9A7A' : '#B87060';

  useEffect(() => {
    if (!ref.current) return;
    if (inst.current) { inst.current.destroy(); inst.current = null; }

    // Regressionsgerade berechnen (lineare Regression y = a + bx)
    const n = pairs.length;
    const mx = pairs.reduce((s,p)=>s+p.x,0)/n;
    const my = pairs.reduce((s,p)=>s+p.y,0)/n;
    let num=0, denom=0;
    pairs.forEach(p=>{ num+=(p.x-mx)*(p.y-my); denom+=(p.x-mx)**2; });
    const slope = denom ? num/denom : 0;
    const intercept = my - slope*mx;
    const xMin = Math.min(...pairs.map(p=>p.x));
    const xMax = Math.max(...pairs.map(p=>p.x));
    const regLine = [{x:xMin, y:slope*xMin+intercept},{x:xMax, y:slope*xMax+intercept}];

    inst.current = new Chart(ref.current, {
      type: 'scatter',
      data: {
        datasets: [
          {
            label: `${tr(factorLabel)} vs ${tr(targetLabel)}`,
            data: pairs.map(p=>({x:p.x, y:p.y})),
            backgroundColor: col+'99',
            borderColor: col,
            borderWidth: 1,
            pointRadius: 5,
            pointHoverRadius: 7,
          },
          {
            label: tr('Regressionsgerade'),
            data: regLine,
            type: 'line',
            borderColor: col+'AA',
            borderWidth: 1.5,
            borderDash: [5,4],
            pointRadius: 0,
            fill: false,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 200 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: C.cardAlt,
            borderColor: C.border,
            borderWidth: 1,
            titleColor: C.muted,
            bodyColor: C.text,
            callbacks: {
              label: ctx => `${factorLabel}: ${ctx.raw.x}${factorUnit?' '+factorUnit:''}, ${targetLabel}: ${ctx.raw.y}/10`
            }
          }
        },
        scales: {
          x: {
            title: { display:true, text:factorLabel+(factorUnit?' ('+factorUnit+')':''), color:C.muted, font:{size:10} },
            grid: { color:C.border+'66', drawTicks:false },
            ticks: { color:C.muted, font:{size:10} },
            border: { display:false },
          },
          y: {
            title: { display:true, text:targetLabel+' (1–10)', color:C.muted, font:{size:10} },
            grid: { color:C.border+'66', drawTicks:false },
            ticks: { color:C.muted, font:{size:10} },
            border: { display:false },
            min: 1, max: 10,
          }
        }
      }
    });
    return () => { inst.current?.destroy(); inst.current = null; };
  }, [pairs, r]);

  return (
    <div style={{position:'relative', width:'100%', height:'220px'}}>
      <canvas ref={ref} style={{position:'absolute',top:0,left:0,width:'100%',height:'100%'}}/>
    </div>
  );
}

// ── Korrelationsmatrix (Heatmap) ──────────────────────────────────────────────
function CorrelationMatrix({ correlations }) {
  const targets  = CORR_TARGETS;
  const factors  = [...new Set(correlations.map(c=>c.factor))].slice(0,8);
  if (!factors.length) return null;

  // Lookup r für (target, factor)
  const rMap = {};
  correlations.forEach(c=>{ rMap[`${c.target}|${c.factor}`] = c.r; });

  return (
    <div style={{overflowX:'auto',WebkitOverflowScrolling:'touch',marginBottom:2}}>
      <table style={{borderCollapse:'collapse',minWidth:'100%',fontSize:10}}>
        <thead>
          <tr>
            <th style={{width:80,textAlign:'right',paddingRight:6,color:C.hint,fontWeight:400}}></th>
            {targets.map(t=>(
              <th key={t} style={{padding:'0 4px 6px',textAlign:'center',
                color:CORR_FACTORS[t].color,fontWeight:600,fontSize:10,
                letterSpacing:0.4,textTransform:'uppercase',whiteSpace:'nowrap'}}>
                {CORR_FACTORS[t].label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {factors.map(f=>(
            <tr key={f}>
              <td style={{textAlign:'right',paddingRight:8,paddingBottom:3,
                color:C.muted,fontSize:10,fontWeight:500,whiteSpace:'nowrap'}}>
                {CORR_FACTORS[f]?.label}
              </td>
              {targets.map(t=>{
                const r = rMap[`${t}|${f}`];
                const bg = r!=null ? rColorScale(r) : C.border;
                const txt = r!=null ? (r>0?'+':'')+r.toFixed(2) : '–';
                return (
                  <td key={t} style={{padding:'3px 4px',textAlign:'center'}}>
                    <div style={{
                      width:44,height:28,borderRadius:6,
                      background: r!=null ? bg+'30' : C.faint+'18',
                      border:`1px solid ${r!=null ? bg+'60' : C.faint+'30'}`,
                      display:'flex',alignItems:'center',justifyContent:'center',
                      fontSize:10,fontWeight:r!=null?600:400,
                      color: r!=null ? bg : C.hint,
                      margin:'0 auto',
                    }}>
                      {txt}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TIPP-SYSTEM — Modulares Verhaltens-Coaching
//
// Architektur:
//   TIPS_DB        — zentrales Tipp-Verzeichnis (leicht erweiterbar)
//   useTip(cat,d)  — Hook: Tages-Tipp nach Kategorie (rotiert ohne Wiederholung)
//   TipBanner      — kollabierbare Inline-Tipp-Leiste (in Formularen)
//   TipTooltip     — (?) Icon-Tooltip für Feldebene
//   DailyTipCard   — Dashboard-Karte (täglich wechselnd)
//
// Tipp-Format:
//   id         — eindeutig, persistent für Dismiss-Tracking
//   category   — Metrik-Schlüssel oder 'general'
//   icon       — Emoji
//   title      — kurze Überschrift (≤ 8 Wörter)
//   body       — Erklärung (1–2 Sätze)
//   priority   — 1=hoch (erscheint zuerst), 2=mittel, 3=info
//   condition? — optionale Funktion (entries, settings) → bool
//                nur anzeigen wenn Bedingung erfüllt
// ══════════════════════════════════════════════════════════════════════════════

const WHO_PA = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/';
const hatTyp = (entries, t) => entries.some(e => e.type === t);

const TIPS_DB = [
  // ── Gewicht ──
  { id:'gew_01', category:'gewicht', priority:1, icon:'⏰',
    title:'Gleicher Zeitpunkt, vergleichbare Werte',
    body:'Wiege dich immer zur gleichen Zeit, zum Beispiel morgens vor dem Frühstück. So lassen sich deine Werte besser vergleichen.' },
  { id:'gew_02', category:'gewicht', priority:2, icon:'📉',
    title:'Tägliche Schwankungen sind normal',
    body:'Das Gewicht schwankt von Tag zu Tag, etwa durch Wasser und Verdauung. Schau eher auf den Trend als auf einen einzelnen Wert.' },
  { id:'gew_03', category:'gewicht', priority:2, icon:'👕',
    title:'Gleiche Kleidung',
    body:'Wiege dich möglichst immer in ähnlicher Kleidung oder ohne. Sonst verfälscht sie den Vergleich.' },
  { id:'gew_04', category:'gewicht', priority:3, icon:'🦴',
    title:'BMI ist ein grober Richtwert',
    body:'Der BMI berücksichtigt weder Muskelmasse noch Körperzusammensetzung.' },
  { id:'gew_05', category:'gewicht', priority:2, icon:'📆',
    title:'Wochenmittel vergleichen',
    body:'Vergleiche lieber den Durchschnitt einer Woche mit dem der Vorwoche als einzelne Tage.' },

  // ── Sport ──
  { id:'sp_01', category:'sport', priority:1, icon:'🏋️',
    title:'Kraft zählt auch',
    body:'Die WHO empfiehlt Erwachsenen zusätzlich Krafttraining an mindestens 2 Tagen pro Woche, bei dem alle großen Muskelgruppen beansprucht werden.', src:WHO_PA },
  { id:'sp_02', category:'sport', priority:2, icon:'👟',
    title:'Jede Bewegung zählt',
    body:'Die WHO-Leitlinien von 2020 stehen unter dem Motto Jede Bewegung zählt. Auch wenig ist besser als nichts.', src:'https://www.who.int/news/item/25-11-2020-every-move-counts-towards-better-health-says-who' },
  { id:'sp_03', category:'sport', priority:2, icon:'🛋️',
    title:'Ruhetage machen Vergleiche möglich',
    body:'Sobald du regelmäßig Sport einträgst, zählen Tage ohne Sport als Ruhetage. So kann Vohla Trainings- und Ruhetage vergleichen.',
    condition:(entries)=>hatTyp(entries,'sport') },
  { id:'sp_04', category:'sport', priority:2, icon:'🎚️',
    title:'Intensität ehrlich einschätzen',
    body:'Trag die Intensität so ein, wie sie sich anfühlt und immer nach dem gleichen Maßstab. Nur dann sind die Zusammenhänge aussagekräftig.' },
  { id:'sp_05', category:'sport', priority:3, icon:'📝',
    title:'Notiz hilft im Rückblick',
    body:'Ein Stichwort wie müde oder neue Strecke hilft dir später, auffällige Tage einzuordnen.' },

  // ── Stimmung ──
  { id:'st_01', category:'stimmung', priority:1, icon:'🕑',
    title:'Immer zu ähnlicher Zeit eintragen',
    body:'Trag Stimmung, Energie und Stress möglichst zur gleichen Tageszeit ein. Dann sind die Tage besser vergleichbar.' },
  { id:'st_02', category:'stimmung', priority:2, icon:'🌅',
    title:'Eintrag vor 14 Uhr',
    body:'Trägst du deine Stimmung vor 14 Uhr ein, vergleicht Vohla sie mit Sport, Schritten, Essen und Trinken vom Vortag. Am Tag selbst sind die ja noch nicht fertig.' },
  { id:'st_03', category:'stimmung', priority:2, icon:'🎚️',
    title:'Alle Regler bewusst setzen',
    body:'Stell alle drei Regler bewusst ein, auch wenn der Wert in der Mitte liegt. So bleiben die Daten ehrlich.' },
  { id:'st_04', category:'stimmung', priority:3, icon:'🧩',
    title:'Zusammenhänge brauchen Zeit',
    body:'Wie deine Stimmung mit deinen Gewohnheiten zusammenhängt, zeigt sich erst nach einigen Wochen, nicht nach ein paar Tagen.' },
  { id:'st_05', category:'stimmung', priority:3, icon:'🙂',
    title:'Es gibt kein Richtig oder Falsch',
    body:'Trag ein, wie es dir gerade geht, nicht wie es sein sollte. Nur dann bringen dir die Auswertungen etwas.' },

  // ── Schlaf ──
  { id:'sl_01', category:'schlaf', priority:1, icon:'🌙',
    title:'Feste Schlafzeiten ausprobieren',
    body:'Geh ein paar Wochen lang zu ähnlichen Zeiten schlafen und schau im Verlauf, ob sich deine Werte ändern.' },
  { id:'sl_02', category:'schlaf', priority:1, icon:'😴',
    title:'7 Stunden oder mehr',
    body:'Zwei große Schlaffachgesellschaften aus den USA empfehlen Erwachsenen, regelmäßig mindestens 7 Stunden pro Nacht zu schlafen. Der Bedarf ist individuell verschieden.', src:'https://www.aasm.org/resources/pdf/adultsleepdurationconsensus.pdf' },
  { id:'sl_03', category:'schlaf', priority:2, icon:'☕',
    title:'Koffein am späten Nachmittag',
    body:'In einer kleinen Studie mit 12 Personen verkürzte Koffein (400 mg, etwa 2 bis 3 Tassen Kaffee) 6 Stunden vor dem Zubettgehen die gemessene Schlafzeit um mehr als eine Stunde. Die meisten merkten es nicht.', src:'https://pmc.ncbi.nlm.nih.gov/articles/PMC3805807' },
  { id:'sl_04', category:'schlaf', priority:2, icon:'🛏️',
    title:'Tatsächliche Schlafzeit eintragen',
    body:'Trag die Zeit ein, die du wirklich geschlafen hast, nicht die Zeit im Bett.' },
  { id:'sl_05', category:'schlaf', priority:3, icon:'🌤️',
    title:'Qualität direkt morgens bewerten',
    body:'Bewerte die Schlafqualität gleich nach dem Aufwachen, solange du dich noch gut erinnerst.' },

  // ── Schritte ──
  { id:'sc_01', category:'schritte', priority:1, icon:'📱',
    title:'Immer dasselbe Gerät nutzen',
    body:'Zähl die Schritte immer mit demselben Gerät, also Handy oder Uhr. Verschiedene Geräte zählen unterschiedlich.' },
  { id:'sc_02', category:'schritte', priority:2, icon:'📈',
    title:'Eigenen Schnitt als Maßstab',
    body:'Orientiere dich am Durchschnitt deiner letzten Wochen und steigere ihn langsam, statt einer festen Zahl hinterherzulaufen.' },
  { id:'sc_03', category:'schritte', priority:3, icon:'🪜',
    title:'Alltagsbewegung zählt',
    body:'Wege, Treppen und Spaziergänge summieren sich, gerade an Tagen ohne Training.' },

  // ── Herz ──
  { id:'herz_01', category:'herz', priority:1, icon:'🛌',
    title:'Ruhepuls morgens messen',
    body:'Miss direkt nach dem Aufwachen, bevor du aufstehst. So sind die Werte besser vergleichbar.' },
  { id:'herz_02', category:'herz', priority:1, icon:'🧍',
    title:'Immer in gleicher Haltung messen',
    body:'Miss immer im Liegen oder immer im Sitzen. Stehen und Bewegung verändern den Puls und verfälschen den Vergleich.' },
  { id:'herz_03', category:'herz', priority:2, icon:'🏷️',
    title:'Kontext ehrlich wählen',
    body:'Wähle Ruhe oder Aufwachen nur, wenn du wirklich entspannt warst. Nur diese beiden Werte werden eingestuft.' },
  { id:'herz_04', category:'herz', priority:2, icon:'☕',
    title:'Nicht direkt nach Kaffee oder Sport',
    body:'Warte nach Koffein, Sport oder Aufregung etwas ab. Sonst misst du keinen Ruhepuls.' },
  { id:'herz_05', category:'herz', priority:3, icon:'📊',
    title:'Einzelne Ausreißer sind normal',
    body:'Stress, Krankheit oder wenig Schlaf können den Puls erhöhen. Wichtig ist der Verlauf. Bei anhaltend auffälligen Werten oder Beschwerden lass es ärztlich abklären.' },

  // ── Blutdruck ──
  { id:'bp_01', category:'blutdruck', priority:1, icon:'🪑',
    title:'Vor der Messung zur Ruhe kommen',
    body:'Sitz etwa 5 Minuten ruhig, bevor du misst.' },
  { id:'bp_02', category:'blutdruck', priority:1, icon:'💪',
    title:'Arm auf Herzhöhe',
    body:'Leg den Arm auf eine Unterlage, sodass die Manschette etwa auf Herzhöhe ist.' },
  { id:'bp_03', category:'blutdruck', priority:2, icon:'📅',
    title:'Mehrfach messen',
    body:'Miss zwei- bis dreimal mit kurzem Abstand und trag den Durchschnitt ein.' },
  { id:'bp_04', category:'blutdruck', priority:2, icon:'🚬',
    title:'Vorher kein Kaffee, Sport oder Rauchen',
    body:'Miss frühestens etwa 30 Minuten nach Kaffee, Sport oder Rauchen. Sonst fallen die Werte höher aus.' },
  { id:'bp_05', category:'blutdruck', priority:2, icon:'🦵',
    title:'Aufrecht sitzen, Beine nicht überschlagen',
    body:'Füße auf den Boden, Rücken angelehnt, und sprich während der Messung nicht.' },
  { id:'bp_06', category:'blutdruck', priority:3, icon:'🩺',
    title:'Ein Einzelwert ist keine Diagnose',
    body:'Einzelne hohe Werte kommen vor. Bei dauerhaft erhöhten Werten oder Beschwerden lass es ärztlich abklären.' },

  // ── Ernährung ──
  { id:'er_01', category:'ernaehrung', priority:1, icon:'💧',
    title:'Richtwert fürs Trinken',
    body:'Die Deutsche Gesellschaft für Ernährung nennt für Erwachsene rund 1,5 Liter Flüssigkeit pro Tag als Richtwert. Bei Hitze oder Sport braucht man mehr.', src:'https://www.verbraucherzentrale.de/node/24202' },
  { id:'er_02', category:'ernaehrung', priority:1, icon:'🧮',
    title:'Unvollständige Tage zählen nicht',
    body:`Tage mit unter 800 kcal oder unter ${IMP?'17 fl oz':'500 ml'} Wasser gelten als unvollständig und fließen nicht in die Insights ein. Trag also lieber alles ein oder gar nichts.` },
  { id:'er_03', category:'ernaehrung', priority:2, icon:'🥤',
    title:'Getränke mitzählen',
    body:'Auch Säfte, Latte oder Alkohol liefern Kalorien. Trag sie ein, sonst fehlt dir ein Teil.' },
  { id:'er_04', category:'ernaehrung', priority:2, icon:'⚖️',
    title:'Portionen immer gleich schätzen',
    body:'Wiegen ist am genauesten. Wenn du schätzt, schätze immer auf die gleiche Art, dann bleiben die Werte vergleichbar.' },
  { id:'er_05', category:'ernaehrung', priority:3, icon:'🍲',
    title:'Rezepte speichern',
    body:'Gerichte, die du oft kochst, kannst du als Rezept speichern.' },

  // ── Körpermaße ──
  { id:'km_01', category:'koerpermass', priority:1, icon:'📏',
    title:'Immer an derselben Stelle messen',
    body:'Miss Taille und Hüfte immer an derselben Stelle, am besten morgens und ohne enge Kleidung.' },
  { id:'km_02', category:'koerpermass', priority:2, icon:'📐',
    title:'Taille auf halber Strecke',
    body:'Die Taille misst man auf halber Strecke zwischen der untersten Rippe und dem Beckenkamm, nach dem normalen Ausatmen.' },
  { id:'km_03', category:'koerpermass', priority:3, icon:'🗓️',
    title:'Selten messen reicht',
    body:'Alle zwei bis vier Wochen reicht. Körpermaße ändern sich langsam.' },

  // ── Allgemein ──
  { id:'gen_02', category:'general', priority:1, icon:'🔁',
    title:'Dranbleiben statt perfekt sein',
    body:'Eine verpasste Woche macht deine bisherigen Einträge nicht wertlos. Mach einfach weiter.' },
  { id:'gen_04', category:'general', priority:2, icon:'🚶',
    title:'WHO-Empfehlung zur Bewegung',
    body:'Die WHO empfiehlt Erwachsenen 150 bis 300 Minuten moderate Ausdaueraktivität pro Woche oder entsprechend intensivere.', src:'https://www.who.int/europe/publications/i/item/9789240014886' },
  { id:'gen_06', category:'general', priority:3, icon:'📊',
    title:'Trends statt Einzelwerte',
    body:'Ein einzelner Tag sagt wenig. Aussagekräftiger ist der Verlauf über Wochen.' },
  { id:'gen_07', category:'general', priority:2, icon:'💾',
    title:'Sichere deine Daten',
    body:'Deine Einträge liegen nur auf diesem Gerät. Mach ab und zu ein Backup unter Daten.',
    condition:(entries)=>entries.length>=7 },
  { id:'gen_08', category:'general', priority:2, icon:'🔍',
    title:'Zusammenhang heißt nicht Ursache',
    body:'Wenn Vohla einen Zusammenhang zeigt, verursacht das eine nicht zwingend das andere. Sieh es als Hinweis zum Ausprobieren.' },
  { id:'gen_09', category:'general', priority:3, icon:'📅',
    title:'Mehr Tage, verlässlichere Insights',
    body:'Je mehr Tage du einträgst, desto verlässlicher werden die Zusammenhänge in den Insights.' },
  { id:'gen_10', category:'general', priority:3, icon:'⚡',
    title:'Lieber kurz als gar nicht',
    body:'Ein schneller Eintrag ist besser als ein perfekter, der nie passiert.' },
];

// ── Tipp-Auswahl ────────────────────────────────────────────────────────────
// Pro Schlüssel (Kategorie oder 'daily') wird gemerkt, welcher Tipp an welchem
// Tag gezeigt wurde (localStorage hl_tip_hist). Regeln:
//  1. Am selben Tag bleibt der Tipp gleich.
//  2. Zuerst kommen alle noch nie gezeigten Tipps (nach Priorität).
//  3. Danach rotiert es so, dass ein Tipp erst wieder dran ist, wenn alle
//     anderen im Pool einmal dran waren.
const TIP_HIST_KEY = 'hl_tip_hist';
function tippHash(s){ let h=0; for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))>>>0; return h; }
function tippPool(filterFn, entries, settings, dismissed){
  return TIPS_DB
    .filter(t => filterFn(t) && !dismissed?.has(t.id) && (!t.condition || t.condition(entries, settings)))
    .sort((a,b) => a.priority - b.priority || a.id.localeCompare(b.id));
}
function tippWaehlen(key, pool, today){
  let all={}; try{ all=JSON.parse(localStorage.getItem(TIP_HIST_KEY)||'{}')||{}; }catch{ all={}; }
  const h = Array.isArray(all[key]) ? all[key] : [];
  const last = h[h.length-1];
  if(last && last[0]===today){ const t=TIPS_DB.find(x=>x.id===last[1]); if(t) return t; }
  if(!pool.length) return null;
  const gesehen = new Set(h.map(x=>x[1]));
  let kand = pool.filter(t=>!gesehen.has(t.id));
  let tip;
  if(kand.length){ tip = kand[0]; }
  else {
    const k = Math.min(h.length, pool.length-1);
    const zuletzt = new Set(h.slice(h.length-k).map(x=>x[1]));
    kand = pool.filter(t=>!zuletzt.has(t.id));
    tip = kand[tippHash(today+key) % kand.length];
  }
  h.push([today, tip.id]); all[key]=h.slice(-40);
  try{ localStorage.setItem(TIP_HIST_KEY, JSON.stringify(all)); }catch{}
  return tip;
}

// ── Tipp-Hook — Tipp des Tages für ein Formular ─────────────────────────────
function useTip(category, dismissed) {
  const today = toDay();
  const nDis = dismissed ? dismissed.size : 0;
  return useMemo(() => {
    const entries = store.get('entries') || [];
    const settings = store.get('settings') || {};
    return tippWaehlen(category, tippPool(t => t.category===category, entries, settings, dismissed), today);
  }, [category, today, nDis]);
}

// ── useDismiss — Tipp dauerhaft ausblenden (via localStorage) ────────────────
function useDismiss() {
  const [dismissed, setDismissed] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('hl_dismissed_tips') || '[]')); }
    catch { return new Set(); }
  });
  const dismiss = (id) => {
    setDismissed(prev => {
      const next = new Set(prev); next.add(id);
      localStorage.setItem('hl_dismissed_tips', JSON.stringify([...next]));
      return next;
    });
  };
  return { dismissed, dismiss };
}

// Globale Dismiss-Instanz (wird einmal geladen, dann geteilt via prop)
// Wird in App() instanziiert und an Komponenten weitergegeben

// ── TipBanner — kollabierbare Inline-Tipp-Leiste ─────────────────────────────
// Platzierung: Oben in Formular-Cards, unter der Form-Überschrift
// Verhalten: Standardmäßig kollabiert (nur Icon + Titel sichtbar)
//            Klick → expandiert Body
//            × → dauerhaft ausgeblendet (dismissed)
function TipBanner({ tip, dismissed, onDismiss, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);

  if (!tip || dismissed?.has(tip.id)) return null;

  return (
    <div style={{
      marginBottom: 14,
      borderRadius: 10,
      border: `1px solid ${C.accent}30`,
      background: `${C.accent}0A`,
      overflow: 'hidden',
    }}>
      {/* ── Collapsed Header (immer sichtbar) ── */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{
          width: '100%', background: 'none', border: 'none',
          padding: '9px 12px', display: 'flex', alignItems: 'center',
          gap: 8, cursor: 'pointer', textAlign: 'left',
        }}>
        <span style={{ fontSize: 15, flexShrink: 0 }}>{tip.icon}</span>
        <span style={{
          flex: 1, fontSize: 11, fontWeight: 600, color: C.accent,
          letterSpacing: 0.2, lineHeight: 1.3,
        }}>
          {tip.title}
        </span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          <span style={{
            fontSize: 9, color: C.accent, letterSpacing: 0.8,
            textTransform: 'uppercase', opacity: 0.7,
          }}>
            {open ? '▲' : 'Tipp ▼'}
          </span>
        </div>
      </button>

      {/* ── Expanded Body ── */}
      {open && (
        <div style={{
          padding: '0 12px 12px',
          borderTop: `1px solid ${C.accent}20`,
          paddingTop: 10,
        }}>
          <p style={{
            fontSize: 12, color: C.muted, lineHeight: 1.75,
            margin: 0, marginBottom: 10,
          }}>
            {tip.body}
          </p>
          {onDismiss && (
            <button
              onClick={() => onDismiss(tip.id)}
              style={{
                fontSize: 10, color: C.hint, background: 'none',
                border: `1px solid ${C.faint}40`, borderRadius: 5,
                padding: '2px 9px', cursor: 'pointer', fontFamily: 'inherit',
              }}>
              Nicht mehr anzeigen
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── TipTooltip — (?) Feldebenen-Tooltip ──────────────────────────────────────
// Platzierung: Inline neben Labels ("Körperfett % (?)")
// Verhalten: Tap → kleines Popup unter dem Icon
function TipTooltip({ text }) {
  const [show, setShow] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!show) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setShow(false); };
    document.addEventListener('touchstart', close);
    document.addEventListener('mousedown', close);
    return () => { document.removeEventListener('touchstart', close); document.removeEventListener('mousedown', close); };
  }, [show]);

  return (
    <span ref={ref} style={{ position: 'relative', display: 'inline-block', marginLeft: 4 }}>
      <button
        onClick={() => setShow(s => !s)}
        style={{
          width: 15, height: 15, borderRadius: '50%',
          background: C.faint, border: 'none',
          color: C.muted, fontSize: 9, fontWeight: 700,
          cursor: 'pointer', display: 'inline-flex',
          alignItems: 'center', justifyContent: 'center',
          verticalAlign: 'middle', lineHeight: 1,
          fontFamily: 'inherit',
        }}>
        ?
      </button>
      {show && (
        <div style={{
          position: 'absolute', left: 0, top: '100%', marginTop: 4,
          width: 220, padding: '8px 10px', borderRadius: 8,
          background: C.card, border: `1px solid ${C.border}`,
          fontSize: 11, color: C.muted, lineHeight: 1.65,
          zIndex: 100, boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        }}>
          {text}
        </div>
      )}
    </span>
  );
}

// ── DailyTipCard — Dashboard-Tipp des Tages ──────────────────────────────────
// Platzierung: Am Ende des Dashboard, vor den Schnelleinträgen
// Verhalten: Täglich wechselnd, vollständig sichtbar, optional dismissbar
function DailyTipCard({ entries, dismissed, onDismiss }) {
  // Nur allgemeine Tipps und Tipps zu Bereichen, die in den letzten 45 Tagen genutzt wurden
  const today = toDay();
  const nDis = dismissed ? dismissed.size : 0;
  const { tip, anzahl } = useMemo(() => {
    const seit = tageZurueck(today, 45);
    const genutzt = new Set(entries.filter(e => e.date >= seit).map(e => e.type));
    const settings = store.get('settings') || {};
    const pool = tippPool(t => t.category==='general' || genutzt.has(t.category), entries, settings, dismissed);
    return { tip: tippWaehlen('daily', pool, today), anzahl: pool.length };
  }, [today, nDis, entries.length]);

  if (!tip) return null;

  return (
    <div style={{
      ...ST.card,
      border: `1px solid ${C.accent}35`,
      background: `linear-gradient(135deg, ${C.card} 0%, ${C.cardAlt} 100%)`,
      marginBottom: 16, padding: '14px 16px',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        marginBottom: 10,
      }}>
        <div style={{
          width: 28, height: 28, borderRadius: 8,
          background: `${C.accent}18`, border: `1px solid ${C.accent}30`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, flexShrink: 0,
        }}>
          {tip.icon}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{
            fontSize: 9, color: C.accent, letterSpacing: 1.2,
            textTransform: 'uppercase', marginBottom: 1, fontWeight: 600,
          }}>
            Tipp des Tages
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, lineHeight: 1.2 }}>
            {tip.title}
          </div>
        </div>
        {onDismiss && (
          <button
            onClick={() => onDismiss(tip.id)}
            style={{
              background: 'none', border: 'none', color: C.hint,
              fontSize: 16, cursor: 'pointer', padding: '0 2px',
              lineHeight: 1, flexShrink: 0,
            }}>
            ×
          </button>
        )}
      </div>

      {/* Body */}
      <p style={{
        fontSize: 12, color: C.muted, lineHeight: 1.75,
        margin: 0,
      }}>
        {tip.body}
        {tip.src && <> <a href={tip.src} target="_blank" rel="noopener noreferrer" style={{color:C.accent}}>Quelle</a></>}
      </p>

      {/* Footer: Kategorie-Badge */}
      <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{
          fontSize: 9, padding: '2px 8px', borderRadius: 8,
          background: `${C.accent}14`, color: C.accent,
          letterSpacing: 0.6, textTransform: 'uppercase',
        }}>
          {tip.category === 'general'
            ? 'Allgemein'
            : METRICS[tip.category]?.label || tip.category}
        </span>
        <span style={{ fontSize: 9, color: C.hint }}>
          {anzahl} Tipps verfügbar
        </span>
      </div>
    </div>
  );
}

// ── Quellenangabe Open Food Facts ────────────────────────────────────────────
function OffQuelle() {
  const a={color:C.accent};
  return <div style={{fontSize:10,color:C.muted,margin:'0 0 6px'}}>
    Produktdaten: <a style={a} href="https://de.openfoodfacts.org" target="_blank" rel="noopener noreferrer">Open Food Facts</a>,
    Lizenz <a style={a} href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL</a>
  </div>;
}

// ── Impressum und Datenschutz ────────────────────────────────────────────────
function RechtlichesPanel({ onClose }) {
  const h={fontFamily:"'DM Serif Display',Georgia,serif",fontSize:18,color:C.text,margin:'22px 0 8px'};
  const t={fontSize:13,color:C.text,lineHeight:1.7,margin:'0 0 10px'};
  return (
    <div role="dialog" aria-label="Impressum und Datenschutz" style={{position:'fixed',inset:0,zIndex:1000,background:C.bg,overflowY:'auto',
      padding:'calc(16px + env(safe-area-inset-top,0px)) 20px calc(32px + env(safe-area-inset-bottom,0px))'}}>
      <div style={{maxWidth:480,margin:'0 auto'}}>
        <button style={ST.outbtn(C.accent)} onClick={onClose}>Schließen</button>
        {IST_EN&&<p style={{...t,color:C.muted}}>Convenience translation. The German version is the binding one.</p>}
        <h2 style={h}>Impressum</h2>
        <p style={t}>Vohla<br/>Luis Kunzfeld<br/>Anschrift und E-Mail-Adresse folgen.</p>
        <h2 style={h}>Datenschutz</h2>
        <p style={t}><b>Verantwortlich:</b> Luis Kunzfeld (Kontaktdaten folgen).</p>
        <p style={t}><b>Deine Einträge</b> (auch Gesundheitsdaten) werden nur im Speicher dieses Browsers auf deinem Gerät abgelegt. Wir erhalten sie nicht. Es gibt kein Konto, keine Werbung und keine Nutzungsanalyse.</p>
        <p style={t}><b>Beim Aufrufen der App</b> verarbeitet der Hoster GitHub Pages (GitHub Inc., USA) technische Daten wie deine IP-Adresse.</p>
        <p style={t}><b>Programmbibliotheken</b> liegen auf demselben Server wie die App. Es werden keine weiteren Anbieter dafür aufgerufen.</p>
        <p style={t}><b>Lebensmittelsuche und Barcode:</b> Dein Suchbegriff oder der Barcode und deine IP-Adresse gehen an Open Food Facts. Das Kamerabild bleibt auf deinem Gerät.</p>
        <p style={t}><b>Rechtsgrundlage</b> für Hosting und Bibliotheken ist unser berechtigtes Interesse, die App bereitzustellen (Art. 6 Abs. 1 lit. f DSGVO).</p>
        <p style={t}><b>Löschen und Mitnehmen:</b> Unter „Daten“ kannst du alles exportieren oder löschen.</p>
        <p style={t}><b>Deine Rechte:</b> Auskunft, Berichtigung, Löschung, Einschränkung, Widerspruch und Beschwerde bei einer Datenschutz-Aufsichtsbehörde.</p>
        <p style={t}>Stand: 14.12.2026</p>
        <h2 style={h}>Hinweis zur Gesundheit</h2>
        <p style={t}>Vohla ist ein Tagebuch und kein Medizinprodukt. Die App stellt keine Diagnosen und ersetzt keinen ärztlichen Rat.</p>
        <h2 style={h}>Quellen und Lizenzen</h2>
        <OffQuelle/>
        <p style={t}>Schriften DM Sans und DM Serif Display unter der SIL Open Font License.</p>
      </div>
    </div>
  );
}

// Vorbelegtes Datum für neue Einträge (im Journal der gewählte Tag)
const NewDateContext = React.createContext(null);
const useNewDate = () => useState(React.useContext(NewDateContext) || toDay());

// ── DatePicker Feld (nur für neue Einträge) ───────────────────────────────────
function DatePickerField({ value, onChange }) {
  return (
    <div style={{display:'flex',flexDirection:'column',alignItems:'center',marginBottom:4}}>
      <label style={{...ST.lbl,textAlign:'center',width:'100%'}}>Datum</label>
      <input type="date" style={{...ST.datePicker,width:'auto',minWidth:180,textAlign:'center',marginBottom:12}}
        value={value} max={toDay()} onChange={e=>onChange(e.target.value)} />
    </div>
  );
}

// ── Plausibilitätsprüfung ────────────────────────────────────────────────────
// felder: [Name, Wert, Minimum, Maximum]; leere Felder werden übersprungen
const pruefe = felder => {
  for (const [name,v,min,max] of felder) {
    if (v===''||v==null) continue;
    const n = +v;
    if (!Number.isFinite(n) || n<min || n>max)
      return `${name}: bitte einen Wert zwischen ${min.toLocaleString(LOC)} und ${max.toLocaleString(LOC)} eingeben.`;
  }
  return '';
};
function usePruefung() {
  const [fehler,setFehler] = useState('');
  const ok = (felder, zusatz='') => { const m = pruefe(felder) || zusatz; setFehler(m); return !m; };
  const meldung = fehler ? <div role="alert" style={{fontSize:12,color:C.danger,margin:'0 0 10px'}}>{fehler}</div> : null;
  return [ok, meldung];
}

// ── Forms ─────────────────────────────────────────────────────────────────────
function GewichtForm({ add, settings, initialData, onSave, onClose, dismissed, onDismiss, onSaved }) {
  const [ok,meldung]=usePruefung();
  const [w,setW]=useState(initialData?String(wAnz(initialData.weight)):''); const [fat,setFat]=useState(initialData&&initialData.fat!=null?String(initialData.fat):''); const [note,setN]=useState(initialData?initialData.note||'':'');
  const [date,setDate]=useNewDate();
  const tip = useTip('gewicht', dismissed);
  const kg = w ? wBleibt(w, initialData?.weight) : null;
  // Ohne Körpergröße bleibt ein vorhandener BMI stehen, solange das Gewicht gleich ist
  const b  = w ? calcBMI(kg,settings.height) ?? (kg===initialData?.weight ? initialData.bmi ?? null : null) : null;
  const bl = b ? (b<18.5?'Untergewicht':b<25?'Normalgewicht':b<30?'Übergewicht':'Adipositas') : '';
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}
    <label style={ST.lbl}>{`Gewicht (${wU})`}</label>
    <input style={ST.inp} type="number" step="0.1" inputMode="decimal" placeholder={IMP?'155.5':'70.5'} value={w} onChange={e=>setW(e.target.value)} />
    {b&&<div style={{fontSize:12,color:b>=18.5&&b<25?C.success:C.accent,marginTop:-8,marginBottom:12}}>BMI {zahl(b)} — {bl}</div>}
    <label style={ST.lbl}>Körperfett %
      <TipTooltip text="Heimwaagen schätzen Körperfett nur grob. Nimm den Wert eher für den Verlauf als absolut."/>
      <span style={{color:C.muted,fontWeight:400}}> (optional)</span>
    </label>
    <input style={ST.inp} type="number" step="0.1" inputMode="decimal" placeholder="18.0" value={fat} onChange={e=>setFat(e.target.value)} />
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)} />
    <div style={{fontSize:11,color:C.muted,marginBottom:14}}>{settings.height ? `Körpergröße: ${lAnz(settings.height)} ${lU}` : 'Für den BMI: Körpergröße im Profil eintragen (oben rechts).'}</div>
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {meldung}
    <button style={ST.btn(C.accent)} onClick={()=>{ if(!w)return; if(!ok([[`Gewicht (${wU})`,w,wAnz(20),wAnz(400)],['Körperfett (%)',fat,2,75]]))return; const d={weight:kg,fat:fat?+fat:null,bmi:b,note}; if(onSave){onSave(d);}else{add('gewicht',d,date);onSaved?.('Gewicht',C.accent);} }}>Speichern</button>
  </>;
}

const MET_MAP = {'Laufen':9.8,'Gym':5,'Radfahren':7.5,'Schwimmen':8,'Yoga':3,'HIIT':12,'Wandern':5.5,'Sonstiges':5};
const sportFaktor = i => [0.75,0.88,1,1.15,1.3][i-1]||1;
const schaetzeKcal = (art,min,int,kg) => Math.round((MET_MAP[art]||5) * sportFaktor(int) * kg * (min/60));

function SportForm({ add, initialData, onSave, onClose, dismissed, onDismiss, onSaved, lastWeight }) {
  const [ok,meldung]=usePruefung();
  const types=['Laufen','Gym','Radfahren','Schwimmen','Yoga','HIIT','Wandern','Sonstiges'];
  const intL=['Sehr leicht','Leicht','Mittel','Hart','Maximal'];
  const [st,setSt]=useState(initialData?initialData.sportType:'Laufen'); const [dur,setDur]=useState(initialData?String(initialData.duration):'');
  const [int,setInt]=useState(initialData?initialData.intensity:3);
  const kg = initialData?.kcalKg || lastWeight || 75;
  // Geschätzte Werte bleiben beim Bearbeiten leer und werden neu berechnet
  const warSchaetzung = initialData && (initialData.kcalAuto ?? [75,lastWeight].some(w=>
    w && schaetzeKcal(initialData.sportType, initialData.duration, initialData.intensity, w)===initialData.calories));
  const [cal,setCal]=useState(initialData&&initialData.calories!=null&&!warSchaetzung?String(initialData.calories):''); const [note,setN]=useState(initialData?initialData.note||'':'');
  const [date,setDate]=useNewDate();
  const tip = useTip('sport', dismissed);
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}
    <label style={ST.lbl}>Sportart</label>
    <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:14}}>
      {types.map(t=><button key={t} onClick={()=>setSt(t)} style={{padding:'5px 12px',borderRadius:6,fontSize:12,border:`1px solid ${st===t?C.sport:C.border}`,background:st===t?`${C.sport}18`:'transparent',color:st===t?C.sport:C.muted}}>{t}</button>)}
    </div>
    <label style={ST.lbl}>Dauer (Minuten)</label>
    <input style={ST.inp} type="number" inputMode="numeric" placeholder="45" value={dur} onChange={e=>setDur(e.target.value)} />
    <label style={ST.lbl}>Intensität — {int}/5 · {intL[int-1]}</label>
    <input type="range" min="1" max="5" value={int} onChange={e=>setInt(+e.target.value)} style={ST.sld(C.sport)} />
    <label style={ST.lbl}>Kalorien verbrannt
      <TipTooltip text="Kalorienangaben von Geräten und Apps sind Schätzungen. Verlass dich nicht auf die einzelne Kalorie."/>
      <span style={{color:C.muted,fontWeight:400}}> (optional)</span>
    </label>
    <input style={ST.inp} type="number" inputMode="numeric" placeholder="300" value={cal} onChange={e=>setCal(e.target.value)} />
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)} />
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {/* Auto-Schätzung nur anzeigen wenn kein manueller Wert */}
    {dur && !cal && (()=>{
      const est = schaetzeKcal(st, +dur, int, kg);
      return <div style={{fontSize:11,color:C.sport,marginBottom:8,padding:'7px 10px',
        background:`${C.sport}10`,borderRadius:7,border:`1px solid ${C.sport}25`}}>
        Schätzung: <strong>{est} kcal</strong> verbrannt
        <span style={{color:C.muted}}> · {Math.round(wAnz(kg))}{wU} × {Math.round((MET_MAP[st]||5)*sportFaktor(int)*10)/10} MET × {dur}min</span>
        <button onClick={()=>setCal(String(est))} style={{marginLeft:8,fontSize:10,color:C.sport,
          background:'none',border:`1px solid ${C.sport}50`,borderRadius:5,padding:'2px 8px',cursor:'pointer'}}>
          Übernehmen
        </button>
      </div>;
    })()}
    {meldung}
    <button style={ST.btn(C.sport)} onClick={()=>{
      if(!dur)return;
      if(!ok([['Dauer (Minuten)',dur,1,1440],['Kalorien',cal,0,10000]])) return;
      const est = schaetzeKcal(st, +dur, int, kg);
      const d={sportType:st,duration:+dur,intensity:int,calories:cal?+cal:est,note,
        kcalAuto:!cal || +cal===est, kcalKg:kg};
      if(onSave){onSave(d);}else{add('sport',d,date);onSaved?.('Sport',C.sport);}
    }}>Speichern</button>
  </>;
}

function StimmungForm({ add, initialData, onSave, onClose, dismissed, onDismiss, onSaved }) {
  const [mood,setM]=useState(initialData?initialData.mood:7); const [energy,setE]=useState(initialData?initialData.energy:7);
  const [stress,setS]=useState(initialData?initialData.stress:3); const [note,setN]=useState(initialData?initialData.note||'':'');
  // Neu eintragen: Vorgabewerte zählen nicht, erst ein Antippen ist eine Angabe
  const [beruehrt,setB]=useState(initialData?{mood:1,energy:1,stress:1}:{});
  const anf=k=>({onPointerUp:()=>setB(b=>({...b,[k]:1})),onKeyDown:()=>setB(b=>({...b,[k]:1}))});
  const komplett=beruehrt.mood&&beruehrt.energy&&beruehrt.stress;
  const [date,setDate]=useNewDate();
  const tip = useTip('stimmung', dismissed);
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}
    <label style={ST.lbl}>Stimmung — {beruehrt.mood?mood+'/10':'noch offen'}</label>
    <input type="range" min="1" max="10" value={mood}   onChange={e=>{setM(+e.target.value);setB(b=>({...b,mood:1}));}} {...anf('mood')} style={{...ST.sld(C.mood),opacity:beruehrt.mood?1:0.5}} />
    <label style={ST.lbl}>Energie — {beruehrt.energy?energy+'/10':'noch offen'}</label>
    <input type="range" min="1" max="10" value={energy} onChange={e=>{setE(+e.target.value);setB(b=>({...b,energy:1}));}} {...anf('energy')} style={{...ST.sld(C.sport),opacity:beruehrt.energy?1:0.5}} />
    <label style={ST.lbl}>Stress — {beruehrt.stress?stress+'/10':'noch offen'}</label>
    <input type="range" min="1" max="10" value={stress} onChange={e=>{setS(+e.target.value);setB(b=>({...b,stress:1}));}} {...anf('stress')} style={{...ST.sld(C.danger),opacity:beruehrt.stress?1:0.5}} />
    {!komplett&&<div style={{fontSize:12,color:C.hint,marginBottom:10}}>Alle drei Regler antippen, dann kannst du speichern.</div>}
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)} />
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    <button style={{...ST.btn(C.mood),opacity:komplett?1:0.4}} disabled={!komplett} onClick={()=>{ const d={mood,energy,stress,note}; if(onSave){onSave(d);}else{add('stimmung',d,date);onSaved?.('Stimmung',C.mood);} }}>Speichern</button>
  </>;
}

// ── ErrorBoundary — verhindert App-Crash bei Render-Fehlern ──────────────────
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(e) { return { err: e }; }
  componentDidCatch(e) { console.warn('Render-Fehler abgefangen:', e?.message); }
  render() {
    if (this.state.err) return (
      <div style={{padding:'20px',textAlign:'center',color:'#B87060',fontSize:13,lineHeight:1.7}}>
        <div style={{fontSize:20,marginBottom:8}}>⚠</div>
        Fehler beim Laden.<br/>
        <button onClick={()=>this.setState({err:null})}
          style={{marginTop:12,padding:'8px 18px',borderRadius:8,border:'1px solid #B87060',
            background:'transparent',color:'#B87060',fontSize:13,cursor:'pointer'}}>
          Neu versuchen
        </button>
      </div>
    );
    return this.props.children;
  }
}

function ErnaehrungForm({ add, initialData, onSave, onClose, entries, dismissed, onDismiss }) {
  const tip = useTip('ernaehrung', dismissed);
  // Beim Bearbeiten: richtigen Tab + Produkt vorausfüllen
  const initTab = () => {
    if (!initialData) return 'suche';
    if (initialData.productName) return 'suche';
    if (initialData.water > 0 && !initialData.productName) return 'wasser';
    return 'manuell';
  };
  const initSel = () => {
    if (!initialData?.productName) return null;
    const q = initialData.quantity || 100;
    const scale = v => v != null ? +(v * 100 / q).toFixed(2) : 0;
    return {
      name: initialData.productName, brand: initialData.brand||'',
      isLiq: initialData.unit==='ml',
      per100: {
        kcal:    scale(initialData.calories),
        protein: scale(initialData.protein),
        carbs:   scale(initialData.carbs),
        sugar:   scale(initialData.sugar),
        fat:     scale(initialData.fat),
        satFat:  scale(initialData.satFat),
        fiber:   scale(initialData.fiber),
        salt:    scale(initialData.salt),
      }
    };
  };

  const [tab,      setTab]  = useState(initTab);
  const [date,     setDate] = useNewDate();
  const [mealTag,  setMT]   = useState(initialData?.mealTag||'');

  // ── Rezepte ──────────────────────────────────────────────────────────────
  const [rezepte,      setRezepte]     = useState(()=>saubereRezepte(store.get('hl_rezepte')));
  const [rezeptMode,   setRezeptMode]  = useState(null); // null | 'neu' | 'edit'
  const [editRezeptId, setEditRezId]   = useState(null);
  const [rezName,      setRezName]     = useState('');
  const [rezZutaten,   setRezZutaten]  = useState([]); // [{name,qty,unit,kcal,protein,...}]
  const [rezSuchQ,     setRezSuchQ]    = useState('');
  const [rezResults,   setRezResults]  = useState([]);
  const [rezLoading,   setRezLoading]  = useState(false);
  const [rezAddedMsg,  setRezAddedMsg] = useState('');
  const rezAbortRef = useRef(null);

  const saveRezepte = (list) => { setRezepte(list); store.set('hl_rezepte', list); };

  const [rezLocalRes, setRezLocalRes] = React.useState([]);

  const rezDoSearch = async q => {
    if (rezAbortRef.current) { try { rezAbortRef.current.abort(); } catch(e){} rezAbortRef.current = null; }
    setRezResults([]);
    // Lokale DB sofort
    try { setRezLocalRes(searchLocalFoods(q, 6)); } catch(e) { setRezLocalRes([]); }
    if (!q || q.trim().length < 2) { setRezLoading(false); return; }
    setRezLoading(true);
    try {
      const ctrl = new AbortController(); rezAbortRef.current = ctrl;
      const timer = setTimeout(()=>{ try{ctrl.abort();}catch(e){} }, 8000);
      const remote = await sucheProdukte(q, 15, ctrl.signal);
      clearTimeout(timer);
      if (!ctrl.signal.aborted) setRezResults(remote);
    } catch(err) {}
    finally { setRezLoading(false); }
  };

  // Lokales Produkt als Rezept-Zutat hinzufügen
  const rezAddLocalZutat = (item) => {
    const portions = getPortionsForProduct({name: item.n, cat: item.cat, liq: item.liq});
    const defaultQty = portions.length > 0 ? portions[0].g : item.liq ? 200 : 100;
    const q = defaultQty;
    const p = item.per100;
    const f = (v,d=1) => +((v||0)*q/100).toFixed(d);
    const zutat = {
      name: item.n, brand: 'Schätzwert', qty: q, unit: item.liq ? 'ml' : 'g',
      kcal:   Math.round((p.kcal||0)*q/100),
      protein: f(p.protein), carbs: f(p.carbs), sugar: f(p.sugar||0),
      fat:     f(p.fat),     satFat: f(p.satFat||0), fiber: f(p.fiber||0), salt: f(p.salt||0, 2),
      per100: { kcal:p.kcal, protein:p.protein, carbs:p.carbs, sugar:p.sugar||0,
                fat:p.fat, satFat:p.satFat||0, fiber:p.fiber||0, salt:p.salt||0 }
    };
    setRezZutaten(prev => [...prev, zutat]);
    setRezSuchQ(''); setRezResults([]); setRezLocalRes([]);
  };

  const rezAddZutat = (r, qty=100) => {
    const n = r.nutriments || {};
    const q = qty;
    const f = (v,d=1) => +((pn(v)||0)*q/100).toFixed(d);
    const zutat = {
      name: r.name, brand: r.brand||'', qty, unit: r.isLiq?'ml':'g',
      kcal:   Math.round((r.kcal||pn(n['energy-kcal_100g'])||0)*q/100),
      protein: f(n['proteins_100g']),
      carbs:   f(n['carbohydrates_100g']),
      sugar:   f(n['sugars_100g']),
      fat:     f(n['fat_100g']),
      satFat:  f(n['saturated-fat_100g']),
      fiber:   f(n['fiber_100g']),
      salt:    f(n['salt_100g']||pn(n['sodium_100g'])*2.5, 2),
      per100: {
        kcal:   r.kcal||Math.round(pn(n['energy-kcal_100g']))||0,
        protein: +pn(n['proteins_100g']).toFixed(1),
        carbs:   +pn(n['carbohydrates_100g']).toFixed(1),
        sugar:   +pn(n['sugars_100g']).toFixed(1),
        fat:     +pn(n['fat_100g']).toFixed(1),
        satFat:  +pn(n['saturated-fat_100g']).toFixed(1),
        fiber:   +pn(n['fiber_100g']).toFixed(1),
        salt:    +pn(n['salt_100g']||pn(n['sodium_100g'])*2.5).toFixed(2),
      }
    };
    setRezZutaten(prev => [...prev, zutat]);
    setRezSuchQ('');
    setRezResults([]);
  };

  const rezUpdateQty = (i, rawVal) => {
    setRezZutaten(prev => prev.map((z,idx) => {
      if (idx !== i) return z;
      // qtyStr: was der Nutzer tippt (auch leer/unfertig) — keine Zwangskorrektur
      const qtyStr = rawVal;
      const q = Math.max(1, +rawVal || 1);
      const p = z.per100;
      const ff = (v,d=1) => +((v||0)*q/100).toFixed(d);
      return { ...z, qtyStr,
        qty: q,
        kcal: Math.round((p.kcal||0)*q/100),
        protein: ff(p.protein), carbs: ff(p.carbs), sugar: ff(p.sugar),
        fat: ff(p.fat), satFat: ff(p.satFat), fiber: ff(p.fiber), salt: ff(p.salt, 2) };
    }));
  };

  const rezGesamt = () => rezZutaten.reduce((acc,z) => ({
    kcal:    acc.kcal+z.kcal,
    protein: +(acc.protein+z.protein).toFixed(1),
    carbs:   +(acc.carbs+z.carbs).toFixed(1),
    sugar:   +(acc.sugar+(z.sugar||0)).toFixed(1),
    fat:     +(acc.fat+z.fat).toFixed(1),
    satFat:  +(acc.satFat+(z.satFat||0)).toFixed(1),
    fiber:   +(acc.fiber+(z.fiber||0)).toFixed(1),
    salt:    +(acc.salt+(z.salt||0)).toFixed(2),
  }), {kcal:0,protein:0,carbs:0,sugar:0,fat:0,satFat:0,fiber:0,salt:0});

  const rezSpeichern = (undEintragen=false) => {
    if (!rezName.trim() || rezZutaten.length === 0) return;
    const gesamt = rezGesamt();
    const rezept = {
      id: editRezeptId || ('rez_'+Date.now()),
      name: rezName.trim(),
      zutaten: rezZutaten,
      gesamt,
      updatedAt: Date.now(),
    };
    const liste = editRezeptId
      ? rezepte.map(r => r.id===editRezeptId ? rezept : r)
      : [...rezepte, rezept];
    saveRezepte(liste);
    if (undEintragen) {
      add('ernaehrung', {
        mealTag, water:0,
        calories: gesamt.kcal, protein: gesamt.protein, carbs: gesamt.carbs,
        sugar: gesamt.sugar, fat: gesamt.fat, satFat: gesamt.satFat,
        fiber: gesamt.fiber, salt: gesamt.salt,
        productName: rezName.trim(), brand: 'Eigenes Rezept',
        quantity: rezZutaten.reduce((s,z)=>s+z.qty,0),
        unit:'g', barcode:'', note: rezZutaten.map(z=>z.name).join(', ')
      }, date);
      setRezAddedMsg(rezName.trim());
      setTimeout(()=>setRezAddedMsg(''), 3000);
    }
    setRezeptMode(null); setEditRezId(null); setRezName(''); setRezZutaten([]);
  };

  const rezEintragen = (rezept) => {
    const g = rezept.gesamt;
    add('ernaehrung', {
      mealTag, water:0,
      calories: g.kcal, protein: g.protein, carbs: g.carbs,
      sugar: g.sugar||0, fat: g.fat, satFat: g.satFat||0,
      fiber: g.fiber||0, salt: g.salt||0,
      productName: rezept.name, brand: 'Eigenes Rezept',
      quantity: rezept.zutaten.reduce((s,z)=>s+z.qty,0),
      unit:'g', barcode:'', note: rezept.zutaten.map(z=>z.name).join(', ')
    }, date);
    setRezAddedMsg(rezept.name);
    setTimeout(()=>setRezAddedMsg(''), 3000);
  };

  const rezEditStart = (rezept) => {
    setEditRezId(rezept.id);
    setRezName(rezept.name);
    setRezZutaten(rezept.zutaten);
    setRezeptMode('edit');
  };

  const rezLoeschen = (id) => {
    if (!confirm('Rezept löschen?')) return;
    saveRezepte(rezepte.filter(r=>r.id!==id));
  };

  // Suche
  const [searchQ,  setSQ]      = useState('');
  const [results,  setRes]     = useState([]);
  const [loading,  setLoad]    = useState(false);
  const [selProd,  setSel]     = useState(initSel);
  const [qty,      setQty]     = useState(String(initialData?.quantity||100));
  const [unit,     setUnit]    = useState(initialData?.unit||'g');
  const [scanErr,  setScanE]   = useState('');
  const [scanManual, setScanManual] = useState(''); // EAN nach fehlgeschlagenem Scan auto-befüllen
  const [addedMsg, setAddedMsg]= useState('');   // ✓-Toast nach Eintragen
  const captureRef             = useRef(null);
  const abortRef               = useRef(null);
  const searchRef              = useRef(null);   // Re-Fokus nach Speichern
  const liveVideoRef           = useRef(null);
  const liveStreamRef          = useRef(null);
  const liveTimerRef           = useRef(null);
  const produktRef             = useRef(null);
  const nachScan               = useRef(false); // nach einem Scan zum Produkt scrollen
  const [liveScanning, setLiveScanning] = useState(false);
  const [liveScanErr,  setLiveScanErr]  = useState('');

  const stopLiveScan = () => {
    clearTimeout(liveTimerRef.current);
    if (liveStreamRef.current) { liveStreamRef.current.getTracks().forEach(t=>t.stop()); liveStreamRef.current=null; }
    setLiveScanning(false);
  };

  React.useEffect(() => {
    if (!nachScan.current || !produktRef.current) return;
    nachScan.current = false;
    produktRef.current.scrollIntoView({block:'center'});
  });

  // Cleanup wenn Komponente unmountet
  React.useEffect(() => () => stopLiveScan(), []);

  const startLiveScan = async () => {
    setLiveScanErr('');
    setLiveScanning(true);
    if (!('BarcodeDetector' in window)) ladeZXing().catch(()=>{}); // schon während die Kamera startet
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video:{ facingMode:{ideal:'environment'}, width:{ideal:1280}, height:{ideal:720} }
      });
      liveStreamRef.current = stream;
      await new Promise(r=>setTimeout(r,80));
      if (!liveVideoRef.current) { stream.getTracks().forEach(t=>t.stop()); return; }
      liveVideoRef.current.srcObject = stream;
      await liveVideoRef.current.play().catch(()=>{});
      let vorher = ''; // kurze Codes zur Sicherheit zweimal lesen
      const tick = async () => {
        if (!liveStreamRef.current) return;
        const vid = liveVideoRef.current;
        if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
          const result = await detectFromImage(vid).catch(()=>null);
          if (!liveStreamRef.current) return; // inzwischen abgebrochen
          const sicher = result && (result.code.length > 8 || result.method === 'BarcodeDetector' || result.code === vorher);
          if (result) vorher = result.code;
          if (sicher) {
            stopLiveScan();
            setScanE('⏳ Produkt wird gesucht…');
            let json = null;
            try {
              const ctrl = new AbortController(); setTimeout(()=>ctrl.abort(),10000);
              const r = await fetch(`https://de.openfoodfacts.org/api/v2/product/${result.code}.json?fields=product_name,brands,nutriments,product_quantity_unit`,{signal:ctrl.signal});
              const j = await r.json(); if (j.status===1&&j.product?.product_name) json=j;
            } catch(e2) {}
            if (!json) {
              try {
                const ctrl2 = new AbortController(); setTimeout(()=>ctrl2.abort(),10000);
                const r2 = await fetch(`https://world.openfoodfacts.org/api/v2/product/${result.code}.json?fields=product_name,brands,nutriments,product_quantity_unit`,{signal:ctrl2.signal});
                const j2 = await r2.json(); if (j2.status===1&&j2.product?.product_name) json=j2;
              } catch(e3) {}
            }
            setScanE('');
            if (json) {
              const p = json.product;
              nachScan.current = true;
              pickProduct({name:p.product_name.trim(), brand:(p.brands||'').split(',')[0].trim(),
                isLiq:(p.product_quantity_unit||'').toLowerCase().includes('ml'),
                kcal:0, nutriments:p.nutriments||{}, pqu:p.product_quantity_unit||''});
            } else {
              setScanE(`❌ EAN ${result.code} nicht gefunden — manuell eingeben 👇`);
              setScanManual(result.code);
            }
            return;
          }
        }
        liveTimerRef.current = setTimeout(tick, 60);
      };
      tick();
    } catch(err) {
      stopLiveScan();
      if (err.name==='NotAllowedError') setLiveScanErr('Kamera-Zugriff verweigert. Bitte in den Browser-Einstellungen erlauben.');
      else setLiveScanErr('Kamera nicht verfügbar — Foto-Modus nutzen.');
    }
  };

  // Wasser-Tab
  const [water, setW]     = useState(initialData?.water ?? 0); // ml
  const [wasserText, setWasserText] = useState(initialData?.water ? String(vAnz(initialData.water)) : '');
  const [mealQ, setMQ]    = useState(initialData?.mealQ ?? 3);
  const [cal,   setCal]   = useState(initialData?.calories != null ? String(initialData.calories) : '');
  const [note,  setNote]  = useState(initialData?.note || '');

  // Manuell-Tab — bei Edit mit Werten vorausfüllen wenn kein Produktname
  const backCalc = (v,q) => v!=null&&q ? String(+(v*100/q).toFixed(1)) : '';
  const mq0 = initialData?.quantity||100;
  const [mName,  setMN]  = useState(initialData?.productName||'');
  const [mKcal,  setMK]  = useState(initialData&&!initialData.productName ? backCalc(initialData.calories,mq0) : '');
  const [mProt,  setMP]  = useState(initialData&&!initialData.productName ? backCalc(initialData.protein,mq0) : '');
  const [mCarb,  setMC]  = useState(initialData&&!initialData.productName ? backCalc(initialData.carbs,mq0) : '');
  const [mSugar, setMSu] = useState(initialData&&!initialData.productName ? backCalc(initialData.sugar,mq0) : '');
  const [mFat,   setMF]  = useState(initialData&&!initialData.productName ? backCalc(initialData.fat,mq0) : '');
  const [mSatFat,setMSF] = useState(initialData&&!initialData.productName ? backCalc(initialData.satFat,mq0) : '');
  const [mFiber, setMFi] = useState(initialData&&!initialData.productName ? backCalc(initialData.fiber,mq0) : '');
  const [mSalt,  setMSa] = useState(initialData&&!initialData.productName ? backCalc(initialData.salt,mq0) : '');
  const [mQty,   setMQ2] = useState(String(mq0));
  const [mUnit,  setMU]  = useState(initialData?.unit||'g');

  // ── Verlauf — letzte eingetragene Produkte (de-dupliziert nach Name) ───────
  const foodHistory = useMemo(() => {
    if (!entries) return [];
    const seen = new Set();
    return entries
      .filter(e => e.type === 'ernaehrung' && e.data?.productName)
      .filter(e => {
        if (seen.has(e.data.productName)) return false;
        seen.add(e.data.productName);
        return true;
      })
      .slice(0, 25);
  }, [entries]);

  // ── Suche — lokale DB zuerst, dann OpenFoodFacts ────────────────────────────
  const [localRes, setLocalRes] = React.useState([]);

  const doSearch = async q => {
    if (abortRef.current) { try { abortRef.current.abort(); } catch(e){} abortRef.current = null; }
    setRes([]);
    // Lokale DB sofort, kein Warten
    try { setLocalRes(searchLocalFoods(q, 6)); } catch(e) { setLocalRes([]); }
    if (!q || q.trim().length < 2) { setLoad(false); return; }
    setLoad(true);
    try {
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const timer = setTimeout(()=>{ try{ctrl.abort();}catch(e){} }, 8000);
      const remote = await sucheProdukte(q, 20, ctrl.signal);
      clearTimeout(timer);
      if (!ctrl.signal.aborted) setRes(remote);
    } catch(err) { /* AbortError oder Netzwerkfehler */ }
    finally { setLoad(false); }
  };

  // Lokales Produkt aus LOCAL_FOOD_DB auswählen
  const pickLocalProduct = item => {
    setSel({
      name: item.n, brand: 'Schätzwert (BLS/USDA)', isLiq: !!item.liq,
      per100: {
        kcal:    item.per100.kcal,
        protein: item.per100.protein,
        carbs:   item.per100.carbs,
        sugar:   item.per100.sugar   || 0,
        fat:     item.per100.fat,
        satFat:  item.per100.satFat  || 0,
        fiber:   item.per100.fiber   || 0,
        salt:    item.per100.salt    || 0,
      }
    });
    setUnit(item.liq ? 'ml' : 'g');
    // Sinnvolle Standard-Portion aus Portionskatalog
    const portions = getPortionsForProduct({ name: item.n, cat: item.cat, liq: item.liq });
    setQty(portions.length > 0 ? String(portions[0].g) : item.liq ? '200' : '100');
  };

  const pickProduct = r => {
    try {
      const n = r.nutriments || {};
      setSel({
        name: r.name||'', brand: r.brand||'', isLiq: !!r.isLiq,
        per100: {
          kcal:   r.kcal || Math.round(pn(n['energy-kcal_100g'])) || 0,
          protein: +pn(n['proteins_100g']).toFixed(1),
          carbs:   +pn(n['carbohydrates_100g']).toFixed(1),
          sugar:   +pn(n['sugars_100g']).toFixed(1),
          fat:     +pn(n['fat_100g']).toFixed(1),
          satFat:  +pn(n['saturated-fat_100g']).toFixed(1),
          fiber:   +pn(n['fiber_100g']).toFixed(1),
          salt:    +pn(n['salt_100g'] || pn(n['sodium_100g'])*2.5).toFixed(2),
        }
      });
      setUnit(r.isLiq ? 'ml' : 'g');
      setQty(r.isLiq ? '200' : '100');
    } catch(e) { console.warn('Produkt auswählen fehlgeschlagen:', e?.message); }
  };

  const calcN = () => {
    if (!selProd?.per100) return null;
    const q = Math.max(+qty||1, 1), p = selProd.per100;
    const f = (v,d=1) => +((v||0)*q/100).toFixed(d);
    return { kcal:Math.round((p.kcal||0)*q/100), protein:f(p.protein),
      carbs:f(p.carbs), sugar:f(p.sugar), fat:f(p.fat),
      satFat:f(p.satFat), fiber:f(p.fiber), salt:f(p.salt,2) };
  };
  const N = calcN();
  const presets = selProd?.isLiq ? [100,200,250,330,500] : [25,50,100,150,200];

  // Ähnliche Produkte = restliche Suchergebnisse beim aktuell gewählten Produkt
  const similarProds = selProd ? results.filter(r => r.name !== selProd.name).slice(0,6) : [];

  // ── Barcode — OpenFoodFacts API (DE zuerst, world als Fallback) ──────────
  const handleCapture = async e => {
    const file = e?.target?.files?.[0]; if (!file) return; e.target.value=''; setScanE('');
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((ok,fail)=>{img.onload=ok;img.onerror=fail;img.src=url;});
      const hit = await detectFromImage(img).catch(()=>null);
      URL.revokeObjectURL(url);
      if (!hit) {
        setScanE('❌ Kein Barcode erkannt — Barcode gerade halten, gute Beleuchtung, nah rangehen.\n\nTipp: Barcode-Nummer manuell eintippen 👇');
        return;
      }
      setScanE('⏳ Produkt wird gesucht…');
      const ctrl = new AbortController(); setTimeout(()=>ctrl.abort(),10000);
      // DE-Datenbank zuerst (besser für Supermarkt-Produkte in Deutschland)
      let json = null;
      try {
        const deRes = await fetch(
          `https://de.openfoodfacts.org/api/v2/product/${hit.code}.json?fields=product_name,brands,nutriments,product_quantity_unit`,
          {signal: ctrl.signal}
        );
        const deJson = await deRes.json();
        if (deJson.status === 1 && deJson.product?.product_name) json = deJson;
      } catch(e2) {}
      // Fallback: world.openfoodfacts.org
      if (!json) {
        try {
          const ctrl2 = new AbortController(); setTimeout(()=>ctrl2.abort(),10000);
          const wRes = await fetch(
            `https://world.openfoodfacts.org/api/v2/product/${hit.code}.json?fields=product_name,brands,nutriments,product_quantity_unit`,
            {signal: ctrl2.signal}
          );
          const wJson = await wRes.json();
          if (wJson.status === 1 && wJson.product?.product_name) json = wJson;
        } catch(e3) {}
      }
      setScanE('');
      if (json) {
        const p = json.product;
        nachScan.current = true;
        pickProduct({name:p.product_name.trim(), brand:(p.brands||'').split(',')[0].trim(),
          isLiq:(p.product_quantity_unit||'').toLowerCase().includes('ml'),
          kcal:0, nutriments:p.nutriments||{}, pqu:p.product_quantity_unit||''});
      } else {
        setScanE(`❌ EAN ${hit.code} nicht gefunden. Nährwerte manuell eingeben oder Barcode-Nummer unten eintippen.`);
        setScanManual(hit.code);
      }
    } catch(err) { setScanE('Fehler: '+(err?.message||'Unbekannt')); }
  };

  // ── Speichern ──────────────────────────────────────────────────────────────
  const [ok,meldung] = usePruefung();
  const showToast = name => {
    setAddedMsg(name);
    setTimeout(() => setAddedMsg(''), 3000);
  };
  const saveProduct = () => {
    if (!selProd || !N) return;
    if (!ok([['Menge',qty,1,5000]])) return;
    const d = { mealTag, water:selProd.isLiq?(+qty||0):0,
      calories:N.kcal, protein:N.protein, carbs:N.carbs, sugar:N.sugar,
      fat:N.fat, satFat:N.satFat, fiber:N.fiber, salt:N.salt,
      productName:selProd.name, brand:selProd.brand,
      quantity:+qty, unit, barcode:'', note:'' };
    // Beim Bearbeiten desselben Produkts Zutaten, Barcode usw. behalten
    if (initialData && initialData.productName===selProd.name) {
      d.note = initialData.note||''; d.barcode = initialData.barcode||'';
      if (initialData.mealQ!=null) d.mealQ = initialData.mealQ;
      if (initialData.portionLabel && +qty===initialData.quantity) {
        d.portionLabel = initialData.portionLabel; d.portionG = initialData.portionG;
      }
    }
    onSave ? onSave(d) : add('ernaehrung', d, date);
    if (!onSave) {
      // Kontext beibehalten: Suche offen lassen für direkt nächstes Produkt
      showToast(selProd.name);
      setSel(null);
      setQty('100');
      // Fokus zurück auf Suchfeld nach kurzem Delay
      setTimeout(() => searchRef.current?.focus(), 80);
    }
  };
  const saveWasser = () => {
    if (!ok([['Kalorien',cal,0,10000],[`Wasser (${vU})`,vAnz(water),0,vAnz(10000)]])) return;
    const d = { mealTag, water, mealQ, calories:cal?+cal:null, note, productName:null, brand:'' };
    onSave ? onSave(d) : add('ernaehrung', d, date);
  };
  const saveManuell = () => {
    if (!ok([['Menge',mQty,1,5000],['Kalorien je 100 g',mKcal,0,900],['Eiweiß',mProt,0,100],['Kohlenhydrate',mCarb,0,100],
      ['Zucker',mSugar,0,100],['Fett',mFat,0,100],['Gesättigte Fettsäuren',mSatFat,0,100],['Ballaststoffe',mFiber,0,100],['Salz',mSalt,0,100]])) return;
    const q = Math.max(+mQty||1,1);
    const p = (v,d=1) => +((+v||0)*q/100).toFixed(d);
    const d = { mealTag, water:mUnit==='ml'?q:0,
      calories:Math.round((+mKcal||0)*q/100),
      protein:p(mProt), carbs:p(mCarb), sugar:p(mSugar),
      fat:p(mFat), satFat:p(mSatFat), fiber:p(mFiber),
      salt:p(mSalt,2), productName:mName||'Manuell eingetragen',
      brand:'', quantity:q, unit:mUnit, barcode:'', note };
    onSave ? onSave(d) : add('ernaehrung', d, date);
  };
  // Verlauf: 1-Klick-Wiederholen mit gespeicherter Menge
  const quickAddHistory = histEntry => {
    add('ernaehrung', { ...histEntry.data, mealTag }, date);
    showToast(histEntry.data.productName);
  };

  // ── Nährstoff-Tabelle ──────────────────────────────────────────────────────
  const NutriTable = ({n}) => (
    <div style={{marginBottom:14,borderRadius:8,overflow:'hidden',border:`1px solid ${C.border}`}}>
      {[
        ['Kalorien',         n.kcal+' kcal',  C.accent,  true],
        ['Eiweiß',           n.protein+' g',  C.sport,   true],
        ['Kohlenhydrate',    n.carbs+' g',    C.water,   true],
        n.sugar>0  ? ['  davon Zucker',  n.sugar+' g',   C.muted,   false] : null,
        ['Fett',             n.fat+' g',      C.mood,    true],
        n.satFat>0 ? ['  ges. Fettsäuren',n.satFat+' g',C.muted,   false] : null,
        n.fiber>0  ? ['Ballaststoffe',   n.fiber+' g',  C.success, true] : null,
        n.salt>0   ? ['Salz',            n.salt+' g',   C.muted,   true] : null,
      ].filter(Boolean).map(([l,v,col,main],i,arr)=>(
        <div key={l} style={{display:'flex',justifyContent:'space-between',alignItems:'center',
          padding:`${main?8:5}px ${main?12:20}px`,
          background:i%2===0?`${C.bg}`:C.card,
          borderBottom:i<arr.length-1?`1px solid ${C.border}44`:'none'}}>
          <span style={{fontSize:main?12:11,color:main?C.muted:C.hint}}>{l.trim()}</span>
          <span style={{fontSize:main?14:12,fontWeight:main?600:400,color:col}}>{v}</span>
        </div>
      ))}
    </div>
  );

  const TABS=[
    {id:'suche',   l:'🔍 Suche'},
    {id:'verlauf', l:'⏱ Verlauf'},
    {id:'rezepte', l:'📋 Rezepte'},
    {id:'wasser',  l:'💧 Wasser'},
    {id:'manuell', l:'✎ Manuell'},
  ];

  return <>
    {!initialData && <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>}
    <input ref={captureRef} type="file" accept="image/*" capture="environment"
      onChange={handleCapture} style={{display:'none'}}/>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}

    <label style={ST.lbl}>Mahlzeit</label>
    <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:12}}>
      {['Frühstück','Mittagessen','Abendessen','Snack'].map(t=>(
        <button key={t} onClick={()=>setMT(mealTag===t?'':t)}
          style={{padding:'5px 12px',borderRadius:6,fontSize:12,
            border:`1px solid ${mealTag===t?C.water:C.border}`,
            background:mealTag===t?`${C.water}18`:'transparent',
            color:mealTag===t?C.water:C.muted}}>{t}</button>
      ))}
    </div>

    {/* ── ✓ Toast — bleibt über den Tabs damit er immer sichtbar ist ── */}
    {addedMsg&&(
      <div style={{
        background:`${C.success}14`,border:`1px solid ${C.success}35`,
        borderRadius:8,padding:'8px 12px',marginBottom:10,
        display:'flex',alignItems:'center',gap:8
      }}>
        <span style={{fontSize:15,color:C.success,flexShrink:0}}>✓</span>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:12,color:C.success,fontWeight:600,
            overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
            {addedMsg}
          </div>
          <div style={{fontSize:10,color:C.muted,marginTop:1}}>
            hinzugefügt · nächstes Produkt wählen
          </div>
        </div>
      </div>
    )}

    {/* ── Tab-Bar (4 Tabs) ── */}
    <div style={{display:'flex',marginBottom:14,border:`1px solid ${C.border}`,borderRadius:8,overflow:'hidden'}}>
      {TABS.map((t,i)=>(
        <button key={t.id} onClick={()=>setTab(t.id)}
          style={{flex:1,padding:'9px 2px',fontSize:10,fontWeight:tab===t.id?600:400,
            background:tab===t.id?`${C.water}18`:'transparent',
            color:tab===t.id?C.water:C.muted,border:'none',
            borderRight:i<TABS.length-1?`1px solid ${C.border}`:'none',
            letterSpacing:0.2}}>
          {t.l}
        </button>
      ))}
    </div>

    {/* ══════════════════════════ SUCHE ════════════════════════════════════ */}
    {tab==='suche'&&<>
      {!selProd?<>
        <div style={{display:'flex',gap:8,marginBottom:8}}>
          <input ref={searchRef} style={{...ST.inp,marginBottom:0,flex:1}}
            placeholder="Apfel, Joghurt, Haferflocken…"
            value={searchQ} autoComplete="off"
            onChange={e=>{setSQ(e.target.value);doSearch(e.target.value);}}
            onKeyDown={e=>e.key==='Enter'&&doSearch(searchQ)}/>
          <button onClick={()=>liveScanning ? stopLiveScan() : startLiveScan()}
            style={{background:liveScanning?`${C.danger}20`:`${C.water}20`,
              border:`1px solid ${liveScanning?C.danger+'40':C.water+'40'}`,
              borderRadius:8,padding:'0 14px',color:liveScanning?C.danger:C.water,fontSize:20,
              flexShrink:0,cursor:'pointer'}}>{liveScanning?'✕':'📷'}</button>
        </div>

        {/* ── Live-Scanner: Vollbild, damit die Kamera mittig sitzt ── */}
        {liveScanning&&ReactDOM.createPortal(
          <div role="dialog" aria-label="Barcode scannen" style={{position:'fixed',inset:0,zIndex:9999,
            background:'#000',display:'flex',flexDirection:'column',alignItems:'center',
            justifyContent:'center',gap:18,
            padding:'env(safe-area-inset-top) 16px env(safe-area-inset-bottom)'}}>
            <div style={{position:'relative',width:'100%',maxWidth:480,aspectRatio:'3/4',
              maxHeight:'68vh',borderRadius:14,overflow:'hidden',background:'#000'}}>
              <video ref={liveVideoRef} playsInline muted autoPlay
                style={{width:'100%',height:'100%',objectFit:'cover',display:'block'}}/>
              {/* Zielrahmen */}
              <div style={{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',pointerEvents:'none'}}>
                <div style={{width:'78%',aspectRatio:'1/1',maxHeight:'70%',border:`2px solid ${C.water}`,borderRadius:10,
                  boxShadow:`0 0 0 2000px rgba(0,0,0,0.45)`}}/>
              </div>
            </div>
            <div style={{fontSize:13,color:'#fff',opacity:0.85,textAlign:'center'}}>
              Barcode in den Rahmen halten, Richtung egal, etwa 15 cm Abstand
            </div>
            <button onClick={stopLiveScan} style={{...ST.btn(C.water),maxWidth:320}}>Abbrechen</button>
            <button onClick={()=>{stopLiveScan(); setScanE('Barcode-Nummer unten eintippen 👇');}}
              style={{background:'none',border:'none',color:'#fff',opacity:0.7,fontSize:13,
                textDecoration:'underline',cursor:'pointer'}}>Nummer selbst eingeben</button>
          </div>, document.body)}
        {liveScanErr&&<div style={{fontSize:11,color:C.danger,marginBottom:8,padding:'8px 10px',
          background:`${C.danger}14`,borderRadius:6}}>{liveScanErr}</div>}

        {scanErr&&<div style={{fontSize:11,color:scanErr.startsWith('⏳')?C.muted:C.danger,
          marginBottom:8,padding:'8px 10px',
          background:scanErr.startsWith('⏳')?`${C.muted}14`:`${C.danger}14`,
          borderRadius:6,whiteSpace:'pre-line'}}>{scanErr}</div>}
        {/* EAN-Schnelleingabe: erscheint automatisch nach fehlgeschlagenem Scan */}
        {(scanManual || scanErr.includes('eintippen')) && !selProd && (
          <div style={{marginBottom:10}}>
            <label style={ST.lbl}>Barcode-Nummer (EAN) eingeben</label>
            <div style={{display:'flex',gap:8}}>
              <input style={{...ST.inp,marginBottom:0,flex:1,fontFamily:'monospace'}}
                type="number" inputMode="numeric" placeholder="z.B. 4388860678727"
                value={scanManual} onChange={e=>setScanManual(e.target.value)}
                onKeyDown={async e=>{
                  if(e.key==='Enter'&&scanManual.trim()){
                    setScanE('⏳ Produkt wird gesucht…');
                    const code=scanManual.trim();
                    let json=null;
                    try{const r=await fetch(`https://de.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,product_quantity_unit`);const j=await r.json();if(j.status===1&&j.product?.product_name)json=j;}catch(e2){}
                    if(!json){try{const r=await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,product_quantity_unit`);const j=await r.json();if(j.status===1&&j.product?.product_name)json=j;}catch(e3){}}
                    setScanE('');
                    if(json){const p=json.product;pickProduct({name:p.product_name.trim(),brand:(p.brands||'').split(',')[0].trim(),isLiq:(p.product_quantity_unit||'').toLowerCase().includes('ml'),kcal:0,nutriments:p.nutriments||{},pqu:p.product_quantity_unit||''});setScanManual('');}
                    else setScanE(`❌ EAN ${code} nicht gefunden — bitte manuell eingeben.`);
                  }
                }}/>
              <button onClick={async ()=>{
                if(!scanManual.trim())return;
                setScanE('⏳ Produkt wird gesucht…');
                const code=scanManual.trim();
                let json=null;
                try{const r=await fetch(`https://de.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,product_quantity_unit`);const j=await r.json();if(j.status===1&&j.product?.product_name)json=j;}catch(e2){}
                if(!json){try{const r=await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,nutriments,product_quantity_unit`);const j=await r.json();if(j.status===1&&j.product?.product_name)json=j;}catch(e3){}}
                setScanE('');
                if(json){const p=json.product;pickProduct({name:p.product_name.trim(),brand:(p.brands||'').split(',')[0].trim(),isLiq:(p.product_quantity_unit||'').toLowerCase().includes('ml'),kcal:0,nutriments:p.nutriments||{},pqu:p.product_quantity_unit||''});setScanManual('');}
                else setScanE(`❌ EAN ${code} nicht gefunden — bitte manuell eingeben.`);
              }} style={{background:C.water,color:C.bg,border:'none',borderRadius:8,
                padding:'0 14px',fontSize:13,fontWeight:600,cursor:'pointer',flexShrink:0}}>
                Suchen
              </button>
            </div>
          </div>
        )}
        {loading&&<div style={{fontSize:11,color:C.muted,marginBottom:6,display:'flex',alignItems:'center',gap:6}}>
          <span style={{display:'inline-block',width:10,height:10,borderRadius:'50%',
            border:`2px solid ${C.water}`,borderTopColor:'transparent',
            animation:'spin 0.7s linear infinite'}}/>
          Suche in OpenFoodFacts…
        </div>}
        <div style={{maxHeight:320,overflowY:'auto',WebkitOverflowScrolling:'touch'}}>
          {/* ── Lokale Treffer (sofort, aus interner DB) ── */}
          {localRes.length>0&&<>
            <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',
              marginBottom:6,marginTop:2,display:'flex',alignItems:'center',gap:6}}>
              <span style={{width:6,height:6,borderRadius:'50%',background:C.success,display:'inline-block',flexShrink:0}}/>
              Generische Einträge (Schätzwerte)
            </div>
            {localRes.map(item=>{
              const portions = getPortionsForProduct({name:item.n, cat:item.cat, liq:item.liq});
              const defaultPortion = portions[0];
              return (
                <button key={'loc_'+item.n} onClick={()=>pickLocalProduct(item)}
                  style={{width:'100%',background:`${C.success}08`,border:`1px solid ${C.success}25`,
                    borderRadius:8,padding:'10px 12px',textAlign:'left',marginBottom:5,display:'block',cursor:'pointer'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start'}}>
                    <div style={{fontSize:13,fontWeight:500,color:C.text,overflow:'hidden',
                      textOverflow:'ellipsis',whiteSpace:'nowrap',flex:1,paddingRight:8}}>{item.n}</div>
                    <span style={{fontSize:10,color:C.success,flexShrink:0,fontWeight:500,
                      background:`${C.success}15`,borderRadius:4,padding:'1px 5px'}}>lokal</span>
                  </div>
                  <div style={{display:'flex',gap:8,marginTop:3,flexWrap:'wrap',alignItems:'center'}}>
                    {defaultPortion&&<span style={{fontSize:10,color:C.muted,background:`${C.border}60`,
                      borderRadius:4,padding:'1px 5px'}}>{defaultPortion.label}</span>}
                    <span style={{fontSize:10,color:C.accent,fontWeight:500}}>
                      {item.per100.kcal} kcal/100{item.liq?'ml':'g'}
                    </span>
                    <span style={{fontSize:10,color:C.sport}}>{item.per100.protein}g P</span>
                    <span style={{fontSize:10,color:C.water}}>{item.per100.carbs}g KH</span>
                    <span style={{fontSize:10,color:C.mood}}>{item.per100.fat}g F</span>
                  </div>
                </button>
              );
            })}
            {results.length>0&&<div style={{fontSize:10,color:C.hint,letterSpacing:0.8,
              textTransform:'uppercase',marginBottom:6,marginTop:8,display:'flex',alignItems:'center',gap:6}}>
              <span style={{width:6,height:6,borderRadius:'50%',background:C.water,display:'inline-block',flexShrink:0}}/>
              Markenprodukte (OpenFoodFacts)
            </div>}
            {results.length>0&&<OffQuelle/>}
          </>}
          {/* ── OpenFoodFacts-Treffer ── */}
          {results.map(r=>(
            <button key={(r.code||'')+r.name} onClick={()=>pickProduct(r)}
              style={{width:'100%',background:C.cardAlt,border:`1px solid ${C.border}`,
                borderRadius:8,padding:'10px 12px',textAlign:'left',marginBottom:5,display:'block',cursor:'pointer'}}>
              <div style={{fontSize:13,fontWeight:500,color:C.text,overflow:'hidden',
                textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.name}</div>
              <div style={{display:'flex',justifyContent:'space-between',marginTop:2}}>
                <span style={{fontSize:11,color:C.muted}}>{r.brand||'—'}</span>
                {r.kcal>0&&<span style={{fontSize:11,color:C.accent,fontWeight:500}}>
                  {r.kcal} kcal/100{r.isLiq?'ml':'g'}</span>}
              </div>
            </button>
          ))}
        </div>
        {searchQ.length>0&&results.length===0&&localRes.length===0&&!loading&&(
          <div style={{fontSize:12,color:C.muted,textAlign:'center',padding:'12px 0'}}>Keine Treffer</div>)}
        {searchQ.length===0&&(
          <div style={{fontSize:11,color:C.hint,textAlign:'center',padding:'10px 0',lineHeight:1.8}}>
            Produktname tippen oder Barcode scannen</div>)}
      </>:<>
        {/* ── Produkt-Detailansicht ── */}
        <div ref={produktRef} style={{...ST.card,marginBottom:12,background:C.cardAlt,padding:'12px 14px'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start'}}>
            <div style={{flex:1,minWidth:0,paddingRight:8}}>
              <div style={{fontSize:14,fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',
                whiteSpace:'nowrap'}}>{selProd.name}</div>
              {selProd.brand&&<div style={{fontSize:11,color:C.muted,marginTop:1}}>{selProd.brand}</div>}
            </div>
            <button onClick={()=>{setSel(null);setScanE('');setScanManual('');}}
              style={{background:'none',border:'none',color:C.muted,fontSize:20,padding:0,
                cursor:'pointer',flexShrink:0}}>✕</button>
          </div>
        </div>
        <label style={ST.lbl}>Menge</label>
        <div style={{display:'flex',gap:8,marginBottom:8}}>
          <input style={{...ST.inp,marginBottom:0,flex:1}} type="number" inputMode="numeric"
            value={qty} onChange={e=>setQty(e.target.value)}/>
          <div style={{display:'flex',border:`1px solid ${C.border}`,borderRadius:8,overflow:'hidden',flexShrink:0}}>
            {['g','ml'].map(u=>(
              <button key={u} onClick={()=>setUnit(u)}
                style={{padding:'0 14px',background:unit===u?`${C.water}20`:'transparent',
                  color:unit===u?C.water:C.muted,border:'none',fontSize:13,
                  fontWeight:unit===u?600:400,cursor:'pointer'}}>{u}</button>
            ))}
          </div>
        </div>
        <div style={{display:'flex',gap:6,marginBottom:14,flexWrap:'wrap'}}>
          {presets.map(q=>(
            <button key={q} onClick={()=>setQty(String(q))}
              style={{padding:'4px 12px',borderRadius:6,fontSize:12,cursor:'pointer',
                border:`1px solid ${+qty===q?C.water:C.border}`,
                background:+qty===q?`${C.water}18`:'transparent',
                color:+qty===q?C.water:C.muted}}>{q}{unit}</button>
          ))}
        </div>
        {N && <NutriTable n={N}/>}

        {/* ── Ähnliche Produkte (aus derselben Suche) ── */}
        {similarProds.length>0&&(
          <div style={{marginBottom:14}}>
            <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:8}}>
              Ähnliche Produkte
            </div>
            <div style={{display:'flex',gap:6,overflowX:'auto',WebkitOverflowScrolling:'touch',
              paddingBottom:6,marginBottom:2}}>
              {similarProds.map(r=>(
                <button key={(r.code||'')+r.name} onClick={()=>pickProduct(r)}
                  style={{flexShrink:0,background:C.card,border:`1px solid ${C.border}`,
                    borderRadius:8,padding:'8px 10px',textAlign:'left',cursor:'pointer',
                    maxWidth:148,minWidth:110}}>
                  <div style={{fontSize:11,fontWeight:500,color:C.text,
                    overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                    marginBottom:2}}>{r.name}</div>
                  {r.brand&&<div style={{fontSize:10,color:C.hint,
                    overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                    marginBottom:2}}>{r.brand}</div>}
                  {r.kcal>0&&<div style={{fontSize:10,color:C.accent,fontWeight:500}}>
                    {r.kcal} kcal</div>}
                </button>
              ))}
            </div>
          </div>
        )}

        {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
        {meldung}
        <button style={ST.btn(C.water)} onClick={saveProduct}>Eintragen</button>
      </>}
    </>}

    {/* ══════════════════════════ VERLAUF ══════════════════════════════════ */}
    {tab==='verlauf'&&<>
      {foodHistory.length===0?(
        <div style={{textAlign:'center',padding:'28px 16px',color:C.hint,lineHeight:1.9}}>
          <div style={{fontSize:28,marginBottom:8}}>🍽️</div>
          <div style={{fontSize:12,color:C.muted}}>Noch keine Einträge gespeichert.</div>
          <div style={{fontSize:11,marginTop:4}}>
            Trage zuerst Produkte über den Suche-Tab ein.
          </div>
        </div>
      ):(
        <>
          <div style={{fontSize:11,color:C.hint,marginBottom:10,lineHeight:1.6,
            padding:'7px 10px',background:C.cardAlt,borderRadius:7,
            border:`1px solid ${C.border}`}}>
            💡 Tippe auf ein Produkt, um es mit gleicher Menge sofort einzutragen.
          </div>
          <div style={{display:'flex',flexDirection:'column',gap:5}}>
            {foodHistory.map(e=>{
              const d = e.data;
              const daysAgo = Math.round((Date.now()-e.ts)/(1000*60*60*24));
              const when = daysAgo===0?'Heute':daysAgo===1?'Gestern':`vor ${daysAgo}d`;
              return (
                <button key={e.id} onClick={()=>quickAddHistory(e)}
                  style={{width:'100%',background:C.cardAlt,border:`1px solid ${C.border}`,
                    borderRadius:8,padding:'10px 12px',textAlign:'left',cursor:'pointer',
                    display:'flex',alignItems:'center',gap:10}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:500,color:C.text,overflow:'hidden',
                      textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{d.productName}</div>
                    <div style={{display:'flex',gap:7,marginTop:3,alignItems:'center',flexWrap:'wrap'}}>
                      <span style={{fontSize:10,color:C.muted,background:`${C.border}60`,
                        borderRadius:4,padding:'1px 5px'}}>
                        {d.quantity}{d.unit}
                      </span>
                      {d.calories>0&&<span style={{fontSize:10,color:C.accent,fontWeight:600}}>
                        {d.calories} kcal</span>}
                      {d.protein>0&&<span style={{fontSize:10,color:C.sport}}>
                        {d.protein}g P</span>}
                      {d.mealTag&&<span style={{fontSize:10,color:C.muted}}>{d.mealTag}</span>}
                      <span style={{fontSize:10,color:C.hint,marginLeft:'auto'}}>{when}</span>
                    </div>
                  </div>
                  <div style={{flexShrink:0,width:30,height:30,borderRadius:7,
                    background:`${C.water}18`,border:`1px solid ${C.water}35`,
                    display:'flex',alignItems:'center',justifyContent:'center',
                    fontSize:18,color:C.water,fontWeight:300}}>+</div>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>}

    {/* ══════════════════════════ REZEPTE ════════════════════════════════════ */}
    {tab==='rezepte'&&<>
      {rezAddedMsg&&(
        <div style={{background:`${C.success}14`,border:`1px solid ${C.success}35`,
          borderRadius:8,padding:'8px 12px',marginBottom:10,
          display:'flex',alignItems:'center',gap:8}}>
          <span style={{fontSize:15,color:C.success}}>✓</span>
          <div style={{flex:1,minWidth:0}}>
            <div style={{fontSize:12,color:C.success,fontWeight:600,
              overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{rezAddedMsg}</div>
            <div style={{fontSize:10,color:C.muted,marginTop:1}}>eingetragen</div>
          </div>
        </div>
      )}
      {rezeptMode===null&&<>
        <button onClick={()=>{setRezeptMode('neu');setRezName('');setRezZutaten([]);setEditRezId(null);}}
          style={{...ST.btn(C.accent,'#0A0806'),marginBottom:14}}>
          + Neues Rezept erstellen
        </button>
        {rezepte.length===0?(
          <div style={{textAlign:'center',padding:'28px 16px',color:C.hint,lineHeight:1.9}}>
            <div style={{fontSize:28,marginBottom:8}}>📋</div>
            <div style={{fontSize:12,color:C.muted}}>Noch keine Rezepte gespeichert.</div>
            <div style={{fontSize:11,marginTop:4}}>Erstelle dein erstes Rezept aus mehreren Zutaten.</div>
          </div>
        ):(
          <div style={{display:'flex',flexDirection:'column',gap:8}}>
            {rezepte.map(rez=>(
              <div key={rez.id} style={{background:C.cardAlt,border:`1px solid ${C.border}`,borderRadius:10,padding:'12px 14px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:6}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:14,fontWeight:600,color:C.text,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{rez.name}</div>
                    <div style={{fontSize:11,color:C.muted,marginTop:2}}>
                      {rez.zutaten.length} Zutaten · {rez.gesamt.kcal} kcal
                    </div>
                  </div>
                  <div style={{display:'flex',gap:6,flexShrink:0,marginLeft:8}}>
                    <button onClick={()=>rezEditStart(rez)}
                      style={{background:`${C.border}60`,border:'none',borderRadius:6,padding:'4px 10px',
                        color:C.muted,fontSize:11,cursor:'pointer'}}>Bearb.</button>
                    <button onClick={()=>rezLoeschen(rez.id)}
                      style={{background:`${C.danger}18`,border:`1px solid ${C.danger}30`,borderRadius:6,
                        padding:'4px 10px',color:C.danger,fontSize:11,cursor:'pointer'}}>✕</button>
                  </div>
                </div>
                <div style={{display:'flex',gap:10,fontSize:11,color:C.muted,marginBottom:10,flexWrap:'wrap'}}>
                  <span style={{color:C.sport}}>{rez.gesamt.protein}g P</span>
                  <span style={{color:C.water}}>{rez.gesamt.carbs}g KH</span>
                  <span style={{color:C.mood}}>{rez.gesamt.fat}g F</span>
                  {rez.gesamt.fiber>0&&<span style={{color:C.success}}>{rez.gesamt.fiber}g Bal.</span>}
                </div>
                <div style={{fontSize:10,color:C.hint,marginBottom:10,
                  overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                  {rez.zutaten.map(z=>z.name).join(', ')}
                </div>
                <button onClick={()=>rezEintragen(rez)}
                  style={{...ST.btn(C.water),padding:'8px 0',fontSize:13}}>
                  Eintragen
                </button>
              </div>
            ))}
          </div>
        )}
      </>}

      {(rezeptMode==='neu'||rezeptMode==='edit')&&<>
        <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12}}>
          <button onClick={()=>{setRezeptMode(null);setEditRezId(null);setRezName('');setRezZutaten([]);}}
            style={{background:'none',border:'none',color:C.muted,fontSize:20,padding:0,cursor:'pointer',flexShrink:0}}>←</button>
          <div style={{fontSize:14,fontWeight:600,color:C.text}}>
            {rezeptMode==='edit'?'Rezept bearbeiten':'Neues Rezept'}
          </div>
        </div>
        <label style={ST.lbl}>Rezeptname</label>
        <input style={ST.inp} placeholder="z.B. Fitness-Bowl, Abendessen" value={rezName}
          onChange={e=>setRezName(e.target.value)}/>

        {/* Zutaten-Liste */}
        {rezZutaten.length>0&&<>
          <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:8}}>Zutaten</div>
          <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:14}}>
            {rezZutaten.map((z,i)=>(
              <div key={i} style={{background:C.cardAlt,border:`1px solid ${C.border}`,
                borderRadius:8,padding:'8px 12px',display:'flex',alignItems:'center',gap:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12,fontWeight:500,color:C.text,overflow:'hidden',
                    textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{z.name}</div>
                  <div style={{fontSize:10,color:C.accent,marginTop:2}}>{z.kcal} kcal</div>
                </div>
                <input type="number" inputMode="numeric" value={z.qtyStr !== undefined ? z.qtyStr : z.qty}
                  onChange={e=>rezUpdateQty(i,e.target.value)}
                  style={{width:60,padding:'4px 6px',background:C.card,border:`1px solid ${C.border}`,
                    borderRadius:6,color:C.text,fontSize:12,textAlign:'center'}}/>
                <span style={{fontSize:11,color:C.muted,minWidth:16}}>{z.unit}</span>
                <button onClick={()=>setRezZutaten(prev=>prev.filter((_,idx)=>idx!==i))}
                  style={{background:'none',border:'none',color:C.danger,fontSize:16,
                    cursor:'pointer',padding:0,flexShrink:0}}>✕</button>
              </div>
            ))}
          </div>
          {/* Gesamtnährwerte Live-Vorschau */}
          {(()=>{const g=rezGesamt();return(
            <div style={{background:`${C.accent}10`,border:`1px solid ${C.accent}25`,
              borderRadius:8,padding:'10px 12px',marginBottom:14}}>
              <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:6}}>Gesamt</div>
              <div style={{display:'flex',gap:12,flexWrap:'wrap',fontSize:12}}>
                <span style={{color:C.accent,fontWeight:700}}>{g.kcal} kcal</span>
                <span style={{color:C.sport}}>{g.protein}g Protein</span>
                <span style={{color:C.water}}>{g.carbs}g KH</span>
                <span style={{color:C.mood}}>{g.fat}g Fett</span>
                {g.fiber>0&&<span style={{color:C.success}}>{g.fiber}g Bal.</span>}
              </div>
            </div>
          );})()}
        </>}

        {/* Zutat suchen */}
        <label style={ST.lbl}>Zutat hinzufügen</label>
        <input style={{...ST.inp,marginBottom:8}} placeholder="Produkt suchen…"
          value={rezSuchQ} autoComplete="off"
          onChange={e=>{setRezSuchQ(e.target.value);rezDoSearch(e.target.value);}}/>
        {rezLoading&&<div style={{fontSize:11,color:C.muted,marginBottom:6,display:'flex',alignItems:'center',gap:6}}>
          <span style={{display:'inline-block',width:10,height:10,borderRadius:'50%',
            border:`2px solid ${C.water}`,borderTopColor:'transparent',
            animation:'spin 0.7s linear infinite'}}/>
          Suche…
        </div>}
        <div style={{maxHeight:240,overflowY:'auto',WebkitOverflowScrolling:'touch',marginBottom:12}}>
          {/* Lokale Treffer */}
          {rezLocalRes.length>0&&<>
            <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',
              marginBottom:6,display:'flex',alignItems:'center',gap:6}}>
              <span style={{width:6,height:6,borderRadius:'50%',background:C.success,display:'inline-block',flexShrink:0}}/>
              Generische Einträge
            </div>
            {rezLocalRes.map(item=>{
              const portions = getPortionsForProduct({name:item.n, cat:item.cat, liq:item.liq});
              const defP = portions[0];
              return (
                <button key={'rloc_'+item.n} onClick={()=>rezAddLocalZutat(item)}
                  style={{width:'100%',background:`${C.success}08`,border:`1px solid ${C.success}25`,
                    borderRadius:8,padding:'9px 12px',textAlign:'left',marginBottom:4,display:'block',cursor:'pointer'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start'}}>
                    <div style={{fontSize:13,fontWeight:500,color:C.text,overflow:'hidden',
                      textOverflow:'ellipsis',whiteSpace:'nowrap',flex:1,paddingRight:8}}>{item.n}</div>
                    <span style={{fontSize:10,color:C.success,flexShrink:0,fontWeight:500,
                      background:`${C.success}15`,borderRadius:4,padding:'1px 5px'}}>lokal</span>
                  </div>
                  <div style={{display:'flex',gap:8,marginTop:3,flexWrap:'wrap',alignItems:'center'}}>
                    {defP&&<span style={{fontSize:10,color:C.muted,background:`${C.border}60`,
                      borderRadius:4,padding:'1px 5px'}}>{defP.label}</span>}
                    <span style={{fontSize:10,color:C.accent,fontWeight:500}}>{item.per100.kcal} kcal/100{item.liq?'ml':'g'}</span>
                    <span style={{fontSize:10,color:C.sport}}>{item.per100.protein}g P</span>
                    <span style={{fontSize:10,color:C.water}}>{item.per100.carbs}g KH</span>
                    <span style={{fontSize:10,color:C.mood}}>{item.per100.fat}g F</span>
                  </div>
                </button>
              );
            })}
            {rezResults.length>0&&<div style={{fontSize:10,color:C.hint,letterSpacing:0.8,
              textTransform:'uppercase',marginBottom:6,marginTop:8,display:'flex',alignItems:'center',gap:6}}>
              <span style={{width:6,height:6,borderRadius:'50%',background:C.water,display:'inline-block',flexShrink:0}}/>
              Markenprodukte
            </div>}
          </>}
          {/* OpenFoodFacts */}
          {rezResults.length>0&&<OffQuelle/>}
          {rezResults.map(r=>(
            <button key={(r.code||'')+r.name} onClick={()=>rezAddZutat(r,100)}
              style={{width:'100%',background:C.cardAlt,border:`1px solid ${C.border}`,
                borderRadius:8,padding:'9px 12px',textAlign:'left',marginBottom:4,display:'block',cursor:'pointer'}}>
              <div style={{fontSize:13,fontWeight:500,color:C.text,overflow:'hidden',
                textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.name}</div>
              <div style={{display:'flex',justifyContent:'space-between',marginTop:2}}>
                <span style={{fontSize:11,color:C.muted}}>{r.brand||'—'}</span>
                {r.kcal>0&&<span style={{fontSize:11,color:C.accent,fontWeight:500}}>{r.kcal} kcal/100g</span>}
              </div>
            </button>
          ))}
          {rezSuchQ.length>0&&rezResults.length===0&&rezLocalRes.length===0&&!rezLoading&&(
            <div style={{fontSize:12,color:C.muted,textAlign:'center',padding:'10px 0'}}>Keine Treffer</div>
          )}
        </div>

        <div style={{display:'flex',gap:8,marginTop:4}}>
          <button onClick={()=>rezSpeichern(false)}
            disabled={!rezName.trim()||rezZutaten.length===0}
            style={{...ST.outbtn(C.accent),flex:1,
              opacity:(!rezName.trim()||rezZutaten.length===0)?0.4:1}}>
            Speichern
          </button>
          <button onClick={()=>rezSpeichern(true)}
            disabled={!rezName.trim()||rezZutaten.length===0}
            style={{...ST.btn(C.water),flex:1,
              opacity:(!rezName.trim()||rezZutaten.length===0)?0.4:1}}>
            Speichern + Eintragen
          </button>
        </div>
      </>}
    </>}

    {/* ══════════════════════════ WASSER ═══════════════════════════════════ */}
    {tab==='wasser'&&<>
      <label style={ST.lbl}>Wasser ({vU})</label>
      <input style={ST.inp} type="number" inputMode="decimal" placeholder="0"
        value={wasserText} onChange={e=>{ setWasserText(e.target.value); setW(Math.max(0,vEin(e.target.value)||0)); }}/>
      <div style={{display:'flex',gap:6,marginBottom:14,flexWrap:'wrap'}}>
        {(IMP?[8,12,16,20,24,32]:[150,200,250,330,500,750,1000]).map(menge=>{ const an=water===vEin(menge); return (
          <button key={menge} onClick={()=>{ setW(vEin(menge)); setWasserText(String(menge)); }}
            style={{padding:'5px 10px',borderRadius:6,fontSize:12,cursor:'pointer',
              border:`1px solid ${an?C.water:C.border}`,
              background:an?`${C.water}18`:'transparent',
              color:an?C.water:C.muted}}>{menge}</button>
        ); })}
      </div>
      <label style={ST.lbl}>Ernährungsqualität — {mealQ}/5</label>
      <input type="range" min="1" max="5" value={mealQ}
        onChange={e=>setMQ(+e.target.value)} style={ST.sld(C.water)}/>
      <label style={ST.lbl}>Kalorien (optional)</label>
      <input style={ST.inp} type="number" inputMode="numeric" placeholder="optional"
        value={cal} onChange={e=>setCal(e.target.value)}/>
      <label style={ST.lbl}>Notiz</label>
      <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setNote(e.target.value)}/>
      {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
      {meldung}
      <button style={ST.btn(C.water)} onClick={saveWasser}>Speichern</button>
    </>}

    {/* ══════════════════════════ MANUELL ══════════════════════════════════ */}
    {tab==='manuell'&&<>
      <label style={ST.lbl}>Produktname</label>
      <input style={ST.inp} placeholder="z.B. Hausgemachte Pizza"
        value={mName} onChange={e=>setMN(e.target.value)}/>
      <div style={{fontSize:10,color:C.muted,letterSpacing:0.7,marginBottom:10}}>Alle Werte pro 100g / 100ml</div>
      <div style={ST.grid2}>
        {[['kcal / 100g',mKcal,setMK,'250'],['Eiweiß (g)',mProt,setMP,'12'],
          ['Kohlenhydrate (g)',mCarb,setMC,'30'],['davon Zucker (g)',mSugar,setMSu,'5'],
          ['Fett (g)',mFat,setMF,'8'],['ges. Fettsäuren (g)',mSatFat,setMSF,'2'],
          ['Ballaststoffe (g)',mFiber,setMFi,'3'],['Salz (g)',mSalt,setMSa,'0.5'],
        ].map(([l,v,fn,ph])=>(
          <div key={l}>
            <label style={ST.lbl}>{l}</label>
            <input style={ST.inp} type="number" inputMode="decimal" placeholder={ph}
              value={v} onChange={e=>fn(e.target.value)}/>
          </div>
        ))}
      </div>
      <label style={ST.lbl}>Menge</label>
      <div style={{display:'flex',gap:8,marginBottom:14}}>
        <input style={{...ST.inp,marginBottom:0,flex:1}} type="number" inputMode="numeric"
          value={mQty} onChange={e=>setMQ2(e.target.value)}/>
        <div style={{display:'flex',border:`1px solid ${C.border}`,borderRadius:8,overflow:'hidden',flexShrink:0}}>
          {['g','ml'].map(u=>(
            <button key={u} onClick={()=>setMU(u)}
              style={{padding:'0 14px',background:mUnit===u?`${C.water}20`:'transparent',
                color:mUnit===u?C.water:C.muted,border:'none',fontSize:13,
                fontWeight:mUnit===u?600:400,cursor:'pointer'}}>{u}</button>
          ))}
        </div>
      </div>
      <label style={ST.lbl}>Notiz</label>
      <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setNote(e.target.value)}/>
      {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
      {meldung}
      <button style={ST.btn(C.water)} onClick={saveManuell}>Eintragen</button>
    </>}
  </>;
}


function SchlafForm({ add, initialData, onSave, onClose, dismissed, onDismiss, onSaved }) {
  const [hours,setH]=useState(initialData?initialData.hours:7.5); const [quality,setQ]=useState(initialData?initialData.quality:3); const [note,setN]=useState(initialData?initialData.note||'':'');
  const [beruehrt,setB]=useState(initialData?{hours:1,quality:1}:{});
  const anf=k=>({onPointerUp:()=>setB(b=>({...b,[k]:1})),onKeyDown:()=>setB(b=>({...b,[k]:1}))});
  const komplett=beruehrt.hours&&beruehrt.quality;
  const qualLabel=['Sehr schlecht','Schlecht','Ok','Gut','Sehr gut'];
  const [date,setDate]=useNewDate();
  const tip = useTip('schlaf', dismissed);
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}
    <label style={ST.lbl}>Schlafdauer — {beruehrt.hours?hours+' Stunden':'noch offen'}</label>
    <input type="range" min="2" max="12" step="0.5" value={hours} onChange={e=>{setH(+e.target.value);setB(b=>({...b,hours:1}));}} {...anf('hours')} style={{...ST.sld(C.sleep),opacity:beruehrt.hours?1:0.5}} />
    <label style={ST.lbl}>Qualität — {beruehrt.quality?quality+'/5 · '+qualLabel[quality-1]:'noch offen'}
      <TipTooltip text="Schlafqualität berücksichtigt: Einschlafdauer, Durchschlafen, Erholung beim Aufwachen."/>
    </label>
    <input type="range" min="1" max="5" value={quality} onChange={e=>{setQ(+e.target.value);setB(b=>({...b,quality:1}));}} {...anf('quality')} style={{...ST.sld(C.sleep),opacity:beruehrt.quality?1:0.5}} />
    {!komplett&&<div style={{fontSize:12,color:C.hint,marginBottom:10}}>Beide Regler antippen, dann kannst du speichern.</div>}
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)} />
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    <button style={{...ST.btn(C.sleep,'#EAE0D0'),opacity:komplett?1:0.4}} disabled={!komplett} onClick={()=>{ const d={hours,quality,note}; if(onSave){onSave(d);}else{add('schlaf',d,date);onSaved?.('Schlaf',C.sleep);} }}>Speichern</button>
  </>;
}

function SchrittForm({ add, initialData, onSave, onClose, dismissed, onDismiss, onSaved }) {
  const [ok,meldung]=usePruefung();
  const [steps,setS]=useState(initialData?String(initialData.steps):''); const [note,setN]=useState(initialData?initialData.note||'':'');
  const [date,setDate]=useNewDate();
  const tip = useTip('schritte', dismissed);
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}
    <label style={ST.lbl}>Schritte
      <TipTooltip text="Setz dir ein Schrittziel, das zu deinem Alltag passt. 10.000 ist kein medizinischer Grenzwert."/>
    </label>
    <input style={ST.inp} type="number" inputMode="numeric" placeholder="8000" value={steps} onChange={e=>setS(e.target.value)} />
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)} />
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {meldung}
    <button style={ST.btn(C.steps,'#EAE0D0')} onClick={()=>{ if(!steps)return; if(!ok([['Schritte',steps,0,100000]]))return; const d={steps:+steps,note}; if(onSave){onSave(d);}else{add('schritte',d,date);onSaved?.('Schritte',C.steps);} }}>Speichern</button>
  </>;
}



// ── HerzForm ──────────────────────────────────────────────────────────────────
function classifyHR(bpm) {
  if(bpm<40)  return {label:'Stark bradykard',  color:'#B87060'};
  if(bpm<60)  return {label:'Bradykardie',       color:'#D0A060'};
  if(bpm<=100)return {label:'Normal',            color:'#7A9A7A'};
  if(bpm<=120)return {label:'Erhöht',            color:'#D0A060'};
  return             {label:'Tachykardie',       color:'#B87060'};
}
function HerzForm({ add, initialData, onSave, onClose, dismissed, onDismiss, onSaved }) {
  const [ok,meldung]=usePruefung();
  const ctx=['Ruhe','Nach Sport','Aufwachen','Sonstiges'];
  const [bpm,setBpm]=useState(initialData?String(initialData.bpm):'');
  const [context,setCtx]=useState(initialData?.context||'Ruhe');
  const [note,setN]=useState(initialData?.note||'');
  const [date,setDate]=useNewDate();
  const tip = useTip('herz', dismissed);
  const cls=bpm&&(context==='Ruhe'||context==='Aufwachen')?classifyHR(+bpm):null;
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData&&<DatePickerField value={date} onChange={setDate}/>}
    <label style={ST.lbl}>Herzfrequenz (bpm)
      <TipTooltip text="Miss den Ruhepuls immer unter gleichen Bedingungen: morgens nach dem Aufwachen, vor dem Aufstehen. Konsistenz ist wichtiger als absolute Genauigkeit."/>
    </label>
    <input style={ST.inp} type="number" inputMode="numeric" placeholder="72" value={bpm} onChange={e=>setBpm(e.target.value)}/>
    {cls&&<div style={{fontSize:12,color:cls.color,marginTop:-8,marginBottom:12,fontWeight:500}}>{cls.label}</div>}
    {bpm&&!cls&&<div style={{fontSize:11,color:C.muted,marginTop:-8,marginBottom:12}}>Die Einstufung gilt nur für Ruhepuls und Aufwachen.</div>}
    <label style={ST.lbl}>Kontext</label>
    <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:14}}>
      {ctx.map(t=><button key={t} onClick={()=>setCtx(t)} style={{padding:'5px 12px',borderRadius:6,fontSize:12,border:`1px solid ${context===t?C.heart:C.border}`,background:context===t?`${C.heart}18`:'transparent',color:context===t?C.heart:C.muted}}>{t}</button>)}
    </div>
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)}/>
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {meldung}
    <button style={ST.btn(C.heart)} onClick={()=>{if(!bpm)return;if(!ok([['Puls (bpm)',bpm,25,250]]))return;const d={bpm:+bpm,context,category:cls?.label||'',note};if(onSave){onSave(d);}else{add('herz',d,date);onSaved?.('Herzfrequenz',C.heart);}}}>Speichern</button>
  </>;
}

// ── BlutdruckForm ─────────────────────────────────────────────────────────────
function classifyBP(sys,dia) {
  if(sys<120&&dia<80)  return {label:'Optimal',         color:'#7A9A7A'};
  if(sys<130&&dia<85)  return {label:'Normal',           color:'#7A9A7A'};
  if(sys<140&&dia<90)  return {label:'Hoch-Normal',      color:'#A09A60'};
  if(sys<160&&dia<100) return {label:'Hypertonie Grad 1',color:'#D0A060'};
  if(sys<180&&dia<110) return {label:'Hypertonie Grad 2',color:'#C07050'};
  return                      {label:'Hypertonie Grad 3',color:'#B87060'};
}
function BlutdruckForm({ add, initialData, onSave, onClose, dismissed, onDismiss, onSaved }) {
  const [ok,meldung]=usePruefung();
  const [sys,setSys]=useState(initialData?String(initialData.sys):'');
  const [dia,setDia]=useState(initialData?String(initialData.dia):'');
  const [pulse,setPulse]=useState(initialData?.pulse?String(initialData.pulse):'');
  const [note,setN]=useState(initialData?.note||'');
  const [date,setDate]=useNewDate();
  const tip = useTip('blutdruck', dismissed);
  const cls=(sys&&dia)?classifyBP(+sys,+dia):null;
  return <>
    <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>
    {!initialData&&<DatePickerField value={date} onChange={setDate}/>}
    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
      <div>
        <label style={ST.lbl}>Systolisch
          <TipTooltip text="Der höhere Wert — Druck beim Herzschlag. Optimal: unter 120 mmHg."/>
        </label>
        <input style={ST.inp} type="number" inputMode="numeric" placeholder="120" value={sys} onChange={e=>setSys(e.target.value)}/>
      </div>
      <div>
        <label style={ST.lbl}>Diastolisch
          <TipTooltip text="Der niedrigere Wert — Druck zwischen den Herzschlägen. Optimal: unter 80 mmHg."/>
        </label>
        <input style={ST.inp} type="number" inputMode="numeric" placeholder="80" value={dia} onChange={e=>setDia(e.target.value)}/>
      </div>
    </div>
    {cls&&<div style={{fontSize:12,color:cls.color,marginTop:-8,marginBottom:12,fontWeight:500}}>{cls.label}</div>}
    <label style={ST.lbl}>Puls (optional)</label>
    <input style={ST.inp} type="number" inputMode="numeric" placeholder="70" value={pulse} onChange={e=>setPulse(e.target.value)}/>
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)}/>
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {meldung}
    <button style={ST.btn(C.bp)} onClick={()=>{if(!sys||!dia)return;if(!ok([['Systolisch',sys,50,260],['Diastolisch',dia,30,180],['Puls',pulse,25,250]], +sys<=+dia?'Der obere Wert muss höher sein als der untere.':''))return;const d={sys:+sys,dia:+dia,pulse:pulse?+pulse:null,classification:cls?.label||'',note};if(onSave){onSave(d);}else{add('blutdruck',d,date);onSaved?.('Blutdruck',C.bp);}}}>Speichern</button>
  </>;
}

// ── KoerpermassForm ────────────────────────────────────────────────────────────
function KoerpermassForm({ add, initialData, onSave, onClose, onSaved, dismissed, onDismiss }) {
  const [ok,meldung]=usePruefung();
  const [taille,setT]=useState(initialData?String(initialData.taille ? lAnz(initialData.taille) : ''):'');
  const [hufte,setH]=useState(initialData?String(initialData.hufte ? lAnz(initialData.hufte) : ''):'');
  const [brust,setBr]=useState(initialData?String(initialData.brust ? lAnz(initialData.brust) : ''):'');
  const [arm,setAr]=useState(initialData?String(initialData.arm ? lAnz(initialData.arm) : ''):'');
  const [note,setN]=useState(initialData?.note||'');
  const [date,setDate]=useNewDate();
  const tip = useTip('koerpermass', dismissed);
  const whr=(taille&&hufte)?+(+taille/+hufte).toFixed(2):null;
  const sexW=store.get('settings')?.sex;
  const whrGrenze=sexW==='m'?0.90:sexW==='f'?0.85:null;
  const whrLabel=whr?(whrGrenze==null?'Erhöht ab 0,90 (Männer) bzw. 0,85 (Frauen)':whr<whrGrenze?'Gut':'Erhöhtes Risiko'):null;
  const whrFarbe=whr&&whrGrenze!=null?(whr<whrGrenze?C.success:C.danger):C.muted;
  return <>
    {!initialData && <TipBanner tip={tip} dismissed={dismissed} onDismiss={onDismiss}/>}
    {!initialData&&<DatePickerField value={date} onChange={setDate}/>}
    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
      {[[`Taille (${lU})`,taille,setT],[`Hüfte (${lU})`,hufte,setH],[`Brust (${lU})`,brust,setBr],[`Arm (${lU})`,arm,setAr]].map(([l,v,fn])=>(
        <div key={l}>
          <label style={ST.lbl}>{l}</label>
          <input style={ST.inp} type="number" step="0.1" inputMode="decimal" placeholder="—" value={v} onChange={e=>fn(e.target.value)}/>
        </div>
      ))}
    </div>
    {whr&&<div style={{fontSize:12,color:whrFarbe,marginTop:-8,marginBottom:12}}>WHR {whr} — {whrLabel}</div>}
    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setN(e.target.value)}/>
    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {meldung}
    <button style={ST.btn(C.mass,'#EAE0D0')} onClick={()=>{
      if(!taille&&!hufte&&!brust&&!arm)return;
      if(!ok([[`Taille (${lU})`,taille,lAnz(30),lAnz(300)],[`Hüfte (${lU})`,hufte,lAnz(30),lAnz(300)],[`Brust (${lU})`,brust,lAnz(30),lAnz(300)],[`Arm (${lU})`,arm,lAnz(10),lAnz(100)]]))return;
      const d={taille:taille?lBleibt(taille,initialData?.taille):null,hufte:hufte?lBleibt(hufte,initialData?.hufte):null,brust:brust?lBleibt(brust,initialData?.brust):null,arm:arm?lBleibt(arm,initialData?.arm):null,whr,note};
      if(onSave){onSave(d);}else{add('koerpermass',d,date);onSaved?.('Körpermaße',C.mass);}
    }}>Speichern</button>
  </>;
}

// ══════════════════════════════════════════════════════════════════════════════
// ZYKLUS-TRACKING
//
// Datenstruktur je Tages-Eintrag (type: 'zyklus'):
// {
//   phase:       'menstruation'|'follikulaer'|'ovulation'|'luteal'|null
//   blutung:     0–4  (0=keine, 1=leicht, 2=mittel, 3=stark, 4=sehr stark)
//   bbt:         number|null     — Basaltemperatur °C
//   lh_test:     'negativ'|'positiv'|null
//   zervix:      'trocken'|'cremig'|'wässrig'|'spinnbar'|null
//   symptome:    string[]        — aus ZYKLUS_SYMPTOME
//   zyklusTag:   number|null     — berechneter Tag im aktuellen Zyklus
//   note:        string
//   quelle:      'manual'|'apple_health'|'google_fit'|'flo'|'clue'|'import'
// }
//
// Sync-Quellen (Adapter-Architektur):
//   Apple HealthKit → XML Export → parseApple() erweitert
//   Google Health Connect → JSON Export → parseGoogleFit() erweitert
//   Flo Health → CSV Export → parseFlo() (neu)
//   Clue → CSV Export → parseClue() (neu)
//   Manuell → ZyklusForm
// ══════════════════════════════════════════════════════════════════════════════

const ZYKLUS_PHASEN = [
  { id:'menstruation', label:'Menstruation', color:'#C87A9A', icon:'🩸' },
  { id:'follikulaer',  label:'Follikulär',   color:'#D4A86A', icon:'🌱' },
  { id:'ovulation',    label:'Ovulation',    color:'#7AB48A', icon:'⭐' },
  { id:'luteal',       label:'Luteal',       color:'#9A8AB4', icon:'🌙' },
];

const ZYKLUS_BLUTUNG = ['Keine','Leicht','Mittel','Stark','Sehr stark'];

const ZYKLUS_SYMPTOME = [
  'Krämpfe','Kopfschmerzen','Rückenschmerzen','Übelkeit',
  'Müdigkeit','Blähungen','Brustschmerzen','Akne',
  'Stimmungsschwankungen','Heißhunger','Schlafprobleme','Schwindel',
];

const ZYKLUS_ZERVIX = ['Trocken','Cremig','Wässrig','Spinnbar'];

// Berechnet Zyklustag anhand vergangener Einträge
function berechneZyklusTag(entries, datum) {
  const zyklusEs = entries
    .filter(e => e.type === 'zyklus' && e.data.blutung > 0 && e.date <= datum)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!zyklusEs.length) return null;
  // Letzter Blutungsbeginn suchen
  let letzterBeginn = null;
  for (let i = 0; i < zyklusEs.length; i++) {
    const e = zyklusEs[i];
    // Ist dies Zyklusstart? → Kein Blutungseintrag am Vortag
    const vortagStr = isoLocal(new Date(new Date(e.date+'T12:00:00').getTime() - 864e5));
    const hatVortag = zyklusEs.some(x => x.date === vortagStr && x.data.blutung > 0);
    if (!hatVortag) { letzterBeginn = e.date; break; }
  }
  if (!letzterBeginn) return null;
  const diff = Math.round((new Date(datum+'T12:00:00') - new Date(letzterBeginn+'T12:00:00')) / 864e5);
  return diff + 1;
}

function ZyklusForm({ add, entries, initialData, onSave, onClose, onSaved }) {
  const [ok,meldung]=usePruefung();
  const init = initialData?.data || {};
  const [phase,   setPhase]   = useState(init.phase   || null);
  const [blutung, setBlutung] = useState(init.blutung ?? 0);
  const [bbt,     setBBT]     = useState(init.bbt     != null ? String(init.bbt) : '');
  const [lhTest,  setLH]      = useState(init.lh_test || null);
  const [zervix,  setZervix]  = useState(init.zervix  || null);
  const [symptome,setSym]     = useState(init.symptome || []);
  const [note,    setNote]    = useState(init.note     || '');
  const [date,    setDate]    = useNewDate();

  const toggleSym = (s) => setSym(prev =>
    prev.includes(s) ? prev.filter(x=>x!==s) : [...prev, s]
  );

  const save = () => {
    if(!ok([['Basaltemperatur (°C)',bbt,34,42]]))return;
    // Beim Bearbeiten zählt der Tag des Eintrags, nicht heute. Der gerade
    // gespeicherte Stand zählt mit (sonst ist Tag 1 einer neuen Periode falsch).
    const day  = initialData?.date || date;
    const rest = (entries||[]).filter(e=>!initialData || e.id!==initialData.id);
    const zyklusTag = berechneZyklusTag([...rest, {type:'zyklus', date:day, data:{blutung}}], day);
    const d = {
      phase, blutung, bbt: bbt ? +bbt : null,
      lh_test: lhTest, zervix, symptome, zyklusTag,
      note, quelle: 'manual',
    };
    if(onSave){onSave(d);}else{add('zyklus',d,date);onSaved?.('Zyklus',C.mood);}
  };

  return <>
    {!initialData && <DatePickerField value={date} onChange={setDate}/>}

    {/* Phase */}
    <label style={ST.lbl}>Phase</label>
    <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:14}}>
      {ZYKLUS_PHASEN.map(p=>(
        <button key={p.id} onClick={()=>setPhase(phase===p.id?null:p.id)}
          style={{padding:'6px 12px',borderRadius:8,fontSize:12,cursor:'pointer',fontFamily:'inherit',
            border:`1px solid ${phase===p.id?p.color:C.border}`,
            background:phase===p.id?`${p.color}20`:'transparent',
            color:phase===p.id?p.color:C.muted}}>
          {p.icon} {p.label}
        </button>
      ))}
    </div>

    {/* Blutungsstärke */}
    <label style={ST.lbl}>Blutungsstärke</label>
    <div style={{display:'flex',gap:5,marginBottom:14,flexWrap:'wrap'}}>
      {ZYKLUS_BLUTUNG.map((l,i)=>(
        <button key={i} onClick={()=>setBlutung(i)}
          style={{padding:'5px 11px',borderRadius:6,fontSize:12,cursor:'pointer',fontFamily:'inherit',
            border:`1px solid ${blutung===i?C.zyklus:C.border}`,
            background:blutung===i?`${C.zyklus}20`:'transparent',
            color:blutung===i?C.zyklus:C.muted}}>
          {l}
        </button>
      ))}
    </div>

    {/* Basaltemperatur */}
    <label style={ST.lbl}>Basaltemperatur (°C) — optional</label>
    <input style={ST.inp} type="number" step="0.01" inputMode="decimal"
      placeholder="36.5" value={bbt}
      onChange={e=>setBBT(e.target.value)}/>

    {/* LH-Test */}
    <label style={ST.lbl}>Ovulations­test (LH) — optional</label>
    <div style={{display:'flex',gap:6,marginBottom:14}}>
      {[['negativ','–'],['positiv','+ LH-Peak']].map(([v,l])=>(
        <button key={v} onClick={()=>setLH(lhTest===v?null:v)}
          style={{padding:'6px 14px',borderRadius:8,fontSize:12,cursor:'pointer',fontFamily:'inherit',
            border:`1px solid ${lhTest===v?(v==='positiv'?C.success:C.muted):C.border}`,
            background:lhTest===v?(v==='positiv'?`${C.success}18`:`${C.faint}`):'transparent',
            color:lhTest===v?(v==='positiv'?C.success:C.text):C.muted}}>
          {l}
        </button>
      ))}
    </div>

    {/* Zervixschleim */}
    <label style={ST.lbl}>Zervixschleim — optional</label>
    <div style={{display:'flex',gap:5,flexWrap:'wrap',marginBottom:14}}>
      {ZYKLUS_ZERVIX.map(z=>(
        <button key={z} onClick={()=>setZervix(zervix===z?null:z)}
          style={{padding:'5px 11px',borderRadius:6,fontSize:12,cursor:'pointer',fontFamily:'inherit',
            border:`1px solid ${zervix===z?C.water:C.border}`,
            background:zervix===z?`${C.water}18`:'transparent',
            color:zervix===z?C.water:C.muted}}>
          {z}
        </button>
      ))}
    </div>

    {/* Symptome */}
    <label style={ST.lbl}>Symptome</label>
    <div style={{display:'flex',gap:5,flexWrap:'wrap',marginBottom:14}}>
      {ZYKLUS_SYMPTOME.map(s=>(
        <button key={s} onClick={()=>toggleSym(s)}
          style={{padding:'5px 10px',borderRadius:6,fontSize:11,cursor:'pointer',fontFamily:'inherit',
            border:`1px solid ${symptome.includes(s)?C.zyklus:C.border}`,
            background:symptome.includes(s)?`${C.zyklus}18`:'transparent',
            color:symptome.includes(s)?C.zyklus:C.muted}}>
          {s}
        </button>
      ))}
    </div>

    <label style={ST.lbl}>Notiz</label>
    <input style={ST.inp} placeholder="optional" value={note} onChange={e=>setNote(e.target.value)}/>

    {onClose&&<button style={{...ST.outbtn(C.muted),marginBottom:8}} onClick={onClose}>Abbrechen</button>}
    {meldung}
    <button style={ST.btn(C.zyklus)} onClick={save}>Speichern</button>
  </>;
}

// ── Barcode-Erkennung: BarcodeDetector → ZXing ────────────────────────────
// Hilfsfunktion: Bild-Element auf Canvas zeichnen und ImageData zurückgeben
function _imgToCanvas(imageEl) {
  const c = document.createElement('canvas');
  c.width  = imageEl.naturalWidth  || imageEl.videoWidth  || imageEl.width  || 640;
  c.height = imageEl.naturalHeight || imageEl.videoHeight || imageEl.height || 480;
  c.getContext('2d').drawImage(imageEl, 0, 0, c.width, c.height);
  return c;
}

// ZXing (C++ als WebAssembly, liegt neben der App) wird erst beim ersten Scan geladen
let zxingLaedt = null;
function ladeZXing() {
  if (!zxingLaedt) zxingLaedt = new Promise((ok, fehler) => {
    const s = document.createElement('script');
    s.src = 'zxing.js';
    s.onload = () => {
      window.ZXingWASM.prepareZXingModule({
        overrides: { locateFile: (datei, pfad) => datei.endsWith('.wasm') ? 'zxing.wasm' : pfad + datei },
        fireImmediately: true,
      }).then(() => ok(window.ZXingWASM), fehler);
    };
    s.onerror = fehler;
    document.head.appendChild(s);
  }).catch(e => { zxingLaedt = null; throw e; });
  return zxingLaedt;
}

let liveBild = 0; // Zähler der Videobilder
async function detectFromImage(imageEl) {
  // Methode 1: native BarcodeDetector (Chrome Android, Safari 17.4+)
  if ('BarcodeDetector' in window) {
    try {
      const fmts = await BarcodeDetector.getSupportedFormats().catch(()=>
        ['ean_13','ean_8','upc_a','upc_e','code_128','code_39','code_93']);
      const det = new BarcodeDetector({
        formats: fmts.length ? fmts : ['ean_13','ean_8','upc_a','upc_e','code_128','code_39'],
      });
      const codes = await det.detect(imageEl);
      if (codes.length) return { code: codes[0].rawValue, method: 'BarcodeDetector' };
    } catch(e) {}
  }

  // Methode 2: ZXing (iPhone, Firefox, Desktop) — liest auch gedreht und auf dem Kopf
  const zx = await ladeZXing();
  const video = imageEl instanceof HTMLVideoElement;
  const b = imageEl.videoWidth || imageEl.naturalWidth || imageEl.width;
  const h = imageEl.videoHeight || imageEl.naturalHeight || imageEl.height;
  // Große Handyfotos verkleinern, sonst wird es langsam
  const f = video ? 1 : Math.min(1, 2000 / Math.max(b, h));
  const c = document.createElement('canvas');
  c.width = Math.round(b * f); c.height = Math.round(h * f);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  // Genau diagonal liest ZXing nicht: dann ein zweites Mal um 45° gedreht
  const winkel = video ? [(liveBild++ % 3 === 2) ? 45 : 0] : [0, 45];
  for (const grad of winkel) {
    const bw = c.width, bh = c.height;
    const d = grad ? Math.ceil((bw + bh) * Math.SQRT1_2) : 0;
    const z = grad ? Object.assign(document.createElement('canvas'), {width:d, height:d}) : c;
    const zc = grad ? z.getContext('2d', { willReadFrequently: true }) : ctx;
    if (grad) {
      zc.fillStyle = '#fff'; zc.fillRect(0, 0, d, d);
      zc.translate(d/2, d/2); zc.rotate(grad * Math.PI / 180);
      zc.drawImage(imageEl, -bw/2, -bh/2, bw, bh);
    } else zc.drawImage(imageEl, 0, 0, bw, bh);
    const treffer = await zx.readBarcodes(zc.getImageData(0, 0, z.width, z.height), {
      formats: ['EAN13','EAN8','UPCA','UPCE'], tryHarder: true, tryRotate: true,
      tryInvert: false, maxNumberOfSymbols: 1,
    });
    const r = treffer.find(t => t.text && t.isValid !== false);
    if (r) return { code: r.text, method: 'ZXing' };
  }
  return null;
}

// ── Produkt-Detail-View (mit Referenz-Portionen) ─────────────────────────────
function ProductDetail({ product, barcode, onConfirm, onBack }) {
  // ── Portionen für dieses Produkt auflösen ─────────────────────────────────
  const portions = getPortionsForProduct(product);
  const hasPortions = portions.length > 0;

  // ── State ─────────────────────────────────────────────────────────────────
  // Modus: 'portions' (Portionen-Auswahl) oder 'manual' (Gramm-Eingabe)
  const [mode,    setMode]  = useState(hasPortions ? 'portions' : 'manual');
  const [selP,    setSelP]  = useState(portions[0] || null);   // ausgewählte Portion
  const [count,   setCount] = useState(1);                      // Anzahl Portionen
  const [qty,     setQty]   = useState('100');                  // manuelle Gramm-Eingabe
  const [unit,    setUnit]  = useState(product.isLiq ? 'ml' : 'g');

  // ── Effektive Gramm berechnen ─────────────────────────────────────────────
  // Umrechnungsformel: grams = portionGramm × anzahl  (Portions-Modus)
  //                   grams = eingabe                 (Manual-Modus)
  const effectiveGrams = mode === 'portions' && selP
    ? selP.g * count
    : (+qty || 0);

  // Nährwerte live berechnen
  const macros = calcNutrientFromGrams(product.per100, effectiveGrams);

  // Portion-Label für gespeicherten Eintrag (Anzeige in Verlauf/Journal)
  const portionLabel = mode === 'portions' && selP
    ? (count === 1 ? selP.label : `${count}× ${selP.label}`)
    : `${effectiveGrams}${unit}`;

  // ── Speichern ─────────────────────────────────────────────────────────────
  const confirm = () => {
    onConfirm({
      water:       product.isLiq ? effectiveGrams : 0,
      mealQ:       3,
      calories:    macros.kcal,
      protein:     macros.protein,
      carbs:       macros.carbs,
      fat:         macros.fat,
      sugar:       macros.sugar,
      fiber:       macros.fiber,
      productName: product.name,
      brand:       product.brand,
      quantity:    effectiveGrams,
      unit:        product.isLiq ? 'ml' : 'g',
      portionLabel,                              // neu: Beschriftung für Anzeige
      portionG:    selP?.g || null,              // neu: Basis-Portion in g
      barcode,
      note: '',
    });
  };

  const MRow = ({l,v,u,c}) => (
    <div style={{padding:'8px 10px',background:'#0A0806',borderRadius:8}}>
      <div style={{fontSize:9,color:C.muted,letterSpacing:0.6,textTransform:'uppercase',marginBottom:2}}>{l}</div>
      <div style={{fontSize:18,fontWeight:600,color:c,lineHeight:1}}>{v}</div>
      <div style={{fontSize:10,color:C.muted}}>{u}</div>
    </div>
  );

  return <>
    {/* ── Nährwert-Tabelle (pro 100g) ── */}
    <div style={{...ST.card,marginBottom:14}}>
      <div style={{fontSize:15,fontWeight:600,marginBottom:product.brand?2:8}}>{product.name}</div>
      {product.brand && <div style={{fontSize:12,color:C.muted,marginBottom:10}}>{product.brand}</div>}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'4px 16px',fontSize:12,
        paddingTop:8,borderTop:`1px solid ${C.border}`}}>
        {[
          ['Energie',      product.per100.kcal,    'kcal', C.accent],
          ['Eiweiß',       product.per100.protein, 'g',    C.sport],
          ['Kohlenhydrate',product.per100.carbs,   'g',    C.water],
          ['Fett',         product.per100.fat,     'g',    C.mood],
          ['Zucker',       product.per100.sugar,   'g',    C.danger],
          ['Ballaststoffe',product.per100.fiber,   'g',    C.steps],
        ].map(([l,v,u,c]) => (
          <div key={l} style={{display:'flex',justifyContent:'space-between',padding:'3px 0'}}>
            <span style={{color:C.muted}}>{l}</span>
            <span style={{color:c,fontWeight:500}}>{v} {u}</span>
          </div>
        ))}
      </div>
      <div style={{fontSize:10,color:C.hint,marginTop:8}}>pro 100{product.isLiq?'ml':'g'}</div>
    </div>

    {/* ── Modus-Umschalter (nur wenn Portionen verfügbar) ── */}
    {hasPortions && (
      <div style={{display:'flex',gap:6,marginBottom:14}}>
        {[['portions','📏 Portionen'],['manual','⚖️ Gramm eingeben']].map(([m,l]) => (
          <button key={m} onClick={()=>setMode(m)}
            style={{flex:1,padding:'8px 0',borderRadius:8,fontSize:12,cursor:'pointer',
              fontFamily:'inherit',border:`1px solid ${mode===m?C.water:C.border}`,
              background:mode===m?`${C.water}18`:'transparent',
              color:mode===m?C.water:C.muted,fontWeight:mode===m?600:400}}>
            {l}
          </button>
        ))}
      </div>
    )}

    {/* ══ Portionen-Modus ══ */}
    {mode === 'portions' && (
      <>
        <label style={ST.lbl}>Portion wählen</label>
        <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:14}}>
          {portions.map((p, i) => (
            <button key={i}
              onClick={() => { setSelP(p); setCount(1); }}
              style={{
                padding:'8px 12px', borderRadius:10, fontSize:12,
                cursor:'pointer', fontFamily:'inherit', textAlign:'left',
                border:`1px solid ${selP===p ? C.water : C.border}`,
                background: selP===p ? `${C.water}18` : C.card,
                color: selP===p ? C.water : C.muted,
                fontWeight: selP===p ? 600 : 400,
              }}>
              <span style={{marginRight:5}}>{p.icon}</span>
              {p.label}
              <div style={{fontSize:10,color:selP===p?C.water+'AA':C.hint,marginTop:2}}>
                {p.g}{product.isLiq?'ml':'g'}
              </div>
            </button>
          ))}
        </div>

        {/* Anzahl-Stepper */}
        {selP && (
          <>
            <label style={ST.lbl}>Anzahl</label>
            <div style={{display:'flex',alignItems:'center',gap:0,marginBottom:14,
              background:C.card,border:`1px solid ${C.border}`,borderRadius:10,overflow:'hidden',
              width:'fit-content'}}>
              <button
                onClick={() => setCount(c => Math.max(0.5, +(c - 0.5).toFixed(1)))}
                style={{width:44,height:44,background:'none',border:'none',
                  color:count<=0.5?C.hint:C.text,fontSize:20,cursor:'pointer',
                  opacity:count<=0.5?0.3:1}}>−</button>
              <div style={{minWidth:52,textAlign:'center',padding:'0 8px'}}>
                <div style={{fontSize:18,fontWeight:700,color:C.text,lineHeight:1}}>{count}</div>
                <div style={{fontSize:9,color:C.hint}}>×&nbsp;{selP.label.split('(')[0].trim()}</div>
              </div>
              <button
                onClick={() => setCount(c => +(c + 0.5).toFixed(1))}
                style={{width:44,height:44,background:'none',border:'none',
                  color:C.text,fontSize:20,cursor:'pointer'}}>+</button>
            </div>

            {/* Konvertierungs-Anzeige */}
            <div style={{fontSize:11,color:C.hint,marginBottom:14,
              padding:'6px 10px',background:`${C.water}0A`,borderRadius:6,
              border:`1px solid ${C.water}20`}}>
              {count}× {selP.label} = <strong style={{color:C.water}}>
                {effectiveGrams}{product.isLiq?'ml':'g'}
              </strong>
              &nbsp;·&nbsp;
              <span style={{color:C.muted,fontFamily:'monospace',fontSize:10}}>
                {effectiveGrams}g × {product.per100.kcal}kcal/100g = {macros.kcal}kcal
              </span>
            </div>
          </>
        )}
      </>
    )}

    {/* ══ Manual-Modus (Gramm-Eingabe) ══ */}
    {mode === 'manual' && (
      <>
        <label style={ST.lbl}>Menge</label>
        <div style={{display:'flex',gap:8,marginBottom:10,alignItems:'stretch'}}>
          <input style={{...ST.inp,marginBottom:0,flex:1}} type="number"
            inputMode="numeric" value={qty} onChange={e=>setQty(e.target.value)}/>
          <div style={{display:'flex',border:`1px solid ${C.border}`,borderRadius:8,
            overflow:'hidden',flexShrink:0}}>
            {['g','ml'].map(u => (
              <button key={u} onClick={()=>setUnit(u)}
                style={{padding:'0 14px',background:unit===u?`${C.water}20`:'transparent',
                  color:unit===u?C.water:C.muted,border:'none',fontSize:13,
                  fontWeight:unit===u?600:400,cursor:'pointer'}}>{u}</button>
            ))}
          </div>
        </div>
        {/* Schnellauswahl-Presets */}
        <div style={{display:'flex',gap:6,marginBottom:14,flexWrap:'wrap'}}>
          {(product.isLiq ? [100,150,200,250,330,500] : [25,50,75,100,150,200]).map(q => (
            <button key={q} onClick={() => setQty(String(q))}
              style={{padding:'4px 12px',borderRadius:6,fontSize:12,cursor:'pointer',
                border:`1px solid ${+qty===q?C.water:C.border}`,
                background:+qty===q?`${C.water}18`:'transparent',
                color:+qty===q?C.water:C.muted}}>
              {q}{unit}
            </button>
          ))}
        </div>
      </>
    )}

    {/* ── Live-Makro-Anzeige ── */}
    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:16}}>
      <MRow l="Kalorien"       v={macros.kcal}    u="kcal" c={C.accent}/>
      <MRow l="Eiweiß"         v={macros.protein} u="g"    c={C.sport}/>
      <MRow l="Kohlenhydrate"  v={macros.carbs}   u="g"    c={C.water}/>
      <MRow l="Fett"           v={macros.fat}     u="g"    c={C.mood}/>
    </div>

    <button style={ST.btn(C.water)} onClick={confirm}>Eintragen</button>
    <button style={{...ST.outbtn(C.muted),marginTop:8}} onClick={onBack}>Zurück</button>
  </>;
}

function preview(e) {
  const d=e.data;
  if(e.type==='gewicht')    return `${zahl(wAnz(d.weight))} ${wU}${d.bmi?`  ·  BMI ${zahl(d.bmi)}`:''}`;
  if(e.type==='sport')      return `${d.sportType}  ·  ${d.duration} min`;
  if(e.type==='stimmung')   return `Stimmung ${d.mood}/10  ·  Energie ${d.energy}/10`;
  if(e.type==='ernaehrung') { const tag=d.mealTag?d.mealTag+' · ':''; if(d.productName) return `${tag}${d.productName}${d.portionLabel?' · '+d.portionLabel:d.calories?' · '+d.calories+' kcal':''}`; return d.water ? `${tag}${vAnz(d.water)} ${vU} Wasser` : `${tag}${d.calories?d.calories+' kcal':'Eintrag ohne Angabe'}`; }
  if(e.type==='herz')        return `${d.bpm} bpm${d.context?' · '+d.context:''}  ·  ${d.category||''}`;
  if(e.type==='blutdruck')   return `${d.sys}/${d.dia} mmHg${d.pulse?' · '+d.pulse+' bpm':''}  ·  ${d.classification||''}`;
  if(e.type==='koerpermass') { const parts=[]; if(d.taille)parts.push('Taille '+lAnz(d.taille)+lU); if(d.hufte)parts.push('Hüfte '+lAnz(d.hufte)+lU); if(d.whr)parts.push('WHR '+d.whr); return parts.join('  ·  ')||'Maße eingetragen'; }
  if(e.type==='schlaf')     return `${zahl(d.hours)} Std${d.quality?`  ·  Qualität ${d.quality}/5`:''}`;
  if(e.type==='schritte')   return `${d.steps.toLocaleString(LOC)} Schritte`;
  if(e.type==='zyklus') {
    const ph=ZYKLUS_PHASEN.find(p=>p.id===d.phase);
    const bl=d.blutung>0?`  ·  Blutung: ${ZYKLUS_BLUTUNG[d.blutung]}`:'';
    const sym=d.symptome?.length?`  ·  ${d.symptome.slice(0,2).join(', ')}`:'';
    return `${ph?ph.icon+' '+ph.label:'Keine Phase'}${bl}${sym}`;
  }
  return '';
}

// ── Universal Health Import ─────────────────────────────────────────────────
// Unterstützt: Apple Health, Google Fit, Samsung Health, Garmin, Fitbit,
//              MyFitnessPal, Vitora JSON Backup, Generic CSV
// Partial Import: Importiert was geht, meldet was nicht klappt

function HealthImport({ onImport, settings }) {
  const [state,setState]   = useState('idle');
  const [parsed,setParsed] = useState(null);
  const [errMsg,setErr]    = useState('');
  const [appTab,setApp]    = useState('auto'); // auto|apple|google|samsung|garmin|fitbit|mfp|csv|json

  // ── Format-Detektierung ────────────────────────────────────────────────────
  const detectFormat = (zipFiles, rawText) => {
    const names = Object.keys(zipFiles||{}).map(n=>n.toLowerCase());
    if (names.some(n=>n.includes('export.xml'))) return 'apple';
    if (names.some(n=>n.includes('_googledata/') || n.includes('workout-') || n.includes('sleep-') || n.includes('body_weight') || /(^|\/)(steps|weight|exercise)-[\d-]+\.json$/.test(n))) return 'fitbit';
    if (names.some(n=>n.includes('com.samsung.shealth'))) return 'samsung';
    if (names.some(n=>n.includes('activities') && n.endsWith('.json'))) return 'garmin';
    if (names.some(n=>n.includes('daily_activity_metrics') || n.includes('daily activity metrics'))) return 'google';
    if (rawText) {
      if (rawText.includes('<HealthData') || rawText.includes('HKQuantityTypeIdentifier')) return 'apple';
      try { const j=JSON.parse(rawText); if (j.entries) return 'vitora'; if (j.bucket||j.session) return 'google'; } catch{}
      if (rawText.trim().startsWith('{')) { try { const j=JSON.parse(rawText); if (j.date&&j.weight) return 'fitbit-weight'; } catch{} }
      if (rawText.includes('Date,Calories') || rawText.includes('Food Name,Calories')) return 'mfp';
      // MyFitnessPal nennt Mahlzeit und Kalorien, z. B. „Date,Meal,Calories“
      { const k=(rawText.replace(/^\uFEFF/,'').split(/\r?\n/)[0]||'').toLowerCase();
        if (/(^|[;,"])\s*date\s*([;,"]|$)/.test(k) && /(^|[;,"])\s*meal\s*([;,"]|$)/.test(k) && k.includes('calories')) return 'mfp'; }
      if (rawText.includes('Date,Steps') || rawText.includes('date,steps')) return 'csv-steps';
      { const k=(rawText.replace(/^\uFEFF/,'').split(/\r?\n/)[0]||'').toLowerCase();
        if (/(^|[;,"])\s*(datum|date)\s*([;,"]|$)/.test(k) && /(schritte|steps|gewicht|weight)/.test(k)) return 'csv'; }
      // Flo: hat "Menstruation" oder "Cycle_phase" Spalte
      if (rawText.toLowerCase().includes('menstruation') && rawText.toLowerCase().includes('cramps')) return 'flo';
      // Clue: hat "Bleeding" oder "Tender_breasts" Spalte
      if (rawText.toLowerCase().includes('bleeding') && (rawText.toLowerCase().includes('tender') || rawText.toLowerCase().includes('fluid'))) return 'clue';
    }
    return 'unknown';
  };

  // ── Apple Health Parser ────────────────────────────────────────────────────
  const parseApple = (doc, entries, errors) => {
    let gw=0,sp=0,sl=0,sc=0,fat=0;
    // Gewicht
    doc.querySelectorAll('Record[type="HKQuantityTypeIdentifierBodyMass"]').forEach(r=>{
      try {
        const date=r.getAttribute('startDate')?.slice(0,10);
        const val=parseFloat(r.getAttribute('value'));
        const unit=r.getAttribute('unit');
        if(!date||isNaN(val)) return;
        const kg=unit==='lb'?+(val*0.453592).toFixed(1):val;
        entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'gewicht',
          data:{weight:kg,fat:null,bmi:calcBMI(kg,settings.height),note:'Apple Health'}});
        gw++;
      } catch(e){ errors.push('Gewichtseintrag: '+e.message); }
    });
    // Körperfett
    const fatMap={};
    doc.querySelectorAll('Record[type="HKQuantityTypeIdentifierBodyFatPercentage"]').forEach(r=>{
      const date=r.getAttribute('startDate')?.slice(0,10);
      const val=parseFloat(r.getAttribute('value'));
      if(date&&!isNaN(val)) fatMap[date]=+(val*100).toFixed(1);
    });
    entries.forEach(e=>{ if(e.type==='gewicht'&&fatMap[e.date]) { e.data.fat=fatMap[e.date]; fat++; }});
    // Workouts
    doc.querySelectorAll('Workout').forEach(w=>{
      try {
        const date=w.getAttribute('startDate')?.slice(0,10);
        const dur=parseFloat(w.getAttribute('duration'));
        if(!date||isNaN(dur)||dur<1) return;
        const actType=w.getAttribute('workoutActivityType');
        // Kalorien: früher als Attribut, heute in WorkoutStatistics (bei Mehrsport zählt die Summe = größter Wert)
        const kcalAus=(wert,einheit)=>{ const n=parseFloat(wert); return n>0 ? Math.round(einheit==='kJ'?n/4.184:n) : 0; };
        const kcal=kcalAus(w.getAttribute('totalEnergyBurned'),w.getAttribute('totalEnergyBurnedUnit'))
          || Math.max(0,...[...w.querySelectorAll('WorkoutStatistics[type="HKQuantityTypeIdentifierActiveEnergyBurned"]')]
               .map(x=>kcalAus(x.getAttribute('sum'),x.getAttribute('unit'))));
        entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'sport',
          data:{sportType:ACTIVITY_MAP[actType]||'Sonstiges',duration:Math.round(dur),
                intensity:3,calories:kcal||null,note:'Apple Health'}});
        sp++;
      } catch(e){ errors.push('Sport-Eintrag: '+e.message); }
    });
    // Schlaf: wie bei der direkten Anbindung (Überlappungen einmal, Nacht zählt zum Aufwachtag)
    const schlafRoh=[];
    doc.querySelectorAll('Record[type="HKCategoryTypeIdentifierSleepAnalysis"]').forEach(r=>{
      if(!(r.getAttribute('value')||'').includes('Asleep')) return;
      const startDate=appleZeit(r.getAttribute('startDate')), endDate=appleZeit(r.getAttribute('endDate'));
      if(new Date(endDate)>new Date(startDate)) schlafRoh.push({startDate,endDate});
    });
    healthNaechte(schlafRoh).forEach(({date,hours})=>{
      entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schlaf',
        data:{hours,quality:3,note:'Apple Health'}});
      sl++;
    });
    // Schritte
    const schritteRoh=[];
    doc.querySelectorAll('Record[type="HKQuantityTypeIdentifierStepCount"]').forEach(r=>{
      const date=r.getAttribute('startDate')?.slice(0,10);
      const steps=parseInt(r.getAttribute('value'));
      if(date&&!isNaN(steps)) schritteRoh.push({date,steps,quelle:r.getAttribute('sourceName')||'',
        von:+new Date(appleZeit(r.getAttribute('startDate'))),bis:+new Date(appleZeit(r.getAttribute('endDate')))});
    });
    exportSchritte(schritteRoh).forEach(({date,steps})=>{
      entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schritte',
        data:{steps,note:'Apple Health'}});
      sc++;
    });

    // ── Zyklus-Daten aus Apple HealthKit ─────────────────────────────────────
    // Apple HealthKit Mapping:
    //   HKCategoryTypeIdentifierMenstrualFlow    → blutung (1=unspec, 2=leicht, 3=mittel, 4=stark)
    //   HKCategoryTypeIdentifierOvulationTestResult → lh_test
    //   HKCategoryTypeIdentifierCervicalMucusQuality → zervix
    //   HKQuantityTypeIdentifierBasalBodyTemperature → bbt (°C)
    //   HKCategoryTypeIdentifierIntermenstrualBleeding → Zwischenblutung (phase=luteal,blutung=1)
    let zk=0;
    const zyklusMap = {}; // date → partial entry data
    const ensureZyklus = (date) => {
      if (!zyklusMap[date]) zyklusMap[date] = {
        phase:null, blutung:0, bbt:null, lh_test:null,
        zervix:null, symptome:[], zyklusTag:null, note:'Apple Health', quelle:'apple_health',
      };
      return zyklusMap[date];
    };
    // Menstruationsfluss
    const hkFlowMap={1:0,2:1,3:2,4:3}; // HK value (1=unspec,2=leicht,3=mittel,4=stark) → blutung (0-4)
    doc.querySelectorAll('Record[type="HKCategoryTypeIdentifierMenstrualFlow"]').forEach(r=>{
      try {
        const date=r.getAttribute('startDate')?.slice(0,10); if(!date) return;
        const val=parseInt(r.getAttribute('value')||'1');
        const z=ensureZyklus(date);
        z.blutung = hkFlowMap[val] ?? 1;
        z.phase   = 'menstruation';
      } catch(e){ errors.push('Zyklus Menstruation: '+e.message); }
    });
    // Ovulationstest
    doc.querySelectorAll('Record[type="HKCategoryTypeIdentifierOvulationTestResult"]').forEach(r=>{
      try {
        const date=r.getAttribute('startDate')?.slice(0,10); if(!date) return;
        const val=r.getAttribute('value')||'';
        ensureZyklus(date).lh_test = val.includes('Positive')||val==='2' ? 'positiv' : 'negativ';
      } catch(e){ errors.push('Zyklus LH-Test: '+e.message); }
    });
    // Zervixschleim
    const hkZervixMap={'1':'Trocken','2':'Cremig','3':'Wässrig','4':'Spinnbar'};
    doc.querySelectorAll('Record[type="HKCategoryTypeIdentifierCervicalMucusQuality"]').forEach(r=>{
      try {
        const date=r.getAttribute('startDate')?.slice(0,10); if(!date) return;
        const val=r.getAttribute('value')||'';
        ensureZyklus(date).zervix = hkZervixMap[val] || null;
      } catch(e){ errors.push('Zyklus Zervix: '+e.message); }
    });
    // Basaltemperatur
    doc.querySelectorAll('Record[type="HKQuantityTypeIdentifierBasalBodyTemperature"]').forEach(r=>{
      try {
        const date=r.getAttribute('startDate')?.slice(0,10); if(!date) return;
        const val=parseFloat(r.getAttribute('value'));
        if(!isNaN(val)) ensureZyklus(date).bbt = +val.toFixed(2);
      } catch(e){ errors.push('Zyklus BBT: '+e.message); }
    });
    // Zwischenblutungen
    doc.querySelectorAll('Record[type="HKCategoryTypeIdentifierIntermenstrualBleeding"]').forEach(r=>{
      try {
        const date=r.getAttribute('startDate')?.slice(0,10); if(!date) return;
        const z=ensureZyklus(date);
        if(!z.blutung) { z.blutung=1; z.phase='luteal'; }
      } catch(e){}
    });
    // Alle Zyklus-Tage als Einträge pushen
    Object.entries(zyklusMap).forEach(([date,data])=>{
      entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'zyklus',data});
      zk++;
    });

    return {source:'Apple Health',gw,sp,sl,sc,fat,zk};
  };

  // ── Google Fit JSON Parser ────────────────────────────────────────────────
  const parseGoogleFit = (zipFiles, entries, errors) => {
    let gw=0,sp=0,sl=0,sc=0;
    const tryParse = s => { try{return JSON.parse(s);}catch{return null;} };
    Object.entries(zipFiles).forEach(([name,content])=>{
      const ln = name.toLowerCase();
      // Takeout: „Daily activity metrics.csv“ mit einer Zeile je Tag (die Tagesdateien haben keine Datumsspalte)
      if(ln.endsWith('.csv') && ln.includes('daily activity metrics')) {
        csvZeilen(content).forEach(r=>{
          const date=/^\d{4}-\d{2}-\d{2}$/.test(r.date||'') ? r.date : null; if(!date) return;
          const ts=new Date(date+'T12:00:00').getTime();
          const steps=Math.round(csvZahl(r['step count'],true)), kg=csvZahl(r['average weight']);
          if(steps>0){entries.push({id:uid(),date,ts,type:'schritte',data:{steps,note:'Google Fit'}});sc++;}
          if(kg>0){entries.push({id:uid(),date,ts,type:'gewicht',data:{weight:+kg.toFixed(1),fat:null,bmi:calcBMI(kg,settings.height),note:'Google Fit'}});gw++;}
        });
      }
      // Gewicht / BMI
      else if(ln.includes('body weight') || ln.includes('weight.json') || ln.includes('bmi.json')) {
        const d=tryParse(content); if(!d||!d.Data) return;
        d.Data.forEach(r=>{ try{
          const date=isoLocal(new Date(parseInt(r['Start time']||r.startTime)));
          const kg=parseFloat(r['Weight (kg)']||r.value||0);
          if(!isNaN(kg)&&kg>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'gewicht',data:{weight:+(kg.toFixed(1)),fat:null,bmi:calcBMI(kg,settings.height),note:'Google Fit'}});gw++;}
        }catch(e){errors.push('Google Gewicht: '+e.message);}});
      }
      // Schritte (daily activity)
      else if(ln.includes('daily activity') || ln.includes('step count')) {
        const d=tryParse(content); if(!d) return;
        (d.bucket||d.Data||[]).forEach(r=>{ try{
          const date=isoLocal(new Date(parseInt(r.startTimeMillis||r['Start time']||0)));
          let steps=0;
          (r.dataset||[]).forEach(ds=>(ds.point||[]).forEach(p=>(p.value||[]).forEach(v=>{steps+=v.intVal||0;})));
          if(!steps) steps=parseInt(r['Step count']||r.steps||0);
          if(date&&steps>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schritte',data:{steps,note:'Google Fit'}});sc++;}
        }catch(e){errors.push('Google Schritte: '+e.message);}});
      }
      // Aktivitäten / Workouts  
      else if(ln.includes('activity') && !ln.includes('daily')) {
        const d=tryParse(content); if(!d) return;
        (d.session||d.Data||[]).forEach(r=>{ try{
          const date=isoLocal(new Date(parseInt(r.startTimeMillis||r['Start time']||0)));
          const dur=Math.round((parseInt(r.endTimeMillis||r['End time']||0)-parseInt(r.startTimeMillis||r['Start time']||0))/60000);
          if(date&&dur>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'sport',data:{sportType:'Sonstiges',duration:dur,intensity:3,calories:null,note:'Google Fit'}});sp++;}
        }catch(e){errors.push('Google Sport: '+e.message);}});
      }
      // Schlaf
      else if(ln.includes('sleep')) {
        const d=tryParse(content); if(!d) return;
        (d.session||d.Data||[]).forEach(r=>{ try{
          const date=isoLocal(new Date(parseInt(r.startTimeMillis||r['Start time']||0)));
          const dur=(parseInt(r.endTimeMillis||r['End time']||0)-parseInt(r.startTimeMillis||r['Start time']||0))/3600000;
          if(date&&dur>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schlaf',data:{hours:+(dur.toFixed(1)),quality:3,note:'Google Fit'}});sl++;}
        }catch(e){errors.push('Google Schlaf: '+e.message);}});
      }
    });
    return {source:'Google Fit',gw,sp,sl,sc};
  };

  // ── Samsung Health CSV Parser ──────────────────────────────────────────────
  const parseSamsung = (zipFiles, entries, errors) => {
    let gw=0,sp=0,sl=0,sc=0;
    const parseCSV = (text) => {
      const lines = text.replace(/^\uFEFF/,'').split('\n').filter(l=>l.trim()&&!l.startsWith('#'));
      // Echte Exporte: erste Zeile nennt nur die Tabelle, Spalten heißen „com.samsung.health.exercise.duration“
      if(lines.length>1 && /^com\.samsung\./.test(lines[0]) && lines[0].split(',').filter(x=>x.trim()).length<=4) lines.shift();
      if(lines.length<2) return [];
      const hdr = lines[0].split(',').map(h=>h.trim().replace(/"/g,'').replace(/^com\.samsung\.s?health\.[a-z_]+\./,''));
      return lines.slice(1).map(l=>{ const v=l.split(','); const o={}; hdr.forEach((h,i)=>o[h]=v[i]?.trim().replace(/"/g,'')||''); return o; });
    };
    // Zeitpunkt als Text (UTC mit time_offset „UTC+0100“) oder in Millisekunden → lokales Datum
    const tagVon = (v,versatz) => {
      const t=String(v||'');
      if(/^\d{12,}$/.test(t)) return isoLocal(new Date(+t));
      const o=String(versatz||'').match(/UTC([+-])(\d\d)(\d\d)/);
      if(!o||!/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(t)) return t.slice(0,10);
      const d=new Date(t.slice(0,16).replace(' ','T')+':00Z');
      d.setUTCMinutes(d.getUTCMinutes()+(o[1]==='-'?-1:1)*(+o[2]*60 + +o[3]));
      return d.toISOString().slice(0,10);
    };
    const schrittTage = {}, schrittSumme = {};
    Object.entries(zipFiles).forEach(([name,content])=>{
      const ln=name.toLowerCase();
      try {
        if(ln.includes('weight')){
          parseCSV(content).forEach(r=>{
            const date=(r.start_time||r.create_time||'').slice(0,10);
            const kg=parseFloat(r.weight||0);
            if(date&&kg>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'gewicht',data:{weight:+(kg.toFixed(1)),fat:r.body_fat?+parseFloat(r.body_fat).toFixed(1):null,bmi:calcBMI(kg,settings.height),note:'Samsung Health'}});gw++;}
          });
        } else if((ln.includes('exercise')||ln.includes('activity'))&&!ln.includes('day_summary')){
          parseCSV(content).forEach(r=>{
            const date=tagVon(r.start_time,r.time_offset);
            const dur=Math.round(parseFloat(r.duration||0)/60000)||(ln.includes('exercise')?parseInt(r.active_time||0):0);
            if(date&&dur>0&&dur<=1440){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'sport',data:{sportType:'Sonstiges',duration:dur,intensity:3,calories:r.calorie?Math.round(parseFloat(r.calorie)):null,note:'Samsung Health'}});sp++;}
          });
        } else if(ln.includes('sleep')&&!/stage|snor|combined|coaching|sleep_data/.test(ln)){
          parseCSV(content).forEach(r=>{
            // Die Nacht zählt zum Aufwachtag
            const date=tagVon(r.end_time||r.start_time,r.time_offset);
            const zeit=t=>new Date(String(t||'').replace(' ','T')).getTime();
            const dur=(parseFloat(r.total_sleep_time||r.duration||0)/3600000)||parseFloat(r.sleep_duration||0)/60||(zeit(r.end_time)-zeit(r.start_time))/3600000;
            if(date&&dur>0&&dur<=24){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schlaf',data:{hours:+(dur.toFixed(1)),quality:3,note:'Samsung Health'}});sl++;}
          });
        } else if(ln.includes('step')||ln.includes('pedometer')||ln.includes('activity.day_summary')){
          // Tagesübersichten nennen den ganzen Tag (größter Wert) und gelten vor addierten Einzelmessungen
          const tageswerte=/day_summary|daily_trend/.test(ln), datei={};
          parseCSV(content).forEach(r=>{
            const date=tagVon(r.day_time||r.start_time, r.day_time?'':r.time_offset);
            const steps=parseInt(r.count||r.step_count||0);
            if(date&&steps>0) datei[date]=tageswerte ? Math.max(datei[date]||0,steps) : (datei[date]||0)+steps;
          });
          const ziel=tageswerte?schrittTage:schrittSumme;
          Object.entries(datei).forEach(([date,n])=>{ ziel[date]=Math.max(ziel[date]||0,n); });
        }
      } catch(e){errors.push('Samsung '+name+': '+e.message);}
    });
    Object.entries({...schrittSumme,...schrittTage}).forEach(([date,steps])=>{entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schritte',data:{steps,note:'Samsung Health'}});sc++;});
    return {source:'Samsung Health',gw,sp,sl,sc};
  };

  // ── Fitbit JSON Parser ────────────────────────────────────────────────────
  const parseFitbit = (zipFiles, rawText, entries, errors) => {
    let gw=0,sp=0,sl=0,sc=0;
    const tryParse=s=>{try{return JSON.parse(s);}catch{return null;}};
    const allFiles = zipFiles ? Object.entries(zipFiles) : [['_raw',rawText||'']];
    // Takeout schreibt das Datum als MM/TT/JJ, Schritte je Minute und Gewicht in Pfund
    const tagVon = v => { const t=String(v||''); if(/^\d{4}-\d\d-\d\d/.test(t)) return t.slice(0,10);
      const m=t.match(/^(\d\d)\/(\d\d)\/(\d\d)(?!\d)/); return m?`20${m[3]}-${m[1]}-${m[2]}`:''; };
    const FB_SPORT = {Run:'Laufen',Treadmill:'Laufen',Walk:'Wandern',Hike:'Wandern',Bike:'Radfahren','Outdoor Bike':'Radfahren',
      Swim:'Schwimmen',Swimming:'Schwimmen',Yoga:'Yoga',Weights:'Gym','Weight Training':'Gym',HIIT:'HIIT','Interval Workout':'HIIT'};
    const gewichtTage = {}, schrittTage = {};
    // Google Health (seit 2026): CSV-Dateien, Zeitstempel in UTC
    const csvSchritte = {}, csvGewicht = {}, csvFett = {}, csvSchlaf = {}, csvSport = [], jsonSchlafTage = new Set(), jsonSport = [];
    // Uhrzeit, wie sie dasteht (MM/TT/JJ oder ISO ohne Zeitzone), als Zahl zum Vergleichen
    const wandZeit = v => { const t=String(v||''); const m=t.match(/^(\d\d)\/(\d\d)\/(\d\d) (\d\d):(\d\d)/);
      return m ? Date.UTC(2000+ +m[3],m[1]-1,+m[2],+m[4],+m[5]) : Date.parse(t.slice(0,19)+'Z'); };
    const zeit = v => new Date(String(v||'').trim().replace(' ','T').replace(/([+-]\d\d)(\d\d)$/,'$1:$2'));
    const ortsTag = d => isNaN(d) ? '' : d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
    // Tag am Aufnahmeort, wenn die Zeile ihren Abstand zu UTC mitbringt
    const tagMitAbstand = (v,abstand) => { const d=zeit(v); const m=String(abstand||'').match(/^([+-])(\d\d):?(\d\d)$/);
      if(isNaN(d)) return ''; if(!m) return ortsTag(d);
      return new Date(d.getTime()+(m[1]==='-'?-1:1)*(+m[2]*60+ +m[3])*60000).toISOString().slice(0,10); };
    const googleCsv = (datei,content) => {
      if(/^steps(_[^/]*)?\.csv$/.test(datei)) csvZeilen(content).forEach(r=>{
        const date=ortsTag(zeit(r.timestamp)), n=csvZahl(r.steps,true), quelle=r['data source']||'';
        if(date&&n>0){ const t=csvSchritte[date]||(csvSchritte[date]={}); t[quelle]=(t[quelle]||0)+n; }
      });
      else if(/^weight(_[^/]*)?\.csv$/.test(datei)) csvZeilen(content).forEach(r=>{
        const d=zeit(r.timestamp), date=ortsTag(d), kg=+(csvZahl(r['weight grams'])/1000).toFixed(2);
        if(date&&kg>=20&&kg<=400&&!(csvGewicht[date]?.t>d.getTime())) csvGewicht[date]={t:d.getTime(),kg};
      });
      else if(/^body_fat(_[^/]*)?\.csv$/.test(datei)) csvZeilen(content).forEach(r=>{
        const date=ortsTag(zeit(r.timestamp)), f=csvZahl(r['body fat percentage']);
        if(date&&f>0&&f<80) csvFett[date]=+f.toFixed(1);
      });
      else if(/^usersleeps(_[^/]*)?\.csv$/.test(datei)) csvZeilen(content).forEach(r=>{
        const date=tagMitAbstand(r.sleep_end,r.end_utc_offset), h=+(csvZahl(r.minutes_asleep)/60).toFixed(1);
        // Dieselbe Nacht kann aus mehreren Quellen kommen: die längste zählt
        if(date&&h>0&&h<=24&&!(csvSchlaf[date]>=h)) csvSchlaf[date]=h;
      });
      else if(/^userexercises(_[^/]*)?\.csv$/.test(datei)) csvZeilen(content).forEach(r=>{
        const date=tagMitAbstand(r.exercise_start,r.utc_offset), dauer=Math.round((zeit(r.exercise_end)-zeit(r.exercise_start))/60000);
        const kcal=Math.round(csvZahl(r.tracker_total_calories)||csvZahl(r.manually_logged_total_calories));
        const utc=zeit(r.exercise_start).getTime(), m=String(r.utc_offset||'').match(/^([+-])(\d\d):?(\d\d)$/);
        const lokal=utc+(m?(m[1]==='-'?-1:1)*(+m[2]*60+ +m[3]):-new Date(utc).getTimezoneOffset())*60000;
        if(date&&dauer>0&&dauer<=1440) csvSport.push({date,dauer,art:r.activity_name,kcal:kcal>0?kcal:null,utc,lokal});
      });
    };
    allFiles.forEach(([name,content])=>{
      const ln=name.toLowerCase();
      try{
        if(ln.endsWith('.csv')){ googleCsv(ln.split('/').pop(),content); }
        // Gewicht
        else if(ln.includes('weight')){
          const d=tryParse(content); if(!Array.isArray(d)) return;
          d.forEach(r=>{
            const date=tagVon(r.date||r.logId);
            let kg=parseFloat(r.weight||0);
            if(!date||!(kg>0)) return;
            let pfund=/^\d\d\//.test(r.date||'');
            // Mit BMI und Körpergröße lässt sich die Einheit nachprüfen
            const bmi=parseFloat(r.bmi), h=(settings.height||0)/100;
            if(pfund&&bmi>0&&h>0) pfund=Math.abs(kg/LB_PRO_KG/(h*h)-bmi) < Math.abs(kg/(h*h)-bmi);
            if(pfund) kg=+(kg/LB_PRO_KG).toFixed(2); else kg=+kg.toFixed(1);
            gewichtTage[date]={kg,fat:r.fat?+parseFloat(r.fat).toFixed(1):null};
          });
        }
        // Schlaf
        else if(ln.includes('sleep')){
          const d=tryParse(content); if(!d) return;
          (Array.isArray(d)?d:(d.sleep||[])).forEach(r=>{
            const date=(r.dateOfSleep||r.startTime||'').slice(0,10);
            const dur=parseFloat(r.minutesAsleep||0)/60||parseFloat(r.duration||0)/3600000;
            if(date&&dur>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schlaf',data:{hours:+(dur.toFixed(1)),quality:3,note:'Fitbit'}});sl++;jsonSchlafTage.add(date);}
          });
        }
        // Aktivitäten
        else if(ln.includes('exercise')||ln.includes('activities-exercise')){
          const d=tryParse(content); if(!Array.isArray(d)) return;
          d.forEach(r=>{
            const date=tagVon(r.startTime||r.originalStartTime);
            const dur=parseInt(r.activeDuration||r.duration||0)/60000||parseInt(r.activeDuration||0);
            if(date&&dur>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'sport',data:{sportType:FB_SPORT[r.activityName]||'Sonstiges',duration:Math.round(dur),intensity:3,calories:r.calories?parseInt(r.calories):null,note:'Fitbit'}});sp++;jsonSport.push({s:wandZeit(r.startTime||r.originalStartTime),dauer:Math.round(dur)});}
          });
        }
        // Schritte
        else if(ln.includes('steps')||(ln.includes('activities-')&&ln.includes('steps'))){
          const d=tryParse(content); if(!Array.isArray(d)) return;
          d.forEach(r=>{
            const date=tagVon(r.dateTime||r.date);
            const steps=parseInt(r.value||r.steps||0);
            if(date&&steps>0) schrittTage[date]=(schrittTage[date]||0)+steps;
          });
        }
      }catch(e){errors.push('Fitbit '+name+': '+e.message);}
    });
    const neu=(date,type,data)=>entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type,data});
    // CSV-Werte nur für Tage, die nicht schon aus den JSON-Dateien kommen
    Object.entries(csvSchritte).forEach(([date,quellen])=>{
      if(schrittTage[date]) return;
      // Nicht über Quellen addieren; Health Connect nur, wenn es sonst nichts gibt
      const alle=Object.entries(quellen), eigene=alle.filter(([q])=>!/health\s*connect/i.test(q));
      schrittTage[date]=Math.round(Math.max(...(eigene.length?eigene:alle).map(([,n])=>n)));
    });
    Object.entries(csvGewicht).forEach(([date,x])=>{ if(!gewichtTage[date]) gewichtTage[date]={kg:x.kg,fat:csvFett[date]??null}; });
    Object.entries(csvSchlaf).forEach(([date,hours])=>{ if(!jsonSchlafTage.has(date)){ neu(date,'schlaf',{hours,quality:3,note:'Fitbit'}); sl++; } });
    // Dieselbe Einheit erkennt man am Beginn (±5 Min) und an der Dauer, nicht nur am Tag
    const gleich=(a,b,da,db)=>Math.abs(a-b)<=300000&&Math.abs(da-db)<=2;
    csvSport.sort((a,b)=>(b.kcal?1:0)-(a.kcal?1:0));
    const offen=csvSport.filter((x,i)=>!csvSport.slice(0,i).some(y=>gleich(x.utc,y.utc,x.dauer,y.dauer)));
    // Schon aus den JSON-Dateien da? Dort steht je nach Export Ortszeit oder UTC
    ['lokal','utc'].forEach(feld=>jsonSport.forEach(j=>{ if(j.weg) return;
      const i=offen.findIndex(x=>gleich(x[feld],j.s,x.dauer,j.dauer)); if(i>=0){ offen.splice(i,1); j.weg=true; } }));
    offen.forEach(x=>{
      neu(x.date,'sport',{sportType:FB_SPORT[x.art]||'Sonstiges',duration:x.dauer,intensity:3,calories:x.kcal,note:'Fitbit'}); sp++;
    });
    Object.entries(gewichtTage).forEach(([date,x])=>{ neu(date,'gewicht',{weight:x.kg,fat:x.fat,bmi:calcBMI(x.kg,settings.height),note:'Fitbit'}); gw++; });
    Object.entries(schrittTage).forEach(([date,steps])=>{ neu(date,'schritte',{steps,note:'Fitbit'}); sc++; });
    return {source:'Fitbit',gw,sp,sl,sc};
  };

  // ── Flo Health CSV Parser ─────────────────────────────────────────────────
  // Flo Export: Einstellungen → Daten verwalten → Daten exportieren → CSV
  // Spalten: Date, Menstruation, Cramps_intensity, Mood, Headache, Water_retention, ...
  // ─────────────────────────────────────────────────────────────────────────
  // Adapter-Mapping: Flo CSV → Vitora ZyklusEntry
  // ─────────────────────────────────────────────────────────────────────────
  const parseFlo = (rawText, entries, errors) => {
    let zk=0;
    const csvParse = (text) => {
      const lines=text.split('\n').filter(l=>l.trim());
      if(lines.length<2) return [];
      // Flo nutzt Semicolon oder Komma als Trennzeichen
      const sep=lines[0].includes(';')?';':',';
      const hdr=lines[0].split(sep).map(h=>h.trim().replace(/"/g,'').toLowerCase().replace(/\s+/g,'_'));
      return lines.slice(1).map(l=>{ const v=l.split(sep);const o={};hdr.forEach((h,i)=>o[h]=(v[i]||'').trim().replace(/"/g,''));return o; });
    };

    // Flo Menstruation-Werte → blutung-Index
    const floBlutungMap={'no_bleeding':0,'light':1,'medium':2,'heavy':3,'spotting':1,'very_heavy':4};
    // Flo Phase-Werte → phase
    const floPhaseMap={
      'menstruation':'menstruation','period':'menstruation',
      'follicular':'follikulaer','ovulation':'ovulation',
      'luteal':'luteal','pms':'luteal',
    };

    const rows=csvParse(rawText);
    rows.forEach(row=>{
      try{
        // Datum-Spalten: "date", "day", "start_date"
        const rawDate=row.date||row.day||row.start_date||'';
        const date=rawDate.slice(0,10);
        if(!date.match(/^\d{4}-\d{2}-\d{2}$/)) return;

        const blutungRaw=(row.menstruation||row.bleeding||row.period||'').toLowerCase().trim();
        const phaseRaw  =(row.phase||row.cycle_phase||'').toLowerCase().trim();

        const blutung = floBlutungMap[blutungRaw] ?? 0;
        const phase   = floPhaseMap[phaseRaw]     || (blutung>0?'menstruation':null);

        // Symptome extrahieren
        const symptome=[];
        if(row.cramps_intensity&&row.cramps_intensity!=='0'&&row.cramps_intensity.toLowerCase()!=='none') symptome.push('Krämpfe');
        if(row.headache&&row.headache.toLowerCase()!=='no')    symptome.push('Kopfschmerzen');
        if(row.backache&&row.backache.toLowerCase()!=='no')    symptome.push('Rückenschmerzen');
        if(row.nausea&&row.nausea.toLowerCase()!=='no')        symptome.push('Übelkeit');
        if(row.fatigue&&row.fatigue.toLowerCase()!=='no')      symptome.push('Müdigkeit');
        if(row.bloating&&row.bloating.toLowerCase()!=='no')    symptome.push('Blähungen');
        if(row.breast_tenderness&&row.breast_tenderness.toLowerCase()!=='no') symptome.push('Brustschmerzen');
        if(row.acne&&row.acne.toLowerCase()!=='no')            symptome.push('Akne');
        if(row.mood_swings&&row.mood_swings.toLowerCase()!=='no') symptome.push('Stimmungsschwankungen');
        if(row.cravings&&row.cravings.toLowerCase()!=='no')    symptome.push('Heißhunger');

        // Basaltemperatur
        const bbtRaw=parseFloat(row.bbt||row.basal_temperature||row.temperature||'');
        const bbt=!isNaN(bbtRaw)&&bbtRaw>30?+bbtRaw.toFixed(2):null;

        // LH-Test
        const lhRaw=(row.ovulation_test||row.lh_test||'').toLowerCase();
        const lh_test=lhRaw.includes('posit')?'positiv':lhRaw.includes('negat')?'negativ':null;

        // Nur speichern wenn irgendwas vorhanden
        if(!blutung&&!phase&&!bbt&&!lh_test&&!symptome.length) return;

        entries.push({
          id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'zyklus',
          data:{phase,blutung,bbt,lh_test,zervix:null,symptome,zyklusTag:null,
            note:'Flo Import',quelle:'flo'},
        });
        zk++;
      }catch(e){errors.push('Flo Zeile: '+e.message);}
    });
    return {source:'Flo Health',zk};
  };

  // ── Clue CSV Parser ───────────────────────────────────────────────────────
  // Clue Export: Konto → Daten exportieren → CSV (pro Kategorie eine Datei)
  // Typische Clue-Spalten: Date, Bleeding, Pain (Cramps), Mood, Energy, Sleep, ...
  // ─────────────────────────────────────────────────────────────────────────
  // Adapter-Mapping: Clue CSV → Vitora ZyklusEntry
  // ─────────────────────────────────────────────────────────────────────────
  const parseClue = (rawText, entries, errors) => {
    let zk=0;
    const sep=rawText.includes(';')?';':',';
    const lines=rawText.split('\n').filter(l=>l.trim());
    if(lines.length<2) return {source:'Clue',zk:0};
    const hdr=lines[0].split(sep).map(h=>h.trim().replace(/"/g,'').toLowerCase().replace(/\s+/g,'_'));

    // Clue Blutungs-Mapping (value: light/medium/heavy/spotting)
    const clueBlutung={'light':1,'spotting':1,'medium':2,'heavy':3,'very_heavy':4};
    // Clue Phase-Mapping
    const cluePhase={'menstruation':'menstruation','fertile_window':'follikulaer',
      'ovulation':'ovulation','luteal':'luteal','pms':'luteal','period':'menstruation'};

    lines.slice(1).forEach(line=>{
      try{
        const v=line.split(sep);
        const row={};hdr.forEach((h,i)=>row[h]=(v[i]||'').trim().replace(/"/g,''));

        const date=(row.date||row.day||'').slice(0,10);
        if(!date.match(/^\d{4}-\d{2}-\d{2}$/)) return;

        const blutungRaw=(row.bleeding||row.period||row.menstruation||'').toLowerCase().trim();
        const blutung=clueBlutung[blutungRaw]??0;
        const phaseRaw=(row.phase||row.cycle_phase||row.fertile||'').toLowerCase().trim();
        const phase=cluePhase[phaseRaw]||(blutung>0?'menstruation':null);

        // Symptome
        const symptome=[];
        const pain=row.pain||row.cramps||'';
        if(pain&&pain.toLowerCase()!=='none'&&pain!=='0') symptome.push('Krämpfe');
        if(row.headache&&row.headache.toLowerCase()!=='none') symptome.push('Kopfschmerzen');
        if(row.backache&&row.backache.toLowerCase()!=='none') symptome.push('Rückenschmerzen');
        if(row.nausea&&row.nausea.toLowerCase()!=='none')     symptome.push('Übelkeit');
        if(row.fatigue&&row.fatigue.toLowerCase()!=='none')   symptome.push('Müdigkeit');
        if(row.bloating&&row.bloating.toLowerCase()!=='none') symptome.push('Blähungen');
        if(row.tender_breasts&&row.tender_breasts.toLowerCase()!=='none') symptome.push('Brustschmerzen');

        // BBT
        const bbtRaw=parseFloat(row.temperature||row.bbt||'');
        const bbt=!isNaN(bbtRaw)&&bbtRaw>30?+bbtRaw.toFixed(2):null;
        // LH
        const lhRaw=(row.ovulation_test||row.lh||'').toLowerCase();
        const lh_test=lhRaw.includes('pos')?'positiv':lhRaw.includes('neg')?'negativ':null;
        // Zervix
        const zervixRaw=(row.fluid||row.cervical_mucus||'').toLowerCase();
        const zervixMap={'dry':'Trocken','creamy':'Cremig','watery':'Wässrig','egg_white':'Spinnbar','stretchy':'Spinnbar'};
        const zervix=zervixMap[zervixRaw]||null;

        if(!blutung&&!phase&&!bbt&&!lh_test&&!zervix&&!symptome.length) return;

        entries.push({
          id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'zyklus',
          data:{phase,blutung,bbt,lh_test,zervix,symptome,zyklusTag:null,
            note:'Clue Import',quelle:'clue'},
        });
        zk++;
      }catch(e){errors.push('Clue Zeile: '+e.message);}
    });
    return {source:'Clue',zk};
  };

  // ── CSV-Hilfen: Semikolon/Komma, Anführungszeichen, Dezimalkomma, deutsches Datum ──
  const csvZeilen = (text) => {
    const t=String(text||'').replace(/^\uFEFF/,'');
    const kopf=t.split(/\r?\n/)[0]||'';
    const sep=(kopf.split(';').length>kopf.split(',').length)?';':',';
    const teile=(l)=>{ const o=[]; let cur='', q=false;
      for(let i=0;i<l.length;i++){ const c=l[i];
        if(c==='"'){ if(q&&l[i+1]==='"'){cur+='"';i++;} else q=!q; }
        else if(c===sep&&!q){o.push(cur);cur='';}
        else cur+=c; }
      o.push(cur); return o.map(x=>x.trim()); };
    const zeilen=t.split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('#'));
    if(zeilen.length<2) return [];
    const kopfNorm=teile(zeilen[0]).map(h=>h.toLowerCase().replace(/\s*\(.*?\)\s*/g,'').replace(/\s+/g,' ').trim());
    const daten=zeilen.slice(1).map(l=>{ const v=teile(l); const o={}; kopfNorm.forEach((h,i)=>{ if(o[h]===undefined||o[h]==='') o[h]=v[i]||''; }); return o; });
    // Spaltennamen mit Einheit, z. B. „weight (lbs)“
    daten.kopf=teile(zeilen[0]).map(h=>h.toLowerCase());
    daten.namen=kopfNorm;
    return daten;
  };
  // Datum mit Schrägstrich: ob Tag oder Monat zuerst steht, gilt für die ganze Datei
  const SCHRAEG = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?!\d)/;
  const csvFolge = (zeilen) => {
    let tag1=false, tag2=false, da=false;
    zeilen.forEach(r=>{ const m=String(r.date||r.datum||'').trim().match(SCHRAEG);
      if(m){ da=true; if(+m[1]>12) tag1=true; if(+m[2]>12) tag2=true; } });
    if(!da) return null;
    return tag1&&!tag2 ? 'tmj' : tag2&&!tag1 ? 'mtj' : 'unklar';
  };
  const DATUM_UNKLAR = 'CSV: Datum mit Schrägstrich ist nicht eindeutig (Tag oder Monat zuerst). Bitte als JJJJ-MM-TT speichern.';
  const csvDatum = (d, folge) => {
    const x=String(d||'').trim();
    let m=x.match(/^(\d{4})-(\d{2})-(\d{2})/); if(m) return m[0];
    m=x.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/); if(m) return m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    m=x.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})(?!\d)/); if(m) return '20'+m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    m=x.match(SCHRAEG);
    if(m&&(folge==='tmj'||folge==='mtj')){
      const tag=folge==='tmj'?m[1]:m[2], monat=folge==='tmj'?m[2]:m[1], jahr=m[3].length===2?'20'+m[3]:m[3];
      if(+monat>=1&&+monat<=12&&+tag>=1&&+tag<=31) return jahr+'-'+monat.padStart(2,'0')+'-'+tag.padStart(2,'0');
    }
    return null;
  };
  // ganz = Feld ohne Nachkommastellen (Schritte, kcal, ml): dort trennen „,“ und „.“ Tausender
  const csvZahl = (v, ganz) => {
    let x=String(v==null?'':v).replace(/\s/g,'');
    const k=x.lastIndexOf(','), p=x.lastIndexOf('.');
    if(k>=0&&p>=0) x = k>p ? x.replace(/\./g,'').replace(',','.') : x.replace(/,/g,'');
    else if(ganz&&/^[1-9]\d{0,2}([.,]\d{3})+$/.test(x)) x=x.replace(/[.,]/g,'');
    else x=x.replace(',','.');
    const n=parseFloat(x); return isNaN(n)?0:n;
  };

  // ── MyFitnessPal CSV ──
  const parseMFP = (rawText, entries, errors) => {
    let food=0;
    const zeilen=csvZeilen(rawText);
    const folge=csvFolge(zeilen);
    if(folge==='unklar') errors.push(DATUM_UNKLAR);
    zeilen.forEach(row=>{
      try {
        const date=csvDatum(row.date||row.datum, folge);
        const kcal=csvZahl(row.calories||row.energy||row.kalorien, true);
        const water=csvZahl(row.water, true);
        if(!date) return;
        if(kcal>0||water>0){
          entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'ernaehrung',
            data:{water:Math.round(water),mealQ:3,calories:kcal>0?Math.round(kcal):null,
              note:(row.meal_name||row.meal||row['food name']||'MyFitnessPal').slice(0,50),
              productName:row['food name']||'MyFitnessPal Import',brand:'',quantity:csvZahl(row.quantity)||100,unit:'g',
              per100:{kcal:kcal,protein:csvZahl(row.protein),carbs:csvZahl(row.carbohydrates||row.carbs),fat:csvZahl(row.fat),sugar:csvZahl(row.sugar),fiber:csvZahl(row.fiber)}}});
          food++;
        }
      }catch(e){errors.push('MFP Zeile: '+e.message);}
    });
    return {source:'MyFitnessPal',food};
  };

  // ── Generic CSV (Schritte / Gewicht), auch deutsch ──
  const parseGenericCSV = (rawText, entries, errors) => {
    let count=0;
    const zeilen=csvZeilen(rawText);
    if(!zeilen.length){errors.push('CSV: Keine Daten gefunden'); return {source:'CSV',count:0};}
    if(!('date' in zeilen[0])&&!('datum' in zeilen[0])){errors.push('CSV: Keine Spalte „Datum“ oder „Date“ gefunden'); return {source:'CSV',count:0};}
    const folge=csvFolge(zeilen);
    if(folge==='unklar') errors.push(DATUM_UNKLAR);
    // Gewichtsspalte und Einheit: Angabe im Spaltennamen zählt, sonst die Einstellung der App
    const spalte=zeilen.namen.findIndex(h=>/^((weight|gewicht)([ _-]?(kg|lbs?|pounds))?|kg)$/.test(h));
    const gewName=zeilen.namen[spalte], titel=zeilen.kopf[spalte]||'';
    const pfund=/(^|[^a-z])(lbs?|pounds?)([^a-z]|$)/.test(titel) ? true : /kg|kilo/.test(titel) ? false : settings.units==='imperial';
    zeilen.forEach(row=>{
      try{
        const date=csvDatum(row.date||row.datum, folge);
        if(!date) return;
        const schritte=row.steps||row.schritte, gew=csvZahl(row[gewName]);
        if(schritte){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'schritte',data:{steps:Math.round(csvZahl(schritte, true)),note:'CSV Import'}});count++;}
        if(gew>0){entries.push({id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type:'gewicht',data:{weight:pfund?+(gew/LB_PRO_KG).toFixed(2):+gew.toFixed(1),fat:null,bmi:calcBMI(pfund?gew/LB_PRO_KG:gew,settings.height),note:'CSV Import'}});count++;}
      }catch(e){errors.push('CSV: '+e.message);}
    });
    if(!count&&folge!=='unklar') errors.push('CSV: Keine Zeilen mit Schritten oder Gewicht erkannt. Erwartet: Spalten Datum und Schritte oder Gewicht.');
    return {source:'CSV',count};
  };

  // ── Vitora JSON Backup Parser ──────────────────────────────────────────
  const parseVitoraJSON = (rawText, entries, errors) => {
    try{
      const j=JSON.parse(rawText);
      const alle=Array.isArray(j.entries)?j.entries:[];
      const imported=alle.map(e=>pruefeEintrag(e,PFLICHT_IMPORT)).filter(Boolean);
      imported.forEach(e=>entries.push(e));
      const kaputt=alle.length-imported.length;
      if(kaputt) errors.push(kaputt===1?'1 beschädigter Eintrag übersprungen.':`${kaputt} beschädigte Einträge übersprungen.`);
      const backup={ settings:saubereEinstellungen(j.settings), rezepte:saubereRezepte(j.rezepte), dismissedTips:(Array.isArray(j.dismissedTips)?j.dismissedTips:[]).filter(x=>typeof x==='string') };
      return {source:'Vohla Backup',count:imported.length,backup};
    }catch(e){errors.push('JSON: '+e.message);return {source:'Vohla Backup',count:0};}
  };

  // ── Haupt-Parser ──────────────────────────────────────────────────────────
  const readFile = async e => {
    const file = e.target.files[0];
    if (!file) return;
    setState('loading'); setParsed(null); setErr('');
    e.target.value='';
    const entries=[]; const errors=[];
    try {
      let format='unknown', stats={}, zipFiles=null, rawText=null;
      const apple = appTab==='auto' || appTab==='apple';
      const endung = file.name.toLowerCase().split('.').pop();
      let zip=null, appleEintrag=null;
      if(endung==='zip'){
        await ladeSkript('jszip-3.10.1.js');
        zip = await JSZip.loadAsync(file);
        if(apple) appleEintrag = Object.values(zip.files).find(f=>!f.dir && f.name.toLowerCase().includes('export.xml') && !f.name.includes('cda'));
      }
      if(appleEintrag){
        format='apple'; rawText = await appleAusZip(appleEintrag);
      } else if(apple && endung==='xml' && /<HealthData|HKQuantityTypeIdentifier/.test(await file.slice(0,1<<20).text())){
        format='apple'; rawText = await appleAusDatei(file);
      } else if(zip){
        zipFiles={};
        for(const [name,entry] of Object.entries(zip.files)){
          // Große Messreihen (Puls, Kalorien, Strecke je Minute) und Nicht-Textdateien werden nicht gebraucht
          // Aus den „…_GoogleData“-Ordnern nur das Ausgewertete laden (Puls usw. wäre viel zu groß)
          const unnoetig = /_GoogleData\//i.test(name) && !/(^|\/)(steps|weight|body_fat|usersleeps|userexercises)(_[^/]*)?\.csv$/i.test(name);
          if(!entry.dir && !unnoetig && /\.(csv|json|xml|txt)$/i.test(name) && !/(^|\/)(heart_rate|calories|distance|altitude|sedentary_minutes|lightly_active_minutes|moderately_active_minutes|very_active_minutes|time_in_heart_rate_zones)-/i.test(name)) {
            try{zipFiles[name]=await entry.async('string');}
            catch{errors.push('Konnte nicht lesen: '+name);}
          }
        }
        format = appTab==='auto' ? detectFormat(zipFiles,null) : appTab;
      } else {
        rawText = await file.text();
        format = appTab==='auto' ? detectFormat(null,rawText) : appTab;
      }

      if(format==='apple'||format==='apple_xml'){
        const xmlStr = zipFiles
          ? Object.entries(zipFiles).find(([n])=>n.toLowerCase().includes('export.xml')&&!n.includes('cda'))?.[1]
          : rawText;
        if(!xmlStr) throw new Error('export.xml nicht gefunden');
        const doc=new DOMParser().parseFromString(xmlStr,'text/xml');
        if(doc.querySelector('parsererror')) throw new Error('XML konnte nicht gelesen werden');
        stats=parseApple(doc,entries,errors);
      } else if(format==='google'){
        stats=parseGoogleFit(zipFiles||{},entries,errors);
      } else if(format==='samsung'){
        stats=parseSamsung(zipFiles||{},entries,errors);
      } else if(format==='fitbit'){
        stats=parseFitbit(zipFiles,rawText,entries,errors);
      } else if(format==='mfp'){
        stats=parseMFP(rawText||'',entries,errors);
      } else if(format==='flo'){
        stats=parseFlo(rawText||'',entries,errors);
      } else if(format==='clue'){
        stats=parseClue(rawText||'',entries,errors);
      } else if(format==='vitora'||format==='json'){
        stats=parseVitoraJSON(rawText||'',entries,errors);
      } else if(format==='csv-steps'||format==='csv'){
        stats=parseGenericCSV(rawText||'',entries,errors);
      } else {
        // Blindes Parsen — alle bekannten Formate probieren
        errors.push('Format nicht erkannt — versuche automatische Erkennung…');
        if(zipFiles){
          // Apple?
          const xmlEntry=Object.entries(zipFiles).find(([n])=>n.toLowerCase().includes('export.xml')&&!n.includes('cda'));
          if(xmlEntry){
            const doc=new DOMParser().parseFromString(xmlEntry[1],'text/xml');
            if(!doc.querySelector('parsererror')){stats=parseApple(doc,entries,errors);}
          }
          if(!entries.length) stats=parseSamsung(zipFiles,entries,errors);
          if(!entries.length) stats=parseGoogleFit(zipFiles,entries,errors);
          if(!entries.length) stats=parseFitbit(zipFiles,null,entries,errors);
        } else if(rawText){
          if(rawText.includes('<HealthData')){
            const doc=new DOMParser().parseFromString(rawText,'text/xml');
            if(!doc.querySelector('parsererror')) stats=parseApple(doc,entries,errors);
          } else if(rawText.trim().startsWith('[')&&rawText.includes('weight')){
            stats=parseFitbit(null,rawText,entries,errors);
          } else if(rawText.includes('{')&&rawText.includes('entries')){
            stats=parseVitoraJSON(rawText,entries,errors);
          } else if(/date|datum/i.test(rawText.split(/\r?\n/)[0]||'')){
            stats=parseGenericCSV(rawText,entries,errors);
          }
        }
      }

      if(entries.length===0){
        const echte=errors.filter(x=>!/versuche automatische Erkennung/.test(x));
        throw new Error(echte.length?echte.join(' · '):'Keine importierbaren Daten gefunden. Prüfe, ob die Datei Spalten wie „Datum“ und „Gewicht“ oder „Schritte“ hat.');
      }

      const dates=entries.length?entries.map(e=>e.date).sort():['—','—'];
      setParsed({entries,stats,errors,from:dates[0],to:dates[dates.length-1]});
      setState('preview');
    } catch(err){
      setErr(err.message||'Unbekannter Fehler');
      setState('error');
    }
  };

  const confirm = () => { setState('done'); onImport(parsed.entries, parsed.stats?.backup); };
  const reset   = () => { setState('idle'); setParsed(null); setErr(''); };

  const APPS=[
    {id:'auto',     l:'Automatisch'},
    {id:'apple',    l:'Apple Health'},
    {id:'google',   l:'Google Fit'},
    {id:'samsung',  l:'Samsung Health'},
    {id:'fitbit',   l:'Fitbit'},
    {id:'mfp',      l:'MyFitnessPal'},
    {id:'json',     l:'Vohla JSON'},
    {id:'csv',      l:'Eigene CSV'},
    {id:'flo',      l:'Flo'},
    {id:'clue',     l:'Clue'},
  ];

  const HINTS={
    auto:'Format wird automatisch erkannt',
    apple:'Health App → Profil-Bild → Alle Gesundheitsdaten exportieren → ZIP auswählen',
    google:'Google Takeout → Fit → ZIP auswählen',
    samsung:'Samsung Health → Einstellungen → Persönliche Daten herunterladen → Ordner als ZIP packen und auswählen',
    fitbit:'Google Takeout → Google Health (früher Fitbit) → ZIP auswählen',
    mfp:'MyFitnessPal → Daten exportieren → diary.csv auswählen',
    json:'Vohla → Daten → JSON Backup → Datei auswählen',
    csv:'CSV mit Spalten Datum und Schritte oder Gewicht (Komma oder Semikolon, auch 01.12.2026)',
    flo:'CSV mit Datum und Menstruation. Der eigene Flo-Export (JSON) wird noch nicht gelesen.',
    clue:'CSV mit Datum und Blutung. Der eigene Clue-Export (JSON) wird noch nicht gelesen.',
  };

  const ACCEPT={auto:'.zip,.xml,.json,.csv',apple:'.zip,.xml',google:'.zip,.json',
    samsung:'.zip',fitbit:'.zip,.json',mfp:'.csv',json:'.json',csv:'.csv',
    flo:'.csv',clue:'.csv'};

  return (
    <div style={ST.card}>
      <div style={{fontSize:14,fontWeight:600,marginBottom:12}}>Health-Daten importieren</div>

      {/* App-Auswahl */}
      <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:12}}>
        {APPS.map(a=>(
          <button key={a.id} onClick={()=>setApp(a.id)}
            style={{padding:'5px 11px',borderRadius:6,fontSize:11,fontWeight:appTab===a.id?600:400,
              border:`1px solid ${appTab===a.id?C.accent:C.border}`,
              background:appTab===a.id?`${C.accent}18`:'transparent',
              color:appTab===a.id?C.accent:C.muted}}>
            {a.l}
          </button>
        ))}
      </div>

      {state==='idle'&&<>
        <div style={{fontSize:12,color:C.muted,marginBottom:14,padding:'8px 12px',
          background:`${C.border}44`,borderRadius:8,lineHeight:1.7}}>
          {HINTS[appTab]}
        </div>
        <label style={{...ST.btn(C.accent),display:'block',textAlign:'center',cursor:'pointer'}}>
          Datei auswählen
          <input type="file" accept={ACCEPT[appTab]||'.zip,.xml,.json,.csv'} onChange={readFile} style={{display:'none'}}/>
        </label>
      </>}

      {state==='loading'&&(
        <div style={{textAlign:'center',padding:'20px 0',color:C.muted,fontSize:13}}>Wird verarbeitet…</div>
      )}

      {state==='preview'&&parsed&&<>
        <div style={{fontSize:13,fontWeight:600,marginBottom:8,color:C.accent}}>
          {parsed.stats?.source||'Import'} — {anzEintraege(parsed.entries.length)}
        </div>
        <div style={{fontSize:12,color:C.muted,marginBottom:10}}>
          Zeitraum: {fmtD(parsed.from)} — {fmtD(parsed.to)}
        </div>
        {/* Statistik */}
        <div style={{marginBottom:10}}>
          {[['Gewicht',parsed.stats?.gw,C.accent],['Sport',parsed.stats?.sp,C.sport],
            ['Schlaf',parsed.stats?.sl,C.sleep],['Schritte',parsed.stats?.sc,C.steps],
            ['Ernährung',parsed.stats?.food,C.water],['Sonstige',parsed.stats?.count,C.muted]
          ].filter(([,v])=>v>0).map(([l,v,c])=>(
            <div key={l} style={{display:'flex',justifyContent:'space-between',padding:'5px 0',borderBottom:`1px solid ${C.border}44`,fontSize:12}}>
              <div style={{display:'flex',alignItems:'center',gap:8}}><div style={{width:3,height:10,background:c,borderRadius:1}}/><span style={{color:C.muted}}>{l}</span></div>
              <span style={{color:c,fontWeight:600}}>{v?.toLocaleString(LOC)}</span>
            </div>
          ))}
        </div>
        {/* Warnungen / Fehler */}
        {parsed.errors.length>0&&(
          <div style={{marginBottom:12,padding:'8px 12px',background:`${C.danger}14`,borderRadius:8}}>
            <div style={{fontSize:11,fontWeight:600,color:C.danger,marginBottom:6}}>
              {parsed.entries.length>0?'Teilweise nicht importierbar:':'Fehler beim Import:'}
            </div>
            {parsed.errors.slice(0,5).map((e,i)=>(
              <div key={i} style={{fontSize:11,color:C.danger,lineHeight:1.6}}>• {e}</div>
            ))}
            {parsed.errors.length>5&&<div style={{fontSize:11,color:C.muted}}>…und {parsed.errors.length-5} weitere</div>}
          </div>
        )}
        {parsed.stats?.backup&&(
          <div style={{fontSize:11,color:C.muted,marginBottom:10,lineHeight:1.6}}>
            Einstellungen werden aus dem Backup übernommen, Rezepte ergänzt.
          </div>
        )}
        {parsed.entries.length>0&&<>
          <button style={{...ST.btn(C.accent),marginBottom:8}} onClick={confirm}>Importieren</button>
          <button style={ST.outbtn(C.muted)} onClick={reset}>Abbrechen</button>
        </>}
        {parsed.entries.length===0&&<button style={ST.outbtn(C.muted)} onClick={reset}>Zurück</button>}
      </>}

      {state==='done'&&<>
        {store.problem!=='speichern'&&<div style={{fontSize:12,color:C.success,marginBottom:14,padding:'10px 14px',background:`${C.success}14`,borderRadius:8}}>
          Import abgeschlossen.
        </div>}
        <button style={ST.outbtn(C.muted)} onClick={reset}>Weiteren Import</button>
      </>}

      {state==='error'&&<>
        <div style={{fontSize:12,color:C.danger,marginBottom:14,padding:'10px 14px',background:`${C.danger}14`,borderRadius:8,lineHeight:1.6}}>
          <b>Fehler:</b> {errMsg}
        </div>
        <button style={ST.outbtn(C.muted)} onClick={reset}>Nochmal</button>
      </>}
    </div>
  );
}


// ── Kalorienziel-Rechner (Mifflin-St Jeor) ───────────────────────────────────
// ══════════════════════════════════════════════════════════════════════════════
// MAKRONÄHRSTOFF-RECHNER
//
// Berechnungslogik — alle Quellen: DGE, WHO, ISSN Position Stand 2017
//
// Pipeline: kcal → Protein → Fett → Kohlenhydrate (Restkalorien) → Ballaststoffe
//
// 1. PROTEIN (höchste Priorität — Muskelmasse & Sättigung)
//    Quelle: ISSN Position Stand 2017, Morton et al. 2018
//    • Defizit  (goal < -200 kcal): 2.2 g/kg  — Muskelerhalt im Kaloriendefizit
//    • Surplus  (goal > 0 kcal):    2.0 g/kg  — Muskelaufbau
//    • Maintenance:                 1.8 g/kg  — allgemeines Wohlbefinden
//    Energiewert: 4 kcal/g
//
// 2. FETT (zweite Priorität — Hormonsystem & fettlösliche Vitamine)
//    Quelle: DGE 2019, EFSA
//    • Minimum:  0.8 g/kg Körpergewicht (Hormonproduktion)
//    • Optimum:  27% der Gesamtkalorien (Mitte des DGE-Zielbereichs 25-30%)
//    • Ergebnis: max(minimum_by_weight, target_by_pct)
//    Energiewert: 9 kcal/g
//
// 3. KOHLENHYDRATE (Restkalorien nach Protein + Fett)
//    Quelle: DGE — kein absolutes Minimum (außer Gehirnfunktion ~130g/Tag)
//    • Restkalorien / 4 kcal/g
//    • Mindest-Floor: 100g/Tag (Gehirnfunktion, Sportleistung)
//    • Wenn Budget zu knapp: Fett wird leicht reduziert, nie Protein
//    Energiewert: 4 kcal/g
//
// 4. BALLASTSTOFFE (separat — zählen als Teil der Kohlenhydrate)
//    Quelle: DGE: mind. 30g/Tag; WHO: 14g/1000 kcal
//    • fiber = max(30g, round(kcal/1000 × 14))
//
// WASSER (Bonus-Berechnung)
//    Quelle: DGE: 35ml/kg/Tag als Grundregel
//    • water_ml = weight × 35 (adjustiert für Aktivitätsniveau)
// ══════════════════════════════════════════════════════════════════════════════

function berechneMakros(kcal, weight, goalDelta) {
  if (!kcal || !weight || kcal < 1 || weight < 1) return null;

  // ── 1. Protein ────────────────────────────────────────────────────────────
  const pFaktor  = goalDelta < -200 ? 2.2 : goalDelta > 0 ? 2.0 : 1.8;
  const protein  = Math.round(weight * pFaktor);
  const pKcal    = protein * 4;

  // ── 2. Fett ───────────────────────────────────────────────────────────────
  const fatMin   = Math.round(weight * 0.8);               // Minimum nach Gewicht
  const fatOpt   = Math.round((kcal * 0.27) / 9);          // 27% der Gesamtkalorien
  let   fat      = Math.max(fatMin, fatOpt);
  let   fKcal    = fat * 9;

  // ── 3. Kohlenhydrate ──────────────────────────────────────────────────────
  let restKcal = kcal - pKcal - fKcal;
  // Wenn Budget zu knapp → Fett auf Minimum reduzieren
  if (restKcal < fatMin * 4) {                              // weniger als Mindest-Carb-Budget
    fat    = fatMin;
    fKcal  = fat * 9;
    restKcal = kcal - pKcal - fKcal;
  }
  const carbs = Math.max(100, Math.round(restKcal / 4));    // mind. 100g/Tag

  // ── 4. Ballaststoffe ──────────────────────────────────────────────────────
  const fiber = Math.max(30, Math.round(kcal / 1000 * 14));

  // ── 5. Wasser (Bonus) ─────────────────────────────────────────────────────
  const water = Math.round(weight * 35 / 100) * 100;        // auf 100ml gerundet

  return { protein, carbs, fat, fiber, water };
}

// Makro-Verteilung in % der Kalorien berechnen
function makroVerteilung(macros) {
  const total = macros.protein * 4 + macros.carbs * 4 + macros.fat * 9;
  if (!total) return { p:0, c:0, f:0 };
  return {
    p: Math.round(macros.protein * 4 / total * 100),
    c: Math.round(macros.carbs   * 4 / total * 100),
    f: Math.round(macros.fat     * 9 / total * 100),
  };
}

function KalorienRechner({ settings, onSave, lastWeight, onUpdateSettings }) {
  // Daten aus Einstellungen & Einträgen vorausfüllen
  const [step, setStep] = useState(0);
  const [sex,  setSex]  = useState(settings.sex||'m');
  const [age,  setAge]  = useState(settings.alter ? String(settings.alter) : '');
  const [kg,   setKg]   = useState(lastWeight ? String(Math.round(wAnz(lastWeight))) : '');
  const [cm,   setCm]   = useState(String(Math.round(lAnz(settings.height||175))));
  const [act,  setAct]  = useState(settings.lastAct||1.55);
  const [goal, setGoal] = useState(settings.lastGoal??0);

  // ── Makro-Override-State ──────────────────────────────────────────────────
  // null = auto-berechnet, number = manuell überschrieben
  const [mo, setMO] = useState({protein:null, carbs:null, fat:null, fiber:null});
  const [editMacro, setEM] = useState(null);  // welches Makro wird gerade editiert
  const [editVal,   setEV] = useState('');

  const ACT_LEVELS = [
    { val:1.2,   label:'Kaum aktiv',    sub:'Meist sitzend, z. B. Büro oder Studium' },
    { val:1.375, label:'Leicht aktiv',  sub:'Viel Gehen oder Stehen im Alltag' },
    { val:1.55,  label:'Aktiv',         sub:'Körperlich arbeiten, kaum sitzen' },
    { val:1.725, label:'Sehr aktiv',    sub:'Schwere körperliche Arbeit' },
    { val:1.9,   label:'Extrem aktiv',  sub:'Schwerstarbeit den ganzen Tag' },
  ];
  const GOALS = [
    { val:-700, label:'Stark abnehmen',   sub:'~700 kcal Defizit / Tag' },
    { val:-400, label:'Moderat abnehmen', sub:'~400 kcal Defizit / Tag' },
    { val:0,    label:'Gewicht halten',   sub:'Kalorienbedarf exakt' },
    { val:250,  label:'Muskeln aufbauen', sub:'~250 kcal Überschuss / Tag' },
  ];

  const calc = () => {
    const w=wEin(kg), h=lEin(cm), a=+age;
    if(!w||!h||!a) return null;
    const bmr = sex==='m' ? 10*w+6.25*h-5*a+5 : 10*w+6.25*h-5*a-161;
    return Math.round(bmr * act + goal);
  };

  const goTo = (s) => setStep(s); // Kein onUpdateSettings hier! Würde App re-rendern → State-Reset

  const STEP_LABELS = ['Körper', 'Aktivität', 'Ziel', 'Ergebnis'];
  const result = step===3 ? calc() : null;

  // Quell-Hinweis für vorausgefüllte Felder
  const Hint = ({text}) => (
    <div style={{fontSize:10,color:C.success,marginTop:-10,marginBottom:10,display:'flex',alignItems:'center',gap:4}}>
      <span>✓</span><span>{text}</span>
    </div>
  );

  return (
    <div>
      {/* Klickbare Schritt-Tabs — alle direkt anwählbar */}
      <div style={{display:'flex',gap:4,marginBottom:16}}>
        {STEP_LABELS.map((l,i)=>(
          <button key={i}
            onClick={()=>setStep(i)}
            style={{flex:1,textAlign:'center',padding:'5px 0',
              fontSize:10,borderRadius:4,letterSpacing:0.4,
              cursor:'pointer',border:'none',
              background:i===step?`${C.accent}20`:i<step?`${C.success}14`:'transparent',
              color:i===step?C.accent:i<step?C.success:C.hint,
              outline:`1px solid ${i===step?C.accent:i<step?C.success:C.border}`}}>
            {i<step?'✓ ':''}{l}
          </button>
        ))}
      </div>

      {/* ── Schritt 0: Körperdaten ── */}
      {step===0&&<>
        <label style={ST.lbl}>Geschlecht</label>
        <div style={{display:'flex',gap:8,marginBottom:14}}>
          {[['m','Männlich'],['f','Weiblich']].map(([v,l])=>(
            <button key={v} onClick={()=>setSex(v)}
              style={{flex:1,padding:'10px',borderRadius:8,fontSize:13,
                fontWeight:sex===v?600:400,cursor:'pointer',
                border:`1px solid ${sex===v?C.accent:C.border}`,
                background:sex===v?`${C.accent}18`:'transparent',
                color:sex===v?C.accent:C.muted}}>{l}</button>
          ))}
        </div>

        <label style={ST.lbl}>Alter (Jahre)</label>
        <input style={ST.inp} type="number" inputMode="numeric" placeholder="25"
          value={age} onChange={e=>setAge(e.target.value)}/>

        <label style={ST.lbl}>{`Gewicht (${wU})`}</label>
        <input style={ST.inp} type="number" step="0.1" inputMode="decimal" placeholder={IMP?'165':'75'}
          value={kg} onChange={e=>setKg(e.target.value)}/>
        {lastWeight&&<Hint text={`Aus letztem Eintrag: ${Math.round(wAnz(lastWeight))} ${wU}`}/>}

        <label style={ST.lbl}>{`Körpergröße (${lU})`}</label>
        <input style={ST.inp} type="number" inputMode="numeric" placeholder={IMP?'69':'175'}
          value={cm} onChange={e=>setCm(e.target.value)}/>
        {settings.height&&<Hint text={`Aus Einstellungen: ${Math.round(lAnz(settings.height))} ${lU}`}/>}
      </>}

      {/* ── Schritt 1: Aktivitätslevel ── */}
      {step===1&&<>
        <div style={{fontSize:12,color:C.muted,marginBottom:12,lineHeight:1.6}}>
          Wie aktiv bist du im Alltag, ohne Sport? Training trägst du extra ein, Vohla addiert die verbrannten Kalorien dann am Tag dazu.
        </div>
        {ACT_LEVELS.map(a=>(
          <button key={a.val} onClick={()=>setAct(a.val)}
            style={{width:'100%',textAlign:'left',padding:'12px 14px',marginBottom:6,
              borderRadius:10,cursor:'pointer',display:'block',
              border:`1px solid ${act===a.val?C.accent:C.border}`,
              background:act===a.val?`${C.accent}14`:'transparent'}}>
            <div style={{fontSize:13,fontWeight:act===a.val?600:400,
              color:act===a.val?C.accent:C.text}}>{a.label}</div>
            <div style={{fontSize:11,color:C.muted,marginTop:2}}>{a.sub}</div>
          </button>
        ))}
      </>}

      {/* ── Schritt 2: Ziel ── */}
      {step===2&&<>
        <div style={{fontSize:12,color:C.muted,marginBottom:12,lineHeight:1.6}}>
          Was ist dein aktuelles Ziel?
        </div>
        {GOALS.map(g=>(
          <button key={g.val} onClick={()=>setGoal(g.val)}
            style={{width:'100%',textAlign:'left',padding:'12px 14px',marginBottom:6,
              borderRadius:10,cursor:'pointer',display:'block',
              border:`1px solid ${goal===g.val?C.accent:C.border}`,
              background:goal===g.val?`${C.accent}14`:'transparent'}}>
            <div style={{fontSize:13,fontWeight:goal===g.val?600:400,
              color:goal===g.val?C.accent:C.text}}>{g.label}</div>
            <div style={{fontSize:11,color:C.muted,marginTop:2}}>{g.sub}</div>
          </button>
        ))}
      </>}

      {/* ── Schritt 3: Ergebnis + Makros ── */}
      {step===3&&<>
        {result ? (()=>{
          // ── Makros berechnen ──────────────────────────────────────────────
          const computed = berechneMakros(result, wEin(kg), goal);
          // Finale Werte: Override hat Vorrang, sonst berechneter Wert
          const final = computed ? {
            protein: mo.protein ?? computed.protein,
            carbs:   mo.carbs   ?? computed.carbs,
            fat:     mo.fat     ?? computed.fat,
            fiber:   mo.fiber   ?? computed.fiber,
            water:   computed.water,
          } : null;

          const vert = final ? makroVerteilung(final) : null;

          // ── Makro-Karte ───────────────────────────────────────────────────
          const MACRO_DEF = [
            { key:'protein', label:'Eiweiß',        unit:'g',  color:C.sport,   hint:`${(wEin(kg)*1.8).toFixed(0)}–${(wEin(kg)*2.2).toFixed(0)}g als Richtwert bei Krafttraining` },
            { key:'carbs',   label:'Kohlenhydrate',  unit:'g',  color:C.water,   hint:'Rest-Kalorien nach Protein + Fett' },
            { key:'fat',     label:'Fett',           unit:'g',  color:C.mood,    hint:`Min. ${Math.round(wEin(kg)*0.8)}g (0.8g/kg KG)` },
            { key:'fiber',   label:'Ballaststoffe',  unit:'g',  color:C.success, hint:'DGE: min. 30g/Tag' },
          ];

          const commitEdit = () => {
            const v = parseFloat(editVal);
            if (!isNaN(v) && v > 0) setMO(prev=>({...prev,[editMacro]:Math.round(v)}));
            setEM(null); setEV('');
          };

          return <>
            {/* ── Kalorien-Hero ── */}
            <div style={{textAlign:'center',padding:'14px 0 10px'}}>
              <div style={{fontSize:10,color:C.muted,letterSpacing:1,textTransform:'uppercase',marginBottom:6}}>
                Täglicher Kalorienbedarf
              </div>
              <div style={{fontSize:48,fontWeight:700,color:C.accent,lineHeight:1}}>
                {result.toLocaleString(LOC)}
              </div>
              <div style={{fontSize:13,color:C.muted,marginTop:3}}>kcal / Tag</div>
            </div>

            {/* ── Eingaben-Summary (kompakt) ── */}
            <div style={{...ST.card,background:C.cardAlt,marginBottom:14,padding:'10px 14px'}}>
              <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                {[
                  [sex==='m'?'♂':'♀', ''],
                  [age, 'J.'],
                  [Math.round(+kg), wU],
                  [cm, lU],
                  [ACT_LEVELS.find(a=>a.val===act)?.label, ''],
                  [GOALS.find(g=>g.val===goal)?.label, ''],
                  ['BMR: '+Math.round(sex==='m'?10*wEin(kg)+6.25*lEin(cm)-5*+age+5:10*wEin(kg)+6.25*lEin(cm)-5*+age-161), 'kcal'],
                ].map(([v,u],i)=> v ? (
                  <span key={i} style={{fontSize:11,padding:'2px 8px',borderRadius:6,
                    background:`${C.accent}14`,color:C.muted}}>
                    {v}{u?' '+u:''}
                  </span>
                ) : null)}
              </div>
            </div>

            {/* ══ Makronährstoff-Ziele ══ */}
            {computed && final && <>
              <div style={{fontSize:10,color:C.muted,letterSpacing:1,textTransform:'uppercase',
                marginBottom:10,display:'flex',alignItems:'center',justifyContent:'space-between'}}>
                <span>Makronährstoff-Ziele</span>
                {Object.values(mo).some(v=>v!==null) && (
                  <button onClick={()=>setMO({protein:null,carbs:null,fat:null,fiber:null})}
                    style={{fontSize:10,color:C.muted,background:'none',border:`1px solid ${C.border}`,
                      borderRadius:5,padding:'2px 8px',cursor:'pointer',fontFamily:'inherit'}}>
                    Reset alle
                  </button>
                )}
              </div>

              {/* Makro-Karten Grid */}
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:14}}>
                {MACRO_DEF.map(m => {
                  const val     = final[m.key];
                  const calcVal = computed[m.key];
                  const isOverride = mo[m.key] !== null;
                  const isEditing  = editMacro === m.key;
                  const pctOfKcal  = m.key!=='fiber'
                    ? Math.round((val * (m.key==='fat'?9:4)) / result * 100)
                    : null;

                  return (
                    <div key={m.key} style={{
                      ...ST.card, padding:'12px',
                      border:`1px solid ${isOverride?m.color+'60':C.border}`,
                      background: isOverride?`${m.color}08`:C.card,
                    }}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                        <span style={{fontSize:10,color:m.color,letterSpacing:0.6,textTransform:'uppercase',fontWeight:600}}>
                          {m.label}
                        </span>
                        {isOverride && (
                          <button onClick={()=>setMO(prev=>({...prev,[m.key]:null}))}
                            style={{fontSize:9,color:C.hint,background:'none',border:'none',
                              cursor:'pointer',padding:'0 2px',fontFamily:'inherit'}}>
                            ↺
                          </button>
                        )}
                      </div>

                      {isEditing ? (
                        <div style={{display:'flex',gap:4,alignItems:'center',marginBottom:4}}>
                          <input
                            autoFocus
                            type="number" inputMode="numeric"
                            value={editVal}
                            onChange={e=>setEV(e.target.value)}
                            onKeyDown={e=>{ if(e.key==='Enter') commitEdit(); if(e.key==='Escape'){setEM(null);setEV('');} }}
                            style={{...ST.inp,marginBottom:0,padding:'6px 8px',fontSize:14,
                              flex:1,borderColor:m.color}}
                            placeholder={String(val)}/>
                          <button onClick={commitEdit}
                            style={{padding:'6px 10px',borderRadius:6,fontSize:11,fontWeight:600,
                              background:m.color,color:C.bg,border:'none',cursor:'pointer',flexShrink:0}}>
                            ✓
                          </button>
                        </div>
                      ) : (
                        <div style={{display:'flex',alignItems:'baseline',gap:3,marginBottom:4}}>
                          <span style={{fontSize:26,fontWeight:700,
                            color:isOverride?m.color:C.text,lineHeight:1}}>
                            {val}
                          </span>
                          <span style={{fontSize:11,color:C.muted}}>{m.unit}</span>
                          {isOverride && (
                            <span style={{fontSize:9,color:m.color,marginLeft:2}}>✎</span>
                          )}
                        </div>
                      )}

                      {/* Kcal-Anteil */}
                      {pctOfKcal !== null && (
                        <div style={{marginBottom:6}}>
                          <div style={{display:'flex',justifyContent:'space-between',
                            fontSize:9,color:C.hint,marginBottom:2}}>
                            <span>{m.key==='fat'?val*9:val*4} kcal</span>
                            <span>{pctOfKcal}%</span>
                          </div>
                          <div style={{height:2,borderRadius:1,background:C.faint}}>
                            <div style={{width:`${Math.min(100,pctOfKcal)}%`,height:'100%',
                              borderRadius:1,background:m.color}}/>
                          </div>
                        </div>
                      )}

                      {/* Bearbeiten-Button / Hint */}
                      {!isEditing && (
                        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                          <span style={{fontSize:9,color:C.hint,lineHeight:1.4,flex:1,paddingRight:4}}>
                            {isOverride
                              ? <span style={{color:m.color+'AA'}}>Manuell · berechnet: {calcVal}g</span>
                              : m.hint}
                          </span>
                          <button
                            onClick={()=>{ setEM(m.key); setEV(String(val)); }}
                            style={{fontSize:10,color:C.hint,background:`${C.faint}18`,
                              border:`1px solid ${C.faint}30`,borderRadius:5,
                              padding:'3px 7px',cursor:'pointer',flexShrink:0,fontFamily:'inherit'}}>
                            ✎
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* ── Makro-Verteilungs-Balken ── */}
              <div style={{...ST.card,padding:'12px 14px',marginBottom:14}}>
                <div style={{fontSize:10,color:C.muted,letterSpacing:0.6,marginBottom:8}}>
                  Kalorienverteilung
                </div>
                {/* Stacked Bar */}
                <div style={{display:'flex',height:10,borderRadius:5,overflow:'hidden',marginBottom:8}}>
                  <div style={{width:`${vert.p}%`,background:C.sport,transition:'width 0.3s'}}/>
                  <div style={{width:`${vert.c}%`,background:C.water,transition:'width 0.3s'}}/>
                  <div style={{width:`${vert.f}%`,background:C.mood,  transition:'width 0.3s'}}/>
                </div>
                <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
                  {[
                    [C.sport, `Eiweiß ${vert.p}%`,         `${final.protein}g`],
                    [C.water, `Kohlenhydrate ${vert.c}%`,  `${final.carbs}g`],
                    [C.mood,  `Fett ${vert.f}%`,           `${final.fat}g`],
                  ].map(([col,lbl,val2])=>(
                    <div key={lbl} style={{display:'flex',alignItems:'center',gap:5}}>
                      <div style={{width:8,height:8,borderRadius:2,background:col,flexShrink:0}}/>
                      <span style={{fontSize:10,color:C.muted}}>{lbl}</span>
                      <span style={{fontSize:10,color:C.text,fontWeight:600}}>{val2}</span>
                    </div>
                  ))}
                </div>
                {/* Wasser-Empfehlung */}
                <div style={{marginTop:10,paddingTop:10,borderTop:`1px solid ${C.border}33`,
                  display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                  <span style={{fontSize:10,color:C.water}}>💧 Wasserempfehlung</span>
                  <span style={{fontSize:11,fontWeight:600,color:C.water}}>{vAnz(final.water)} {vU}/Tag</span>
                </div>
              </div>

              {/* ── Wissen kompakt ── */}
              <div style={{fontSize:10,color:C.hint,lineHeight:1.7,marginBottom:14,
                padding:'8px 12px',background:C.cardAlt,borderRadius:8,border:`1px solid ${C.border}`}}>
                <strong style={{color:C.muted}}>Methode:</strong> Mifflin-St-Jeor BMR × PAL (Aktivitätsfaktor).<br/>
                <strong style={{color:C.muted}}>Protein:</strong> ISSN 2017 — {goal<-200?'2.2':'goal'>0?'2.0':'1.8'}g/kg für dein Ziel.<br/>
                <strong style={{color:C.muted}}>Fett:</strong> DGE — min. 0.8g/kg, Ziel 27% der Kalorien.<br/>
                <strong style={{color:C.muted}}>Carbs:</strong> Restkalorien · <strong style={{color:C.muted}}>Ballaststoffe:</strong> DGE min. 30g/Tag.
              </div>
            </>}

            {/* ── Ziele übernehmen ── */}
            <button style={{...ST.btn(C.accent),marginBottom:8}}
              onClick={()=>{
                const f = final || {};
                onUpdateSettings({
                  sex, alter:+age||null, lastAct:act, lastGoal:goal,
                  ...(f.protein ? {proteinZiel:        f.protein}  : {}),
                  ...(f.carbs   ? {kohlenhydrateZiel:  f.carbs}    : {}),
                  ...(f.fat     ? {fettZiel:            f.fat}      : {}),
                  ...(f.fiber   ? {ballaststoffeZiel:   f.fiber}    : {}),
                  ...(f.water   ? {wasserZiel:          f.water}    : {}),
                });
                onSave(result);
              }}>
              {result.toLocaleString(LOC)} kcal + Makros als Ziele setzen
            </button>
            <button style={{...ST.outbtn(C.muted)}}
              onClick={()=>{
                onUpdateSettings({sex,alter:+age||null,lastAct:act,lastGoal:goal});
                onSave(result);
              }}>
              Nur Kalorien übernehmen
            </button>
          </>;
        })() : (
          <div style={{textAlign:'center',padding:'20px',color:C.danger,fontSize:13,lineHeight:1.6}}>
            Bitte Alter in Schritt 1 eingeben —<br/>ohne Alter kann der Grundumsatz nicht berechnet werden.
          </div>
        )}
      </>}

      {/* ── Navigation ── */}
      <div style={{display:'flex',gap:8,marginTop:12}}>
        {step>0&&(
          <button style={{...ST.outbtn(C.muted),flex:1}}
            onClick={()=>goTo(step-1)}>
            ← Zurück
          </button>
        )}
        {step<3&&(
          <button style={{...ST.btn(C.accent),flex:2}}
            onClick={()=>goTo(step+1)}>
            {step===2?'Berechnen →':'Weiter →'}
          </button>
        )}
      </div>
    </div>
  );
}


// ── Sortierbare Chart-Liste (Drag & Drop + ▲/▼) ──────────────────────────────
function SortableChartList({ initialOrder, defs, onSave, onCancel }) {
  const [localOrder, setLocalOrder] = useState([...initialOrder]);
  const [dragIdx,    setDragIdx]    = useState(null);
  const [overIdx,    setOverIdx]    = useState(null);
  const defMap   = Object.fromEntries(defs.map(d=>[d.id,d]));
  const itemRefs = useRef({});

  const move = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= localOrder.length) return;
    setLocalOrder(prev => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const applyDrop = (from, to) => {
    if (from === to || to === null) return;
    setLocalOrder(prev => {
      const next = [...prev];
      const [removed] = next.splice(from, 1);
      next.splice(to, 0, removed);
      return next;
    });
  };

  // ── Touch Drag ───────────────────────────────────────────────────────────
  const touchState = useRef({ active: false, startY: 0 });

  const onTouchStart = (e, idx) => {
    touchState.current = { active: true, startY: e.touches[0].clientY };
    setDragIdx(idx);
    setOverIdx(idx);
  };

  const onTouchMove = (e, idx) => {
    if (!touchState.current.active) return;
    // Scroll des Seiten-Body verhindern während Drag
    const touch = e.touches[0];
    let hit = null;
    for (const [id, el] of Object.entries(itemRefs.current)) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (touch.clientY >= r.top && touch.clientY <= r.bottom) {
        hit = localOrder.indexOf(id);
        break;
      }
    }
    if (hit !== null && hit !== overIdx) setOverIdx(hit);
  };

  const onTouchEnd = (e, idx) => {
    if (!touchState.current.active) return;
    touchState.current.active = false;
    applyDrop(dragIdx, overIdx);
    setDragIdx(null);
    setOverIdx(null);
  };

  return (
    <div>
      <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:10}}>
        Ziehen oder ▲/▼ tippen
      </div>

      {localOrder.map((id, idx) => {
        const def = defMap[id];
        if (!def) return null;
        const isFirst    = idx === 0;
        const isLast     = idx === localOrder.length - 1;
        const isDragging = dragIdx === idx;
        const dropAbove  = overIdx === idx && dragIdx !== null && dragIdx > idx;
        const dropBelow  = overIdx === idx && dragIdx !== null && dragIdx < idx;

        return (
          <div
            key={id}
            ref={el => { itemRefs.current[id] = el; }}
            onTouchStart={e => onTouchStart(e, idx)}
            onTouchMove={e => onTouchMove(e, idx)}
            onTouchEnd={e => onTouchEnd(e, idx)}
            style={{
              display:'flex', alignItems:'center', gap:8,
              padding:'8px 2px',
              marginTop:  dropAbove ? 0 : 0,
              borderTop:  dropAbove ? `2px solid ${C.accent}` : '2px solid transparent',
              borderBottom: dropBelow ? `2px solid ${C.accent}` : `1px solid ${C.border}`,
              background: isDragging ? `${def.color}18` : 'transparent',
              opacity: isDragging ? 0.55 : 1,
              transition: 'border-color 0.1s, background 0.1s, opacity 0.1s',
              touchAction: 'none',
              userSelect: 'none', WebkitUserSelect: 'none',
            }}>

            {/* Drag handle */}
            <span style={{
              fontSize:18, color:C.hint, flexShrink:0, lineHeight:1,
              padding:'0 2px', cursor:'grab', touchAction:'none',
            }}>⠿</span>

            <div style={{width:3,height:12,background:def.color,borderRadius:1,flexShrink:0}}/>

            <span style={{flex:1,fontSize:13,color:C.text,lineHeight:1.2,pointerEvents:'none'}}>
              {def.title.split(' (')[0]}
            </span>

            <button onClick={e=>{e.stopPropagation();move(idx,-1);}}
              style={{background:'none',border:'none',padding:'6px 8px',
                color:isFirst?C.hint:C.muted,fontSize:14,lineHeight:1,
                cursor:isFirst?'default':'pointer',opacity:isFirst?0.25:1,
                touchAction:'auto',WebkitTapHighlightColor:'transparent'}}>▲</button>

            <button onClick={e=>{e.stopPropagation();move(idx,1);}}
              style={{background:'none',border:'none',padding:'6px 8px',
                color:isLast?C.hint:C.muted,fontSize:14,lineHeight:1,
                cursor:isLast?'default':'pointer',opacity:isLast?0.25:1,
                touchAction:'auto',WebkitTapHighlightColor:'transparent'}}>▼</button>
          </div>
        );
      })}

      <div style={{display:'flex',gap:8,marginTop:14}}>
        <button style={{...ST.outbtn(C.muted),flex:1,padding:10,fontSize:13}} onClick={onCancel}>
          Abbrechen
        </button>
        <button style={{...ST.btn(C.accent),flex:2,padding:10,fontSize:13}} onClick={()=>onSave(localOrder)}>
          ✓ Speichern
        </button>
      </div>
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// PROFIL-PANEL — Zweistufige Architektur
//
//  Ebene 1 (Übersicht):  Kategorien-Karten — zeigen nur Titel + Kurzzusammenfassung
//  Ebene 2 (Detailansicht): Klick → Karte expandiert, zeigt Werte als Read-only
//  Bearbeitungsmodus:    „Bearbeiten"-Button → Felder werden editierbar
//                        „Speichern" → Änderungen werden in settings persistiert
//                        „Abbrechen" → Draft wird verworfen, Ansicht bleibt offen
//
//  Datenstruktur je Kategorie:
//  {
//    id:       string            — eindeutiger Schlüssel
//    icon:     SVG-Element       — Icon für die Kategoriekarte
//    title:    string            — Anzeigename
//    color:    string            — Akzentfarbe
//    summary:  (settings) => string  — Kurzzusammenfassung für Ebene 1
//    viewRows: (settings) => [{label, value, unit?}]  — Read-only Detailzeilen
//    editFields: Array<FieldDef>  — Felder im Bearbeitungsmodus
//    readOnly?: bool             — keine Bearbeitung (Info-Karten)
//  }
// ══════════════════════════════════════════════════════════════════════════════

function ProfilePanel({ settings, setSettings, onClose, top, entries }) {
  // ── State ──────────────────────────────────────────────────────────────────
  const [openSec,  setOpenSec]  = useState(null);   // Ebene 2: welche Sektion ist auf?
  const [editSec,  setEditSec]  = useState(null);   // Bearbeitungsmodus: welche Sektion?
  const [draft,    setDraft]    = useState({});      // Temporäre Änderungen (nicht persistiert)
  const [saved,    setSaved]    = useState(null);    // Speichern-Feedback: id der Sektion
  const [showKcalCalc, setShowKcalCalc] = useState(false); // Kalorienrechner-Panel

  // Sektion öffnen/schließen; beim Öffnen editSec zurücksetzen
  const toggleSec = (id) => {
    if (openSec === id) {
      setOpenSec(null);
      setEditSec(null);
      setDraft({});
      setShowKcalCalc(false);
    } else {
      setOpenSec(id);
      setEditSec(null);
      setDraft({});
      setShowKcalCalc(false);
    }
  };

  // Bearbeitungsmodus öffnen → Draft mit aktuellen Werten befüllen
  const startEdit = (id) => {
    setEditSec(id);
    setDraft({...settings}); // shallow copy als Startpunkt
  };

  // Speichern → Draft in settings schreiben, kurzes Feedback zeigen
  const commitEdit = (id) => {
    setSettings(s => ({...s, ...Object.fromEntries(Object.entries(draft).filter(([k])=>k[0]!=='_'))}));
    setEditSec(null);
    setDraft({});
    setSaved(id);
    setTimeout(() => setSaved(null), 1800);
  };

  // Abbrechen → Draft verwerfen
  const cancelEdit = () => {
    setEditSec(null);
    setDraft({});
  };

  const d = (key, fallback='') => editSec ? (draft[key] ?? settings[key] ?? fallback) : (settings[key] ?? fallback);

  // ── Kategorie-Definitionen ─────────────────────────────────────────────────
  const lastWeight = latestWeight(entries);
  const totalEntries = entries.length;
  const trackingDays = new Set(entries.map(e=>e.date)).size;

  const SECTIONS = [
    // ── 1. Persönliches ──────────────────────────────────────────────────────
    {
      id: 'person',
      color: C.accent,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>,
      title: 'Persönliches',
      summary: s => s.userName ? s.userName : 'Name nicht gesetzt',
      viewRows: s => [
        { label:'Name',       value: s.userName || '—' },
        { label:'Geschlecht', value: s.sex==='m'?'Männlich':s.sex==='f'?'Weiblich':'—' },
      ],
      editFields: [
        { key:'userName', label:'Name', type:'text', placeholder:'Dein Name', mode:null },
        { key:'sex',      label:'Geschlecht', type:'sex' },
      ],
    },

    // ── 2. Körperdaten ────────────────────────────────────────────────────────
    {
      id: 'koerper',
      color: C.accent,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/><path d="M8 10h8l1 5h-3l-1 7H11l-1-7H7z"/></svg>,
      title: 'Körperdaten',
      summary: s => {
        const parts = [];
        if (s.height) parts.push(`${Math.round(lAnz(s.height))} ${lU}`);
        if (s.alter)  parts.push(`${s.alter} J.`);
        const w = lastWeight || s.startWeight;
        if (w) parts.push(`${wAnz(w)} ${wU}`);
        return parts.length ? parts.join(' · ') : 'Noch keine Angaben';
      },
      viewRows: s => {
        const w = lastWeight || s.startWeight;
        const bmi = w && s.height ? calcBMI(w, s.height) : null;
        return [
          { label:'Körpergröße',  value: s.height  ? `${Math.round(lAnz(s.height))} ${lU}`   : '—' },
          { label:'Alter',        value: s.alter   ? `${s.alter} Jahre` : '—' },
          { label:'Startgewicht', value: s.startWeight ? `${wAnz(s.startWeight)} ${wU}` : '—' },
          { label:'Aktuell',      value: lastWeight ? `${zahl(wAnz(lastWeight))} ${wU}` : '—' },
          { label:'Zielgewicht',  value: s.zielgewicht ? `${wAnz(s.zielgewicht)} ${wU}` : '—' },
          { label:'BMI',          value: bmi ? zahl(bmi) : '—', highlight: bmi ? (bmi<18.5?C.danger:bmi<25?C.success:bmi<30?C.accent:C.danger) : null },
        ];
      },
      editFields: [
        { key:'height',       label:`Körpergröße (${lU})`,  type:'number', mode:'numeric',  placeholder:IMP?'69':'175', step:'1', conv:'l' },
        { key:'alter',        label:'Alter (Jahre)',      type:'number', mode:'numeric',  placeholder:'25',  step:'1' },
        { key:'startWeight',  label:`Startgewicht (${wU})`,  type:'number', mode:'decimal',  placeholder:IMP?'154':'70',  step:'0.1', conv:'w' },
        { key:'zielgewicht',  label:`Zielgewicht (${wU})`,   type:'number', mode:'decimal',  placeholder:'kein Ziel', step:'0.1', conv:'w' },
      ],
    },

    // ── 3. Tagesziele — Ernährung ─────────────────────────────────────────────
    {
      id: 'ziele_ern',
      color: C.water,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2C6 9 4 13 4 16a8 8 0 0 0 16 0c0-3-2-7-8-14z"/></svg>,
      title: 'Ernährungs­ziele',
      summary: s => {
        const kcal = s.kalorienZiel||2000;
        const p = s.proteinZiel>0 ? ` · ${s.proteinZiel}g P` : '';
        const w = s.wasserZiel||2000;
        return `${kcal} kcal${p} · ${vAnz(w)} ${vU}`;
      },
      viewRows: s => {
        // Auto-berechnet falls Körperdaten vorhanden
        const w = lastWeight || s.startWeight;
        const autoM = (s.kalorienZiel && w)
          ? berechneMakros(s.kalorienZiel, w, s.lastGoal||0)
          : null;
        const fmt = (val, autoVal, unit) => {
          if (val > 0) return { value: `${val}`, unit, auto: autoVal ? `Empfohlen: ${autoVal}g` : null };
          return { value: autoVal ? `${autoVal} g (empfohlen)` : 'kein Ziel', unit: '', auto: null };
        };
        const p = fmt(s.proteinZiel, autoM?.protein, 'g');
        const c = fmt(s.kohlenhydrateZiel, autoM?.carbs, 'g');
        const f = fmt(s.fettZiel, autoM?.fat, 'g');
        const fi= fmt(s.ballaststoffeZiel, autoM?.fiber, 'g');
        return [
          { label:'Kalorien',      value: `${s.kalorienZiel||2000}`, unit:'kcal/Tag' },
          { label:'Wasser',        value: `${vAnz(s.wasserZiel||2000)}`, unit:`${vU}/Tag` },
          { label:'Eiweiß',        value: p.value,  unit: p.unit  },
          { label:'Kohlenhydrate', value: c.value,  unit: c.unit  },
          { label:'Fett',          value: f.value,  unit: f.unit  },
          { label:'Ballaststoffe', value: fi.value, unit: fi.unit },
        ];
      },
      editFields: [
        { key:'kalorienZiel',        label:'Kalorien (kcal/Tag)',    type:'number', mode:'numeric', placeholder:'2000' },
        { key:'wasserZiel',          label:`Wasser (${vU}/Tag)`, type:'number', mode:'decimal', placeholder:String(vAnz(2000)), conv:'v' },
        { key:'proteinZiel',         label:'Eiweiß (g)',             type:'number', mode:'numeric', placeholder:'kein Ziel' },
        { key:'kohlenhydrateZiel',   label:'Kohlenhydrate (g)',      type:'number', mode:'numeric', placeholder:'kein Ziel' },
        { key:'fettZiel',            label:'Fett (g)',               type:'number', mode:'numeric', placeholder:'kein Ziel' },
        { key:'ballaststoffeZiel',   label:'Ballaststoffe (g)',      type:'number', mode:'numeric', placeholder:'kein Ziel' },
        { key:'_auto_macro_btn',     label:'', type:'auto_macro_btn' },
      ],
      hint: '0 = kein Ziel gesetzt, wird nicht im Dashboard angezeigt',
    },

    // ── 4. Tagesziele — Aktivität ─────────────────────────────────────────────
    {
      id: 'ziele_akt',
      color: C.sport,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>,
      title: 'Aktivitäts­ziele',
      summary: s => {
        const parts = [];
        if (s.sportZiel>0)    parts.push(`${s.sportZiel} min Sport`);
        if (s.schritteZiel>0) parts.push(`${s.schritteZiel.toLocaleString(LOC)} Schritte`);
        return parts.length ? parts.join(' · ') : 'Keine Ziele gesetzt';
      },
      viewRows: s => [
        { label:'Sport',    value: s.sportZiel>0    ? String(s.sportZiel)    : 'kein Ziel', unit: s.sportZiel>0?'min/Tag':'' },
        { label:'Schritte', value: s.schritteZiel>0 ? s.schritteZiel.toLocaleString(LOC) : 'kein Ziel', unit: s.schritteZiel>0?'Schr./Tag':'' },
        { label:'Schlaf',   value: s.schlafZiel>0   ? String(s.schlafZiel)   : 'kein Ziel', unit: s.schlafZiel>0?'Std/Nacht':'' },
      ],
      editFields: [
        { key:'sportZiel',    label:'Sport (min/Tag)',    type:'number', mode:'numeric', placeholder:'kein Ziel' },
        { key:'schritteZiel', label:'Schritte/Tag',       type:'number', mode:'numeric', placeholder:'kein Ziel' },
        { key:'schlafZiel',   label:'Schlaf (Std/Nacht)', type:'number', mode:'decimal', placeholder:'kein Ziel', step:'0.5' },
        { key:'_schlafChips', label:'', type:'sleep_chips' },
      ],
    },

    // ── 5. App-Design ─────────────────────────────────────────────────────────
    {
      id: 'design',
      color: C.accent,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="4"/></svg>,
      title: 'App-Design',
      summary: s => {
        const preset = ACCENT_PRESETS.find(p=>p.color===(s.accentColor||'#C8B89A'));
        return preset ? `Akzentfarbe: ${preset.label}` : `Akzentfarbe: ${s.accentColor||'#C8B89A'}`;
      },
      viewRows: s => [
        { label:'Akzentfarbe', value: ACCENT_PRESETS.find(p=>p.color===(s.accentColor||'#C8B89A'))?.label || (s.accentColor||'#C8B89A'), colorDot: s.accentColor||'#C8B89A' },
      ],
      editFields: [
        { key:'accentColor', label:'Akzentfarbe', type:'color_picker' },
      ],
    },

    // ── 6. Statistik (read-only) ──────────────────────────────────────────────
    {
      id: 'stats',
      color: C.muted,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,
      title: 'Statistik',
      summary: () => `${anzEintraege(totalEntries)} · ${anzTage(trackingDays)}`,
      viewRows: () => [
        { label:'Einträge gesamt',  value: String(totalEntries) },
        { label:'Tage getrackt',    value: String(trackingDays) },
        { label:'Metriken aktiv',   value: String(Object.keys(METRICS).filter(k=>entries.some(e=>e.type===k)).length) },
        { label:'Version',          value: 'v9.32' },
        { label:'Speicher',         value: 'localStorage · lokal' },
      ],
      readOnly: true,
    },

    // ── 7. Datenschutz (read-only) ────────────────────────────────────────────
    {
      id: 'privacy',
      color: C.success,
      icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
      title: 'Datenschutz',
      summary: () => 'Einträge bleiben auf dem Gerät',
      viewRows: () => [
        { label:'Datenspeicherung',  value: 'Nur auf diesem Gerät' },
        { label:'Lebensmittelsuche', value: 'Open Food Facts' },
        { label:'Details',           value: 'Daten → Datenschutz' },
        { label:'Accounts',          value: 'Nicht erforderlich' },
        { label:'Werbung',           value: 'Keine' },
        { label:'Export',            value: 'Jederzeit im Daten-Tab' },
      ],
      readOnly: true,
    },
  ];

  // ── Avatar-Initialen ───────────────────────────────────────────────────────
  const initials = (settings.userName||'?').split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();

  // ── Render-Helfer: Edit-Feld ──────────────────────────────────────────────
  const renderEditField = (field, sec) => {
    const isEditing = editSec === sec.id;
    if (!isEditing) return null;

    if (field.type === 'sex') {
      return (
        <div key={field.key} style={{marginBottom:14}}>
          <label style={ST.lbl}>{field.label}</label>
          <div style={{display:'flex',gap:6}}>
            {[['m','♂ Männlich'],['f','♀ Weiblich']].map(([v,l])=>(
              <button key={v}
                onClick={()=>setDraft(dr=>({...dr,sex:v}))}
                style={{flex:1,padding:'10px 0',borderRadius:8,fontSize:13,cursor:'pointer',
                  border:`1px solid ${draft.sex===v||(!draft.sex&&settings.sex===v)?C.accent:C.border}`,
                  background:draft.sex===v||(!draft.sex&&settings.sex===v)?`${C.accent}18`:'transparent',
                  color:draft.sex===v||(!draft.sex&&settings.sex===v)?C.accent:C.muted}}>
                {l}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (field.type === 'sleep_chips') {
      const val = draft.schlafZiel ?? settings.schlafZiel ?? 0;
      return (
        <div key={field.key} style={{marginBottom:14}}>
          <label style={ST.lbl}>Schnellauswahl</label>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            {[6,7,7.5,8,8.5,9].map(h=>(
              <button key={h}
                onClick={()=>setDraft(dr=>({...dr,schlafZiel:h}))}
                style={{padding:'5px 12px',borderRadius:6,fontSize:12,cursor:'pointer',
                  border:`1px solid ${val===h?C.sleep:C.border}`,
                  background:val===h?`${C.sleep}18`:'transparent',
                  color:val===h?C.sleep:C.muted}}>
                {h} Std
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (field.type === 'color_picker') {
      const col = draft.accentColor ?? settings.accentColor ?? '#C8B89A';
      return (
        <div key={field.key} style={{marginBottom:0}}>
          <label style={ST.lbl}>{field.label}</label>
          <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:10}}>
            {ACCENT_PRESETS.map(p=>(
              <button key={p.color}
                onClick={()=>setDraft(dr=>({...dr,accentColor:p.color}))}
                title={p.label}
                style={{width:32,height:32,borderRadius:8,
                  border:`2px solid ${col===p.color?'#fff':'transparent'}`,
                  background:p.color,cursor:'pointer',
                  outline:col===p.color?`2px solid ${p.color}`:'none',
                  outlineOffset:1,flexShrink:0}}/>
            ))}
          </div>
          <div style={{display:'flex',gap:8,alignItems:'center'}}>
            <input type="color" value={col}
              onChange={e=>setDraft(dr=>({...dr,accentColor:e.target.value}))}
              style={{width:32,height:32,borderRadius:6,border:`1px solid ${C.border}`,
                padding:2,cursor:'pointer',background:'transparent',flexShrink:0}}/>
            <input type="text" maxLength={7} value={col}
              onChange={e=>{ if(/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) setDraft(dr=>({...dr,accentColor:e.target.value})); }}
              style={{...ST.inp,marginBottom:0,flex:1,fontSize:13,fontFamily:'monospace',padding:'7px 10px'}}/>
            <button onClick={()=>setDraft(dr=>({...dr,accentColor:'#C8B89A'}))}
              style={{fontSize:11,color:C.hint,background:'none',border:`1px solid ${C.border}`,
                borderRadius:6,padding:'6px 10px',cursor:'pointer',flexShrink:0,fontFamily:'inherit'}}>
              Reset
            </button>
          </div>
        </div>
      );
    }

    // ── Auto-Makro-Button (wird im Ernährungs-Bearbeitungsmodus angezeigt) ───
    if (field.type === 'auto_macro_btn') {
      const kcal = +(draft.kalorienZiel ?? settings.kalorienZiel ?? 2000);
      const w    = lastWeight || settings.startWeight;
      const goalD= settings.lastGoal ?? 0;
      const autoM = kcal && w ? berechneMakros(kcal, w, goalD) : null;
      if (!autoM) return (
        <div key={field.key} style={{fontSize:10,color:C.hint,marginBottom:14,lineHeight:1.5,
          padding:'8px 10px',background:C.cardAlt,borderRadius:6}}>
          Für automatische Makro-Berechnung: Körperdaten (Gewicht) und Kalorien eintragen.
        </div>
      );
      return (
        <div key={field.key} style={{marginBottom:14}}>
          <div style={{fontSize:10,color:C.muted,letterSpacing:0.6,marginBottom:8}}>
            Automatisch berechnet für {kcal} kcal · {wAnz(w)} {wU}
          </div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6,marginBottom:8}}>
            {[
              ['Eiweiß',        autoM.protein, 'proteinZiel',        C.sport],
              ['Kohlenhydrate', autoM.carbs,   'kohlenhydrateZiel',  C.water],
              ['Fett',          autoM.fat,     'fettZiel',           C.mood],
              ['Ballaststoffe', autoM.fiber,   'ballaststoffeZiel',  C.success],
            ].map(([label, val, key, col]) => (
              <div key={key} style={{padding:'8px 10px',borderRadius:8,
                background:`${col}10`,border:`1px solid ${col}30`,
                display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                <div>
                  <div style={{fontSize:9,color:col,letterSpacing:0.4,textTransform:'uppercase',marginBottom:1}}>{label}</div>
                  <div style={{fontSize:16,fontWeight:700,color:C.text}}>{val}<span style={{fontSize:10,color:C.muted,marginLeft:2}}>g</span></div>
                </div>
                <button onClick={()=>setDraft(dr=>({...dr,[key]:val}))}
                  style={{fontSize:9,padding:'3px 6px',borderRadius:5,border:`1px solid ${col}50`,
                    background:`${col}20`,color:col,cursor:'pointer',fontFamily:'inherit',fontWeight:600}}>
                  ↓
                </button>
              </div>
            ))}
          </div>
          <button onClick={()=>setDraft(dr=>({...dr,
            proteinZiel:autoM.protein, kohlenhydrateZiel:autoM.carbs,
            fettZiel:autoM.fat, ballaststoffeZiel:autoM.fiber, wasserZiel:autoM.water}))}
            style={{...ST.outbtn(C.water),padding:'8px 0',fontSize:12,width:'100%'}}>
            ✦ Alle automatisch übernehmen
          </button>
        </div>
      );
    }

    // Gewicht und Größe in lb und Zoll: Eingabe in der Anzeigeeinheit, gespeichert wird kg und cm
    if (IMP && field.conv) {
      const umr = field.conv==='w' ? [wAnz,wEin] : field.conv==='v' ? [vAnz,vEin] : [lAnz,lEin];
      const roh = draft['_'+field.key] != null ? draft['_'+field.key] : (settings[field.key]!=null ? String(umr[0](settings[field.key])) : '');
      return (
        <div key={field.key} style={{marginBottom:14}}>
          <label style={ST.lbl}>{field.label}</label>
          <input style={{...ST.inp,marginBottom:0}} type="number" inputMode={field.mode||undefined} step={field.step||undefined}
            placeholder={field.placeholder||''} value={roh}
            onChange={e=>{ const r=e.target.value; setDraft(dr=>({...dr,['_'+field.key]:r,[field.key]:r===''?null:(umr[1](r)||0)})); }}/>
        </div>
      );
    }

    // Standard: number / text
    return (
      <div key={field.key} style={{marginBottom:14}}>
        <label style={ST.lbl}>{field.label}</label>
        <input
          style={{...ST.inp,marginBottom:0}}
          type={field.type}
          inputMode={field.mode||undefined}
          step={field.step||undefined}
          placeholder={field.placeholder||''}
          value={draft[field.key] != null ? draft[field.key] : (settings[field.key] ?? '')}
          onChange={e=>{
            const raw = e.target.value;
            const val = field.type==='number' ? (raw===''?null:(+raw||0)) : raw;
            setDraft(dr=>({...dr,[field.key]:val}));
          }}
        />
      </div>
    );
  };

  // ── Render-Helfer: View-Zeile ─────────────────────────────────────────────
  const ViewRow = ({ label, value, unit, highlight, colorDot }) => (
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',
      padding:'8px 0',borderBottom:`1px solid ${C.border}33`}}>
      <span style={{fontSize:12,color:C.muted}}>{label}</span>
      <div style={{display:'flex',alignItems:'center',gap:6}}>
        {colorDot && <div style={{width:14,height:14,borderRadius:4,background:colorDot,flexShrink:0}}/>}
        <span style={{fontSize:13,fontWeight:500,color:highlight||C.text}}>
          {value}{unit ? <span style={{fontSize:11,color:C.muted,marginLeft:3}}>{unit}</span> : null}
        </span>
      </div>
    </div>
  );

  // ── Profil-Header-Karte ────────────────────────────────────────────────────
  const ProfileHero = () => {
    const isEditing = editSec === 'hero';
    const nameVal = isEditing ? (draft.userName ?? settings.userName ?? '') : (settings.userName || '');
    return (
      <div style={{...ST.card, padding:'20px 16px', marginBottom:12, textAlign:'center'}}>
        <div style={{width:64,height:64,borderRadius:'50%',
          background:`${C.accent}20`,border:`2px solid ${C.accent}40`,
          display:'flex',alignItems:'center',justifyContent:'center',
          margin:'0 auto 12px'}}>
          {settings.userName
            ? <span style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:22,color:C.accent}}>{initials}</span>
            : <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          }
        </div>
        {isEditing
          ? <input style={{...ST.inp,textAlign:'center',marginBottom:0,fontSize:16,fontWeight:500}}
              placeholder="Dein Name" autoFocus
              value={nameVal}
              onChange={e=>setDraft(dr=>({...dr,userName:e.target.value}))}/>
          : <div style={{fontSize:18,fontWeight:600,color:C.text,marginBottom:2,fontFamily:"'DM Serif Display',Georgia,serif"}}>
              {settings.userName || 'Kein Name'}
            </div>
        }
        <div style={{fontSize:11,color:C.hint,marginTop:isEditing?8:4}}>
          {`${anzEintraege(totalEntries)} · ${anzTage(trackingDays)} getrackt`}
        </div>
        {isEditing
          ? <div style={{display:'flex',gap:8,marginTop:12}}>
              <button onClick={cancelEdit}
                style={{flex:1,...ST.outbtn(C.muted),padding:'8px 0',fontSize:13}}>
                Abbrechen
              </button>
              <button onClick={()=>commitEdit('hero')}
                style={{flex:2,...ST.btn(C.accent),padding:'8px 0',fontSize:13}}>
                ✓ Speichern
              </button>
            </div>
          : <button onClick={()=>{ startEdit('hero'); }}
              style={{marginTop:10,background:`${C.accent}14`,border:`1px solid ${C.accent}40`,
                borderRadius:8,padding:'6px 18px',fontSize:12,color:C.accent,cursor:'pointer',fontFamily:'inherit'}}>
              ✎ Namen bearbeiten
            </button>
        }
      </div>
    );
  };

  // ── Haupt-Render ──────────────────────────────────────────────────────────
  return (
    <div style={{position:'fixed',inset:0,zIndex:400,background:C.bg,
      display:'flex',flexDirection:'column',overflow:'hidden'}}>

      {/* ── Panel-Header ── */}
      <div style={{flexShrink:0,padding:`calc(14px + ${top}) 20px 14px`,
        borderBottom:`1px solid ${C.border}`,
        display:'flex',alignItems:'center',justifyContent:'space-between'}}>
        <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:20,fontWeight:400,color:C.text}}>
          Profil
        </div>
        <button onClick={onClose}
          style={{background:'none',border:`1px solid ${C.border}`,borderRadius:8,
            color:C.muted,fontSize:13,padding:'5px 12px',cursor:'pointer',fontFamily:'inherit'}}>
          ✕ Schließen
        </button>
      </div>

      {/* ── Scrollbarer Inhalt ── */}
      <div style={{flex:1,overflowY:'auto',WebkitOverflowScrolling:'touch',padding:'16px 16px 48px'}}>

        {/* Ebene 0: Hero-Karte (Name + Avatar) */}
        <ProfileHero/>

        {/* Ebene 1 + 2: Kategorien-Akkordeon */}
        {SECTIONS.filter(sec => sec.id!=='ziele_ern' || bereichAn(settings,entries||[],'ernaehrung')).map(sec => {
          const isOpen   = openSec  === sec.id;
          const isEdit   = editSec  === sec.id;
          const wasSaved = saved    === sec.id;
          const sumText  = sec.summary(settings);
          const rows     = isOpen ? sec.viewRows(settings) : [];

          return (
            <div key={sec.id} style={{
              ...ST.card, padding:0, overflow:'hidden', marginBottom:8,
              border:`1px solid ${isOpen ? sec.color+'50' : C.border}`,
              transition:'border-color 0.2s',
            }}>

              {/* ══ Ebene 1: Kategorie-Kopfzeile (immer sichtbar) ══ */}
              <button
                onClick={()=>toggleSec(sec.id)}
                style={{width:'100%',background:'transparent',border:'none',cursor:'pointer',
                  padding:'13px 16px',display:'flex',alignItems:'center',gap:12,textAlign:'left'}}>

                {/* Farb-Indikator + Icon */}
                <div style={{width:34,height:34,borderRadius:9,flexShrink:0,
                  background:`${sec.color}18`,border:`1px solid ${sec.color}30`,
                  display:'flex',alignItems:'center',justifyContent:'center',
                  color:isOpen?sec.color:C.muted}}>
                  {sec.icon}
                </div>

                {/* Titel + Zusammenfassung */}
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:13,fontWeight:600,color:isOpen?C.text:C.text,marginBottom:1}}>
                    {sec.title}
                  </div>
                  <div style={{fontSize:11,color:isOpen?sec.color:C.hint,
                    overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',
                    transition:'color 0.2s'}}>
                    {wasSaved ? '✓ Gespeichert' : sumText}
                  </div>
                </div>

                {/* Chevron */}
                <span style={{fontSize:18,color:isOpen?sec.color:C.hint,flexShrink:0,
                  display:'inline-block',transition:'transform 0.25s',
                  transform:isOpen?'rotate(90deg)':'rotate(0deg)'}}>›</span>
              </button>

              {/* ══ Ebene 2: Detailansicht (bei Klick) ══ */}
              {isOpen && (
                <div style={{borderTop:`1px solid ${C.border}`,padding:'14px 16px 16px'}}>

                  {/* ── Ansichtsmodus: Read-only Zeilen ── */}
                  {!isEdit && (
                    <>
                      {rows.map((row,i)=>(
                        <ViewRow key={i} {...row}/>
                      ))}
                      {sec.hint && (
                        <div style={{fontSize:10,color:C.hint,marginTop:8,lineHeight:1.5}}>{sec.hint}</div>
                      )}

                      {/* Bearbeiten-Button (nur wenn Sektion nicht read-only) */}
                      {!sec.readOnly && (
                        <>
                          <button onClick={()=>startEdit(sec.id)}
                            style={{marginTop:14,width:'100%',background:`${sec.color}14`,
                              border:`1px solid ${sec.color}40`,borderRadius:8,
                              padding:'10px 0',fontSize:13,fontWeight:500,
                              color:sec.color,cursor:'pointer',fontFamily:'inherit',
                              letterSpacing:0.2}}>
                            ✎ Bearbeiten
                          </button>

                          {/* ── Kalorienrechner nur für Ernährungsziele ── */}
                          {sec.id === 'ziele_ern' && (
                            <>
                              <button
                                onClick={()=>setShowKcalCalc(s=>!s)}
                                style={{marginTop:8,width:'100%',
                                  background: showKcalCalc ? `${C.accent}20` : 'transparent',
                                  border:`1px solid ${showKcalCalc ? C.accent : C.border}`,
                                  borderRadius:8,padding:'10px 0',fontSize:13,fontWeight:500,
                                  color: showKcalCalc ? C.accent : C.muted,
                                  cursor:'pointer',fontFamily:'inherit',letterSpacing:0.2,
                                  transition:'all 0.2s'}}>
                                {showKcalCalc ? '✕ Rechner schließen' : '🧮 Kalorienrechner öffnen'}
                              </button>
                              {showKcalCalc && (
                                <div style={{marginTop:14,paddingTop:14,
                                  borderTop:`1px solid ${C.border}`}}>
                                  <div style={{fontSize:10,color:C.accent,letterSpacing:0.8,
                                    textTransform:'uppercase',marginBottom:12,fontWeight:600}}>
                                    Kalorienbedarf berechnen
                                  </div>
                                  <KalorienRechner
                                    settings={settings}
                                    lastWeight={lastWeight}
                                    onSave={kcal=>{
                                      setSettings(s=>({...s,kalorienZiel:kcal}));
                                      setShowKcalCalc(false);
                                      // Kurzes Feedback in der Sektion
                                      setSaved(sec.id);
                                      setTimeout(()=>setSaved(null), 2000);
                                    }}
                                    onUpdateSettings={updates=>setSettings(s=>({...s,...updates}))}
                                  />
                                </div>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {/* ── Bearbeitungsmodus: Edit-Felder ── */}
                  {isEdit && (
                    <>
                      <div style={{fontSize:10,color:sec.color,letterSpacing:0.8,
                        textTransform:'uppercase',marginBottom:14,fontWeight:600}}>
                        Bearbeitungsmodus
                      </div>

                      {sec.editFields.map(field => renderEditField(field, sec))}

                      {sec.hint && (
                        <div style={{fontSize:10,color:C.hint,marginBottom:14,lineHeight:1.5}}>{sec.hint}</div>
                      )}

                      {/* Speichern / Abbrechen */}
                      <div style={{display:'flex',gap:8,marginTop:4}}>
                        <button onClick={cancelEdit}
                          style={{flex:1,background:'transparent',color:C.muted,
                            border:`1px solid ${C.border}`,borderRadius:8,
                            padding:'11px 0',fontSize:13,fontWeight:500,
                            cursor:'pointer',fontFamily:'inherit'}}>
                          Abbrechen
                        </button>
                        <button onClick={()=>commitEdit(sec.id)}
                          style={{flex:2,background:sec.color,color:C.bg,border:'none',
                            borderRadius:8,padding:'11px 0',fontSize:13,fontWeight:600,
                            cursor:'pointer',fontFamily:'inherit'}}>
                          ✓ Speichern
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <div style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:14,padding:'14px 16px',marginTop:10}}>
          <div style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:10}}>Sprache / Language</div>
          <div style={{display:'flex',gap:8}}>
            {[[null,'Auto'],['de','Deutsch'],['en','English']].map(([k,t])=>{
              const aktiv=(settings.lang||null)===k;
              return <button key={t} onClick={()=>{
                if (aktiv) return;
                const neu={...(store.get('settings')||{}),...settings};
                if (k) neu.lang=k; else delete neu.lang;
                store.set('settings',neu);
                location.reload();
              }} style={{flex:1,padding:'10px 0',borderRadius:10,border:`1px solid ${aktiv?C.accent:C.border}`,background:aktiv?C.accent+'22':'transparent',color:aktiv?C.accent:C.muted,fontSize:13,fontWeight:aktiv?700:500,cursor:'pointer',fontFamily:'inherit'}}>{t}</button>;
            })}
          </div>
        </div>

        <div style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:14,padding:'14px 16px',marginTop:10}}>
          <div style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:10}}>Einheiten / Units</div>
          <div style={{display:'flex',gap:8}}>
            {[[null,'Auto'],['metric','Metrisch (kg, cm)'],['imperial','Imperial (lb, in)']].map(([k,t])=>{
              const aktiv=(settings.units||null)===k;
              return <button key={t} onClick={()=>{
                if (aktiv) return;
                const neu={...(store.get('settings')||{}),...settings};
                if (k) neu.units=k; else delete neu.units;
                store.set('settings',neu);
                location.reload();
              }} style={{flex:1,padding:'10px 4px',borderRadius:10,border:`1px solid ${aktiv?C.accent:C.border}`,background:aktiv?C.accent+'22':'transparent',color:aktiv?C.accent:C.muted,fontSize:12,fontWeight:aktiv?700:500,cursor:'pointer',fontFamily:'inherit'}}>{t}</button>;
            })}
          </div>
          <div style={{fontSize:11,color:C.hint,marginTop:8,lineHeight:1.5}}>Gespeichert wird immer in kg und cm. Nur Anzeige und Eingabe ändern sich.</div>
        </div>

      </div>
    </div>
  );
}

// Komponenten, die innerhalb einer anderen definiert sind, behalten so ihre
// Identität. Sonst baut React sie bei jeder Änderung neu auf und alle
// Eingaben darin gehen verloren.
// ── Tages-Check-in ───────────────────────────────────────────────────────────
function Wahl({ label, hinweis, werte, value, onChange, farbe, spalten }) {
  return <div style={{marginBottom:14}} role="group" aria-label={label}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:6}}>
      <span style={{fontSize:12,color:C.text,fontWeight:500}}>{label}</span>
      {hinweis&&<span style={{fontSize:11,color:C.hint}}>{hinweis}</span>}
    </div>
    <div style={{display:'grid',gridTemplateColumns:`repeat(${spalten||werte.length},1fr)`,gap:4}}>
      {werte.map(w=>{
        const [v,text] = Array.isArray(w) ? w : [w,String(w)];
        const an = value===v;
        return <button key={v} aria-pressed={an} onClick={()=>onChange(v)}
          style={{minHeight:40,padding:0,borderRadius:8,fontSize:13,fontWeight:an?700:400,
            border:`1px solid ${an?farbe:C.border}`,background:an?farbe:'transparent',color:an?C.bg:C.muted}}>{text}</button>;
      })}
    </div>
  </div>;
}

function CheckInForm({ entries, today, add, lastWeight, onSaved, onRuhetag, onQualitaet, nurBewegung }) {
  const heute = typ => latest(entries.filter(e=>e.date===today&&e.type===typ));
  const hatSchlaf = nurBewegung || !!heute('schlaf'), hatStimmung = nurBewegung || !!heute('stimmung'), hatSport = !!heute('sport');
  const hatSchritte = !!heute('schritte');
  const offeneNacht = !nurBewegung && heute('schlaf') && heute('schlaf').data.quality==null ? heute('schlaf') : null;
  const [std,setStd]=useState(null); const [quali,setQuali]=useState(null);
  const [energie,setEnergie]=useState(null); const [stimmung,setStimmung]=useState(null); const [stress,setStress]=useState(null);
  const [wahl,setWahl]=useState(null); const [eigene,setEigene]=useState(''); const [schritte,setSchritte]=useState('');
  const sport = wahl==='andere' ? (eigene.trim()==='' ? null : Math.round(+eigene)) : wahl;
  const sportOk = sport==null || sport===0 || (sport>=1 && sport<=1440);
  const zehn = [1,2,3,4,5,6,7,8,9,10];

  const schlafBegonnen = std!=null || quali!=null;
  const schlafFertig = std!=null && quali!=null;
  const gefuehlBegonnen = energie!=null || stimmung!=null || stress!=null;
  const gefuehlFertig = energie!=null && stimmung!=null && stress!=null;
  const n = schritte.trim()==='' ? null : Math.round(+schritte);
  const schritteOk = n==null || (n>=0 && n<=100000);
  const fehlt = !offeneNacht && schlafBegonnen && !schlafFertig ? 'Beim Schlaf noch Dauer und Qualität antippen.'
    : gefuehlBegonnen && !gefuehlFertig ? 'Noch Energie, Stimmung und Stress antippen.'
    : !schritteOk ? 'Schritte bitte zwischen 0 und 100.000.'
    : wahl==='andere' && (sport==null || sport<1 || !sportOk) ? 'Sportminuten bitte zwischen 1 und 1440.' : '';
  const bereit = !fehlt && (schlafFertig || gefuehlFertig || sport!=null || n>0 || (offeneNacht && quali!=null));

  const speichern = () => {
    if (!bereit) return;
    if (offeneNacht && quali!=null) onQualitaet?.(offeneNacht.id, quali);
    if (schlafFertig) add('schlaf',{hours:std,quality:quali,note:''},today);
    if (gefuehlFertig) add('stimmung',{mood:stimmung,energy:energie,stress,note:''},today);
    if (sport>0) {
      const kg = lastWeight || 75;
      add('sport',{sportType:'Sonstiges',duration:sport,intensity:3,calories:schaetzeKcal('Sonstiges',sport,3,kg),note:'',kcalAuto:true,kcalKg:kg},today);
    }
    if (n>0) add('schritte',{steps:n,note:''},today);
    if (sport===0) onRuhetag?.(today);
    onSaved?.();
  };

  return <>
    {offeneNacht&&<Wahl label="Wie gut geschlafen?" hinweis={`${offeneNacht.data.hours.toLocaleString(LOC)} Std laut ${healthName()}`} farbe={C.sleep} value={quali} onChange={setQuali} werte={[1,2,3,4,5]}/>}
    {!hatSchlaf&&<>
      <Wahl label="Wie lange geschlafen?" hinweis="Stunden" spalten={5} farbe={C.sleep} value={std} onChange={setStd}
        werte={[4,5,6,[6.5,LANG==='de'?'6,5':'6.5'],7,[7.5,LANG==='de'?'7,5':'7.5'],8,[8.5,LANG==='de'?'8,5':'8.5'],9,10]}/>
      <Wahl label="Wie gut geschlafen?" hinweis="1 schlecht · 5 sehr gut" farbe={C.sleep} value={quali} onChange={setQuali} werte={[1,2,3,4,5]}/>
    </>}
    {!hatStimmung&&<>
      <Wahl label="Energie" hinweis="1 leer · 10 voll" farbe={C.accent} value={energie} onChange={setEnergie} werte={zehn}/>
      <Wahl label="Stimmung" hinweis="1 mies · 10 super" farbe={C.accent} value={stimmung} onChange={setStimmung} werte={zehn}/>
      <Wahl label="Stress" hinweis="1 ruhig · 10 sehr hoch" farbe={C.accent} value={stress} onChange={setStress} werte={zehn}/>
    </>}
    <Wahl label={hatSport?'Noch eine Sporteinheit?':'Sport heute'} spalten={4} farbe={C.success} value={wahl} onChange={w=>setWahl(w===wahl?null:w)}
      hinweis={nurBewegung?'Minuten':'geht auch später'}
      werte={[...(hatSport?[]:[[0,'Kein']]),15,30,45,60,90,120,['andere','Andere']]}/>
    {wahl==='andere'&&<input style={ST.inp} type="number" inputMode="numeric" aria-label="Sportminuten" placeholder="Minuten, z. B. 150"
      value={eigene} onChange={e=>setEigene(e.target.value)}/>}
    {!hatSchritte&&<input style={ST.inp} type="number" inputMode="numeric" aria-label="Schritte" placeholder="Schritte (optional)"
      value={schritte} onChange={e=>setSchritte(e.target.value)}/>}
    {fehlt&&<div style={{fontSize:12,color:C.hint,marginBottom:8}}>{fehlt}</div>}
    <button style={{...ST.btn(C.accent),opacity:bereit?1:0.4}} disabled={!bereit} onClick={speichern}>{nurBewegung?'Speichern':'Check-in speichern'}</button>
  </>;
}

// Letzte 7 Tage: schon nützlich, bevor es ein Muster gibt
function Wochenblick({ entries, today }) {
  const m = buildDailyMatrix(entries);
  const tage = [...Array(7)].map((_,i)=>{ const d=new Date(today+'T12:00:00'); d.setDate(d.getDate()-(6-i)); return d; });
  const reihen = [
    { name:'Schlaf', farbe:C.sleep, max:10, wert:r=>r?.sleepHours, text:v=>v.toLocaleString(LOC) },
    { name:'Energie', farbe:C.accent, max:10, wert:r=>r?.energy, text:v=>v },
  ];
  return <div style={{marginTop:12}}>
    {reihen.map(r=><div key={r.name} style={{marginBottom:10}}>
      <div style={{fontSize:11,color:C.muted,marginBottom:4}}>{r.name}</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:6}}>
        {tage.map(d=>{ const v=r.wert(m[isoLocal(d)]); return <div key={d.getTime()} style={{textAlign:'center'}}>
          <div style={{height:36,display:'flex',alignItems:'flex-end',background:C.cardAlt,borderRadius:4,overflow:'hidden'}}>
            <div style={{width:'100%',height:v!=null?`${Math.min(100,v/r.max*100)}%`:0,background:r.farbe}}/>
          </div>
          <div style={{fontSize:11,color:v!=null?C.text:C.hint,marginTop:2}}>{v!=null?r.text(v):'–'}</div>
        </div>; })}
      </div>
    </div>)}
    <div style={{display:'grid',gridTemplateColumns:'repeat(7,1fr)',gap:6}}>
      {tage.map(d=><div key={d.getTime()} style={{textAlign:'center',fontSize:10,color:C.hint}}>{d.toLocaleDateString(LOC,{weekday:'short'}).replace('.','')}</div>)}
    </div>
  </div>;
}

function CheckInCard({ entries, today, add, lastWeight, onSaved, onInsights, onRuhetag, onQualitaet, ruhetage }) {
  const gibt = typ => entries.some(e=>e.date===today&&e.type===typ);
  const fertig = gibt('schlaf') && gibt('stimmung');
  const [offen,setOffen] = useState(false);
  const stimmungsTage = new Set(entries.filter(e=>e.type==='stimmung').map(e=>e.date)).size;
  const rest = CORR_MIN_DAYS - stimmungsTage;
  const sportMin = entries.filter(e=>e.date===today&&e.type==='sport').reduce((s,e)=>s+(e.data.duration||0),0);
  const bewegung = sportMin>0 ? `Sport heute: ${sportMin} min` : ruhetage.includes(today) ? 'Heute kein Sport' : 'Sport noch offen';
  return <div style={{...ST.card,padding:16}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:fertig||!offen?0:14}}>
      <div>
        <div style={{fontSize:15,fontWeight:600,color:C.text}}>{fertig?'Check-in erledigt ✓':'Dein Check-in heute'}</div>
        {!fertig&&<div style={{fontSize:12,color:C.muted,marginTop:2}}>Etwa 30 Sekunden</div>}
      </div>
      {!fertig&&<button onClick={()=>setOffen(o=>!o)} style={{flexShrink:0,minHeight:40,padding:'0 18px',borderRadius:8,fontSize:13,fontWeight:600,
        border:`1px solid ${C.accent}`,background:offen?'transparent':C.accent,color:offen?C.accent:C.bg}}>{offen?'Schließen':'Los'}</button>}
    </div>
    {!fertig&&offen&&<CheckInForm entries={entries} today={today} add={add} lastWeight={lastWeight} onRuhetag={onRuhetag} onQualitaet={onQualitaet} onSaved={()=>{setOffen(false);onSaved();}}/>}
    {fertig&&<>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,marginTop:10}}>
        <span style={{fontSize:13,color:C.muted}}>{bewegung}</span>
        <button onClick={()=>setOffen(o=>!o)} style={{flexShrink:0,minHeight:40,padding:'0 14px',borderRadius:8,fontSize:13,fontWeight:600,
          border:`1px solid ${C.accent}`,background:'transparent',color:C.accent}}>{offen?'Schließen':'Sport nachtragen'}</button>
      </div>
      {offen&&<div style={{marginTop:14}}><CheckInForm nurBewegung entries={entries} today={today} add={add} lastWeight={lastWeight}
        onRuhetag={onRuhetag} onSaved={()=>{setOffen(false);onSaved();}}/></div>}
    </>}
    {entries.length>0&&!offen&&<>
      <Wochenblick entries={entries} today={today}/>
      {rest>0
        ? <div style={{fontSize:12,color:C.muted,marginTop:10}}>Noch {rest} {rest===1?'Tag':'Tage'} mit Check-in bis zur ersten Muster-Suche.</div>
        : <button onClick={onInsights} style={{marginTop:10,background:'none',border:'none',padding:0,fontSize:13,fontWeight:600,color:C.accent}}>Insights ansehen →</button>}
    </>}
  </div>;
}

// ── Einstieg in 3 Schritten ──────────────────────────────────────────────────
function Einstieg({ entries, today, add, lastWeight, top, bot, onStart, onDone, onRuhetag }) {
  const [schritt,setSchritt] = useState(1);
  const titel = {1:'Was drückt deinen Schlaf und deine Energie?',2:'So findest du es raus',3:'Dein erster Check-in'}[schritt];
  const p = {fontSize:15,color:C.muted,lineHeight:1.7,marginBottom:14};
  const link = {background:'none',border:'none',color:C.muted,fontSize:13,padding:'12px',textDecoration:'underline'};
  return <div role="dialog" aria-label="Einstieg" style={{position:'fixed',inset:0,zIndex:400,background:C.bg,overflowY:'auto'}}>
    <div style={{maxWidth:480,margin:'0 auto',padding:`calc(28px + ${top}) 24px calc(24px + ${bot})`}}>
      <div style={{fontSize:12,color:C.hint,marginBottom:10}}>Schritt {schritt} von 3</div>
      <h1 style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:28,fontWeight:400,lineHeight:1.25,margin:'0 0 18px',color:C.text}}>{titel}</h1>
      {schritt===1&&<>
        <p style={p}>Vohla vergleicht Schlaf, Sport, Schritte, Essen und Trinken mit deiner Energie, Stimmung und deinem Stress.</p>
        <p style={p}>Deine Einträge bleiben auf diesem Gerät. Kein Konto nötig. Vohla ist kein Medizinprodukt und stellt keine Diagnosen.</p>
        <button style={{...ST.btn(C.accent),marginTop:10}} onClick={()=>{onStart();setSchritt(2);}}>Weiter</button>
        <div style={{textAlign:'center'}}>
          <button style={link} onClick={()=>onDone('export')}>Ich habe schon ein Backup</button>
          <button style={link} onClick={()=>onDone()}>Überspringen</button>
        </div>
      </>}
      {schritt===2&&<>
        <p style={p}><b style={{color:C.text}}>Jeden Tag 30 Sekunden:</b> ein paar Mal tippen, fertig.</p>
        <p style={p}><b style={{color:C.text}}>Nach {CORR_MIN_DAYS} Tagen:</b> Vohla sucht nach Mustern und zeigt nur die, die kaum Zufall sein können. Es kann auch sein, dass es noch keins gibt.</p>
        <p style={p}><b style={{color:C.text}}>Tipp:</b> {window.Capacitor?.isNativePlatform?.()?'Sichere ab und zu unter „Daten“ ein Backup.':'Leg die App auf den Home-Bildschirm (Browser-Menü → „Zum Home-Bildschirm“) und lade ab und zu unter „Daten“ ein Backup herunter.'}</p>
        <button style={{...ST.btn(C.accent),marginTop:10}} onClick={()=>setSchritt(3)}>Weiter</button>
      </>}
      {schritt===3&&<>
        <CheckInForm entries={entries} today={today} add={add} lastWeight={lastWeight} onRuhetag={onRuhetag} onSaved={()=>onDone('dashboard')}/>
        <div style={{textAlign:'center'}}><button style={link} onClick={()=>onDone()}>Später</button></div>
      </>}
    </div>
  </div>;
}

function useStable(render) {
  const ref = useRef(render);
  ref.current = render;
  return useState(() => props => ref.current(props))[0];
}

// ── Main App ──────────────────────────────────────────────────────────────────
// Druckansicht für "PDF" im Web (v9.13): alle Einträge, neueste zuerst
function DruckBericht({ entries }) {
  useEffect(()=>{
    document.body.classList.add('druckt');
    return ()=>document.body.classList.remove('druckt');
  },[]);
  const tage={};
  [...entries].sort((a,b)=>b.date.localeCompare(a.date)||(b.ts||0)-(a.ts||0)).forEach(e=>{ (tage[e.date]=tage[e.date]||[]).push(e); });
  // Werte, die die Kurzzeile im Journal weglässt
  const zusatz = ({type,data:d}) => {
    if (type==='gewicht' && d.fat) return `Körperfett ${zahl(d.fat)} %`;
    if (type==='stimmung' && d.stress!=null) return `Stress ${d.stress}/10`;
    if (type==='sport' && d.calories) return `${d.calories} kcal`;
    if (type==='koerpermass') return [d.brust&&`Brust ${lAnz(d.brust)}${lU}`, d.arm&&`Arm ${lAnz(d.arm)}${lU}`].filter(Boolean).join(' · ');
    return '';
  };
  return ReactDOM.createPortal(
    <div id="druck">
      <style>{`#druck{display:none}
@media print{ html,body{height:auto!important;overflow:visible!important;background:#fff!important}
body.druckt #root{display:none!important}
body.druckt #druck{display:block;color:#000;font:12px/1.5 system-ui,sans-serif}
#druck h2{font-size:13px;margin:14px 0 4px;border-bottom:1px solid #999;break-after:avoid}
#druck p{margin:0 0 3px;break-inside:avoid}}`}</style>
      <h1>Vohla – Tagebuch</h1>
      <p>{anzEintraege(entries.length)}</p>
      {Object.entries(tage).map(([tag,liste])=><section key={tag}>
        <h2>{fmtD(tag)}</h2>
        {liste.map(e=><p key={e.id}>
          <b>{METRICS[e.type]?.label||e.type}</b>{': '}{preview(e)}{zusatz(e) ? ' · ' : ''}{zusatz(e)}
          {e.data?.note ? <i>{' – '}{e.data.note}</i> : null}
        </p>)}
      </section>)}
    </div>, document.body);
}

function App() {
  const [tab,setTab]           = useState('dashboard');
  const [entries,setEntries]   = useState(ladeEintraege);
  const [settings,setSettings] = useState(()=>saubereEinstellungen(store.get('settings'))||{height:175,kalorienZiel:2000,wasserZiel:2000,chartOrder:null,alter:null});
  const [activeForm,setAF]     = useState(null);
  const [mehrOffen,setMehrOffen] = useState(false);
  const [druck,setDruck]         = useState(0);   // >0: Druckansicht für PDF angefordert
  // Hier oben, damit ein Neuzeichnen der Ansicht den Druckdialog nicht noch einmal öffnet
  useEffect(()=>{ if(!druck) return; const t=setTimeout(()=>window.print(),50); return ()=>clearTimeout(t); },[druck]);
  const [range,setRange]       = useState('30d');
  const [customFrom,setCF]     = useState('');
  const [customTo,  setCT]     = useState('');
  const [editing,setEditing]   = useState(null);
  const [journalAdd,setJournalAdd] = useState(null);
  const [showProfile,setShowProfile] = useState(false);
  const [showLegal, setShowLegal] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [undoEntry,  setUndoEntry]   = useState(null); // { entry, timer }
  const [saveToast,  setSaveToast]   = useState(null); // { label, color }
  const showSaveToast = React.useCallback((label, color) => {
    setSaveToast({ label, color });
    setTimeout(() => setSaveToast(null), 2200);
  }, []);

  // ── Tipp-System: Dismiss-State ────────────────────────────────────────────
  const { dismissed, dismiss } = useDismiss();

  // Letztes bekanntes Gewicht — wird u.a. für die Kalorienschätzung im
  // Sport-Formular gebraucht (fehlte hier bisher → ReferenceError beim
  // Öffnen von "Sport" in der Eingabe, da lastWeight nur lokal in
  // ProfilePanel existierte)
  const lastWeight = latestWeight(entries);

  // Akzentfarbe aus Settings übernehmen (mutiert C vor jedem Render)
  C.accent = settings.accentColor || '#C8B89A';

  const [storageProblem,setStorageProblem] = useState(()=>store.problem);
  const [importInfo,setImportInfo] = useState(null);
  useEffect(()=>{ store.onProblem=setStorageProblem; setStorageProblem(store.problem); return ()=>{store.onProblem=null;}; },[]);
  useEffect(()=>{ store.set('entries',entries); },[entries]);
  useEffect(()=>{ store.set('settings',settings); },[settings]);

  // Splash ausblenden sobald App gemounted ist
  useEffect(()=>{
    const splash = document.getElementById('splash');
    if (!splash) return;
    splash.style.opacity = '0';
    splash.style.visibility = 'hidden';
    const t = setTimeout(()=>{ if(splash.parentNode) splash.parentNode.removeChild(splash); }, 450);
    return ()=>clearTimeout(t);
  }, []);

  const add = useCallback((type,data,date=toDay())=>{
    setEntries(prev=>[{id:uid(),date,ts:new Date(date+'T12:00:00').getTime(),type,data,createdAt:Date.now()},...prev]);
    // Ernährung: in der Form bleiben (mehrere Einträge hintereinander möglich)
    if (type !== 'ernaehrung') setAF(null);
  },[]);

  // „Kein Sport" merken, damit die Auswertung Ruhetage als 0 Minuten kennt
  const ruhetag = useCallback(tag=>setSettings(s=>({...s,ruhetage:[...new Set([...(s.ruhetage||[]),tag])]})),[]);

  // Gelöschte Importe nicht beim nächsten Abgleich zurückholen
  const merkeWeg = (hk, weg) => hk && setSettings(s=>({...s,healthWeg:weg?[...new Set([...(s.healthWeg||[]),hk])]:(s.healthWeg||[]).filter(k=>k!==hk)}));
  const del = useCallback(id=>{
    merkeWeg(entriesRef.current.find(e=>e.id===id)?.hk, true);
    setEntries(prev=>prev.filter(e=>e.id!==id));
  },[]);
  const qualitaet = useCallback((id,quality)=>setEntries(prev=>prev.map(e=>e.id===id?{...e,data:{...e.data,quality}}:e)),[]);

  // Soft-Delete: zeigt Undo-Toast für 4 Sekunden, dann erst wirklich löschen
  const softDel = useCallback((entry) => {
    merkeWeg(entry.hk, true);
    // Sofort aus Liste entfernen (optimistic)
    setEntries(prev=>prev.filter(e=>e.id!==entry.id));
    // Laufenden Timer abbrechen falls noch einer läuft
    setUndoEntry(prev=>{ if(prev?.timer) clearTimeout(prev.timer); return null; });
    // Neuen 4s-Timer starten
    const timer = setTimeout(()=>setUndoEntry(null), 4000);
    setUndoEntry({ entry, timer });
  },[]);

  const undoDelete = useCallback(()=>{
    setUndoEntry(prev=>{
      if(!prev) return null;
      clearTimeout(prev.timer);
      merkeWeg(prev.entry.hk, false);
      // Eintrag wieder einfügen, sortiert nach ts
      setEntries(es=>[...es, prev.entry].sort(byNewest));
      return null;
    });
  },[]);

  const updateEntry = useCallback((id,newData)=>{
    setEntries(prev=>prev.map(e=>e.id===id?{...e,data:newData,...(e.hk?{hk:undefined,herkunft:e.hk}:{})}:e));
    setEditing(null);
  },[]);

  const importHealth = useCallback((newEntries, backup)=>{
    // Trainings ohne Kalorien oder nur mit Schätzwert: gemessene Kalorien nachtragen statt doppelt anlegen
    const nachtrag = new Map();
    const offen = backup ? [] : entries.filter(e=>e.type==='sport'&&e.data.note==='Apple Health'&&(e.data.calories==null||e.data.kcalAuto));
    const rest = !offen.length ? newEntries : newEntries.filter(n=>{
      if (n.type!=='sport'||n.data.note!=='Apple Health'||n.data.calories==null) return true;
      const alt = offen.find(e=>!nachtrag.has(e.id)&&e.date===n.date&&e.data.sportType===n.data.sportType&&e.data.duration===n.data.duration);
      if (alt) nachtrag.set(alt.id, n.data.calories);
      return !alt;
    });
    const added = mergeImport(entries, rest, !!backup);
    setEntries(prev=>[...added,...prev.map(e=>nachtrag.has(e.id)?{...e,data:{...e.data,calories:nachtrag.get(e.id),...(e.data.kcalAuto?{kcalAuto:false}:{})}}:e)].sort(byNewest));
    if (backup) {
      if (backup.settings) setSettings(prev=>({...prev,...backup.settings}));
      const have = store.get('hl_rezepte')||[];
      const seen = new Set(have.map(r=>r.id));
      store.set('hl_rezepte',[...have,...backup.rezepte.filter(r=>!seen.has(r.id))]);
      if (backup.dismissedTips.length)
        store.set('hl_dismissed_tips',[...new Set([...(store.get('hl_dismissed_tips')||[]),...backup.dismissedTips])]);
    }
    const skipped = rest.length-added.length;
    const info = `${anzEintraege(added.length)} importiert, ${skipped} schon vorhanden übersprungen.`;
    setImportInfo(nachtrag.size ? `${info} Trainingskalorien nachgetragen: ${nachtrag.size}.` : info);
    setTimeout(()=>setImportInfo(null),6000);
  },[entries]);

  const entriesRef = useRef(entries); entriesRef.current = entries;
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const [healthStand,setHealthStand] = useState('');
  const gleichtAb = useRef(false);
  const syncHealth = useCallback(async (tage=14)=>{
    const h = nativ('Health'); if (!h || gleichtAb.current) return;
    gleichtAb.current = true;
    try {
      const gw = latest(entriesRef.current.filter(e=>e.type==='gewicht'))?.data.weight;
      const { items, fehler } = await leseHealth(h, tage, settingsRef.current.height, gw);
      if (!settingsRef.current.healthAn && tage!==30) return;
      setEntries(prev=>mischeHealth(prev, items, settingsRef.current.healthWeg));
      const zeit = new Date().toLocaleTimeString(LOC,{hour:'2-digit',minute:'2-digit'});
      setHealthStand(fehler ? `Teilweise gelesen (${zeit}). Bitte Freigaben in ${healthName()} prüfen.`
        : items.length ? `Zuletzt ${zeit} · ${items.length} Werte gelesen`
        : `Nichts gefunden. Prüfe in ${healthName()}, ob Vohla lesen darf.`);
    } catch { setHealthStand(`${healthName()} konnte nicht gelesen werden.`); }
    finally { gleichtAb.current = false; }
  },[]);
  const verbindeHealth = async () => {
    try {
      const h = nativ('Health');
      const frei = await h.isAvailable();
      if (!frei.available) return setHealthStand(`${healthName()} ist auf diesem Gerät nicht verfügbar.`);
      await h.requestAuthorization({ read:['steps','sleep','workouts','weight','restingHeartRate',...(istAndroid()?['calories']:[])] });
      setSettings(s=>({...s,healthAn:true}));
      await syncHealth(30);
    } catch { setHealthStand('Verbinden hat nicht geklappt.'); }
  };
  useEffect(()=>{
    if (!settings.healthAn) return;
    const lauf = () => { if (document.visibilityState==='visible') syncHealth(14); };
    lauf();
    document.addEventListener('visibilitychange', lauf);
    return ()=>document.removeEventListener('visibilitychange', lauf);
  },[settings.healthAn]);

  // Tageswechsel bei offener App bemerken
  const [today,setToday] = useState(toDay);
  useEffect(()=>{
    const check = () => setToday(toDay());
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    return ()=>{ clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  },[]);

  // Today aggregates
  const todayEs  = useMemo(()=>entries.filter(e=>e.date===today),[entries,today]);
  const todayW   = latest(todayEs.filter(e=>e.type==='gewicht'))?.data.weight;
  const todayS   = todayEs.filter(e=>e.type==='sport').reduce((s,e)=>s+(e.data.duration||0),0);
  const todayM   = latest(todayEs.filter(e=>e.type==='stimmung'))?.data.mood;
  const todayWtr = todayEs.filter(e=>e.type==='ernaehrung').reduce((s,e)=>s+(e.data.water||0),0);
  const todaySl  = latest(todayEs.filter(e=>e.type==='schlaf'))?.data.hours;
  const todayKcal = todayEs.filter(e=>e.type==='ernaehrung').reduce((s,e)=>s+(e.data.calories||0),0);
  const todayProt = todayEs.filter(e=>e.type==='ernaehrung').reduce((s,e)=>s+(e.data.protein||0),0);
  const todayCarb = todayEs.filter(e=>e.type==='ernaehrung').reduce((s,e)=>s+(e.data.carbs||0),0);
  const todayFat  = todayEs.filter(e=>e.type==='ernaehrung').reduce((s,e)=>s+(e.data.fat||0),0);
  const todayFiber= todayEs.filter(e=>e.type==='ernaehrung').reduce((s,e)=>s+(e.data.fiber||0),0);
  const todaySteps= todayEs.filter(e=>e.type==='schritte').reduce((s,e)=>s+(e.data.steps||0),0);
  const todayHerz = latest(todayEs.filter(e=>e.type==='herz'))?.data.bpm;
  const todayBP   = latest(todayEs.filter(e=>e.type==='blutdruck'))?.data;
  // Verbrannte Kalorien durch Sport heute (nur wenn im Sport-Eintrag eingetragen)
  const todaySportKcal = todayEs.filter(e=>e.type==='sport').reduce((s,e)=>s+(e.data.calories||0),0);
  // Effektives Kalorienziel: Grundziel + Sport-Bonus
  const kcalBasis     = settings.kalorienZiel||2000;
  const kcalZielHeute = kcalBasis + todaySportKcal;
  const kcalRest      = kcalZielHeute - todayKcal;

  // ── Streak-Logik ───────────────────────────────────────────────────────────
  // Nur Einträge zählen, die am selben Tag erstellt wurden wie ihr Datum
  // (createdAt fehlt bei alten Einträgen → gelten als legitim)
  const streakData = useMemo(()=>{
    const save = settings.streakSave ?? { available: true, savedDate: null };

    const legitDates = new Set();
    entries.forEach(e=>{
      // Nur Einträge mit createdAt zählen — importierte/rückdatierte ohne createdAt nie
      if (!e.createdAt) return;
      const createdDay = isoLocal(new Date(e.createdAt));
      if (createdDay === e.date) legitDates.add(e.date);
    });

    const today = toDay();
    const todayTracked = legitDates.has(today);

    // Rückwärts zählen — bei ungetracktem Heute von gestern starten
    let d = new Date(today+'T12:00:00');
    if (!todayTracked) d.setDate(d.getDate()-1);

    let count = 0;
    while (true) {
      const ds = isoLocal(d);
      if (legitDates.has(ds)) {
        count++;
      } else if (save.savedDate === ds) {
        // Shield hat diesen Tag gerettet — weiter zählen ohne count++
      } else {
        break;
      }
      d.setDate(d.getDate()-1);
    }

    // Ist die Streak gerade in Gefahr?
    const yest = new Date(today+'T12:00:00'); yest.setDate(yest.getDate()-1);
    const yesterdayStr = isoLocal(yest);
    const atRisk = !todayTracked
      && !legitDates.has(yesterdayStr)
      && save.savedDate !== yesterdayStr
      && count > 0;

    return { count, atRisk, saveAvailable: save.available && !save.savedDate, todayTracked };
  }, [entries, settings.streakSave, today]);

  // Shield einsetzen — rettet den gestrigen Tag
  const useStreakSave = useCallback(()=>{
    const yest = new Date(); yest.setDate(yest.getDate()-1);
    const yesterdayStr = isoLocal(yest);
    setSettings(s=>({...s, streakSave:{ available:false, savedDate:yesterdayStr }}));
  },[]);

  // Wenn Streak auf 0 fällt und kein Shield aktiv → Shield zurücksetzen für nächste Streak
  useEffect(()=>{
    if (streakData.count === 0 && settings.streakSave?.savedDate) {
      setSettings(s=>({...s, streakSave:{ available:true, savedDate:null }}));
    }
  }, [streakData.count]);

  // Filtered by range
  const filtered = useCallback(type=>{
    const base = entries.filter(e=>e.type===type).sort((a,b)=>a.ts-b.ts);
    if (range==='all') return base;
    if (range==='custom') {
      const from = customFrom ? new Date(customFrom+'T00:00:00').getTime() : 0;
      const to   = customTo   ? new Date(customTo+'T23:59:59').getTime()   : Date.now();
      return base.filter(e=>e.ts>=from && e.ts<=to);
    }
    const days={'7d':7,'30d':30,'3m':90,'1y':365}[range];
    const cut = Date.now()-days*864e5;
    return base.filter(e=>e.ts>=cut);
  },[entries,range,customFrom,customTo]);

  const gwE  = useMemo(()=>filtered('gewicht'),[filtered]);
  const spE  = useMemo(()=>{ const m={}; filtered('sport').forEach(e=>{m[e.date]=(m[e.date]||0)+(e.data.duration||0);}); return Object.entries(m).map(([d,v])=>({date:d,min:v})); },[filtered]);
  const stE  = useMemo(()=>filtered('stimmung'),[filtered]);
  const wtE  = useMemo(()=>{ const m={}; filtered('ernaehrung').forEach(e=>{m[e.date]=(m[e.date]||0)+(e.data.water||0);}); return Object.entries(m).map(([d,v])=>({date:d,ml:v})); },[filtered]);
  const slE  = useMemo(()=>filtered('schlaf'),[filtered]);
  const scE  = useMemo(()=>{ const m={}; filtered('schritte').forEach(e=>{m[e.date]=(m[e.date]||0)+(e.data.steps||0);}); return Object.entries(m).map(([d,v])=>({date:d,steps:v})); },[filtered]);
  const calE  = useMemo(()=>{ const m={}; filtered('ernaehrung').forEach(e=>{if(e.data.calories)m[e.date]=(m[e.date]||0)+(e.data.calories||0);}); return Object.entries(m).sort().map(([d,kcal])=>({date:d,kcal})); },[filtered]);
  const herzE = useMemo(()=>filtered('herz'),[filtered]);
  const bpE   = useMemo(()=>filtered('blutdruck'),[filtered]);
  const massE = useMemo(()=>filtered('koerpermass'),[filtered]);
  const zyklusE = useMemo(()=>filtered('zyklus').sort((a,b)=>a.date.localeCompare(b.date)),[filtered]);

  const deleteAll = () => {
    if (!window.confirm('Wirklich ALLES löschen? Einträge, Einstellungen und Rezepte sind danach weg.')) return;
    Object.keys(localStorage)
      .filter(k=>k==='entries'||k==='settings'||k==='entries_defekt'||k==='settings_defekt'||k.startsWith('hl_'))
      .forEach(k=>localStorage.removeItem(k));
    // Zwischengespeicherte Lebensmittelsuchen ebenfalls entfernen
    const done = () => window.location.reload();
    if (!window.caches) return done();
    caches.keys()
      .then(names=>Promise.all(names.map(n=>caches.open(n).then(c=>c.keys().then(reqs=>
        Promise.all(reqs.filter(r=>r.url.includes('openfoodfacts')).map(r=>c.delete(r))))))))
      .then(done, done);
  };

  const teile = async (name, data, encoding) => {
    try {
      const { uri } = await nativ('Filesystem').writeFile({ path:name, data, directory:'CACHE', ...(encoding?{encoding}:{}) });
      await nativ('Share').share({ files:[uri] });
    } catch (e) { if (!/cancel/i.test(e?.message||'')) window.alert('Export hat nicht geklappt.'); }
  };

  const exportXLSX = async () => {
    if (!entries.length) return window.alert('Noch keine Einträge zum Exportieren.');
    try { await ladeSkript('xlsx-0.18.5.js'); } catch(e) { return window.alert(e.message); }
    const wb=XLSX.utils.book_new();
    // Lesbare Spaltenüberschriften. Zahlen sind wie gespeichert (kg, cm).
    const SPALTEN = {
      weight:'Gewicht (kg)', fat:'Fett (g)', bmi:'BMI', note:'Notiz',
      sportType:'Sportart', duration:'Dauer (min)', intensity:'Intensität', calories:'Kalorien (kcal)', kcalAuto:'Kalorien automatisch', kcalKg:'Gerechnet mit Gewicht (kg)',
      mood:'Stimmung', energy:'Energie', stress:'Stress',
      mealTag:'Mahlzeit', water:'Wasser (ml)', mealQ:'Mahlzeit-Bewertung', protein:'Eiweiß (g)', carbs:'Kohlenhydrate (g)', sugar:'Zucker (g)', satFat:'Gesättigte Fettsäuren (g)', fiber:'Ballaststoffe (g)', salt:'Salz (g)',
      productName:'Produkt', brand:'Marke', quantity:'Menge', unit:'Einheit', barcode:'Barcode', portionLabel:'Portion', portionG:'Portion (g)',
      hours:'Stunden', quality:'Qualität', steps:'Schritte', bpm:'Puls (bpm)', context:'Kontext', category:'Einordnung',
      sys:'Systolisch', dia:'Diastolisch', pulse:'Puls', classification:'Einordnung',
      taille:'Taille (cm)', hufte:'Hüfte (cm)', brust:'Brust (cm)', arm:'Arm (cm)', whr:'Taille-Hüft-Verhältnis',
      phase:'Phase', blutung:'Blutung', bbt:'Basaltemperatur', lh_test:'LH-Test', zervix:'Zervixschleim', symptome:'Symptome', zyklusTag:'Zyklustag', quelle:'Quelle',
    };
    // 'fat' ist beim Gewicht der Körperfettanteil, bei der Ernährung Gramm
    const spalte = (typ,k) => tr(typ==='gewicht' && k==='fat' ? 'Körperfett (%)' : (SPALTEN[k] || k));
    // In der englischen App auch feste Auswahlwerte übersetzen; eigene Texte (Notiz, Produkt) bleiben
    const FESTE = ['sportType','context','category','classification','mealTag','zervix','symptome','phase','lh_test'];
    const wert = (k,v) => {
      if (!IST_EN || !FESTE.includes(k)) return v;
      if (k==='lh_test') return v==='positiv' ? 'positive' : v==='negativ' ? 'negative' : v;
      if (k==='phase') return tr(ZYKLUS_PHASEN.find(p=>p.id===v)?.label || v);
      return Array.isArray(v) ? v.map(tr) : tr(v);
    };
    Object.entries(METRICS).forEach(([key,m])=>{
      const rows=entries.filter(e=>e.type===key).map(e=>{ const o={[tr('Datum')]:e.date}; Object.entries(e.data||{}).forEach(([k,roh])=>{ const v=wert(k,roh); o[spalte(key,k)]=Array.isArray(v)?v.join(', '):(v&&typeof v==='object'?JSON.stringify(v):v); }); return o; });
      if(rows.length) XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),tr(m.label));
    });
    const name=`Vohla_${toDay()}.xlsx`;
    if (nativ('Filesystem')) return teile(name, XLSX.write(wb,{type:'base64',bookType:'xlsx'}));
    XLSX.writeFile(wb,name);
  };

  const exportJSON = () => {
    const text=JSON.stringify({version:2,entries,settings,rezepte:store.get('hl_rezepte')||[],dismissedTips:store.get('hl_dismissed_tips')||[],exported:new Date().toISOString()},null,2);
    if (nativ('Filesystem')) return teile(`Vohla_${toDay()}.json`, text, 'utf8');
    const blob=new Blob([text],{type:'application/json'});
    Object.assign(document.createElement('a'),{href:URL.createObjectURL(blob),download:`Vohla_${toDay()}.json`}).click();
  };

  const dayStr = new Date().toLocaleDateString(LOC,{weekday:'long',day:'numeric',month:'long'});

  // ── Dashboard ──────────────────────────────────────────────────────────────
  function Dashboard() {
    const pct = (val,goal) => goal>0 ? Math.min(100, Math.round(((val||0)/goal)*100)) : 0;

    const kcalPct     = pct(todayKcal, kcalZielHeute);
    const kcalRestPos = Math.max(0, kcalRest);
    const ueberschuss = kcalRest < 0 ? Math.abs(kcalRest) : 0;

    const makros = [
      { label:'Eiweiß',    val:+todayProt.toFixed(1), goal:settings.proteinZiel,        unit:'g', clr:C.sport },
      { label:'Kohlenhy.', val:+todayCarb.toFixed(1), goal:settings.kohlenhydrateZiel,  unit:'g', clr:C.water },
      { label:'Fett',      val:+todayFat.toFixed(1),  goal:settings.fettZiel,           unit:'g', clr:C.mood  },
    ].filter(m => m.goal && m.goal > 0);

    const weitereZiele = [
      { label:'Wasser',       val:vAnz(todayWtr),          goal:vAnz(settings.wasserZiel||2000), unit:vU,   clr:C.water  },
      { label:'Sport',        val:todayS,                  goal:settings.sportZiel,            unit:'min',  clr:C.sport  },
      { label:'Schritte',     val:todaySteps,              goal:settings.schritteZiel,         unit:'Schr.',clr:C.steps,
        fmt:v=>v>0?v.toLocaleString(LOC):null },
      { label:'Schlaf',       val:todaySl||0,              goal:settings.schlafZiel,           unit:'Std',  clr:C.sleep,
        fmt:v=>v>0?v:null },
      { label:'Ballaststoffe',val:+todayFiber.toFixed(1),  goal:settings.ballaststoffeZiel,    unit:'g',    clr:C.success },
    ].filter(g => g.goal && g.goal > 0);

    const stats = [
      {label:'Gewicht',  val:wAnz(todayW),       unit:todayW&&calcBMI(todayW,settings.height)?`BMI ${zahl(calcBMI(todayW,settings.height))}`:todayW?wU:'—', clr:C.accent},
      {label:'Stimmung', val:todayM,       unit:todayM?'/10':'—',   clr:C.mood},
      {label:'Schlaf',   val:todaySl,      unit:todaySl?'Std':'—',  clr:C.sleep},
      {label:'Herzfrq.', val:todayHerz,    unit:todayHerz?'bpm':'—',clr:C.heart},
      {label:'Blutdruck',val:todayBP?`${todayBP.sys}/${todayBP.dia}`:null,unit:todayBP?'mmHg':'—',clr:C.bp},
    ];

    return <>
      {/* ── Header + Streak ── */}
      <div style={{marginBottom:16}}>
        <div style={{fontSize:11,color:C.muted,letterSpacing:1,textTransform:'uppercase',marginBottom:4}}>Heute</div>
        <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:22,fontWeight:400,lineHeight:1.25,marginBottom:10}}>{dayStr}</div>
        <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap'}}>
          <div style={{display:'flex',alignItems:'center',gap:10,
            background:streakData.count>0?`${C.accent}15`:C.cardAlt,
            border:`1px solid ${streakData.count>0?C.accent+'40':C.border}`,
            borderRadius:10,padding:'8px 14px'}}>
            {streakData.count>0 ? <>
              <div style={{display:'flex',gap:2,alignItems:'flex-end'}}>
                {[...Array(Math.min(streakData.count,5))].map((_,i)=>(
                  <div key={i} style={{width:3,borderRadius:1.5,background:C.accent,height:5+i*2}}/>
                ))}
              </div>
              <div>
                <div style={{fontSize:16,fontWeight:700,color:C.accent,lineHeight:1}}>{streakData.count} {streakData.count===1?'Tag':'Tage'}</div>
                <div style={{fontSize:10,color:C.accent,opacity:0.7,letterSpacing:0.5,marginTop:1}}>STREAK</div>
              </div>
            </> : <>
              <div style={{width:3,borderRadius:1.5,background:C.faint,height:8}}/>
              <div>
                <div style={{fontSize:14,fontWeight:600,color:C.muted,lineHeight:1}}>Kein Streak</div>
                <div style={{fontSize:10,color:C.hint,marginTop:1}}>Heute tracken zum Starten</div>
              </div>
            </>}
            {settings.streakSave?.savedDate&&!streakData.saveAvailable&&(
              <div style={{fontSize:9,color:C.accent,opacity:0.5,letterSpacing:0.5,marginLeft:2}}>JOKER</div>
            )}
          </div>
          {streakData.saveAvailable&&!streakData.atRisk&&streakData.count>0&&(
            <div style={{fontSize:10,color:C.muted}}>1 Joker frei</div>
          )}
        </div>
        {streakData.atRisk&&streakData.saveAvailable&&(
          <div style={{marginTop:10,background:C.cardAlt,border:`1px solid ${C.border}`,
            borderRadius:10,padding:'10px 14px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
            <div>
              <div style={{fontSize:12,fontWeight:600,color:C.text}}>Streak in Gefahr</div>
              <div style={{fontSize:11,color:C.muted,marginTop:2}}>Gestern nicht getrackt. Du hast noch 1 Joker.</div>
            </div>
            <button onClick={useStreakSave} style={{background:'transparent',color:C.accent,
              border:`1px solid ${C.accent}`,borderRadius:7,padding:'6px 14px',
              fontSize:12,fontWeight:600,cursor:'pointer',flexShrink:0}}>Retten</button>
          </div>
        )}
        {streakData.atRisk&&!streakData.saveAvailable&&(
          <div style={{marginTop:8,fontSize:11,color:C.hint}}>Streak unterbrochen — heute tracken für Neustart.</div>
        )}
      </div>

      <CheckInCard entries={entries} today={today} add={add} lastWeight={lastWeight}
        onSaved={()=>showSaveToast('Check-in',C.accent)} ruhetage={settings.ruhetage||[]} onRuhetag={ruhetag} onQualitaet={qualitaet} onInsights={()=>setTab('insights')}/>
      {nativ('Health')&&<HealthKarte an={!!settings.healthAn} stand={healthStand} onVerbinden={verbindeHealth} onSync={()=>syncHealth(30)}
        onTrennen={()=>{setSettings(s=>({...s,healthAn:false}));setHealthStand('Getrennt. Bereits importierte Werte bleiben.');}}/>}

      {/* ══ KALORIEN-KARTE mit Ring ══ */}
      {(()=>{
        const MEAL_TAGS = ['Frühstück','Mittagessen','Abendessen','Snack'];
        const mealData = MEAL_TAGS.map(tag => {
          const items = todayEs.filter(e=>e.type==='ernaehrung'&&e.data.mealTag===tag);
          const kcal = items.reduce((s,e)=>s+(e.data.calories||0),0);
          const prot = +items.reduce((s,e)=>s+(e.data.protein||0),0).toFixed(1);
          const carb = +items.reduce((s,e)=>s+(e.data.carbs||0),0).toFixed(1);
          const fat  = +items.reduce((s,e)=>s+(e.data.fat||0),0).toFixed(1);
          const names = [...new Set(items.filter(e=>e.data.productName).map(e=>e.data.productName))].slice(0,3).join(', ');
          return {tag, kcal, prot, carb, fat, names, count:items.length};
        });
        // Ring berechnen
        const circumference = 2 * Math.PI * 40;
        const filled = Math.min(1, kcalZielHeute > 0 ? todayKcal / kcalZielHeute : 0);
        const offset = circumference * (1 - filled);
        const ringColor = ueberschuss > 0 ? C.danger : filled >= 0.95 ? C.success : C.accent;
        // 7-Tage-Schnitt
        const last7 = entries.filter(e=>{
          const d = new Date(e.date); const now = new Date();
          return e.type==='ernaehrung' && (now-d)/(1000*60*60*24) <= 7;
        });
        const days7 = [...new Set(last7.map(e=>e.date))].length || 1;
        const avg7kcal = Math.round(last7.reduce((s,e)=>s+(e.data.calories||0),0) / days7);
        // Ziele-erreicht Feedback
        const goalsErreicht = [
          kcalZielHeute>0 && todayKcal>=kcalBasis*0.9 && todayKcal<=kcalZielHeute,
          settings.proteinZiel>0 && todayProt>=settings.proteinZiel,
          settings.wasserZiel>0 && todayWtr>=settings.wasserZiel,
          settings.sportZiel>0 && todayS>=settings.sportZiel,
        ].filter(Boolean).length;

        const ringKarte = <>
          <div style={{...ST.card,padding:'16px',marginBottom:10}}>
            {/* Ring + Zahlen */}
            <div style={{display:'flex',alignItems:'center',gap:16,marginBottom:12}}>
              {/* SVG Ring */}
              <div style={{position:'relative',flexShrink:0,width:88,height:88}}>
                <svg width="88" height="88" viewBox="0 0 88 88">
                  <circle cx="44" cy="44" r="40" fill="none" stroke={C.faint} strokeWidth="8"/>
                  <circle cx="44" cy="44" r="40" fill="none" stroke={ringColor} strokeWidth="8"
                    strokeDasharray={circumference} strokeDashoffset={offset}
                    strokeLinecap="round" transform="rotate(-90 44 44)"
                    style={{transition:'stroke-dashoffset .6s ease'}}/>
                </svg>
                <div style={{position:'absolute',inset:0,display:'flex',flexDirection:'column',
                  alignItems:'center',justifyContent:'center'}}>
                  <div style={{fontSize:ueberschuss>0?11:13,fontWeight:700,color:ringColor,lineHeight:1}}>
                    {ueberschuss>0 ? '+'+ueberschuss : kcalRestPos}
                  </div>
                  <div style={{fontSize:9,color:C.muted,marginTop:1,letterSpacing:0.3}}>
                    {ueberschuss>0?'über':'übrig'}
                  </div>
                </div>
              </div>
              {/* Zahlen */}
              <div style={{flex:1}}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:8}}>
                  <div>
                    <div style={{fontSize:9,color:C.muted,letterSpacing:0.7,textTransform:'uppercase',marginBottom:1}}>Gegessen</div>
                    <div style={{fontSize:18,fontWeight:700,color:C.accent,lineHeight:1}}>{todayKcal.toLocaleString(LOC)}</div>
                    <div style={{fontSize:9,color:C.muted}}>kcal</div>
                  </div>
                  <div style={{textAlign:'right'}}>
                    <div style={{fontSize:9,color:C.muted,letterSpacing:0.7,textTransform:'uppercase',marginBottom:1}}>Ziel heute</div>
                    <div style={{fontSize:18,fontWeight:700,color:C.text,lineHeight:1}}>{kcalZielHeute.toLocaleString(LOC)}</div>
                    <div style={{fontSize:9,color:C.muted}}>kcal</div>
                  </div>
                </div>
                {/* Sport-Bonus */}
                {todaySportKcal>0&&(
                  <div style={{background:`${C.sport}12`,borderRadius:6,padding:'4px 8px',
                    fontSize:10,color:C.sport,border:`1px solid ${C.sport}25`}}>
                    Sport +{todaySportKcal} kcal · Basis {kcalBasis.toLocaleString(LOC)}
                  </div>
                )}
              </div>
            </div>

            {/* Makros */}
            {[{l:'Eiweiß',v:+todayProt.toFixed(1),g:settings.proteinZiel,c:C.sport},
              {l:'KH',    v:+todayCarb.toFixed(1),g:settings.kohlenhydrateZiel,c:C.water},
              {l:'Fett',  v:+todayFat.toFixed(1), g:settings.fettZiel,c:C.mood}
            ].some(m=>m.g>0) && (
              <div style={{display:'flex',gap:6,marginBottom:10}}>
                {[{l:'Eiweiß',v:+todayProt.toFixed(1),g:settings.proteinZiel,c:C.sport},
                  {l:'KH',    v:+todayCarb.toFixed(1),g:settings.kohlenhydrateZiel,c:C.water},
                  {l:'Fett',  v:+todayFat.toFixed(1), g:settings.fettZiel,c:C.mood}
                ].map(m=>(
                  <div key={m.l} style={{flex:1,background:C.cardAlt,borderRadius:8,padding:'7px 9px',
                    border:`1px solid ${m.g>0&&m.v>=m.g?m.c+'40':C.border}`}}>
                    <div style={{fontSize:9,color:C.muted,letterSpacing:0.5,textTransform:'uppercase',marginBottom:2}}>{m.l}</div>
                    <div style={{fontSize:13,fontWeight:600,color:m.g>0&&m.v>=m.g?m.c:C.text,lineHeight:1}}>
                      {m.v}<span style={{fontSize:9,color:C.muted,fontWeight:400}}>g</span>
                    </div>
                    {m.g>0&&<>
                      <div style={{height:2,background:C.border,borderRadius:1,marginTop:4}}>
                        <div style={{width:Math.min(100,Math.round(m.v/m.g*100))+'%',height:'100%',
                          borderRadius:1,background:m.c,transition:'width .4s'}}/>
                      </div>
                      <div style={{fontSize:9,color:C.hint,marginTop:2}}>/ {m.g}g</div>
                    </>}
                  </div>
                ))}
              </div>
            )}

            {/* 7-Tage-Schnitt */}
            {avg7kcal>0&&days7>=2&&(
              <div style={{fontSize:10,color:C.hint,textAlign:'right'}}>
                Ø letzte 7 Tage: <span style={{color:C.muted,fontWeight:500}}>{avg7kcal.toLocaleString(LOC)} kcal</span>
              </div>
            )}
          </div>

        </>;
        const ernAn = bereichAn(settings,entries,'ernaehrung');
        const mehr = <>
          {/* ── Mahlzeiten heute ── */}
          {ernAn && <div style={{...ST.card,padding:'14px 16px',marginBottom:10}}>
            <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:10}}>Mahlzeiten heute</div>
            <div style={{display:'flex',flexDirection:'column',gap:6}}>
              {mealData.map(m=>(
                <div key={m.tag} style={{display:'flex',justifyContent:'space-between',alignItems:'center',
                  padding:'8px 10px',borderRadius:8,
                  background:m.count>0?C.cardAlt:'transparent',
                  border:`1px solid ${m.count>0?C.border:C.faint+'40'}`}}>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:12,fontWeight:m.count>0?500:400,
                      color:m.count>0?C.text:C.hint}}>{m.tag}</div>
                    {m.count>0&&m.names&&(
                      <div style={{fontSize:10,color:C.muted,marginTop:1,
                        overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{m.names}</div>
                    )}
                  </div>
                  {m.count>0?(
                    <div style={{textAlign:'right',flexShrink:0,marginLeft:8}}>
                      <div style={{fontSize:13,fontWeight:600,color:C.accent}}>{m.kcal} kcal</div>
                      <div style={{fontSize:10,color:C.muted,marginTop:1}}>
                        {m.prot}g P · {m.carb}g KH · {m.fat}g F
                      </div>
                    </div>
                  ):(
                    <div style={{fontSize:11,color:C.hint,flexShrink:0}}>—</div>
                  )}
                </div>
              ))}
            </div>
          </div>}

          {/* ── Gewichtsziel ── */}
          {settings.zielgewicht && todayW && (()=>{
            const diff = +(wAnz(todayW) - wAnz(settings.zielgewicht)).toFixed(1);
            const absDiff = Math.abs(diff);
            const reached = absDiff < (IMP?1:0.5);
            const color = reached ? C.success : diff > 0 ? C.accent : C.sport;
            return (
              <div style={{...ST.card,padding:'12px 16px',marginBottom:10,
                border:`1px solid ${color}30`,background:`${color}06`}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                  <div>
                    <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:3}}>Gewichtsziel</div>
                    <div style={{fontSize:13,color:C.text}}>
                      {reached
                        ? <span style={{color:C.success,fontWeight:600}}>Ziel erreicht!</span>
                        : <><span style={{color,fontWeight:600}}>{absDiff} {wU}</span>
                           <span style={{color:C.muted}}> noch {diff>0?'abnehmen':'zunehmen'} bis {wAnz(settings.zielgewicht)} {wU}</span></>
                      }
                    </div>
                  </div>
                  <div style={{textAlign:'right'}}>
                    <div style={{fontSize:20,fontWeight:700,color,lineHeight:1}}>{wAnz(todayW)}</div>
                    <div style={{fontSize:10,color:C.muted,marginTop:2}}>{wU}</div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* ── Weitere Ziele ── */}
          {(()=>{
            const weitereZiele = [
              {label:'Wasser',       val:vAnz(todayWtr),         goal:vAnz(settings.wasserZiel||2000), unit:vU, clr:C.water},
              {label:'Sport',        val:todayS,                 goal:settings.sportZiel,        unit:'min',  clr:C.sport},
              {label:'Schritte',     val:todaySteps,             goal:settings.schritteZiel,     unit:'Schr.',clr:C.steps,
                fmt:v=>v>0?v.toLocaleString(LOC):null},
              {label:'Schlaf',       val:todaySl||0,             goal:settings.schlafZiel,       unit:'Std',  clr:C.sleep,
                fmt:v=>v>0?v:null},
              {label:'Ballaststoffe',val:+todayFiber.toFixed(1), goal:settings.ballaststoffeZiel,unit:'g',    clr:C.success},
            ].filter(g=>g.goal&&g.goal>0);
            if(!weitereZiele.length) return null;
            const pct = (val,goal) => goal>0?Math.min(100,Math.round(((val||0)/goal)*100)):0;
            return (
              <div style={{...ST.card,padding:'14px 16px',marginBottom:10}}>
                <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:10}}>Weitere Ziele</div>
                {weitereZiele.map(g=>{
                  const p=pct(g.val,g.goal);
                  const dv=g.fmt?g.fmt(g.val):(g.val>0?g.val.toLocaleString(LOC):null);
                  return (
                    <div key={g.label} style={{marginBottom:9}}>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:3}}>
                        <span style={{fontSize:11,color:C.muted}}>{g.label}</span>
                        <span style={{fontSize:11,fontWeight:500,color:p>=100?C.success:dv?g.clr:C.hint}}>
                          {dv??'—'}{' '}<span style={{color:C.hint,fontWeight:400}}>/ {g.goal.toLocaleString(LOC)} {g.unit}</span>
                        </span>
                      </div>
                      <div style={{height:3,background:C.border,borderRadius:2}}>
                        <div style={{width:p+'%',height:'100%',borderRadius:2,
                          background:p>=100?C.success:g.clr,transition:'width .4s'}}/>
                      </div>
                    </div>
                  );
                })}
                <div style={{marginTop:4,fontSize:10,color:C.hint,textAlign:'right'}}>Ziele anpassen → Profil</div>
              </div>
            );
          })()}

          {/* ── Ziele-Feedback ── */}
          {goalsErreicht >= 2 && (
            <div style={{...ST.card,padding:'12px 16px',marginBottom:10,
              background:`${C.success}08`,border:`1px solid ${C.success}30`,
              display:'flex',alignItems:'center',gap:12}}>
              <div style={{fontSize:22,flexShrink:0}}>
                {goalsErreicht>=4?'🏆':goalsErreicht>=3?'⭐':'👍'}
              </div>
              <div>
                <div style={{fontSize:13,fontWeight:600,color:C.success}}>
                  {goalsErreicht>=4?'Perfekter Tag!':goalsErreicht>=3?'Sehr gut heute!':'Gut gemacht!'}
                </div>
                <div style={{fontSize:11,color:C.muted,marginTop:1}}>
                  {goalsErreicht} von {[kcalZielHeute>0,settings.proteinZiel>0,settings.wasserZiel>0,settings.sportZiel>0].filter(Boolean).length} Tageszielen erreicht
                </div>
              </div>
            </div>
          )}
        </>;
        const nutztEssen = entries.some(e=>e.type==='ernaehrung');
        return <>
          {nutztEssen && ringKarte}
          {/* ── Letzte Einträge ── */}
      {entries.length===0
        ? <div style={{...ST.card,textAlign:'center',padding:36}}>
            <div style={{fontSize:13,color:C.muted,lineHeight:1.7}}>Noch keine Einträge.<br/>Starte mit dem ersten Eintrag.</div>
            <button style={{...ST.btn(C.accent),marginTop:14,marginBottom:0}} onClick={()=>setTab('eingabe')}>Eintragen</button>
          </div>
        : <>
          <div style={ST.secttl}>Zuletzt eingetragen</div>
          {entries.slice(0,4).map(e=>(
            <div key={e.id} style={{...ST.card,display:'flex',alignItems:'center',gap:14,padding:'12px 16px'}}>
              <div style={{width:3,height:32,borderRadius:2,background:METRICS[e.type].color,flexShrink:0}}/>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:12,fontWeight:600}}>{METRICS[e.type].label}</div>
                <div style={{fontSize:11,color:C.muted,marginTop:2,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{datumText(e.date)}  ·  {preview(e)}</div>
              </div>
              <div style={{display:'flex',gap:2,flexShrink:0}}>
                <button onClick={()=>setEditing(e)} style={{background:'none',border:'none',color:C.muted,fontSize:13,padding:'4px 6px'}}>✎</button>
                <button onClick={()=>softDel(e)} style={{background:'none',border:'none',color:C.hint,fontSize:16,padding:'4px 6px'}}>×</button>
              </div>
            </div>
          ))}
        </>}
          <button onClick={()=>setMehrOffen(o=>!o)} aria-expanded={mehrOffen}
            style={{width:'100%',marginTop:6,marginBottom:12,minHeight:44,borderRadius:10,border:`1px solid ${C.border}`,background:'transparent',color:C.accent,fontSize:13,fontWeight:600}}>
            {mehrOffen?'Weniger anzeigen':'Mehr anzeigen'}<span style={{color:C.hint,fontWeight:400}}>{mehrOffen?'':(ernAn?' · Ziele, Mahlzeiten, Werte, Schnelleintrag':' · Ziele, Werte, Schnelleintrag')}</span>
          </button>
          {mehrOffen && <>
            {!nutztEssen && ernAn && ringKarte}
            {mehr}
            {/* ── Stats-Kacheln ── */}
      <div style={{...ST.grid2,gridTemplateColumns:'repeat(3,1fr)',marginBottom:4}}>
        {stats.slice(0,3).map(s=>(
          <div key={s.label} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:12}}>
            <Bar color={s.clr}/>
            <div style={{fontSize:9,color:C.muted,letterSpacing:0.7,textTransform:'uppercase',marginBottom:4}}>{s.label}</div>
            <div style={{fontSize:s.val!=null&&String(s.val).length>4?14:20,fontWeight:600,
              color:s.val!=null?s.clr:C.hint,lineHeight:1}}>{zahl(s.val)??'—'}</div>
            <div style={{fontSize:10,color:C.muted,marginTop:2}}>{s.unit}</div>
          </div>
        ))}
      </div>
      <div style={{...ST.grid2,marginBottom:10}}>
        {stats.slice(3).map(s=>(
          <div key={s.label} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:12}}>
            <Bar color={s.clr}/>
            <div style={{fontSize:9,color:C.muted,letterSpacing:0.7,textTransform:'uppercase',marginBottom:4}}>{s.label}</div>
            <div style={{fontSize:s.val!=null&&String(s.val).length>4?14:20,fontWeight:600,
              color:s.val!=null?s.clr:C.hint,lineHeight:1}}>{zahl(s.val)??'—'}</div>
            <div style={{fontSize:10,color:C.muted,marginTop:2}}>{s.unit}</div>
          </div>
        ))}
      </div>

      {/* ── Tipp des Tages ── */}
      <DailyTipCard entries={entries} dismissed={dismissed} onDismiss={dismiss}/>

      {/* ── Schnelleintrag ── */}
      <div style={ST.secttl}>Schnelleintrag</div>
      <div style={ST.grid2}>
        {sichtbareMetriken(settings,entries).map(([key,m])=>(
          <button key={key} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:'14px 12px',textAlign:'left'}}
            onClick={()=>{setTab('eingabe');setAF(key);}}>
            <Bar color={m.color}/>
            <div style={{fontSize:13,fontWeight:500,color:C.text}}>{m.label}</div>
            <div style={{fontSize:11,color:C.muted,marginTop:2}}>{KURZ[key]}</div>
          </button>
        ))}
      </div>

          </>}
        </>;
      })()}

      {/* (Rest unten in der Karte-IIFE) */}
    </>;
  }
  // ── Eingabe ────────────────────────────────────────────────────────────────
  function Eingabe() {
    return <>
      {activeForm
        ? <div style={{display:'flex',flexWrap:'wrap',gap:6,marginBottom:10}}>
            {sichtbareMetriken(settings,entries).map(([key,m])=>(
              <button key={key} onClick={()=>setAF(activeForm===key?null:key)}
                style={{background:activeForm===key?`${m.color}22`:C.card,border:`1px solid ${activeForm===key?m.color:C.border}`,borderRadius:999,padding:'7px 12px',fontSize:12,color:activeForm===key?m.color:C.muted}}>
                {m.label}
              </button>
            ))}
          </div>
        : <>
          <div style={ST.secttl}>Was willst du eintragen?</div>
          <div style={ST.grid2}>
            {sichtbareMetriken(settings,entries).map(([key,m])=>(
              <button key={key} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:12,padding:'14px 12px',textAlign:'left'}}
                onClick={()=>setAF(key)}>
                <Bar color={m.color}/>
                <div style={{fontSize:13,fontWeight:500,color:C.text}}>{m.label}</div>
                <div style={{fontSize:11,color:C.muted,marginTop:2}}>{KURZ[key]}</div>
              </button>
            ))}
          </div>
        </>}

      {ausgeblendeteMetriken(settings,entries).length>0 && <div style={{marginTop:activeForm?4:14}}>
        {!activeForm && <div style={ST.secttl}>Weitere Bereiche</div>}
        <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
          {ausgeblendeteMetriken(settings,entries).map(([k,m])=>(
            <button key={k} onClick={()=>{setSettings(s=>({...s,bereiche:[...new Set([...(s.bereiche||[]),k])]}));setAF(k);}}
              style={{background:'transparent',border:`1px dashed ${C.faint}`,borderRadius:999,padding:'7px 12px',fontSize:12,color:C.muted,minHeight:34}}>
              ＋ {m.label}
            </button>
          ))}
        </div>
        {!activeForm && <div style={{fontSize:11,color:C.hint,marginTop:8,lineHeight:1.6}}>Standardmäßig aus, damit es übersichtlich bleibt. Ein Tipp schaltet den Bereich ein.</div>}
      </div>}

      {activeForm
        ? <div style={ST.card}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
              <div>
                <div style={{fontSize:10,color:C.muted,letterSpacing:1,textTransform:'uppercase',marginBottom:2}}>Eintrag</div>
                <div style={{fontSize:16,fontWeight:600,color:METRICS[activeForm].color}}>{METRICS[activeForm].label}</div>
              </div>
              <button onClick={()=>setAF(null)}
                style={{background:'none',border:'none',color:C.muted,fontSize:22,padding:'4px 8px',cursor:'pointer',lineHeight:1}}>✕</button>
            </div>
            {activeForm==='gewicht'    && <GewichtForm    add={add} settings={settings} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast}/>}
            {activeForm==='sport'      && <SportForm      add={add} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast} lastWeight={lastWeight}/>}
            {activeForm==='stimmung'   && <StimmungForm   add={add} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast}/>}
            {activeForm==='ernaehrung' && <ErrorBoundary><ErnaehrungForm add={add} entries={entries} dismissed={dismissed} onDismiss={dismiss}/></ErrorBoundary>}
            {activeForm==='schlaf'     && <SchlafForm     add={add} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast}/>}
            {activeForm==='schritte'   && <SchrittForm    add={add} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast}/>}
            {activeForm==='herz'        && <HerzForm       add={add} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast}/>}
            {activeForm==='blutdruck'   && <BlutdruckForm  add={add} dismissed={dismissed} onDismiss={dismiss} onSaved={showSaveToast}/>}
            {activeForm==='koerpermass' && <KoerpermassForm add={add} onSaved={showSaveToast} dismissed={dismissed} onDismiss={dismiss}/>}
            {activeForm==='zyklus'      && <ZyklusForm add={add} entries={entries} onSaved={showSaveToast}/>}
          </div>
        : null}
    </>;
  }

  // ── Verlauf ────────────────────────────────────────────────────────────────
  function Verlauf() {
    const wAvg  = wAnz(avg(gwE.map(e=>e.data.weight)));
    const sSum  = spE.reduce((a,e)=>a+e.min,0);
    const mAvg  = avg(stE.map(e=>e.data.mood));
    const wlAvg = vAnz(avg(wtE.map(e=>e.ml)));
    const slAvg = avg(slE.map(e=>e.data.hours));
    const scAvg = scE.length?Math.round(scE.reduce((a,e)=>a+e.steps,0)/scE.length):null;
    const calAvg= calE.length?Math.round(calE.reduce((a,e)=>a+e.kcal,0)/calE.length):null;

    const CHART_DEFS = [
      { id:'gewicht',   title:`Gewichtsverlauf (${wU})`,        color:C.accent,  hasData:!!gwE.length },
      { id:'sport',     title:'Sportaktivität (Minuten)',    color:C.sport,   hasData:!!spE.length },
      { id:'stimmung',  title:'Stimmung, Energie & Stress',  color:C.mood,    hasData:!!stE.length },
      { id:'wasser',    title:`Wasseraufnahme (${vU} / Tag)`,   color:C.water,   hasData:!!wtE.length },
      { id:'schlaf',    title:'Schlafdauer (Stunden)',       color:C.sleep,   hasData:!!slE.length },
      { id:'schritte',  title:'Schritte pro Tag',            color:C.steps,   hasData:!!scE.length },
      { id:'kalorien',  title:'Kalorien (kcal)',             color:C.accent,  hasData:!!calE.length },
      { id:'herz',      title:'Herzfrequenz (bpm)',          color:C.heart,   hasData:!!herzE.length },
      { id:'blutdruck', title:'Blutdruck (mmHg)',            color:C.bp,      hasData:!!bpE.length },
      { id:'koerper',   title:`Körpermaße (${lU})`,             color:C.mass,    hasData:!!massE.length },
      { id:'zyklus',    title:'Zyklus & BBT',                color:C.zyklus,  hasData:!!zyklusE.length },
    ];

    const DEFAULT_ORDER = CHART_DEFS.map(d=>d.id);
    const [order,    setOrderLocal] = useState(()=>settings.chartOrder||DEFAULT_ORDER);
    const [editMode, setEditMode]   = useState(false);

    // ── Chart-Settings (Farbe, Typ, Avg) pro Diagramm ──────────────────────
    const chartSettings = settings.chartSettings || {};
    const getOpts = id => chartSettings[id] || { type:null, color:null, showAvg:false };
    const setOpts = (id, patch) => {
      const next = { ...chartSettings, [id]: { ...getOpts(id), ...patch } };
      setSettings(s => ({ ...s, chartSettings: next }));
    };

    // Avg-Hilfsfunktion: fügt horizontale Avg-Linie als Dataset ein
    const withAvg = (datasets, avgValue, color) => {
      if (!avgValue || !datasets[0]?.data?.length) return datasets;
      const n = datasets[0].data.length;
      return [...datasets, {
        label:'Ø Durchschnitt', data:Array(n).fill(avgValue),
        color: color+'AA', isAvg:true,
      }];
    };

    const renderChart = (id) => {
      const opts = getOpts(id);
      const col  = opts.color || CHART_DEFS.find(d=>d.id===id)?.color || C.accent;
      const cType = opts.type; // null = default, or 'line'/'bar'/'area'

      const cc = { chartId:id, chartOpts:opts, onOptsChange:patch=>setOpts(id,patch) };

      switch(id) {
        case 'gewicht': {
          const avV = wAvg;
          const ds = withAvg([{label:`Gewicht (${wU})`,data:gwE.map(e=>wAnz(e.data.weight)),color:col,fill:cType==='area'}], opts.showAvg?avV:null, col);
          return <ChartCard {...cc} key="gewicht" title={`Gewichtsverlauf (${wU})`} color={col} empty={!gwE.length} stat={wAvg?`Ø ${zahl(wAvg)} ${wU}`:null} avgVal={avV}>
            <CJSChart type={cType||'line'} height={170} labels={gwE.map(e=>fmtD(e.date))} datasets={ds}/>
          </ChartCard>;
        }
        case 'sport': {
          const avV = sSum ? Math.round(sSum/spE.length) : null;
          const ds = withAvg([{label:'Dauer (min)',data:spE.map(e=>e.min),color:col}], opts.showAvg?avV:null, col);
          return <ChartCard {...cc} key="sport" title="Sportaktivität (Minuten)" color={col} empty={!spE.length} stat={sSum?`${sSum} min`:null} avgVal={avV}>
            <CJSChart type={cType||'bar'} height={170} labels={spE.map(e=>fmtD(e.date))} datasets={ds}/>
          </ChartCard>;
        }
        case 'stimmung': {
          const avV = mAvg;
          const moodDs = [
            {label:'Stimmung',data:stE.map(e=>e.data.mood),color:opts.color||C.mood},
            {label:'Energie', data:stE.map(e=>e.data.energy),color:C.sport},
            {label:'Stress',  data:stE.map(e=>e.data.stress),color:C.danger,dashed:true},
          ];
          const ds = opts.showAvg ? [...moodDs,{label:'Ø Stimmung',data:Array(stE.length).fill(avV),color:(opts.color||C.mood)+'AA',isAvg:true}] : moodDs;
          return <ChartCard {...cc} key="stimmung" title="Stimmung, Energie & Stress" color={opts.color||C.mood} empty={!stE.length} stat={mAvg?`Ø ${zahl(mAvg)}/10`:null} avgVal={avV}>
            <CJSChart type={cType||'line'} height={170} yMin={1} yMax={10} yTicks={[1,5,10]} labels={stE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{display:'flex',gap:14,marginTop:10,fontSize:11}}>
              <span style={{color:opts.color||C.mood}}>— Stimmung</span>
              <span style={{color:C.sport}}>— Energie</span>
              <span style={{color:C.danger}}>- - Stress</span>
            </div>
          </ChartCard>;
        }
        case 'wasser': {
          const avV = wlAvg;
          const ds = withAvg([{label:`Wasser (${vU})`,data:wtE.map(e=>vAnz(e.ml)),color:col}], opts.showAvg?avV:null, col);
          return <ChartCard {...cc} key="wasser" title={`Wasseraufnahme (${vU} / Tag)`} color={col} empty={!wtE.length} stat={wlAvg?`Ø ${wlAvg} ${vU}`:null} avgVal={avV}>
            <CJSChart type={cType||'bar'} height={170} labels={wtE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{marginTop:8,fontSize:11,color:C.muted}}>{IMP ? 'Empfehlung: mind. 68 fl oz / Tag' : 'Empfehlung: mind. 2.000 ml / Tag'}</div>
          </ChartCard>;
        }
        case 'schlaf': {
          const avV = slAvg;
          const ds = withAvg([{label:'Schlaf (Std)',data:slE.map(e=>e.data.hours),color:col}], opts.showAvg?avV:null, col);
          return <ChartCard {...cc} key="schlaf" title="Schlafdauer (Stunden)" color={col} empty={!slE.length} stat={slAvg?`Ø ${zahl(slAvg)} Std`:null} avgVal={avV}>
            <CJSChart type={cType||'bar'} height={170} yMin={0} yMax={12} labels={slE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{marginTop:8,fontSize:11,color:C.muted}}>Empfehlung: 7–9 Stunden / Nacht</div>
          </ChartCard>;
        }
        case 'schritte': {
          const avV = scAvg;
          const ds = withAvg([{label:'Schritte',data:scE.map(e=>e.steps),color:col}], opts.showAvg?avV:null, col);
          return <ChartCard {...cc} key="schritte" title="Schritte pro Tag" color={col} empty={!scE.length} stat={scAvg?`Ø ${scAvg.toLocaleString(LOC)}`:null} avgVal={avV}>
            <CJSChart type={cType||'bar'} height={170} labels={scE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{marginTop:8,fontSize:11,color:C.muted}}>Empfehlung: 8.000–10.000 Schritte / Tag</div>
          </ChartCard>;
        }
        case 'kalorien': {
          const avV = calAvg;
          const ds = withAvg([{label:'Kalorien (kcal)',data:calE.map(e=>e.kcal),color:col}], opts.showAvg?avV:null, col);
          return <ChartCard {...cc} key="kalorien" title="Kalorien aus Lebensmitteln (kcal)" color={col} empty={!calE.length} stat={calAvg?`Ø ${calAvg} kcal`:null} avgVal={avV}>
            <CJSChart type={cType||'bar'} height={170} labels={calE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{marginTop:8,fontSize:11,color:C.muted}}>Nur aus gescannten / eingetragenen Produkten</div>
          </ChartCard>;
        }
        case 'herz': {
          const hAvg = herzE.length?Math.round(herzE.reduce((s,e)=>s+e.data.bpm,0)/herzE.length):null;
          const ds = withAvg([{label:'Herzfrequenz (bpm)',data:herzE.map(e=>e.data.bpm),color:col,fill:false}], opts.showAvg?hAvg:null, col);
          return <ChartCard {...cc} key="herz" title="Herzfrequenz (bpm)" color={col} empty={!herzE.length} stat={hAvg?`Ø ${hAvg} bpm`:null} avgVal={hAvg}>
            <CJSChart type={cType||'line'} height={170} yMin={40} labels={herzE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{marginTop:8,fontSize:11,color:C.muted}}>Normalbereich: 60–100 bpm in Ruhe</div>
          </ChartCard>;
        }
        case 'blutdruck': {
          const sysAvg = bpE.length?Math.round(bpE.reduce((s,e)=>s+e.data.sys,0)/bpE.length):null;
          const diaAvg = bpE.length?Math.round(bpE.reduce((s,e)=>s+e.data.dia,0)/bpE.length):null;
          const bpDs = [
            {label:'Systolisch', data:bpE.map(e=>e.data.sys),color:opts.color||C.bp},
            {label:'Diastolisch',data:bpE.map(e=>e.data.dia),color:C.heart,dashed:true},
          ];
          const ds = opts.showAvg ? [...bpDs,
            {label:'Ø Sys',data:Array(bpE.length).fill(sysAvg),color:(opts.color||C.bp)+'AA',isAvg:true},
            {label:'Ø Dia',data:Array(bpE.length).fill(diaAvg),color:C.heart+'AA',isAvg:true},
          ] : bpDs;
          return <ChartCard {...cc} key="blutdruck" title="Blutdruck (mmHg)" color={opts.color||C.bp} empty={!bpE.length} stat={sysAvg?`${sysAvg}/${diaAvg} Ø`:null} avgVal={sysAvg?`${sysAvg}/${diaAvg}`:null}>
            <CJSChart type={cType||'line'} height={170} yMin={50} labels={bpE.map(e=>fmtD(e.date))} datasets={ds}/>
            <div style={{display:'flex',gap:14,marginTop:10,fontSize:11}}>
              <span style={{color:opts.color||C.bp}}>— Systolisch</span>
              <span style={{color:C.heart}}>- - Diastolisch</span>
            </div>
            <div style={{marginTop:6,fontSize:11,color:C.muted}}>Optimal: &lt;120/80 mmHg. Einteilung nach Praxis-Grenzwerten; zu Hause gilt schon ab 135/85 als erhöht. Keine Diagnose, sprich bei auffälligen Werten mit einer Ärztin oder einem Arzt.</div>
          </ChartCard>;
        }
        case 'koerper': return massE.length>0 ? (() => {
          const tAvg = massE.some(e=>e.data.taille)?Math.round(lAnz(avg(massE.filter(e=>e.data.taille).map(e=>e.data.taille)))*10)/10:null;
          const massDs = [
            ...(massE.some(e=>e.data.taille)?[{label:'Taille',data:massE.map(e=>lAnz(e.data.taille)),color:col}]:[]),
            ...(massE.some(e=>e.data.hufte) ?[{label:'Hüfte', data:massE.map(e=>lAnz(e.data.hufte)), color:C.accent,dashed:true}]:[]),
            ...(massE.some(e=>e.data.arm)   ?[{label:'Arm',   data:massE.map(e=>lAnz(e.data.arm)),   color:C.muted}]:[]),
          ];
          return <ChartCard {...cc} key="koerper" title={`Körpermaße (${lU})`} color={col} empty={false} stat={massE.at(-1)?.data.whr?`WHR ${massE.at(-1).data.whr}`:null} avgVal={tAvg}>
            <CJSChart type={cType||'line'} height={170} labels={massE.map(e=>fmtD(e.date))} datasets={massDs}/>
            <div style={{display:'flex',gap:14,marginTop:10,fontSize:11,flexWrap:'wrap'}}>
              <span style={{color:col}}>— Taille</span>
              <span style={{color:C.accent}}>- - Hüfte</span>
              <span style={{color:C.muted}}>— Arm</span>
            </div>
          </ChartCard>;
        })() : null;
        case 'zyklus': {
          if(!zyklusE.length) return null;
          // Blutungs-Intensität als Balkendiagramm
          const blutDs=[{label:'Blutung (0–4)',data:zyklusE.map(e=>e.data.blutung||0),color:col}];
          // BBT als Linie (wenn vorhanden)
          const hasBBT=zyklusE.some(e=>e.data.bbt);
          const bbtDs=hasBBT?[{label:'BBT (°C)',data:zyklusE.map(e=>e.data.bbt||null),color:'#D4A86A',dashed:false}]:[];
          // Phasen-Legende
          const phasenHeute=ZYKLUS_PHASEN.filter(p=>zyklusE.some(e=>e.data.phase===p.id));
          const letzterEintrag=zyklusE.at(-1);
          const zyklusTag=letzterEintrag?.data.zyklusTag;
          const stat=zyklusTag?`Tag ${zyklusTag}`:(letzterEintrag?.data.phase?ZYKLUS_PHASEN.find(p=>p.id===letzterEintrag.data.phase)?.label:null);
          return <ChartCard {...cc} key="zyklus" title="Zyklus & Basaltemperatur" color={col} empty={false}
            stat={stat||null} avgVal={null}>
            <CJSChart type={cType||'bar'} height={170} yMin={0} yMax={4}
              labels={zyklusE.map(e=>fmtD(e.date))}
              datasets={hasBBT?[...blutDs,...bbtDs]:blutDs}/>
            {hasBBT&&<div style={{display:'flex',gap:14,marginTop:8,fontSize:11}}>
              <span style={{color:col}}>■ Blutung (0–4)</span>
              <span style={{color:'#D4A86A'}}>— BBT (°C)</span>
            </div>}
            <div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:10}}>
              {ZYKLUS_PHASEN.map(p=>(
                <span key={p.id} style={{fontSize:10,padding:'2px 8px',borderRadius:10,
                  background:`${p.color}20`,color:p.color}}>
                  {p.icon} {p.label}
                </span>
              ))}
            </div>
          </ChartCard>;
        }
        default: return null;
      }
    };

    return <>
      {/* ── Zeitraum-Filter ── */}
      <div style={{marginBottom:16}}>
        <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',marginBottom: range==='custom'?10:0}}>
          {['7d','30d','3m','1y','all','custom'].map(r=>(
            <button key={r} style={ST.rng(range===r)} onClick={()=>setRange(r)}>
              {r==='7d'?'7 Tage':r==='30d'?'30 Tage':r==='3m'?'3 Mon.':r==='1y'?'1 Jahr':r==='all'?'Alles':'Von–Bis'}
            </button>
          ))}
          <button onClick={()=>setEditMode(e=>!e)}
            style={{marginLeft:'auto',padding:'5px 12px',borderRadius:6,fontSize:11,
              border:`1px solid ${editMode?C.accent:C.border}`,
              background:editMode?`${C.accent}14`:'transparent',
              color:editMode?C.accent:C.muted,cursor:'pointer',flexShrink:0}}>
            {editMode?'× Schließen':'⇅ Sortieren'}
          </button>
        </div>

        {/* Benutzerdefinierter Datumsbereich */}
        {range==='custom'&&(
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:8,marginTop:10}}>
            <div>
              <label style={{...ST.lbl,marginBottom:4}}>Von</label>
              <input type="date" max={customTo||toDay()} value={customFrom}
                onChange={e=>setCF(e.target.value)}
                style={{...ST.datePicker,marginBottom:0,fontSize:13}}/>
            </div>
            <div>
              <label style={{...ST.lbl,marginBottom:4}}>Bis</label>
              <input type="date" min={customFrom||undefined} max={toDay()} value={customTo}
                onChange={e=>setCT(e.target.value)}
                style={{...ST.datePicker,marginBottom:0,fontSize:13}}/>
            </div>
          </div>
        )}
      </div>

      {editMode&&(
        <div style={{...ST.card,marginBottom:16,padding:'12px 14px',overflowY:'visible'}}>
          <SortableChartList
            initialOrder={order}
            defs={CHART_DEFS}
            onSave={newOrder=>{
              setOrderLocal(newOrder);
              setSettings(s=>({...s,chartOrder:newOrder}));
              setEditMode(false);
            }}
            onCancel={()=>setEditMode(false)}
          />
        </div>
      )}
      {order.map(id=>renderChart(id))}
    </>;
  }



  // ── Journal ────────────────────────────────────────────────────────────────
  function Tagebuch() {
    const [selDate,  setSelDate] = useState(toDay());
    const [expanded, setExpanded]= useState(null);

    const goPrev = () => {
      const d = new Date(selDate+'T12:00:00'); d.setDate(d.getDate()-1);
      setSelDate(isoLocal(d)); setExpanded(null);
    };
    const goNext = () => {
      const d = new Date(selDate+'T12:00:00'); d.setDate(d.getDate()+1);
      if (isoLocal(d) <= toDay()) { setSelDate(isoLocal(d)); setExpanded(null); }
    };

    const dayEs = useMemo(()=>
      entries.filter(e=>e.date===selDate).sort((a,b)=>a.ts-b.ts),
    [selDate, entries]);

    const fmtLong = d => {
      try { return new Date(d+'T12:00:00').toLocaleDateString(LOC,{weekday:'long',day:'numeric',month:'long',year:'numeric'}); }
      catch { return d; }
    };

    const mealIcon = {Frühstück:'🌅',Mittagessen:'☀️',Abendessen:'🌙',Snack:'🍎'};

    const METRIC_LINES = {
      gewicht:    d=>[`${zahl(wAnz(d.weight))} ${wU}`,d.bmi?`BMI ${zahl(d.bmi)}`:null,d.fat?`${zahl(d.fat)}% Körperfett`:null],
      sport:      d=>[`${d.sportType||'Sport'} · ${d.duration} min`,`Intensität ${d.intensity}/5`,d.calories?`${d.calories} kcal verbrannt`:null],
      stimmung:   d=>[`😊 Stimmung ${d.mood}/10`,`⚡ Energie ${d.energy}/10`,`😤 Stress ${d.stress}/10`],
      schlaf:     d=>{ const q=['','Sehr schlecht','Schlecht','Ok','Gut','Sehr gut']; return [`${zahl(d.hours)} Std Schlaf`, d.quality?`Qualität: ${q[d.quality]||d.quality}`:d.note]; },
      schritte:   d=>[`${(d.steps||0).toLocaleString(LOC)} Schritte`],
      herz:       d=>[`${d.bpm} bpm`,d.context||null,d.category||null],
      blutdruck:  d=>[`${d.sys}/${d.dia} mmHg`,d.pulse?`Puls: ${d.pulse} bpm`:null,d.classification||null],
      koerpermass:d=>[d.taille?`Taille: ${lAnz(d.taille)} ${lU}`:null,d.hufte?`Hüfte: ${lAnz(d.hufte)} ${lU}`:null,d.brust?`Brust: ${lAnz(d.brust)} ${lU}`:null,d.arm?`Arm: ${lAnz(d.arm)} ${lU}`:null].filter(Boolean),
    };
    const METRIC_SUMMARY = {
      gewicht:    es=>es.map(e=>`${zahl(wAnz(e.data.weight))} ${wU}`).join(' · '),
      sport:      es=>`${es.reduce((s,e)=>s+(e.data.duration||0),0)} min · ${[...new Set(es.map(e=>e.data.sportType))].filter(Boolean).join(', ')}`,
      stimmung:   es=>`Stimmung Ø ${(es.reduce((s,e)=>s+(e.data.mood||0),0)/es.length).toLocaleString(LOC,{maximumFractionDigits:1})}/10`,
      schlaf:     es=>`${zahl(es[0]?.data.hours)} Std Schlaf`,
      schritte:   es=>`${es.reduce((s,e)=>s+(e.data.steps||0),0).toLocaleString(LOC)} Schritte`,
      herz:       es=>`${es.map(e=>e.data.bpm).join(', ')} bpm`,
      blutdruck:  es=>`${es[0]?.data.sys}/${es[0]?.data.dia} mmHg`,
      koerpermass:es=>{ const d=es[0]?.data; return [d?.taille?`Taille ${lAnz(d.taille)}${lU}`:null,d?.hufte?`Hüfte ${lAnz(d.hufte)}${lU}`:null,d?.whr?`WHR ${d.whr}`:null].filter(Boolean).join(' · ')||'Maße eingetragen'; },
    };

    const EditDel = ({e}) => (
      <div style={{display:'flex',gap:5,marginTop:8}}>
        <button onClick={()=>setEditing(e)} style={{fontSize:10,color:C.muted,background:'none',
          border:`1px solid ${C.border}`,borderRadius:5,padding:'3px 8px',cursor:'pointer'}}>Bearbeiten</button>
        <button onClick={()=>softDel(e)} style={{fontSize:10,color:C.danger,background:'none',
          border:`1px solid ${C.danger}30`,borderRadius:5,padding:'3px 8px',cursor:'pointer'}}>Löschen</button>
      </div>
    );

    const sections = useMemo(()=>{
      const secs=[];

      // ── Ernährung ──
      const ernEs = dayEs.filter(e=>e.type==='ernaehrung');
      const kcal=ernEs.reduce((s,e)=>s+(e.data.calories||0),0);
      const prot=ernEs.reduce((s,e)=>s+(e.data.protein||0),0);
      const carb=ernEs.reduce((s,e)=>s+(e.data.carbs||0),0);
      const fat =ernEs.reduce((s,e)=>s+(e.data.fat||0),0);
      const sugr=ernEs.reduce((s,e)=>s+(e.data.sugar||0),0);
      const sfat=ernEs.reduce((s,e)=>s+(e.data.satFat||0),0);
      const fibr=ernEs.reduce((s,e)=>s+(e.data.fiber||0),0);
      const salt=ernEs.reduce((s,e)=>s+(e.data.salt||0),0);
      const wtr =ernEs.reduce((s,e)=>s+(e.data.water||0),0);
      const foodEs =ernEs.filter(e=>e.data.calories>0||e.data.productName);
      const waterEs=ernEs.filter(e=>e.data.water>0&&!e.data.productName);

      secs.push({
        key:'ernaehrung', label:'Ernährung', color:C.water, count:ernEs.length,
        summary: ernEs.length ? [kcal>0&&`${kcal} kcal`,prot>0&&`${prot.toFixed(0)}g Eiweiß`,wtr>0&&`${vAnz(wtr)} ${vU} Wasser`].filter(Boolean).join(' · ') : 'Noch kein Eintrag',
        detail: ()=> ernEs.length===0 ? null : <>
          {kcal>0&&<>
            <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:5,marginBottom:6}}>
              {[['Kalorien',kcal,'kcal',C.accent],['Eiweiß',+prot.toFixed(1),'g',C.sport],
                ['KH',+carb.toFixed(1),'g',C.water],['Fett',+fat.toFixed(1),'g',C.mood]].map(([l,v,u,c])=>(
                <div key={l} style={{background:C.card,borderRadius:8,padding:'8px 4px',textAlign:'center'}}>
                  <div style={{fontSize:14,fontWeight:700,color:c,lineHeight:1}}>{v}</div>
                  <div style={{fontSize:9,color:C.muted,marginTop:1}}>{u}</div>
                  <div style={{fontSize:8,color:C.hint,letterSpacing:0.3,textTransform:'uppercase',marginTop:1}}>{l}</div>
                </div>
              ))}
            </div>
            {(sugr>0||sfat>0||fibr>0||salt>0||wtr>0)&&(
              <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:10,paddingBottom:10,borderBottom:`1px solid ${C.border}33`}}>
                {sugr>0&&<span style={{fontSize:11,color:C.muted}}>Zucker <span style={{color:C.text,fontWeight:600}}>{sugr.toFixed(1)}g</span></span>}
                {sfat>0&&<span style={{fontSize:11,color:C.muted}}>ges.Fett <span style={{color:C.text,fontWeight:600}}>{sfat.toFixed(1)}g</span></span>}
                {fibr>0&&<span style={{fontSize:11,color:C.muted}}>Ballast. <span style={{color:C.success,fontWeight:600}}>{fibr.toFixed(1)}g</span></span>}
                {salt>0&&<span style={{fontSize:11,color:C.muted}}>Salz <span style={{color:C.text,fontWeight:600}}>{salt.toFixed(2)}g</span></span>}
                {wtr>0 &&<span style={{fontSize:11,color:C.water,fontWeight:600}}>{`${vAnz(wtr)} ${vU} Wasser`}</span>}
              </div>
            )}
            {settings.kalorienZiel&&<>
              <div style={{height:3,background:C.border,borderRadius:2,marginBottom:3}}>
                <div style={{width:Math.min(100,Math.round(kcal/settings.kalorienZiel*100))+'%',height:'100%',background:C.accent,borderRadius:2}}/>
              </div>
              <div style={{fontSize:10,color:C.muted,marginBottom:12,textAlign:'right'}}>
                {Math.round(kcal/settings.kalorienZiel*100)}% von {settings.kalorienZiel} kcal Tagesziel
              </div>
            </>}
          </>}
          {['Frühstück','Mittagessen','Abendessen','Snack',''].map(tag=>{
            const grp=foodEs.filter(e=>(e.data.mealTag||'')===tag);
            if(!grp.length) return null;
            const gKcal=grp.reduce((s,e)=>s+(e.data.calories||0),0);
            return <div key={tag||'_'} style={{marginBottom:14}}>
              <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',
                marginBottom:6,display:'flex',justifyContent:'space-between'}}>
                <span>{mealIcon[tag]||'🍽'} {tag||'Sonstiges'}</span>
                {gKcal>0&&<span style={{color:C.accent}}>{gKcal} kcal</span>}
              </div>
              {grp.map(e=>{
                const d=e.data;
                return <div key={e.id} style={{background:C.card,borderRadius:8,padding:'10px 12px',marginBottom:5}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:6}}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:13,fontWeight:600,color:C.text,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{d.productName||'Manuell'}</div>
                      {d.brand&&<div style={{fontSize:10,color:C.muted}}>{d.brand}</div>}
                      {d.portionLabel
                        ? <div style={{fontSize:11,color:C.water,fontWeight:500,marginTop:1}}>
                            📏 {d.portionLabel}
                            {d.quantity && <span style={{color:C.hint}}> · {d.quantity}{d.unit}</span>}
                          </div>
                        : d.quantity&&<div style={{fontSize:10,color:C.hint}}>{d.quantity} {d.unit}</div>
                      }
                    </div>
                    {d.calories>0&&<span style={{fontSize:14,fontWeight:700,color:C.accent,flexShrink:0}}>{d.calories} kcal</span>}
                  </div>
                  {/* Alle Nährwerte */}
                  <div style={{display:'flex',gap:8,marginTop:8,paddingTop:8,borderTop:`1px solid ${C.border}33`,flexWrap:'wrap'}}>
                    {d.protein>0&&<span style={{fontSize:11}}><span style={{color:C.sport,fontWeight:600}}>{d.protein}g</span><span style={{color:C.hint}}> Eiweiß</span></span>}
                    {d.carbs>0  &&<span style={{fontSize:11}}><span style={{color:C.water,fontWeight:600}}>{d.carbs}g</span><span style={{color:C.hint}}> KH</span></span>}
                    {d.fat>0    &&<span style={{fontSize:11}}><span style={{color:C.mood,fontWeight:600}}>{d.fat}g</span><span style={{color:C.hint}}> Fett</span></span>}
                    {d.sugar>0  &&<span style={{fontSize:11}}><span style={{color:C.muted,fontWeight:600}}>{d.sugar}g</span><span style={{color:C.hint}}> Zucker</span></span>}
                    {d.satFat>0 &&<span style={{fontSize:11}}><span style={{color:C.muted,fontWeight:600}}>{d.satFat}g</span><span style={{color:C.hint}}> g.Fett</span></span>}
                    {d.fiber>0  &&<span style={{fontSize:11}}><span style={{color:C.success,fontWeight:600}}>{d.fiber}g</span><span style={{color:C.hint}}> Bstff.</span></span>}
                    {d.salt>0   &&<span style={{fontSize:11}}><span style={{color:C.muted,fontWeight:600}}>{d.salt}g</span><span style={{color:C.hint}}> Salz</span></span>}
                    {d.water>0  &&<span style={{fontSize:11,color:C.water,fontWeight:600}}>{`${vAnz(d.water)} ${vU} H₂O`}</span>}
                  </div>
                  {d.note&&<div style={{fontSize:11,color:C.hint,marginTop:6,fontStyle:'italic'}}>{d.note}</div>}
                  <EditDel e={e}/>
                </div>;
              })}
            </div>;
          })}
          {waterEs.map(e=>(
            <div key={e.id} style={{background:C.card,borderRadius:8,padding:'10px 14px',marginBottom:5,
              display:'flex',justifyContent:'space-between',alignItems:'center'}}>
              <span style={{fontSize:13,color:C.water}}>{`${vAnz(e.data.water)} ${vU} Wasser`}</span>
              <EditDel e={e}/>
            </div>
          ))}
        </>
      });

      // ── Alle anderen Metriken — immer anzeigen ──
      Object.entries(METRICS).filter(([k])=>k!=='ernaehrung').forEach(([key,m])=>{
        const mes=dayEs.filter(e=>e.type===key);
        secs.push({
          key, label:m.label, color:m.color, count:mes.length,
          summary: mes.length ? (METRIC_SUMMARY[key]?.(mes)||anzEintraege(mes.length)) : 'Noch kein Eintrag',
          detail: mes.length===0 ? null : ()=><>{mes.map(e=>{
            const lines=(METRIC_LINES[key]?.(e.data)||[]).filter(Boolean);
            return <div key={e.id} style={{background:C.card,borderRadius:8,padding:'12px 14px',marginBottom:8}}>
              {lines.map((l,i)=>(<div key={i} style={{fontSize:i===0?15:12,fontWeight:i===0?600:400,color:i===0?m.color:C.muted,lineHeight:1.6}}>{l}</div>))}
              {e.data.note&&<div style={{fontSize:11,color:C.hint,marginTop:4,fontStyle:'italic'}}>{e.data.note}</div>}
              <EditDel e={e}/>
            </div>;
          })}</>
        });
      });
      return secs;
    },[dayEs]);

    return <>
      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:6}}>
        <button onClick={goPrev} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:10,
          width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',
          color:C.accent,fontSize:20,cursor:'pointer',flexShrink:0}}>‹</button>
        <input type="date" max={toDay()} value={selDate}
          onChange={e=>{setSelDate(e.target.value);setExpanded(null);}}
          style={{...ST.datePicker,marginBottom:0,flex:1,textAlign:'center'}}/>
        <button onClick={goNext} style={{background:C.card,border:`1px solid ${C.border}`,borderRadius:10,
          width:40,height:40,display:'flex',alignItems:'center',justifyContent:'center',
          color:selDate>=toDay()?C.hint:C.accent,fontSize:20,cursor:'pointer',flexShrink:0}}
          disabled={selDate>=toDay()}>›</button>
      </div>
      <div style={{fontSize:12,color:C.muted,textAlign:'center',marginBottom:20}}>{fmtLong(selDate)}</div>

      {sections.map(sec=>{
        const isOpen = expanded===sec.key;
        const isEmpty = sec.count === 0;
        return <div key={sec.key} style={{...ST.card,padding:0,overflow:'hidden',marginBottom:8,
          opacity: isEmpty ? 0.7 : 1}}>
          <button onClick={()=>isEmpty ? setJournalAdd({type:sec.key,date:selDate}) : setExpanded(isOpen?null:sec.key)}
            style={{width:'100%',background:'transparent',border:'none',cursor:'pointer',
              padding:'12px 16px',display:'flex',alignItems:'center',gap:12,textAlign:'left'}}>
            <div style={{width:3,borderRadius:2,alignSelf:'stretch',minHeight:30,background:isEmpty?C.faint:sec.color,flexShrink:0}}/>
            <div style={{flex:1,minWidth:0}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
                <div style={{fontSize:13,fontWeight:600,color:isEmpty?C.muted:C.text}}>{sec.label}</div>
                <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
                  {isEmpty
                    ? <span style={{fontSize:11,color:C.hint,letterSpacing:0.2}}>+ Eintragen</span>
                    : <>
                        <div style={ST.pill(sec.color)}>{sec.count}</div>
                        <span style={{fontSize:18,color:isOpen?sec.color:C.hint,display:'inline-block',
                          transition:'transform 0.2s',transform:isOpen?'rotate(90deg)':'rotate(0deg)'}}>›</span>
                      </>
                  }
                </div>
              </div>
              <div style={{fontSize:11,color:C.hint,marginTop:2,overflow:'hidden',
                textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{sec.summary}</div>
            </div>
          </button>
          {isOpen&&sec.detail&&(
            <div style={{borderTop:`1px solid ${C.border}`,padding:'14px',background:`${sec.color}05`}}>
              {sec.detail()}
              <button onClick={()=>setJournalAdd({type:sec.key,date:selDate})}
                style={{width:'100%',marginTop:8,padding:'9px',borderRadius:8,fontSize:12,
                  background:'transparent',border:`1px dashed ${sec.color}50`,
                  color:sec.color,cursor:'pointer',letterSpacing:0.2}}>
                + Weiteres eintragen
              </button>
            </div>
          )}
        </div>;
      })}
    </>;
  }

  // ── Export & Import ────────────────────────────────────────────────────────
  function ExportTab() {
    const [open, setOpen] = useState(null); // 'import' | 'export' | 'stats' | null
    const toggle = key => setOpen(o => o===key ? null : key);

    const Section = useStable(({ id, label, sub, children }) => {
      const isOpen = open === id;
      return (
        <div style={{...ST.card, padding:0, overflow:'hidden', marginBottom:8}}>
          <button onClick={()=>toggle(id)}
            style={{width:'100%', background:'transparent', border:'none', cursor:'pointer',
              padding:'14px 16px', display:'flex', alignItems:'center', justifyContent:'space-between',
              textAlign:'left', gap:12}}>
            <div>
              <div style={{fontSize:13, fontWeight:600, color:C.text}}>{label}</div>
              {!isOpen && sub && <div style={{fontSize:11, color:C.hint, marginTop:2}}>{sub}</div>}
            </div>
            <span style={{fontSize:16, color:isOpen?C.accent:C.hint, flexShrink:0,
              display:'inline-block', transition:'transform 0.2s',
              transform: isOpen ? 'rotate(90deg)' : 'rotate(0deg)'}}>›</span>
          </button>
          {isOpen && (
            <div style={{borderTop:`1px solid ${C.border}`, padding:'16px'}}>
              {children}
            </div>
          )}
        </div>
      );
    });

    return <>
      <Section id="import" label="Import" sub="Apple Health, Google Fit, Samsung, Fitbit, CSV …">
        <HealthImport onImport={importHealth} settings={settings} />
      </Section>

      <Section id="export" label="Export" sub="Excel, PDF oder JSON-Backup herunterladen">
        {[
          {label:'Excel (.xlsx)', sub:`${anzEintraege(entries.length)}, je Metrik ein Sheet`, action:exportXLSX, clr:C.success},
          {label:'PDF',           sub:'Druckansicht öffnen → Als PDF speichern',         action:()=>setDruck(n=>n+1), clr:C.accent},
          {label:'JSON Backup',   sub:'Rohdaten für Backup oder Import',                 action:exportJSON, clr:C.water},
        ].filter(b=>!(b.label==='PDF'&&nativ('Filesystem'))).map(b=>(
          <div key={b.label} style={{marginBottom:12}}>
            <div style={{fontSize:13, fontWeight:600, marginBottom:2}}>{b.label}</div>
            <div style={{fontSize:11, color:C.muted, marginBottom:10, lineHeight:1.5}}>{b.sub}</div>
            <button style={ST.btn(b.clr)} onClick={b.action}>{b.label} herunterladen</button>
          </div>
        ))}
      </Section>

      <Section id="stats" label="Statistik" sub={`${anzEintraege(entries.length)} gesamt`}>
        {Object.entries(METRICS).map(([key,m])=>{
          const n=entries.filter(e=>e.type===key).length;
          return <div key={key} style={{display:'flex',justifyContent:'space-between',alignItems:'center',
            padding:'7px 0',borderBottom:`1px solid ${C.border}`}}>
            <div style={{display:'flex',alignItems:'center',gap:10}}>
              <div style={{width:3,height:12,background:m.color,borderRadius:1}}/>
              <span style={{fontSize:13}}>{m.label}</span>
            </div>
            <span style={{fontSize:13,color:m.color,fontWeight:600}}>{n}</span>
          </div>;
        })}
        <div style={{display:'flex',justifyContent:'space-between',padding:'9px 0 2px',fontSize:14}}>
          <span style={{fontWeight:600}}>Gesamt</span>
          <span style={{fontWeight:700,color:C.accent}}>{entries.length}</span>
        </div>
      </Section>

      <div style={{...ST.card,borderColor:`${C.danger}20`,background:'#180A08',marginTop:4}}>
        <div style={{fontSize:12,fontWeight:600,color:C.danger,marginBottom:3}}>Daten löschen</div>
        <div style={{fontSize:11,color:C.muted,marginBottom:10,lineHeight:1.5}}>Einträge, Einstellungen und Rezepte auf diesem Gerät entfernen. Vorher ein Backup herunterladen.</div>
        <button style={ST.outbtn(C.danger)} onClick={deleteAll}>Alle Daten löschen</button>
      </div>
      <button style={{...ST.outbtn(C.accent),marginTop:12}} onClick={()=>setShowLegal(true)}>Impressum und Datenschutz</button>
    </>;
  }

  // ── Insights ────────────────────────────────────────────────────────────────
  function InsightsTab() {
    const [selected, setSelected] = useState(null); // { corr } für Scatter-Popup
    const [filterTarget, setFilterTarget] = useState('all');

    // ── Alle Berechnungen memoized ──────────────────────────────────────────
    const matrix = useMemo(() => buildDailyMatrix(entries, settings.ruhetage), [entries, settings.ruhetage]);

    const allCorrelations = useMemo(() => computeAllCorrelations(matrix), [matrix]);

    const filteredCorr = useMemo(() =>
      filterTarget === 'all'
        ? allCorrelations
        : allCorrelations.filter(c => c.target === filterTarget),
      [allCorrelations, filterTarget]
    );

    // ── Tage mit Stimmungseintrag ───────────────────────────────────────────
    const moodCount = useMemo(() =>
      new Set(entries.filter(e=>e.type==='stimmung').map(e=>e.date)).size, [entries]);

    // ── Minimum-Daten-Prüfung ───────────────────────────────────────────────
    if (moodCount < CORR_MIN_DAYS) {
      return (<>
        <Wochenbericht matrix={matrix} heute={today} streak={streakData.count}/>
        <div style={{...ST.card,textAlign:'center',padding:'32px 20px'}}>
          <div style={{fontSize:32,marginBottom:12}}>📊</div>
          <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:17,marginBottom:8,color:C.text}}>
            Noch zu wenig Daten
          </div>
          <div style={{fontSize:12,color:C.muted,lineHeight:1.8,marginBottom:16}}>
            Für aussagekräftige Korrelationen werden mindestens <strong style={{color:C.accent}}>14 Tage mit Stimmungseintrag</strong> benötigt.<br/>
            Aktuell: <strong style={{color:C.accent}}>{moodCount}</strong> Tage
          </div>
          <div style={{fontSize:11,color:C.hint,lineHeight:1.6,padding:'10px 14px',
            background:C.cardAlt,borderRadius:8,border:`1px solid ${C.border}`}}>
            Tipp: Trage täglich Stimmung, Schlaf, Sport und Schritte ein, Essen und Trinken helfen zusätzlich. Nach zwei Wochen prüft die App, ob es sichere Muster gibt.
          </div>
        </div>
      </>);
    }

    const topInsights = filteredCorr.slice(0, 8);
    const hasStrong = topInsights.some(c=>Math.abs(c.r)>=0.4);

    return <>
      <Wochenbericht matrix={matrix} heute={today} streak={streakData.count}/>
      {/* ── Header ── */}
      <div style={{marginBottom:16}}>
        <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:18,fontWeight:400,marginBottom:4}}>
          Deine Insights
        </div>
        <div style={{fontSize:11,color:C.muted,lineHeight:1.6}}>
          Schlaf, Sport, Schritte, Essen und Trinken im Vergleich mit Stimmung, Energie und Stress. Basis: <strong style={{color:C.accent}}>{anzTage(moodCount)}</strong> mit Stimmungseintrag. Trägst du vor 14 Uhr ein, zählen Sport und Schritte vom Vortag.
        </div>
      </div>

      {/* ── Ziel-Filter ── */}
      <div style={{display:'flex',gap:6,marginBottom:14,flexWrap:'wrap'}}>
        {[['all','Alle'],['mood','Stimmung'],['energy','Energie'],['stress','Stress']].map(([v,l])=>(
          <button key={v} onClick={()=>setFilterTarget(v)}
            style={{padding:'5px 12px',borderRadius:6,fontSize:11,cursor:'pointer',fontFamily:'inherit',
              border:`1px solid ${filterTarget===v?C.accent:C.border}`,
              background:filterTarget===v?`${C.accent}18`:'transparent',
              color:filterTarget===v?C.accent:C.muted,
              fontWeight:filterTarget===v?600:400}}>
            {l}
          </button>
        ))}
      </div>

      {/* ── Keine Korrelationen ── */}
      {!topInsights.length && (
        <div style={{...ST.card,textAlign:'center',padding:'24px',color:C.muted,fontSize:12}}>
          Noch kein sicheres Muster.<br/>
          Die App zeigt nur Zusammenhänge, die kaum durch Zufall entstehen. Trage weiter täglich ein.
        </div>
      )}

      {/* ── Insight-Karten ── */}
      {topInsights.map((corr,i)=>{
        const insight = generateInsightText(corr);
        if (!insight) return null;
        const tFact = CORR_FACTORS[corr.target];
        const fFact = CORR_FACTORS[corr.factor];
        const strength = rStrength(corr.r);
        const rCol = rColorScale(corr.r);
        const isPos = corr.r > 0;

        return (
          <div key={i} style={{...ST.card,marginBottom:10,padding:'14px 16px',
            border:`1px solid ${rCol}30`,cursor:'pointer'}}
            onClick={()=>setSelected(selected?.factor===corr.factor&&selected?.target===corr.target?null:corr)}>

            {/* Insight-Header */}
            <div style={{display:'flex',alignItems:'flex-start',gap:10,marginBottom:10}}>
              {/* Strength-Indikator */}
              <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:3,flexShrink:0,paddingTop:2}}>
                {[...Array(3)].map((_,j)=>(
                  <div key={j} style={{width:3,height:3+j*2,borderRadius:1.5,
                    background: j < (strength==='stark'?3:strength==='mittel'?2:1) ? rCol : C.faint}}/>
                ))}
              </div>

              <div style={{flex:1,minWidth:0}}>
                <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:4,flexWrap:'wrap'}}>
                  <span style={{fontSize:12,fontWeight:600,color:C.text}}>{insight.headline}</span>
                  <span style={{fontSize:10,padding:'1px 7px',borderRadius:10,
                    background:`${rCol}20`,color:rCol,fontWeight:600,fontFamily:'monospace',flexShrink:0}}>
                    r = {corr.r > 0 ? '+' : ''}{corr.r.toFixed(2)}
                  </span>
                </div>
                <div style={{fontSize:11,color:C.muted,lineHeight:1.65}}>{insight.body}</div>
              </div>

              {/* Chevron */}
              <div style={{flexShrink:0,color:C.hint,fontSize:14,paddingTop:2,
                transform:selected?.factor===corr.factor&&selected?.target===corr.target?'rotate(90deg)':'rotate(0deg)',
                transition:'transform 0.2s'}}>›</div>
            </div>

            {/* Badges */}
            <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
              <span style={{fontSize:9,padding:'2px 7px',borderRadius:8,
                background:`${tFact.color}18`,color:tFact.color,letterSpacing:0.4,textTransform:'uppercase'}}>
                {tFact.label}
              </span>
              <span style={{fontSize:9,padding:'2px 7px',borderRadius:8,
                background:`${fFact.color}18`,color:fFact.color,letterSpacing:0.4,textTransform:'uppercase'}}>
                {fFact.label}
              </span>
              <span style={{fontSize:9,padding:'2px 7px',borderRadius:8,
                background:C.cardAlt,color:C.hint,letterSpacing:0.4}}>
                n={corr.n} Tage · {strength}
              </span>
            </div>

            {/* ── Scatter-Plot (bei Klick aufklappen) ── */}
            {selected?.factor===corr.factor&&selected?.target===corr.target && (
              <div style={{marginTop:16,borderTop:`1px solid ${C.border}`,paddingTop:14}}>
                {/* Split-Vergleich: untere vs. obere Hälfte */}
                <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:14}}>
                  {[
                    {label:`Wenig ${fFact.label}`, side:'low'},
                    {label:`Viel ${fFact.label}`,  side:'high'}
                  ].map(({label,side})=>{
                    const half = splitByFactor(corr.pairs)[side];
                    const halfAvg = +(half.reduce((s,p)=>s+p.y,0)/half.length).toFixed(1);
                    const pct = Math.round((halfAvg/10)*100);
                    const good = corr.target==='stress' ? !isPos : isPos;
                    const col2 = (side==='high') === good ? C.success : C.danger;
                    return (
                      <div key={side} style={{...ST.card,padding:'10px 12px',border:`1px solid ${col2}30`,background:`${col2}08`}}>
                        <div style={{fontSize:9,color:C.muted,letterSpacing:0.5,textTransform:'uppercase',marginBottom:6}}>{label}</div>
                        <div style={{fontSize:20,fontWeight:700,color:col2,lineHeight:1}}>{halfAvg}</div>
                        <div style={{fontSize:9,color:C.hint,marginTop:2}}>{tFact.label}/10</div>
                        {/* Mini-Fortschrittsbalken */}
                        <div style={{marginTop:8,height:3,borderRadius:2,background:C.faint}}>
                          <div style={{width:`${pct}%`,height:'100%',borderRadius:2,background:col2,transition:'width 0.4s'}}/>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Scatter Chart */}
                <ScatterChart
                  pairs={corr.factor==='water'&&IMP ? corr.pairs.map(p=>({...p,x:vAnz(p.x)})) : corr.pairs}
                  targetLabel={tFact.label}
                  factorLabel={fFact.label}
                  factorUnit={fFact.unit}
                  r={corr.r}
                />
                <div style={{fontSize:10,color:C.hint,textAlign:'center',marginTop:6,lineHeight:1.5}}>
                  Jeder Punkt = 1 Tag · gestrichelte Linie = Regressionsgerade<br/>
                  Pearson r = {corr.r>0?'+':''}{corr.r.toFixed(3)} · {corr.n} Datenpunkte
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* ── Korrelationsmatrix ── */}
      {allCorrelations.length > 0 && (
        <>
          <div style={{...ST.secttl,marginTop:8}}>Korrelations­matrix</div>
          <div style={{...ST.card,padding:'14px 12px'}}>
            <div style={{fontSize:11,color:C.muted,marginBottom:12,lineHeight:1.6}}>
              Nur sichere Muster. „–“ heißt: noch keines gefunden. Farbe zeigt Richtung und Stärke.
            </div>
            <CorrelationMatrix correlations={allCorrelations}/>
            {/* Legende */}
            <div style={{display:'flex',gap:8,marginTop:12,flexWrap:'wrap',justifyContent:'center'}}>
              {[['#7A9A7A','Positiv stark'],['#9AB890','Positiv mittel'],['#C8B0A8','Negativ schwach'],['#C8907A','Negativ mittel'],['#B87060','Negativ stark']].map(([c,l])=>(
                <div key={l} style={{display:'flex',alignItems:'center',gap:4,fontSize:9,color:C.muted}}>
                  <div style={{width:10,height:10,borderRadius:2,background:c+'40',border:`1px solid ${c}80`}}/>
                  {l}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* ── Erklärungsbox ── */}
      <div style={{...ST.card,marginTop:4,background:C.cardAlt,border:`1px solid ${C.border}`}}>
        <div style={{fontSize:10,color:C.muted,letterSpacing:0.8,textTransform:'uppercase',marginBottom:8}}>Wie wird das berechnet?</div>
        <div style={{fontSize:11,color:C.muted,lineHeight:1.8}}>
          Die App vergleicht Tage, an denen beide Werte vorhanden sind (Korrelation r, von −1 bis +1). Ein Muster erscheint erst ab 14 gemeinsamen Tagen und nur, wenn es kaum durch Zufall entsteht. Je weniger Tage, desto deutlicher muss es sein.
        </div>
        <div style={{marginTop:10,fontSize:10,color:C.hint,lineHeight:1.6,padding:'8px 10px',
          background:`${C.danger}0A`,borderRadius:6,border:`1px solid ${C.danger}20`}}>
          ⚠️ Korrelation ≠ Kausalität. Diese Zusammenhänge sind statistisch — keine medizinische Diagnose.
        </div>
      </div>
    </>;
  }

  // ── Nav ────────────────────────────────────────────────────────────────────
  const DashboardView = useStable(Dashboard);
  const EingabeView = useStable(Eingabe);
  const TagebuchView = useStable(Tagebuch);
  const VerlaufView = useStable(Verlauf);
  const InsightsTabView = useStable(InsightsTab);
  const ExportTabView = useStable(ExportTab);

  const NAV=[{id:'dashboard',l:'Heute'},{id:'eingabe',l:'Eingabe'},{id:'tagebuch',l:'Journal'},{id:'verlauf',l:'Verlauf'},{id:'insights',l:'Insights'},{id:'export',l:'Daten'}];
  const bot='env(safe-area-inset-bottom,0px)', top='env(safe-area-inset-top,0px)';

  return (
    <div style={{background:C.bg,height:'100svh',display:'flex',flexDirection:'column',overflow:'hidden',color:C.text}}>
      <header style={{flexShrink:0,padding:`calc(16px + ${top}) 20px 12px`,borderBottom:`1px solid ${C.border}`}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <div style={{fontFamily:"'DM Serif Display',Georgia,serif",fontSize:22,fontWeight:400,letterSpacing:0.3}}>
            Voh<span style={{color:C.accent}}>la</span>
          </div>
          <button onClick={()=>setShowProfile(true)}
            style={{width:34,height:34,borderRadius:'50%',border:`1.5px solid ${C.border}`,
              background:C.cardAlt,display:'flex',alignItems:'center',justifyContent:'center',
              cursor:'pointer',flexShrink:0}}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
            </svg>
          </button>
        </div>
        <div style={{fontSize:10,color:C.hint,marginTop:3,letterSpacing:0.4,display:'flex',justifyContent:'space-between'}}>
          <span>{`${anzEintraege(entries.length)} · lokal`}</span>
          <span>v9.32</span>
        </div>
      </header>

      {storageProblem&&(
        <div role="alert" style={{flexShrink:0,padding:'10px 20px',background:`${C.danger}22`,color:C.text,fontSize:12,lineHeight:1.6}}>
          {storageProblem==='speichern'
            ? 'Speichern fehlgeschlagen. Neue Änderungen sind nach dem Schließen weg. Lade jetzt ein Backup herunter: Daten → Export.'
            : storageProblem==='teilweise'
            ? 'Einige gespeicherte Einträge waren beschädigt und werden nicht angezeigt. Eine Kopie wurde aufbewahrt.'
            : 'Gespeicherte Daten waren nicht lesbar. Eine Kopie wurde aufbewahrt. Spiele dein letztes Backup ein.'}
        </div>
      )}
      {importInfo&&storageProblem!=='speichern'&&(
        <div role="status" style={{flexShrink:0,padding:'10px 20px',background:`${C.success}22`,color:C.text,fontSize:12,lineHeight:1.6}}>
          {importInfo}
        </div>
      )}

      <main style={{flex:1,overflowY:'auto',WebkitOverflowScrolling:'touch',padding:'20px 20px 24px',overscrollBehavior:'contain'}}>
        {tab==='dashboard' && <DashboardView/>}
        {tab==='eingabe' && <EingabeView/>}
        {tab==='tagebuch' && <TagebuchView/>}
        {tab==='verlauf' && <VerlaufView/>}
        {tab==='insights' && <InsightsTabView/>}
        {tab==='export' && <ExportTabView/>}
      </main>

      {editing && (
        <div style={{position:'fixed',inset:0,zIndex:300,display:'flex',flexDirection:'column',justifyContent:'flex-end'}}>
          <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.6)'}} onClick={()=>setEditing(null)}/>
          <div style={{position:'relative',background:C.card,borderRadius:'18px 18px 0 0',padding:'24px 24px 40px',maxHeight:'85svh',overflowY:'auto',border:`1px solid ${C.border}`,borderBottom:'none'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:20}}>
              <div>
                <div style={{fontSize:10,color:C.muted,letterSpacing:1,textTransform:'uppercase',marginBottom:4}}>Eintrag bearbeiten</div>
                <div style={{fontSize:16,fontWeight:600,color:METRICS[editing.type].color}}>{METRICS[editing.type].label}</div>
                <div style={{fontSize:11,color:C.hint,marginTop:2}}>{datumText(editing.date)}</div>
              </div>
              <button onClick={()=>setEditing(null)} style={{background:'none',border:'none',color:C.muted,fontSize:22,lineHeight:1,padding:4}}>×</button>
            </div>
            {editing.type==='gewicht'    && <GewichtForm    add={add} settings={settings} initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
            {editing.type==='sport'      && <SportForm      add={add}                     initialData={editing.data} lastWeight={lastWeight} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
            {editing.type==='stimmung'   && <StimmungForm   add={add}                     initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
            {editing.type==='ernaehrung' && <ErrorBoundary><ErnaehrungForm add={add} entries={entries}                    initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/></ErrorBoundary>}
            {editing.type==='schlaf'     && <SchlafForm     add={add}                     initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
            {editing.type==='schritte'   && <SchrittForm    add={add}                     initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/> }
            {editing.type==='herz'        && <HerzForm       add={add}                     initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
            {editing.type==='blutdruck'   && <BlutdruckForm  add={add}                     initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
            {editing.type==='koerpermass' && <KoerpermassForm add={add}                    initialData={editing.data} onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/> }
            {editing.type==='zyklus'      && <ZyklusForm add={add} entries={entries}        initialData={editing}      onSave={d=>updateEntry(editing.id,d)} onClose={()=>setEditing(null)}/>}
          </div>
        </div>
      )}

      {/* ── Journal: Neueintrag Modal ── */}
      {journalAdd && (
        <div style={{position:'fixed',inset:0,zIndex:300,display:'flex',flexDirection:'column',justifyContent:'flex-end'}}>
          <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.6)'}} onClick={()=>setJournalAdd(null)}/>
          <div style={{position:'relative',background:C.card,borderRadius:'18px 18px 0 0',
            padding:'24px 24px 40px',maxHeight:'90svh',overflowY:'auto',
            border:`1px solid ${C.border}`,borderBottom:'none'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:20}}>
              <div>
                <div style={{fontSize:10,color:C.muted,letterSpacing:1,textTransform:'uppercase',marginBottom:4}}>
                  Eintrag hinzufügen
                </div>
                <div style={{fontSize:16,fontWeight:600,color:METRICS[journalAdd.type].color}}>
                  {METRICS[journalAdd.type].label}
                </div>
              </div>
              <button onClick={()=>setJournalAdd(null)}
                style={{background:'none',border:'none',color:C.muted,fontSize:22,lineHeight:1,padding:4}}>×</button>
            </div>
            <NewDateContext.Provider value={journalAdd.date}>
            {journalAdd.type==='gewicht'    && <GewichtForm    add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} settings={settings} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='sport'      && <SportForm      add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} lastWeight={lastWeight} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='stimmung'   && <StimmungForm   add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='ernaehrung' && <ErrorBoundary><ErnaehrungForm add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} entries={entries} onSave={null} onClose={()=>setJournalAdd(null)}/></ErrorBoundary>}
            {journalAdd.type==='schlaf'     && <SchlafForm     add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='schritte'   && <SchrittForm    add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='herz'       && <HerzForm       add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='blutdruck'  && <BlutdruckForm  add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='koerpermass'&& <KoerpermassForm add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            {journalAdd.type==='zyklus'     && <ZyklusForm add={(t,d,date)=>{add(t,d,date||journalAdd.date);setJournalAdd(null);}} entries={entries} onSave={null} onClose={()=>setJournalAdd(null)}/>}
            </NewDateContext.Provider>
          </div>
        </div>
      )}

      {!settings.onboardingDone && (entries.length===0 || onboarding) && (
        <Einstieg entries={entries} today={today} add={add} lastWeight={lastWeight} top={top} bot={bot} onRuhetag={ruhetag}
          onStart={()=>setOnboarding(true)}
          onDone={(ziel)=>{ setOnboarding(false); setSettings(s=>({...s,onboardingDone:true})); if(ziel) setTab(ziel); }}/>
      )}

      {/* ── Profil-Panel (Fullscreen Overlay) ── */}
      {showProfile && (
        <ProfilePanel
          settings={settings}
          setSettings={setSettings}
          onClose={()=>setShowProfile(false)}
          top={top}
          entries={entries}
        />
      )}

      {/* ── Save-Toast (Eintrag gespeichert) ── */}
      {saveToast && (
        <div style={{
          position:'fixed', bottom:`calc(${bot} + 56px)`, left:'50%', transform:'translateX(-50%)',
          zIndex:501, display:'flex', alignItems:'center', gap:10,
          background:C.card, border:`1px solid ${saveToast.color}40`,
          borderRadius:10, padding:'10px 16px',
          boxShadow:'0 4px 20px rgba(0,0,0,0.5)',
          maxWidth:'calc(min(440px, 100vw) - 32px)', width:'max-content',
          animation:'fadeInUp .2s ease',
        }}>
          <span style={{width:8,height:8,borderRadius:'50%',background:saveToast.color,flexShrink:0}}/>
          <span style={{fontSize:13,color:C.text}}>
            <span style={{color:saveToast.color,fontWeight:600}}>{saveToast.label}</span>
            {' '}gespeichert
          </span>
        </div>
      )}

      {/* ── Undo-Toast (Eintrag gelöscht) ── */}
      {undoEntry && (
        <div style={{
          position:'fixed', bottom:`calc(${bot} + 56px)`, left:'50%', transform:'translateX(-50%)',
          zIndex:500, display:'flex', alignItems:'center', gap:12,
          background:C.cardAlt, border:`1px solid ${C.border}`,
          borderRadius:10, padding:'10px 16px',
          boxShadow:'0 4px 20px rgba(0,0,0,0.5)',
          maxWidth:'calc(min(440px, 100vw) - 32px)', width:'max-content',
        }}>
          <span style={{fontSize:13,color:C.text,flex:1}}>
            <span style={{color:METRICS[undoEntry.entry.type]?.color}}>{METRICS[undoEntry.entry.type]?.label}</span>
            {' '}gelöscht
          </span>
          <button onClick={undoDelete}
            style={{fontSize:13,fontWeight:600,color:C.accent,background:'none',
              border:`1px solid ${C.accent}50`,borderRadius:7,padding:'5px 14px',
              cursor:'pointer',flexShrink:0,fontFamily:'inherit'}}>
            Rückgängig
          </button>
        </div>
      )}

      <nav style={{flexShrink:0,background:C.bg,borderTop:`1px solid ${C.border}`,display:'flex',
        padding:`8px 0 ${bot}`}}>
        {NAV.map(n=>(
          <button key={n.id} onClick={()=>setTab(n.id)}
            style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',gap:4,
              background:'none',border:'none',padding:'4px 0',minHeight:44,cursor:'pointer',
              WebkitTapHighlightColor:'transparent'}}>
            <div style={{width:4,height:4,borderRadius:'50%',
              background:tab===n.id?C.accent:'transparent',transition:'background 0.2s'}}/>
            <span style={{fontSize:10,letterSpacing:0.7,textTransform:'uppercase',
              color:tab===n.id?C.accent:C.muted,
              fontWeight:tab===n.id?600:400,fontFamily:'inherit',lineHeight:1.2}}>
              {n.l}
            </span>
          </button>
        ))}
      </nav>
      {showLegal&&<RechtlichesPanel onClose={()=>setShowLegal(false)}/>}
      {druck>0 && tab==='export' && <DruckBericht entries={entries}/>}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App/>);
