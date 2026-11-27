package dev.bubududugame.adapter.storage

import dev.bubududugame.container.JourneyConfig
import dev.bubududugame.domain.CafeReward
import dev.bubududugame.domain.Journey
import dev.bubududugame.domain.JourneyStore
import dev.bubududugame.domain.KitchenNote
import dev.bubududugame.domain.KioskKey
import dev.bubududugame.domain.WorkshopEnvelope
import dev.bubududugame.domain.ParkBow
import dev.bubududugame.domain.PhotoTicket
import ru.tinkoff.kora.common.Component
import ru.tinkoff.kora.json.common.JsonReader
import ru.tinkoff.kora.json.common.JsonWriter
import ru.tinkoff.kora.json.common.annotation.Json
import java.nio.file.Files
import java.nio.file.NoSuchFileException
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.util.UUID

@Json
data class SavedKitchenNote(val order: String, val latitudeWhole: String, val longitudeWhole: String)

@Json
data class SavedCafeOrder(val photoPieces: Int, val strawberry: Boolean, val latitudeDigits: String, val longitudeDigits: String)

@Json
data class SavedPhotoTicket(val latitudeDigits: String, val longitudeDigits: String)

@Json
data class SavedKioskKey(val latitudeDigits: String, val longitudeDigits: String)

@Json
data class SavedParkBow(val latitudeDigits: String, val longitudeDigits: String)

@Json
data class SavedWorkshopEnvelope(val latitudeDigits: String, val longitudeDigits: String)

@Json
data class SavedJourney(val introAction: UUID, val cookies: Int, val backpack: List<String>, val kitchenNote: SavedKitchenNote?, val cafeOrder: SavedCafeOrder?, val photoTicket: SavedPhotoTicket?, val kioskKey: SavedKioskKey?, val parkBow: SavedParkBow?, val workshopEnvelope: SavedWorkshopEnvelope? = null, val giftOpenedAction: UUID? = null, val openedHouses: List<String>? = null, val souvenirs: Map<String, String>? = null, val bakingAction: UUID? = null)

@Component
class FileJourneyStore(
    config: JourneyConfig,
    private val reader: JsonReader<SavedJourney>,
    private val writer: JsonWriter<SavedJourney>,
) : JourneyStore {
    private val directory = Path.of(config.dataDirectory())
    private val locks = Array(64) { Any() }

    override fun read(id: UUID): Journey {
        Files.createDirectories(directory)
        val bytes = try {
            Files.readAllBytes(directory.resolve("$id.json"))
        } catch (missing: NoSuchFileException) {
            return Journey()
        }
        val saved = requireNotNull(reader.read(bytes))
        return Journey(saved.introAction, saved.cookies, saved.backpack, saved.kitchenNote?.let {
            KitchenNote(it.order, it.latitudeWhole, it.longitudeWhole)
        }, saved.cafeOrder?.let { CafeReward(it.photoPieces, it.strawberry, it.latitudeDigits, it.longitudeDigits) },
            saved.photoTicket?.let { PhotoTicket(it.latitudeDigits, it.longitudeDigits) },
            saved.kioskKey?.let { KioskKey(it.latitudeDigits, it.longitudeDigits) },
            saved.parkBow?.let { ParkBow(it.latitudeDigits, it.longitudeDigits) },
            saved.workshopEnvelope?.let { WorkshopEnvelope(it.latitudeDigits, it.longitudeDigits) }, saved.giftOpenedAction,
            saved.openedHouses.orEmpty(), saved.souvenirs.orEmpty(), saved.bakingAction)
    }

    override fun update(id: UUID, transition: (Journey) -> Journey): Journey =
        synchronized(locks[Math.floorMod(id.hashCode(), locks.size)]) {
            val current = read(id)
            val next = transition(current)
            if (next != current) {
                val saved = SavedJourney(requireNotNull(next.introAction), next.cookies, next.backpack, next.kitchenNote?.let {
                    SavedKitchenNote(it.order, it.latitudeWhole, it.longitudeWhole)
                }, next.cafeOrder?.let { SavedCafeOrder(it.photoPieces, it.strawberry, it.latitudeDigits, it.longitudeDigits) },
                    next.photoTicket?.let { SavedPhotoTicket(it.latitudeDigits, it.longitudeDigits) },
                    next.kioskKey?.let { SavedKioskKey(it.latitudeDigits, it.longitudeDigits) },
                    next.parkBow?.let { SavedParkBow(it.latitudeDigits, it.longitudeDigits) },
                    next.workshopEnvelope?.let { SavedWorkshopEnvelope(it.latitudeDigits, it.longitudeDigits) }, next.giftOpenedAction,
                    next.openedHouses.takeIf { it.isNotEmpty() }, next.souvenirs.takeIf { it.isNotEmpty() }, next.bakingAction)
                val temp = Files.createTempFile(directory, "$id-", ".tmp")
                try {
                    Files.write(temp, writer.toByteArray(saved))
                    Files.move(temp, directory.resolve("$id.json"), ATOMIC_MOVE, REPLACE_EXISTING)
                } finally {
                    Files.deleteIfExists(temp)
                }
            }
            next
        }
}
