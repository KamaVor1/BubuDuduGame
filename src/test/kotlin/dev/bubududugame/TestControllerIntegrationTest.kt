package dev.bubududugame

import io.qameta.allure.Description
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class TestControllerIntegrationTest : BaseApplicationTest() {
    @Test
    @Description("GET /test возвращает статус 200 и тело ответа «ok».")
    fun getTestReturnsOk() {
        val responseBody = request()
            .get("/test")
            .then()
            .statusCode(200)
            .contentType(io.restassured.http.ContentType.TEXT)
            .extract()

        val actual = responseBody.asString()

        val expected = "ok"

        assertEquals(expected, actual)
    }

    @Test
    @Description("GET /openapi возвращает сгенерированную спецификацию из ресурсов приложения.")
    fun getOpenApiReturnsGeneratedContract() {
        val actual = request().get("/openapi").then().statusCode(200).extract().asString()
        val expected = requireNotNull(javaClass.getResource("/openapi/openapi.yaml")).readText()
        assertEquals(expected, actual)
    }

    @Test
    @Description("GET /swagger-ui возвращает HTML со ссылкой на опубликованную спецификацию.")
    fun getSwaggerUiReferencesContract() {
        request().get("/swagger-ui").then().statusCode(200)
            .contentType(io.restassured.http.ContentType.HTML)
            .body(org.hamcrest.Matchers.containsString("/openapi"))
    }
}
