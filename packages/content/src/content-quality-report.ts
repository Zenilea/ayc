import type { Question, Stimulus } from './schema';
import { noteEchoSimilarityScores } from './scoring-note-template-rules';

export function logNoteEchoSimilarityDistribution(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): void {
  const echoScores = noteEchoSimilarityScores(questions, stimuli);
  for (const kind of ['acceptable', 'unacceptable'] as const) {
    const scores = echoScores
      .filter((score) => score.kind === kind)
      .map((score) => score.similarity);
    const bins = [0, 0, 0, 0, 0];
    for (const score of scores) {
      const bin = Math.min(4, Math.floor(score * 5));
      bins[bin]!++;
    }
    console.log(
      `${course}: note-echo ${kind} similarity distribution ` +
        `(0-.2, .2-.4, .4-.6, .6-.8, .8-1): ` +
        `${bins.join(', ')} of ${scores.length}`,
    );
  }
}
