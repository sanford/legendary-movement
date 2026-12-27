//! The window: menus, sliders and HUD around a [`Sim`].
use eframe::egui::{self, viewport::CursorGrab, Align2, Color32, FontId, Pos2, Rect, RichText, Stroke, ViewportCommand};
use eframe::egui_glow::{CallbackFn, ShaderVersion};
use legendary_movement::practice::STATIONS;
use legendary_movement::{ClimbZone, EventKind, Input, Params, Source, KMH_PER_UNIT, PRESETS, SPECS};
use std::sync::Arc;

use crate::controls::{Action, Command, Controls, Layout};
use crate::render::Renderer;
use crate::sim::{Sim, HISTORY};

const TEAL: Color32 = Color32::from_rgb(0x5f, 0xd3, 0xc6);
const YELLOW: Color32 = Color32::from_rgb(0xf2, 0xc1, 0x4e);
const CORAL: Color32 = Color32::from_rgb(0xff, 0x8f, 0x6b);
const GREEN: Color32 = Color32::from_rgb(0x8f, 0xdc, 0x7a);
const SHADE: Color32 = Color32::from_rgba_premultiplied(18, 24, 28, 190);
const REPO: &str = "https://github.com/sanford/legendary-movement";

const KEYS: [(&str, &str); 8] = [
    ("Move, look", "WASD, mouse"),
    ("Jump, double jump", "Space"),
    ("Crouch, slide", "C or left Ctrl"),
    ("Grapple, let go", "E, Q or right mouse"),
    ("Tap forward", "Wheel up, for tap-strafing"),
    ("Respawn, trail", "R, T"),
    ("Change station", "1 to 8"),
    ("Pause and tune", "Esc"),
];

fn source(s: Source) -> (Color32, &'static str) {
    match s {
        Source::Game => (TEAL, "Checked against Titanfall 2 settings"),
        Source::Recon => (YELLOW, "Community reconstruction or measurement"),
        Source::Guess => (CORAL, "A guess: tune by feel"),
    }
}

struct SelfTest { path: String, seconds: f64, shot: bool }

pub struct App {
    sim: Sim,
    controls: Controls,
    renderer: Arc<Renderer>,
    playing: bool,
    self_test: Option<SelfTest>,
}

impl App {
    pub fn new(cc: &eframe::CreationContext, self_test: Option<String>) -> Result<Self, String> {
        let gl = cc.gl.as_ref().ok_or("This needs OpenGL 3.1 or newer.")?;
        let mut look = egui::Visuals::dark();
        look.panel_fill = Color32::from_rgb(0x1c, 0x25, 0x2b);
        look.override_text_color = Some(Color32::from_rgb(0xe8, 0xee, 0xf0));
        look.weak_text_color = Some(Color32::from_rgb(0xa9, 0xb7, 0xbd));
        cc.egui_ctx.set_visuals(look);
        cc.egui_ctx.all_styles_mut(|s| s.spacing.item_spacing = egui::vec2(8.0, 6.0));
        let sim = Sim::new();
        let renderer = Arc::new(Renderer::new(gl, ShaderVersion::get(gl).version_declaration(), &sim.world.brushes)?);
        let mut app = Self { sim, controls: Controls::new(), renderer, playing: false, self_test: None };
        app.respawn(0);
        if let Some(path) = self_test {
            app.self_test = Some(SelfTest { path, seconds: 0.0, shot: false });
            app.playing = true;
        }
        Ok(app)
    }

    fn respawn(&mut self, station: usize) {
        self.sim.respawn(station);
        self.controls.reset();
        self.controls.yaw = STATIONS[station].yaw;
        self.controls.pitch = 0.0;
    }

    fn set_playing(&mut self, ctx: &egui::Context, on: bool) {
        self.playing = on;
        self.controls.reset();
        if self.self_test.is_some() { return; }
        // X11 can't lock the pointer, only confine it, so ask for that first and let the better one win.
        for grab in if on { &[CursorGrab::Confined, CursorGrab::Locked][..] } else { &[CursorGrab::None] } {
            ctx.send_viewport_cmd(ViewportCommand::CursorGrab(*grab));
        }
        ctx.send_viewport_cmd(ViewportCommand::CursorVisible(!on));
    }

    fn command(&mut self, ctx: &egui::Context, command: Command) {
        match command {
            Command::TogglePlay => self.set_playing(ctx, !self.playing),
            Command::Pause => self.set_playing(ctx, false),
            Command::Respawn => self.respawn(self.sim.station),
            Command::Trail => self.sim.show_trail = !self.sim.show_trail,
            Command::Station(i) => self.respawn(i),
        }
    }

    fn simulate(&mut self, ctx: &egui::Context, dt: f64) {
        if let Some(c) = self.controls.poll_pad(&self.sim.params, dt, self.playing) { self.command(ctx, c); }
        if self.self_test.is_none() && self.playing {
            if !ctx.input(|i| i.focused) { self.set_playing(ctx, false); }
            for e in ctx.input(|i| i.events.clone()) {
                if !self.playing { break; }
                if let Some(c) = self.controls.event(&e, &self.sim.params) { self.command(ctx, c); }
            }
            if cfg!(target_os = "linux") && self.playing { // keep a merely confined pointer away from the edges
                ctx.send_viewport_cmd(ViewportCommand::CursorPosition(ctx.content_rect().center()));
            }
        }
        if !self.playing { return; }
        let auto = self.self_test.is_some();
        let controls = &mut self.controls;
        let mut turn = 0.0;
        let fell = self.sim.advance(dt, &mut turn, |p| {
            if auto { Input { forward: 1.0, crouch: p.tick > 45, jump_pressed: p.tick > 60 && p.grounded, ..Default::default() } } else { controls.sample() }
        });
        self.controls.yaw += turn;
        if fell { self.respawn(self.sim.station); }
    }

    fn scene(&mut self, ui: &mut egui::Ui, dt: f64) -> Rect {
        let rect = ui.max_rect();
        let view = self.sim.view(dt, self.controls.yaw, self.controls.pitch, self.playing);
        let lines = self.sim.lines(view, self.controls.yaw);
        let renderer = self.renderer.clone();
        let draw = move |info: egui::PaintCallbackInfo, painter: &eframe::egui_glow::Painter| {
            let aspect = info.viewport.width() as f64 / info.viewport.height().max(1.0) as f64;
            renderer.draw(painter.gl(), view, aspect, &lines);
        };
        ui.painter().add(egui::PaintCallback { rect, callback: Arc::new(CallbackFn::new(draw)) });
        rect
    }

    fn hud(&self, ui: &egui::Ui, rect: Rect) {
        let (paint, sim, player) = (ui.painter(), &self.sim, &self.sim.player);
        let text = |pos: Pos2, align: Align2, size: f32, color: Color32, s: String| {
            paint.text(pos + egui::vec2(1.5, 1.5), align, &s, FontId::proportional(size), Color32::from_black_alpha(170));
            paint.text(pos, align, s, FontId::proportional(size), color);
        };
        let speed = player.speed();
        let (mid, bottom) = (rect.center(), rect.bottom());

        let in_range = player.grapple_point().is_none() && player.aim_grapple(self.controls.yaw, self.controls.pitch, &sim.params, &sim.world).is_some();
        paint.circle_filled(mid, 4.0, Color32::from_black_alpha(150));
        paint.circle_filled(mid, 2.5, if in_range { TEAL } else { Color32::WHITE });

        text(egui::pos2(mid.x, bottom - 92.0), Align2::CENTER_BOTTOM, 46.0, Color32::WHITE, format!("{speed:.0}"));
        text(egui::pos2(mid.x, bottom - 78.0), Align2::CENTER_CENTER, 15.0, Color32::WHITE,
            format!("{:.0} km/h   {}   peak {:.0}", speed * KMH_PER_UNIT, player.state().name(), sim.peak));
        let wait = player.slide_cooldown();
        let slide = if wait > 0.0 { format!("slide boost in {wait:.1} s") } else { "slide boost ready".into() };
        text(egui::pos2(mid.x, bottom - 58.0), Align2::CENTER_CENTER, 13.0, if wait > 0.0 { Color32::LIGHT_GRAY } else { TEAL }, slide);

        text(rect.left_top() + egui::vec2(18.0, 14.0), Align2::LEFT_TOP, 17.0, Color32::WHITE, format!("{}  {}", sim.station + 1, STATIONS[sim.station].name));
        if let Some(t) = sim.timer() { text(egui::pos2(mid.x, rect.top() + 16.0), Align2::CENTER_TOP, 24.0, Color32::WHITE, t); }
        for (i, (line, _)) in sim.feed.iter().filter(|(_, tick)| player.tick - tick < 240).enumerate() {
            text(egui::pos2(mid.x, mid.y + 60.0 + i as f32 * 22.0), Align2::CENTER_TOP, 17.0, if i == 0 { YELLOW } else { Color32::from_white_alpha(170) }, line.clone());
        }

        // Speed over the last eight seconds, with the sprint speed dashed.
        let graph = Rect::from_min_size(egui::pos2(rect.left() + 18.0, bottom - 118.0), egui::vec2((rect.width() * 0.28).min(330.0), 100.0));
        paint.rect_filled(graph, 5.0, SHADE);
        let top = (sim.peak * 1.1).max(600.0);
        let at = |i: usize, v: f64| egui::pos2(egui::lerp(graph.x_range(), i as f32 / HISTORY as f32), egui::remap(v as f32, 0.0..=top as f32, graph.bottom() - 3.0..=graph.top() + 3.0));
        let sprint = [at(0, sim.params.sprint_speed), at(HISTORY, sim.params.sprint_speed)];
        paint.extend(egui::Shape::dashed_line(&sprint, Stroke::new(1.0, Color32::from_white_alpha(90)), 4.0, 4.0));
        paint.line(sim.history.iter().enumerate().map(|(i, s)| at(i, s.speed)).collect(), Stroke::new(2.0, Color32::WHITE));
        for (i, s) in sim.history.iter().enumerate() {
            let color = match s.mark {
                Some(EventKind::Slide { .. }) => YELLOW,
                Some(EventKind::WallKick { .. } | EventKind::WallJump { .. }) => TEAL,
                Some(EventKind::Lurch { .. }) => CORAL,
                Some(EventKind::WallBounce { .. } | EventKind::Superglide { .. } | EventKind::MantleBoost) => GREEN,
                _ => continue,
            };
            paint.circle_filled(at(i, s.speed), 3.5, color);
        }

        // Height gauge for wall bounces: shown on a wall, or in the air about to meet one.
        let p = &sim.params;
        let climbing = player.state() == legendary_movement::State::Climb;
        if p.climb != 0.0 && p.wall_bounce != 0.0 && (climbing || player.predict_wall(p, &sim.world, 0.4, true).is_some()) {
            let bar = Rect::from_center_size(mid + egui::vec2(120.0, 0.0), egui::vec2(14.0, 160.0));
            let y = |h: f64| egui::remap_clamp(h as f32, 0.0..=p.climb_cutoff as f32, bar.bottom()..=bar.top());
            paint.rect_filled(bar, 3.0, SHADE);
            let hot = climbing && player.climb_zone(p) == ClimbZone::Green;
            let zone = Rect::from_x_y_ranges(bar.x_range(), y(p.bounce_high)..=y(p.bounce_low));
            paint.rect_filled(zone, 0.0, if hot { GREEN } else { GREEN.gamma_multiply(0.55) });
            let here = y(player.climb_height());
            paint.line_segment([egui::pos2(bar.left() - 5.0, here), egui::pos2(bar.right() + 5.0, here)], Stroke::new(3.0, Color32::WHITE));
        }

        // Keys, so recordings show what was pressed.
        let origin = rect.right_bottom() - egui::vec2(150.0, 118.0);
        for (label, action, x, y, w) in [
            ("W", Action::Forward, 1.0, 0.0, 1.0), ("A", Action::Left, 0.0, 1.0, 1.0), ("S", Action::Back, 1.0, 1.0, 1.0), ("D", Action::Right, 2.0, 1.0, 1.0),
            ("Crouch", Action::Crouch, 0.0, 2.0, 1.5), ("Jump", Action::Jump, 1.5, 2.0, 1.5),
        ] {
            let key = Rect::from_min_size(origin + egui::vec2(x * 44.0, y * 34.0), egui::vec2(w * 44.0 - 4.0, 30.0));
            let on = self.controls.down(action);
            paint.rect_filled(key, 4.0, if on { TEAL } else { SHADE });
            paint.text(key.center(), Align2::CENTER_CENTER, label, FontId::proportional(13.0), if on { Color32::BLACK } else { Color32::LIGHT_GRAY });
        }
    }

    fn menu(&mut self, ui: &mut egui::Ui) {
        ui.add_space(8.0);
        ui.horizontal(|ui| {
            ui.heading(RichText::new("Legendary Movement").size(26.0).strong());
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| ui.hyperlink_to("Guide and code", REPO));
        });
        ui.label("Movement inspired by Titanfall® and Apex Legends™. Practice the moves, then change the numbers on the right and feel the difference.");
        ui.add_space(6.0);
        let play = egui::Button::new(RichText::new("Play").size(19.0).strong().color(Color32::BLACK)).fill(TEAL).min_size(egui::vec2(110.0, 42.0));
        if ui.add(play).clicked() { self.set_playing(ui.ctx(), true); }
        ui.add_space(10.0);
        egui::ScrollArea::vertical().auto_shrink(false).show(ui, |ui| {
            ui.strong("Stations");
            for (i, s) in STATIONS.iter().enumerate() {
                let b = egui::Button::selectable(i == self.sim.station, format!("{}  {}", i + 1, s.name)).min_size(egui::vec2(ui.available_width(), 28.0));
                if ui.add(b).clicked() {
                    self.respawn(i);
                    self.set_playing(ui.ctx(), true);
                }
            }
            ui.add_space(10.0);
            ui.strong("Keyboard and mouse");
            egui::Grid::new("keys").num_columns(2).spacing([24.0, 6.0]).show(ui, |ui| {
                for (what, how) in KEYS { ui.weak(what); ui.label(how); ui.end_row(); }
            });
            ui.add_space(10.0);
            ui.strong("Gamepad");
            ui.label(match &self.controls.pad_name {
                Some(name) => format!("{name}. Start plays and pauses."),
                None => "None detected. Plug one in, or press a button to wake it.".into(),
            });
            egui::ComboBox::from_id_salt("layout").width(240.0).selected_text(self.controls.layout.name()).show_ui(ui, |ui| {
                for l in Layout::ALL { ui.selectable_value(&mut self.controls.layout, l, l.name()); }
            });
            ui.add_space(14.0);
            ui.weak(RichText::new("An independent fan project inspired by these games. It is our own interpretation, not an exact recreation, and is not affiliated with, sponsored by or endorsed by Electronic Arts or Respawn Entertainment. Titanfall and Apex Legends are trademarks or registered trademarks of Electronic Arts Inc. and/or its affiliates.").size(11.0));
        });
    }

    fn tuning(&mut self, ui: &mut egui::Ui) {
        ui.add_space(8.0);
        let params = &mut self.sim.params;
        ui.horizontal(|ui| {
            egui::ComboBox::from_id_salt("preset").width(190.0).selected_text("Load a preset...").show_ui(ui, |ui| {
                for name in PRESETS {
                    if ui.selectable_label(false, name).clicked() { load_preset(params, name); }
                }
            });
            if ui.button("Copy values").on_hover_text("Copies what you changed, using the names in params.json").clicked() { ui.ctx().copy_text(changed(params)); }
        });
        for s in [Source::Game, Source::Recon, Source::Guess] {
            let (color, name) = source(s);
            ui.horizontal(|ui| { dot(ui, color); ui.weak(name); });
        }
        ui.separator();
        egui::ScrollArea::vertical().auto_shrink(false).show(ui, |ui| {
            for group in SPECS.chunk_by(|a, b| a.group == b.group) {
                ui.collapsing(RichText::new(group[0].group).strong(), |ui| {
                    for spec in group {
                        if spec.name == "volume" { continue; } // this version is silent
                        let Some(value) = params.get_mut(spec.name) else { continue };
                        let (color, name) = source(spec.source);
                        ui.horizontal(|ui| {
                            dot(ui, color).on_hover_text(name);
                            let label = ui.label(if *value == spec.default { RichText::new(spec.label) } else { RichText::new(spec.label).strong().color(YELLOW) });
                            if !spec.note.is_empty() { label.on_hover_text(spec.note); }
                            if *value != spec.default && ui.small_button("Reset").clicked() { *value = spec.default; }
                        });
                        if (spec.min, spec.max, spec.step) == (0.0, 1.0, 1.0) {
                            let mut on = *value != 0.0;
                            if ui.checkbox(&mut on, "On").changed() { *value = on as i32 as f64; }
                        } else {
                            ui.spacing_mut().slider_width = ui.available_width() - 80.0;
                            ui.add(egui::Slider::new(value, spec.min..=spec.max).step_by(spec.step));
                        }
                    }
                });
            }
        });
    }

    fn run_self_test(&mut self, ctx: &egui::Context, dt: f64) {
        let Some(test) = &mut self.self_test else { return };
        test.seconds += dt;
        if test.shot || test.seconds < 3.0 { return; }
        test.shot = true;
        self.playing = false; // so the picture shows the panels too
        let (path, ticks, speed, seconds) = (test.path.clone(), self.sim.player.tick, self.sim.player.speed(), test.seconds);
        let done = ctx.clone();
        ctx.send_viewport_cmd(ViewportCommand::Screenshot(egui::ScreenshotCallback::new(move |image| {
            let mut ppm = format!("P6\n{} {}\n255\n", image.resolution()[0], image.resolution()[1]).into_bytes();
            ppm.extend(image.pixels().iter().flat_map(|p| [p.r(), p.g(), p.b()]));
            let saved = std::fs::write(&path, ppm);
            println!("{ticks} ticks in {seconds:.2} s, speed {speed:.0}, picture {}", if saved.is_ok() { &path } else { "NOT saved" });
            done.send_viewport_cmd(ViewportCommand::Close);
        })));
    }
}

fn dot(ui: &mut egui::Ui, color: Color32) -> egui::Response {
    let (rect, response) = ui.allocate_exact_size(egui::vec2(10.0, 14.0), egui::Sense::hover());
    ui.painter().circle_filled(rect.center(), 4.0, color);
    response
}

/// Everything that differs from the defaults, as JSON.
fn changed(p: &Params) -> String {
    let rows: Vec<_> = SPECS.iter().filter_map(|s| p.get(s.name).filter(|v| *v != s.default).map(|v| format!("  \"{}\": {v}", s.name))).collect();
    if rows.is_empty() { "{}".into() } else { format!("{{\n{}\n}}", rows.join(",\n")) }
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        let dt = (ctx.input(|i| i.unstable_dt) as f64).min(0.1);
        self.simulate(&ctx, dt);
        self.run_self_test(&ctx, dt);

        if !self.playing {
            egui::Panel::left("menu").exact_size(380.0).resizable(false).show(ui, |ui| self.menu(ui));
            egui::Panel::right("tuning").exact_size(330.0).resizable(false).show(ui, |ui| self.tuning(ui));
        }
        egui::CentralPanel::default().frame(egui::Frame::NONE).show(ui, |ui| {
            let rect = self.scene(ui, dt);
            self.hud(ui, rect);
            if !self.playing && ui.interact(rect, ui.scope_id().with("scene"), egui::Sense::click()).clicked() { self.set_playing(&ctx, true); }
        });
        ctx.request_repaint();
    }
}

/// Sensitivity, field of view, volume and the like are yours, not the preset's.
fn load_preset(params: &mut Params, name: &str) {
    let mut next = Params::preset(name).unwrap_or_default();
    for spec in SPECS.iter().filter(|s| matches!(s.group, "Look" | "Harness")) {
        if let (Some(to), Some(from)) = (next.get_mut(spec.name), params.get(spec.name)) { *to = from; }
    }
    *params = next;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_preset_leaves_your_own_settings_alone() {
        let mut p = Params { mouse_sens: 1.2, volume: 0.0, ..Params::default() };
        load_preset(&mut p, "Apex-inspired");
        assert_eq!((p.mouse_sens, p.volume, p.jump_height), (1.2, 0.0, 56.0));
    }

    #[test]
    fn copies_only_what_changed() {
        let mut p = Params::default();
        assert_eq!(changed(&p), "{}");
        p.slide_boost = 200.0;
        assert_eq!(changed(&p), "{\n  \"slideBoost\": 200\n}");
    }
}
