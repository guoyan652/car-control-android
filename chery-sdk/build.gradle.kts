// chery-sdk 模块：奇瑞云端车辆 SDK
// 源码来自 https://github.com/q10283245/chery-cloud-sdk （MIT License）
// 插件版本由根 build.gradle.kts 统一声明，此处不写 version，避免多模块版本冲突
plugins {
    id("com.android.library")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.github.cheryvehiclesdk"
    compileSdk = 35
    defaultConfig { minSdk = 26 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    // 协议配置资源：protocol_defaults.json / stsp_defaults.json / control_catalog.json
    // 会被合并进最终 APK 的 assets，供 Config.bundled(context) 读取
    sourceSets["main"].assets.srcDir("src/main/assets")
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}
