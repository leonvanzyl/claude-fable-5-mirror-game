// Minimal ambient declarations for the node:fs APIs used by e2e specs.
// The dev-dependency whitelist (REQUIREMENTS §2) is closed and excludes
// @types/node, so we declare exactly what we use here instead.
declare module 'node:fs' {
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function writeFileSync(path: string, data: string | Uint8Array): void
  export function readFileSync(path: string, encoding: string): string
  export function existsSync(path: string): boolean
}
