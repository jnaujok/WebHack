// The dungeon's surroundings as a high dynamic range image: a vaulted stone chamber with torches in
// brackets around it, drawn once by the graphics card into a cube map and filtered for image based
// lighting. Every physically based surface is lit by it and reflects it. The image is neutral; each
// floor's own colours (depth-bands.js) tint it as the hero walks between the dark and torch-lit rooms.
import { BackSide, CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, WebGLCubeRenderTarget } from 'three';
import { NOISE } from './glsl.js';

const CHAMBER = /* glsl */ `
  ${NOISE}
  varying vec3 d;
  void main() {
    vec3 r = normalize(d);
    float h = r.y;
    // Blotchy masonry, in courses.
    float stone = 0.8 + 0.55 * fbm3(r * 5.0 + 3.0, 4);
    float course = smoothstep(0.42, 0.5, abs(fract(h * 7.0) - 0.5));
    float wall = smoothstep(-0.6, -0.2, h) * (1.0 - smoothstep(0.3, 0.75, h));
    vec3 c = vec3(0.62) * stone * (1.0 - 0.3 * course * wall);
    c *= mix(0.75, 1.3, wall);                       // the walls catch the most light
    c *= mix(1.0, 0.35, smoothstep(0.45, 0.95, h));  // the vault is lost in the dark
    c *= mix(1.0, 0.8, smoothstep(-0.5, -1.0, h));   // and the floor under your feet is in your own shadow
    // A dark doorway, so not every direction reflects the same.
    float az = atan(r.z, r.x);
    c *= 1.0 - 0.8 * smoothstep(0.32, 0.22, abs(az - 2.3)) * smoothstep(0.28, 0.2, abs(h + 0.12));
    // Torches in brackets: small and far brighter than anything else, with the glow they throw on the wall.
    for (int k = 0; k < 5; k++) {
      float a = float(k) * 1.2566 + 0.4;
      vec3 t = normalize(vec3(cos(a), 0.2 + 0.07 * sin(float(k) * 2.1), sin(a)));
      float s = max(0.0, dot(r, t));
      c += vec3(1.0, 0.66, 0.34) * (pow(s, 700.0) * 45.0 + pow(s, 48.0) * 1.5 + pow(s, 7.0) * 0.3);
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

/** How bright the image is on average, in its own units: the pipeline divides by it. */
export const ENVIRONMENT_MEAN = 0.85;

export class Environment {
    constructor() {
        this.texture = null;
        this.filtered = null;
    }

    /** Draw and filter the image. Needed again if the browser takes the graphics context away. */
    bake(renderer, size = 256) {
        const cube = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
        const material = new ShaderMaterial({
            side: BackSide, depthTest: false, depthWrite: false,
            vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: CHAMBER,
        });
        const room = new Mesh(new SphereGeometry(10, 32, 16), material);
        const scene = new Scene();
        scene.add(room);
        new CubeCamera(1, 100, cube).update(renderer, scene);

        const pmrem = new PMREMGenerator(renderer);
        this.filtered?.dispose();
        this.filtered = pmrem.fromCubemap(cube.texture);
        this.texture = this.filtered.texture;
        pmrem.dispose();
        cube.dispose();
        room.geometry.dispose();
        material.dispose();
        renderer.setRenderTarget(null);
        return this.texture;
    }
}
