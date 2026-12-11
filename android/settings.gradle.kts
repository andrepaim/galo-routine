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
include(":app")
if (providers.gradleProperty("galoSpark").orNull == "true") include(":spark")

val prontoHost = file(".omnishell/android")
require(prontoHost.isDirectory) { "Run ./prepare-omnishell from android/ before building." }
includeBuild(prontoHost)

if (providers.gradleProperty("galoOriginal").orNull == "true") include(":original")
