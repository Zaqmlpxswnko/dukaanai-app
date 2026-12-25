package com.dukaanai.app.core

import android.content.Context
import com.dukaanai.app.core.network.NetworkClient
import com.dukaanai.app.core.storage.SecureSessionStore
import com.dukaanai.app.data.remote.DukaanApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import okhttp3.OkHttpClient

class AppContainer(context: Context) {
    private val appContext = context.applicationContext
    val sessionStore = SecureSessionStore(appContext)

    private val _sessionExpiredEvents = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    val sessionExpiredEvents: SharedFlow<Unit> = _sessionExpiredEvents.asSharedFlow()

    val okHttpClient: OkHttpClient = NetworkClient.createOkHttpClient(
        context = appContext,
        sessionStore = sessionStore,
        onSessionExpired = { _sessionExpiredEvents.tryEmit(Unit) },
    )

    @Volatile
    private var apiInstance: DukaanApi = NetworkClient.createApi(NetworkClient.resolveBaseUrl(sessionStore), okHttpClient)

    val api: DukaanApi
        get() = apiInstance

    fun updateApiBaseUrl(newUrl: String?) {
        sessionStore.customBaseUrl = newUrl?.trim()?.ifBlank { null }
        apiInstance = NetworkClient.createApi(NetworkClient.resolveBaseUrl(sessionStore), okHttpClient)
    }

    val currentBaseUrl: String
        get() = NetworkClient.resolveBaseUrl(sessionStore)
}
