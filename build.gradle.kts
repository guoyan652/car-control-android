// build.gradle.kts — 根构建脚本：声明插件版本，不在此应用插件
plugins {
    // 与 chery-sdk 模块对齐：AGP 8.9.2 / Kotlin 2.1.20
    id("com.android.application") version "8.9.2" apply false
    id("com.android.library") version "8.9.2" apply false
    id("org.jetbrains.kotlin.android") version "2.1.20" apply false
}
