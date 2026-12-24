import { BufferGeometry, Camera, Float32BufferAttribute, Mesh, NoBlending, ShaderMaterial } from 'three';
import { FULLSCREEN_VERTEX } from './glsl.js';

const triangle = new BufferGeometry();
triangle.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const camera = new Camera();
const mesh = new Mesh(triangle);
mesh.frustumCulled = false;

/** One full-screen step of the pipeline: a fragment shader drawn over the whole target. */
export class Pass {
    constructor(uniforms, fragment, defines = {}) {
        this.u = uniforms;
        this.material = new ShaderMaterial({
            uniforms, defines, vertexShader: FULLSCREEN_VERTEX, fragmentShader: `varying vec2 uv0;\n${fragment}`,
            depthTest: false, depthWrite: false, blending: NoBlending,
        });
    }

    define(defines) {
        this.material.defines = defines;
        this.material.needsUpdate = true;
    }

    run(renderer, target) {
        mesh.material = this.material;
        renderer.setRenderTarget(target);
        renderer.render(mesh, camera);
    }
}
