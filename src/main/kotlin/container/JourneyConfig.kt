package dev.bubududugame.container

import ru.tinkoff.kora.config.common.annotation.ConfigSource

@ConfigSource("journey")
interface JourneyConfig {
    fun dataDirectory(): String
    fun latitude(): String?
    fun longitude(): String?
}
