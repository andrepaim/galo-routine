import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val apiOrigin = providers.gradleProperty("galoApiOrigin")
    .orElse(providers.environmentVariable("GALO_ANDROID_API_ORIGIN"))
    .orElse("")
    .get()
    .trimEnd('/')

if (apiOrigin.isNotEmpty()) {
    val uri = URI(apiOrigin)
    val localOrigin = uri.scheme == "http" && uri.host in listOf("localhost", "127.0.0.1", "10.0.2.2")
    require(
        (uri.scheme == "https" || localOrigin) && uri.host != null &&
            uri.userInfo == null && uri.query == null && uri.fragment == null && uri.path.isEmpty()
    ) { "galoApiOrigin must be an HTTPS origin or a loopback HTTP origin" }
}

val prontoAssets = rootProject.layout.projectDirectory.dir("../pronto/generated")
require(listOf("galo.json", "cards.json").all { prontoAssets.file(it).asFile.isFile }) {
    "Generate the Pronto program and DivKit cards using the instructions in pronto/README.md."
}

android {
    namespace = "br.com.andrepaim.galoroutine"
    compileSdk = 36

    defaultConfig {
        applicationId = "br.com.andrepaim.galoroutine"
        minSdk = 30
        targetSdk = 35
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        versionCode = 7
        versionName = "1.0.0-rc.1"
        buildConfigField("String", "API_ORIGIN", "\"$apiOrigin\"")
    }

    buildFeatures { buildConfig = true }

    sourceSets.named("main") {
        assets.srcDir(prontoAssets)
        assets.srcDir("../shared/src/main/assets")
        java.srcDir("../shared/src/main/java")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

kotlin { jvmToolchain(21) }

dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.1")
    implementation("com.pronto:divkit-android:0.1.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.squareup.okhttp3:okhttp-sse:4.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
}
