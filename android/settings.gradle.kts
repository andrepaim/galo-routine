pluginManagement {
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

val prontoHost = file(".omnishell/android")
require(prontoHost.isDirectory) { "Run ./prepare-omnishell from android/ before building." }
includeBuild(prontoHost)
