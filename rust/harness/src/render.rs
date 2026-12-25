//! Draws brushes with a world-space grid (the grid is what makes speed readable), plus coloured lines.
//! The same picture as `src/render.js`.
use eframe::glow::{self, HasContext as _};
use legendary_movement::{Brush, Kind, Vec3};

const SKY: [f32; 3] = [0.80, 0.85, 0.88];

fn color(kind: Kind) -> [f32; 3] {
    match kind {
        Kind::Floor => [0.40, 0.45, 0.50],
        Kind::Prop => [0.56, 0.53, 0.47],
        Kind::Ramp => [0.72, 0.58, 0.34],
        Kind::Wall => [0.27, 0.56, 0.60],
        Kind::Hook => [0.72, 0.36, 0.28],
        Kind::Finish => [0.36, 0.62, 0.38],
    }
}

const SOLID_VS: &str = "in vec3 aPos; in vec3 aNormal; in vec3 aColor; uniform mat4 uVP; out vec3 vPos; out vec3 vNormal; out vec3 vColor;
void main(){ vPos=aPos; vNormal=aNormal; vColor=aColor; gl_Position=uVP*vec4(aPos,1.); }";
const SOLID_FS: &str = "precision highp float; in vec3 vPos; in vec3 vNormal; in vec3 vColor; uniform vec3 uEye; uniform vec3 uSky; out vec4 o;
float grid(vec2 p, float size, float width){
  vec2 q=p/size, w=max(fwidth(q),vec2(1e-5)), g=abs(fract(q-.5)-.5);
  vec2 l=1.-smoothstep(vec2(0.),w*width,g); return max(l.x,l.y)*clamp(1.-max(w.x,w.y)*2.,0.,1.);
}
void main(){
  vec3 n=normalize(vNormal), t=abs(n.y)>.99?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),n)), b=cross(n,t);
  vec2 p=vec2(dot(vPos,t),dot(vPos,b));
  float light=.62+.30*max(0.,dot(n,normalize(vec3(.35,.85,.4))))+.10*n.x*n.x;
  float d=distance(vPos,uEye);
  vec3 c=vColor*light;
  c=mix(c,c*.86,grid(p,16.,1.)*.5*(1.-smoothstep(150.,700.,d)));
  c=mix(c,c*1.18+.03,grid(p,64.,1.2)*.6); c=mix(c,vec3(.95),grid(p,256.,1.8)*.5);
  c=mix(c,uSky,1.-exp(-pow(d/6500.,1.6)));
  o=vec4(c,1.);
}";
const LINE_VS: &str = "in vec3 aPos; in vec3 aColor; uniform mat4 uVP; out vec3 vC; void main(){ vC=aColor; gl_Position=uVP*vec4(aPos,1.); }";
const LINE_FS: &str = "precision highp float; in vec3 vC; out vec4 o; void main(){ o=vec4(vC,1.); }";

struct Mesh { program: glow::Program, vao: glow::VertexArray, buffer: glow::Buffer, count: i32 }

pub struct Renderer { solid: Mesh, lines: Mesh }

/// One frame's camera.
#[derive(Clone, Copy)]
pub struct View { pub eye: Vec3, pub forward: Vec3, pub up: Vec3, pub fov: f64 }

fn bytes(v: &[f32]) -> Vec<u8> { v.iter().flat_map(|f| f.to_ne_bytes()).collect() }

/// `attributes` are vec3s, tightly packed in this order.
unsafe fn mesh(gl: &glow::Context, version: &str, vs: &str, fs: &str, attributes: &[&str]) -> Result<Mesh, String> {
    let program = gl.create_program()?;
    for (kind, source) in [(glow::VERTEX_SHADER, vs), (glow::FRAGMENT_SHADER, fs)] {
        let shader = gl.create_shader(kind)?;
        gl.shader_source(shader, &format!("{version}\n{source}"));
        gl.compile_shader(shader);
        if !gl.get_shader_compile_status(shader) { return Err(gl.get_shader_info_log(shader)); }
        gl.attach_shader(program, shader);
        gl.delete_shader(shader);
    }
    for (i, name) in attributes.iter().enumerate() { gl.bind_attrib_location(program, i as u32, name); }
    gl.link_program(program);
    if !gl.get_program_link_status(program) { return Err(gl.get_program_info_log(program)); }
    let (vao, buffer) = (gl.create_vertex_array()?, gl.create_buffer()?);
    gl.bind_vertex_array(Some(vao));
    gl.bind_buffer(glow::ARRAY_BUFFER, Some(buffer));
    for i in 0..attributes.len() as i32 {
        gl.enable_vertex_attrib_array(i as u32);
        gl.vertex_attrib_pointer_f32(i as u32, 3, glow::FLOAT, false, attributes.len() as i32 * 12, i * 12);
    }
    gl.bind_vertex_array(None);
    Ok(Mesh { program, vao, buffer, count: 0 })
}

impl Renderer {
    pub fn new(gl: &glow::Context, version: &str, brushes: &[Brush]) -> Result<Self, String> {
        let mut data: Vec<f32> = Vec::new();
        for b in brushes {
            for f in &b.faces {
                for i in 2..f.points.len() {
                    for p in [f.points[0], f.points[i - 1], f.points[i]] {
                        data.extend(p.iter().chain(&f.normal).map(|v| *v as f32));
                        data.extend(color(b.kind));
                    }
                }
            }
        }
        // SAFETY: plain OpenGL calls on the context eframe made current for us.
        unsafe {
            let mut solid = mesh(gl, version, SOLID_VS, SOLID_FS, &["aPos", "aNormal", "aColor"])?;
            solid.count = data.len() as i32 / 9;
            gl.bind_buffer(glow::ARRAY_BUFFER, Some(solid.buffer));
            gl.buffer_data_u8_slice(glow::ARRAY_BUFFER, &bytes(&data), glow::STATIC_DRAW);
            Ok(Self { solid, lines: mesh(gl, version, LINE_VS, LINE_FS, &["aPos", "aColor"])? })
        }
    }

    /// `lines` holds x, y, z, r, g, b per vertex, two vertices per segment. egui has set the viewport already.
    pub fn draw(&self, gl: &glow::Context, view: View, aspect: f64, lines: &[f32]) {
        let vp = view_projection(view, aspect);
        // SAFETY: as above. egui resets its own state after every paint callback.
        unsafe {
            gl.enable(glow::DEPTH_TEST);
            gl.depth_mask(true);
            gl.depth_func(glow::LESS);
            gl.disable(glow::BLEND);
            gl.disable(glow::CULL_FACE);
            gl.clear_color(SKY[0], SKY[1], SKY[2], 1.0);
            gl.clear(glow::COLOR_BUFFER_BIT | glow::DEPTH_BUFFER_BIT);

            let uniform = |m: &Mesh, name: &str| gl.get_uniform_location(m.program, name);
            gl.use_program(Some(self.solid.program));
            gl.uniform_matrix_4_f32_slice(uniform(&self.solid, "uVP").as_ref(), false, &vp);
            gl.uniform_3_f32(uniform(&self.solid, "uEye").as_ref(), view.eye[0] as f32, view.eye[1] as f32, view.eye[2] as f32);
            gl.uniform_3_f32(uniform(&self.solid, "uSky").as_ref(), SKY[0], SKY[1], SKY[2]);
            gl.bind_vertex_array(Some(self.solid.vao));
            gl.draw_arrays(glow::TRIANGLES, 0, self.solid.count);

            if !lines.is_empty() {
                gl.use_program(Some(self.lines.program));
                gl.uniform_matrix_4_f32_slice(uniform(&self.lines, "uVP").as_ref(), false, &vp);
                gl.bind_vertex_array(Some(self.lines.vao));
                gl.bind_buffer(glow::ARRAY_BUFFER, Some(self.lines.buffer));
                gl.buffer_data_u8_slice(glow::ARRAY_BUFFER, &bytes(lines), glow::DYNAMIC_DRAW);
                gl.draw_arrays(glow::LINES, 0, lines.len() as i32 / 6);
            }
            gl.bind_vertex_array(None);
            gl.disable(glow::DEPTH_TEST);
        }
    }
}

fn dot(a: Vec3, b: Vec3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn cross(a: Vec3, b: Vec3) -> Vec3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }

/// `fov` is horizontal on a 4:3 screen, the Source convention; wider screens see more to the sides.
fn view_projection(v: View, aspect: f64) -> [f32; 16] {
    let (near, far) = (2.0, 20000.0);
    let z = v.forward.map(|c| -c);
    let x = cross(v.up, z);
    let x = x.map(|c| c / dot(x, x).sqrt());
    let y = cross(z, x);
    let fy = 4.0 / 3.0 / (v.fov.to_radians() / 2.0).tan();
    let (fx, a, b) = (fy / aspect, (far + near) / (near - far), 2.0 * far * near / (near - far));
    let mut m = [0.0f32; 16];
    for i in 0..3 {
        let col = [fx * x[i], fy * y[i], a * z[i], -z[i]];
        for j in 0..4 { m[i * 4 + j] = col[j] as f32; }
    }
    let t = [-dot(x, v.eye), -dot(y, v.eye), -dot(z, v.eye)];
    for (j, c) in [fx * t[0], fy * t[1], a * t[2] + b, -t[2]].into_iter().enumerate() { m[12 + j] = c as f32; }
    m
}
