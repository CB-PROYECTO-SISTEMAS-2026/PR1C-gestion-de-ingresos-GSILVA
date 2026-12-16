/** Comprobación rápida y síncrona (sin descargar three.js): sin WebGL no se intenta montar ninguna escena 3D. */
export const canUseWebGL = () => typeof window !== 'undefined' && 'WebGLRenderingContext' in window;
