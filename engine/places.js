// Place table: GEDCOM PLAC -> canonical town and coordinates. Street addresses are dropped.
// `places.json` maps a town name to {coords: [lat, lon], country: {lang: name}, aliases: [...]}.
// A place that is neither mapped nor ignored is left off the map and collected in `missing`.
// Port of familychronicle/places.py; the constructor takes the parsed JSON, not a path.
(function (g) {
  'use strict';

  // Python str.casefold() where it differs from toLowerCase(): sharp s, final sigma, ligatures, long s
  const FOLD = { 'ß': 'ss', 'ẞ': 'ss', 'ς': 'σ', 'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st', 'ſ': 's', 'ŉ': 'ʼn' };
  const casefold = (s) => s.toLowerCase().replace(/[ßẞςﬀ-ﬆſŉ]/g, (c) => FOLD[c] || c);
  const key = (s) => casefold(s.replace(/\s+/g, ' ').trim());

  // Python's \b with Unicode word characters (JS \b only knows ASCII)
  const W = '[\\p{L}\\p{N}_]';
  // Czech "č. p." / "čp." / "č." and English "No." followed by a house number
  const HOUSE_NUMBER = new RegExp(`(?<!${W})(?:č\\.?\\s*p\\.|čp\\.?|č\\.?|no\\.?)\\s*\\d+\\S*`, 'giu');
  const STREET = new RegExp(`(?<!${W})ul\\.\\s.*$`, 'iu');
  // "12 High Street", "No 5 Main St": a street, not a town (tested before the number is removed)
  const STREET_ADDRESS = /^(?:(?:no\.?|čp\.?|č\.?\s*p\.)\s*)?\d+[\p{L}\p{N}_]*\s+\S/iu;

  function cleanSegment(segment) {
    let s = segment.split('(?)').join(' ');      // uncertain reading of a house number
    s = s.replace(HOUSE_NUMBER, '');
    s = s.replace(STREET, '');                     // Czech "ul." (street)
    s = s.replace(/\s+\d+\S*$/u, '');              // trailing house number
    return s.trim();
  }

  // The town part of a place: no house numbers, streets or later segments.
  function toTown(place) {
    const raw = place.split(',').map((x) => x.trim());
    for (let i = 0; i < raw.length; i++) {
      if (STREET_ADDRESS.test(raw[i]) && i + 1 < raw.length) continue;   // leading street address: the town follows
      return cleanSegment(raw[i]);
    }
    return cleanSegment(raw[raw.length - 1]);
  }

  class Places {
    constructor(data, ignore = []) {
      this.data = data;
      this._index = new Map();
      for (const [name, entry] of Object.entries(data)) {
        this._index.set(key(name), name);
        for (const alias of entry.aliases || []) this._index.set(key(alias), name);
      }
      this._ignore = new Set([...ignore].map(key));
      this.missing = new Set();
    }

    // Canonical town for a PLAC value, or null when it is not in the table.
    town(place) {
      if (!place) return null;
      const k = key(place);
      if (this._index.has(k)) return this._index.get(k);
      const t = toTown(place);
      if (t && this._index.has(key(t))) return this._index.get(key(t));
      // "Hlavní 12, Brno": a street first, then the town -> the first segment in the table
      for (const seg of place.split(',')) {
        const hit = this._index.get(key(cleanSegment(seg)));
        if (hit) return hit;
      }
      return null;
    }

    coords(town) {
      const entry = Object.prototype.hasOwnProperty.call(this.data, town) ? this.data[town] : null;
      if (!entry) return null;
      const [lat, lon] = entry.coords;
      return [lat, lon];
    }

    isIgnored(place) {
      return this._ignore.has(key(place)) || this._ignore.has(key(toTown(place)));
    }

    // Unmapped, non-ignored places (town only, no address), without duplicates.
    unknown(places) {
      const out = [];
      for (const p of places) {
        if (!p || this.town(p) || this.isIgnored(p)) continue;
        const t = toTown(p) || p.split(',')[0].trim();
        if (!out.includes(t)) out.push(t);
      }
      return out;
    }
  }

  const api = { Places, toTown, key, cleanSegment };
  if (typeof module !== 'undefined') module.exports = api;
  else (g.FCEngine = g.FCEngine || {}).places = api;
})(typeof window !== 'undefined' ? window : globalThis);
