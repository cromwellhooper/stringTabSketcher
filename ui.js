// ui.js — Declarative DOM renderer & user interaction wiring
window.TabApp = window.TabApp || {};

window.TabApp.ui = (() => {
  const { getFretInfo, generateScaleChords, TIMBRES } = window.TabApp.theory;
  const { createInitialState, reducer, serializeState, deserializeState, STORAGE_KEY } = window.TabApp.state;
  const { buildMidiBytes } = window.TabApp.midi;
  const { createAudioEngine } = window.TabApp.audio;

  // Safe storage wrapper: prevents SecurityError crashes on strict mobile file:// origins
  const safeStorage = {
    get(key) {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, val) {
      try {
        window.localStorage.setItem(key, val);
      } catch {
        // Fallback to in-memory state if mobile browser blocks localStorage on file://
      }
    },
    remove(key) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage restriction
      }
    }
  };

  let state = deserializeState(safeStorage.get(STORAGE_KEY)) || createInitialState();
  let playingStep = -1;

  const audio = createAudioEngine(
    () => state,
    (step, active) => {
      playingStep = step;
      document.getElementById("play-btn").textContent = active ? "Stop" : "Play";
      renderTab();
    }
  );

  function dispatch(action) {
    state = reducer(state, action);
    safeStorage.set(STORAGE_KEY, serializeState(state));
    renderAll();
  }

  function renderHeader() {
    const { meter, scale, tuning, instrumentName, bpm, timbre } = state;
    const beatLabel = meter.beatUnit === "dotted-quarter" ? "♩." : meter.beatUnit === "eighth" ? "♪" : "♩";
    const totalBars = Math.ceil(state.steps.length / meter.totalSteps);
    const activeBar = Math.floor(state.selectedStep / meter.totalSteps) + 1;

    document.getElementById("meta-summary").innerHTML = `
      <strong>${meter.totalSteps}/${meter.denom}</strong> (${meter.groups.join("+")} @ ${beatLabel}) &bull;
      Bar <strong>${activeBar}/${totalBars}</strong> &bull;
      <strong>${scale.name}</strong><br>
      <strong>${instrumentName}</strong> (${tuning.map(t => t.label).reverse().join(" - ")})
    `;
    document.getElementById("bpm-input").value = bpm;
    document.getElementById("timbre-select").value = timbre;
    document.getElementById("add-bar-btn").textContent = `+${meter.totalSteps}/${meter.denom}`;
    document.getElementById("del-bar-btn").textContent = `-Bar ${activeBar}`;
    document.getElementById("undo-btn").disabled = state.history.length === 0;
  }

  function renderTab() {
    const numStrings = state.tuning.length;
    const labels = document.getElementById("string-labels");
    const grid = document.getElementById("tab-grid");

    labels.style.gridTemplateRows = `repeat(${numStrings}, 34px)`;
    grid.style.gridTemplateRows = `repeat(${numStrings}, 34px)`;

    labels.innerHTML = state.tuning.map(t => `<div>${t.label}</div>`).join("");
    grid.innerHTML = "";

    const barLen = state.meter.totalSteps;
    state.steps.forEach((stepStrings, stepIdx) => {
      const posInBar = stepIdx % barLen;
      for (let s = 0; s < numStrings; s++) {
        const cell = document.createElement("div");
        cell.className = "cell";
        if (state.meter.groupStarts.has(posInBar) && posInBar !== 0) cell.classList.add("group-start");
        if (posInBar === barLen - 1) cell.classList.add("bar-end");
        if (stepIdx === state.selectedStep) cell.classList.add("selected");
        if (stepIdx === playingStep) cell.classList.add("playing");

        const val = stepStrings[s];
        if (val !== null) {
          const span = document.createElement("span");
          span.textContent = val;
          if (val === "~") span.classList.add("tie-mark");
          cell.appendChild(span);
        }
        cell.onclick = () => dispatch({ type: "SELECT_CELL", step: stepIdx, stringIdx: s });
        grid.appendChild(cell);
      }
    });
  }

  function renderFretboard() {
    const numStrings = state.tuning.length;
    const fb = document.getElementById("fretboard");
    fb.style.gridTemplateRows = `repeat(${numStrings}, 42px)`;
    fb.innerHTML = "";

    for (let fret = 0; fret <= 15; fret++) {
      for (let s = 0; s < numStrings; s++) {
        const info = getFretInfo(state.tuning[s].midi, fret, state.scale);
        const cell = document.createElement("div");
        cell.className = "fret";
        cell.dataset.fret = fret;
        if (info.inScale) cell.classList.add("in-scale");
        if (info.isRoot) cell.classList.add("is-root");

        const badge = document.createElement("div");
        badge.className = "fret-badge";
        badge.textContent = info.label;
        cell.appendChild(badge);

        cell.onclick = () => {
          audio.pluck(info.midi, 0.45);
          dispatch({ type: "SET_FRET", stringIdx: s, fret, advance: true });
        };
        fb.appendChild(cell);
      }
    }
  }

  function renderSavedScales() {
    const bar = document.getElementById("saved-scales-bar");
    if (!bar) return;
    bar.innerHTML = "";
    (state.savedScales || []).forEach(sc => {
      const btn = document.createElement("button");
      btn.className = "chip";
      btn.textContent = sc.name;
      btn.title = sc.notes;
      btn.onclick = () => {
        document.getElementById("inp-scale-name").value = sc.name;
        document.getElementById("inp-scale-notes").value = sc.notes;
        dispatch({ type: "SET_SCALE", name: sc.name, notes: sc.notes });
      };

      const del = document.createElement("span");
      del.className = "chip-del";
      del.textContent = "×";
      del.onclick = e => {
        e.stopPropagation();
        dispatch({ type: "DELETE_SCALE", id: sc.id });
      };

      btn.appendChild(del);
      bar.appendChild(btn);
    });
  }

  function renderChords() {
    const bar = document.getElementById("chord-bar");
    bar.innerHTML = `<button id="save-chord-btn" class="chip-add">+ Save Step</button>`;

    const autoChords = generateScaleChords(state.tuning, state.scale);
    const allChords = [...state.savedChords, ...autoChords];

    allChords.forEach(chord => {
      const btn = document.createElement("button");
      btn.className = chord.auto ? "chip chip-auto" : "chip";
      btn.title = chord.auto ? "Auto-generated from active scale" : "Custom saved voicing";
      btn.textContent = `${chord.name} (${chord.frets.map(f => (f === null ? "x" : f)).join("-")})`;
      btn.onclick = () => {
        chord.frets.forEach((f, s) => {
          if (typeof f === "number" && state.tuning[s]) audio.pluck(state.tuning[s].midi + f, 0.5);
        });
        dispatch({ type: "STAMP_CHORD", frets: chord.frets });
      };

      if (!chord.auto) {
        const del = document.createElement("span");
        del.className = "chip-del";
        del.textContent = "×";
        del.onclick = e => {
          e.stopPropagation();
          dispatch({ type: "DELETE_CHORD", id: chord.id });
        };
        btn.appendChild(del);
      }

      bar.appendChild(btn);
    });

    document.getElementById("save-chord-btn").onclick = () => {
      const name = prompt("Chord voicing name:");
      if (name !== null) dispatch({ type: "SAVE_CHORD", name });
    };
  }

  function renderAll() {
    renderHeader();
    renderTab();
    renderFretboard();
    renderChords();
    renderSavedScales();
  }

  function init() {
    const timbreSel = document.getElementById("timbre-select");
    Object.entries(TIMBRES).forEach(([key, cfg]) => {
      const opt = document.createElement("option");
      opt.value = key;
      opt.textContent = cfg.label;
      timbreSel.appendChild(opt);
    });
    timbreSel.onchange = e => dispatch({ type: "SET_TIMBRE", timbre: e.target.value });

    const presetSel = document.getElementById("inp-preset");
    (window.TabApp.theory.INSTRUMENT_PRESETS || []).forEach(p => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.label} (${p.tuning})`;
      presetSel.appendChild(opt);
    });
    presetSel.onchange = e => {
      const preset = (window.TabApp.theory.INSTRUMENT_PRESETS || []).find(p => p.id === e.target.value);
      if (!preset) return;
      document.getElementById("inp-inst").value = preset.label;
      document.getElementById("inp-tuning").value = preset.tuning;
      dispatch({ type: "SET_TIMBRE", timbre: preset.timbre });
    };

    document.getElementById("bpm-down").onclick = () => dispatch({ type: "SET_BPM", bpm: state.bpm - 5 });
    document.getElementById("bpm-up").onclick = () => dispatch({ type: "SET_BPM", bpm: state.bpm + 5 });
    document.getElementById("bpm-input").onchange = e => dispatch({ type: "SET_BPM", bpm: e.target.value });

    document.getElementById("play-btn").onclick = () => audio.toggle();
    document.getElementById("undo-btn").onclick = () => dispatch({ type: "UNDO" });
    document.getElementById("prev-btn").onclick = () => dispatch({ type: "SELECT_STEP", step: state.selectedStep - 1 });
    document.getElementById("next-btn").onclick = () => dispatch({ type: "SELECT_STEP", step: state.selectedStep + 1 });
    document.getElementById("tie-btn").onclick = () => dispatch({ type: "TOGGLE_TIE" });
    document.getElementById("clear-btn").onclick = () => dispatch({ type: "CLEAR_STEP" });
    document.getElementById("add-bar-btn").onclick = () => dispatch({ type: "ADD_BAR" });
    document.getElementById("del-bar-btn").onclick = () => dispatch({ type: "DELETE_BAR" });

    document.getElementById("midi-btn").onclick = () => {
      const bytes = buildMidiBytes(state);
      const blob = new Blob([bytes], { type: "audio/midi" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `sketch-${state.meter.totalSteps}-${state.meter.denom}-${state.bpm}bpm.mid`;
      a.click();
    };

    document.getElementById("export-json-btn").onclick = () => {
      const blob = new Blob([serializeState(state)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${state.instrumentName.toLowerCase().replace(/\s+/g, "-")}-sketch.json`;
      a.click();
    };

    const fileInput = document.getElementById("import-json-input");
    document.getElementById("import-json-btn").onclick = () => fileInput.click();
    fileInput.onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        const loaded = deserializeState(ev.target.result);
        if (loaded) dispatch({ type: "LOAD_IMPORTED_STATE", state: loaded });
        else alert("Invalid sketch JSON file.");
      };
      reader.readAsText(file);
      fileInput.value = "";
    };

    const drawer = document.getElementById("settings-drawer");
    document.getElementById("settings-btn").onclick = () => {
      document.getElementById("inp-inst").value = state.instrumentName;
      document.getElementById("inp-tuning").value = state.tuning.map(t => t.label).join(" ");
      document.getElementById("inp-scale-name").value = state.scale.name;
      document.getElementById("inp-scale-notes").value = state.scale.noteNames.join(" ");
      document.getElementById("inp-meter").value = state.meter.groups.join("+");
      document.getElementById("inp-beat-unit").value = state.meter.beatUnit;
      drawer.classList.toggle("open");
    };

    document.getElementById("apply-settings-btn").onclick = () => {
      dispatch({
        type: "SET_TUNING",
        instrumentName: document.getElementById("inp-inst").value,
        tuning: document.getElementById("inp-tuning").value
      });
      dispatch({
        type: "SET_SCALE",
        name: document.getElementById("inp-scale-name").value,
        notes: document.getElementById("inp-scale-notes").value
      });
      dispatch({
        type: "SET_METER",
        grouping: document.getElementById("inp-meter").value,
        denom: 8,
        beatUnit: document.getElementById("inp-beat-unit").value
      });
      drawer.classList.remove("open");
    };

    document.getElementById("save-scale-btn").onclick = () => {
      dispatch({
        type: "SAVE_SCALE",
        name: document.getElementById("inp-scale-name").value,
        notes: document.getElementById("inp-scale-notes").value
      });
    };

    document.getElementById("clear-all-btn").onclick = () => {
      audio.stop();
      dispatch({ type: "CLEAR_ALL_NOTES" });
      drawer.classList.remove("open");
    };

    document.getElementById("factory-reset-btn").onclick = () => {
      if (confirm("Reset instrument, scale, saved chords, and tab back to factory defaults?")) {
        audio.stop();
        safeStorage.remove(STORAGE_KEY);
        dispatch({ type: "FACTORY_RESET" });
        drawer.classList.remove("open");
      }
    };

    renderAll();
  }

  init();
  return { renderAll };
})();
