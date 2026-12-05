declare module "solc" {
  /** solc-js standard JSON entrypoint. Returns a JSON string. */
  export function compile(input: string): string;
  const _default: { compile: typeof compile };
  export default _default;
}
