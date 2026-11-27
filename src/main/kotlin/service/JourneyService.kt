package dev.bubududugame.service

import dev.bubududugame.domain.KioskKey
import dev.bubududugame.domain.WorkshopEnvelope
import dev.bubududugame.domain.ParkBow
import dev.bubududugame.domain.PhotoTicket
import dev.bubududugame.domain.CafeReward
import dev.bubududugame.domain.Journey
import dev.bubududugame.domain.JourneyStore
import dev.bubududugame.domain.KitchenNote
import dev.bubududugame.container.JourneyConfig
import dev.bubududugame.container.GiftKit
import ru.tinkoff.kora.common.Component
import java.util.UUID
import java.util.Properties

@Component
class JourneyService(private val store: JourneyStore, config: JourneyConfig) {
    private val kit = GiftKit.selected()
    private val latitude = config.latitude() ?: kit.latitude
    private val longitude = config.longitude() ?: kit.longitude
    private val kitchenNote = KitchenNote(
        "Забрать торт в кофейне. Только бы не забыть!",
        wholePart(latitude, 90),
        wholePart(longitude, 180),
    )

    private val cafeOrder = CafeReward(
        photoPieces = 6,
        strawberry = true,
        latitudeDigits = latitude.substringAfter('.').take(1),
        longitudeDigits = longitude.substringAfter('.').take(1),
    )

    private val photoTicket = PhotoTicket(
        latitudeDigits = latitude.substringAfter('.').substring(1, 2),
        longitudeDigits = longitude.substringAfter('.').substring(1, 2),
    )

    private val kioskKey = KioskKey(
        latitudeDigits = latitude.substringAfter('.').substring(2, 3),
        longitudeDigits = longitude.substringAfter('.').substring(2, 3),
    )

    private val parkBow = ParkBow(
        latitudeDigits = latitude.substringAfter('.').let { if (it.length == 6) it.drop(3) else it.substring(3, 4) },
        longitudeDigits = longitude.substringAfter('.').let { if (it.length == 6) it.drop(3) else it.substring(3, 4) },
    )

    private val workshopEnvelope = WorkshopEnvelope(
        latitudeDigits = latitude.substringAfter('.').let { if (it.length == 6) "" else it.drop(4) },
        longitudeDigits = longitude.substringAfter('.').let { if (it.length == 6) "" else it.drop(4) },
    )

    private fun grantFirstReward(
        id: UUID,
        prerequisite: (Journey) -> Any?,
        reward: (Journey) -> Any?,
        grant: (Journey) -> Journey,
    ) = store.update(id) { current ->
        if (prerequisite(current) != null && reward(current) == null) grant(current) else current
    }

    fun openGift(id: UUID, actionId: UUID) = grantFirstReward(id, Journey::workshopEnvelope, Journey::giftOpenedAction) {
        it.copy(giftOpenedAction = actionId)
    }

    private data class House(val anchor: String, val item: String, val choices: Set<String>)

    private fun house(key: String): House? {
        if (!key.matches(Regex("[a-z][a-z0-9-]{0,63}"))) return null
        val source = javaClass.getResourceAsStream("/houses/$key.properties") ?: return null
        val spec = source.bufferedReader(Charsets.UTF_8).use { reader -> Properties().apply { load(reader) } }
        return House(spec.getProperty("anchor"), spec.getProperty("item"), spec.getProperty("choices").split(",").toSet())
    }

    fun openHouse(id: UUID, key: String) = store.update(id) { current ->
        if (key in current.openedHouses || current.cookies < 1) return@update current
        val available = when (house(key)?.anchor) {
            "kitchen" -> current.introAction != null
            "cafe" -> current.kitchenNote != null
            "photo" -> current.cafeOrder != null
            "kiosk" -> current.photoTicket != null
            "park" -> current.kioskKey != null
            "workshop" -> current.parkBow != null
            else -> false
        }
        if (!available) current else current.copy(openedHouses = current.openedHouses + key, cookies = current.cookies - 1)
    }

    fun claimSouvenir(id: UUID, key: String, choice: String) = store.update(id) { current ->
        if (key !in current.openedHouses || key in current.souvenirs) return@update current
        val spec = house(key) ?: return@update current
        if (choice !in spec.choices) current
        else current.copy(souvenirs = current.souvenirs + (key to choice), backpack = current.backpack + spec.item)
    }

    fun completeWorkshop(id: UUID) = grantFirstReward(id, Journey::parkBow, Journey::workshopEnvelope) { current ->
        current.copy(workshopEnvelope = workshopEnvelope, backpack = current.backpack + "Конверт")
    }

    fun completePark(id: UUID, bonusPhoto: Boolean) = store.update(id) { current ->
        if (current.kioskKey == null) return@update current
        val finds = buildList {
            if (current.parkBow == null) add("Бант")
            if (bonusPhoto && "Бонусный снимок" !in current.backpack) add("Бонусный снимок")
        }
        current.copy(parkBow = current.parkBow ?: parkBow, backpack = current.backpack + finds)
    }

    fun completeKiosk(id: UUID) = grantFirstReward(id, Journey::photoTicket, Journey::kioskKey) { current ->
        current.copy(kioskKey = kioskKey, backpack = current.backpack + "Клавиша")
    }

    fun completePhoto(id: UUID) = grantFirstReward(id, Journey::cafeOrder, Journey::photoTicket) { current ->
        current.copy(photoTicket = photoTicket, backpack = current.backpack + "Билет в музыкальный киоск")
    }

    fun completeBaking(id: UUID, actionId: UUID) = grantFirstReward(id, Journey::kitchenNote, Journey::bakingAction) {
        it.copy(cookies = it.cookies + 1, bakingAction = actionId)
    }

    fun completeCafe(id: UUID) = grantFirstReward(id, Journey::kitchenNote, Journey::cafeOrder) { current ->
        current.copy(cafeOrder = cafeOrder, cookies = current.cookies + 1,
            backpack = current.backpack + listOf("Коробка с частями снимка", "Клубника"))
    }

    private fun wholePart(coordinate: String, limit: Int): String {
        require(coordinate.matches(Regex("""[+-]?[0-9]{1,3}\.[0-9]{5,6}"""))) { "Expected five or six coordinate decimal places" }
        require(coordinate.toBigDecimal().abs() <= limit.toBigDecimal()) { "Coordinate outside ±$limit degrees" }
        val whole = coordinate.substringBefore('.')
        return if (whole.first().isDigit()) "+$whole" else whole
    }

    // Replace demo fragments in existing gift links without rewriting their progress.
    private val publishedAddress = config.latitude() == null && config.longitude() == null
    fun addressed(journey: Journey): Journey = if (!publishedAddress) journey else journey.copy(
        kitchenNote = journey.kitchenNote?.copy(latitudeWhole = kitchenNote.latitudeWhole, longitudeWhole = kitchenNote.longitudeWhole),
        cafeOrder = journey.cafeOrder?.copy(latitudeDigits = cafeOrder.latitudeDigits, longitudeDigits = cafeOrder.longitudeDigits),
        photoTicket = journey.photoTicket?.let { photoTicket },
        kioskKey = journey.kioskKey?.let { kioskKey },
        parkBow = journey.parkBow?.let { parkBow },
        workshopEnvelope = journey.workshopEnvelope?.let { workshopEnvelope },
    )

    fun read(id: UUID) = store.read(id)

    data class Finale(val version: String, val latitude: String, val longitude: String)



    fun finale(id: UUID): Finale? {
        val saved = addressed(read(id))
        val envelope = saved.workshopEnvelope ?: return null
        val note = saved.kitchenNote ?: return null
        val cafe = saved.cafeOrder ?: return null
        val ticket = saved.photoTicket ?: return null
        val key = saved.kioskKey ?: return null
        val bow = saved.parkBow ?: return null
        return Finale(kit.version,
            note.latitudeWhole + "." + cafe.latitudeDigits + ticket.latitudeDigits + key.latitudeDigits + bow.latitudeDigits + envelope.latitudeDigits,
            note.longitudeWhole + "." + cafe.longitudeDigits + ticket.longitudeDigits + key.longitudeDigits + bow.longitudeDigits + envelope.longitudeDigits)
    }

    fun finaleMaterial(id: UUID, version: String, material: String): GiftKit.Material? =
        if (finale(id)?.version == version) kit.materials[material] else null

    fun confirmIntro(id: UUID, actionId: UUID) = store.update(id) { current ->
        if (current.introAction == null) current.copy(introAction = actionId) else current
    }

    fun completeKitchen(id: UUID) = grantFirstReward(id, Journey::introAction, Journey::kitchenNote) { current ->
        current.copy(kitchenNote = kitchenNote, backpack = current.backpack + "Записка Дуду")
    }
}
