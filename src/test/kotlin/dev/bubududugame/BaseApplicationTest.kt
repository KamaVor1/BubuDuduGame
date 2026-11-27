package dev.bubududugame

import io.restassured.RestAssured.given
import io.restassured.specification.RequestSpecification
import org.junit.jupiter.api.TestInstance
import ru.tinkoff.kora.http.server.common.HttpServer
import ru.tinkoff.kora.test.extension.junit5.KoraAppTest
import ru.tinkoff.kora.test.extension.junit5.KoraAppTestConfigModifier
import ru.tinkoff.kora.test.extension.junit5.KoraConfigModification

private const val BASE_URI = "http://localhost:8080"

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
@KoraAppTest(
    value = Application::class,
    components = [HttpServer::class],
)
abstract class BaseApplicationTest : KoraAppTestConfigModifier {
    override fun config(): KoraConfigModification =
        KoraConfigModification.ofResourceFile("application-test.conf")

    protected fun request(): RequestSpecification = given().baseUri(BASE_URI)
}
