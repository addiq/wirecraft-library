#!/usr/bin/env node
/**
 * WireCraft – budowa biblioteki online z bibliotek KiCad (0.20.0).
 *
 * Wejście: katalogi źródłowe kicad-symbols i kicad-footprints (repozytoria KiCad z GitLaba).
 * Wyjście (katalog OUT):
 *   index/libraries.json   – lista bibliotek, data budowy, wersje źródeł (mały; aplikacja sprawdza go przy otwarciu)
 *   index/symbols.json     – { libs, footprints, rows: [lib#, nazwa, opis, słowa kluczowe, oznaczenie, footprint#, piny, części, baza] }
 *   index/footprints.json  – { libs, rows: [lib#, nazwa, tagi, pady] } (opis jest w samym pliku footprintu)
 *   symbols/<Lib>.kicad_symdir/<Nazwa>.kicad_sym   – pliki KiCad bez zmian (jeden symbol na plik)
 *   footprints/<Lib>.pretty/<Nazwa>.kicad_mod      – pliki KiCad bez zmian
 *   LICENSE-KiCad-libraries.md                     – licencja bibliotek KiCad (CC-BY-SA 4.0 z wyjątkiem)
 * Bez zależności – tylko Node.js ≥ 18.
 *
 * Użycie: node build.mjs --symbols <kicad-symbols> --footprints <kicad-footprints> --out <katalog> [--ref 9.0]
 */
import fs from 'node:fs';
import path from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []));
const SYM = args.symbols;
const FPD = args.footprints;
const OUT = args.out ?? 'dist';
if (!SYM || !FPD) {
  console.error('Użycie: node build.mjs --symbols <kicad-symbols> --footprints <kicad-footprints> --out <katalog> [--ref 9.0]');
  process.exit(2);
}

// ---- minimalny parser S-wyrażeń KiCad -------------------------------------------------------------
function parse(text) {
  const stack = [[]];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '(') {
      const l = [];
      stack.at(-1).push(l);
      stack.push(l);
      i++;
    } else if (c === ')') {
      stack.pop();
      i++;
    } else if (c === '"') {
      let j = i + 1;
      let s = '';
      while (j < n && text[j] !== '"') {
        if (text[j] === '\\' && j + 1 < n) {
          s += text[j + 1];
          j += 2;
        } else s += text[j++];
      }
      stack.at(-1).push(s);
      i = j + 1;
    } else if (c === ' ' || c === '\n' || c === '\r' || c === '\t') i++;
    else {
      let j = i;
      while (j < n && !' \n\r\t()"'.includes(text[j])) j++;
      stack.at(-1).push(text.slice(i, j));
      i = j;
    }
  }
  return stack[0];
}
const lists = (l, head) => l.filter((e) => Array.isArray(e) && e[0] === head);
const prop = (sym, name) => lists(sym, 'property').find((p) => p[1] === name)?.[2] ?? '';
const clip = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const libTable = (file) => {
  const m = new Map();
  if (!fs.existsSync(file)) return m;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const nm = /\(name "([^"]*)"\)/.exec(line);
    if (nm) m.set(nm[1], /\(descr "([^"]*)"\)/.exec(line)?.[1] ?? '');
  }
  return m;
};

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'index'), { recursive: true });

/**
 * Biblioteka w jednym pliku `.kicad_sym` (KiCad ≤ 9) – podział na pliki jednego symbolu jak w `.kicad_symdir`
 * (KiCad 10): fragmenty tekstu każdego symbolu najwyższego poziomu, bez przepisywania treści.
 */
function splitSymbolLib(text) {
  const out = [];
  const version = /\(version\s+(\d+)\)/.exec(text)?.[1] ?? '20211014';
  let depth = 0;
  let start = -1;
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '(') {
      depth++;
      if (depth === 2 && text.startsWith('(symbol ', i)) start = i;
    } else if (c === ')') {
      if (depth === 2 && start >= 0) {
        const body = text.slice(start, i + 1);
        const name = /^\(symbol\s+"((?:[^"\\]|\\.)*)"/.exec(body)?.[1];
        if (name) out.push({ name, text: `(kicad_symbol_lib\n\t(version ${version})\n\t(generator "wirecraft_split")\n\t${body}\n)\n` });
        start = -1;
      }
      depth--;
    }
  }
  return out;
}
const safeName = (n) => n.replace(/[\\/:*?"<>|]/g, '_');

// ---- symbole -----------------------------------------------------------------------------------------
// KiCad 9: pliki `<Lib>.kicad_sym` dzielone na katalog symboli (tymczasowo, obok wyjścia)
const SPLIT = path.join(OUT, '..', `${path.basename(OUT)}-split`);
fs.rmSync(SPLIT, { recursive: true, force: true });
for (const f of fs.readdirSync(SYM).filter((x) => x.endsWith('.kicad_sym'))) {
  const lib = f.slice(0, -'.kicad_sym'.length);
  if (fs.existsSync(path.join(SYM, `${lib}.kicad_symdir`))) continue;
  const dir = path.join(SPLIT, `${lib}.kicad_symdir`);
  fs.mkdirSync(dir, { recursive: true });
  for (const sym of splitSymbolLib(fs.readFileSync(path.join(SYM, f), 'utf8'))) fs.writeFileSync(path.join(dir, `${safeName(sym.name)}.kicad_sym`), sym.text);
}
const symDirs = [
  ...fs.readdirSync(SYM).filter((d) => d.endsWith('.kicad_symdir')).map((d) => [SYM, d]),
  ...(fs.existsSync(SPLIT) ? fs.readdirSync(SPLIT).map((d) => [SPLIT, d]) : []),
].sort((a, b) => a[1].localeCompare(b[1]));
const symDescr = libTable(path.join(SYM, 'sym-lib-table'));
const symbols = [];
const symLibs = [];
let symBytes = 0;
for (const [root0, dir] of symDirs) {
  const lib = dir.slice(0, -'.kicad_symdir'.length);
  const files = fs.readdirSync(path.join(root0, dir)).filter((f) => f.endsWith('.kicad_sym'));
  const parsed = new Map();
  for (const f of files) {
    const text = fs.readFileSync(path.join(root0, dir, f), 'utf8');
    symBytes += text.length;
    const root = parse(text).find((e) => Array.isArray(e) && e[0] === 'kicad_symbol_lib');
    for (const s of lists(root ?? [], 'symbol')) parsed.set(s[1], { s, file: f });
  }
  const pinsOf = (name, depth = 0) => {
    const e = parsed.get(name);
    if (!e || depth > 5) return { pins: 0, parts: 1 };
    const base = lists(e.s, 'extends')[0]?.[1];
    if (base) return pinsOf(base, depth + 1);
    const units = new Set();
    let pins = 0;
    for (const sub of lists(e.s, 'symbol')) {
      const unit = Number(/_(\d+)_\d+$/.exec(sub[1])?.[1] ?? 0);
      const pinCount = lists(sub, 'pin').length;
      pins += pinCount;
      if (unit > 0 && pinCount) units.add(unit);
    }
    return { pins, parts: Math.max(1, units.size) };
  };
  let count = 0;
  for (const [name, { s, file }] of parsed) {
    if (file !== `${safeName(name)}.kicad_sym`) continue; // aplikacja pobiera symbol po nazwie pliku
    const base = lists(s, 'extends')[0]?.[1] ?? '';
    const { pins, parts } = pinsOf(name);
    symbols.push([lib, name, clip(prop(s, 'Description'), 80), clip(prop(s, 'ki_keywords'), 40), prop(s, 'Reference'), prop(s, 'Footprint'), pins, parts, base]);
    count++;
  }
  symLibs.push([lib, symDescr.get(lib) ?? '', count]);
  fs.cpSync(path.join(root0, dir), path.join(OUT, 'symbols', dir), { recursive: true });
}
fs.rmSync(SPLIT, { recursive: true, force: true });

// ---- footprinty ----------------------------------------------------------------------------------------
const fpDescr = libTable(path.join(FPD, 'fp-lib-table'));
const footprints = [];
const fpLibs = [];
let fpBytes = 0;
for (const dir of fs.readdirSync(FPD).filter((d) => d.endsWith('.pretty')).sort()) {
  const lib = dir.slice(0, -'.pretty'.length);
  let count = 0;
  for (const f of fs.readdirSync(path.join(FPD, dir)).filter((x) => x.endsWith('.kicad_mod')).sort()) {
    const text = fs.readFileSync(path.join(FPD, dir, f), 'utf8');
    fpBytes += text.length;
    const root = parse(text).find((e) => Array.isArray(e) && (e[0] === 'footprint' || e[0] === 'module'));
    if (!root) continue;
    const name = f.slice(0, -'.kicad_mod'.length);
    const pads = new Set(lists(root, 'pad').map((p) => p[1]).filter((x) => x !== '')).size;
    footprints.push([lib, name, clip(lists(root, 'tags')[0]?.[1] ?? '', 40), pads]);
    count++;
  }
  fpLibs.push([lib, fpDescr.get(lib) ?? '', count]);
  fs.mkdirSync(path.join(OUT, 'footprints', dir), { recursive: true });
  for (const f of fs.readdirSync(path.join(FPD, dir)).filter((x) => x.endsWith('.kicad_mod'))) fs.copyFileSync(path.join(FPD, dir, f), path.join(OUT, 'footprints', dir, f));
}

const generated = new Date().toISOString();
const meta = {
  format: 1,
  generated,
  source: { symbols: args.symbolsRef ?? null, footprints: args.footprintsRef ?? null, branch: args.ref ?? null },
  license: 'Biblioteki KiCad: CC-BY-SA 4.0 z wyjątkiem dla projektów – patrz LICENSE-KiCad-libraries.md',
  symbols: symLibs,
  footprints: fpLibs,
  counts: { symbols: symbols.length, footprints: footprints.length },
};
// zwarty zapis: biblioteki i odwołania do footprintów jako numery w słownikach (indeks ~3× mniejszy)
const dict = (rows, col) => {
  const list = [...new Set(rows.map((r) => r[col]))];
  const at = new Map(list.map((v, i) => [v, i]));
  for (const r of rows) r[col] = at.get(r[col]);
  return list;
};
const symLibNames = dict(symbols, 0);
const fpRefs = dict(symbols, 5);
fs.writeFileSync(path.join(OUT, 'index', 'symbols.json'), JSON.stringify({ format: 1, libs: symLibNames, footprints: fpRefs, rows: symbols }));
const fpLibNames = dict(footprints, 0);
fs.writeFileSync(path.join(OUT, 'index', 'footprints.json'), JSON.stringify({ format: 1, libs: fpLibNames, rows: footprints }));
fs.writeFileSync(path.join(OUT, 'index', 'libraries.json'), JSON.stringify(meta));
for (const lic of [path.join(SYM, 'LICENSE.md'), path.join(FPD, 'LICENSE.md')]) if (fs.existsSync(lic)) fs.copyFileSync(lic, path.join(OUT, 'LICENSE-KiCad-libraries.md'));
const kb = (f) => (fs.statSync(path.join(OUT, 'index', f)).size / 1024).toFixed(0);
console.log(`symbole: ${symbols.length} w ${symLibs.length} bibliotekach (${(symBytes / 1e6).toFixed(0)} MB), footprinty: ${footprints.length} w ${fpLibs.length} (${(fpBytes / 1e6).toFixed(0)} MB)`);
console.log(`indeks: libraries.json ${kb('libraries.json')} kB, symbols.json ${kb('symbols.json')} kB, footprints.json ${kb('footprints.json')} kB (przed kompresją)`);
