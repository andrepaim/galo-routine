plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val frontend = rootProject.layout.projectDirectory.dir("../frontend")
val originalBundle = tasks.register<Exec>("buildOriginalWeb") {
    workingDir(frontend.asFile)
    commandLine("npm", "run", "build:original")
    inputs.files(fileTree(frontend) {
        include("src/**", "public/**", "*.json", "*.ts", "*.js", "*.html", "original/**")
    })
    // tailwind.config.js reads the official palette that Pronto generates.
    inputs.file(rootProject.layout.projectDirectory.file("../pronto/generated-spark/design.json"))
    outputs.dir(frontend.dir("dist-original"))
}

val packagedAssets = layout.buildDirectory.dir("generated/originalAssets")
val copyOriginalAssets = tasks.register<Sync>("copyOriginalAssets") {
    dependsOn(originalBundle)
    from(frontend.dir("dist-original")) { into("original") }
    into(packagedAssets)
}

val launcherResources = layout.buildDirectory.dir("generated/originalResources")
val copyLauncherIcon = tasks.register<Sync>("copyLauncherIcon") {
    from(frontend.file("public/icon-192.png")) {
        into("drawable-nodpi")
        rename { "original_launcher.png" }
    }
    into(launcherResources)
}

android {
    namespace = "br.com.andrepaim.galoroutine.original"
    compileSdk = 36
    defaultConfig {
        applicationId = "br.com.andrepaim.galoroutine.original"
        minSdk = 30
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0-original.1"
    }
    sourceSets.named("main") {
        assets.srcDir(packagedAssets)
        assets.srcDir("../shared/src/main/assets")
        res.srcDir(launcherResources)
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}
kotlin { jvmToolchain(21) }
tasks.named("preBuild").configure { dependsOn(copyOriginalAssets, copyLauncherIcon) }

dependencies {
    implementation("androidx.activity:activity:1.10.1")
    implementation("androidx.webkit:webkit:1.14.0")
}
