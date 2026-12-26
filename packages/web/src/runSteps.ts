import type { StepResult } from '@harnessia/core';
import { keyHeader, UNREACHABLE } from './api';

const CUT = 'It stopped halfway. See your terminal for details.';

/** Runs commands and gives each result as it comes. Returns why it did not end, if so. */
export async function runSteps(
  path: string,
  steps: unknown[],
  onResult: (result: StepResult) => void,
): Promise<string | undefined> {
  let missing = steps.length;
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: keyHeader(),
    });
    if (!response.ok || !response.body) return (await response.json()).error;

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (pending + part.value).split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) {
        missing -= 1;
        onResult(JSON.parse(line));
      }
    }
    return missing > 0 ? CUT : undefined;
  } catch {
    return missing < steps.length ? CUT : UNREACHABLE;
  }
}
