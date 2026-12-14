/**
 * Lightweight zero-dependency WebGL capability probe so App.tsx can keep
 * Three.js strictly code-split via React.lazy() and safely fall back to 2D
 * in jsdom tests or GPU-disabled environments.
 */
export function detectWebGLSupport(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (
    typeof window.WebGL2RenderingContext === "undefined" &&
    typeof window.WebGLRenderingContext === "undefined"
  ) {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    return Boolean(gl);
  } catch {
    return false;
  }
}
