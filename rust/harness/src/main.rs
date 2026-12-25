//! Practice world for Legendary Movement. `cargo run --release -p legendary-movement-harness`
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod controls;
mod render;
mod sim;

use eframe::egui;

fn main() -> eframe::Result {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--help" || a == "-h") {
        println!("legendary-movement-harness [--self-test IMAGE.ppm]\n\n  --self-test   play by itself for three seconds, save a picture and exit");
        return Ok(());
    }
    let self_test = args.iter().position(|a| a == "--self-test").map(|i| args.get(i + 1).cloned().unwrap_or_else(|| "self-test.ppm".into()));
    let run = |multisampling| eframe::run_native("Legendary Movement", eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default().with_inner_size([1440.0, 860.0]).with_min_inner_size([900.0, 560.0]),
        renderer: eframe::Renderer::Glow,
        depth_buffer: 24,
        multisampling,
        ..Default::default()
    }, Box::new(|cc| Ok(Box::new(app::App::new(cc, self_test.clone())?))));
    match run(4) {
        Err(eframe::Error::NoGlutinConfigs(..)) => run(0), // some displays have no anti-aliasing
        result => result,
    }
}
