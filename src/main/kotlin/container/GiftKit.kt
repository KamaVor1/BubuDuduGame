package dev.bubududugame.container

import com.typesafe.config.ConfigFactory
import java.util.Base64
import javax.imageio.ImageIO

data class GiftKit(
    val version: String,
    val latitude: String,
    val longitude: String,
    val materials: Map<String, Material>,
) {
    data class Material(val text: String, val image: String? = null)

    companion object {
        private fun resource(path: String) = requireNotNull(GiftKit::class.java.getResourceAsStream("/gift-kits/$path")) {
            "Missing gift kit resource: $path"
        }

        fun selected(): GiftKit {
            val id = resource("selected.txt").bufferedReader().use { it.readText().trim() }
            require(id.matches(Regex("[a-z0-9-]+"))) { "Invalid gift kit ID" }
            val config = resource("$id/finale.json").bufferedReader().use { ConfigFactory.parseReader(it) }
            fun field(name: String) = config.getString(name).also { require(it.isNotBlank()) { "$id: empty $name" } }
            val version = field("version")
            require(version.matches(Regex("[a-zA-Z0-9][a-zA-Z0-9._-]*"))) { "$id: invalid version" }
            val picture = field("postcardImage")
            require(picture.matches(Regex("[a-zA-Z0-9_-]+[.]png"))) { "$id: invalid postcardImage" }
            val bytes = resource("$id/$picture").use { it.readBytes() }
            require(bytes.take(8) == listOf<Byte>(-119, 80, 78, 71, 13, 10, 26, 10) &&
                ImageIO.read(bytes.inputStream()) != null) { "$id: unreadable postcardImage" }
            val materials = mapOf("riddle" to Material(field("riddle")), "hint" to Material(field("hint")),
                "postcard" to Material(field("postcard"), "data:image/png;base64," + Base64.getEncoder().encodeToString(bytes)))
            return GiftKit(version, field("latitude"), field("longitude"), materials)
        }
    }
}
