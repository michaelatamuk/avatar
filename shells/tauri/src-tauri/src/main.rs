// Avatar Tauri 2 desktop shell (scaffold).
// Reuses the built PWA in web/dist; tray, global hotkey and desktop-pet window
// are configured in tauri.conf.json. Signed auto-update requires an operator
// supplied public key (AVATAR_UPDATE_PUBKEY) and a real update endpoint.

#[tauri::command]
fn open_studio() {
    // The main webview already points at the bundled PWA.
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![open_studio])
        .run(tauri::generate_context!())
        .expect("error while running Avatar desktop shell");
}
