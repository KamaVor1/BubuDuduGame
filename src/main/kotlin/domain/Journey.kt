package dev.bubududugame.domain

import java.util.UUID

data class KitchenNote(val order: String, val latitudeWhole: String, val longitudeWhole: String)

data class CafeReward(val photoPieces: Int, val strawberry: Boolean, val latitudeDigits: String, val longitudeDigits: String)

data class KioskKey(val latitudeDigits: String, val longitudeDigits: String)

data class WorkshopEnvelope(val latitudeDigits: String, val longitudeDigits: String)

data class ParkBow(val latitudeDigits: String, val longitudeDigits: String)

data class PhotoTicket(val latitudeDigits: String, val longitudeDigits: String)

data class Journey(
    val introAction: UUID? = null,
    val cookies: Int = 1,
    val backpack: List<String> = emptyList(),
    val kitchenNote: KitchenNote? = null,
    val cafeOrder: CafeReward? = null,
    val photoTicket: PhotoTicket? = null,
    val kioskKey: KioskKey? = null,
    val parkBow: ParkBow? = null,
    val workshopEnvelope: WorkshopEnvelope? = null,
    val giftOpenedAction: UUID? = null,
    val openedHouses: List<String> = emptyList(),
    val souvenirs: Map<String, String> = emptyMap(),
    val bakingAction: UUID? = null,
)

interface JourneyStore {
    fun read(id: UUID): Journey
    fun update(id: UUID, transition: (Journey) -> Journey): Journey
}
