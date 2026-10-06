import { Math } from './Math';

/** Render plain lesson copy as separate paragraphs with support for inline math. */
export function LessonText({ text }: { text: string }) {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <div className="min-w-0 space-y-4 leading-7 [overflow-wrap:anywhere]">
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="min-w-0 break-words">
          <Math>{paragraph}</Math>
        </p>
      ))}
    </div>
  );
}
