use serde::Deserialize;
use serde_json::{json, Value};
use windows_sys::Win32::{
    Graphics::Gdi::{CreateRectRgn, GetWindowRgn, PtInRegion},
    UI::{
        Input::KeyboardAndMouse::{
            SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYEVENTF_KEYUP,
            MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEINPUT,
        },
        WindowsAndMessaging::{
            GetAncestor, GetWindowLongW, GetWindowRect, IsWindowVisible, SetCursorPos,
            WindowFromPoint, GA_ROOT, GWL_EXSTYLE, WS_EX_NOACTIVATE, WS_EX_TOPMOST,
        },
    },
};

use super::*;

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub(crate) enum TestAction {
    Inspect,
    Move { x: i32, y: i32 },
    Hit { x: i32, y: i32 },
    DragButton { down: bool },
}

fn rect_values(rect: RECT) -> [i32; 4] {
    [
        rect.left,
        rect.top,
        rect.right - rect.left,
        rect.bottom - rect.top,
    ]
}

fn drag_button(down: bool) -> Result<(), String> {
    let keyboard = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VK_MENU,
                dwFlags: if down { 0 } else { KEYEVENTF_KEYUP },
                ..Default::default()
            },
        },
    };
    let mouse = INPUT {
        r#type: INPUT_MOUSE,
        Anonymous: INPUT_0 {
            mi: MOUSEINPUT {
                dwFlags: if down {
                    MOUSEEVENTF_LEFTDOWN
                } else {
                    MOUSEEVENTF_LEFTUP
                },
                ..Default::default()
            },
        },
    };
    let input = if down {
        [keyboard, mouse]
    } else {
        [mouse, keyboard]
    };
    if unsafe { SendInput(2, input.as_ptr(), std::mem::size_of::<INPUT>() as i32) } != 2 {
        return Err(format!(
            "Could not inject drag input: {}",
            io::Error::last_os_error()
        ));
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn screen_edge_test(action: TestAction) -> Result<Value, String> {
    with_fleet(|fleet| {
        match action {
            TestAction::Move { x, y } => {
                if unsafe { SetCursorPos(x, y) } == 0 {
                    return Err(format!(
                        "Could not move cursor: {}",
                        io::Error::last_os_error()
                    ));
                }
            }
            TestAction::DragButton { down } => drag_button(down)?,
            TestAction::Inspect | TestAction::Hit { .. } => {}
        }
        let overlays = fleet
            .screens
            .iter()
            .filter_map(|screen| {
                let panel = fleet.panels.get(&screen.id)?;
                let layout = panel.layout?;
                let hwnd = panel.hwnd().ok()?;
                let mut frame = RECT::default();
                // Read the real HWND, independently of the requested layout.
                let (style, visible, focused) = unsafe {
                    if GetWindowRect(hwnd, &mut frame) == 0 {
                        return None;
                    }
                    (
                        GetWindowLongW(hwnd, GWL_EXSTYLE) as u32,
                        IsWindowVisible(hwnd) != 0,
                        GetForegroundWindow() == hwnd,
                    )
                };
                let hits = if let TestAction::Hit { x, y } = action {
                    let point = POINT { x, y };
                    let region = Region(unsafe { CreateRectRgn(0, 0, 0, 0) });
                    Some(json!({
                        "inRegion": unsafe {
                            GetWindowRgn(hwnd, region.0) != 0
                                && PtInRegion(region.0, x - frame.left, y - frame.top) != 0
                        },
                        "onWindow": unsafe { GetAncestor(WindowFromPoint(point), GA_ROOT) == hwnd },
                    }))
                } else {
                    None
                };
                let [left, top, right, bottom] = screen.work;
                Some(json!({
                    "id": screen.id,
                    "label": panel.window.label(),
                    "work": [left, top, right - left, bottom - top],
                    "frame": rect_values(frame),
                    "capsule": rect_values(screen.physical(layout.capsule)),
                    "card": layout.card.map(|card| rect_values(screen.physical(card))),
                    "visible": visible,
                    "focused": focused,
                    "noActivate": style & WS_EX_NOACTIVATE != 0,
                    "topmost": style & WS_EX_TOPMOST != 0,
                    "hits": hits,
                }))
            })
            .collect::<Vec<_>>();
        Ok(json!({
            "pid": std::process::id(),
            "state": fleet.state(),
            "dragging": fleet.drag.is_some(),
            "overlays": overlays,
        }))
    })
    .ok_or_else(|| "Screen Edge is unavailable".to_string())?
}
