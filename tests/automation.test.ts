import { expect, test } from 'vitest';
import { readCallback, shortcutUrl } from '../src/lib/shortcuts';
import { safeLink } from '../src/pages/Media';

const id = '123e4567-e89b-12d3-a456-426614174000';
test('shortcut names and input are encoded, with callbacks', () => {
  const url = shortcutUrl('JARVIS Timer', '25 & more', id, 'https://x.app');
  expect(url).toContain('name=JARVIS%20Timer&input=text&text=25%20%26%20more&x-success=');
  expect(decodeURIComponent(url)).toContain(`https://x.app/?run=${id}&outcome=success#/automation`);
  expect(shortcutUrl('A', '', id, 'https://x.app')).not.toContain('input=');
});
test('only a real callback changes a run', () => {
  expect(readCallback('')).toBeNull();
  expect(readCallback('?run=abc&outcome=success')).toBeNull();
  expect(readCallback(`?run=${id}&outcome=success&result=ok`)?.status).toBe('confirmed');
  expect(readCallback(`?run=${id}&outcome=error&errorMessage=No%20shortcut`)).toMatchObject({ status: 'failed', detail: 'Shortcuts reported an error: No shortcut' });
});
test('script links are refused', () => {
  expect(safeLink('javascript:alert(1)')).toBe(false);
  expect(safeLink('https://open.spotify.com/playlist/x')).toBe(true);
});
