fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().plugin(
            "updater",
            tauri_build::InlinedPlugin::new()
                .commands(&["download", "status", "install"])
                .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
        ),
    )
    .expect("failed to run tauri-build");
}
