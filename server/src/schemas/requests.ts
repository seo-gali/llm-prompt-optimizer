import { z } from 'zod';
import { isModelId } from '../resource-integrity.ts';

const boundedText = (max: number) => z.string().trim().refine(value => value.length > 0 && value.length <= max);

export const studentRequest = z.strictObject({ model: z.string().refine(isModelId), prompt: boundedText(8000) });
export type StudentRequest = z.infer<typeof studentRequest>;
