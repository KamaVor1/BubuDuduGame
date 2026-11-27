package dev.bubududugame

import dev.bubududugame.container.JourneyConfig
import dev.bubududugame.container.GiftKit
import dev.bubududugame.domain.JourneyStore
import dev.bubududugame.service.JourneyService
import io.qameta.allure.Description
import io.restassured.http.ContentType
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import ru.tinkoff.kora.test.extension.junit5.TestComponent
import java.nio.file.Files
import java.nio.file.Path
import java.util.UUID
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class JourneyIntegrationTest : BaseApplicationTest() {
    private val directory = Path.of("build/test-journeys")

    private fun url(id: UUID) = "/api/journeys/$id"

    @Test
    @Description("Для выпечки нужна записка. Две вкладки и повторы получают одну печеньку, кофейня выдаёт свою независимо.")
    fun bakingGrantsOneCookieAcrossAttempts() {
        val id = UUID.randomUUID()
        val skip = UUID.randomUUID()
        val first = UUID.randomUUID()
        fun bake(action: UUID, status: Int) = complete(id, action, "baking")
            .then().statusCode(status).extract().jsonPath().getMap<String, Any>("")
        try {
            confirm(id, UUID.randomUUID()).then().statusCode(200)
            assertEquals(1, bake(first, 409)["cookies"])
            complete(id, UUID.randomUUID()).then().statusCode(200)
            val start = CyclicBarrier(2)
            val tabs = listOf(first, UUID.randomUUID()).map { action ->
                CompletableFuture.supplyAsync {
                    start.await(10, TimeUnit.SECONDS)
                    bake(action, 200)
                }
            }
            val results = tabs.map { it.get(30, TimeUnit.SECONDS) }
            assertEquals(results.first(), results.last())
            assertEquals(true, results.first()["bakingReward"])
            assertEquals(2, results.first()["cookies"])
            assertEquals(results.first(), bake(first, 200))
            assertEquals(results.first(), bake(UUID.randomUUID(), 200))
            repeat(2) {
                assertEquals(3, complete(id, UUID.randomUUID(), "cafe").then().statusCode(200).extract().jsonPath().getInt("cookies"))
            }
            confirm(skip, UUID.randomUUID()).then().statusCode(200)
            complete(skip, UUID.randomUUID()).then().statusCode(200)
            val cafe = complete(skip, UUID.randomUUID(), "cafe").then().statusCode(200).extract().jsonPath()
            assertEquals(2, cafe.getInt("cookies"))
            assertEquals(null, cafe.get<Boolean?>("bakingReward"))
        } finally {
            Files.deleteIfExists(directory.resolve("$id.json"))
            Files.deleteIfExists(directory.resolve("$skip.json"))
        }
    }

    @Test
    @Description("Выпечка после открытки добавляет печеньку к остатку старой ссылки и сохраняет находки и покупки.")
    fun bakingPreservesLegacyPostcardAndSpentBalance() {
        val id = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        try {
            Files.createDirectories(directory)
            val digits = """{"latitudeDigits":"1","longitudeDigits":"2"}"""
            Files.writeString(file, """{
                "introAction":"${UUID.randomUUID()}","cookies":0,
                "backpack":["Записка Дуду","Коробка с частями снимка","Клубника","Билет в музыкальный киоск","Фотокапсула","Клавиша","Бант","Конверт","Купон на свидание"],
                "kitchenNote":{"order":"Торт","latitudeWhole":"0","longitudeWhole":"0"},
                "cafeOrder":{"photoPieces":6,"strawberry":true,"latitudeDigits":"3","longitudeDigits":"4"},
                "photoTicket":$digits,"kioskKey":$digits,"parkBow":$digits,"workshopEnvelope":$digits,
                "giftOpenedAction":"${UUID.randomUUID()}","openedHouses":["capsules","post"],"souvenirs":{"capsules":"heart","post":"date"}
            }""")
            val before = request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
            assertEquals("postcard", before["stage"])
            val after = complete(id, UUID.randomUUID(), "baking").then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
            assertEquals(before + mapOf("cookies" to 1, "bakingReward" to true), after)
            assertEquals(after, request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
        } finally {
            Files.deleteIfExists(file)
        }
    }

    @Test
    @Description("Автомат открывается после кофейни за одну печеньку и сохраняет первый выбор при гонке, повторах и чтении старого файла.")
    fun capsuleMachineChargesOnceAndKeepsFirstPhoto(@TestComponent store: JourneyStore) {
        val id = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        fun action(type: String, status: Int, photo: String? = null, actionId: UUID = UUID.randomUUID()) =
            request().contentType(ContentType.JSON)
                .body("""{"type":"$type","houseId":"capsules","actionId":"$actionId"${photo?.let { ""","choiceId":"$it"""" } ?: ""}}""")
                .post(url(id) + "/actions").then().statusCode(status).extract().jsonPath().getMap<String, Any>("")
        fun race(first: () -> Map<String, Any>, second: () -> Map<String, Any>): List<Map<String, Any>> {
            val barrier = CyclicBarrier(2)
            val requests = listOf(first, second).map { send ->
                CompletableFuture.supplyAsync { barrier.await(10, TimeUnit.SECONDS); send() }
            }
            return requests.map { it.get(30, TimeUnit.SECONDS) }
        }
        try {
            assertEquals(1, action("openHouse", 409)["cookies"])
            confirm(id, UUID.randomUUID()).then().statusCode(200)
            complete(id, UUID.randomUUID()).then().statusCode(200)
            complete(id, UUID.randomUUID(), "cafe").then().statusCode(200)
            val legacy = Files.readString(file).replace(Regex("""(?<="cookies":)\s*2"""), "0")
            Files.writeString(file, legacy)
            assertEquals(0, action("openHouse", 409)["cookies"])
            assertEquals(legacy, Files.readString(file))
            store.update(id) { it.copy(cookies = 1) }
            val before = store.read(id)
            action("claimSouvenir", 409, "heart")
            val purchase = UUID.randomUUID()
            val entries = race({ action("openHouse", 200, actionId = purchase) }, { action("openHouse", 200) })
            assertEquals(entries.first(), entries.last())
            assertEquals(0, action("openHouse", 200, actionId = purchase)["cookies"])
            assertEquals(before.copy(cookies = 0, openedHouses = listOf("capsules")), store.read(id))
            action("claimSouvenir", 409, "missing")
            val drop = UUID.randomUUID()
            val results = race({ action("claimSouvenir", 200, "heart", drop) }, { action("claimSouvenir", 200, "hug") })
            assertEquals(results.first(), results.last())
            assertEquals(results.first(), action("claimSouvenir", 200, "heart", drop))
            assertTrue(store.read(id).souvenirs["capsules"] in listOf("heart", "hug"))
            assertEquals(before.backpack + "Фотокапсула", store.read(id).backpack)
        } finally {
            Files.deleteIfExists(file)
        }
    }
    @Test
    @Description("Почта доступна у открытой мастерской. Вход стоит одну печеньку, повторная выдача сохраняет один купон и доступ к конверту.")
    fun postChargesOnceAtWorkshopAndKeepsOneCoupon(@TestComponent store: JourneyStore) {
        val id = UUID.randomUUID()
        fun postAction(type: String, status: Int, actionId: UUID = UUID.randomUUID()) {
            val choice = if (type == "claimSouvenir") ""","choiceId":"date"""" else ""
            request().contentType(ContentType.JSON)
                .body("""{"type":"$type","houseId":"post","actionId":"$actionId"$choice}""")
                .post(url(id) + "/actions").then().statusCode(status)
        }
        try {
            confirm(id, UUID.randomUUID()).then().statusCode(200)
            for (scene in listOf("kitchen", "cafe", "photo", "kiosk")) {
                complete(id, UUID.randomUUID(), scene).then().statusCode(200)
            }
            val locked = store.read(id)
            postAction("openHouse", 409)
            assertEquals(locked, store.read(id))
            complete(id, UUID.randomUUID(), "park").then().statusCode(200)
            store.update(id) { it.copy(cookies = 1) }
            val before = store.read(id)
            postAction("claimSouvenir", 409)
            repeat(2) { postAction("openHouse", 200) }
            val paid = before.copy(openedHouses = listOf("post"), cookies = 0)
            assertEquals(paid, store.read(id))
            val claim = UUID.randomUUID()
            repeat(2) { postAction("claimSouvenir", 200, claim) }
            postAction("claimSouvenir", 200)
            assertEquals(paid.copy(souvenirs = mapOf("post" to "date"), backpack = paid.backpack + "Купон на свидание"), store.read(id))
            complete(id, UUID.randomUUID(), "workshop").then().statusCode(200)
            assertEquals(paid.backpack + listOf("Купон на свидание", "Конверт"), store.read(id).backpack)
        } finally {
            Files.deleteIfExists(directory.resolve("$id.json"))
        }
    }

    private fun confirm(id: UUID, actionId: UUID) = request().contentType(ContentType.JSON)
        .body("""{"type":"confirmIntro","actionId":"$actionId"}""")
        .post(url(id) + "/actions")

    private fun complete(id: UUID, action: UUID, scene: String = "kitchen", attempt: String = "1") = request().contentType(ContentType.JSON)
        .body("""{"actionId":"$action","type":"completeScene","sceneId":"$scene","attemptId":"$attempt"}""")
        .post(url(id) + "/actions")

    @Test
    @Description("Сервис принимает предельные широту и долготу, а при выходе за границы отклоняет конфигурацию.")
    fun kitchenCoordinatesRespectGeographicBounds(@TestComponent store: JourneyStore) {
        fun configure(latitude: String, longitude: String) = JourneyService(store, object : JourneyConfig {
            override fun latitude() = latitude
            override fun longitude() = longitude
            override fun dataDirectory() = directory.toString()
        })
        configure("-90.00000", "+180.00000")
        configure("+90.00000", "-180.00000")
        assertThrows(IllegalArgumentException::class.java) { configure("91.00000", "0.00000") }
        assertThrows(IllegalArgumentException::class.java) { configure("-90.00001", "0.00000") }
        assertThrows(IllegalArgumentException::class.java) { configure("0.00000", "180.00001") }
        assertThrows(IllegalArgumentException::class.java) { configure("0.00000", "-180.00001") }
    }

    @Test
    @Description("Старая кухня выдаёт заказ с целыми частями один раз, сохраняет баланс и отдельный прогресс другой ссылки.")
    fun legacyJourneyReceivesOneKitchenOrder() {
        val id = UUID.randomUUID()
        val action = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        val fresh = mapOf("stage" to "intro", "cookies" to 1, "backpack" to emptyList<String>())
        val locked = fresh + ("stage" to "field")
        val expected = locked + mapOf(
            "backpack" to listOf("Записка Дуду"),
            "kitchenNote" to mapOf("order" to "Забрать торт в кофейне. Только бы не забыть!",
                "latitudeWhole" to "-0", "longitudeWhole" to "+23"),
        )
        try {
            Files.createDirectories(directory)
            Files.writeString(file, """{"introAction":"${UUID.randomUUID()}","cookies":1,"backpack":[]}""")
            assertEquals(locked, request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
            assertEquals(locked, complete(id, action, "cafe").then().statusCode(409).extract().jsonPath().getMap<String, Any>(""))
            assertEquals(expected, complete(id, action).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
            val saved = Files.readString(file)
            assertEquals(expected, complete(id, action).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
            assertEquals(saved, Files.readString(file))
            assertEquals(expected, request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
            assertEquals(expected, complete(id, action, "photo").then().statusCode(409).extract().jsonPath().getMap<String, Any>(""))
            assertEquals(fresh, request().get(url(UUID.randomUUID())).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
        } finally {
            Files.deleteIfExists(file)
        }
    }

    @Test
    @Description("Две вкладки одновременно решают кухню и при повторе получают тот же заказ, одну записку и одну печеньку.")
    fun concurrentKitchenAttemptsReturnSameOrder() {
        val id = UUID.randomUUID()
        val actions = listOf(UUID.randomUUID(), UUID.randomUUID())
        val start = CyclicBarrier(actions.size)
        val threads = Executors.newFixedThreadPool(actions.size)
        fun send(index: Int) = complete(id, actions[index], attempt = (index + 1).toString())
            .then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        try {
            confirm(id, UUID.randomUUID()).then().statusCode(200)
            val futures = actions.indices.map { index ->
                threads.submit<Map<String, Any>> {
                    start.await(10, TimeUnit.SECONDS)
                    send(index)
                }
            }
            val responses = futures.map { it.get(30, TimeUnit.SECONDS) }
            val saved = request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
            assertEquals(listOf("Записка Дуду"), saved["backpack"])
            assertEquals(1, saved["cookies"])
            assertEquals(mapOf("order" to "Забрать торт в кофейне. Только бы не забыть!",
                "latitudeWhole" to "-0", "longitudeWhole" to "+23"), saved["kitchenNote"])
            responses.forEach { assertEquals(saved, it) }
            assertEquals(saved, send(0))
        } finally {
            threads.shutdownNow()
            Files.deleteIfExists(directory.resolve("$id.json"))
        }
    }

    @Test
    @Description("Две вкладки со старым сохранением получают одну коробку и печеньку, после загрузки видны только заработанные разряды.")
    fun concurrentCafeAttemptsRestoreOneRewardFromLegacySave() {
        val id = UUID.randomUUID()
        val other = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        val otherFile = directory.resolve("$other.json")
        val legacy = """{"introAction":"${UUID.randomUUID()}","cookies":1,"backpack":["Записка Дуду"],"kitchenNote":{"order":"Торт","latitudeWhole":"-0","longitudeWhole":"+23"}}"""
        val before = mapOf("stage" to "field", "cookies" to 1, "backpack" to listOf("Записка Дуду"),
            "kitchenNote" to mapOf("order" to "Торт", "latitudeWhole" to "-0", "longitudeWhole" to "+23"))
        val expected = before + mapOf("cookies" to 2,
            "backpack" to listOf("Записка Дуду", "Коробка с частями снимка", "Клубника"),
            "cafeOrder" to mapOf("photoPieces" to 6, "strawberry" to true, "latitudeDigits" to "0", "longitudeDigits" to "8"))
        val start = CyclicBarrier(2)
        val threads = Executors.newFixedThreadPool(2)
        val actions = List(2) { UUID.randomUUID() }
        fun send(index: Int) = complete(id, actions[index], "cafe", "attempt-$index")
            .then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        fun read(link: UUID) = request().get(url(link)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        try {
            Files.createDirectories(directory)
            Files.writeString(file, legacy)
            Files.writeString(otherFile, legacy)
            assertEquals(before, read(id))
            val attempts = actions.indices.map { index ->
                threads.submit<Map<String, Any>> {
                    start.await(10, TimeUnit.SECONDS)
                    send(index)
                }
            }
            attempts.forEach { assertEquals(expected, it.get(30, TimeUnit.SECONDS)) }
            val saved = Files.readString(file)
            assertEquals(expected, send(0))
            assertEquals(saved, Files.readString(file))
            assertEquals(expected, read(id))
            val ticket = complete(id, UUID.randomUUID(), "photo").then().statusCode(200).extract().jsonPath()
            assertEquals("3", ticket.getString("photoTicket.latitudeDigits"))
            assertEquals("6", ticket.getString("photoTicket.longitudeDigits"))
            assertEquals(before, read(other))
        } finally {
            threads.shutdownNow()
            Files.deleteIfExists(file)
            Files.deleteIfExists(otherFile)
        }
    }

    @Test
    @Description("Старая коробка сохраняет свои разряды, две вкладки получают один билет, другая ссылка остаётся без билета.")
    fun concurrentPhotoAttemptsRestoreOneTicketFromLegacySave() {
        val id = UUID.randomUUID()
        val other = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        val otherFile = directory.resolve("$other.json")
        val legacy = """{"introAction":"${UUID.randomUUID()}","cookies":2,"backpack":["Коробка с частями снимка"],"kitchenNote":{"order":"Торт","latitudeWhole":"-00","longitudeWhole":"+007"},"cafeOrder":{"photoPieces":6,"strawberry":true,"latitudeDigits":"8","longitudeDigits":"0"}}"""
        val start = CyclicBarrier(2)
        val threads = Executors.newFixedThreadPool(2)
        fun read(link: UUID) = request().get(url(link)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        fun send(action: UUID) = complete(id, action, "photo").then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        try {
            Files.createDirectories(directory)
            Files.writeString(file, legacy)
            Files.writeString(otherFile, legacy)
            val before = read(id)
            val expected = before + mapOf("photoTicket" to mapOf("latitudeDigits" to "3", "longitudeDigits" to "6"),
                "backpack" to listOf("Коробка с частями снимка", "Билет в музыкальный киоск"))
            val actions = List(2) { UUID.randomUUID() }
            val attempts = actions.map { action ->
                threads.submit<Map<String, Any>> {
                    start.await(10, TimeUnit.SECONDS)
                    send(action)
                }
            }
            attempts.forEach { assertEquals(expected, it.get(30, TimeUnit.SECONDS)) }
            val saved = Files.readString(file)
            assertEquals(expected, send(actions.first()))
            assertEquals(saved, Files.readString(file))
            assertEquals(expected, read(id))
            assertEquals(before, read(other))
        } finally {
            threads.shutdownNow()
            Files.deleteIfExists(file)
            Files.deleteIfExists(otherFile)
        }
    }

    @Test
    @Description("Старый билет сохраняет свои разряды, две вкладки получают одну клавишу, другая ссылка остаётся без клавиши.")
    fun concurrentKioskAttemptsRestoreOneKeyFromLegacySave() {
        val id = UUID.randomUUID()
        val other = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        val otherFile = directory.resolve("$other.json")
        val legacy = """{"introAction":"${UUID.randomUUID()}","cookies":2,"backpack":["Билет в музыкальный киоск"],"kitchenNote":{"order":"Торт","latitudeWhole":"-00","longitudeWhole":"+007"},"cafeOrder":{"photoPieces":6,"strawberry":true,"latitudeDigits":"8","longitudeDigits":"0"},"photoTicket":{"latitudeDigits":"0","longitudeDigits":"3"}}"""
        val start = CyclicBarrier(2)
        val threads = Executors.newFixedThreadPool(2)
        fun read(link: UUID) = request().get(url(link)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        fun send(action: UUID) = complete(id, action, "kiosk", action.toString()).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        try {
            Files.createDirectories(directory)
            val locked = read(id)
            assertEquals(locked, complete(id, UUID.randomUUID(), "kiosk").then().statusCode(409)
                .extract().jsonPath().getMap<String, Any>(""))
            Files.writeString(file, legacy)
            Files.writeString(otherFile, legacy)
            val before = read(id)
            val expected = before + mapOf("kioskKey" to mapOf("latitudeDigits" to "5", "longitudeDigits" to "4"),
                "backpack" to listOf("Билет в музыкальный киоск", "Клавиша"))
            val actions = List(2) { UUID.randomUUID() }
            val attempts = actions.map { action ->
                threads.submit<Map<String, Any>> {
                    start.await(10, TimeUnit.SECONDS)
                    send(action)
                }
            }
            attempts.forEach { assertEquals(expected, it.get(30, TimeUnit.SECONDS)) }
            val saved = Files.readString(file)
            assertEquals(expected, send(actions.first()))
            assertEquals(saved, Files.readString(file))
            assertEquals(expected, read(id))
            assertEquals(before, read(other))
        } finally {
            threads.shutdownNow()
            Files.deleteIfExists(file)
            Files.deleteIfExists(otherFile)
        }
    }

    @Test
    @Description("Нижняя тропа даёт бант с нулевым разрядом, а снимок верхней тропы сохраняется при повторах и параллельных финишах только на своей ссылке.")
    fun parkRewardsMergeAcrossAttemptsOnLegacyJourney(@TestComponent store: JourneyStore) {
        val id = UUID.randomUUID()
        val other = UUID.randomUUID()
        val legacy = """{"introAction":"${UUID.randomUUID()}","cookies":2,"backpack":["Клавиша"],"kitchenNote":{"order":"Торт","latitudeWhole":"-0","longitudeWhole":"+23"},"cafeOrder":{"photoPieces":6,"strawberry":true,"latitudeDigits":"9","longitudeDigits":"1"},"photoTicket":{"latitudeDigits":"7","longitudeDigits":"2"},"kioskKey":{"latitudeDigits":"6","longitudeDigits":"3"}}"""
        fun read(link: UUID) = request().get(url(link)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        fun finish(link: UUID, photo: Boolean, action: UUID, status: Int = 200) = request().contentType(ContentType.JSON)
            .body("""{"type":"completeScene","sceneId":"park","attemptId":"$action","actionId":"$action","bonusPhoto":$photo}""")
            .post(url(link) + "/actions").then().statusCode(status).extract().jsonPath().getMap<String, Any>("")
        val threads = Executors.newFixedThreadPool(2)
        try {
            val locked = read(id)
            assertEquals(locked, finish(id, true, UUID.randomUUID(), 409))
            Files.writeString(directory.resolve("$id.json"), legacy)
            Files.writeString(directory.resolve("$other.json"), legacy)
            val before = read(id)
            val lower = before + mapOf("parkBow" to mapOf("latitudeDigits" to "0", "longitudeDigits" to "2"),
                "backpack" to listOf("Клавиша", "Бант"))
            val upper = lower + ("backpack" to listOf("Клавиша", "Бант", "Бонусный снимок"))
            assertEquals(lower, finish(id, false, UUID.randomUUID()))
            val action = UUID.randomUUID()
            assertEquals(upper, finish(id, true, action))
            val saved = Files.readString(directory.resolve("$id.json"))
            assertEquals(upper, finish(id, true, action))
            assertEquals(upper, finish(id, true, UUID.randomUUID()))
            assertEquals(upper, finish(id, false, UUID.randomUUID()))
            assertEquals(saved, Files.readString(directory.resolve("$id.json")))
            assertEquals(before, read(other))
            val barrier = CyclicBarrier(2)
            val runs = listOf(true, false).map { photo ->
                threads.submit<Map<String, Any>> {
                    barrier.await(10, TimeUnit.SECONDS)
                    finish(other, photo, UUID.randomUUID())
                }
            }
            assertEquals(upper, runs.first().get(30, TimeUnit.SECONDS))
            val lowerResult = runs.last().get(30, TimeUnit.SECONDS)
            assertTrue(lowerResult == lower || lowerResult == upper)
            assertEquals(upper, read(other))
            assertEquals(upper, read(id))
            val persisted = store.read(id)
            val restarted = JourneyService(store, object : JourneyConfig {
                override fun latitude() = "-0.03589"
                override fun longitude() = "23.86490"
                override fun dataDirectory() = directory.toString()
            })
            assertEquals(persisted, restarted.read(id))
            assertEquals(persisted, restarted.completePark(id, false))
        } finally {
            threads.shutdownNow()
            Files.deleteIfExists(directory.resolve("$id.json"))
            Files.deleteIfExists(directory.resolve("$other.json"))
        }
    }

    @Test
    @Description("Конверт требует бант, сохраняет пятые разряды один раз для личной ссылки и восстанавливается после смены настроек.")
    fun concurrentWorkshopAttemptsRestoreOneEnvelope(@TestComponent store: JourneyStore) {
        val id = UUID.randomUUID()
        val other = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        val pool = Executors.newFixedThreadPool(2)
        fun read(link: UUID) = request().get(url(link)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        fun finish(action: UUID) = complete(id, action, "workshop", action.toString())
            .then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
        try {
            confirm(id, UUID.randomUUID()).then().statusCode(200)
            for (scene in listOf("kitchen", "cafe", "photo", "kiosk")) {
                complete(id, UUID.randomUUID(), scene).then().statusCode(200)
            }
            val locked = read(id)
            assertEquals(locked, complete(id, UUID.randomUUID(), "workshop").then().statusCode(409).extract().jsonPath().getMap<String, Any>(""))
            complete(id, UUID.randomUUID(), "park").then().statusCode(200)
            val before = read(id)
            Files.copy(file, directory.resolve("$other.json"))
            val expected = before + mapOf(
                "workshopEnvelope" to mapOf("latitudeDigits" to "9", "longitudeDigits" to "0"),
                "backpack" to (before["backpack"] as List<*> + "Конверт"),
            )
            val barrier = CyclicBarrier(2)
            val actions = List(2) { UUID.randomUUID() }
            val futures = actions.map { action ->
                pool.submit<Map<String, Any>> {
                    barrier.await(10, TimeUnit.SECONDS)
                    finish(action)
                }
            }
            futures.forEach { assertEquals(expected, it.get(30, TimeUnit.SECONDS)) }
            assertEquals(expected, finish(actions.first()))
            assertEquals(before, read(other))
            val saved = store.read(id)
            val restarted = JourneyService(store, object : JourneyConfig {
                override fun latitude() = "-0.10200"
                override fun longitude() = "+37.04011"
                override fun dataDirectory() = directory.toString()
            })
            assertEquals(saved, restarted.read(id))
            assertEquals(saved, restarted.completeWorkshop(id))
            assertEquals(expected, read(id))
        } finally {
            pool.shutdownNow()
            Files.deleteIfExists(file)
            Files.deleteIfExists(directory.resolve("$other.json"))
        }
    }

    @Test
    @Description("Старый конверт позволяет открыть подарок один раз при повторах и одновременных командах, сохранив все награды.")
    fun concurrentGiftOpenKeepsFirstConfirmation(@TestComponent store: JourneyStore) {
        val id = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        val pool = Executors.newFixedThreadPool(2)
        fun open(action: UUID, status: Int) = request().contentType(ContentType.JSON)
            .body("""{"type":"openGift","actionId":"$action"}""").post(url(id) + "/actions")
            .then().statusCode(status).extract().jsonPath().getMap<String, Any>("")
        try {
            assertEquals("intro", open(UUID.randomUUID(), 409)["stage"])
            Files.createDirectories(directory)
            Files.writeString(file, """{"introAction":"${UUID.randomUUID()}","cookies":2,"backpack":["Конверт"],"workshopEnvelope":{"latitudeDigits":"9","longitudeDigits":"7"}}""")
            val before = request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>("")
            val expected = before + ("stage" to "postcard")
            val actions = List(2) { UUID.randomUUID() }
            val barrier = CyclicBarrier(2)
            val results = actions.map { action ->
                pool.submit<Map<String, Any>> {
                    barrier.await(10, TimeUnit.SECONDS)
                    open(action, 200)
                }
            }
            results.forEach { assertEquals(expected, it.get(30, TimeUnit.SECONDS)) }
            assertTrue(store.read(id).giftOpenedAction in actions)
            val saved = Files.readString(file)
            actions.forEach { assertEquals(expected, open(it, 200)) }
            assertEquals(saved, Files.readString(file))
            assertEquals(expected, request().get(url(id)).then().statusCode(200).extract().jsonPath().getMap<String, Any>(""))
        } finally {
            pool.shutdownNow()
            Files.deleteIfExists(file)
        }
    }

    @Test
    @Description("Каждое чтение финала требует конверт по этой ссылке. Версия объединяет три материала и сохранённую точку.")
    fun finaleReadsOnlyEarnedMaterials() {
        val id = UUID.randomUUID()
        val other = UUID.randomUUID()
        val names = listOf("riddle", "hint", "postcard")
        fun path(link: UUID) = url(link) + "/finale"
        try {
            confirm(id, UUID.randomUUID()).then().statusCode(200)
            for (scene in listOf("kitchen", "cafe", "photo", "kiosk", "park"))
                complete(id, UUID.randomUUID(), scene).then().statusCode(200)
            request().get(path(id)).then().statusCode(404)
            val kit = GiftKit.selected()
            for (name in names) request().get(path(id) + "/${kit.version}/$name").then().statusCode(404)
            complete(id, UUID.randomUUID(), "workshop").then().statusCode(200)
            val manifest = request().get(path(id)).then().statusCode(200).extract().jsonPath()
            assertEquals("-0.03509", manifest.getString("latitude"))
            assertEquals("+23.86420", manifest.getString("longitude"))
            val version = manifest.getString("version")
            assertEquals(kit.version, version)
            for (name in names) {
                val material = request().get(path(id) + "/$version/$name").then().statusCode(200).extract().jsonPath()
                assertEquals(kit.materials.getValue(name).text, material.getString("text"))
                assertEquals(kit.materials.getValue(name).image, material.getString("image"))
                request().get(path(other) + "/$version/$name").then().statusCode(404)
            }
            request().get(path(id) + "/missing/riddle").then().statusCode(404)
            request().get(path(id) + "/$version/unknown").then().statusCode(404)
        } finally {
            Files.deleteIfExists(directory.resolve("$id.json"))
        }
    }

    @Test
    @Description("Параллельное подтверждение вступления переводит на поле один раз и сохраняет подарок на старте.")
    fun confirmationPersistsOnlyOneJourney() {
        val rehearsal = UUID.randomUUID()
        val gift = UUID.randomUUID()
        val action = UUID.randomUUID()
        val file = directory.resolve("$rehearsal.json")
        try {
            val attempts = List(2) { CompletableFuture.supplyAsync { confirm(rehearsal, action) } }
            attempts.forEach { assertEquals("field", it.join().then().statusCode(200).extract().path<String>("stage")) }
            val saved = Files.readString(file)
            confirm(rehearsal, UUID.randomUUID()).then().statusCode(200)
            assertEquals(saved, Files.readString(file))
            val progress = request().get(url(rehearsal)).then().statusCode(200).extract().jsonPath()
            assertEquals("field", progress.getString("stage"))
            assertEquals(1, progress.getInt("cookies"))
            assertEquals(emptyList<String>(), progress.getList<String>("backpack"))
            assertEquals("intro", request().get(url(gift)).then().statusCode(200).extract().path<String>("stage"))
        } finally {
            Files.deleteIfExists(file)
        }
    }

    @Test
    @Description("Команда завершения закрытой сцены возвращает конфликт и оставляет вступление доступным.")
    fun lockedAttemptPreservesProgress() {
        val id = UUID.randomUUID()
        val response = complete(id, UUID.randomUUID()).then().statusCode(409).extract()
        val expected = mapOf("stage" to "intro", "cookies" to 1, "backpack" to emptyList<String>())
        assertEquals(expected, response.jsonPath().getMap<String, Any>(""))
        assertEquals("intro", request().get(url(id)).then().statusCode(200).extract().path<String>("stage"))
    }

    @Test
    @Description("Ошибка чтения повреждённого файла сохраняет исходные данные и допускает повтор после восстановления.")
    fun corruptSaveSurvivesFailedConfirmation() {
        val id = UUID.randomUUID()
        val action = UUID.randomUUID()
        val file = directory.resolve("$id.json")
        try {
            confirm(id, action).then().statusCode(200)
            val saved = Files.readString(file)
            Files.writeString(file, "{")
            request().get(url(id)).then().statusCode(500)
            confirm(id, action).then().statusCode(500)
            assertEquals("{", Files.readString(file))
            Files.writeString(file, saved)
            assertEquals("field", confirm(id, action).then().statusCode(200).extract().path<String>("stage"))
        } finally {
            Files.deleteIfExists(file)
        }
    }
}
