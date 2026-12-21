// midi.js — Pure Standard MIDI File (.MID) byte builder with ties & GM timbres
window.TabApp = window.TabApp || {};

window.TabApp.midi = (() => {
  const { getStepSeconds, TIMBRES } = window.TabApp.theory;

  function toVarLen(val) {
    let bytes = [val & 0x7f];
    while ((val >>= 7) > 0) bytes.unshift((val & 0x7f) | 0x80);
    return bytes;
  }

  function buildMidiBytes(state) {
    const ticksPerQuarter = 480;
    const ticksPerStep = Math.round(ticksPerQuarter * (4 / state.meter.denom));
    const stepSec = getStepSeconds(state.bpm, state.meter.beatUnit, state.meter.denom);
    const usPerQuarter = Math.round((stepSec * (state.meter.denom / 4)) * 1000000);
    const timbreCfg = TIMBRES[state.timbre] || TIMBRES.nylon;

    const trackEvents = [];

    // Tempo Meta Event (FF 51)
    trackEvents.push(
      0x00, 0xff, 0x51, 0x03,
      (usPerQuarter >> 16) & 0xff,
      (usPerQuarter >> 8) & 0xff,
      usPerQuarter & 0xff
    );

    // Time Signature Meta Event (FF 58)
    const denomPow = Math.round(Math.log2(state.meter.denom));
    trackEvents.push(0x00, 0xff, 0x58, 0x04, state.meter.totalSteps, denomPow, 24, 8);

    // General MIDI Program Change (C0)
    trackEvents.push(0x00, 0xc0, timbreCfg.gmProgram);

    // Collect absolute-tick Note On / Note Off events so tied notes sustain properly
    const scheduled = [];
    state.steps.forEach((stepStrings, stepIdx) => {
      const startTick = stepIdx * ticksPerStep;
      stepStrings.forEach((val, s) => {
        if (typeof val === "number" && state.tuning[s]) {
          // Count consecutive "~" ties on this string
          let spanSteps = 1;
          while (
            stepIdx + spanSteps < state.steps.length &&
            state.steps[stepIdx + spanSteps][s] === "~"
          ) {
            spanSteps++;
          }
          const midi = state.tuning[s].midi + val;
          const endTick = startTick + spanSteps * ticksPerStep;
          scheduled.push({ tick: startTick, type: 0x90, midi, vel: 96 });
          scheduled.push({ tick: endTick, type: 0x80, midi, vel: 0 });
        }
      });
    });

    // Sort chronologically (Note Offs before Note Ons at identical ticks)
    scheduled.sort((a, b) => a.tick - b.tick || a.type - b.type);

    let lastTick = 0;
    scheduled.forEach(ev => {
      const delta = ev.tick - lastTick;
      trackEvents.push(...toVarLen(delta), ev.type, ev.midi, ev.vel);
      lastTick = ev.tick;
    });

    trackEvents.push(0x00, 0xff, 0x2f, 0x00);

    const header = [
      0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
      0x00, 0x00, 0x00, 0x01,
      (ticksPerQuarter >> 8) & 0xff, ticksPerQuarter & 0xff
    ];

    const len = trackEvents.length;
    const trackHeader = [
      0x4d, 0x54, 0x72, 0x6b,
      (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff
    ];

    return new Uint8Array([...header, ...trackHeader, ...trackEvents]);
  }

  return { buildMidiBytes };
})();
