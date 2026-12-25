package com.dukaanai.app.voice

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale

data class VoiceUiState(
    val isListening: Boolean = false,
    val isAvailable: Boolean = true,
    val partialTranscript: String = "",
    val error: String? = null,
)

class VoiceAssistantController(private val context: Context) : TextToSpeech.OnInitListener {
    private val _state = MutableStateFlow(VoiceUiState(isAvailable = SpeechRecognizer.isRecognitionAvailable(context)))
    val state: StateFlow<VoiceUiState> = _state.asStateFlow()

    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    init {
        runCatching { tts = TextToSpeech(context.applicationContext, this) }
    }

    override fun onInit(status: Int) {
        ttsReady = status == TextToSpeech.SUCCESS
    }

    private fun localeTag(lang: String): String = when (lang) {
        "hi" -> "hi-IN"
        "ur" -> "ur-IN"
        else -> "en-IN"
    }

    fun startListening(language: String, onFinalResult: (String) -> Unit) {
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            _state.value = _state.value.copy(
                isAvailable = false,
                error = "Speech recognition is not available on this device. You can type your command below.",
            )
            return
        }
        stopListening()
        recognizer = SpeechRecognizer.createSpeechRecognizer(context).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    _state.value = _state.value.copy(isListening = true, error = null, partialTranscript = "")
                }

                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {
                    _state.value = _state.value.copy(isListening = false)
                }

                override fun onError(error: Int) {
                    _state.value = _state.value.copy(
                        isListening = false,
                        error = "Could not hear clearly. Tap the mic to try again or type your command.",
                    )
                }

                override fun onResults(results: Bundle?) {
                    val text = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    _state.value = _state.value.copy(isListening = false, partialTranscript = text)
                    if (text.isNotBlank()) onFinalResult(text)
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    val text = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                    _state.value = _state.value.copy(partialTranscript = text)
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
        }

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, localeTag(language))
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        }
        runCatching { recognizer?.startListening(intent) }
            .onFailure {
                _state.value = _state.value.copy(isListening = false, error = "Unable to start microphone.")
            }
    }

    fun speak(text: String, language: String) {
        if (!ttsReady) return
        val locale = Locale.forLanguageTag(localeTag(language))
        runCatching {
            tts?.language = locale
            tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "dukaanai_reply")
        }
    }

    fun stopListening() {
        runCatching { recognizer?.stopListening() }
        runCatching { recognizer?.destroy() }
        recognizer = null
        _state.value = _state.value.copy(isListening = false)
    }

    fun release() {
        stopListening()
        runCatching { tts?.stop(); tts?.shutdown() }
        tts = null
    }
}
