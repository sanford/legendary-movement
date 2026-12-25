//! Practice world for smoovement. `cargo run --release -p smoovement-harness`
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod controls;
mod render;
mod sim;

use eframe::egui;

fn main() -> eframe::Result {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--help" || a == "-h") {
        println!("smoovement-harness [--self-test IMAGE.ppm]\n\n  --self-test   play by itself for three seconds, save a picture and exit");
        return Ok(());
    }
    let self_test = args.iter().position(|a| a == "--self-test").map(|i| args.get(i + 1).cloned().unwrap_or_else(|| "self-test.ppm".into()));
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default().with_inner_size([1440.0, 860.0]).with_min_inner_size([900.0, 560.0]),
        renderer: eframe::Renderer::Glow,
        depth_buffer: 24,
        multisampling: 4,
        ..Default::default()
    };
    eframe::run_native("smoovement", options, Box::new(|cc| Ok(Box::new(app::App::new(cc, self_test)?))))
}
