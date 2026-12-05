plugins {
    id("com.android.application") version "9.5.3" apply false
    // AGP 9 compiles Kotlin itself; these pin the Kotlin version it and the plugins below use.
    id("org.jetbrains.kotlin.plugin.compose") version "2.5.0" apply false
    id("org.jetbrains.kotlin.plugin.serialization") version "2.5.0" apply false
    // Screenshot tests (src/test/.../ScreenshotTest.kt) on the JVM with Robolectric.
    id("io.github.takahirom.roborazzi") version "1.81.0" apply false
}
