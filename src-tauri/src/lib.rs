use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::time::Duration;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, State,
};

#[derive(Clone, Debug, Deserialize)]
struct HitRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

struct OverlayHitState {
    rects: Mutex<Vec<HitRect>>,
    pointer_active: AtomicBool,
}

impl Default for OverlayHitState {
    fn default() -> Self {
        Self {
            rects: Mutex::new(Vec::new()),
            pointer_active: AtomicBool::new(false),
        }
    }
}

#[tauri::command]
fn set_interactive_rects(rects: Vec<HitRect>, state: State<'_, Arc<OverlayHitState>>) {
    if let Ok(mut guard) = state.rects.lock() {
        *guard = rects;
    }
}

#[tauri::command]
fn set_pointer_active(active: bool, state: State<'_, Arc<OverlayHitState>>) {
    state.pointer_active.store(active, Ordering::SeqCst);
}

fn fit_overlay_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if let Ok(monitors) = app.available_monitors() {
        if monitors.len() > 1 {
            let mut min_x = i32::MAX;
            let mut min_y = i32::MAX;
            let mut max_x = i32::MIN;
            let mut max_y = i32::MIN;

            for monitor in &monitors {
                let pos = monitor.position();
                let size = monitor.size();
                min_x = min_x.min(pos.x);
                min_y = min_y.min(pos.y);
                max_x = max_x.max(pos.x + size.width as i32);
                max_y = max_y.max(pos.y + size.height as i32);
            }

            let width = (max_x - min_x).max(640) as u32;
            // Subtract 1px from height so Windows never treats the transparent overlay as exclusive fullscreen.
            let height = (max_y - min_y - 1).max(480) as u32;
            let _ = window.set_position(Position::Physical(PhysicalPosition::new(min_x, min_y)));
            let _ = window.set_size(Size::Physical(PhysicalSize::new(width, height)));
            return;
        }
    }

    if let Ok(Some(monitor)) = app.primary_monitor() {
        let area = monitor.work_area();
        let _ = window.set_position(Position::Physical(PhysicalPosition::new(
            area.position.x,
            area.position.y,
        )));
        let _ = window.set_size(Size::Physical(PhysicalSize::new(
            area.size.width,
            area.size.height,
        )));
    }
}

fn spawn_hit_test_loop(app: AppHandle, state: Arc<OverlayHitState>) {
    std::thread::spawn(move || {
        let mut currently_ignoring = false;
        const HIT_PADDING: f64 = 2.0;

        loop {
            std::thread::sleep(Duration::from_millis(16));

            let Some(window) = app.get_webview_window("main") else {
                break;
            };

            let should_ignore = if state.pointer_active.load(Ordering::SeqCst) {
                false
            } else if let (Ok(cursor), Ok(win_pos), Ok(scale)) = (
                window.cursor_position(),
                window.outer_position(),
                window.scale_factor(),
            ) {
                let lx = (cursor.x - win_pos.x as f64) / scale;
                let ly = (cursor.y - win_pos.y as f64) / scale;

                let is_hit = if let Ok(rects) = state.rects.lock() {
                    rects.iter().any(|r| {
                        lx >= r.x - HIT_PADDING
                            && lx <= r.x + r.width + HIT_PADDING
                            && ly >= r.y - HIT_PADDING
                            && ly <= r.y + r.height + HIT_PADDING
                    })
                } else {
                    false
                };

                !is_hit
            } else {
                false
            };

            if should_ignore != currently_ignoring {
                if window.set_ignore_cursor_events(should_ignore).is_ok() {
                    currently_ignoring = should_ignore;
                }
            }
        }
    });
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Photo", true, None::<&str>)?;
    let controls = MenuItem::with_id(app, "controls", "Show Settings", true, None::<&str>)?;
    let pick = MenuItem::with_id(app, "pick", "Pick Photo", true, None::<&str>)?;
    let click_through =
        MenuItem::with_id(app, "click-through", "Toggle Pass Clicks", true, None::<&str>)?;
    let theme = MenuItem::with_id(app, "theme", "Toggle Theme", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&show, &controls, &pick, &click_through, &theme, &quit],
    )?;

    let icon = app
        .default_window_icon()
        .expect("missing default window icon")
        .clone();

    let _tray = TrayIconBuilder::with_id("main-tray")
        .icon(icon)
        .menu(&menu)
        .tooltip("Pngup")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let id = event.id.as_ref();
            if id == "quit" {
                app.exit(0);
                return;
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
            }

            match id {
                "show" => {
                    let _ = app.emit("tray-action", "show");
                }
                "controls" => {
                    let _ = app.emit("tray-action", "show-controls");
                }
                "pick" => {
                    let _ = app.emit("tray-action", "pick-photo");
                }
                "click-through" => {
                    let _ = app.emit("tray-action", "toggle-click-through");
                }
                "theme" => {
                    let _ = app.emit("tray-action", "toggle-theme");
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                }
                let _ = app.emit("tray-action", "show-controls");
            }
        })
        .build(app)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let hit_state = Arc::new(OverlayHitState::default());

    tauri::Builder::default()
        .manage(hit_state.clone())
        .invoke_handler(tauri::generate_handler![
            set_interactive_rects,
            set_pointer_active
        ])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(move |app| {
            setup_tray(app.handle())?;
            fit_overlay_window(app.handle());
            spawn_hit_test_loop(app.handle().clone(), hit_state.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
