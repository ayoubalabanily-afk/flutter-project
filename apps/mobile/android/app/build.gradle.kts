import java.io.File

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

val releaseKeystoreFile: File? =
    if (releaseSigningConfigured) {
        file(releaseKeystorePath!!)
    } else {
        null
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

    signingConfigs {
        if (releaseSigningConfigured) {
            create("release") {
                requireNotNull(releaseKeystoreFile).let {
                    require(it.exists()) {
                        "Android release keystore file was not found."
                    }
                    storeFile = it
                }

                keyAlias = releaseKeyAlias
                storePassword = releaseStorePassword
                keyPassword = releaseStorePassword
            }
        }
    }

    buildTypes {
        debug {
            // Standard Android debug signing.
        }

        release {
            if (!releaseSigningConfigured) {
                error(
                    "Release signing is not configured. " +
                    "Provide the Android release signing secrets."
                )
            }

            signingConfig = signingConfigs.getByName("release")
        }
    }
}

flutter {
    source = "../.."
}
