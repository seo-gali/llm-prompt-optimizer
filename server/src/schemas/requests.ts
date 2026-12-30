import { z } from 'zod';
import { isModelId } from '../resource-integrity.ts';

const boundedText = (max: number, min = 1) => z.string().trim().refine(value => value.length >= min && value.length <= max);

export const studentRequest = z.strictObject({ model: z.string().refine(isModelId), prompt: boundedText(8000) });
export const revisionRequest = studentRequest.extend({
  studentOutput: boundedText(16000),
  // 비어 있으면 상위 모델이 결과에서 문제를 찾음
  feedback: boundedText(4000, 0),
});

export type StudentRequest = z.infer<typeof studentRequest>;
export type RevisionRequest = z.infer<typeof revisionRequest>;
