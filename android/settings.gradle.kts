pluginManagement {
    plugins {
        id("com.android.application") version "8.13.2"
        id("org.jetbrains.kotlin.android") version "2.3.21"
    }
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "GaloRoutine"
// Unqualified builds target Spark. Existing scripts can still select a module by task path.
val requestedModules = gradle.startParameter.taskNames.map { it.removePrefix(":").substringBefore(':', "") }
val original = providers.gradleProperty("galoOriginal").orNull == "true" || "original" in requestedModules
val spark = providers.gradleProperty("galoSpark").orNull == "true" || "spark" in requestedModules
if (spark || !original) include(":spark")
if (original) include(":original")
