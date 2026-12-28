import { visit } from 'unist-util-visit';

// Supply the edition at compile time, without overriding an author's language.
export default function remarkComponentLanguage() {
  return (tree, file) => {
    const lang = file.data.astro?.frontmatter?.lang;
    if (!lang) return;
    visit(tree, 'mdxJsxFlowElement', node => {
      if (node.name !== 'Slideshow' || node.attributes.some(attr => attr.name === 'lang')) return;
      node.attributes.push({ type: 'mdxJsxAttribute', name: 'lang', value: lang });
    });
  };
}
