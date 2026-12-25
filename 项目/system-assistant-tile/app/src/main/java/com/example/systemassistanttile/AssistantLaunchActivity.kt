package com.example.systemassistanttile

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.widget.Toast

/**
 * Transparent trampoline that invokes the *currently selected* digital assistant.
 *
 * Path 1 (API 23+, preferred): Activity.showAssist(Bundle).
 *   AOSP routes this through ActivityClientController.showAssistFromActivity() to
 *   AssistUtils.showSessionForActiveService(..., SHOW_SOURCE_APPLICATION, ...). The system adds
 *   SHOW_WITH_ASSIST | SHOW_WITH_SCREENSHOT and shows the active VoiceInteractionService's
 *   VoiceInteractionSession — the same class of session SystemUI uses for assistant gestures,
 *   with full assist context. No package name is hardcoded. The session is not tied to this
 *   Activity's lifecycle, so the trampoline can finish immediately.
 *
 * Path 2 (API 24+): Activity.startLocalVoiceInteraction(Bundle).
 *   Also shows the active VoiceInteractionSession (SHOW_SOURCE_ACTIVITY), but without assist
 *   context and with lifecycle coupling. Used only if showAssist() cannot be used.
 *   The Activity then stays alive until onLocalVoiceInteractionStopped().
 *
 * Path 3: ACTION_ASSIST narrowed to the current default assistant's package.
 *   Used only when no VoiceInteractionService session can be shown. It targets the assistant's
 *   dedicated assist Activity — never a launcher/home Activity and never a hardcoded vendor.
 */
class AssistantLaunchActivity : Activity() {
    companion object {
        private const val TAG = "AssistantLaunch"
        private const val VISIBILITY_RETRY_MS = 120L
        private const val MAX_VISIBILITY_ATTEMPTS = 6
        private const val LOCAL_SESSION_TIMEOUT_MS = 1400L
        private const val LOCAL_SESSION_KEEPALIVE_MS = 120_000L
        private const val KEY_SOURCE = "com.example.systemassistanttile.source"
        private const val SOURCE_QUICK_SETTINGS_TILE = "quick_settings_tile"
    }

    private val handler = Handler(Looper.getMainLooper())
    private var invocationToken: Long = -1L
    private var visibilityAttempts = 0
    private var invocationFinished = false
    private var localSessionStarted = false
    private var fallbackAttempted = false

    private val invokeRunnable = Runnable { invokeAssistant() }

    private val localFallbackRunnable = Runnable {
        if (!localSessionStarted && !isFinishing) {
            Log.i(TAG, "local voice session did not start; using ACTION_ASSIST fallback")
            tryAssistFallback()
        }
    }

    private val keepAliveRunnable = Runnable {
        if (localSessionStarted && !isFinishing) {
            Log.i(TAG, "local voice session keep-alive limit reached")
            finishTrampoline()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        captureInvocationToken(intent)
        // No content view: the theme is fully transparent.
    }

    override fun onResume() {
        super.onResume()
        if (!invocationFinished) {
            handler.post(invokeRunnable)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        resetForNewInvocation(intent)
        handler.post(invokeRunnable)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && !invocationFinished) {
            // EMUI can deliver onResume() before nowVisible=true; showAssist() rejects the call
            // in that state. Retrying once focus arrives is more reliable than a blind sleep.
            handler.removeCallbacks(invokeRunnable)
            handler.post(invokeRunnable)
        }
    }

    private fun resetForNewInvocation(from: Intent) {
        handler.removeCallbacks(invokeRunnable)
        handler.removeCallbacks(localFallbackRunnable)
        handler.removeCallbacks(keepAliveRunnable)
        invocationFinished = false
        visibilityAttempts = 0
        localSessionStarted = false
        fallbackAttempted = false
        captureInvocationToken(from)
    }

    private fun captureInvocationToken(from: Intent) {
        invocationToken = from.getLongExtra(
            SystemAssistantTileService.EXTRA_INVOCATION_TOKEN,
            System.nanoTime()
        )
        Log.i(TAG, "invocation token=$invocationToken")
    }

    private fun invokeAssistant() {
        if (invocationFinished || isFinishing) return

        // 1. Public API 23+: the system shows the current default assistant's voice session
        //    with assist data and screenshot context, exactly as SystemUI does (only the
        //    SHOW_SOURCE_* flag differs).
        val shown = runCatching {
            showAssist(
                Bundle().apply {
                    putString(KEY_SOURCE, SOURCE_QUICK_SETTINGS_TILE)
                    putLong("invocation_token", invocationToken)
                }
            )
        }.onFailure { Log.w(TAG, "showAssist failed", it) }.getOrDefault(false)
        Log.i(TAG, "showAssist returned $shown (attempt ${visibilityAttempts + 1})")

        if (shown) {
            invocationFinished = true
            // The session is managed by the system; do not leave a task behind.
            finishTrampoline()
            return
        }

        // Some OEM builds report the Activity as not yet visible from onResume(). Retry while
        // the window is becoming visible; onWindowFocusChanged also triggers an immediate retry.
        if (++visibilityAttempts < MAX_VISIBILITY_ATTEMPTS) {
            handler.postDelayed(invokeRunnable, VISIBILITY_RETRY_MS)
            return
        }

        // 2. Public API 24+ compatibility path for OEMs where showAssist() is unavailable or
        //    returns false while a local session can still be shown.
        if (!startLocalVoiceSession()) {
            tryAssistFallback()
        }
    }

    private fun startLocalVoiceSession(): Boolean {
        val supported = runCatching { isLocalVoiceInteractionSupported() }
            .onFailure { Log.w(TAG, "isLocalVoiceInteractionSupported failed", it) }
            .getOrDefault(false)
        Log.i(TAG, "isLocalVoiceInteractionSupported=$supported")
        val started = runCatching {
            startLocalVoiceInteraction(
                Bundle().apply {
                    putString(KEY_SOURCE, SOURCE_QUICK_SETTINGS_TILE)
                    putLong("invocation_token", invocationToken)
                }
            )
            true
        }.onFailure { Log.w(TAG, "startLocalVoiceInteraction failed", it) }
            .getOrDefault(false)
        if (started) {
            handler.postDelayed(localFallbackRunnable, LOCAL_SESSION_TIMEOUT_MS)
        }
        return started
    }

    override fun onLocalVoiceInteractionStarted() {
        super.onLocalVoiceInteractionStarted()
        Log.i(TAG, "local voice session is shown")
        localSessionStarted = true
        invocationFinished = true
        handler.removeCallbacks(localFallbackRunnable)
        // This path IS tied to the Activity lifecycle: stay transparent and alive until stopped.
        handler.postDelayed(keepAliveRunnable, LOCAL_SESSION_KEEPALIVE_MS)
    }

    override fun onLocalVoiceInteractionStopped() {
        super.onLocalVoiceInteractionStopped()
        Log.i(TAG, "local voice session stopped")
        handler.removeCallbacks(keepAliveRunnable)
        finishTrampoline()
    }

    private fun tryAssistFallback() {
        if (fallbackAttempted || localSessionStarted) return
        fallbackAttempted = true
        invocationFinished = true
        handler.removeCallbacks(localFallbackRunnable)

        val candidates = AssistantResolver.assistIntentsForCurrentAssistant(this)
        Log.i(TAG, "ACTION_ASSIST candidates for current default=${candidates.size}")
        for (candidate in candidates) {
            val component = candidate.resolveActivity(packageManager)
            val started = runCatching {
                startActivity(candidate)
                true
            }.onFailure { Log.w(TAG, "ACTION_ASSIST start failed for $component", it) }
                .getOrDefault(false)
            if (started) {
                Log.i(TAG, "ACTION_ASSIST started for $component")
                finishTrampoline()
                return
            }
        }

        // Avoid an unscoped ACTION_ASSIST: some OEMs show a chooser with unrelated apps, which
        // could launch the wrong assistant. Fail explicitly instead.
        Log.w(TAG, "no usable ACTION_ASSIST entry for the current default assistant")
        Toast.makeText(this, R.string.assistant_not_available, Toast.LENGTH_SHORT).show()
        finishTrampoline()
    }

    private fun finishTrampoline() {
        if (!isFinishing) {
            Log.d(TAG, "finishing trampoline")
            finish()
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(invokeRunnable)
        handler.removeCallbacks(localFallbackRunnable)
        handler.removeCallbacks(keepAliveRunnable)
        super.onDestroy()
    }
}
