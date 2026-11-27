import "@typespec/http";

using TypeSpec.Http;

@service(#{ title: "BubuDuduGame API" })
namespace BubuDuduGame;

model TestResponse {
  @statusCode status: 200;
  @header contentType: "text/plain";
  @body message: string;
}

@tag("Test")
@route("/test")
@get
op getTest(): TestResponse;

model JourneyProgress {
  stage: "intro" | "field" | "postcard";
  cookies: int32;
  backpack: string[];
  kitchenNote?: KitchenOrder;
  cafeOrder?: CafeOrder;
  photoTicket?: PhotoTicket;
  kioskKey?: KioskKey;
  parkBow?: ParkBow;
  workshopEnvelope?: WorkshopEnvelope;
  openedHouses?: string[];
  souvenirs?: Record<string>;

  @doc("Награда за первое украшенное печенье получена.")
  bakingReward?: boolean;
}

model WorkshopEnvelope {
  latitudeDigits: string;
  longitudeDigits: string;
}

model ParkBow {
  latitudeDigits: string;
  longitudeDigits: string;
}

model KioskKey {
  latitudeDigits: string;
  longitudeDigits: string;
}

model PhotoTicket {
  latitudeDigits: string;
  longitudeDigits: string;
}

model CafeOrder {
  photoPieces: int32;
  strawberry: boolean;
  latitudeDigits: string;
  longitudeDigits: string;
}

model KitchenOrder {
  order: string;
  latitudeWhole: string;
  longitudeWhole: string;
}

model JourneyError {
  message: string;
}

model InvalidJourney {
  @statusCode status: 400;
  @body error: JourneyError;
}

model LockedAction {
  @statusCode status: 409;
  @body progress: JourneyProgress;
}

@pattern("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
scalar JourneyUuid extends string;

@pattern("\\S")
scalar NonblankId extends string;

@tag("Journey")
@route("/api/journeys/{journeyId}")
@get
op getJourney(@path journeyId: JourneyUuid): JourneyProgress | InvalidJourney;

model FinaleManifest {
  version: string;
  latitude: string;
  longitude: string;
}

model FinaleMaterial {
  text: string;

  @doc("Иллюстрация открытки в виде data URL с изображением PNG.")
  image?: string;
}

model UnavailableFinale {
  @statusCode status: 404;
  @body error: JourneyError;
}

@tag("Journey")
@route("/api/journeys/{journeyId}/finale")
@get
op getFinale(@path journeyId: JourneyUuid):
  | FinaleManifest
  | InvalidJourney
  | UnavailableFinale;

@tag("Journey")
@route("/api/journeys/{journeyId}/finale/{version}/{material}")
@get
op getFinaleMaterial(
  @path journeyId: JourneyUuid,
  @path version: string,

  @doc("Материал комплекта: riddle — загадка, hint — последняя подсказка, postcard — открытка.")
  @path
  material: string,
): FinaleMaterial | InvalidJourney | UnavailableFinale;

@discriminator("type")
model JourneyAction {
  actionId: JourneyUuid;
  type: string;
}

model ConfirmIntro extends JourneyAction {
  type: "confirmIntro";
}

model OpenGift extends JourneyAction {
  type: "openGift";
}

model OpenHouse extends JourneyAction {
  type: "openHouse";
  houseId: NonblankId;
}

model ClaimSouvenir extends JourneyAction {
  type: "claimSouvenir";
  houseId: NonblankId;
  choiceId: NonblankId;
}

model CompleteScene extends JourneyAction {
  type: "completeScene";

  @doc("Для бесплатной выпечки передайте baking. Требуется записка с кухни. Первое завершение приносит одну печеньку.")
  sceneId: NonblankId;

  attemptId: NonblankId;
  bonusPhoto?: boolean;
}

@tag("Journey")
@route("/api/journeys/{journeyId}/actions")
@post
op applyAction(@path journeyId: JourneyUuid, @body action: JourneyAction):
  | JourneyProgress
  | InvalidJourney
  | LockedAction;
