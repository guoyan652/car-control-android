// app/build.gradle.kts — 应用模块构建配置
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.zhixing.carcontrol"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.zhixing.carcontrol"
        minSdk = 26          // Android 8.0+（用自适应图标，覆盖约 95% 设备）
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        // debug 构建会用 debug keystore 自动签名，产物可直接安装到手机
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        viewBinding = false
    }
}

dependencies {
    implementation(project(":chery-sdk"))   // 奇瑞云端车辆 SDK
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
}
