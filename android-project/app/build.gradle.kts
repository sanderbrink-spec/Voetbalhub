import java.util.Properties
import java.security.MessageDigest
plugins {
    id("com.android.application")
}

android {
    namespace = "nl.voetbalhub.app"
    compileSdk = 36
    buildToolsVersion = "36.0.0"

    defaultConfig {
        applicationId = if (providers.gradleProperty("veldioPreview51").orNull == "true") "nl.voetbalhub.preview51" else "nl.voetbalhub.app1"
        manifestPlaceholders["appLabel"] = if (providers.gradleProperty("veldioPreview51").orNull == "true") "Veldio 71 Test" else "Veldio"
        minSdk = 24
        targetSdk = 36
        versionCode = 112
        versionName = "4.72"

    }

    buildFeatures {
        buildConfig = true
    }

    val signingPropertiesFile = rootProject.file("keystore.properties")
    if (signingPropertiesFile.exists()) {
        val signingProperties = Properties().apply {
            load(signingPropertiesFile.inputStream())
        }
        signingConfigs {
            create("release") {
                storeFile = rootProject.file(signingProperties.getProperty("storeFile"))
                storePassword = signingProperties.getProperty("storePassword")
                keyAlias = signingProperties.getProperty("keyAlias")
                keyPassword = signingProperties.getProperty("keyPassword")
            }
        }
        buildTypes {
            getByName("release") {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.browser:browser:1.8.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")

}

// Exact, previously reviewed Veldio artwork only. The Android client still
// verifies the server-authorized SHA256 before displaying a bundled cover.
val approvedStadiumCovers = mapOf(
        "stadium116-feyenoord-preview-night.webp" to "9b96297ee9de327a5a9755aec6f829ca6050065143c2713bb22c3be9a95cf5e8",
        "stadium116-ajax-preview-day.webp" to "7d9938f13e9d18bad642c86957b03ca3cca53d4eea5fdbabd645f9ee613f5dda",
        "stadium116-ajax-preview-night.webp" to "fa26773b901cf9eee2808f723f4181477794a518864d7d27d607c680a7aaa0fe",
        "stadium116-sparta-report-night.webp" to "6488de83e3395deeeabc84ac2baea67157e793bde4996dc247850d08cd38edd5",
        "stadium116-utrecht-preview-day.webp" to "b50f776466f1a4a67ae43c34ece4e8623029ab0114c6e7036cb94a411d20772e",
        "stadium116-utrecht-report-night.webp" to "45385553f42f8ddea1a19a865a34b60294f6fd9f481419cfce1dbfa44f1a10b4",
        "stadium116-telstar-preview-day.webp" to "bec81da39c4e9f1e4569849626ae4d56e395dc32c0502a24e78de839800c6fec",
        "stadium116-ajax-report-night.webp" to "df910e56269beece4ad7f983b68dcd1626b388fc8125594918ab1b74d4aab629",
        "stadium116-ajax-report-day.webp" to "da0968a352086cf7657da277712f65b7567712c721e8cdf7dc6dbf74d7d057d5",
        "stadium116-excelsior-preview-day.webp" to "c365322f99d6468b05c6323d82cbcf5899e25b562ebd1de79a08fb3f3b3e80bf",
        "stadium116-excelsior-report-night.webp" to "d2adbb7ed03747226fb181576b56c87a6ecaef5096488aff9a9a0adddce9d350",
        "stadium116-telstar-report-night.webp" to "d1c04215ab77189cedcd55d2a07c78f2158ff9c7ab5a424a7abad1a017e0b3f3",
        "neutral-football.webp" to "c29ab5b17618704dbdc24f52e9eba2024a4370e8509c23f5f18169d2316466eb"
)
val stadiumCoverSource = rootProject.projectDir.parentFile.resolve("public/stadium116")
val generatedCovers = layout.buildDirectory.dir("generated/approvedStadiumCovers")
val bundleApprovedStadiumCovers = tasks.register("bundleApprovedStadiumCovers") {
    inputs.files(approvedStadiumCovers.keys.map { stadiumCoverSource.resolve(it) })
    inputs.property("approvedSha256", approvedStadiumCovers)
    outputs.dir(generatedCovers)
    doLast {
        val destination = generatedCovers.get().asFile
        destination.deleteRecursively()
        val stadium = destination.resolve("stadium116")
        check(stadium.mkdirs() || stadium.isDirectory)
        approvedStadiumCovers.forEach { (name, expectedSha) ->
            val source = stadiumCoverSource.resolve(name)
            val bytes = source.readBytes()
            val actualSha = MessageDigest.getInstance("SHA-256")
                .digest(bytes).joinToString("") { "%02x".format(it.toInt() and 0xff) }
            check(actualSha == expectedSha) { "Reviewed stadium cover changed: " + name }
            source.copyTo(stadium.resolve(name), overwrite = true)
        }
    }
}
android.sourceSets.getByName("main").assets.srcDir(generatedCovers)
tasks.named("preBuild").configure { dependsOn(bundleApprovedStadiumCovers) }
