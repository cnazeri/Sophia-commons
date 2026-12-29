// Ask > Report (owner, 2026-12-23): Google Play's AI-generated content policy needs a way to flag an answer
// inside the app. A report goes to the Send feedback inbox (app_feedback, 2,000 characters at most) with the
// question and the answer, so the owner can see what went wrong. Nothing else about Ask is stored.

const MAX = 2000;
const HEAD = '[Ask report]';
const Q_MAX = 600; // a long question keeps its start and leaves the rest of the room for the answer

export function reportMessage(question: string, answer: string): string {
  const q = question.trim().slice(0, Q_MAX);
  const start = `${HEAD}\nQuestion: ${q}\n\nAnswer: `;
  return (start + answer.trim()).slice(0, MAX);
}
