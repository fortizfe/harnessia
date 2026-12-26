import { Component, type ReactNode } from 'react';

interface Props {
  text: string;
  children: ReactNode;
}

/**
 * Shows the document as written if it cannot be formatted: untrusted Markdown nested
 * deep enough overflows the stack, and that would otherwise blank the whole panel.
 */
export class MarkdownBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <>
        <p className="problem">
          This document cannot be formatted. Here it is as written.
        </p>
        <pre className="wrap">{this.props.text}</pre>
      </>
    );
  }
}
