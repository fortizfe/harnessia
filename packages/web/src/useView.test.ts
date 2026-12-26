// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { useView } from './useView';

it('stays on the list until it has said so, even if it renders in between', async () => {
  window.location.hash = 'key';
  // What was shown each time the hook said the list was being left.
  const shown: string[] = [];
  const { result, rerender } = renderHook(() => {
    const view: string = useView((from) => shown.push(from));
    return view;
  });
  await new Promise((done) => setTimeout(done));

  window.location.hash = 'key/one';
  rerender();
  expect(result.current).toBe('');

  await waitFor(() => expect(result.current).toBe('one'));
  expect(new Set(shown)).toEqual(new Set(['']));
});
