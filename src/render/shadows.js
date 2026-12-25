// The shadow of the hero's torch: sharp where something stands on the floor, softer the further it
// falls, as a flame's shadow is. three.js's own filter has one softness for all of it; this one
// first looks how far away whatever blocks the light is, and widens the filter to match (percentage
// closer soft shadows). Each pixel turns its samples its own way and the temporal pass smooths the
// grain, so levels without one keep three.js's filter.
import { ShaderChunk } from 'three';

export const shadowFrame = {
    whFlame: { value: 0 }, // how wide the flame is, in metres; 0 for three.js's filter
};

const SOFT = /* glsl */ `
  uniform float whFlame;
  float whSoftShadow(sampler2D map, vec3 dir, float dp, float far, float texel) {
    float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy + whTick * 5.588238, vec2(0.06711056, 0.00583715))));
    vec3 side = normalize(cross(dir, abs(dir.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), up = cross(dir, side);
    float metres = max(dp * far, 0.05);
    // The widest shadow edge that could reach here, as an angle seen from the flame.
    float widest = min(whFlame / 0.4, 0.16);
    float blocked = 0.0, count = 0.0;
    for (int k = 0; k < 8; k++) {
      float r = sqrt((float(k) + 0.5) / 8.0) * widest, a = float(k) * 2.3999632 + turn;
      float d = unpackRGBAToDepth(texture2D(map, cubeToUV(normalize(dir + (side * cos(a) + up * sin(a)) * r), texel)));
      if (d < dp - 0.01 - r * 0.35 * dp) { blocked += d; count += 1.0; }
    }
    if (count < 0.5) return 1.0;
    float near = max(blocked / count * far, 0.05);
    float wide = clamp(whFlame * (metres - near) / (near * metres), texel * 2.0, widest);
    float light = 0.0;
    for (int k = 0; k < 14; k++) {
      float r = sqrt((float(k) + 0.5) / 14.0) * wide, a = float(k) * 2.3999632 + turn;
      light += texture2DCompare(map, cubeToUV(normalize(dir + (side * cos(a) + up * sin(a)) * r), texel), dp - r * 0.35 * dp);
    }
    return light / 14.0;
  }`;

/** three.js's shadow code for the fragment shader, with the filter above in it. */
export function softShadowCode(swap) {
    const code = swap(ShaderChunk.shadowmap_pars_fragment, 'float getPointShadow(', `${SOFT}\n\tfloat getPointShadow(`);
    return swap(code, 'vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );', `vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );
			if (whFlame > 0.0) return mix(1.0, whSoftShadow(shadowMap, bd3D, dp, shadowCameraFar, texelSize.y), shadowIntensity);`);
}
