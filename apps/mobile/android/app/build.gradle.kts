plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.mishwar.mobile"

    compileSdk = flutter.compileSdkVersion

    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        applicationId = "com.mishwar.mobile"

        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion

        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    val releaseKeystorePath =
        System.getenv("ANDROID_KEYSTORE_PATH")
            ?: error("Missing ANDROID_KEYSTORE_PATH")

    val releaseKeyAlias =
        System.getenv("ANDROID_KEY_ALIAS")
            ?: error("Missing ANDROID_KEY_ALIAS")

    val releaseKeyPassword =
        System.getenv("ANDROID_KEY_PASSWORD")
            ?: error("Missing ANDROID_KEY_PASSWORD")

    val releaseStorePassword =
        System.getenv("ANDROID_STORE_PASSWORD")
            ?: error("Missing ANDROID_STORE_PASSWORD")

    val releaseKeystoreFile = file(releaseKeystorePath)

    require(releaseKeystoreFile.exists()) {
        "Android release keystore file was not found."
    }

    signingConfigs {
        create("release") {
            storeFile = releaseKeystoreFile
            keyAlias = releaseKeyAlias
            keyPassword = releaseKeyPassword
            storePassword = releaseStorePassword
        }
    }

    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
        }
    }
}

flutter {
    source = "../.."
}
