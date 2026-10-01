import katex from 'katex';

export function Math({ children }: { children: string }) {
  const parts = children.split(/(\$[^$]+\$)/g);
  return <>{parts.map((part, index) => part.startsWith('$') && part.endsWith('$')
    ? <span key={index} dangerouslySetInnerHTML={{ __html: katex.renderToString(part.slice(1, -1), { throwOnError: false, output: 'html' }) }} />
    : <span key={index}>{part}</span>)}</>;
}
