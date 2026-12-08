export interface ScanResult {
  errors: string[];
  warnings: string[];
  info: string[];
  files: number;
  totalBytes: number;
  largest: { file: string; bytes: number }[];
}
export function scanDist(dist: string, options?: { expectBase?: string }): ScanResult;
export const KNOWN_INERT: RegExp[];
export const TEXT_EXT: Set<string>;
