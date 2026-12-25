// Small WebGL2 renderer: flat-shaded brushes with a world-space grid (the grid is what makes speed
// readable), plus coloured lines for the trail and rope.
import { cross, dot, norm, sub } from './world.js';

const COLORS = {
  floor: [0.40, 0.45, 0.50], prop: [0.56, 0.53, 0.47], ramp: [0.72, 0.58, 0.34],
  wall: [0.27, 0.56, 0.60], hook: [0.72, 0.36, 0.28], finish: [0.36, 0.62, 0.38],
  body: [0.95, 0.45, 0.20], trail: [0.98, 0.80, 0.30], // used by the clip maker
};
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

/** fov is horizontal on a 4:3 screen, the Source convention; wider screens see more to the sides. */
export function viewProjection(eye, forward, up, fov43, aspect) {
  const near = 2, far = 20000, z = norm(sub([0, 0, 0], forward)), x = norm(cross(up, z)), y = cross(z, x);
  const fy = 4 / 3 / Math.tan(fov43 * Math.PI / 360), fx = fy / aspect, a = (far + near) / (near - far), b = 2 * far * near / (near - far);
  const t = [-dot(x, eye), -dot(y, eye), -dot(z, eye)];
  const col = (i) => [fx * x[i], fy * y[i], a * z[i], -z[i]];
  return new Float32Array([...col(0), ...col(1), ...col(2), fx * t[0], fy * t[1], a * t[2] + b, -t[2]]);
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
    const vao = (attrs) => {
      const v = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, attrs * 12, i * 12); }
      return { v, buf };
    };
    this.solid = program(VS, FS, ['aPos', 'aNormal', 'aColor']);
    this.line = program(LVS, LFS, ['aPos', 'aColor']);

    this.mesh = vao(3);
    this.setBrushes(world.brushes);
    this.lines = vao(2);
    gl.enable(gl.DEPTH_TEST);
  }

  setBrushes(brushes) {
    const { gl } = this, data = [];
    for (const b of brushes) for (const f of b.faces)
      for (let i = 2; i < f.pts.length; i++) for (const q of [f.pts[0], f.pts[i - 1], f.pts[i]]) data.push(...q, ...f.n, ...COLORS[b.kind]);
    gl.bindVertexArray(this.mesh.v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    this.count = data.length / 9;
  }

  /** lines: flat array of [x,y,z,r,g,b] vertices, two per segment. */
  draw(eye, forward, up, hfov, lines) {
    const { gl, canvas } = this, dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (!w || !h) return;
    const vp = viewProjection(eye, forward, up, hfov, w / h);
    gl.viewport(0, 0, w, h);
    gl.clearColor(...SKY, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.solid);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.solid, 'uVP'), false, vp);
    gl.uniform3fv(gl.getUniformLocation(this.solid, 'uEye'), eye);
    gl.uniform3fv(gl.getUniformLocation(this.solid, 'uSky'), SKY);
    gl.bindVertexArray(this.mesh.v);
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
    if (lines.length) {
      gl.useProgram(this.line);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.line, 'uVP'), false, vp);
      gl.bindVertexArray(this.lines.v);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lines.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lines), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.LINES, 0, lines.length / 6);
    }
  }
}
