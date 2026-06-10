/**
 * Epsilon & precision policy (REQUIREMENTS §5.3).
 *
 * ⚠ MIRRORED VERBATIM in src/shaders/common.wgsl — any change here must be
 * applied there in the same commit (pairing rule §5.4).
 *
 * CPU runs f64, GPU runs f32: all parity comparisons use relative tolerance
 * ~1e-3, never equality.
 */

/** Minimum accepted hit t — rejects self-intersection at the ray origin. */
export const EPS_T = 1e-4

/** Secondary-ray origin offset: origin = hit + N * EPS_OFFSET. */
export const EPS_OFFSET = 1e-3

/** Maximum ray distance — caps marching; scene is room-scale (~20 units). */
export const MAX_RAY_DIST = 1000
