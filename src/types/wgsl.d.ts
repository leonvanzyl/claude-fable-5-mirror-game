// Vite ?raw imports for WGSL shader sources (used from Feature 03 on).
declare module '*.wgsl?raw' {
  const src: string
  export default src
}
