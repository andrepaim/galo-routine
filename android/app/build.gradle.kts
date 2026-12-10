import java.net.URI

plugins {
    id("com.android.application") version "8.13.2"
    id("org.jetbrains.kotlin.android") version "2.3.21"
}

val apiOrigin = providers.gradleProperty("galoApiOrigin")
    .orElse(providers.environmentVariable("GALO_ANDROID_API_ORIGIN"))
    .orElse("")
    .get()
    .trimEnd('/')

if (apiOrigin.isNotEmpty()) {
    val uri = URI(apiOrigin)
    val localDebug = uri.scheme == "http" && uri.host in listOf("localhost", "127.0.0.1", "10.0.2.2")
    require(
        (uri.scheme == "https" || localDebug) && uri.host != null &&
            uri.userInfo == null && uri.query == null && uri.fragment == null && uri.path.isEmpty()
    ) { "galoApiOrigin must be an HTTPS origin or a loopback HTTP origin" }
}

android {
    namespace = "br.com.andrepaim.galoroutine"
    compileSdk = 36

    defaultConfig {
        applicationId = "br.com.andrepaim.galoroutine"
        minSdk = 30
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0-alpha.1"
        buildConfigField("String", "API_ORIGIN", "\"$apiOrigin\"")
    }

    buildFeatures { buildConfig = true }

    sourceSets.named("main") {
        assets.srcDir(rootProject.layout.projectDirectory.dir("../pronto/generated"))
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
}
