/**
 * Self-marking checklist widget for the interview simulator.
 *
 * Keeping this out of the runtime keeps the conductor readable and makes the
 * tick/score behaviour testable without a page.
 */
import { checklistScore, type InterviewQuestion } from '../systems/interview';

export interface ChecklistApi {
  /** Rebuild the list for a question (ticks reset by the caller). */
  render: (question: InterviewQuestion, ticked: Set<string>) => void;
  /** Current ticked set. */
  ticked: () => ReadonlySet<string>;
  /** Last rendered score. */
  score: () => { hit: number; total: number; percent: number };
  clear: () => void;
}

export interface ChecklistDeps {
  list: HTMLElement;
  avoid: HTMLElement;
  scoreEl: HTMLElement;
  /** Called whenever the ticked set changes. */
  onChange?: (result: { hit: number; total: number; percent: number }) => void;
}

export function createChecklist(deps: ChecklistDeps): ChecklistApi {
  let current: InterviewQuestion | null = null;
  let ticked = new Set<string>();

  function paintScore(): { hit: number; total: number; percent: number } {
    if (!current) return { hit: 0, total: 0, percent: 0 };
    const result = checklistScore(ticked, current);
    deps.scoreEl.textContent = `${result.hit}/${result.total} · ${result.percent}%`;
    deps.onChange?.(result);
    return result;
  }

  function render(question: InterviewQuestion, next: Set<string>): void {
    current = question;
    ticked = next;

    deps.list.replaceChildren(
      ...question.keyPoints.map((point) => {
        const li = document.createElement('li');

        const label = document.createElement('label');
        label.className = 'fd-check';

        const box = document.createElement('input');
        box.type = 'checkbox';
        box.checked = ticked.has(point);
        box.addEventListener('change', () => {
          if (box.checked) ticked.add(point);
          else ticked.delete(point);
          paintScore();
        });

        const text = document.createElement('span');
        text.textContent = point;

        label.append(box, text);
        li.append(label);
        return li;
      }),
    );

    deps.avoid.textContent = `Watch out: ${question.avoid}`;
    paintScore();
  }

  return {
    render,
    ticked: () => ticked,
    score: () => (current ? checklistScore(ticked, current) : { hit: 0, total: 0, percent: 0 }),
    clear: () => {
      current = null;
      ticked = new Set();
      deps.list.replaceChildren();
      deps.avoid.textContent = '';
    },
  };
}
