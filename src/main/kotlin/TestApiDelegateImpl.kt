package dev.bubududugame

import dev.bubududugame.openapi.api.TestApiDelegate
import dev.bubududugame.openapi.api.TestApiResponses.GetTestApiResponse
import ru.tinkoff.kora.common.Component

@Component
class TestApiDelegateImpl : TestApiDelegate {
    override fun getTest() = GetTestApiResponse("ok")
}
