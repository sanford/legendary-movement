// Small WebGL2 renderer: flat-shaded brushes with a world-space grid (the grid is what makes speed
// readable), plus coloured lines for the trail and rope.
import { cross, dot, norm, sub } from './world.js';

const COLORS = {
  floor: [0.40, 0.45, 0.50], prop: [0.56, 0.53, 0.47], ramp: [0.72, 0.58, 0.34],
  wall: [0.27, 0.56, 0.60], hook: [0.72, 0.36, 0.28], finish: [0.36, 0.62, 0.38],
  climb: [0.45, 0.42, 0.66], chute: [0.72, 0.58, 0.34],
  body: [0.95, 0.45, 0.20], trail: [0.98, 0.80, 0.30], // used by the clip maker
};
// Neon: edges glow, faces are dark glass. Each kind has a pattern as well as a colour, so colour is never the only clue.
const NEON = {
  floor: [0.16, 0.55, 1.0], prop: [1.0, 0.22, 0.12], ramp: [1.0, 0.62, 0.08],
  wall: [1.0, 0.14, 0.72], hook: [0.50, 1.0, 0.20], finish: [0.85, 1.0, 1.0], climb: [0.52, 0.30, 1.0], chute: [1.0, 0.62, 0.08],
  body: [1.0, 0.45, 0.15], trail: [0.2, 0.75, 0.9], // used by the clip maker
};
const PATTERN = { floor: 0, wall: 1, prop: 2, hook: 3, ramp: 4, finish: 5, climb: 6, chute: 7 };
const SKY = [0.80, 0.85, 0.88];

const VS = `#version 300 es
in vec3 aPos, aNormal, aColor; uniform mat4 uVP; out vec3 vPos, vNormal, vColor;
void main(){ vPos=aPos; vNormal=aNormal; vColor=aColor; gl_Position=uVP*vec4(aPos,1.); }`;
const FS = `#version 300 es
precision highp float; in vec3 vPos, vNormal, vColor; uniform vec3 uEye, uSky; out vec4 o;
float grid(vec2 p, float size, float width){
  vec2 q=p/size, w=max(fwidth(q),1e-5), g=abs(fract(q-.5)-.5);
  vec2 l=1.-smoothstep(vec2(0.),w*width,g); return max(l.x,l.y)*clamp(1.-max(w.x,w.y)*2.,0.,1.);
}
void main(){
  vec3 n=normalize(vNormal), t=abs(n.y)>.99?vec3(1,0,0):normalize(cross(vec3(0,1,0),n)), b=cross(n,t);
  vec2 p=vec2(dot(vPos,t),dot(vPos,b));
  float light=.62+.30*max(0.,dot(n,normalize(vec3(.35,.85,.4))))+.10*n.x*n.x;
  vec3 c=vColor*light;
  c=mix(c,c*.86,grid(p,16.,1.)*.5*smoothstep(700.,150.,distance(vPos,uEye)));
  c=mix(c,c*1.18+.03,grid(p,64.,1.2)*.6); c=mix(c,vec3(.95),grid(p,256.,1.8)*.5);
  float d=distance(vPos,uEye); c=mix(c,uSky,1.-exp(-pow(d/6500.,1.6)));
  o=vec4(c,1);
}`;
const LVS = `#version 300 es
in vec3 aPos, aColor; uniform mat4 uVP; out vec3 vC; void main(){ vC=aColor; gl_Position=uVP*vec4(aPos,1.); }`;
const LFS = `#version 300 es
precision highp float; in vec3 vC; out vec4 o; void main(){ o=vec4(vC,1); }`;

// ---------------------------------------------------------------- neon
// Alpha carries how much a pixel glows. The bloom pass blurs only that.
const NVS = `#version 300 es
in vec3 aPos, aNormal, aColor; in vec4 aEdge; in vec2 aMeta; uniform mat4 uVP;
out vec3 vPos, vNormal, vColor; out vec4 vEdge; out float vAlong; flat out int vKind;
void main(){ vPos=aPos; vNormal=aNormal; vColor=aColor; vEdge=aEdge; vKind=int(aMeta.x+.5); vAlong=aMeta.y; gl_Position=uVP*vec4(aPos,1.); }`;
const NFS = `#version 300 es
precision highp float; in vec3 vPos, vNormal, vColor; in vec4 vEdge; in float vAlong; flat in int vKind;
uniform vec3 uEye; uniform float uTime; out vec4 o;
float grid(vec2 p, float size, float width){
  vec2 q=p/size, w=max(fwidth(q),1e-5), g=abs(fract(q-.5)-.5);
  vec2 l=1.-smoothstep(vec2(0.),w*width,g); return max(l.x,l.y)*clamp(1.-max(w.x,w.y)*2.,0.,1.);
}
// A soft pulse of light travelling along the track.
float pulse(float s, float gap, float speed, float tail){ float f=fract((s-uTime*speed)/gap); return pow(f,tail)*smoothstep(1.,.985,f); }
void main(){
  vec3 n=normalize(vNormal), view=normalize(uEye-vPos), t=abs(n.y)>.99?vec3(1,0,0):normalize(cross(vec3(0,1,0),n)), b=cross(n,t);
  vec2 p=vec2(dot(vPos,t),dot(vPos,b));
  float d=distance(vPos,uEye), e=min(min(vEdge.x,vEdge.y),min(vEdge.z,vEdge.w)), px=fwidth(e), w=max(2.2,px*1.1);
  float line=1.-smoothstep(w-px,w+px,e), glow=line+.30*exp(-e/16.), fill=.05;
  if(vKind!=7) glow+=grid(p,64.,1.)*.10+grid(p,256.,1.4)*.22;
  if(vKind==0) glow+=pulse(vAlong,1400.,700.,14.)*.20;
  else if(vKind==1){ float v=abs(fract(vPos.y/150.)-.5)*150.; glow+=pulse(vAlong+v*.8,300.,420.,9.)*.50+grid(p,64.,1.4)*.16; fill+=.10+.06*fract(vAlong/128.); }          // chevrons pointing the way
  else if(vKind==2){ float s=fract((p.x+p.y)/90.), a=fwidth((p.x+p.y)/90.); fill+=.22*smoothstep(.5-a,.5+a,s); }          // hazard stripes
  else if(vKind==3){ fill+=.45+.20*sin(uTime*3.); glow+=.15; }                                                          // solid and breathing
  else if(vKind==4) glow+=pulse(vAlong,220.,520.,5.)*.40;                                                             // light running downhill
  else if(vKind==5) fill+=.9;
  else if(vKind==6){ float f=fract((vPos.y-uTime*60.)/44.); glow+=smoothstep(.80,1.,f)*smoothstep(1.,.985,f)*.45*(1.-abs(n.y)); } // rungs climbing
  else if(vKind==7){ float a=vAlong/96., k=abs(fract(a-.5)-.5)/max(fwidth(a),1e-5); glow+=(1.-smoothstep(.6,1.8,k))*.30+pulse(vAlong,380.,900.,6.)*.30; fill+=.06; } // rungs across a bent slope, where a flat grid would break up
  float rim=pow(1.-max(0.,dot(n,view)),3.);
  vec3 glass=vec3(.010,.016,.034)+vColor*(fill*.55+rim*.07)+vec3(.02,.03,.06)*max(0.,n.y);
  float fog=1.-exp(-pow(d/7500.,1.5));
  vec3 c=glass+mix(vColor,vec3(1.),line*.45)*min(glow,1.3);
  o=vec4(mix(c,vec3(.035,.022,.085),fog*.9), clamp(glow*.8+fill*.35,0.,1.)*(1.-fog*.8));
}`;
const FULL = `#version 300 es
out vec2 vUV; void main(){ vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2); vUV=p; gl_Position=vec4(p*2.-1.,.99999,1.); }`;
// Sky, a skyline on the horizon, and an endless grid far below. All of it is worked out per pixel from the view ray.
const SFS = `#version 300 es
precision highp float; in vec2 vUV; uniform vec3 uF, uR, uU, uEye; uniform float uTime, uSpeed; out vec4 o;
float hash(float n){ return fract(sin(n*127.1)*43758.5453); }
float lines(vec2 q){ vec2 w=fwidth(q), g=abs(fract(q-.5)-.5); vec2 l=1.-smoothstep(vec2(0.),w*1.3,g); return max(l.x,l.y)*clamp(1.-max(w.x,w.y)*2.5,0.,1.); }
void main(){
  vec2 s=vUV*2.-1.; vec3 r=normalize(uF+uR*s.x+uU*s.y);
  float up=r.y, glow=0.;
  vec3 c=mix(vec3(.035,.022,.085),vec3(.004,.006,.018),smoothstep(0.,.45,up));
  c+=vec3(.55,.08,.42)*exp(-abs(up)*22.)*.55;                                  // a band of light on the horizon
  float h=(-1500.-uEye.y)/min(up,-1e-4); vec2 g=(uEye+r*h).xz;                 // where the ray meets the grid sea
  float a=lines(g/512.)*.7+lines(g/2048.)*.8;
  float ring=fract((length(g-vec2(800.,-1400.))-uTime*900.)/6000.); ring=pow(ring,24.);
  if(up<0.){ float far=exp(-h/9000.); glow=a*far*(.45+.35*uSpeed+ring*1.2); c=mix(c,vec3(.006,.008,.024),far)+vec3(.10,.42,1.)*glow; }
  else {
    float az=atan(r.x,-r.z)*24., i=floor(az), f=fract(az), top=.012+.085*pow(hash(i),2.5);  // towers
    float e=min(min(f,1.-f)/fwidth(az),(top-up)/fwidth(up));
    if(up<top){ glow=(1.-smoothstep(.6,1.8,e))*.55; c=vec3(.012,.010,.034)+vec3(.55,.25,1.)*glow;
      float lit=step(.82,hash(floor(up*420.)*7.3+floor(az*9.)*3.1)); c+=vec3(.30,.55,.95)*lit*.22; }
    else { vec2 q=vec2(atan(r.x,-r.z),up)*90.; vec2 k=floor(q); float z=hash(k.x+k.y*57.); c+=vec3(.7,.8,1.)*step(.985,z)*smoothstep(.16,.0,length(fract(q)-.5))*.7; }
  }
  o=vec4(c,glow*.7);
}`;
const BFS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uTex; uniform vec2 uStep; uniform float uFirst; out vec4 o;
void main(){ // 9-tap blur in one direction. The first pass also keeps only what glows
  float w[5]=float[](.227,.1946,.1216,.054,.0162); vec3 c=vec3(0.);
  for(int i=-4;i<=4;i++){ vec4 s=texture(uTex,vUV+uStep*float(i)); c+=s.rgb*mix(1.,s.a,uFirst)*w[abs(i)]; }
  o=vec4(c,1.);
}`;
const CFS = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uTex, uNear, uWide; out vec4 o;
void main(){
  vec3 c=texture(uTex,vUV).rgb+texture(uNear,vUV).rgb*.75+texture(uWide,vUV).rgb*.85;
  vec2 q=vUV-.5; c*=1.-dot(q,q)*.45; o=vec4(1.-exp(-c*1.25),1.);
}`;

/** fov is horizontal on a 4:3 screen, the Source convention; wider screens see more to the sides. */
export function viewProjection(eye, forward, up, fov43, aspect) {
  const near = 2, far = 20000, z = norm(sub([0, 0, 0], forward)), x = norm(cross(up, z)), y = cross(z, x);
  const fy = 4 / 3 / Math.tan(fov43 * Math.PI / 360), fx = fy / aspect, a = (far + near) / (near - far), b = 2 * far * near / (near - far);
  const t = [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
  const col = (i) => [fx * x[i], fy * y[i], a * z[i], -z[i]];
  return new Float32Array([...col(0), ...col(1), ...col(2), fx * t[0], fy * t[1], a * t[2] + b, -t[2]]);
}

/** For drawing glowing edges: how far this corner of a face is from each of its sides. Corners of one face are given in order. */
export function edgeDistances(b, f) {
  const ends = (b.seams ?? []).map((i) => b.faces[i].pts), has = (pts, q) => pts.some((r) => r.every((v, i) => v === q[i]));
  // Between corners the GPU works it out, which is what draws the edges.
  const sides = f.pts.map((q, i) => {
    const next = f.pts[(i + 1) % f.pts.length];
    return ends.some((pts) => has(pts, q) && has(pts, next)) ? null : { q, in: norm(cross(f.n, sub(next, q))) };
  });
  return f.pts.map((q) => [0, 1, 2, 3].map((i) => (sides[i] ? Math.abs(dot(sub(q, sides[i].q), sides[i].in)) : 1e4)));
}

export class Renderer {
  constructor(canvas, world) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) throw new Error('This harness needs WebGL2.');
    this.canvas = canvas;
    const program = (vs, fs, attrs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
      }
      attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      return p;
    };
    const vao = (...sizes) => {
      const v = gl.createVertexArray(), buf = gl.createBuffer(), total = sizes.reduce((a, b) => a + b, 0);
      gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      let at = 0;
      sizes.forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, total * 4, at * 4); at += size; });
      return { v, buf };
    };
    this.program = program;
    this.solid = program(VS, FS, ['aPos', 'aNormal', 'aColor']);
    this.line = program(LVS, LFS, ['aPos', 'aColor']);

    this.mesh = vao(3, 3, 3, 4, 2);
    this.setWorld(world);
    this.lines = vao(3, 3);
    gl.enable(gl.DEPTH_TEST);
  }

  setWorld({ brushes, look = 'day', along }) {
    this.neon = look === 'neon';
    this.setBrushes(brushes, along);
  }

  setBrushes(brushes, along = () => 0) {
    const { gl } = this, data = [], colors = this.neon ? NEON : COLORS;
    for (const b of brushes) for (const f of b.faces) {
      const edges = edgeDistances(b, f), corner = (i) => [...f.pts[i], ...f.n, ...colors[b.kind], ...edges[i], PATTERN[b.kind] ?? 0, along(f.pts[i], b)];
      for (let i = 2; i < f.pts.length; i++) data.push(...corner(0), ...corner(i - 1), ...corner(i));
    }
    gl.bindVertexArray(this.mesh.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    this.count = data.length / 15;
  }

  /** lines: flat array of [x,y,z,r,g,b] vertices, two per segment. extra: { ribbon: triangles in the same format, and for neon time and speed 0-1 }. */
  draw(eye, forward, up, hfov, lines, extra = {}) {
    const { gl, canvas } = this, dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!w || !h) return;
    const vp = viewProjection(eye, forward, up, hfov, w / h);
    if (this.neon) return this.drawNeon(eye, forward, up, hfov, lines, extra, vp, w, h);
    gl.viewport(0, 0, w, h);
    gl.clearColor(...SKY, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.solid);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.solid, 'uVP'), false, vp);
    gl.uniform3fv(gl.getUniformLocation(this.solid, 'uEye'), eye);
    gl.uniform3fv(gl.getUniformLocation(this.solid, 'uSky'), SKY);
    gl.bindVertexArray(this.mesh.v);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    this.drawLines(vp, extra.ribbon, gl.TRIANGLES);
    this.drawLines(vp, lines, gl.LINES);
  }

  drawLines(vp, data, mode) {
    if (!data?.length) return;
    const { gl } = this;
    gl.useProgram(this.line);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.line, 'uVP'), false, vp);
    gl.bindVertexArray(this.lines.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    gl.drawArrays(mode, 0, data.length / 6);
  }

  /** Programs and off-screen buffers for the neon look, made on first use and when the size changes. */
  prepareNeon(w, h) {
    const { gl } = this;
    this.neonKit ??= {
      solid: this.program(NVS, NFS, ['aPos', 'aNormal', 'aColor', 'aEdge', 'aMeta']),
      sky: this.program(FULL, SFS, []), blur: this.program(FULL, BFS, []), mix: this.program(FULL, CFS, []), empty: gl.createVertexArray(),
    };
    const kit = this.neonKit;
    if (kit.w === w && kit.h === h) return kit;
    for (const t of kit.targets ?? []) { gl.deleteFramebuffer(t.fb); if (t.tex) gl.deleteTexture(t.tex); for (const b of t.buffers ?? []) gl.deleteRenderbuffer(b); }
    const texture = (tw, th) => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, th);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { fb, tex, w: tw, h: th };
    };
    const small = (n) => [Math.max(1, Math.round(w / n)), Math.max(1, Math.round(h / n))];
    const scene = { fb: gl.createFramebuffer(), buffers: [gl.createRenderbuffer(), gl.createRenderbuffer()] }, samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
    [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].forEach(([format, point], i) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, scene.buffers[i]);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, scene.buffers[i]);
    });
    Object.assign(kit, { w, h, scene, flat: texture(w, h), near: [texture(...small(4)), texture(...small(4))], wide: [texture(...small(12)), texture(...small(12))] });
    kit.targets = [scene, kit.flat, ...kit.near, ...kit.wide];
    return kit;
  }

  drawNeon(eye, forward, up, hfov, lines, { time = 0, speed = 0, ribbon }, vp, w, h) {
    const { gl } = this, kit = this.prepareNeon(w, h);
    const use = (p, values) => {
      gl.useProgram(p);
      for (const [k, v] of Object.entries(values)) {
        const at = gl.getUniformLocation(p, k);
        if (v.length === 16) gl.uniformMatrix4fv(at, false, v);
        else if (v.length === 3) gl.uniform3fv(at, v);
        else if (v.length === 2) gl.uniform2fv(at, v);
        else gl.uniform1f(at, v);
      }
    };
    const full = () => { gl.bindVertexArray(kit.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };

    gl.bindFramebuffer(gl.FRAMEBUFFER, kit.scene.fb);
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    use(this.neonKit.solid, { uVP: vp, uEye: eye, uTime: time });
    gl.bindVertexArray(this.mesh.v);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    this.drawLines(vp, ribbon, gl.TRIANGLES);
    this.drawLines(vp, lines, gl.LINES);
    const right = norm(cross(forward, up)), above = cross(right, forward), ty = Math.tan(hfov * Math.PI / 360) * 3 / 4, tx = ty * w / h;
    use(kit.sky, { uF: forward, uR: right.map((v) => v * tx), uU: above.map((v) => v * ty), uEye: eye, uTime: time, uSpeed: speed });
    gl.depthFunc(gl.LEQUAL); full(); gl.depthFunc(gl.LESS);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, kit.scene.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, kit.flat.fb);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.disable(gl.DEPTH_TEST);
    const blur = (from, to, x, y, first) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
      gl.viewport(0, 0, to.w, to.h);
      gl.bindTexture(gl.TEXTURE_2D, from.tex);
      use(kit.blur, { uStep: [x / to.w, y / to.h], uFirst: first });
      full();
    };
    gl.activeTexture(gl.TEXTURE0);
    blur(kit.flat, kit.near[0], 1, 0, 1); blur(kit.near[0], kit.near[1], 0, 1, 0);
    blur(kit.near[1], kit.wide[0], 1.6, 0, 0); blur(kit.wide[0], kit.wide[1], 0, 1.6, 0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(kit.mix);
    [['uTex', kit.flat], ['uNear', kit.near[1]], ['uWide', kit.wide[1]]].forEach(([name, t], i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.uniform1i(gl.getUniformLocation(kit.mix, name), i);
    });
    full();
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST);
  }
}
