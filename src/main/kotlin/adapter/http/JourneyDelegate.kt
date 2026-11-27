package dev.bubududugame.adapter.http

import dev.bubududugame.domain.Journey
import dev.bubududugame.openapi.api.JourneyApiDelegate
import dev.bubududugame.openapi.api.JourneyApiResponses.ApplyActionApiResponse
import dev.bubududugame.openapi.api.JourneyApiResponses.GetJourneyApiResponse
import dev.bubududugame.openapi.api.JourneyApiResponses.GetFinaleApiResponse
import dev.bubududugame.openapi.api.JourneyApiResponses.GetFinaleMaterialApiResponse
import dev.bubududugame.openapi.model.FinaleManifest
import dev.bubududugame.openapi.model.FinaleMaterial
import dev.bubududugame.openapi.model.JourneyAction
import dev.bubududugame.openapi.model.ConfirmIntro
import dev.bubududugame.openapi.model.CompleteScene
import dev.bubududugame.openapi.model.OpenGift
import dev.bubududugame.openapi.model.OpenHouse
import dev.bubududugame.openapi.model.ClaimSouvenir
import dev.bubududugame.openapi.model.KioskKey
import dev.bubududugame.openapi.model.WorkshopEnvelope
import dev.bubududugame.openapi.model.ParkBow
import dev.bubududugame.openapi.model.PhotoTicket
import dev.bubududugame.openapi.model.CafeOrder
import dev.bubududugame.openapi.model.JourneyError
import dev.bubududugame.openapi.model.JourneyProgress
import dev.bubududugame.openapi.model.KitchenOrder
import dev.bubududugame.service.JourneyService
import ru.tinkoff.kora.common.Component
import java.util.UUID

@Component
class JourneyDelegate(private val service: JourneyService) : JourneyApiDelegate {
    override fun getFinale(journeyId: String): GetFinaleApiResponse {
        val id = uuid(journeyId) ?: return GetFinaleApiResponse.GetFinale400ApiResponse(JourneyError("Invalid journey ID"))
        val finale = service.finale(id) ?: return GetFinaleApiResponse.GetFinale404ApiResponse(JourneyError("Finale unavailable"))
        return GetFinaleApiResponse.GetFinale200ApiResponse(FinaleManifest(finale.version, finale.latitude, finale.longitude))
    }

    override fun getFinaleMaterial(journeyId: String, version: String, material: String): GetFinaleMaterialApiResponse {
        val id = uuid(journeyId) ?: return GetFinaleMaterialApiResponse.GetFinaleMaterial400ApiResponse(JourneyError("Invalid journey ID"))
        val content = service.finaleMaterial(id, version, material)
            ?: return GetFinaleMaterialApiResponse.GetFinaleMaterial404ApiResponse(JourneyError("Finale unavailable"))
        return GetFinaleMaterialApiResponse.GetFinaleMaterial200ApiResponse(FinaleMaterial(content.text, content.image))
    }

    override fun getJourney(journeyId: String): GetJourneyApiResponse {
        val id = uuid(journeyId) ?: return GetJourneyApiResponse.GetJourney400ApiResponse(JourneyError("Invalid journey ID"))
        return GetJourneyApiResponse.GetJourney200ApiResponse(service.read(id).progress())
    }

    override fun applyAction(journeyId: String, journeyAction: JourneyAction): ApplyActionApiResponse {
        val id = uuid(journeyId)
        val actionId = uuid(journeyAction.actionId)
        if (id == null || actionId == null) {
            return ApplyActionApiResponse.ApplyAction400ApiResponse(JourneyError("Invalid journey or action ID"))
        }
        return when (journeyAction) {
            is OpenHouse -> service.openHouse(id, journeyAction.houseId).let { journey ->
                if (journeyAction.houseId in journey.openedHouses) ApplyActionApiResponse.ApplyAction200ApiResponse(journey.progress())
                else ApplyActionApiResponse.ApplyAction409ApiResponse(journey.progress())
            }
            is ClaimSouvenir -> service.claimSouvenir(id, journeyAction.houseId, journeyAction.choiceId).let { journey ->
                if (journeyAction.houseId in journey.souvenirs) ApplyActionApiResponse.ApplyAction200ApiResponse(journey.progress())
                else ApplyActionApiResponse.ApplyAction409ApiResponse(journey.progress())
            }
            is ConfirmIntro -> ApplyActionApiResponse.ApplyAction200ApiResponse(
                service.confirmIntro(id, actionId).progress()
            )
            is OpenGift -> {
                val journey = service.openGift(id, actionId)
                if (journey.giftOpenedAction != null) ApplyActionApiResponse.ApplyAction200ApiResponse(journey.progress())
                else ApplyActionApiResponse.ApplyAction409ApiResponse(journey.progress())
            }
            is CompleteScene -> {
                if (journeyAction.sceneId.isBlank() || journeyAction.attemptId.isBlank()) {
                    return ApplyActionApiResponse.ApplyAction400ApiResponse(JourneyError("Missing scene or attempt ID"))
                }
                val (journey, completed) = when (journeyAction.sceneId) {
                    "kitchen" -> service.completeKitchen(id).let { it to (it.kitchenNote != null) }
                    "baking" -> service.completeBaking(id, actionId).let { it to (it.bakingAction != null) }
                    "cafe" -> service.completeCafe(id).let { it to (it.cafeOrder != null) }
                    "photo" -> service.completePhoto(id).let { it to (it.photoTicket != null) }
                    "kiosk" -> service.completeKiosk(id).let { it to (it.kioskKey != null) }
                    "workshop" -> service.completeWorkshop(id).let { it to (it.workshopEnvelope != null) }
                    "park" -> service.completePark(id, journeyAction.bonusPhoto == true).let { it to (it.parkBow != null) }
                    else -> service.read(id) to false
                }
                if (completed) ApplyActionApiResponse.ApplyAction200ApiResponse(journey.progress())
                else ApplyActionApiResponse.ApplyAction409ApiResponse(journey.progress())
            }
        }
    }

    private fun uuid(value: String): UUID? =
        runCatching { UUID.fromString(value) }.getOrNull()?.takeIf { it.toString().equals(value, ignoreCase = true) }

    private fun Journey.progress() = service.addressed(this).toProgress()

    private fun Journey.toProgress() = JourneyProgress(
        when {
            giftOpenedAction != null -> JourneyProgress.StageEnum.POSTCARD
            introAction == null -> JourneyProgress.StageEnum.INTRO
            else -> JourneyProgress.StageEnum.FIELD
        }, cookies, backpack,
        kitchenNote?.let { KitchenOrder(it.order, it.latitudeWhole, it.longitudeWhole) },
        cafeOrder?.let { CafeOrder(it.photoPieces, it.strawberry, it.latitudeDigits, it.longitudeDigits) },
        photoTicket?.let { PhotoTicket(it.latitudeDigits, it.longitudeDigits) },
        kioskKey?.let { KioskKey(it.latitudeDigits, it.longitudeDigits) },
        parkBow?.let { ParkBow(it.latitudeDigits, it.longitudeDigits) },
        workshopEnvelope?.let { WorkshopEnvelope(it.latitudeDigits, it.longitudeDigits) },
        openedHouses.takeIf { it.isNotEmpty() }, souvenirs.takeIf { it.isNotEmpty() },
        bakingAction?.let { true },
    )
}
