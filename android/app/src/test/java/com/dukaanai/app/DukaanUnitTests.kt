package com.dukaanai.app

import androidx.compose.ui.unit.LayoutDirection
import com.dukaanai.app.core.i18n.LanguageRegistry
import com.dukaanai.app.core.i18n.StringProvider
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.util.Formatters
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Test

class DukaanUnitTests {

    @Test
    fun rupeesToPaise_convertsAccuratelyAndRejectsInvalid() {
        assertEquals(49900L, Formatters.rupeesToPaise("₹499"))
        assertEquals(125050L, Formatters.rupeesToPaise("1,250.50"))
        assertNull(Formatters.rupeesToPaise("-10"))
        assertNull(Formatters.rupeesToPaise("abc"))
    }

    @Test
    fun languageRegistry_supportsRtlForUrduOnly() {
        assertEquals(LayoutDirection.Ltr, LanguageRegistry.layoutDirection("en"))
        assertEquals(LayoutDirection.Ltr, LanguageRegistry.layoutDirection("hi"))
        assertEquals(LayoutDirection.Rtl, LanguageRegistry.layoutDirection("ur"))
        assertEquals("हिन्दी", LanguageRegistry.byCode("hi").nativeLabel)
        assertTrue(StringProvider.forLanguage("hi").salesDisclaimer.isNotBlank())
        assertTrue(StringProvider.forLanguage("ur").salesDisclaimer.isNotBlank())
    }

    @Test
    fun apiClient_parsesPlansFromLiveCloudRunFormat() = runTest {
        val server = MockWebServer()
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody(
                    """
                    {
                      "billingMode": "google_play",
                      "disclosure": "Managed via Google Play Console",
                      "plans": [
                        {
                          "code": "FREE",
                          "displayName": "Free",
                          "description": "Start your shop",
                          "priceLabel": "Free",
                          "highlights": ["On-device PNG poster creator"]
                        }
                      ]
                    }
                    """.trimIndent(),
                ),
        )
        server.start()
        try {
            val api = NetworkClient.createApi(server.url("/").toString(), OkHttpClient())
            val resp = api.getPlans()
            assertEquals("google_play", resp.billingMode)
            assertEquals(1, resp.plans.size)
            assertEquals("FREE", resp.plans[0].code)
            assertEquals("Free", resp.plans[0].displayName)
        } finally {
            server.shutdown()
        }
    }

    @Test
    fun apiClient_surfacesFriendlyServerErrorMessage() = runTest {
        val server = MockWebServer()
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setBody("""{"error":{"code":"UNAUTHORIZED","message":"Please sign in with Google first."}}"""),
        )
        server.start()
        try {
            val api = NetworkClient.createApi(server.url("/").toString(), OkHttpClient())
            val err = runCatching { api.getDashboard() }.exceptionOrNull()
            assertNotNull(err)
            assertEquals("Please sign in with Google first.", NetworkClient.friendlyErrorMessage(err!!))
        } finally {
            server.shutdown()
        }
    }
}
