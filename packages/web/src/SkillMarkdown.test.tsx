// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SkillMarkdown } from './SkillMarkdown';

afterEach(cleanup);

const show = (text: string) => render(<SkillMarkdown text={text} />).container;

describe('SkillMarkdown', () => {
  it('shows HTML and comments as text, without building them', () => {
    const container = show(
      '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n<!-- hidden note -->\n\na <b>bold</b> <iframe src="//evil"></iframe>',
    );

    expect(container.querySelector('script, img, iframe, b')).toBeNull();
    for (const text of ['<script>alert(1)</script>', 'onerror', 'hidden note', '<b>']) {
      expect(container.textContent).toContain(text);
    }
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'java&#x09;script:alert(1)',
    'data:text/html,x',
    'vbscript:x',
    'file:///etc/passwd',
    '//evil.example',
    '/api/scan',
    'other.md',
    '#anchor',
    'mailto:a@b.c',
  ])('keeps only the text of a link to %s', (target) => {
    const container = show(`[click](${target})`);

    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toBe('click');
  });

  it('opens web links in another tab, without saying where from', () => {
    show('[site](https://example.com) and www.example.org');

    const [first, second] = screen.getAllByRole('link');
    expect(first?.getAttribute('href')).toBe('https://example.com');
    expect(first?.textContent).toBe('site (opens in a new tab)');
    expect(first?.getAttribute('target')).toBe('_blank');
    expect(first?.getAttribute('rel')).toBe('noreferrer noopener');
    expect(second?.getAttribute('href')).toBe('http://www.example.org');
  });

  it('never loads an image and shows its description', () => {
    const container = show(
      '![a chart](https://example.com/c.png) ![](local.png) ![r][x]\n\n[x]: https://e.com/x.png',
    );

    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('Image: a chart Image: no description Image: r');
  });

  it('renders tables, code and task lists, reachable with the keyboard', () => {
    const container = show(
      '| a |\n|---|\n| 1 |\n\n```sh\nls\n```\n\n- [x] done\n- [ ] left',
    );

    expect(screen.getByRole('table')).toBeDefined();
    expect(screen.getByRole('group', { name: 'Table' }).tabIndex).toBe(0);
    expect(container.querySelector('pre')?.tabIndex).toBe(0);
    expect(container.querySelector('input')).toBeNull();
    expect(container.textContent).toContain('☑ done');
    expect(container.textContent).toContain('☐ left');
  });

  it('puts the headings below the ones of the page, without gaps', () => {
    show('## A\n\n#### B\n\n# C\n\n### D\n\n#### E\n\n##### F\n\n###### G');

    const levels = screen.getAllByRole('heading').map((h) => h.tagName);
    expect(levels).toEqual(['H4', 'H5', 'H4', 'H5', 'H6', 'H6', 'H6']);
  });
});

describe('SkillMarkdown blocks and footnotes', () => {
  it('keeps the lines of a block of HTML', () => {
    const container = show('<rules>\n- one\n- two\n</rules>\n\n- an <b>inline</b> tag');

    const blocks = container.querySelectorAll('pre');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.textContent).toBe('<rules>\n- one\n- two\n</rules>\n');
    expect(blocks[0]?.querySelector('code.html')).not.toBeNull();
    expect(container.querySelector('li')?.textContent).toBe('an <b>inline</b> tag');
  });

  it('hides the title of the footnotes and leaves no dead arrow', () => {
    const container = show('a[^1]\n\n[^1]: note');

    expect(screen.getByRole('heading', { name: 'Footnotes' }).className).toBe(
      'visually-hidden',
    );
    expect(container.textContent).not.toContain('↩');
  });
});
