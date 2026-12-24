// Shader helpers shared by the baked textures, the environment and the screen passes.
export const NOISE = /* glsl */ `
  uvec3 pcg3(uvec3 v) {
    v = v * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    return v;
  }
  vec3 hash3(vec3 p) { return vec3(pcg3(uvec3(ivec3(p)))) * (1.0 / 4294967295.0); }

  float noise3(vec3 p) {
    vec3 i = floor(p), f = p - i;
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float n = 0.0;
    for (int k = 0; k < 8; k++) {
      vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1);
      vec3 w = mix(1.0 - u, u, o);
      n += w.x * w.y * w.z * dot(hash3(i + o + 64.0) * 2.0 - 1.0, f - o);
    }
    return n;
  }
  float fbm3(vec3 p, int octaves) {
    float a = 0.5, s = 0.0;
    for (int k = 0; k < octaves; k++) { s += a * noise3(p); p = p * 2.03 + 17.1; a *= 0.5; }
    return s;
  }

  // Repeats every 'period' cells, so the texture tiles without a seam.
  float tileNoise(vec2 p, vec2 period, float seed) {
    vec2 i = floor(p), f = p - i;
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float n = 0.0;
    for (int k = 0; k < 4; k++) {
      vec2 o = vec2(k & 1, k >> 1);
      vec2 w = mix(1.0 - u, u, o);
      n += w.x * w.y * dot(hash3(vec3(mod(i + o, period), seed)).xy * 2.0 - 1.0, f - o);
    }
    return n;
  }
  float tileFbm(vec2 uv, vec2 period, int octaves, float seed) {
    float a = 0.5, s = 0.0;
    for (int k = 0; k < octaves; k++) { s += a * tileNoise(uv * period, period, seed + float(k)); period *= 2.0; a *= 0.5; }
    return s;
  }
  // x: distance to the nearest point, y: to the second nearest, z: a random number for the cell.
  vec3 tileCells(vec2 uv, float period, float seed) {
    vec2 p = uv * period, i = floor(p), f = p - i;
    vec3 best = vec3(9.0, 9.0, 0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(x, y);
      vec3 h = hash3(vec3(mod(i + o, period), seed));
      float d = length(o + h.xy - f);
      if (d < best.x) best = vec3(d, best.x, h.z);
      else if (d < best.y) best.y = d;
    }
    return best;
  }`;

/** A single triangle that covers the screen. */
export const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 uv0;
  void main() { uv0 = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
