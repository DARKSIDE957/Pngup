use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, AtomicI32, Ordering},
    Arc, Mutex,
};
use std::time::Duration;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, State,
};

#[cfg(target_os = "windows")]
#[repr(C)]
struct WinPoint {
    x: i32,
    y: i32,
}

#[cfg(target_os = "windows")]
extern "system" {
    fn GetCursorPos(lp_point: *mut WinPoint) -> i32;
}

#[cfg(target_os = "windows")]
fn get_cursor_pos_physical() -> Option<(f64, f64)> {
    let mut pt = WinPoint { x: 0, y: 0 };
    let ok = unsafe { GetCursorPos(&mut pt) };
    if ok != 0 {
        Some((pt.x as f64, pt.y as f64))
    } else {
        None
    }
}

#[cfg(not(target_os = "windows"))]
fn get_cursor_pos_physical() -> Option<(f64, f64)> {
    None
}

#[derive(Clone, Debug, Deserialize)]
struct HitRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

struct OverlayHitState {
    rects: Mutex<Vec<HitRect>>,
    rects_initialized: AtomicBool,
    pointer_active: AtomicBool,
    origin_x: AtomicI32,
    origin_y: AtomicI32,
}

impl Default for OverlayHitState {
    fn default() -> Self {
        Self {
            rects: Mutex::new(Vec::new()),
            rects_initialized: AtomicBool::new(false),
            pointer_active: AtomicBool::new(false),
            origin_x: AtomicI32::new(0),
            origin_y: AtomicI32::new(0),
        }
    }
}

#[tauri::command]
fn set_interactive_rects(rects: Vec<HitRect>, state: State<'_, Arc<OverlayHitState>>) {
    if let Ok(mut guard) = state.rects.lock() {
        *guard = rects;
        state.rects_initialized.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
fn set_pointer_active(active: bool, state: State<'_, Arc<OverlayHitState>>) {
    state.pointer_active.store(active, Ordering::SeqCst);
}

fn fit_overlay_window(app: &AppHandle, state: &OverlayHitState) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    // Fit the single overlay window to the primary monitor's work area so DPI scaling
    // is uniform across the entire window and the Windows taskbar remains unobstructed.
    if let Ok(Some(monitor)) = app.primary_monitor() {
        let area = monitor.work_area();
        state.origin_x.store(area.position.x, Ordering::SeqCst);
        state.origin_y.store(area.position.y, Ordering::SeqCst);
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
        const HIT_PADDING_PX: f64 = 6.0;

        loop {
            std::thread::sleep(Duration::from_millis(16));

            let Some(window) = app.get_webview_window("main") else {
                break;
            };

            // Never enable click-through before the frontend has reported its interactive rects.
            if !state.rects_initialized.load(Ordering::SeqCst) {
                continue;
            }

            let should_ignore = if state.pointer_active.load(Ordering::SeqCst) {
                false
            } else if let Some((cx, cy)) = get_cursor_pos_physical() {
                let rx = cx - state.origin_x.load(Ordering::SeqCst) as f64;
                let ry = cy - state.origin_y.load(Ordering::SeqCst) as f64;

                let is_hit = if let Ok(rects) = state.rects.lock() {
                    rects.iter().any(|r| {
                        rx >= r.x - HIT_PADDING_PX
                            && rx <= r.x + r.width + HIT_PADDING_PX
                            && ry >= r.y - HIT_PADDING_PX
                            && ry <= r.y + r.height + HIT_PADDING_PX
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
            fit_overlay_window(app.handle(), &hit_state);
            spawn_hit_test_loop(app.handle().clone(), hit_state.clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
