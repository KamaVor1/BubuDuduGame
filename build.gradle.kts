import org.openapitools.generator.gradle.plugin.tasks.GenerateTask

buildscript {
    dependencies {
        classpath("ru.tinkoff.kora:openapi-generator:${property("koraVersion")}")
    }
}

plugins {
    application
    kotlin("jvm") version "1.9.25"
    id("com.google.devtools.ksp") version "1.9.25-1.0.20"
    id("org.openapi.generator") version "7.14.0"
}

group = "dev.bubududugame"
version = "0.1.0-SNAPSHOT"

dependencies {
    val kora = platform("ru.tinkoff.kora:kora-parent:${property("koraVersion")}")
    implementation(kora)
    ksp(kora)
    ksp("ru.tinkoff.kora:symbol-processors")
    implementation("ru.tinkoff.kora:http-server-undertow")
    implementation("ru.tinkoff.kora:openapi-management")
    implementation("ru.tinkoff.kora:json-module")
    implementation("ru.tinkoff.kora:config-hocon")
    implementation("ru.tinkoff.kora:logging-logback")

    testImplementation(platform("org.junit:junit-bom:5.13.4"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testImplementation("io.rest-assured:rest-assured:5.5.6")
    testImplementation("io.qameta.allure:allure-java-commons:2.29.1")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
    testImplementation("ru.tinkoff.kora:test-junit5")
}

val contractDir = layout.projectDirectory.dir("openapi")
val contractFile = layout.projectDirectory.file("src/main/resources/openapi/openapi.yaml")
val npmCommand = if (System.getProperty("os.name").startsWith("Windows")) "npm.cmd" else "npm"

val installTypeSpec by tasks.registering(Exec::class) {
    workingDir(contractDir)
    commandLine(npmCommand, "ci", "--include=dev", "--no-audit", "--no-fund")
    inputs.files(contractDir.file("package.json"), contractDir.file("package-lock.json"))
    outputs.dir(contractDir.dir("node_modules"))
}

val generateOpenApi by tasks.registering(Exec::class) {
    dependsOn(installTypeSpec)
    workingDir(contractDir)
    commandLine(npmCommand, "run", "generate")
    inputs.files(fileTree(contractDir) {
        include("**/*.tsp", "tspconfig.yaml", "package*.json")
        exclude("node_modules/**")
    })
    outputs.file(contractFile)
}

val generateKoraServer by tasks.registering(GenerateTask::class) {
    generatorName.set("kora")
    inputSpec.set(contractFile.asFile.absolutePath)
    outputDir.set(layout.buildDirectory.dir("generated/openapi").map { it.asFile.absolutePath })
    cleanupOutput.set(true)
    apiPackage.set("dev.bubududugame.openapi.api")
    modelPackage.set("dev.bubududugame.openapi.model")
    invokerPackage.set("dev.bubududugame.openapi.invoker")
    configOptions.set(mapOf("mode" to "kotlin-server"))
}

kotlin {
    sourceSets.main { kotlin.srcDir(generateKoraServer) }
    jvmToolchain(21)
}

application {
    mainClass.set("dev.bubududugame.MainKt")
}

tasks.named<JavaExec>("run") {
    systemProperty("config.resource", "local.conf")
}

tasks.test {
    useJUnitPlatform()
}
