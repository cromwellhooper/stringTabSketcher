// state.js — Immutable application state & pure reducer
window.TabApp = window.TabApp || {};

window.TabApp.state = (() => {
  const { parseTuning, parseScale, parseMeter, DEFAULT_SCALES } = window.TabApp.theory;
  const STORAGE_KEY = "tab_sketcher_state_v3";

  function createInitialState() {
    const tuning = parseTuning(["A4", "E4", "C4", "G3"]);
    const scale = parseScale(["A", "Bb", "C", "Db", "E", "F#", "G#"], "A Neapolitan Maj b4");
    const meter = parseMeter("2+2+2+2+2+2+3", 8, "quarter");

    const steps = Array.from({ length: meter.totalSteps }, () => Array(tuning.length).fill(null));
    steps[0][3] = 2; steps[1][2] = 0; steps[2][2] = 1; steps[3][1] = 0;
    steps[4][1] = 2; steps[5][1] = 4; steps[6][0] = 0; steps[7][0] = 1;
    steps[8][0] = 3; steps[9][0] = 4; steps[10][0] = 3; steps[11][0] = 1;
    steps[12] = [3, 5, 4, 2];
    steps[13] = ["~", "~", "~", "~"];
    steps[14][3] = 2;

    return {
      instrumentName: "Low-G Ukulele",
      timbre: "nylon",
      bpm: 126,
      tuning,
      scale,
      meter,
      steps,
      selectedStep: 0,
      selectedString: 0,
      savedChords: [
        { id: "c1", name: "A Maj7(b5)", frets: [3, 5, 4, 2] }
      ],
      savedScales: DEFAULT_SCALES ? [...DEFAULT_SCALES] : [],
      history: []
    };
  }

  function pushUndo(state) {
    const snapshot = {
      steps: state.steps.map(row => [...row]),
      selectedStep: state.selectedStep,
      tuning: state.tuning,
      meter: state.meter
    };
    return [...state.history.slice(-24), snapshot];
  }

  function reducer(state, action) {
    switch (action.type) {
      case "SELECT_CELL":
        return {
          ...state,
          selectedStep: Math.max(0, Math.min(state.steps.length - 1, action.step)),
          selectedString: action.stringIdx !== undefined ? action.stringIdx : state.selectedString
        };

      case "SELECT_STEP":
        return {
          ...state,
          selectedStep: Math.max(0, Math.min(state.steps.length - 1, action.step))
        };

      case "SET_FRET": {
        const { stringIdx, fret, advance = true } = action;
        const nextSteps = state.steps.map((row, idx) =>
          idx === state.selectedStep
            ? row.map((val, s) => (s === stringIdx ? fret : val))
            : row
        );
        const nextCursor = advance
          ? Math.min(nextSteps.length - 1, state.selectedStep + 1)
          : state.selectedStep;
        return {
          ...state,
          history: pushUndo(state),
          steps: nextSteps,
          selectedString: stringIdx,
          selectedStep: nextCursor
        };
      }

      case "TOGGLE_TIE": {
        const step = state.selectedStep;
        if (step === 0) return state;
        const prevRow = state.steps[step - 1];
        const anyPrevNote = prevRow.some(v => typeof v === "number" || v === "~");
        if (!anyPrevNote) return state;

        const nextSteps = state.steps.map((row, idx) => {
          if (idx !== step) return row;
          return row.map((val, s) => {
            if (val === "~") return null;
            if (val === null && (typeof prevRow[s] === "number" || prevRow[s] === "~")) return "~";
            return val;
          });
        });

        return {
          ...state,
          history: pushUndo(state),
          steps: nextSteps,
          selectedStep: Math.min(nextSteps.length - 1, step + 1)
        };
      }

      case "CLEAR_STEP": {
        const nextSteps = state.steps.map((row, idx) =>
          idx === state.selectedStep ? Array(state.tuning.length).fill(null) : row
        );
        return { ...state, history: pushUndo(state), steps: nextSteps };
      }

      case "CLEAR_ALL_NOTES": {
        const blankBar = Array.from({ length: state.meter.totalSteps }, () =>
          Array(state.tuning.length).fill(null)
        );
        return {
          ...state,
          history: pushUndo(state),
          steps: blankBar,
          selectedStep: 0
        };
      }

      case "FACTORY_RESET":
        return createInitialState();

      case "ADD_BAR": {
        const bar = Array.from({ length: state.meter.totalSteps }, () =>
          Array(state.tuning.length).fill(null)
        );
        return {
          ...state,
          history: pushUndo(state),
          steps: [...state.steps, ...bar]
        };
      }

      case "DELETE_BAR": {
        const barLen = state.meter.totalSteps;
        if (state.steps.length <= barLen) {
          return {
            ...state,
            history: pushUndo(state),
            steps: Array.from({ length: barLen }, () => Array(state.tuning.length).fill(null)),
            selectedStep: 0
          };
        }
        const barIndex = Math.floor(state.selectedStep / barLen);
        const startIdx = barIndex * barLen;
        const nextSteps = [
          ...state.steps.slice(0, startIdx),
          ...state.steps.slice(startIdx + barLen)
        ];
        return {
          ...state,
          history: pushUndo(state),
          steps: nextSteps,
          selectedStep: Math.min(nextSteps.length - 1, startIdx)
        };
      }

      case "SET_BPM":
        return {
          ...state,
          bpm: Math.max(30, Math.min(300, parseInt(action.bpm, 10) || state.bpm))
        };

      case "SET_TIMBRE":
        return { ...state, timbre: action.timbre };

      case "SET_SCALE": {
        const parsed = parseScale(action.notes, action.name || "Custom Scale");
        return parsed ? { ...state, scale: parsed } : state;
      }

      case "SAVE_SCALE": {
        const parsed = parseScale(action.notes, action.name || "Custom Scale");
        if (!parsed) return state;
        const newScale = {
          id: `scale_${Date.now()}`,
          name: parsed.name,
          notes: parsed.noteNames.join(" ")
        };
        return {
          ...state,
          scale: parsed,
          savedScales: [...(state.savedScales || []), newScale]
        };
      }

      case "DELETE_SCALE":
        return {
          ...state,
          savedScales: (state.savedScales || []).filter(s => s.id !== action.id)
        };

      case "SET_TUNING": {
        const parsed = parseTuning(action.tuning);
        if (!parsed) return state;
        const newCount = parsed.length;
        const resizedSteps = state.steps.map(row =>
          Array.from({ length: newCount }, (_, i) => (row[i] !== undefined ? row[i] : null))
        );
        return {
          ...state,
          history: pushUndo(state),
          instrumentName: action.instrumentName || `${newCount}-String Custom`,
          tuning: parsed,
          steps: resizedSteps,
          selectedString: 0
        };
      }

      case "SET_METER": {
        const parsed = parseMeter(action.grouping, action.denom, action.beatUnit);
        if (!parsed) return state;
        const currentBars = Math.max(1, Math.ceil(state.steps.length / state.meter.totalSteps));
        const targetLen = currentBars * parsed.totalSteps;
        const resizedSteps = Array.from({ length: targetLen }, (_, idx) =>
          state.steps[idx] ? [...state.steps[idx]] : Array(state.tuning.length).fill(null)
        );
        return {
          ...state,
          history: pushUndo(state),
          meter: parsed,
          steps: resizedSteps,
          selectedStep: Math.min(state.selectedStep, targetLen - 1)
        };
      }

      case "SAVE_CHORD": {
        const currentFrets = state.steps[state.selectedStep];
        if (!currentFrets || !currentFrets.some(f => typeof f === "number")) return state;
        const cleanFrets = currentFrets.map(f => (typeof f === "number" ? f : null));
        const newChord = {
          id: `chord_${Date.now()}`,
          name: action.name.trim() || `Voicing ${state.savedChords.length + 1}`,
          frets: cleanFrets
        };
        return { ...state, savedChords: [...state.savedChords, newChord] };
      }

      case "DELETE_CHORD":
        return {
          ...state,
          savedChords: state.savedChords.filter(c => c.id !== action.id)
        };

      case "STAMP_CHORD": {
        const frets = action.frets;
        if (!frets) return state;
        const stamped = Array.from({ length: state.tuning.length }, (_, i) =>
          frets[i] !== undefined ? frets[i] : null
        );
        const nextSteps = state.steps.map((row, idx) =>
          idx === state.selectedStep ? stamped : row
        );
        return {
          ...state,
          history: pushUndo(state),
          steps: nextSteps,
          selectedStep: Math.min(nextSteps.length - 1, state.selectedStep + 1)
        };
      }

      case "LOAD_IMPORTED_STATE":
        return { ...action.state, history: pushUndo(state) };

      case "UNDO": {
        if (state.history.length === 0) return state;
        const prev = state.history[state.history.length - 1];
        return {
          ...state,
          steps: prev.steps,
          selectedStep: prev.selectedStep,
          tuning: prev.tuning,
          meter: prev.meter,
          history: state.history.slice(0, -1)
        };
      }

      default:
        return state;
    }
  }

  function serializeState(state) {
    const { history, meter, ...rest } = state;
    return JSON.stringify({
      ...rest,
      meter: { groups: meter.groups, denom: meter.denom, beatUnit: meter.beatUnit }
    }, null, 2);
  }

  function deserializeState(jsonStr) {
    try {
      const raw = JSON.parse(jsonStr);
      const meter = parseMeter(raw.meter.groups, raw.meter.denom, raw.meter.beatUnit);
      if (!meter || !Array.isArray(raw.tuning) || !Array.isArray(raw.steps)) return null;
      return {
        timbre: "nylon",
        selectedString: 0,
        savedChords: [],
        savedScales: DEFAULT_SCALES ? [...DEFAULT_SCALES] : [],
        ...raw,
        meter,
        history: []
      };
    } catch {
      return null;
    }
  }

  return {
    STORAGE_KEY,
    createInitialState,
    reducer,
    serializeState,
    deserializeState
  };
})();
