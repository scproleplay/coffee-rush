/**
 * RAF Fitness Test Prep runtime — standards lookup + rep timers.
 * Tables and assessment live in systems/fitness.ts.
 */
import {
  REP_SECONDS,
  bandForAge,
  assessReps,
  assessRun,
  formatCountdown,
  formatRunTime,
  parseRunInput,
  MAX_AGE,
  MIN_AGE,
  type Sex,
} from '../systems/fitness';

function must<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Fitness page missing #${id}`);
  // SAFETY: ids are fixed in pages/flight-deck/fitness/index.html.
  return el as unknown as T;
}

export function mountFitness(): { destroy: () => void } {
  const sexEl = must<HTMLSelectElement>('fitSex');
  const ageEl = must<HTMLInputElement>('fitAge');
  const targetsEl = must<HTMLElement>('fitTargets');
  const runTargetEl = must<HTMLElement>('fitRunTarget');
  const pressTargetEl = must<HTMLElement>('fitPressTarget');
  const sitTargetEl = must<HTMLElement>('fitSitTarget');
  const bandEl = must<HTMLElement>('fitBand');
  const targetsNote = must<HTMLElement>('fitTargetsNote');

  // Press-up test
  const pressTimerEl = must<HTMLElement>('fitPressTimer');
  const pressBtn = must<HTMLButtonElement>('fitPressStart');
  const pressCountEl = must<HTMLElement>('fitPressCount');
  const pressResultEl = must<HTMLElement>('fitPressResult');

  // Sit-up test
  const sitTimerEl = must<HTMLElement>('fitSitTimer');
  const sitBtn = must<HTMLButtonElement>('fitSitStart');
  const sitCountEl = must<HTMLElement>('fitSitCount');
  const sitResultEl = must<HTMLElement>('fitSitResult');

  // Run check
  const runInput = must<HTMLInputElement>('fitRunInput');
  const runCheckBtn = must<HTMLButtonElement>('fitRunCheck');
  const runResultEl = must<HTMLElement>('fitRunResult');

  let band: ReturnType<typeof bandForAge> = null;

  /* ------------------------------------------------------------ targets */

  function readInputs(): { sex: Sex; age: number } {
    const sex: Sex = sexEl.value === 'female' ? 'female' : 'male';
    const age = Number(ageEl.value);
    return { sex, age };
  }

  function paintTargets(): void {
    const { sex, age } = readInputs();
    band = bandForAge(sex, age);

    if (!band) {
      targetsEl.hidden = true;
      targetsNote.hidden = false;
      targetsNote.textContent = `Enter an age between ${MIN_AGE} and ${MAX_AGE} to see targets.`;
      return;
    }

    targetsEl.hidden = false;
    targetsNote.hidden = false;
    targetsNote.textContent =
      'Practice targets only — your official standard depends on role, entry route and current policy.';
    runTargetEl.textContent = formatRunTime(band.runSeconds);
    pressTargetEl.textContent = String(band.pressUps);
    sitTargetEl.textContent = String(band.sitUps);
    // Bands are inclusive and the top one is open-ended, so render it as
    // "55+" rather than a meaningless "55–55+".
    bandEl.textContent =
      band.maxAge >= 99
        ? `Band ${band.minAge}+`
        : `Band ${band.minAge}–${band.maxAge}`;
  }

  sexEl.addEventListener('change', paintTargets);
  ageEl.addEventListener('input', paintTargets);

  /* --------------------------------------------------------- rep timers */

  interface RepTest {
    timerEl: HTMLElement;
    btn: HTMLButtonElement;
    countEl: HTMLElement;
    resultEl: HTMLElement;
    target: () => number;
    label: string;
    count: number;
    secondsLeft: number;
    running: boolean;
    tickId: ReturnType<typeof setInterval> | null;
    repBtn: HTMLButtonElement;
  }

  function makeRepTest(
    timerEl: HTMLElement,
    btn: HTMLButtonElement,
    countEl: HTMLElement,
    resultEl: HTMLElement,
    repBtnId: string,
    label: string,
    target: () => number,
  ): RepTest {
    const repBtn = must<HTMLButtonElement>(repBtnId);
    const test: RepTest = {
      timerEl,
      btn,
      countEl,
      resultEl,
      target,
      label,
      count: 0,
      secondsLeft: REP_SECONDS,
      running: false,
      tickId: null,
      repBtn,
    };

    repBtn.addEventListener('click', () => {
      if (!test.running) return;
      test.count += 1;
      countEl.textContent = String(test.count);
    });

    btn.addEventListener('click', () => {
      if (test.running) {
        finishRepTest(test);
      } else {
        startRepTest(test);
      }
    });

    return test;
  }

  function paintRepTest(t: RepTest): void {
    t.countEl.textContent = String(t.count);
    t.timerEl.textContent = formatCountdown(t.secondsLeft);
    t.repBtn.disabled = !t.running;
  }

  function startRepTest(t: RepTest): void {
    t.count = 0;
    t.secondsLeft = REP_SECONDS;
    t.running = true;
    t.btn.textContent = 'Finish Early';
    t.resultEl.textContent = '';
    paintRepTest(t);

    if (t.tickId) clearInterval(t.tickId);
    t.tickId = setInterval(() => {
      if (!t.running) return;
      t.secondsLeft = Math.max(0, t.secondsLeft - 1);
      paintRepTest(t);
      if (t.secondsLeft <= 0) finishRepTest(t);
    }, 1000);
  }

  function finishRepTest(t: RepTest): void {
    t.running = false;
    if (t.tickId) {
      clearInterval(t.tickId);
      t.tickId = null;
    }
    t.btn.textContent = 'Start Test';
    t.repBtn.disabled = true;
    paintRepTest(t);

    const target = t.target();
    if (target <= 0) {
      t.resultEl.textContent = 'Set your age and sex first to compare against a target.';
      return;
    }
    const r = assessReps(t.count, target);
    t.resultEl.textContent = r.met
      ? `✓ ${r.reps} ${t.label} — target ${target} met (+${r.delta}).`
      : `${r.reps} ${t.label} — ${Math.abs(r.delta)} short of ${target}.`;
  }

  const pressTest = makeRepTest(
    pressTimerEl,
    pressBtn,
    pressCountEl,
    pressResultEl,
    'fitPressRep',
    'press-ups',
    () => band?.pressUps ?? 0,
  );

  const sitTest = makeRepTest(
    sitTimerEl,
    sitBtn,
    sitCountEl,
    sitResultEl,
    'fitSitRep',
    'sit-ups',
    () => band?.sitUps ?? 0,
  );

  /* ---------------------------------------------------------- run check */

  runCheckBtn.addEventListener('click', () => {
    if (!band) {
      runResultEl.textContent = 'Set your age and sex first.';
      return;
    }
    const parsed = parseRunInput(runInput.value);
    if (parsed == null) {
      runResultEl.textContent = 'Enter a time as m:ss (for example 11:30) or seconds.';
      return;
    }
    const r = assessRun(parsed, band.runSeconds);
    runResultEl.textContent = r.met
      ? `✓ ${formatRunTime(r.seconds)} — target ${formatRunTime(r.target)} met (${r.delta}s to spare).`
      : `${formatRunTime(r.seconds)} — ${Math.abs(r.delta)}s outside the ${formatRunTime(r.target)} target.`;
  });

  /* ----------------------------------------------------------------- boot */

  ageEl.value = '22';
  paintTargets();
  paintRepTest(pressTest);
  paintRepTest(sitTest);

  return {
    destroy: () => {
      for (const t of [pressTest, sitTest]) {
        t.running = false;
        if (t.tickId) clearInterval(t.tickId);
      }
    },
  };
}
