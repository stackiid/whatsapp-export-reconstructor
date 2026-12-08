/**
 * Node built-ins for tests without depending on @types/node being installed.
 * Tests run in Node under Vitest; `process.getBuiltinModule` is available in Node 22.3+.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
const proc: any = (globalThis as any).process;

export const fs: any = proc.getBuiltinModule("node:fs");
export const path: any = proc.getBuiltinModule("node:path");
export const root: string = proc.cwd();

export function readText(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

export function exists(rel: string): boolean {
  return fs.existsSync(path.join(root, rel));
}

export function walk(rel: string, accept: (file: string) => boolean = () => true): string[] {
  const out: string[] = [];
  const visit = (dir: string) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const next = `${dir}/${entry.name}`;
      if (entry.isDirectory()) visit(next);
      else if (accept(next)) out.push(next);
    }
  };
  visit(rel);
  return out.sort();
}
