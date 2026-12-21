// audio.js — Web Audio API multi-timbre synth & tied-note lookahead transport
window.TabApp = window.TabApp || {};

window.TabApp.audio = (() => {
  const { getStepSeconds, TIMBRES } = window.TabApp.theory;

  function createAudioEngine(getState, onStepHighlight) {
    let audioCtx = null;
    let timerId = null;
    let isPlaying = false;

    function ensureContext() {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    }

    function pluck(midi, duration = 0.42, time = null, timbreKey = null) {
      ensureContext();
      const state = getState();
      const cfg = TIMBRES[timbreKey || state.timbre] || TIMBRES.nylon;
      const now = time || audioCtx.currentTime;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);

      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = cfg.osc;
      osc.frequency.setValueAtTime(freq, now);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(freq * cfg.mult, now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 1.1), now + duration);

      const peak = cfg.osc === "sawtooth" || cfg.osc === "square" ? 0.16 : 0.28;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + cfg.attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.03);
    }

    function click(isDownbeat, time) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.setValueAtTime(isDownbeat ? 1280 : 840, time);
      gain.gain.setValueAtTime(isDownbeat ? 0.11 : 0.045, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.04);
    }

    function stop() {
      isPlaying = false;
      clearInterval(timerId);
      onStepHighlight(-1, false);
    }

    function toggle() {
      if (isPlaying) {
        stop();
        return;
      }
      ensureContext();
      isPlaying = true;
      onStepHighlight(0, true);

      let current = 0;
      let nextNoteTime = audioCtx.currentTime + 0.05;

      timerId = setInterval(() => {
        const state = getState();
        while (nextNoteTime < audioCtx.currentTime + 0.1) {
          const stepSec = getStepSeconds(state.bpm, state.meter.beatUnit, state.meter.denom);
          const idx = current % state.steps.length;
          const posInBar = idx % state.meter.totalSteps;

          if (state.meter.groupStarts.has(posInBar)) {
            click(posInBar === 0, nextNoteTime);
          }

          state.steps[idx].forEach((val, s) => {
            if (typeof val === "number" && state.tuning[s]) {
              // Look ahead for "~" ties to calculate total sustained duration
              let spanSteps = 1;
              while (
                idx + spanSteps < state.steps.length &&
                state.steps[idx + spanSteps][s] === "~"
              ) {
                spanSteps++;
              }
              pluck(state.tuning[s].midi + val, stepSec * (spanSteps * 1.25 + 0.35), nextNoteTime);
            }
          });

          const uiIdx = idx;
          setTimeout(() => {
            if (isPlaying) onStepHighlight(uiIdx, true);
          }, Math.max(0, (nextNoteTime - audioCtx.currentTime) * 1000));

          nextNoteTime += stepSec;
          current++;
        }
      }, 25);
    }

    return { pluck, toggle, stop };
  }

  return { createAudioEngine };
})();
// audio.js — Web Audio API multi-timbre synth & tied-note lookahead transport
window.TabApp = window.TabApp || {};

window.TabApp.audio = (() => {
  const { getStepSeconds, TIMBRES } = window.TabApp.theory;

  function createAudioEngine(getState, onStepHighlight) {
    let audioCtx = null;
    let timerId = null;
    let isPlaying = false;

    function ensureContext() {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    }


///////////////////////////////////////////////////////////////////////////////////////

    function pluck(midi, duration = 0.42, time = null, timbreKey = null) {
      ensureContext();
      const state = getState();
      const cfg = TIMBRES[timbreKey || state.timbre] || TIMBRES.nylon;
      const now = time || audioCtx.currentTime;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);

      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const gain = audioCtx.createGain();

      osc.type = cfg.osc;
      osc.frequency.setValueAtTime(freq, now);

      const isSustained = cfg.osc === "sawtooth" || timbreKey === "pad" || state.timbre === "pad" || state.timbre === "bass";
      const peak = cfg.osc === "sawtooth" || cfg.osc === "square" ? 0.16 : 0.28;
      const sustainLevel = isSustained ? peak * 0.75 : peak * 0.35;
      const releaseStart = Math.max(now + cfg.attack + 0.02, now + duration - 0.08);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(freq * cfg.mult, now);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(80, freq * (isSustained ? 2.2 : 1.15)),
        releaseStart
      );

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + cfg.attack);
      // Hold sustain level across the tied duration before releasing
      gain.gain.linearRampToValueAtTime(sustainLevel, releaseStart);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now);
      osc.stop(now + duration + 0.03);
    }


///////////////////////////////////////////////////////////////////

    function click(isDownbeat, time) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.setValueAtTime(isDownbeat ? 1280 : 840, time);
      gain.gain.setValueAtTime(isDownbeat ? 0.11 : 0.045, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(time);
      osc.stop(time + 0.04);
    }

    function stop() {
      isPlaying = false;
      clearInterval(timerId);
      onStepHighlight(-1, false);
    }

    function toggle() {
      if (isPlaying) {
        stop();
        return;
      }
      ensureContext();
      isPlaying = true;
      onStepHighlight(0, true);

      let current = 0;
      let nextNoteTime = audioCtx.currentTime + 0.05;

      timerId = setInterval(() => {
        const state = getState();
        while (nextNoteTime < audioCtx.currentTime + 0.1) {
          const stepSec = getStepSeconds(state.bpm, state.meter.beatUnit, state.meter.denom);
          const idx = current % state.steps.length;
          const posInBar = idx % state.meter.totalSteps;

          if (state.meter.groupStarts.has(posInBar)) {
            click(posInBar === 0, nextNoteTime);
          }

          state.steps[idx].forEach((val, s) => {
            if (typeof val === "number" && state.tuning[s]) {
              // Look ahead for "~" ties to calculate total sustained duration
              let spanSteps = 1;
              while (
                idx + spanSteps < state.steps.length &&
                state.steps[idx + spanSteps][s] === "~"
              ) {
                spanSteps++;
              }
              pluck(state.tuning[s].midi + val, stepSec * (spanSteps * 1.25 + 0.35), nextNoteTime);
            }
          });

          const uiIdx = idx;
          setTimeout(() => {
            if (isPlaying) onStepHighlight(uiIdx, true);
          }, Math.max(0, (nextNoteTime - audioCtx.currentTime) * 1000));

          nextNoteTime += stepSec;
          current++;
        }
      }, 25);
    }

    return { pluck, toggle, stop };
  }

  return { createAudioEngine };
})();
