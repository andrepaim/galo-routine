import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val sparkApplicationId = "br.com.andrepaim.galoroutine.spark"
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
        versionCode = 1
        versionName = "1.0.0-spark.1"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        listOf(
            "spark_firebase_project_id", "spark_firebase_app_id", "spark_firebase_api_key", "spark_google_web_client_id"
        ).forEach { name -> resValue("string", name, firebaseValues?.get(name).orEmpty()) }
    }

    sourceSets.named("main") {
        java.srcDir("../shared/src/main/java")
        res.srcDir("../app/src/main/res")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

kotlin { jvmToolchain(21) }

// A configuration-free debug build is useful for local checks. Require real project inputs for release.
val requireSparkFirebaseConfig by tasks.registering {
    doLast {
        check(configPath != null) { "Set -PgaloSparkFirebaseConfig to the Spark Android google-services.json." }
    }
}
tasks.matching { it.name == "preReleaseBuild" }.configureEach { dependsOn(requireSparkFirebaseConfig) }

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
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
