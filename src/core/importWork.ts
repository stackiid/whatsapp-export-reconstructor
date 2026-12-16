/** Run the same deterministic algorithms in synchronous tools and in the browser.
 * The browser can paint and process Cancel between short bursts of work. */
export type Steps<T> = Generator<void, T, void>;

export function finish<T>(steps: Steps<T>): T {
  let part = steps.next();
  while (!part.done) part = steps.next();
  return part.value;
}

export function yieldToInput(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function runSteps<T>(steps: Steps<T>, check: () => void): Promise<T> {
  let slice = performance.now();
  for (;;) {
    check();
    const part = steps.next();
    if (part.done) {
      check();
      return part.value;
    }
    if (performance.now() - slice >= 12) {
      await yieldToInput();
      slice = performance.now();
    }
  }
}
