fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .plugin(
                "updater",
                tauri_build::InlinedPlugin::new()
                    .commands(&["download", "status", "install"])
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            )
            .plugin(
                "usage",
                tauri_build::InlinedPlugin::new()
                    .commands(&["permission", "openSettings", "daily", "week"])
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            )
            .plugin(
                "haptics",
                tauri_build::InlinedPlugin::new()
                    .commands(&["vibrate", "cancel"])
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            )
            .plugin(
                "guard",
                tauri_build::InlinedPlugin::new()
                    .commands(&[
                        "policyAccess",
                        "openPolicyAccess",
                        "overlayGranted",
                        "openOverlay",
                        "dnd",
                        "installedApps",
                        "startGuard",
                        "stopGuard",
                        "a11yEnabled",
                        "openA11y",
                    ])
                    .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
            ),
    )
    .expect("failed to run tauri-build");
}
