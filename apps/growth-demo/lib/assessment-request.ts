import type { AssessmentInput } from './appwrite';

export type AssessmentRequest = { key: string; input: AssessmentInput };

/** An unconfirmed write may already exist on the server. Retry its ID until the form changes. */
export function prepareAssessmentRequest(previous: AssessmentRequest | null, input: Omit<AssessmentInput, 'id'>): AssessmentRequest {
  const key = JSON.stringify(input);
  return previous?.key === key ? previous : { key, input: { ...input, id: crypto.randomUUID() } };
}
