import { memo } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { keepHtmlBlocks } from './keepHtmlBlocks';
import { nestHeadings } from './nestHeadings';

/**
 * Untrusted Markdown as React elements. react-markdown keeps HTML as text, and only the
 * elements below could reach outside the page.
 */
const COMPONENTS: Components = {
  a: ({ href, children, node }) =>
    // The arrow back from a footnote would lead nowhere: anchors are not links here.
    node?.properties.dataFootnoteBackref !== undefined ? null : href &&
      /^https?:\/\//i.test(href) ? (
      <a href={href} target="_blank" rel="noreferrer noopener">
        {children}
        <span className="visually-hidden"> (opens in a new tab)</span>
      </a>
    ) : (
      children
    ),
  img: ({ alt }) => <span>Image: {alt || 'no description'}</span>,
  input: ({ checked }) => <span>{checked ? '☑' : '☐'}</span>,
  table: ({ children }) => (
    // biome-ignore lint/a11y/useSemanticElements: not a form group, only a scrolling box.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to scroll it.
    <div className="scroll" role="group" aria-label="Table" tabIndex={0}>
      <table>{children}</table>
    </div>
  ),
  // biome-ignore lint/a11y/noNoninteractiveTabindex: the keyboard has to scroll it.
  pre: ({ children }) => <pre tabIndex={0}>{children}</pre>,
};

/** Memoized: every scan redraws the detail, and a long document takes a while. */
export const SkillMarkdown = memo(function SkillMarkdown({ text }: { text: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm, keepHtmlBlocks]}
      remarkRehypeOptions={{
        footnoteLabelProperties: { className: ['visually-hidden'] },
      }}
      rehypePlugins={[nestHeadings]}
      components={COMPONENTS}
    >
      {text}
    </Markdown>
  );
});
