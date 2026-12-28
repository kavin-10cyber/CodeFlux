export const languageHints = {
  typescript: '// Write your TypeScript code here',
  javascript: '// Write your JavaScript code here',
  python: '# Write your Python code here',
  java: '// Write your Java code here',
  c: '// Write your C code here',
  cpp: '// Write your C++ code here',
} as const;

export type Language = keyof typeof languageHints;
