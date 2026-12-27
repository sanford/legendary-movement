// Everything you see in the world: paper, ink, your line. WebGL2, no libraries.
import { HALF } from './arena.js';
import { STROKES } from './strokes.js';

const MAP = HALF + 100, PX = 1024;
export const RED = [0.86, 0.16, 0.09], INK = [0.075, 0.07, 0.085], GOLD = [0.86, 0.6, 0.13], BLUE = [0.2, 0.32, 0.55];
// Paper and air for each page, then round again. The light goes as you get further in.
const DAYS = [
  { paper: [0.95, 0.915, 0.83], air: [0.93, 0.89, 0.80], sun: [1.0, 0.97, 0.9] },
  { paper: [0.90, 0.915, 0.885], air: [0.81, 0.86, 0.85], sun: [0.97, 0.98, 0.95] },
  { paper: [0.955, 0.88, 0.70], air: [0.93, 0.80, 0.55], sun: [1.0, 0.93, 0.72] },
  { paper: [0.89, 0.855, 0.86], air: [0.77, 0.69, 0.72], sun: [0.98, 0.9, 0.88] },
  { paper: [0.76, 0.80, 0.86], air: [0.52, 0.60, 0.70], sun: [0.93, 0.96, 1.0] },
  { paper: [0.90, 0.80, 0.72], air: [0.70, 0.50, 0.42], sun: [1.0, 0.86, 0.74] },
];
export const day = (page) => DAYS[Math.max(0, page - 1) % DAYS.length];

const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return noise(p)*.55+noise(p*2.1+7.)*.28+noise(p*4.3+3.)*.17; }`;
const HEAD = '#version 300 es\nprecision highp float;\n';

const WORLD_V = `${HEAD}in vec3 aPos,aNormal; in vec4 aEdge; in vec2 aKind; uniform mat4 uVP; out vec3 vP,vN; out vec4 vE; flat out vec2 vK;
void main(){ vP=aPos; vN=aNormal; vE=aEdge; vK=aKind; gl_Position=uVP*vec4(aPos,1.); }`;
const WORLD_F = `${HEAD}in vec3 vP,vN; in vec4 vE; flat in vec2 vK; uniform vec3 uEye,uPaper,uAir; uniform sampler2D uPaint; out vec4 o; ${NOISE}
void main(){
  vec3 n=normalize(vN); float d=distance(vP,uEye), up=step(.7,n.y);
  vec2 q=up>.5?vP.xz:vec2(dot(vP,vec3(-n.z,0.,n.x)),vP.y);
  float fibre=noise(q*vec2(.05,.6))*.5+noise(q*vec2(.7,.04))*.5, blotch=fbm(q*.006);
  vec3 c=uPaper*(.955+.05*fibre+.05*(blotch-.5));
  if(up<.5){
    float side=.5+.5*dot(n,normalize(vec3(.6,0.,.8)));
    float wash=.20+.30*side; wash+=.34*exp(-vP.y/(38.+50.*noise(vec2(q.x*.02,3.))));            // ink soaking up from the ground
    float dry=noise(vec2(q.x*.16,q.y*.012)); wash*=.78+.42*dry;                                  // brushed top to bottom
    if(vK.x==1.){ float b=abs(vP.y-128.-10.*noise(vec2(q.x*.01,1.))); wash+=.24*(1.-smoothstep(9.,15.,b))*step(.24,noise(vec2(q.x*.02,q.y*.5))); }   // a wall you can run on wears a stripe
    c=mix(c,vec3(.10,.095,.115),clamp(wash,0.,.92));
    if(vK.x==2.) c=mix(c,vec3(.13,.11,.12),.55);
  } else {
    vec2 g=abs(fract(vP.xz/160.)-.5)*160., w=fwidth(vP.xz); float far=smoothstep(1500.,200.,d);
    float seam=max(1.-smoothstep(1.,1.6+w.x,80.-g.x),1.-smoothstep(1.,1.6+w.y,80.-g.y))*step(.3,noise(vP.xz*.03));
    c*=1.-.17*seam*far; if(vP.y>4.) c*=.965;
    vec4 paint=texture(uPaint,(vP.xz+${MAP.toFixed(1)})/${(MAP * 2).toFixed(1)}); float grain=.82+.3*fibre;
    c=mix(c,c*(1.-paint.a*grain)+paint.rgb*grain*1.0,1.);
  }
  float e=min(min(vE.x,vE.y),min(vE.z,vE.w)), px=max(fwidth(e),.001), wob=noise(q*.05)*3.2+noise(q*.4)*1.3;
  float line=1.-smoothstep(wob-px*.6,wob+px*1.2+.4,e-.6); c=mix(c,vec3(.07,.065,.08),line*.93*vK.y);
  float fog=1.-exp(-pow(d/3100.,1.7)); c=mix(c,uAir,fog*.86);
  o=vec4(c,1.);
}`;
const SKY_V = `${HEAD}out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; gl_Position=vec4(v,.99999,1.); }`;
const SKY_F = `${HEAD}in vec2 v; uniform vec3 uF,uR,uU,uPaper,uAir,uSun; out vec4 o; ${NOISE}
void main(){
  vec3 r=normalize(uF+uR*v.x+uU*v.y); float az=atan(r.x,-r.z), h=r.y/max(.001,length(r.xz));
  vec3 c=mix(uAir,uPaper,smoothstep(.0,.9,h)); c*=.975+.05*fbm(vec2(az*9.,h*22.));
  float s=distance(r,normalize(vec3(.42,.40,-.82)))+.006*(noise(vec2(az*24.,h*24.))-.5);
  c=mix(c,uSun,1.-smoothstep(.17,.178,s)); c=mix(c,vec3(.1),(1.-smoothstep(.0,.007,abs(s-.183)))*.55*step(.3,noise(vec2(atan(r.y-.4,r.x-.42)*4.,1.))));
  for(int i=0;i<3;i++){ float k=float(i), a=az*(2.4+k*1.3)+k*11.; a=(az+3.14159)*(1.+k)+k*11.;
    float m=.30-.075*k; float ridge=m*(.25+.9*fbm(vec2(cos(az)*(1.6+k)+k*7.,sin(az)*(1.6+k)+k*3.))) + .02*noise(vec2(cos(az)*22.,sin(az)*22.+k));
    float top=1.-smoothstep(-.004,.004,h-ridge); float fade=smoothstep(ridge-.22,ridge,h);
    c=mix(c,mix(uAir,vec3(.16,.16,.19),.20+.13*k),top*fade*(.8)); }
  o=vec4(c,1.);
}`;
// Loose geometry: the line, splashes, rings. aMode: 0 dry brush stroke, 1 round drop, 2 solid
const INK_V = `${HEAD}in vec3 aPos; in vec4 aColor; in vec3 aUV; uniform mat4 uVP; out vec4 vC; out vec3 vU; void main(){ vC=aColor; vU=aUV; gl_Position=uVP*vec4(aPos,1.); }`;
const INK_F = `${HEAD}in vec4 vC; in vec3 vU; out vec4 o; ${NOISE}
void main(){ vec4 c=vC;
  if(vU.z<.5){ float e=min(vU.y,1.-vU.y), hair=noise(vec2(vU.x*.02,vU.y*26.)), edge=smoothstep(0.,.10+.10*noise(vec2(vU.x*.06,2.)),e);
    c.a*=edge*mix(smoothstep(.30,.42,hair+c.a*.55-.12),1.,smoothstep(.75,1.,c.a)); c.rgb*=.86+.2*hair; }
  else if(vU.z<1.5){ vec2 q=vU.xy*2.-1.; c.a*=1.-smoothstep(.86,1.,length(q)); }
  if(c.a<.02) discard; o=vec4(c.rgb*c.a,c.a); }`;
const BLOT_V = `${HEAD}in vec3 aBall; in vec4 aAt; in vec4 aSize; in vec4 aColor; in vec4 aMore; uniform mat4 uVP; uniform float uTime; out vec3 vN,vP,vL; out vec4 vC; flat out vec4 vM;
void main(){ // aAt: position, facing. aSize: x y z, wobble. aMore: seed, kind, squint
  vec3 p=aBall; float t=uTime*4.+aMore.x*9.; float w=1.+aSize.w*(sin(p.y*5.+t)*.5+sin(p.x*4.-t*1.3)*.5+sin(p.z*4.+t*.7)*.5); vec3 l=p; 
  if(aMore.y<3.5&&p.y<0.){ p.y*=.45; p.xz*=1.+.22*(-l.y); }
  if(aMore.y==2.) p.xz*=1.-.38*max(0.,p.y);
  p*=vec3(w,1.,w)*aSize.xyz; float c=cos(aAt.w),s=sin(aAt.w); mat3 r=mat3(c,0,-s, 0,1,0, s,0,c);
  vP=r*p+aAt.xyz; vN=r*normalize(l/aSize.xyz); vL=l; vC=aColor; vM=aMore; gl_Position=uVP*vec4(vP,1.); }`;
const BLOT_F = `${HEAD}in vec3 vN,vP,vL; in vec4 vC; flat in vec4 vM; uniform vec3 uEye,uAir; out vec4 o;
void main(){ vec3 n=normalize(vN), v=normalize(uEye-vP); float d=distance(uEye,vP); vec3 c=vC.rgb;
  c*=.85+.35*max(0.,n.y); float rim=pow(1.-max(0.,dot(n,v)),2.5); c=mix(c,uAir,rim*.42);
  float shine=pow(max(0.,dot(reflect(-v,n),normalize(vec3(.42,.6,-.7)))),24.); c+=shine*.55;
  vec3 l=normalize(vL);
  if(vM.y<3.5&&l.z<0.){ vec2 e=vec2(abs(l.x)-.33,l.y-.30); float open=mix(1.,.45,vM.z), k=length(e/vec2(.19,.25*open)); 
    if(k<1.) c=mix(vec3(.97,.95,.88),vec3(.05),1.-smoothstep(.40,.52,length((e-vec2(-.02,-.02))/vec2(.19,.25)))); 
    if(vM.y==1.&&abs(l.y+.12+.05*cos(l.x*9.))<.045&&abs(l.x)<.34) c=vec3(.97,.95,.88); }
  if(vM.y==3.&&abs(l.y+.22)<.13) c=vec3(.93,.92,.88);
  if(vM.y==4.){ float s=sin(l.z*14.+l.x*6.)*sin(l.y*9.+2.); if(s>.35) c=mix(c,vec3(.97,.94,.86),.9); if(l.z<-.5&&length(vec2(abs(l.x)-.42,l.y-.2))<.13) c=vec3(.05); }
  c=mix(c,uAir,(1.-exp(-pow(d/3400.,1.7)))*.7); o=vec4(c*vC.a,vC.a); }`;
const CARD_V = `${HEAD}in vec3 aPos; in vec2 aUV; uniform mat4 uVP; out vec2 vU; void main(){ vU=aUV; gl_Position=uVP*vec4(aPos,1.); }`;
const CARD_F = `${HEAD}in vec2 vU; uniform sampler2D uTex; out vec4 o; void main(){ vec4 c=texture(uTex,vU); if(c.a<.05) discard; o=c; }`;

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

function ball(detail = 2) { // a cube-ish sphere from an octahedron
  let t = []; const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  for (const [a, b, c] of [[0, 1, 2], [2, 1, 3], [3, 1, 5], [5, 1, 0], [2, 4, 0], [3, 4, 2], [5, 4, 3], [0, 4, 5]]) t.push([v[a], v[b], v[c]]);
  for (let i = 0; i < detail; i++) t = t.flatMap(([a, b, c]) => { const m = (p, q) => norm(add(p, q)), x = m(a, b), y = m(b, c), z = m(c, a); return [[a, x, z], [x, b, y], [z, y, c], [x, y, z]]; });
  return new Float32Array(t.flat(2));
}

export class View {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('This game needs WebGL2.');
    this.canvas = canvas;
    const program = (vs, fs, names) => {
      const p = gl.createProgram();
      for (const [k, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + src.slice(0, 200)); gl.attachShader(p, s); }
      names.forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p);
      const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
      return { p, u };
    };
    const mesh = (sizes, instanced = 0) => { const v = gl.createVertexArray(), b = gl.createBuffer(), n = sizes.reduce((a, c) => a + c, 0); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); let at = 0;
      sizes.forEach((s, i) => { gl.enableVertexAttribArray(i + instanced); gl.vertexAttribPointer(i + instanced, s, gl.FLOAT, false, n * 4, at * 4); if (instanced) gl.vertexAttribDivisor(i + instanced, 1); at += s; }); return { v, b, n }; };
    this.pWorld = program(WORLD_V, WORLD_F, ['aPos', 'aNormal', 'aEdge', 'aKind']); this.pSky = program(SKY_V, SKY_F, []);
    this.pInk = program(INK_V, INK_F, ['aPos', 'aColor', 'aUV']); this.pBlot = program(BLOT_V, BLOT_F, ['aBall', 'aAt', 'aSize', 'aColor', 'aMore']); this.pCard = program(CARD_V, CARD_F, ['aPos', 'aUV']);
    this.world = mesh([3, 3, 4, 2]); this.ink = mesh([3, 4, 3]); this.card = mesh([3, 2]); this.none = gl.createVertexArray();
    this.blots = mesh([4, 4, 4, 4], 1); const shape = ball(); this.ballCount = shape.length / 3;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    this.paint = document.createElement('canvas'); this.paint.width = this.paint.height = PX; this.pc = this.paint.getContext('2d');
    this.paintTex = gl.createTexture(); this.cardTex = [0, 1, 2].map(() => gl.createTexture());
    this.air = [0.93, 0.89, 0.80]; this.paper = [0.95, 0.91, 0.83]; this.sun = [1, 0.97, 0.9];
    this.data = new Float32Array(10 * 60000); this.n = 0; this.inst = new Float32Array(16 * 128);
    gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** A new courtyard and a clean sheet. */
  setArena(arena) {
    const { gl } = this, out = [], kinds = { floor: 0, stone: 0, slope: 0, wall: 1, post: 2, beam: 2 };
    for (const b of arena.brushes) for (const f of b.faces) {
      if (b.kind !== 'floor' && f.n[1] < -0.9 && f.pts[0][1] < 5) continue;
      const m = f.pts.length, same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[2] - q[2]) < 0.01;
      const sides = f.pts.map((p, i) => { const q = f.pts[(i + 1) % m]; if (b.hide && ((same(p, b.hide[0]) && same(q, b.hide[1])) || (same(p, b.hide[1]) && same(q, b.hide[0])))) return null;
        if (b.joined && p[0] === q[0] && p[2] === q[2]) return null; // arcs read as one wall
        return { p, n: norm(cross(f.n, add(q, p, -1))) }; });
      const edge = f.pts.map((p) => [0, 1, 2, 3].map((i) => (sides[i] && b.kind !== 'floor' ? Math.abs(dot(add(p, sides[i].p, -1), sides[i].n)) : 1e4)));
      const corner = (i) => out.push(...f.pts[i], ...f.n, ...edge[i], kinds[b.kind], b.kind === 'floor' ? 0 : 1);
      for (let i = 2; i < m; i++) { corner(0); corner(i - 1); corner(i); }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.world.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW); this.worldCount = out.length / 12;
    this.pc.clearRect(0, 0, PX, PX); this.dirty = true; this.pollen = []; this.flashes = []; this.arena = arena;
  }

  // ---------------------------------------------------------------- the sheet under your feet
  at(v) { return (v + MAP) / (MAP * 2) * PX; }
  splat(x, z, r, color, alpha = 0.9) {
    const { pc } = this, X = this.at(x), Z = this.at(z), k = PX / (MAP * 2);
    pc.fillStyle = color; pc.globalAlpha = alpha; pc.beginPath();
    for (let i = 0; i <= 14; i++) { const a = i / 14 * 6.283, q = r * k * (0.75 + 0.45 * Math.random()); pc.lineTo(X + Math.cos(a) * q, Z + Math.sin(a) * q); }
    pc.fill(); for (let i = 0; i < 4; i++) { const a = Math.random() * 6.283, d = r * k * (1.1 + Math.random()); pc.beginPath(); pc.arc(X + Math.cos(a) * d, Z + Math.sin(a) * d, r * k * 0.13, 0, 7); pc.fill(); }
    pc.globalAlpha = 1; this.dirty = true;
  }
  circle(poly, got) {
    const { pc } = this, trace = () => { pc.beginPath(); for (const p of poly) pc.lineTo(this.at(p.x), this.at(p.z)); pc.closePath(); };
    trace(); pc.fillStyle = 'rgba(222,48,24,.20)'; pc.fill('nonzero');
    pc.lineJoin = pc.lineCap = 'round';
    for (const [w, a] of [[7, 0.5], [4.5, 0.85]]) { trace(); pc.strokeStyle = `rgba(206,34,16,${a})`; pc.lineWidth = w; pc.stroke(); }
    pc.globalCompositeOperation = 'destination-out'; pc.strokeStyle = 'rgba(0,0,0,.5)'; pc.lineWidth = 0.8; pc.setLineDash([9, 14]); trace(); pc.stroke(); pc.setLineDash([]); pc.globalCompositeOperation = 'source-over';
    for (const b of got) this.splat(b.x, b.z, (b.r ?? 30) * 1.1, '#17151a', 0.85);
    this.dirty = true;
  }

  // ---------------------------------------------------------------- effects
  drops(x, y, z, color, count, force = 260, size = 5) { for (let i = 0; i < count; i++) { const a = Math.random() * 6.283, s = Math.random(); this.pollen.push({ p: [x, y, z], v: [Math.cos(a) * force * s, force * (0.5 + Math.random()), Math.sin(a) * force * s], c: color, s: size * (0.4 + Math.random()), t: 0, life: 0.5 + Math.random() * 0.6 }); } if (this.pollen.length > 500) this.pollen.splice(0, this.pollen.length - 500); }
  seal(e) { this.circle(e.poly, e.got); this.flashes.push({ poly: e.poly.map((p) => ({ x: p.x, z: p.z, y: this.arena.ground(p.x, p.z) })), t: 0 }); for (const b of e.got) this.drops(b.x, (b.y ?? 0) + 25, b.z, b.id && b.kind ? (b.kind === 'fish' ? GOLD : INK) : RED, b.kind === 'big' ? 30 : 10); }

  /** Two triangles. u, v per corner; mode picks the texture. */
  quad(a, b, c, d, color, alpha, uv, mode) {
    if (this.n > 59990) return; const D = this.data; let i = this.n * 10;
    for (const k of [0, 1, 2, 0, 2, 3]) { const p = k === 0 ? a : k === 1 ? b : k === 2 ? c : d, al = typeof alpha === 'number' ? alpha : alpha[k]; D[i++] = p[0]; D[i++] = p[1]; D[i++] = p[2]; D[i++] = color[0]; D[i++] = color[1]; D[i++] = color[2]; D[i++] = al; D[i++] = uv[k * 2]; D[i++] = uv[k * 2 + 1]; D[i++] = mode; }
    this.n += 6;
  }
  dot(p, r, color, alpha) { const R = this.right, U = this.up, q = (a, b) => [p[0] + (R[0] * a + U[0] * b) * r, p[1] + (R[1] * a + U[1] * b) * r, p[2] + (R[2] * a + U[2] * b) * r]; this.quad(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), color, alpha, [0, 0, 1, 0, 1, 1, 0, 1], 1); }
  flush(vp) {
    if (!this.n) return; const { gl } = this; gl.useProgram(this.pInk.p); gl.uniformMatrix4fv(this.pInk.u.uVP, false, vp); gl.bindVertexArray(this.ink.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.ink.b);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * 10), gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES, 0, this.n); this.n = 0;
  }
  floor(x, z, up = 2.5) { return [x, this.arena.ground(x, z) + up, z]; }
  /** A ring lying on the ground, dashed if you like. */
  ring(x, z, r, width, color, alpha, dash = 0, spin = 0) {
    const n = Math.max(20, Math.ceil(r / 7)), at = (i, q) => { const a = i / n * 6.2832 + spin; return this.floor(x + Math.cos(a) * q, z + Math.sin(a) * q); };
    for (let i = 0; i < n; i++) if (!dash || i % dash < dash * 0.6) this.quad(at(i, r - width), at(i, r + width), at(i + 1, r + width), at(i + 1, r - width), color, alpha, [i * 14, 0, i * 14, 1, i * 14 + 14, 1, i * 14 + 14, 0], 0);
  }

  myLine(g, pos, now, hold) {
    const pts = g.line, life = g.rules.lineTime * 60; if (!pts.length) return;
    const all = [...pts, { x: pos[0], y: pos[1], z: pos[2], t: g.tick }]; let u = 0, back = null;
    for (let i = 0; i < all.length; i++) {
      const p = all[i], a = all[Math.max(0, i - 1)], b = all[Math.min(all.length - 1, i + 1)], old = Math.max(0, Math.min(1, (g.tick - p.t) / life)), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      u += Math.hypot(p.x - a.x, p.z - a.z); const near = Math.min(1, Math.hypot(p.x - pos[0], p.z - pos[2]) / 90), h = (16 + 22 * (1 - old * 0.6)) * near, w = 5 + 5 * (1 - old), y = p.y + 8 + 3 * Math.sin(u * 0.02), g0 = this.floor(p.x, p.z);
      const k = { lo: [p.x, y, p.z], hi: [p.x, y + h, p.z], l: [g0[0] - dz / l * w, g0[1], g0[2] + dx / l * w], r: [g0[0] + dz / l * w, g0[1], g0[2] - dx / l * w], a: old > 0.75 ? 1 - (old - 0.75) * 2.4 : 1, u };
      if (back) { const uv = [back.u, 0, back.u, 1, u, 1, u, 0], al = [back.a, back.a, k.a, k.a]; this.quad(back.l, back.r, k.r, k.l, RED, al.map((v) => v * 0.8), uv, 0); if (near > 0.05) this.quad(back.lo, back.hi, k.hi, k.lo, RED, al, uv, 0); }
      back = k;
    }
    // The end of your line: what you're chasing. And, when a straight run to it would catch something, dots along the ground to it.
    const t = pts[0], pulse = this.calm ? 0 : Math.sin(now * 7) * 3, far = Math.hypot(t.x - pos[0], t.z - pos[2]);
    if (pts.length > 14) {
      this.ring(t.x, t.z, 30 + pulse, 3.5, RED, 1); this.dot([t.x, t.y + 34, t.z], 9 + pulse * 0.4, RED, 1);
      if (hold && far > 60) for (let d = 50; d < far - 30; d += 34) this.dot(this.floor(pos[0] + (t.x - pos[0]) * d / far, pos[2] + (t.z - pos[2]) * d / far, 6), 3.6, RED, 0.9);
    }
  }

  /** The brush in your hand: a dark handle and a red head that greys as you run dry. */
  brush(eye, f, r, u, sway, full) {
    const at = (a, b, c) => add(add(add(eye, r, a), u, b), f, c), tip = [5.4 + sway[0], -5.6 + sway[1], 21], end = [12.5 + sway[0] * 0.5, -13 + sway[1] * 0.5, 7.5];
    const d = norm(add(end, tip, -1)), s = norm(cross(d, [0, 1, 0])), v = cross(s, d), light = norm([-0.4, 0.8, -0.3]), dry = [0.55, 0.5, 0.45];
    const L = Math.hypot(...add(end, tip, -1)), rings = [[0, 0.05, RED], [1.2, 0.55, RED], [2.9, 1.02, RED], [4.4, 0.92, RED], [4.5, 0.74, GOLD], [5.3, 0.74, GOLD], [5.4, 0.6, [0.16, 0.1, 0.1]], [L, 0.72, [0.16, 0.1, 0.1]]];
    const red = [0, 1, 2].map((i) => dry[i] + (RED[i] - dry[i]) * Math.min(1, full * 1.5));
    for (let i = 1; i < rings.length; i++) for (let k = 0; k < 9; k++) {
      const p = (q, a) => { const c = Math.cos(a) * q[1], e = Math.sin(a) * q[1], w = add(add(add(tip, d, q[0]), s, c), v, e); return at(...w); };
      const a = k / 9 * 6.283, b = (k + 1) / 9 * 6.283, m = (a + b) / 2, n = add([s[0] * Math.cos(m), s[1] * Math.cos(m), s[2] * Math.cos(m)], v, Math.sin(m)), lit = 0.62 + 0.5 * Math.max(0, dot(n, light)), c = (rings[i][2] === RED ? red : rings[i][2]).map((x) => x * lit);
      this.quad(p(rings[i - 1], a), p(rings[i - 1], b), p(rings[i], b), p(rings[i], a), c, 1, [0, 0, 0, 0, 0, 0, 0, 0], 2);
    }
  }

  setOffers(offers) {
    const { gl } = this; this.offers = offers;
    offers.forEach((o, i) => {
      const c = document.createElement('canvas'), W = c.width = 320, H = c.height = 460, x = c.getContext('2d'), s = STROKES[o.id];
      x.fillStyle = '#1b181d'; x.fillRect(0, 0, W, 16); x.fillRect(0, H - 16, W, 16); x.fillStyle = '#fbf5e6'; x.fillRect(14, 14, W - 28, H - 28); x.strokeStyle = '#1b181d'; x.lineWidth = 5; x.strokeRect(24, 26, W - 48, H - 52);
      x.fillStyle = '#d42a14'; x.textAlign = 'center'; x.save(); x.translate(W / 2, 158); icon(x, o.id); x.restore();
      x.fillStyle = '#17151a'; x.font = '700 40px Georgia, serif'; x.fillText(s.short, W / 2, 312, W - 64); x.font = '25px Georgia, serif';
      const words = s.notes[o.level - 1].split(' '); let line = '', y = 354; for (const w of words) { if (x.measureText(line + w).width > W - 76) { x.fillText(line.trim(), W / 2, y); y += 31; line = ''; } line += w + ' '; } x.fillText(line.trim(), W / 2, y);
      for (let k = 0; k < s.max; k++) { x.beginPath(); x.arc(W / 2 + (k - (s.max - 1) / 2) * 24, 54, 7, 0, 7); x.lineWidth = 3; x.strokeStyle = '#d42a14'; x.stroke(); if (k < o.level) { x.fillStyle = '#d42a14'; x.fill(); } }
      gl.bindTexture(gl.TEXTURE_2D, this.cardTex[i]); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    });
  }

  draw(g, cam, now, dt) {
    const { gl, canvas } = this, dpr = Math.min(1.5, devicePixelRatio || 1), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } if (!W || !H) return;
    const { eye, forward: f } = cam, z = norm([-f[0], -f[1], -f[2]]), x = this.right = norm(cross(cam.up, z)), y = this.up = cross(z, x), aspect = W / H;
    const fy = 4 / 3 / Math.tan(cam.fov * Math.PI / 360), fx = fy / aspect, near = 2, far = 12000, A = (far + near) / (near - far), B = 2 * far * near / (near - far), t = [-dot(x, eye), -dot(y, eye), -dot(z, eye)], col = (i) => [fx * x[i], fy * y[i], A * z[i], -z[i]];
    const vp = this.vp = new Float32Array([...col(0), ...col(1), ...col(2), fx * t[0], fy * t[1], A * t[2] + B, -t[2]]);
    const today = day(g.page), ease = 1 - Math.exp(-dt * 1.2); for (const k of ['paper', 'air', 'sun']) for (let i = 0; i < 3; i++) this[k][i] += (today[k][i] - this[k][i]) * ease;
    if (this.dirty && now - (this.painted ?? -1) > 0.12) { gl.bindTexture(gl.TEXTURE_2D, this.paintTex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.paint); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.dirty = false; this.painted = now; }
    gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

    let { p, u } = this.pWorld; gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uPaper, this.paper); gl.uniform3fv(u.uAir, this.air); gl.bindTexture(gl.TEXTURE_2D, this.paintTex);
    gl.bindVertexArray(this.world.v); gl.drawArrays(gl.TRIANGLES, 0, this.worldCount);
    ({ p, u } = this.pSky); gl.useProgram(p); const ty = 1 / fy, tx = 1 / fx; gl.uniform3fv(u.uF, f); gl.uniform3fv(u.uR, x.map((v) => v * tx)); gl.uniform3fv(u.uU, y.map((v) => v * ty)); gl.uniform3fv(u.uPaper, this.paper); gl.uniform3fv(u.uAir, this.air); gl.uniform3fv(u.uSun, this.sun);
    gl.bindVertexArray(this.none); gl.depthFunc(gl.LEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);

    // blots
    const kinds = { drip: 0, big: 1, hopper: 2, rubber: 3, fish: 4 }, I = this.inst; let n = 0;
    for (const b of g.blots) { if (n > 126) break; const wait = Math.max(0, b.wait), sp = Math.hypot(b.vx, b.vz);
      const face = b.kind === 'fish' ? Math.atan2(-b.vx, -b.vz) : Math.atan2(b.x - eye[0], b.z - eye[2]);
      const squat = b.hop && !b.leap ? 0.55 : b.leap ? 1.3 : 1 + (this.calm ? 0 : 0.10 * Math.sin(now * 9 + b.id * 2)), r = b.r, fall = wait > 0 ? wait * wait * 620 + r : 0;
      const c = b.kind === 'rubber' ? BLUE : b.kind === 'fish' ? GOLD : b.kind === 'hopper' ? [0.17, 0.05, 0.17] : INK;
      I.set([b.x, (wait ? fall : b.y) + b.hopY + r * (b.kind === 'fish' ? 1.6 + 0.3 * Math.sin(now * 3) : 0.42), b.z, face, ...(b.kind === 'fish' ? [r * 0.62, r * 0.75, r * 1.5] : [r / Math.sqrt(squat), r * squat * (b.kind === 'hopper' ? 1.5 : 1.12), r / Math.sqrt(squat)]), this.calm ? 0 : 0.05, ...c, 1, b.id, kinds[b.kind], b.hop ? 1 : 0, sp], n * 16); n++; }
    if (n) { ({ p, u } = this.pBlot); gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform3fv(u.uEye, eye); gl.uniform3fv(u.uAir, this.air); gl.uniform1f(u.uTime, this.calm ? 0 : now); gl.bindVertexArray(this.blots.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.blots.b); gl.bufferData(gl.ARRAY_BUFFER, I.subarray(0, n * 16), gl.STREAM_DRAW); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.ballCount, n); }

    // scrolls you can pick
    if (g.phase === 'pick' && g.offers.length) { ({ p, u } = this.pCard); gl.useProgram(p); gl.uniformMatrix4fv(u.uVP, false, vp); gl.bindVertexArray(this.card.v); gl.bindBuffer(gl.ARRAY_BUFFER, this.card.b);
      g.offers.forEach((o, i) => { const dx = eye[0] - o.x, dz = eye[2] - o.z, l = Math.hypot(dx, dz) || 1, sx = dz / l * 50, sz = -dx / l * 50, lo = o.y + 26 + (this.calm ? 0 : 5 * Math.sin(now * 1.7 + i)), hi = lo + 144, v = [[-1, lo, 0, 1], [1, lo, 1, 1], [1, hi, 1, 0], [-1, lo, 0, 1], [1, hi, 1, 0], [-1, hi, 0, 0]].flatMap(([s, h, a, b]) => [o.x + sx * s, h, o.z + sz * s, a, b]);
        gl.bindTexture(gl.TEXTURE_2D, this.cardTex[i]); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STREAM_DRAW); gl.drawArrays(gl.TRIANGLES, 0, 6); }); }

    // loose ink
    gl.enable(gl.BLEND); gl.depthMask(false);
    const spin = this.calm ? 0 : now * 0.35;
    if (g.phase === 'pick') for (const o of g.offers) this.ring(o.x, o.z, 128, 4, INK, 0.8, 3, spin);
    for (const b of g.blots) { if (b.wait > 0) { const k = 1 - Math.min(1, b.wait / 1.1); this.ring(b.x, b.z, b.r * (1.5 - 0.5 * k), 3, INK, 0.5 + 0.5 * k); }
      else { const h = b.hopY > 1 ? 0.6 : 0.95; this.ring(b.x, b.z, b.r * 0.7, b.r * 0.55 * h, INK, 0.45); if (b.kind === 'big') this.ring(b.x, b.z, b.r * 1.25, 3, INK, 0.6, 4, spin); if (b.kind === 'hopper' && b.hop && !b.leap) this.ring(b.x, b.z, 40, 4, RED, 0.9);
        if (b.kind === 'fish') { const a = Math.atan2(b.vx, b.vz), s = Math.sin(a), c = Math.cos(a), y0 = b.y + b.r * 1.6, w = Math.sin(now * 12) * 9, q = [b.x - s * 34, y0, b.z - c * 34], e = [b.x - s * 66 + c * w, y0, b.z - c * 66 - s * w]; this.quad(add(q, [0, 3, 0]), add(q, [0, -3, 0]), add(e, [0, -20, 0]), add(e, [0, 24, 0]), GOLD, 1, [0, 0, 0, 1, 40, 1, 40, 0], 2); } } }
    this.myLine(g, cam.pos, now, cam.hold);
    for (const s of this.flashes) { s.t += dt; const k = s.t / 0.55, h = 170 * Math.sqrt(k); if (k < 1) for (let i = 0, j = s.poly.length - 1; i < s.poly.length; j = i++) { const a = s.poly[j], b = s.poly[i]; this.quad([a.x, a.y + h * 0.35, a.z], [a.x, a.y + h, a.z], [b.x, b.y + h, b.z], [b.x, b.y + h * 0.35, b.z], RED, (1 - k) * 0.8 * Math.min(1, Math.max(0, Math.hypot(a.x - eye[0], a.z - eye[2]) - 110) / 260), [i * 13, 0, i * 13, 1, i * 13 + 13, 1, i * 13 + 13, 0], 0); } }
    this.flashes = this.flashes.filter((s) => s.t < 0.55);
    for (const q of this.pollen) { q.t += dt; q.v[1] -= 700 * dt; for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * dt; if (q.p[1] > 0) this.dot(q.p, q.s, q.c, 1); }
    this.pollen = this.pollen.filter((q) => q.t < q.life && q.p[1] > 0);
    if (cam.rope) { const { from, to, sag } = cam.rope, side = norm(cross(add(to, from, -1), f)); let prev = null; for (let i = 0; i <= 16; i++) { const k = i / 16, q = add(from, add(to, from, -1), k); q[1] -= Math.sin(k * Math.PI) * sag; const w = 0.35 + 2.4 * k, s = [add(q, side, w), add(q, side, -w)]; if (prev) this.quad(prev[0], prev[1], s[1], s[0], RED, 1, [0, 0, 0, 0, 0, 0, 0, 0], 2); prev = s; } this.dot(to, 9, RED, 1); }
    this.flush(vp);
    if (!cam.noHand) { gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); this.brush(eye, f, x, y, cam.sway, cam.full); this.flush(vp); }
  }
}

/** Simple brush drawings for the scrolls, about 180 wide. */
export function icon(x, id) {
  x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#d42a14'; x.fillStyle = '#d42a14'; x.lineWidth = 15;
  const go = (...p) => { x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) x.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); x.stroke(); };
  if (id === 'hook') { go(-62, 62, -10, 20, 34, -38); go(34, -38, 74, -76, 72, -22, 66, 2, 40, -4); }
  if (id === 'slide') { go(-78, 44, 10, 70, 80, 22); go(-46, 8, 0, 26, 44, -2); go(-10, -30, 10, -18, 34, -34); }
  if (id === 'strafe') { go(-70, 52, 60, 60, 58, -10, 50, -66, -14, -46); x.beginPath(); x.moveTo(-44, -40); x.lineTo(-2, -78); x.lineTo(4, -20); x.fill(); }
  if (id === 'jump') { go(-74, 60, -50, -20, -20, 56); go(-20, 56, 12, -90, 62, -40); x.beginPath(); x.arc(66, -56, 13, 0, 7); x.fill(); }
  if (id === 'wall') { go(-50, -74, -56, 0, -50, 74); go(4, 66, 30, 10, 14, -28); go(46, 40, 72, -20, 54, -70); }
  if (id === 'sprint') { go(-76, -34, 0, -42, 70, -34); go(-52, 6, 10, -2, 76, 8); go(-76, 46, -10, 38, 40, 48); }
  if (id === 'line') { go(-80, 30, -40, -70, 0, 0, 40, 70, 80, -30); }
  if (id === 'bleed') { x.beginPath(); x.arc(0, 0, 40, 0, 7); x.stroke(); x.lineWidth = 6; x.setLineDash([12, 16]); x.beginPath(); x.arc(0, 0, 72, 0, 7); x.stroke(); x.setLineDash([]); }
  if (id === 'well') { go(-60, -20, -50, 70, 0, 66, 50, 70, 60, -20); go(-34, 8, 0, 24, 34, 8); x.beginPath(); x.arc(0, -52, 14, 0, 7); x.fill(); }
  if (id === 'keep') { x.beginPath(); x.arc(-12, 6, 46, 0.2, 6.6); x.stroke(); go(34, 18, 60, 26, 84, -6); }
  if (id === 'lure') { for (const [a, b] of [[-30, 30], [6, 44], [34, 14], [-4, 4]]) { x.beginPath(); x.arc(a, b, 19, 0, 7); x.fill(); } go(-66, -14, -30, -74, 40, -52); }
}
