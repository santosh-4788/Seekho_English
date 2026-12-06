/**
 * Typed-answer checking for practice items. Deliberately simple and predictable: the learner's text must match the
 * model answer or one of the listed alternatives after normalising case, spacing, curly quotes and end punctuation.
 * The UI always shows the model answer too, so a near-miss is easy to see.
 */
export function normaliseAnswer(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*([,;:!?.])\s*/g, '$1 ')       // consistent spacing around punctuation
    .trim()
    .replace(/^["']|["']$/g, '')                // quotes around the whole answer don't matter
    .trim()
    .replace(/[.!?。।\s]+$/u, '')               // nor does final punctuation
    .trim()
}
// Keep identical to backend Grading.Normalise — both run learning-content/tools/grading-vectors.json.

export function isCorrect(input: string, answer: string, accept: string[] = []): boolean {
  const n = normaliseAnswer(input)
  if (!n) return false
  return [answer, ...accept].some((a) => normaliseAnswer(a) === n)
}

export const scorePercent = (score: number, max: number) => (max <= 0 ? 0 : Math.round((100 * score) / max))
