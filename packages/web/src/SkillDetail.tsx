import type { Skill } from '@harnessia/core';
import { useEffect, useRef } from 'react';
import { sessionKey } from './api';
import { MarkdownBoundary } from './MarkdownBoundary';
import { Skeleton } from './Skeleton';
import { SkillMarkdown } from './SkillMarkdown';
import { SkillPaths } from './SkillPaths';
import { SkillSource } from './SkillSource';
import { useSkillDocument } from './useSkillDocument';

interface Props {
  id: string;
  /** Missing when the last scan no longer has it. */
  skill?: Skill;
  /** The view it was opened from, as `useView` gives it. */
  back: string;
  scannedAt: string;
}

export function SkillDetail({ id, skill, back, scannedAt }: Props) {
  const { document: content, error, gone, retry } = useSkillDocument(id, scannedAt);
  const title = useRef<HTMLHeadingElement>(null);
  const found = gone ? undefined : skill;
  const name = found?.name;

  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus();
  }, []);

  useEffect(() => {
    if (!name) return;
    window.document.title = `${name} · Harnessia`;
    return () => {
      window.document.title = 'Harnessia';
    };
  }, [name]);

  return (
    <article className="detail">
      <a className="back" href={`#${sessionKey()}${back && `/${back}`}`}>
        <span aria-hidden="true">‹ </span>Back to{' '}
        {back === 'skills' ? 'skills' : 'repositories'}
      </a>
      <h2 ref={title} tabIndex={-1}>
        {found ? found.name : 'This skill is no longer there.'}
      </h2>
      {found && (
        <>
          <SkillSource skill={found} />
          <SkillPaths skill={found} />
          {error && (
            <div className="error" role="alert">
              <p>{error}</p>
              <button type="button" onClick={retry}>
                Retry
              </button>
            </div>
          )}
          {!content && !error && <Skeleton />}
          {content && (
            <>
              {content.invalidYaml && (
                <p className="problem">The YAML frontmatter is not valid.</p>
              )}
              {content.metadata !== undefined && (
                <>
                  <h3>Metadata</h3>
                  <pre className="wrap">{content.metadata}</pre>
                </>
              )}
              <h3>SKILL.md</h3>
              <div className="document">
                <MarkdownBoundary key={content.body} text={content.body}>
                  <SkillMarkdown text={content.body} />
                </MarkdownBoundary>
              </div>
            </>
          )}
        </>
      )}
    </article>
  );
}
