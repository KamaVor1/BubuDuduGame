pluginManagement {
    repositories {
        // KSP's marker and implementation are published to Maven Central.
        // Resolve this group directly instead of relying on the Plugin Portal redirect.
        exclusiveContent {
            forRepository { mavenCentral() }
            filter { includeGroup("com.google.devtools.ksp") }
        }
        gradlePluginPortal()
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        mavenCentral()
    }
}

rootProject.name = "BubuDuduGame"

