// theory.js — Pure music theory, note parsers, scale/meter calculators & auto-voicings
window.TabApp = window.TabApp || {};

window.TabApp.theory = (() => {
  const PITCH_CLASSES = {
    C: 0, "B#": 0, "C#": 1, DB: 1, D: 2, "D#": 3, EB: 3,
    E: 4, FB: 4, F: 5, "E#": 5, "F#": 6, GB: 6, G: 7,
    "G#": 8, AB: 8, A: 9, "A#": 10, BB: 10, B: 11, CB: 11
  };

  const DEFAULT_SPELLINGS = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];

  const INTERVAL_LABELS = {
    1: "b2", 2: "2", 3: "b3", 4: "3", 5: "4", 6: "b5",
    7: "5", 8: "#5", 9: "6", 10: "b7", 11: "7"
  };

  const TIMBRES = {
    nylon:     { label: "Nylon Pluck",       osc: "triangle", mult: 4.2, attack: 0.01,  sustain: false, gmProgram: 24 },
    steel:     { label: "Steel / Acoustic",  osc: "sawtooth", mult: 5.5, attack: 0.008, sustain: false, gmProgram: 25 },
    mandolin:  { label: "Mandolin / Bright", osc: "square",   mult: 6.0, attack: 0.005, sustain: false, gmProgram: 26 },
    oud:       { label: "Oud / Lute",        osc: "triangle", mult: 3.1, attack: 0.014, sustain: false, gmProgram: 105 },
    sitar:     { label: "Sitar / Tambura",   osc: "sawtooth", mult: 7.2, attack: 0.012, sustain: true,  gmProgram: 104 },
    bass:      { label: "Warm Bass",         osc: "triangle", mult: 2.2, attack: 0.015, sustain: true,  gmProgram: 32 },
    cello:     { label: "Cello (Bowed)",     osc: "sawtooth", mult: 3.2, attack: 0.055, sustain: true,  gmProgram: 42 },
    violin:    { label: "Violin / Fiddle",   osc: "sawtooth", mult: 4.8, attack: 0.06,  sustain: true,  gmProgram: 40 },
    flute:     { label: "Flute / Ney",       osc: "sine",     mult: 3.0, attack: 0.045, sustain: true,  gmProgram: 73 },
    accordion: { label: "Accordion / Reed",  osc: "square",   mult: 3.4, attack: 0.03,  sustain: true,  gmProgram: 21 },
    epiano:    { label: "Electric Piano",    osc: "sine",     mult: 4.0, attack: 0.006, sustain: false, gmProgram: 4 },
    marimba:   { label: "Marimba / Kalimba", osc: "sine",     mult: 2.5, attack: 0.004, sustain: false, gmProgram: 12 },
    pad:       { label: "Bowed / Pad",       osc: "sawtooth", mult: 2.6, attack: 0.08,  sustain: true,  gmProgram: 48 }
  };

  const INSTRUMENT_PRESETS = [
    { id: "low-g-uke", label: "Low-G Ukulele",     tuning: "A4 E4 C4 G3",       timbre: "nylon" },
    { id: "guitar",    label: "Guitar (Standard)", tuning: "E4 B3 G3 D3 A2 E2", timbre: "steel" },
    { id: "mandolin",  label: "Mandolin",          tuning: "E5 A4 D4 G3",       timbre: "mandolin" },
    { id: "bass-4",    label: "4-String Bass",     tuning: "G2 D2 A1 E1",       timbre: "bass" }
  ];

  const DEFAULT_SCALES = [
    { id: "s1", name: "A Neapolitan Maj b4", notes: "A Bb C Db E F# G#" },
    { id: "s2", name: "E Hijaz Kar",         notes: "E F G# A B C D#" },
    { id: "s3", name: "D Phrygian Dominant", notes: "D Eb F# G A Bb C" },
    { id: "s4", name: "A Natural Minor",     notes: "A B C D E F G" }
  ];

  function parseNoteToken(token) {
    const clean = String(token || "").trim();
    const match = clean.match(/^([A-Ga-g])([#b♯♭]?)(-?\d+)?$/);
    if (!match) return null;

    const letter = match[1].toUpperCase();
    const accidental = match[2].replace("♯", "#").replace("♭", "b");
    const spelling = `${letter}${accidental}`;
    const pc = PITCH_CLASSES[spelling.toUpperCase()];
    if (pc === undefined) return null;

    const octave = match[3] !== undefined ? parseInt(match[3], 10) : null;
    const midi = octave !== null ? (octave + 1) * 12 + pc : null;

    return { pc, spelling, octave, midi };
  }

  function parseTuning(tuningInput) {
    const tokens = Array.isArray(tuningInput)
      ? tuningInput
      : String(tuningInput).split(/[\s,-]+/).filter(Boolean);

    const parsed = tokens.map(parseNoteToken);
    if (parsed.length === 0 || parsed.some(n => !n || n.midi === null)) return null;

    return parsed.map(n => ({
      label: `${n.spelling}${n.octave}`,
      midi: n.midi,
      pc: n.pc
    }));
  }

  function parseScale(scaleInput, name = "Custom Scale") {
    const tokens = Array.isArray(scaleInput)
      ? scaleInput
      : String(scaleInput).split(/[\s,]+/).filter(Boolean);

    const parsed = tokens.map(parseNoteToken).filter(Boolean);
    if (parsed.length === 0) return null;

    const root = parsed[0].pc;
    const spellings = {};
    const intervalSet = new Set();
    const orderedPcs = [];

    parsed.forEach(n => {
      spellings[n.pc] = n.spelling;
      intervalSet.add((n.pc - root + 12) % 12);
      if (!orderedPcs.includes(n.pc)) orderedPcs.push(n.pc);
    });

    return {
      name,
      root,
      intervals: Array.from(intervalSet),
      orderedPcs,
      spellings,
      noteNames: parsed.map(n => n.spelling)
    };
  }

  function parseMeter(groupingInput, denom = 8, beatUnit = "quarter") {
    const groups = (Array.isArray(groupingInput)
      ? groupingInput
      : String(groupingInput).split("+").map(s => parseInt(s.trim(), 10))
    ).filter(n => Number.isInteger(n) && n > 0);

    if (groups.length === 0) return null;

    const totalSteps = groups.reduce((sum, g) => sum + g, 0);
    const groupStarts = new Set();
    let acc = 0;
    groups.forEach(g => {
      groupStarts.add(acc);
      acc += g;
    });

    return { groups, totalSteps, groupStarts, denom, beatUnit };
  }

  function getStepSeconds(bpm, beatUnit = "quarter", denom = 8) {
    const quarterSec = 60 / bpm;
    const unitFactor =
      beatUnit === "eighth" ? 0.5 :
      beatUnit === "dotted-quarter" ? 1.5 : 1.0;
    const beatDurationSec = quarterSec * unitFactor;
    const eighthsPerBeat = (denom / 8) * (unitFactor / 0.5);
    return beatDurationSec / eighthsPerBeat;
  }

  function getFretInfo(openMidi, fret, scale) {
    const midi = openMidi + fret;
    const pc = ((midi % 12) + 12) % 12;
    const rel = (pc - scale.root + 12) % 12;
    return {
      midi,
      pc,
      label: scale.spellings[pc] || DEFAULT_SPELLINGS[pc],
      inScale: scale.intervals.includes(rel),
      isRoot: rel === 0
    };
  }

  function classifyTriad(intervals) {
    const sorted = [...new Set(intervals)].sort((a, b) => a - b);
    const key = sorted.join(",");
    const exact = {
      "0,4,7": "maj",
      "0,3,7": "min",
      "0,3,6": "dim",
      "0,4,8": "aug",
      "0,4,6": "maj(b5)",
      "0,3,8": "min(#5)",
      "0,2,7": "sus2",
      "0,5,7": "sus4",
      "0,2,6": "sus2(b5)",
      "0,5,6": "sus4(b5)",
      "0,5,10": "quartal"
    };
    if (exact[key]) return exact[key];

    const parts = sorted.filter(i => i !== 0).map(i => INTERVAL_LABELS[i] || i);
    return `(${parts.join(",")})`;
  }

  function generateScaleChords(tuning, scale) {
    const pcs = scale.orderedPcs || [];
    if (pcs.length < 3 || tuning.length === 0) return [];

    return pcs.map((degreePc, degIdx) => {
      const thirdPc = pcs[(degIdx + 2) % pcs.length];
      const fifthPc = pcs[(degIdx + 4) % pcs.length];
      const targetPcs = [degreePc, thirdPc, fifthPc];
      const intervals = targetPcs.map(p => (p - degreePc + 12) % 12);
      const quality = classifyTriad(intervals);
      const rootName = scale.spellings[degreePc] || DEFAULT_SPELLINGS[degreePc];

      // Natural compact string voicing (frets 0..5) preserving idiomatic string inversions
      const frets = tuning.map(str => {
        for (let f = 0; f <= 5; f++) {
          const pc = (str.midi + f) % 12;
          if (targetPcs.includes(pc)) return f;
        }
        return null;
      });

      return {
        id: `auto_${degIdx}`,
        degree: degIdx + 1,
        name: `${degIdx + 1}:${rootName}${quality}`,
        frets,
        auto: true
      };
    });
  }

  return {
    TIMBRES,
    INSTRUMENT_PRESETS,
    DEFAULT_SCALES,
    parseNoteToken,
    parseTuning,
    parseScale,
    parseMeter,
    getStepSeconds,
    getFretInfo,
    generateScaleChords
  };
})();
