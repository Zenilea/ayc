/** Return whether a JSON file in a course bank contains questions. */
export function isQuestionDataFile(fileName: string): boolean {
  return fileName.endsWith('.json') && fileName !== 'stimuli.json';
}
