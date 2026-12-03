package org.medicuria.staff.gate

import android.content.Context
import android.content.RestrictionsManager
import android.security.KeyChain
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.URI
import java.net.Socket
import java.security.Principal
import java.security.PrivateKey
import java.security.cert.X509Certificate
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.X509KeyManager

class GateWitnessModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MedicuriaGateWitness")
    AsyncFunction("attest") { origin: String, challenge: String ->
      val context = requireNotNull(appContext.reactContext)
      val settings = requireNotNull(context.getSystemService(RestrictionsManager::class.java)).applicationRestrictions
      require(origin == settings.getString("MedicuriaGateOrigin") && challenge.matches(Regex("[a-f0-9]{64}")))
      val uri = URI(origin)
      require(uri.scheme == "https" && uri.host != null && uri.rawUserInfo == null && uri.rawPath.isEmpty() && uri.rawQuery == null && uri.fragment == null)
      val alias = requireNotNull(settings.getString("MedicuriaGateIdentityAlias"))
      // The device policy controller grants this package access to the managed KeyChain alias.
      val key = requireNotNull(KeyChain.getPrivateKey(context, alias))
      val chain = requireNotNull(KeyChain.getCertificateChain(context, alias))
      require(chain.isNotEmpty())
      chain.first().checkValidity()
      val manager = object : X509KeyManager {
        override fun chooseClientAlias(types: Array<out String>?, issuers: Array<out Principal>?, socket: Socket?): String? =
          if (types?.contains(chain.first().publicKey.algorithm) == true) alias else null
        override fun getClientAliases(type: String?, issuers: Array<out Principal>?): Array<String>? =
          if (type == chain.first().publicKey.algorithm) arrayOf(alias) else null
        override fun getCertificateChain(requested: String?): Array<X509Certificate>? = if (requested == alias) chain else null
        override fun getPrivateKey(requested: String?): PrivateKey? = if (requested == alias) key else null
        override fun chooseServerAlias(type: String?, issuers: Array<out Principal>?, socket: Socket?): String? = null
        override fun getServerAliases(type: String?, issuers: Array<out Principal>?): Array<String>? = null
      }
      val tls = SSLContext.getInstance("TLS").apply { init(arrayOf(manager), null, null) }
      val connection = uri.resolve("/attest").toURL().openConnection() as HttpsURLConnection
      try {
        connection.sslSocketFactory = tls.socketFactory
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 5000
        connection.readTimeout = 5000
        connection.useCaches = false
        connection.requestMethod = "POST"
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "text/plain")
        connection.outputStream.use { it.write(challenge.toByteArray(Charsets.US_ASCII)) }
        require(connection.responseCode == 200)
        connection.inputStream.bufferedReader(Charsets.US_ASCII).use { reader ->
          val buf = CharArray(221)
          var used = 0
          while (used < buf.size) {
            val count = reader.read(buf, used, buf.size - used)
            if (count < 0) break
            used += count
          }
          require(used in 1..220)
          String(buf, 0, used)
        }
      } finally {
        connection.disconnect()
      }
    }
  }
}
