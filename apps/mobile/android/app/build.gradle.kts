plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("dev.flutter.flutter-gradle-plugin")
}

val releaseKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
val releaseKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
val releaseStorePassword = System.getenv("ANDROID_STORE_PASSWORD")

val releaseSigningConfigured =
    !releaseKeystorePath.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    !releaseStorePassword.isNullOrBlank()

val validateReleaseSigning = tasks.register("validateReleaseSigning") {
    group = "verification"
    description = "Validates Android release signing credentials."

    doLast {
        require(!releaseKeystorePath.isNullOrBlank()) {
            "Missing ANDROID_KEYSTORE_PATH."
        }

        require(!releaseKeyAlias.isNullOrBlank()) {
            "Missing ANDROID_KEY_ALIAS."
        }

        require(!releaseStorePassword.isNullOrBlank()) {
            "Missing ANDROID_STORE_PASSWORD."
        }

        val keystore = file(releaseKeystorePath)

        require(keystore.exists() && keystore.isFile) {
            "Android release keystore file was not found."
        }

        require(keystore.length() > 0) {
            "Android release keystore file is empty."
        }
    }
}

android {
    namespace = "com.mishwar.mobile"

    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "com.mishwar.mobile"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        if (releaseSigningConfigured) {
            create("release") {
                storeFile = file(releaseKeystorePath!!)
                keyAlias = releaseKeyAlias
                storePassword = releaseStorePassword
                keyPassword = releaseStorePassword
            }
        }
    }

    buildTypes {
        release {
            if (releaseSigningConfigured) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(
            org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
        )
    }
}

androidComponents {
    beforeVariants(selector().withBuildType("debug")) { variantBuilder ->
        variantBuilder.enable = false
    }
}

tasks.configureEach {
    if (name == "packageRelease" || name == "packageReleaseBundle") {
        dependsOn(validateReleaseSigning)
    }
}

flutter {
    source = "../.."
}
