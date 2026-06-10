// trace.wgsl — compute entry. Feature 07: iterative bounce loop with
// energy-conserving throughput + Schlick Fresnel, and progressive
// accumulation into a storage BUFFER (read_write storage textures are
// forbidden for rgba16float in core WebGPU — REQUIREMENTS §3).
//
// Quality split (§9): moving = 1 spp / few bounces / frozen RNG;
// idle = jittered AA + area-light sampling, more bounces, running mean.

@group(2) @binding(0) var outTex: texture_storage_2d<rgba16float, write>;
@group(2) @binding(1) var<storage, read_write> accum: array<vec4f>;

const PI: f32 = 3.14159265358979;
// Small constant ambient floor (REQUIREMENTS §6 lighting model).
const AMBIENT: f32 = 0.03;
// Mirror chain continues while roughness is below this.
const MIRROR_ROUGHNESS_MAX: f32 = 0.2;
// Early-out when reflection throughput drops below this.
const MIN_THROUGHPUT: f32 = 0.02;

const SKY_HORIZON = vec3f(0.20, 0.19, 0.18);
const SKY_ZENITH = vec3f(0.05, 0.09, 0.17);
// Hit-t grayscale normalization span (mode 3).
const HIT_T_SPAN: f32 = 30.0;

fn skyColor(dir: vec3f) -> vec3f {
  let t = clamp(dir.y, 0.0, 1.0);
  return mix(SKY_HORIZON, SKY_ZENITH, t);
}

// Flat per-object color for prim-ID mode: golden-ratio hue wheel → RGB.
fn primIdColor(i: u32) -> vec3f {
  let hue = fract(f32(i) * 0.61803398875 + 0.137);
  let h6 = hue * 6.0;
  let r = clamp(abs(h6 - 3.0) - 1.0, 0.0, 1.0);
  let g = clamp(2.0 - abs(h6 - 2.0), 0.0, 1.0);
  let b = clamp(2.0 - abs(h6 - 4.0), 0.0, 1.0);
  return vec3f(r, g, b) * 0.85 + vec3f(0.1);
}

fn lightIndexAt(i: u32) -> u32 {
  if (i == 0u) {
    return lights.y;
  }
  if (i == 1u) {
    return lights.z;
  }
  return lights.w;
}

fn maxComponent(v: vec3f) -> f32 {
  return max(v.x, max(v.y, v.z));
}

// --- Analytic beam glow (F08, REQUIREMENTS §3) -------------------------------
// k/(1 + d²·falloff) by closest distance between the view-ray segment and
// each beam segment — cheap (≤16), and because it runs per bounce the glow
// appears INSIDE reflections. No post-process bloom.

const GLOW_K: f32 = 0.012;
const GLOW_FALLOFF: f32 = 50.0;

// Squared closest distance between segments A1–B1 and A2–B2 (Ericson 5.1.9).
fn segSegDistanceSq(a1: vec3f, b1: vec3f, a2: vec3f, b2: vec3f) -> f32 {
  let d1 = b1 - a1;
  let d2 = b2 - a2;
  let r = a1 - a2;
  let a = dot(d1, d1);
  let e = dot(d2, d2);
  let f = dot(d2, r);
  let c = dot(d1, r);
  let b = dot(d1, d2);
  let denom = a * e - b * b;

  var s = 0.0;
  if (denom > 1e-12) {
    s = clamp((b * f - c * e) / denom, 0.0, 1.0);
  }
  var t = 0.0;
  if (e > 1e-12) {
    t = (b * s + f) / e;
  } else {
    // Degenerate second segment (a point): closest point on segment 1 to it
    // (F08 review finding — latent until a near-zero-length beam exists).
    s = clamp(-c / max(a, 1e-12), 0.0, 1.0);
  }
  if (t < 0.0) {
    t = 0.0;
    s = clamp(-c / max(a, 1e-12), 0.0, 1.0);
  } else if (t > 1.0) {
    t = 1.0;
    s = clamp((b - c) / max(a, 1e-12), 0.0, 1.0);
  }
  let p1 = a1 + d1 * s;
  let p2 = a2 + d2 * t;
  let diff = p1 - p2;
  return dot(diff, diff);
}

fn beamGlow(rayOrigin: vec3f, rayDir: vec3f, tMax: f32) -> vec3f {
  var glow = vec3f(0.0);
  let nb = frame.info.w;
  let rayEnd = rayOrigin + rayDir * tMax;
  for (var j = 0u; j < nb; j++) {
    let p = prims[BEAM_SLOT_START + j];
    let dsq = segSegDistanceSq(rayOrigin, rayEnd, p.data0.xyz, p.data1.xyz);
    let mat = materials[p.info.y];
    glow += mat.emissive.rgb * mat.emissive.w * GLOW_K / (1.0 + dsq * GLOW_FALLOFF);
  }
  return glow;
}

// Lambert direct lighting: albedo/π · max(0,N·L) · radiance · 1/d² ·
// visibility, one shadow ray per light from the EPS_OFFSET-shifted origin.
// While accumulating (jitter == 1) the light position is area-sampled —
// soft shadows converge over frames.
fn directLight(p: vec3f, n: vec3f, albedo: vec3f, selfIdx: u32, rng: ptr<function, u32>) -> vec3f {
  var sum = vec3f(0.0);
  let count = lights.x;
  let jitter = frame.quality.z == 1u;
  for (var li = 0u; li < count; li++) {
    let lightIdx = lightIndexAt(li);
    if (lightIdx == selfIdx) {
      continue;
    }
    var lc: vec3f;
    if (jitter) {
      lc = lightSamplePoint(lightIdx, rngNext(rng), rngNext(rng));
    } else {
      lc = primCenter(lightIdx);
    }
    let toLight = lc - p;
    let d2 = dot(toLight, toLight);
    let d = sqrt(d2);
    let l = toLight / d;
    let ndotl = dot(n, l);
    if (ndotl <= 0.0) {
      continue;
    }
    // Shadow ray: exclude the light prim itself; cap tMax short of the
    // light so geometry BEHIND the light can never occlude.
    let shadowOrigin = p + n * EPS_OFFSET;
    let sh = sceneNearestHitEx(Ray(shadowOrigin, l), EPS_T, d - EPS_OFFSET, lightIdx);
    if (sh.hit) {
      continue;
    }
    let lightMat = materials[prims[lightIdx].info.y];
    let radiance = lightMat.emissive.rgb * lightMat.emissive.w;
    sum += albedo / PI * ndotl * radiance / d2;
  }
  return sum;
}

// Iterative bounce loop (WGSL has no recursion): deterministic perfect-mirror
// chain with a throughput accumulator. No surface adds energy except
// emissives (energy conservation, REQUIREMENTS §6).
fn renderBeauty(primary: Ray, rng: ptr<function, u32>) -> vec3f {
  var ray = primary;
  var radiance = vec3f(0.0);
  var throughput = vec3f(1.0);
  let maxBounces = frame.quality.x;

  for (var bounce = 0u; bounce <= maxBounces; bounce++) {
    let hit = sceneNearestHit(ray, EPS_T, MAX_RAY_DIST);

    // Analytic beam glow along this view segment — per bounce, so the halo
    // shows up inside mirror reflections too.
    var glowT = MAX_RAY_DIST;
    if (hit.hit) {
      glowT = hit.t;
    }
    radiance += throughput * beamGlow(ray.origin, ray.dir, glowT);

    if (!hit.hit) {
      radiance += throughput * skyColor(ray.dir);
      break;
    }

    let prim = prims[hit.primIndex];
    let mat = materials[prim.info.y];
    let albedo = mat.albedoRoughness.rgb;
    let roughness = mat.albedoRoughness.w;
    let metallic = mat.params.x;
    let p = ray.origin + hit.t * ray.dir;

    // Emission — with gentle pulses on the gameplay markers (F10 R3):
    // EMITTER (bit 2) breathes; RECEIVER (bit 4) pulses when lit (won).
    var emissiveScale = 1.0;
    if ((prim.info.z & 2u) != 0u) {
      emissiveScale = 0.85 + 0.15 * sin(frame.up.w * 3.0);
    } else if ((prim.info.z & 4u) != 0u) {
      emissiveScale = 0.8 + 0.2 * sin(frame.up.w * 2.5);
    }
    radiance += throughput * mat.emissive.rgb * mat.emissive.w * emissiveScale;

    // Selection feedback (F09 R3): pulsing emissive tint on SELECTED prims
    // (bit 32). Screen-space outlines are awkward in a pure ray tracer.
    if ((prim.info.z & 32u) != 0u) {
      let pulse = 0.55 + 0.45 * sin(frame.up.w * 5.0);
      radiance += throughput * vec3f(0.25, 0.55, 1.0) * (0.6 * pulse);
    }

    let isMirror = roughness < MIRROR_ROUGHNESS_MAX;
    if (isMirror && bounce < maxBounces) {
      // Schlick Fresnel: F0 = 0.04 dielectric, F0 = albedo metal.
      let cosTheta = max(0.0, -dot(ray.dir, hit.normal));
      let f0 = mix(vec3f(0.04), albedo, metallic);
      let fresnel = f0 + (vec3f(1.0) - f0) * pow(1.0 - cosTheta, 5.0);

      // The non-reflected share shades diffusely (metals have ~no diffuse).
      let baseWeight = (1.0 - maxComponent(fresnel)) * (1.0 - metallic);
      if (baseWeight > 0.0) {
        let base = AMBIENT * albedo + directLight(p, hit.normal, albedo, hit.primIndex, rng);
        radiance += throughput * baseWeight * base;
      }

      throughput *= fresnel;
      if (maxComponent(throughput) < MIN_THROUGHPUT) {
        break;
      }
      ray = Ray(p + hit.normal * EPS_OFFSET, reflect(ray.dir, hit.normal));
      continue;
    }

    // Diffuse surface (or bounce budget exhausted): shade and terminate.
    let base = AMBIENT * albedo + directLight(p, hit.normal, albedo, hit.primIndex, rng);
    radiance += throughput * base;
    break;
  }
  return radiance;
}

fn shadeDebug(ray: Ray, hit: SceneHit, mode: u32, rng: ptr<function, u32>) -> vec3f {
  if (!hit.hit) {
    if (mode == MODE_NORMALS) {
      return skyColor(ray.dir);
    }
    return vec3f(0.0);
  }
  if (mode == MODE_NORMALS) {
    return hit.normal * 0.5 + vec3f(0.5);
  }
  if (mode == MODE_PRIM_ID) {
    return primIdColor(hit.primIndex);
  }
  if (mode == MODE_HIT_T) {
    return vec3f(clamp(hit.t / HIT_T_SPAN, 0.0, 1.0));
  }
  let prim = prims[hit.primIndex];
  let mat = materials[prim.info.y];
  let albedo = mat.albedoRoughness.rgb;
  if (mode == MODE_ALBEDO) {
    return albedo;
  }
  // MODE_DIRECT: the honest view — direct term only, no ambient/emission.
  let p = ray.origin + hit.t * ray.dir;
  return directLight(p, hit.normal, albedo, hit.primIndex, rng);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let dims = textureDimensions(outTex);
  if (gid.x >= dims.x || gid.y >= dims.y) {
    return;
  }

  let pixelIdx = gid.y * dims.x + gid.x;
  var rng = rngInit(pixelIdx, frame.info.z);

  // Jittered AA while accumulating; exact pixel centers while moving.
  var subX = 0.5;
  var subY = 0.5;
  if (frame.quality.z == 1u) {
    subX = rngNext(&rng);
    subY = rngNext(&rng);
  }
  let ray = cameraRaySub(f32(gid.x), f32(gid.y), subX, subY);

  let mode = frame.info.y;
  var sample: vec3f;
  if (mode == MODE_BEAUTY) {
    sample = renderBeauty(ray, &rng);
  } else {
    let hit = sceneNearestHit(ray, EPS_T, MAX_RAY_DIST);
    sample = shadeDebug(ray, hit, mode, &rng);
  }

  // Progressive running mean: acc = (acc·n + sample)/(n+1). n == 0 simply
  // overwrites — moving frames and accumulation resets need no buffer clear.
  let n = frame.quality.y;
  var color = sample;
  if (n > 0u) {
    let prev = accum[pixelIdx].rgb;
    color = (prev * f32(n) + sample) / (f32(n) + 1.0);
  }
  accum[pixelIdx] = vec4f(color, 1.0);

  textureStore(outTex, vec2i(gid.xy), vec4f(color, 1.0));
}
