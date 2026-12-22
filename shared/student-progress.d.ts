export type StudentProgress =
  | { stage: 'checking' | 'waiting' }
  | { stage: 'registering' | 'verifying'; percent: number }
  | { stage: 'generating'; characters: number };

export type ProgressHandler = (progress: StudentProgress) => void;
