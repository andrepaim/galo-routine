plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val frontend = rootProject.layout.projectDirectory.dir("../frontend")
val buildCraqueWeb by tasks.registering(Exec::class) {
    workingDir(frontend.asFile)
    commandLine("npm", "run", "build:craque")
    inputs.files(fileTree(frontend) {
        include("src/**", "craque/**", "*.json", "*.ts", "*.js", "*.html")
    })
    outputs.dir(frontend.dir("dist-craque"))
}
val bundledWeb = layout.buildDirectory.dir("generated/webAssets")
val packageCraqueWeb by tasks.registering(Sync::class) {
    dependsOn(buildCraqueWeb)
    from(frontend.dir("dist-craque")) { into("craque") }
    into(bundledWeb)
}

android {
    namespace = "br.com.andrepaim.rotinadecraque"
    compileSdk = 36
    defaultConfig {
        applicationId = "br.com.andrepaim.rotinadecraque"
        minSdk = 30
        targetSdk = 36
        versionCode = 4
        versionName = "0.1.0-preview.4"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    sourceSets.named("main") {
        assets.srcDir(bundledWeb)
        assets.srcDir("../shared/src/main/assets")
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

kotlin { jvmToolchain(21) }
tasks.named("preBuild").configure { dependsOn(packageCraqueWeb) }

dependencies {
    implementation("androidx.activity:activity:1.11.0")
    implementation("androidx.webkit:webkit:1.14.0")
    testImplementation("org.json:json:20240303")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
}
