import * as THREE from 'three';
// Low-resolution "3D-to-pixel" pipeline.
//  1. Scene (layers 0+1) -> rtMain (HalfFloat, depth) at logical res + 2px margin
//  2. Solid geometry (layer 0) with normal override -> rtNormal (+depth) for outlines
//  3. Bright-pass + separable blur at 1/2 and 1/4 res -> bloom
//  4. Final pass: texel-snapped sampling (nearest), depth/normal outlines, bloom, void fog,
//     filmic tone map, navy-lifted grade, ordered dither, vignette, sub-pixel camera offset,
//     integer upscale to the canvas.
export const LOGICAL_W = 640, LOGICAL_H = 360, MARGIN = 2;
export const PPU = 31.1127; // screen pixels per world unit horizontally (tile diamond = 44px)

const FS_QUAD = new THREE.PlaneGeometry(2, 2);
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy,0.,1.); }`;

export class Pipeline {
  constructor(canvas) {
    this.canvas = canvas;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }));
    r.setPixelRatio(1); r.autoClear = false;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.BasicShadowMap;
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.W = LOGICAL_W + MARGIN * 2; this.H = LOGICAL_H + MARGIN * 2;
    const opt = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType };
    this.rtMain = new THREE.WebGLRenderTarget(this.W, this.H, { ...opt, depthTexture: new THREE.DepthTexture(this.W, this.H) });
    this.rtNormal = new THREE.WebGLRenderTarget(this.W, this.H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(this.W, this.H) });
    // character mask (R = hero, G = enemies/NPCs) with its own depth: exterior outlines, rim light, x-ray
    this.rtMask = new THREE.WebGLRenderTarget(this.W, this.H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(this.W, this.H) });
    this.maskHero = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    // hero-only depth: lets the final pass show Rook through ANY occluder (walls, bosses, enemies), which the shared mask can't
    this.rtHero = new THREE.WebGLRenderTarget(this.W, this.H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(this.W, this.H) });
    this.maskOther = new THREE.ShaderMaterial({ uniforms: { uId: { value: 1 } }, vertexShader: `#include <common>\n#include <skinning_pars_vertex>\nvoid main(){ \n#include <begin_vertex>\n#include <project_vertex>\n }`, fragmentShader: `uniform float uId; void main(){ gl_FragColor = vec4(0., uId, 0., 1.); }` });
    const lin = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, type: THREE.HalfFloatType };
    this.bloomA = new THREE.WebGLRenderTarget(this.W >> 1, this.H >> 1, lin);
    this.bloomB = new THREE.WebGLRenderTarget(this.W >> 1, this.H >> 1, lin);
    this.bloomC = new THREE.WebGLRenderTarget(this.W >> 2, this.H >> 2, lin);
    this.bloomD = new THREE.WebGLRenderTarget(this.W >> 2, this.H >> 2, lin);
    this.normalMat = new THREE.MeshNormalMaterial();
    this.quadScene = new THREE.Scene(); this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(FS_QUAD, null); this.quad.frustumCulled = false; this.quadScene.add(this.quad);
    this.brightMat = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: { tSrc: { value: null }, uThresh: { value: 0.85 } }, fragmentShader: `
      uniform sampler2D tSrc; uniform float uThresh; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r,max(c.g,c.b)); gl_FragColor = vec4(c * smoothstep(uThresh, uThresh+0.6, l), 1.); }` });
    this.blurMat = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, fragmentShader: `
      uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
      void main(){ vec3 s = texture2D(tSrc,vUv).rgb*0.227;
        s += (texture2D(tSrc,vUv+uDir*1.385).rgb + texture2D(tSrc,vUv-uDir*1.385).rgb)*0.316;
        s += (texture2D(tSrc,vUv+uDir*3.23).rgb + texture2D(tSrc,vUv-uDir*3.23).rgb)*0.07;
        gl_FragColor = vec4(s,1.); }` });
    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: VS,
      uniforms: {
        tColor: { value: this.rtMain.texture }, tNormal: { value: this.rtNormal.texture }, tDepth: { value: this.rtNormal.depthTexture }, tMask: { value: this.rtMask.texture }, tMaskDepth: { value: this.rtMask.depthTexture }, tHeroDepth: { value: this.rtHero.depthTexture }, uOutline: { value: new THREE.Color(0x05060c) }, uHeroOutline: { value: new THREE.Color(0x05060c) }, uContrast: { value: 1.12 },
        tBloom1: { value: this.bloomB.texture }, tBloom2: { value: this.bloomD.texture },
        uRes: { value: new THREE.Vector2(this.W, this.H) }, uView: { value: new THREE.Vector2(LOGICAL_W, LOGICAL_H) },
        uOffset: { value: new THREE.Vector2() }, uDepthRange: { value: 100 }, uTime: { value: 0 },
        uBloom: { value: 1.0 }, uExposure: { value: 1.0 }, uVoid: { value: new THREE.Color(0x03050c) }, uVoidDepth: { value: 5 },
        uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(1, 1, 1) }, uVignette: { value: 0.55 }, uHurt: { value: 0 },
        uGradeShadow: { value: new THREE.Color(0x0b1424) }, uGradeHigh: { value: new THREE.Color(0xfff1df) }, uSat: { value: 1.08 }, uDither: { value: 1 },
        uChroma: { value: 0 },
        uCamPos: { value: new THREE.Vector3() }, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uHalf: { value: new THREE.Vector2() }, uNear: { value: 1 },
        uMist: { value: new THREE.Color(0x0e2a3a) }, uMistAmt: { value: 0.0 },
      },
      fragmentShader: `
      uniform sampler2D tColor, tNormal, tDepth, tBloom1, tBloom2, tMask, tMaskDepth, tHeroDepth; uniform vec3 uOutline, uHeroOutline; uniform float uContrast;
      uniform vec2 uRes, uView, uOffset; uniform float uDepthRange, uTime, uBloom, uExposure, uVoidDepth, uFlash, uVignette, uHurt, uSat, uDither, uChroma;
      uniform vec3 uVoid, uFlashColor, uGradeShadow, uGradeHigh, uCamPos, uRight, uUp, uFwd, uMist; uniform vec2 uHalf; uniform float uNear, uMistAmt;
      varying vec2 vUv;
      float bayer(vec2 p){ int x=int(mod(p.x,4.)), y=int(mod(p.y,4.)); int i=x+y*4;
        float m[16]; m[0]=0.;m[1]=8.;m[2]=2.;m[3]=10.;m[4]=12.;m[5]=4.;m[6]=14.;m[7]=6.;m[8]=3.;m[9]=11.;m[10]=1.;m[11]=9.;m[12]=15.;m[13]=7.;m[14]=13.;m[15]=5.;
        for(int k=0;k<16;k++){ if(k==i) return m[k]/16.-0.5; } return 0.; }
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.,1.); }
      void main(){
        // texel-snapped coordinate inside the margin-padded low-res buffer
        vec2 p = vUv * uView + uOffset + vec2(${MARGIN}.);
        vec2 tp = floor(p) + 0.5; vec2 uv = tp / uRes; vec2 px = 1.0 / uRes;
        vec3 col = texture2D(tColor, uv).rgb;
        if (uChroma > 0.) { col.r = texture2D(tColor, uv + vec2(px.x*uChroma,0.)).r; col.b = texture2D(tColor, uv - vec2(px.x*uChroma,0.)).b; }
        float d = texture2D(tDepth, uv).r;
        vec3 n = texture2D(tNormal, uv).rgb * 2. - 1.;
        // --- outlines ---
        float dl = texture2D(tDepth, uv - vec2(px.x,0.)).r, dr = texture2D(tDepth, uv + vec2(px.x,0.)).r;
        float du = texture2D(tDepth, uv + vec2(0.,px.y)).r, dd = texture2D(tDepth, uv - vec2(0.,px.y)).r;
        float thr = 0.35 / uDepthRange;
        float edge = 0.;
        edge = max(edge, step(thr, dl - d)); edge = max(edge, step(thr, dr - d));
        edge = max(edge, step(thr, du - d)); edge = max(edge, step(thr, dd - d));
        bool solid = d < 0.9999;
        if (solid && edge > 0.) col *= 0.38;
        else if (solid) {
          vec3 nu = texture2D(tNormal, uv + vec2(0.,px.y)).rgb*2.-1., nl = texture2D(tNormal, uv - vec2(px.x,0.)).rgb*2.-1.;
          float ne = max(1. - dot(n, nu), 1. - dot(n, nl));
          if (ne > 0.25 && abs(du - d) < thr*2.) col *= 1.32;
        }
        // --- character silhouettes: exterior 1px outline, top rim light, x-ray when occluded ---
        vec2 mk = texture2D(tMask, uv).rg; float md = texture2D(tMaskDepth, uv).r;
        float isChar = max(mk.r, mk.g) > 0.1 ? 1. : 0.;
        if (isChar > 0.5) {
          bool hidden = md > d + thr * 3.;
          if (!hidden) { // seam between two overlapping characters: darken the farther one's edge pixels
            for (int k = 0; k < 4; k++) { vec2 o = k == 0 ? vec2(px.x,0.) : k == 1 ? vec2(-px.x,0.) : k == 2 ? vec2(0.,px.y) : vec2(0.,-px.y);
              vec2 nk = texture2D(tMask, uv + o).rg; float nd2 = texture2D(tMaskDepth, uv + o).r;
              if (max(nk.r, nk.g) > 0.1 && (abs(nk.g - mk.g) > 0.02 || (nk.r > 0.5) != (mk.r > 0.5)) && nd2 < md - thr) { col = mix(col, uOutline, 0.85); break; } }
            float mUp = max(texture2D(tMask, uv + vec2(0., px.y)).r, texture2D(tMask, uv + vec2(0., px.y)).g) > 0.1 ? 1. : 0.;
            float mUp2 = max(texture2D(tMask, uv + vec2(0., px.y*2.)).r, texture2D(tMask, uv + vec2(0., px.y*2.)).g) > 0.1 ? 1. : 0.;
            if (mUp < 0.5) col = col * 1.28 + col / (max(col.r, max(col.g, col.b)) + 0.001) * 0.03;
            else if (mUp2 < 0.5) col = col * 1.1;
          }
        } else {
          float n1 = max(texture2D(tMask, uv + vec2(px.x,0.)).r, texture2D(tMask, uv + vec2(px.x,0.)).g);
          float n2 = max(texture2D(tMask, uv - vec2(px.x,0.)).r, texture2D(tMask, uv - vec2(px.x,0.)).g);
          float n3 = max(texture2D(tMask, uv + vec2(0.,px.y)).r, texture2D(tMask, uv + vec2(0.,px.y)).g);
          float n4 = max(texture2D(tMask, uv - vec2(0.,px.y)).r, texture2D(tMask, uv - vec2(0.,px.y)).g);
          if (max(max(n1,n2),max(n3,n4)) > 0.1) {
            float nd = min(min(texture2D(tMaskDepth, uv + vec2(px.x,0.)).r, texture2D(tMaskDepth, uv - vec2(px.x,0.)).r), min(texture2D(tMaskDepth, uv + vec2(0.,px.y)).r, texture2D(tMaskDepth, uv - vec2(0.,px.y)).r));
            float nR = max(max(texture2D(tMask, uv + vec2(px.x,0.)).r, texture2D(tMask, uv - vec2(px.x,0.)).r), max(texture2D(tMask, uv + vec2(0.,px.y)).r, texture2D(tMask, uv - vec2(0.,px.y)).r));
            if (nd <= d + thr * 3.) col = mix(col, nR > 0.5 ? uHeroOutline : uOutline, 0.88);
          }
        }
        // --- hero x-ray: Rook behind anything (wall, boss, enemy) -> flat crimson silhouette + 1px crimson edge ---
        /* flags resolved here, applied after the tone curve so bloom/bright occluders can't wash it out (R18) */
        float xr = 0.; { float hd = texture2D(tHeroDepth, uv).r; bool hHid = hd < 0.9999 && hd > d + thr * 0.1; /* small margin: hero depth target and scene depth share the hero's own geometry */
          bool nHero = false, nHid = false;
          for (int k = 0; k < 4; k++) { vec2 o = k == 0 ? vec2(px.x,0.) : k == 1 ? vec2(-px.x,0.) : k == 2 ? vec2(0.,px.y) : vec2(0.,-px.y); float nh = texture2D(tHeroDepth, uv + o).r;
            if (nh >= 0.9999) nHero = true; else if (nh > texture2D(tDepth, uv + o).r + thr * 0.1) nHid = true; }
          if (hHid) xr = nHero ? 2. : 1.; else if (hd >= 0.9999 && nHid) xr = 3.; }
        // --- void fog: anything far below the play surface fades into the abyss ---
        vec2 ndc = uv * 2. - 1.;
        vec3 wp = uCamPos + uRight * ndc.x * uHalf.x + uUp * ndc.y * uHalf.y + uFwd * (uNear + d * uDepthRange);
        float vf = solid ? smoothstep(-0.6, -uVoidDepth, wp.y) : 0.;
        col = mix(col, uVoid, vf * 0.94);
        // low ground mist that drifts across the play surface
        float mist = (sin(wp.x*0.35 + uTime*0.25) * sin(wp.z*0.3 - uTime*0.18) * 0.5 + 0.5) * (1. - smoothstep(0.0, 1.6, wp.y));
        col = mix(col, uMist, mist * uMistAmt * (1. - vf));
        // --- bloom ---
        vec3 bl = texture2D(tBloom1, uv).rgb * 0.75 + texture2D(tBloom2, uv).rgb * 0.22; // sampled on the low-res grid; tight halos
        float bM = max(bl.r, max(bl.g, bl.b)) * uBloom; float bQ = max(floor(bM * 28. + 0.5 + bayer(tp) * 0.5 * (isChar > 0.5 ? 0. : 1.)) / 28., 0.); bl = bM > 0.001 ? bl * uBloom / bM * bQ : vec3(0.); /* luminance-only steps keep the light's hue */ bl *= (isChar > 0.5 && mk.r > 0.5) ? 0.35 : 1.; // fine, dithered steps on the pixel grid
        col += bl;
        col *= uExposure;
        col = aces(col);
        // --- grade: lift shadows to navy, warm highlights, saturation ---
        float l = dot(col, vec3(0.299,0.587,0.114));
        col = mix(col, col + uGradeShadow * 0.6, (1. - smoothstep(0.0, 0.45, l)));
        col *= mix(vec3(1.), uGradeHigh, smoothstep(0.5, 1.0, l) * 0.35);
        col = mix(vec3(l), col, uSat);
        // --- vignette & hurt pulse ---
        vec2 q = vUv - 0.5; float vig = 1. - dot(q, q) * uVignette * 1.6; col *= vig;
        col = mix(col, vec3(0.2,0.04,0.05), uHurt * smoothstep(0.42, 0.75, length(q)) * 0.18); /* edge-only, dark desaturated (R17: the old 52% pulse washed whole frames crimson) */
        col = mix(col, uFlashColor, uFlash);
        col = pow(max(col, 0.), vec3(1./2.2));
        col = mix(col * col / 0.2, col, smoothstep(0.0, 0.2, col)); // deepen only the toe; midtones untouched
        if (xr > 2.5) col = vec3(0.02, 0.02, 0.04); else if (xr > 1.5) col = vec3(0.86, 0.12, 0.2); else if (xr > 0.5) col = mix(col, vec3(0.74, 0.07, 0.19), 0.75); /* hero x-ray: dark outline, crimson edge, solid fill */
        // --- ordered dither then quantize to a 5-6-5ish ramp for cohesive pixel colour ---
        float dAmt = uDither * (isChar > 0.5 ? 0. : 0.6) * mix(0.12, 1., smoothstep(0.2, 0.6, n.y));
        float lum0 = max(dot(col, vec3(0.299,0.587,0.114)), 0.02); col += col / lum0 * bayer(tp) * dAmt / 40. * 0.6 * smoothstep(0.06, 0.2, lum0); // luminance-only dither keeps hue
        col = floor(col * 40. + 0.5) / 40.;
        gl_FragColor = vec4(col, 1.);
      }` ,
    });
    this.scale = 2; this.resize();
    addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.scale = Math.max(1, Math.floor(Math.min(w / LOGICAL_W, h / LOGICAL_H)));
    // allow fractional upscale when integer scale wastes >20% of the screen; nearest sampling still keeps texels crisp
    const fs = Math.min(w / LOGICAL_W, h / LOGICAL_H); if (fs / this.scale > 1.2) this.scale = fs;
    const cw = Math.round(LOGICAL_W * this.scale), ch = Math.round(LOGICAL_H * this.scale);
    this.renderer.setSize(cw, ch, false);
    for (const c of [this.canvas, document.getElementById('ui')]) { if (!c) continue; c.style.width = cw + 'px'; c.style.height = ch + 'px'; }
    this.cssW = cw; this.cssH = ch;
  }
  blit(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.clear(); this.renderer.render(this.quadScene, this.quadCam); }
  render(scene, camera, post) {
    const r = this.renderer;
    // main colour
    camera.layers.enable(0); camera.layers.enable(1);
    r.setRenderTarget(this.rtMain); r.setClearColor(post.clear || 0x000000, 1); r.clear(); r.render(scene, camera);
    // normals+depth of solid geometry only
    camera.layers.disable(1);
    const bg = scene.background; scene.background = null; scene.overrideMaterial = this.normalMat;
    const fogSave = scene.fog; scene.fog = null;
    r.setRenderTarget(this.rtNormal); r.setClearColor(0x8080ff, 1); r.clear(); r.render(scene, camera);
    scene.overrideMaterial = null; scene.background = bg; scene.fog = fogSave; camera.layers.enable(1);
    // character mask: hero (layer 2) red, others (layer 3) green
    scene.background = null; r.setRenderTarget(this.rtMask); r.setClearColor(0x000000, 1); r.clear();
    camera.layers.set(2); scene.overrideMaterial = this.maskHero; r.render(scene, camera);
    camera.layers.set(3); scene.overrideMaterial = this.maskOther; r.render(scene, camera);
    r.setRenderTarget(this.rtHero); r.clear(); camera.layers.set(2); scene.overrideMaterial = this.maskHero; r.render(scene, camera);
    scene.overrideMaterial = null; scene.background = bg; camera.layers.set(0); camera.layers.enable(1);
    // bloom chain
    this.brightMat.uniforms.tSrc.value = this.rtMain.texture; this.brightMat.uniforms.uThresh.value = post.bloomThreshold ?? 0.9; this.blit(this.brightMat, this.bloomA);
    const bu = this.blurMat.uniforms;
    bu.tSrc.value = this.bloomA.texture; bu.uDir.value.set(1 / this.bloomA.width, 0); this.blit(this.blurMat, this.bloomB);
    bu.tSrc.value = this.bloomB.texture; bu.uDir.value.set(0, 1 / this.bloomA.height); this.blit(this.blurMat, this.bloomA);
    bu.tSrc.value = this.bloomA.texture; bu.uDir.value.set(1 / this.bloomA.width, 0); this.blit(this.blurMat, this.bloomB); // B = mid bloom
    bu.tSrc.value = this.bloomB.texture; bu.uDir.value.set(1 / this.bloomC.width, 0); this.blit(this.blurMat, this.bloomC);
    bu.tSrc.value = this.bloomC.texture; bu.uDir.value.set(0, 1 / this.bloomC.height); this.blit(this.blurMat, this.bloomD);
    bu.tSrc.value = this.bloomD.texture; bu.uDir.value.set(2 / this.bloomC.width, 0); this.blit(this.blurMat, this.bloomC);
    bu.tSrc.value = this.bloomC.texture; bu.uDir.value.set(0, 2 / this.bloomC.height); this.blit(this.blurMat, this.bloomD); // D = wide bloom
    // final
    const u = this.finalMat.uniforms;
    u.uOffset.value.set(post.subpixel ? post.offX || 0 : 0, post.subpixel ? post.offY || 0 : 0); if (post.contrast) u.uContrast.value = post.contrast; u.uHeroOutline.value.set(post.heroOutline || 0x05060c); u.uDepthRange.value = camera.far - camera.near; u.uTime.value = post.time || 0;
    u.uBloom.value = post.bloom ?? 0.9; u.uExposure.value = post.exposure ?? 1; u.uVoidDepth.value = post.voidDepth ?? 5;
    u.uCamPos.value.copy(camera.position); u.uNear.value = camera.near; u.uHalf.value.set(camera.right, camera.top);
    u.uRight.value.set(1, 0, 0).applyQuaternion(camera.quaternion); u.uUp.value.set(0, 1, 0).applyQuaternion(camera.quaternion); u.uFwd.value.set(0, 0, -1).applyQuaternion(camera.quaternion);
    if (post.mist) u.uMist.value.set(post.mist); u.uMistAmt.value = post.mistAmt ?? 0.0;
    u.uFlash.value = post.flash || 0; if (post.flashColor) u.uFlashColor.value.set(post.flashColor); u.uHurt.value = post.hurt || 0; u.uChroma.value = post.chroma || 0;
    if (post.void) u.uVoid.value.set(post.void); if (post.shadow) u.uGradeShadow.value.set(post.shadow); if (post.vignette != null) u.uVignette.value = post.vignette;
    r.setRenderTarget(null); r.setViewport(0, 0, this.renderer.domElement.width, this.renderer.domElement.height); this.quad.material = this.finalMat; r.clear(); r.render(this.quadScene, this.quadCam);
  }
}

// Isometric orthographic camera with pixel-grid snapping (removes texel crawl when moving).
let _maskId = 0;
export function markCharacter(root, layer) {
  const id = 0.2 + ((_maskId++ * 0.137) % 0.8); // distinct mask value per character instance
  root.traverse((o) => { if (!o.isMesh) return; o.layers.enable(layer); o.userData.maskId = id; o.onBeforeRender = (r, sc, cam, geo, mat) => { if (mat.uniforms && mat.uniforms.uId) { mat.uniforms.uId.value = o.userData.maskId; mat.uniformsNeedUpdate = true; } }; });
}
export class IsoCamera {
  constructor() {
    this.subpixel = false;
    const hw = LOGICAL_W / PPU / 2 + MARGIN / PPU, hh = LOGICAL_H / PPU / 2 + MARGIN / PPU;
    this.cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 1, 120);
    this.elev = THREE.MathUtils.degToRad(30); this.azim = THREE.MathUtils.degToRad(45);
    this.dist = 60; this.target = new THREE.Vector3(); this.shake = new THREE.Vector2(); this.offX = 0; this.offY = 0;
    this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.fwd = new THREE.Vector3();
    this.update();
  }
  update() {
    const c = this.cam, e = this.elev, a = this.azim;
    const dir = new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a));
    // basis
    this.fwd.copy(dir).negate(); this.right.set(Math.cos(a), 0, -Math.sin(a)); this.up.crossVectors(this.right, this.fwd).normalize();
    // project target onto camera plane, snap to pixel grid
    const t = this.target.clone().addScaledVector(this.right, this.shake.x).addScaledVector(this.up, this.shake.y);
    const px = 1 / PPU;
    const rx = t.dot(this.right), uy = t.dot(this.up);
    const sx = Math.round(rx / px) * px, sy = Math.round(uy / px) * px;
    this.offX = (rx - sx) / px; this.offY = (uy - sy) / px;
    const snapped = t.clone().addScaledVector(this.right, sx - rx).addScaledVector(this.up, sy - uy);
    c.position.copy(snapped).addScaledVector(dir, this.dist); c.up.set(0, 1, 0); c.lookAt(snapped);
    c.updateMatrixWorld(); c.updateProjectionMatrix();
  }
  // world point -> logical screen pixel
  toScreen(v, out = { x: 0, y: 0 }) {
    const p = (this._tsV ||= new THREE.Vector3()).copy(v).project(this.cam); /* scratch vector: no per-call clone */
    const hw = LOGICAL_W / 2 + MARGIN, hh = LOGICAL_H / 2 + MARGIN;
    out.x = (p.x * hw + hw) - MARGIN - (this.subpixel ? this.offX : 0); out.y = (-p.y * hh + hh) - MARGIN + (this.subpixel ? this.offY : 0); return out;
  }
  // logical screen pixel -> ground point at height y
  toGround(sx, sy, h = 0) {
    const hw = LOGICAL_W / 2 + MARGIN, hh = LOGICAL_H / 2 + MARGIN;
    const ox = this.subpixel ? this.offX : 0, oy = this.subpixel ? this.offY : 0; const nx = (sx + MARGIN + ox - hw) / hw, ny = -((sy + MARGIN - oy - hh) / hh);
    const o = new THREE.Vector3(nx, ny, -1).unproject(this.cam), o2 = new THREE.Vector3(nx, ny, 1).unproject(this.cam);
    const d = o2.sub(o); const t = (h - o.y) / d.y; return o.addScaledVector(d, t);
  }
}
