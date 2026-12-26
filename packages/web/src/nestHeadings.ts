interface Node {
  type: string;
  tagName?: string;
  children?: Node[];
}

/**
 * A rehype plugin: the headings of a document start at h4, under the ones of the page,
 * and go down one level at a time whatever levels it was written with.
 */
export function nestHeadings() {
  return (tree: Node) => {
    const open: number[] = [];
    const visit = (node: Node) => {
      const written = /^h([1-6])$/.exec(node.tagName ?? '')?.[1];
      if (written) {
        while (open.length > 0 && (open.at(-1) as number) >= Number(written)) open.pop();
        open.push(Number(written));
        node.tagName = `h${Math.min(3 + open.length, 6)}`;
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}
