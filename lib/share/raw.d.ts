/** Files imported as text: the bundler rule is in next.config.ts, and vitest does the same by itself. */
declare module '*?raw' {
  const text: string
  export default text
}
