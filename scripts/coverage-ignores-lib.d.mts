export declare const SCAN_EXCLUDED_PREFIXES: string[];
export declare const SCAN_EXCLUDED_FILES: Set<string>;

export type CoverageIgnoreHit = {
  key: string;
  file: string;
  line: number;
  directive: string;
  commentReason: string;
};

export declare function findCoverageIgnores(
  root: string,
): CoverageIgnoreHit[];