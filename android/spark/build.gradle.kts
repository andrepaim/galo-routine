import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val sparkApplicationId = "br.com.andrepaim.galoroutine.spark"
val frontend = rootProject.layout.projectDirectory.dir("../frontend")
val officialBundle = tasks.register<Exec>("buildOfficialWeb") {
    workingDir(frontend.asFile)
    commandLine("npm", "run", "build:official")
    inputs.files(fileTree(frontend) {
        include("src/**", "public/**", "official/**", "*.json", "*.ts", "*.js", "*.html")
        exclude("public/canguru/**")
    })
    outputs.dir(frontend.dir("dist-official"))
}
val packagedAssets = layout.buildDirectory.dir("generated/officialAssets")
val copyOfficialAssets = tasks.register<Sync>("copyOfficialAssets") {
    dependsOn(officialBundle)
    from(frontend.dir("dist-official")) { into("official") }
    into(packagedAssets)
}
val launcherResources = layout.buildDirectory.dir("generated/officialResources")
val copyLauncherIcon = tasks.register<Sync>("copyLauncherIcon") {
    from(frontend.file("public/icon-192.png")) {
        into("drawable-nodpi")
        rename { "spark_launcher.png" }
    }
    into(launcherResources)
}
val prontoAssets = rootProject.layout.projectDirectory.dir("../pronto/generated-spark")
require(prontoAssets.file("view.json").asFile.isFile) {
    "Generate the Spark Pronto view using the instructions in pronto/README.md."
}
val sparkEmulatorTest = providers.gradleProperty("galoSparkEmulatorTest").orNull == "true"
val configPath = providers.gradleProperty("galoSparkFirebaseConfig")
    .orElse(providers.environmentVariable("GALO_SPARK_FIREBASE_CONFIG"))
    .orNull
val firebaseValues = configPath?.let { path ->
    val input = rootProject.file(path)
    require(input.isFile) { "Spark Firebase configuration file is missing." }
    val config = JsonSlurper().parse(input) as? Map<*, *>
    val project = config?.get("project_info") as? Map<*, *>
    val client = (config?.get("client") as? List<*>)?.filterIsInstance<Map<*, *>>()?.singleOrNull {
        val clientInfo = it["client_info"] as? Map<*, *>
        (clientInfo?.get("android_client_info") as? Map<*, *>)?.get("package_name") == sparkApplicationId
    }
    requireNotNull(client) { "Spark Firebase configuration must contain an Android client for $sparkApplicationId." }
    val clientInfo = client["client_info"] as? Map<*, *>
    val apiKey = (client["api_key"] as? List<*>)?.firstOrNull() as? Map<*, *>
    val webClient = (client["oauth_client"] as? List<*>)?.filterIsInstance<Map<*, *>>()
        ?.firstOrNull { it["client_type"] == 3 }
    mapOf(
        "spark_firebase_project_id" to project?.get("project_id"),
        "spark_firebase_app_id" to clientInfo?.get("mobilesdk_app_id"),
        "spark_firebase_api_key" to apiKey?.get("current_key"),
        "spark_google_web_client_id" to webClient?.get("client_id"),
    ).mapValues { (name, value) ->
        require(value is String && value.matches(Regex("[A-Za-z0-9:._-]+"))) {
            "Spark Firebase configuration is missing or invalid for $name. Enable Google sign-in and download it again."
        }
        value
    }
}

android {
    namespace = "br.com.andrepaim.galoroutine"
    compileSdk = 36

    defaultConfig {
        applicationId = sparkApplicationId
        minSdk = 30
        targetSdk = 35
        versionCode = 2
        versionName = "1.0.0-spark.2"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        listOf(
            "spark_firebase_project_id", "spark_firebase_app_id", "spark_firebase_api_key", "spark_google_web_client_id"
        ).forEach { name -> resValue("string", name, firebaseValues?.get(name).orEmpty()) }
    }

    sourceSets.named("main") {
        assets.srcDir(packagedAssets)
        assets.srcDir(prontoAssets)
        assets.srcDir("../shared/src/main/assets")
        res.srcDir(launcherResources)
    }

    if (sparkEmulatorTest) {
        buildTypes.named("debug") {
            applicationIdSuffix = ".emulatortest"
            resValue("string", "spark_firebase_project_id", "demo-galo-spark")
            resValue("string", "spark_firebase_app_id", "1:1234567890:android:0123456789abcdef")
            resValue("string", "spark_firebase_api_key", "demo-api-key")
            resValue("string", "spark_google_web_client_id", "demo-client.apps.googleusercontent.com")
        }
        sourceSets.named("debug") {
            manifest.srcFile("src/androidTest/fixtures/AndroidManifest.xml")
            res.srcDir("src/androidTest/fixtures/res")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

kotlin { jvmToolchain(21) }
tasks.named("preBuild").configure { dependsOn(copyOfficialAssets, copyLauncherIcon) }

// A configuration-free debug build is useful for local checks. Require real project inputs for release.
val requireSparkFirebaseConfig by tasks.registering {
    doLast {
        check(configPath != null) { "Set -PgaloSparkFirebaseConfig to the Spark Android google-services.json." }
    }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(requireSparkFirebaseConfig) }

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("com.google.firebase:firebase-auth:24.0.1")
    implementation("com.google.firebase:firebase-firestore:26.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.10.1")
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
}
