import katex from 'katex';

export function Math({ children }: { children: string }) {
  const parts = children.split(/(\$[^$]+\$)/g);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith('$') && part.endsWith('$') ? (
          <span
            key={index}
            className="inline-block max-w-full overflow-x-auto align-middle"
            dangerouslySetInnerHTML={{
              __html: katex.renderToString(part.slice(1, -1), {
                throwOnError: false,
                output: 'html',
                trust: false,
                maxSize: 10,
                maxExpand: 100,
              }),
            }}
          />
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}
