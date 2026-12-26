interface Node {
  type: string;
  children?: Node[];
  data?: { hProperties: { className: string[] } };
}

/** Where HTML is a block of its own, not part of a line of text. */
const BLOCK_PARENTS = ['root', 'blockquote', 'listItem', 'footnoteDefinition'];

/** A remark plugin: a block of HTML is shown as code, so that it keeps its lines. */
export function keepHtmlBlocks() {
  return (tree: Node) => {
    const visit = (node: Node) => {
      for (const child of node.children ?? []) {
        if (child.type === 'html' && BLOCK_PARENTS.includes(node.type)) {
          child.type = 'code';
          child.data = { hProperties: { className: ['html'] } };
        }
        visit(child);
      }
    };
    visit(tree);
  };
}
