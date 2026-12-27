// A small WebGL2 renderer: one mesh for the town, instanced shapes for everything that moves, one shadow map, and a sky that turns from
// night to sunrise.
const COMMON = `#version 300 es
precision highp float; precision highp sampler2DShadow;
uniform vec3 uEye, uSun; uniform float uDawn, uTime;
vec3 sky(vec3 d){
  float u=max(d.y,0.), k=uDawn;
  vec3 top=mix(vec3(.045,.05,.17),vec3(.30,.50,.80),k*k), low=mix(vec3(.24,.16,.40),vec3(1.,.66,.42),smoothstep(0.,.75,k));
  vec3 c=mix(low,top,pow(min(u*1.7,1.),.62));
  float s=max(dot(d,normalize(vec3(.75,.02+.16*k,-.65))),0.);
  return c+vec3(1.,.42,.22)*pow(s,5.)*.55*smoothstep(.1,.9,k);
}`;
const TOWN_V = `#version 300 es
in vec3 aPos,aNor,aCol; in vec4 aUV; in float aMat; uniform mat4 uVP,uSVP; out vec3 vP,vN,vC; out vec4 vUV,vS; flat out int vM;
void main(){ vP=aPos; vN=aNor; vC=aCol; vUV=aUV; vM=int(aMat+.5); vS=uSVP*vec4(aPos+aNor*2.,1.); gl_Position=uVP*vec4(aPos,1.); }`;
const LIGHT = `
uniform sampler2DShadow uShadow;
float lit(vec4 s,vec3 n){ vec3 q=s.xyz/s.w*.5+.5; float a=0.; for(int i=0;i<4;i++) a+=texture(uShadow,vec3(q.xy+vec2(float(i&1)-.5,float(i>>1)-.5)/2048.,q.z-.0012)); return a*.25*smoothstep(0.,.12,dot(n,uSun)); }
vec3 shade(vec3 c,vec3 n,float s,vec3 p){
  vec3 sun=mix(vec3(.55,.62,1.),vec3(1.25,.95,.70),smoothstep(.05,.8,uDawn)), amb=mix(vec3(.30,.29,.50),vec3(.60,.56,.66),uDawn);
  vec3 r=c*(amb*(.72+.28*n.y)+sun*s*max(dot(n,uSun),0.)*mix(.75,1.,uDawn));
  vec3 lamp=p-vec3(0.,120.,0.); r+=c*vec3(.80,.52,.32)*exp(-dot(lamp,lamp)/130000.)*(.75-uDawn*.55);
  return r; }
vec3 fog(vec3 c,vec3 p){ vec3 d=p-uEye; float l=length(d); return mix(c,sky(normalize(vec3(d.x,abs(d.y)*.2,d.z))),1.-exp(-pow(l/4200.,2.))); }`;
const TOWN_F = COMMON + LIGHT + `
in vec3 vP,vN,vC; in vec4 vUV,vS; flat in int vM; uniform vec4 uFeet; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float line(float x,float w){ float f=fwidth(x); return 1.-smoothstep(w,w+f*1.5,abs(fract(x-.5)-.5)); }
void main(){
  vec3 n=normalize(vN),c=vC,glow=vec3(0.); vec2 p=vUV.xy; float fade=1.-smoothstep(900.,2600.,distance(vP,uEye));
  if(vM==0){ vec2 q=vP.xz/34.; q.x+=.5*mod(floor(q.y),2.); float r=h(floor(q)); c*=.88+.22*r; c*=1.-.30*fade*max(line(q.x,.05),line(q.y,.05)); }
  else if(vM==1){ // plaster, with windows that are lit at night
    float top=vUV.w-p.y; c*=.90+.10*smoothstep(0.,80.,p.y); if(top<9.) c=vec3(.93,.90,.86);
    float cols=max(1.,floor(vUV.z/84.)); vec2 cell=vec2(vUV.z/cols,82.), k=floor(p/cell), f=p-(k+.5)*cell-vec2(0.,4.);
    if(abs(n.y)<.3&&vUV.z>80.&&(k.y+1.)*82.<vUV.w+6.){
      vec2 a=abs(f); float r=h(k+floor(vC.xy*97.)+floor(vP.xz*abs(n.zx)/900.));
      if(a.x<21.&&a.y<27.){ bool bar=a.x<1.8||a.y<1.8||a.x>17.5||a.y>23.5; vec3 g=mix(vec3(.16,.20,.34),sky(reflect(normalize(vP-uEye),n)),.35);
        if(bar) c=vec3(.96,.93,.88); else if(r>.55){ c=vec3(1.,.74,.36); glow=c*(1.-uDawn*.75)*(.55+.3*r); } else c=g; }
      else if(f.y<-27.&&f.y>-33.&&a.x<25.) c=vec3(.80,.72,.66); } }
  else if(vM==2){ vec2 q=p/vec2(26.,20.); q.x+=.5*mod(floor(q.y),2.); c*=.86+.26*h(floor(q)); c*=1.-.35*fade*max(line(q.y,.09),line(q.x,.04)); }
  else if(vM==3){ vec2 q=vUV.z>vUV.w?p.yx:p; q/=vec2(19.,150.); c*=.84+.28*h(vec2(floor(q.x),floor(q.y+h(vec2(floor(q.x),1.))))); c*=1.-.45*fade*line(q.x,.05); }
  else if(vM==4){ vec2 q=vP.xz/15.; c*=.86+.26*h(floor(q)); c+=.10*step(.985,h(floor(vP.xz/11.)))*vec3(3.,2.6,1.2)*fade; }
  else if(vM==5){ if(vUV.w>250.&&abs(n.y)<.3){ // hoardings: slanting stripes in a frame, and a row of geese to keep off
      float s=step(.5,fract((p.x+p.y)/150.)); vec2 q=vec2(mod(p.x,206.)-103.,p.y-190.); if(n.x*1.+n.z<0.) q.x=-q.x;
      c=mix(c,vec3(.95,.52,.34),s); if(length(q)<72.) c=vec3(.97,.94,.88); if(length(q)<72.&&length(q)>62.) c=vec3(.75,.14,.24);
      bool b=length((q-vec2(-8.,-14.))/vec2(1.55,1.))<20.||(abs(q.x-(18.+q.y*.12))<6.&&q.y>-14.&&q.y<26.)||length(q-vec2(22.,27.))<9.5||(q.x>28.&&q.x<44.&&abs(q.y-26.)<4.*(44.-q.x)/16.); if(b&&length(q)<60.) c=vec3(.20,.16,.30);
      if(abs(q.x+q.y)<5.&&length(q)<64.) c=vec3(.75,.14,.24);
      if(p.y<16.||vUV.w-p.y<14.) c=vec3(.40,.27,.24); }
    else { float s=step(.5,fract((p.x)/52.)); c=mix(c,vec3(.97,.94,.88),s); } }
  else if(vM==6){ vec2 q=p/vec2(34.,15.); q.x+=.5*mod(floor(q.y),2.); c*=.86+.24*h(floor(q)); c*=1.-.30*fade*max(line(q.x,.04),line(q.y,.08)); }
  else { vec2 q=floor(vP.xz/9.+vP.y/9.*vec2(.7,1.3)); c*=.78+.42*h(q); }
  float e=min(min(p.x,vUV.z-p.x),min(p.y,vUV.w-p.y)); if(vUV.z>0.) c=mix(c,c*1.22+.05,(1.-smoothstep(1.5,3.5,e))*fade*.7);
  float s=lit(vS,n);
  if(n.y>.5&&vP.y<uFeet.y+6.){ float d=length(vP.xz-uFeet.xz); c*=1.-.55*(1.-smoothstep(12.,24.,d)); c+=.5*uFeet.w*(1.-smoothstep(1.,3.,abs(d-26.)))*vec3(1.,.9,.7); }
  vec3 r=shade(c,n,s,vP)+glow; if(vP.y<-40.) r*=.6;
  o=vec4(fog(r,vP),1.); }`;
const OBJ_V = `#version 300 es
in vec3 aPos,aNor; in vec4 iA,iB,iC,iCol; uniform mat4 uVP,uSVP; out vec3 vP,vN; out vec4 vC,vS;
void main(){ vec4 p=vec4(aPos,1.); vP=vec3(dot(iA,p),dot(iB,p),dot(iC,p)); mat3 m=mat3(iA.x,iB.x,iC.x,iA.y,iB.y,iC.y,iA.z,iB.z,iC.z);
  vec3 q=vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])); vN=m*(aNor/max(q,1e-6)); vC=iCol; vS=uSVP*vec4(vP,1.); gl_Position=uVP*vec4(vP,1.); }`;
const OBJ_F = COMMON + LIGHT + `
in vec3 vP,vN; in vec4 vC,vS; uniform float uHand; out vec4 o;
void main(){ vec3 n=normalize(vN); float s=uHand>.5?.8:mix(1.,lit(vS,n),.8); vec3 c=vC.rgb;
  vec3 r=mix(shade(c,n,s,vP),c,vC.a); float rim=pow(1.-max(0.,dot(n,normalize(uEye-vP))),3.); r+=c*rim*.25;
  o=vec4(uHand>.5?r:fog(r,vP),1.); }`;
const GLOW_F = COMMON + `
in vec3 vP,vN; in vec4 vC,vS; out vec4 o; void main(){ float f=abs(dot(normalize(vN),normalize(uEye-vP))); o=vec4(vC.rgb*vC.a*pow(f,1.5),1.); }`;
const FULL_V = `#version 300 es
out vec2 vQ; void main(){ vQ=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; gl_Position=vec4(vQ,.99999,1.); }`;
const SKY_F = COMMON + `
in vec2 vQ; uniform vec3 uF,uR,uU; out vec4 o;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ vec3 d=normalize(uF+uR*vQ.x+uU*vQ.y), c; float night=1.-smoothstep(.15,.75,uDawn);
  if(d.y>0.){ c=sky(d);
    vec3 m=normalize(vec3(-.45,.52,-.60)); float md=distance(d,m); c+=night*(vec3(.95,.92,.80)*(1.-smoothstep(.052,.056,md))*(.86+.14*ns(d.xy*60.))+vec3(.30,.30,.45)*exp(-md*7.));
    vec2 q=vec2(atan(d.x,-d.z)*60.,d.y*70.), k=floor(q); float z=h(k); c+=night*step(.965,z)*(1.-smoothstep(.0,.16,length(fract(q)-.5)))*(.6+.4*sin(uTime*2.+z*900.))*smoothstep(.03,.25,d.y);
    vec3 s=normalize(vec3(.75,-.10+.30*uDawn,-.65)); c+=vec3(1.,.82,.45)*(1.-smoothstep(.07,.076,distance(d,s)))*smoothstep(.45,.75,uDawn);
    vec2 w=d.xz/(d.y+.12)*1.3+uTime*.008; float cl=smoothstep(.52,.80,ns(w)*.6+ns(w*2.3)*.28+ns(w*5.)*.12); c=mix(c,mix(vec3(.20,.18,.36),vec3(1.,.74,.62),smoothstep(.2,.9,uDawn)),cl*.55*smoothstep(.0,.2,d.y));
  } else { float t=(-70.-uEye.y)/min(d.y,-1e-4); vec3 p=uEye+d*t; float a=exp(-t/2600.);
    vec2 w=p.xz/46.; float r=ns(w+uTime*.5)+ns(w*1.9-uTime*.7)*.6; vec3 n=normalize(vec3((r-.8)*.35*a,1.,(ns(w.yx+uTime*.4)-.5)*.35*a));
    vec3 f=reflect(d,n); f.y=abs(f.y); c=mix(mix(vec3(.05,.09,.22),vec3(.16,.40,.50),uDawn),sky(f),.45+.4*pow(1.-max(-d.y,0.),3.)); c+=smoothstep(1.16,1.24,r)*.13*a; c=mix(sky(vec3(d.x,.02,d.z)),c,exp(-pow(t/5200.,2.))); }
  o=vec4(c,1.); }`;

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const less = (a, b) => a.map((v, i) => v - b[i]);

/** Column-major view-projection. `fov` is horizontal on a 4:3 screen, which is how the library's fov number is meant. */
function camera(eye, f, up, fov, aspect, near = 3, far = 16000) {
  const z = f.map((v) => -v), x = unit(cross(up, z)), y = cross(z, x), sy = 4 / 3 / Math.tan(fov * Math.PI / 360), sx = sy / aspect;
  const a = (far + near) / (near - far), b = 2 * far * near / (near - far), col = (i) => [sx * x[i], sy * y[i], a * z[i], -z[i]];
  return { m: new Float32Array([...col(0), ...col(1), ...col(2), -sx * dot(x, eye), -sy * dot(y, eye), -a * dot(z, eye) + b, dot(z, eye)]), x, y, tx: 1 / sx, ty: 1 / sy };
}
function sunView(l) { // the whole island from the sun's direction
  const z = l, x = unit(cross([0, 1, 0], z)), y = cross(z, x), s = 1 / 2350, d = 1 / 3400, col = (i) => [x[i] * s, y[i] * s, -z[i] * d, 0];
  return new Float32Array([...col(0), ...col(1), ...col(2), 0, 0, 0, 1]);
}

function shapes() {
  const tri = (out, a, b, c, na, nb = na, nc = na) => out.push(...a, ...na, ...b, ...nb, ...c, ...nc);
  const boxes = [], ball = [], tube = [], cone = [];
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const n = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0]; n[i] = s; u[(i + 1) % 3] = s; v[(i + 2) % 3] = 1;
    const p = (a, b) => n.map((c, k) => (c + a * u[k] + b * v[k]) / 2);
    tri(boxes, p(-1, -1), p(1, -1), p(1, 1), n); tri(boxes, p(-1, -1), p(1, 1), p(-1, 1), n);
  }
  const N = 14, H = 8, at = (i, j) => { const a = i / N * 2 * Math.PI, b = j / H * Math.PI; return [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]; };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < H; j++) { const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], h = q.map((p) => p.map((v) => v / 2)); tri(ball, h[0], h[1], h[2], q[0], q[1], q[2]); tri(ball, h[0], h[2], h[3], q[0], q[2], q[3]); }
    const a = at(i, H / 2), b = at(i + 1, H / 2), p = (q, y, r = 0.5) => [q[0] * r, y, q[2] * r];
    tri(tube, p(a, -.5), p(b, -.5), p(b, .5), a, b, b); tri(tube, p(a, -.5), p(b, .5), p(a, .5), a, b, a); tri(tube, p(a, .5), p(b, .5), [0, .5, 0], [0, 1, 0]); tri(tube, p(b, -.5), p(a, -.5), [0, -.5, 0], [0, -1, 0]);
    const s = (q) => unit([q[0], .5, q[2]]); tri(cone, p(a, -.5), p(b, -.5), [0, .5, 0], s(a), s(b), s(a)); tri(cone, p(b, -.5), p(a, -.5), [0, -.5, 0], [0, -1, 0]);
  }
  return { box: boxes, ball, tube, cone };
}

/** A list of shapes to draw this frame. Matrices are 3 rows of 4. */
export class Batch {
  constructor() { this.data = { box: [], ball: [], tube: [], cone: [] }; }
  clear() { for (const k in this.data) this.data[k].length = 0; }
  /** m: a frame from `frame()`. at and size are in that frame's space. */
  put(shape, m, at, size, color, own = 0, turn = null) {
    let [x, y, z] = m.axes;
    if (turn) { const f = turned(m.axes, turn); [x, y, z] = f; }
    const o = m.at.map((v, i) => v + m.axes[0][i] * at[0] + m.axes[1][i] * at[1] + m.axes[2][i] * at[2]), d = this.data[shape];
    for (let i = 0; i < 3; i++) d.push(x[i] * size[0], y[i] * size[1], z[i] * size[2], o[i]);
    d.push(color[0], color[1], color[2], own);
  }
}
/** Rotate axes by [pitch, yaw, roll] about themselves. */
export function turned([x, y, z], [p = 0, w = 0, r = 0]) {
  const mix = (a, b, t) => { const c = Math.cos(t), s = Math.sin(t); return [a.map((v, i) => v * c + b[i] * s), b.map((v, i) => v * c - a[i] * s)]; };
  if (w) [z, x] = mix(z, x, w);
  if (p) [y, z] = mix(y, z, p);
  if (r) [x, y] = mix(x, y, r);
  return [x, y, z];
}
/** Somewhere to put shapes: a position, turned. With no turn, x is right, y up and z toward the south. */
export const frame = (at, turn) => ({ at, axes: turned([[1, 0, 0], [0, 1, 0], [0, 0, 1]], turn ?? []) });

export class Gfx {
  constructor(canvas, world) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This game needs WebGL2.');
    this.canvas = canvas; this.sun = unit([0.42, 0.80, -0.46]); this.sunVP = sunView(this.sun);
    const program = (v, f, names) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
      names.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const at = {}; return { p, u: (n) => (at[n] ??= gl.getUniformLocation(p, n)) };
    };
    const T = ['aPos', 'aNor', 'aCol', 'aUV', 'aMat'], O = ['aPos', 'aNor', 'iA', 'iB', 'iC', 'iCol'], NONE = '#version 300 es\nprecision mediump float; void main(){}';
    this.town = program(TOWN_V, TOWN_F, T); this.obj = program(OBJ_V, OBJ_F, O); this.glow = program(OBJ_V, GLOW_F, O); this.sky = program(FULL_V, SKY_F, []);
    this.townShadow = program(TOWN_V, NONE, T); this.objShadow = program(OBJ_V, NONE, O);

    const data = [];
    for (const b of world.brushes) for (const f of b.faces) {
      const [mat, col] = f.n[1] > 0.3 ? b.kind.top : b.kind.side, q = f.pts, quad = q.length === 4;
      const u = quad ? unit(less(q[1], q[0])) : null, W = quad ? Math.hypot(...less(q[1], q[0])) : 0, T2 = quad ? Math.hypot(...less(q[3], q[0])) : 0;
      const uv = (p, i) => (quad ? [i === 1 || i === 2 ? W : 0, i > 1 ? T2 : 0, W, T2] : [Math.abs(f.n[0]) > .5 ? p[2] : p[0], p[1] - b.min[1], 0, 0]);
      // Upright faces measure v from the ground, whichever way the corners run.
      const flip = quad && Math.abs(f.n[1]) < .3 && q[3][1] < q[0][1] - 1, side = quad && Math.abs(f.n[1]) < .3 && Math.abs(u[1]) > .5;
      const fix = (c) => { let [a, v, w, t] = c; if (side) { [a, v, w, t] = [v, q[1][1] > q[0][1] ? a : w - a, t, w]; } else if (flip) v = t - v; return [a, v, w, t]; };
      for (let i = 2; i < q.length; i++) for (const k of [0, i - 1, i]) data.push(...q[k], ...f.n, ...col, ...fix(uv(q[k], k)), mat);
    }
    const vao = (sizes, array) => { const v = gl.createVertexArray(), b = gl.createBuffer(), n = sizes.reduce((x, y) => x + y); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(array), gl.STATIC_DRAW); let o = 0; sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, n * 4, o * 4); o += s; }); return { v, n: array.length / n }; };
    this.mesh = vao([3, 3, 3, 4, 1], data);
    this.shapes = {};
    for (const [k, a] of Object.entries(shapes())) { const s = this.shapes[k] = vao([3, 3], a); s.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, s.buf); for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(2 + i); gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, 64, i * 16); gl.vertexAttribDivisor(2 + i, 1); } }
    this.none = gl.createVertexArray();

    this.depth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.depth); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, 2048, 2048);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFB = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  batch(b) {
    const { gl } = this;
    for (const [k, d] of Object.entries(b.data)) if (d.length) { const s = this.shapes[k]; gl.bindVertexArray(s.v); gl.bindBuffer(gl.ARRAY_BUFFER, s.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.DYNAMIC_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, s.n, d.length / 16); }
  }
  draw({ eye, forward, up, fov, dawn, time, feet, things, glows, hand }) {
    const { gl, canvas } = this, dpr = Math.min(1.75, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const cam = camera(eye, forward, up, fov, w / h);
    const use = (p, vp = cam.m) => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u('uVP'), false, vp); gl.uniformMatrix4fv(p.u('uSVP'), false, this.sunVP); gl.uniform3fv(p.u('uEye'), eye); gl.uniform3fv(p.u('uSun'), this.sun); gl.uniform1f(p.u('uDawn'), dawn); gl.uniform1f(p.u('uTime'), time); gl.uniform1i(p.u('uShadow'), 0); };
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFB); gl.viewport(0, 0, 2048, 2048); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    use(this.townShadow, this.sunVP); gl.bindVertexArray(this.mesh.v); gl.drawArrays(gl.TRIANGLES, 0, this.mesh.n);
    use(this.objShadow, this.sunVP); this.batch(things);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.depth);
    gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    use(this.town); gl.uniform4fv(this.town.u('uFeet'), feet); gl.bindVertexArray(this.mesh.v); gl.drawArrays(gl.TRIANGLES, 0, this.mesh.n);
    use(this.obj); gl.uniform1f(this.obj.u('uHand'), 0); this.batch(things);
    use(this.sky); gl.uniform3fv(this.sky.u('uF'), forward); gl.uniform3fv(this.sky.u('uR'), cam.x.map((v) => v * cam.tx)); gl.uniform3fv(this.sky.u('uU'), cam.y.map((v) => v * cam.ty));
    gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); use(this.glow); this.batch(glows); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const near = camera(eye, forward, up, 78, w / h, 1, 200); use(this.obj, near.m); gl.uniform1f(this.obj.u('uHand'), 1); this.batch(hand);
    return cam;
  }
}
