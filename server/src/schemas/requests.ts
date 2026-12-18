import { z } from 'zod';
import { supportedModels } from '../resource-integrity.ts';

export const studentModels = supportedModels;
const boundedText = (max: number) => z.string().trim().refine(value => value.length > 0 && value.length <= max);

export const studentRequest = z.strictObject({ model: z.enum(studentModels), prompt: boundedText(8000) });
export const revisionRequest = studentRequest.extend({
  studentOutput: boundedText(16000),
  feedback: boundedText(4000),
});

export type StudentRequest = z.infer<typeof studentRequest>;
export type RevisionRequest = z.infer<typeof revisionRequest>;
