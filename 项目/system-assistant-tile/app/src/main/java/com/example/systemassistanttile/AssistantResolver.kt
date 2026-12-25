package com.example.systemassistanttile

import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.util.Log

/**
 * Resolves the *currently selected* digital assistant without ever naming a vendor package.
 *
 * Order of preference:
 *  1. RoleManager.ROLE_ASSISTANT holders (Android 10 / API 29+).
 *  2. Settings.Secure "assistant" (the legacy platform setting, still used as the authoritative
 *     component by VoiceInteractionManagerService / AssistUtils on many releases & OEM skins).
 *  3. Settings.Secure "voice_interaction_service" (fallback for older/OEM builds).
 *  4. The system's own ACTION_ASSIST resolution result.
 *
 * The returned package is used only to *narrow* an ACTION_ASSIST intent to the selected
 * assistant, so a plain ACTION_ASSIST broadcast does not get hijacked by unrelated apps that
 * declare an assist Activity. No ordinary launcher/home Activity is ever targeted.
 */
object AssistantResolver {
    private const val TAG = "AssistantResolver"
    private const val SECURE_ASSISTANT = "assistant"
    private const val SECURE_VOICE_INTERACTION_SERVICE = "voice_interaction_service"

    fun currentAssistantPackages(context: Context): List<String> {
        val result = linkedSetOf<String>()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // RoleManager has no public getRoleHolders() API. On API 29+ the platform keeps the
            // selected role synchronized with the secure "assistant" setting; read that instead.
            // isRoleHeld() is only used to confirm that the assistant role exists on this build.
            val roleManager = context.getSystemService(RoleManager::class.java)
            if (roleManager?.isRoleAvailable(RoleManager.ROLE_ASSISTANT) == true) {
                addValidPackage(result, secureComponentPackage(context, SECURE_ASSISTANT))
            }
        }

        addValidPackage(result, secureComponentPackage(context, SECURE_ASSISTANT))
        addValidPackage(result, secureComponentPackage(context, SECURE_VOICE_INTERACTION_SERVICE))

        // Last resort: let PackageManager resolve ACTION_ASSIST itself. Some OEMs route this to
        // the default assistant even when the secure settings are hidden from third-party apps.
        runCatching {
            val resolved = context.packageManager.resolveActivity(
                Intent(Intent.ACTION_ASSIST),
                PackageManager.MATCH_DEFAULT_ONLY
            )
            resolved?.activityInfo?.packageName?.let { addValidPackage(result, it) }
        }.onFailure { Log.w(TAG, "resolveActivity(ACTION_ASSIST) failed", it) }

        return result.toList()
    }

    /**
     * Builds an ACTION_ASSIST intent explicitly restricted to the current assistant package.
     * Returns null when no assistant package can be determined.
     */
    fun assistIntentsForCurrentAssistant(context: Context): List<Intent> {
        return currentAssistantPackages(context).mapNotNull { pkg ->
            val intent = Intent(Intent.ACTION_ASSIST).apply {
                setPackage(pkg)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
                // A tile click is not keyboard input: explicitly ask for voice-style input.
                putExtra(Intent.EXTRA_ASSIST_INPUT_HINT_KEYBOARD, false)
                // Referrer helps assistants distinguish a system-like invocation from an app link.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                    putExtra(Intent.EXTRA_REFERRER, android.net.Uri.parse("android-app:$context"))
                }
            }
            val ri = runCatching {
                context.packageManager.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            }.getOrNull()
            if (ri?.activityInfo != null) intent else null
        }
    }

    fun hasLocalVoiceInteraction(context: Context): Boolean {
        // Activity.isLocalVoiceInteractionSupported() is an instance method on the focused
        // Activity; the trampoline checks it there. This helper only reports whether the platform
        // exposes a VoiceInteractionService-backed default assistant at all.
        val component = secureComponentPackage(context, SECURE_VOICE_INTERACTION_SERVICE)
            ?: secureComponentPackage(context, SECURE_ASSISTANT)
        return component != null
    }

    private fun secureComponentPackage(context: Context, key: String): String? {
        val flat = runCatching {
            Settings.Secure.getString(context.contentResolver, key)
        }.onFailure { Log.w(TAG, "Unable to read secure setting $key", it) }.getOrNull()
        if (flat.isNullOrBlank()) return null
        return runCatching {
            ComponentName.unflattenFromString(flat)?.packageName ?: flat.substringBefore('/')
        }.getOrNull()?.takeIf { it.isNotBlank() && it != "null" }
    }

    private fun addValidPackage(target: LinkedHashSet<String>, pkg: String?) {
        if (pkg.isNullOrBlank() || pkg == "null") return
        // A package name must look like a Java package; reject chooser/activity names.
        if (pkg.matches(Regex("[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+"))) {
            target.add(pkg)
        }
    }
}
