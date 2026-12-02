/**
 * RAF Fitness Test Prep runtime — guided PJFT-style workout.
 *
 * Runs the three assessments in order (2.4km entry → press-ups → sit-ups) with
 * a get-ready countdown, live rep tapping, a pace meter showing whether you are
 * on track for the target, and a summary card at the end.
 */
import {
  GET_READY_SECONDS,
  REP_SECONDS,
  WORKOUT_LABEL,
  WORKOUT_ORDER,
  assessReps,
  assessRun,
  bandForAge,
  emptyWorkout,
  formatCountdown,
  formatRunTime,
  markStep,
  nextStep,
  paceStatus,
  parseRunInput,
  workoutSummary,
  type Sex,
  type StepState,
  type WorkoutState,
} from '../systems/fitness';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Fitness page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/fitness/index.html.
  return el as unknown as T;
}

/** Which rep test is currently running. */
type RepKind = 'press' | 'sit';
type Phase = 'idle' | 'ready' | 'counting' | 'done';

export function mountFitness(): { destroy: () => void } {
  const sexEl = must<HTMLSelectElement>('fitSex');
  const ageEl = must<HTMLInputElement>('fitAge');
  const targetsEl = must<HTMLElement>('fitTargets');
  const runTargetEl = must<HTMLElement>('fitRunTarget');
  const pressTargetEl = must<HTMLElement>('fitPressTarget');
  const sitTargetEl = must<HTMLElement>('fitSitTarget');
  const bandEl = must<HTMLElement>('fitBand');
  const targetsNote = must<HTMLElement>('fitTargetsNote');

  // Workout chrome
  const stepEl = must<HTMLElement>('fitStepLabel');
  const stepValueEl = must<HTMLElement>('fitStepValue');
  const progressEl = must<HTMLElement>('fitWorkoutProgress');
  const beginBtn = must<HTMLButtonElement>('fitBegin');
  const summaryEl = must<HTMLElement>('fitSummary');

  // Active test panel
  const activeEl = must<HTMLElement>('fitActive');
  const activeTitle = must<HTMLElement>('fitActiveTitle');
  const timerEl = must<HTMLElement>('fitTimer');
  const countEl = must<HTMLElement>('fitCount');
  const repBtn = must<HTMLButtonElement>('fitRep');
  const paceFill = must<HTMLElement>('fitPaceFill');
  const paceNote = must<HTMLElement>('fitPaceNote');
  const resultEl = must<HTMLElement>('fitResult');
  const stopBtn = must<HTMLButtonElement>('fitStop');

  // Run entry
  const runPanel = must<HTMLElement>('fitRunPanel');
  const runInput = must<HTMLInputElement>('fitRunInput');
  const runSubmit = must<HTMLButtonElement>('fitRunSubmit');

  let band = bandForAge('male', 22);
  let workout: WorkoutState = emptyWorkout();

  let phase: Phase = 'idle';
  let repKind: RepKind = 'press';
  let reps = 0;
  let secondsLeft = REP_SECONDS;
  let readyLeft = GET_READY_SECONDS;
  let tickId: ReturnType<typeof setInterval> | null = null;

  const targetFor = (kind: RepKind): number =>
    (kind === 'press' ? band?.pressUps : band?.sitUps) ?? 0;

  /* ------------------------------------------------------------ targets */

  function readInputs(): { sex: Sex; age: number } {
    const sex: Sex = sexEl.value === 'female' ? 'female' : 'male';
    return { sex, age: Number(ageEl.value) };
  }

  function paintTargets(): void {
    const { sex, age } = readInputs();
    band = bandForAge(sex, age);

    if (!band) {
      targetsEl.hidden = true;
      targetsNote.textContent = 'Enter an age between 15 and 65 to see targets.';
      return;
    }
    targetsEl.hidden = false;
    targetsNote.textContent =
      'Practice targets only — your official standard depends on role, entry route and current policy.';
    runTargetEl.textContent = formatRunTime(band.runSeconds);
    pressTargetEl.textContent = String(band.pressUps);
    sitTargetEl.textContent = String(band.sitUps);
    bandEl.textContent =
      band.maxAge >= 99 ? `Band ${band.minAge}+` : `Band ${band.minAge}–${band.maxAge}`;
  }

  sexEl.addEventListener('change', paintTargets);
  ageEl.addEventListener('input', paintTargets);

  /* ---------------------------------------------------------- workout UI */

  function stepStateFor(id: 'run' | 'press' | 'sit'): StepState {
    return workout[id];
  }

  function paintWorkout(): void {
    const next = nextStep(workout);
    const summary = workoutSummary(workout);

    if (!next) {
      stepEl.textContent = 'Workout complete';
      stepValueEl.textContent = `${summary.passed}/${WORKOUT_ORDER.length} passed`;
      beginBtn.disabled = true;
      activeEl.hidden = true;
      runPanel.hidden = true;
      paintSummary();
      return;
    }

    stepEl.textContent = `Next: ${WORKOUT_LABEL[next]}`;
    const done = WORKOUT_ORDER.filter((id) => stepStateFor(id).done).length;
    stepValueEl.textContent = `${done}/${WORKOUT_ORDER.length}`;
    progressEl.textContent = `Step ${done + 1} of ${WORKOUT_ORDER.length}`;
    beginBtn.disabled = false;
    beginBtn.textContent = `Start ${WORKOUT_LABEL[next]}`;

    // Only show the run entry field for the run step.
    runPanel.hidden = next !== 'run';
    activeEl.hidden = next === 'run' || phase === 'idle';
  }

  function paintSummary(): void {
    const rows = WORKOUT_ORDER.map((id) => {
      const s = workout[id];
      const row = document.createElement('div');
      row.className = `fd-result-row ${s.done ? (s.passed ? 'is-pass' : 'is-fail') : ''}`;

      const name = document.createElement('span');
      name.textContent = WORKOUT_LABEL[id];

      const mark = document.createElement('span');
      mark.className = 'fd-result-mark';
      if (!s.done) mark.textContent = 'Not tested';
      else if (id === 'run') mark.textContent = formatRunTime(s.value ?? 0);
      else mark.textContent = `${s.value ?? 0} reps`;

      row.append(name, mark);
      return row;
    });

    const total = document.createElement('p');
    total.className = 'fd-status is-good';
    const summary = workoutSummary(workout);
    total.textContent = `${summary.passed} of ${WORKOUT_ORDER.length} standards met.`;
    summaryEl.replaceChildren(...rows, total);
    summaryEl.hidden = false;
  }

  /* ------------------------------------------------------------- rep test */

  function stopTick(): void {
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
  }

  function paintActive(): void {
    const target = targetFor(repKind);
    countEl.textContent = String(reps);
    timerEl.textContent = phase === 'ready' ? formatCountdown(readyLeft) : formatCountdown(secondsLeft);

    const elapsed = REP_SECONDS - secondsLeft;
    const pace = paceStatus(reps, elapsed, secondsLeft, target);
    paceFill.style.width = `${(pace.progress * 100).toFixed(1)}%`;
    paceFill.classList.toggle('is-behind', !pace.onTrack);

    if (phase === 'ready') {
      paceNote.textContent = `Get ready — ${WORKOUT_LABEL[repKind]} starts in ${readyLeft}s. Target ${target}.`;
    } else {
      paceNote.textContent = pace.onTrack
        ? `On track — projected ${pace.projected} (target ${target}).`
        : `Behind pace — projected ${pace.projected}, need ${pace.needed} more.`;
    }

    repBtn.disabled = phase !== 'counting';
    stopBtn.disabled = phase === 'idle';
  }

  function startRepTest(kind: RepKind): void {
    repKind = kind;
    reps = 0;
    secondsLeft = REP_SECONDS;
    readyLeft = GET_READY_SECONDS;
    phase = 'ready';

    activeEl.hidden = false;
    activeTitle.textContent = `${WORKOUT_LABEL[kind]} · 60s`;
    resultEl.textContent = '';
    stopBtn.textContent = 'Stop Test';
    paintActive();
    stopTick();

    tickId = setInterval(() => {
      if (phase === 'ready') {
        readyLeft = Math.max(0, readyLeft - 1);
        if (readyLeft <= 0) {
          phase = 'counting';
          secondsLeft = REP_SECONDS;
        }
        paintActive();
        return;
      }
      if (phase !== 'counting') return;
      secondsLeft = Math.max(0, secondsLeft - 1);
      paintActive();
      if (secondsLeft <= 0) finishRepTest();
    }, 1000);
  }

  function finishRepTest(stoppedEarly = false): void {
    stopTick();
    phase = 'done';
    const target = targetFor(repKind);
    const r = assessReps(reps, target);
    workout = markStep(workout, repKind, reps, r.met);

    resultEl.textContent = r.met
      ? `✓ ${r.reps} ${WORKOUT_LABEL[repKind]} — target ${target} met (+${r.delta})${stoppedEarly ? ' (stopped early)' : ''}.`
      : `${r.reps} ${WORKOUT_LABEL[repKind]} — ${Math.abs(r.delta)} short of ${target}${stoppedEarly ? ' (stopped early)' : ''}.`;
    resultEl.className = `fd-status ${r.met ? 'is-good' : 'is-bad'}`;

    repBtn.disabled = true;
    stopBtn.textContent = 'Next Step';
    phase = 'idle';
    paintWorkout();
  }

  repBtn.addEventListener('click', () => {
    if (phase !== 'counting') return;
    reps += 1;
    paintActive();
  });

  stopBtn.addEventListener('click', () => {
    if (phase === 'ready' || phase === 'counting') {
      finishRepTest(true);
      return;
    }
    // "Next Step" — advance the guided workout.
    advance();
  });

  /* -------------------------------------------------------------- run step */

  runSubmit.addEventListener('click', () => {
    if (!band) {
      resultEl.textContent = 'Set your age and sex first.';
      return;
    }
    const parsed = parseRunInput(runInput.value);
    if (parsed == null) {
      stepValueEl.textContent = 'Enter m:ss';
      return;
    }
    const r = assessRun(parsed, band.runSeconds);
    workout = markStep(workout, 'run', parsed, r.met);
    paintWorkout();
    summaryEl.hidden = true;

    const note = document.createElement('p');
    note.className = `fd-status ${r.met ? 'is-good' : 'is-bad'}`;
    note.textContent = r.met
      ? `✓ ${formatRunTime(r.seconds)} — target ${formatRunTime(r.target)} met (${r.delta}s spare).`
      : `${formatRunTime(r.seconds)} — ${Math.abs(r.delta)}s outside the ${formatRunTime(r.target)} target.`;
    summaryEl.replaceChildren(note);
    summaryEl.hidden = false;
  });

  /* --------------------------------------------------------- orchestration */

  function advance(): void {
    const next = nextStep(workout);
    if (!next) {
      paintWorkout();
      return;
    }
    if (next === 'run') {
      runPanel.hidden = false;
      activeEl.hidden = true;
      paintWorkout();
      return;
    }
    startRepTest(next);
  }

  beginBtn.addEventListener('click', () => {
    advance();
  });

  /* ----------------------------------------------------------------- boot */

  ageEl.value = '22';
  paintTargets();
  paintWorkout();
  summaryEl.hidden = true;

  return {
    destroy: () => stopTick(),
  };
}
