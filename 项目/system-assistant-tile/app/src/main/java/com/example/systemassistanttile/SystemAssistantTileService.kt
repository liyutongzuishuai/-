package com.example.systemassistanttile

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import android.util.Log

/**
 * Quick Settings tile "系统助手".
 *
 * Click behavior:
 *  - API 34+: SystemUI sends an immutable Activity PendingIntent for us. This is required because
 *    TileService.startActivityAndCollapse(Intent) throws for targetSdk 34+ and plain startActivity
 *    no longer receives the QS background-activity-start exemption.
 *  - API 24-33: use startActivityAndCollapse(Intent). The framework's compat gate for the new
 *    behavior reports unknown change IDs as disabled on those releases; a catch block still
 *    covers OEM backports.
 *
 * The launched Activity is a transparent trampoline; all assistant resolution happens there.
 */
class SystemAssistantTileService : TileService() {
    companion object {
        private const val TAG = "SystemAssistantTile"
        const val EXTRA_INVOCATION_TOKEN = "com.example.systemassistanttile.INVOCATION_TOKEN"

        fun componentName(packageName: String): ComponentName =
            ComponentName(packageName, SystemAssistantTileService::class.java.name)
    }

    override fun onStartListening() {
        super.onStartListening()
        refreshTile()
    }

    override fun onClick() {
        super.onClick()
        val launch = Intent(this, AssistantLaunchActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_ACTIVITY_NEW_DOCUMENT)
            addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
            addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION)
            // A fresh token makes each tile click a distinct invocation even with singleTop.
            putExtra(EXTRA_INVOCATION_TOKEN, System.nanoTime())
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            launchFromPendingIntent(launch)
        } else {
            launchFromIntent(launch)
        }
    }

    private fun launchFromPendingIntent(launch: Intent) {
        runCatching {
            val pi = PendingIntent.getActivity(
                this,
                0,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pi)
            Log.i(TAG, "tile click: sent via PendingIntent")
        }.onFailure {
            Log.e(TAG, "PendingIntent tile launch failed", it)
            showUnavailableBriefly()
        }
    }

    private fun launchFromIntent(launch: Intent) {
        // API 24-33. Catch UnsupportedOperationException in case an OEM backported the gate.
        runCatching {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(launch)
            Log.i(TAG, "tile click: sent via Intent")
        }.onFailure { first ->
            Log.w(TAG, "Intent tile launch rejected; retrying via PendingIntent", first)
            runCatching {
                val pi = PendingIntent.getActivity(
                    this,
                    0,
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                // This overload is API 34+, but reflection-free calls only happen on devices
                // where the compat gate rejected the Intent overload (i.e. Android 14+).
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startActivityAndCollapse(pi)
                } else {
                    sendPendingIntent(pi)
                }
            }.onFailure { second ->
                Log.e(TAG, "Tile launch failed on both paths", second)
                showUnavailableBriefly()
            }
        }
    }

    private fun sendPendingIntent(pi: PendingIntent) {
        // Only reached on a hypothetical pre-34 OEM build with a backported compat gate.
        pi.send()
    }

    private fun refreshTile() {
        val tile = qsTile ?: return
        tile.label = getString(R.string.tile_label)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = getString(R.string.tile_subtitle)
        }
        // This is a momentary "action" tile, not a toggle. INACTIVE is still clickable.
        tile.state = Tile.STATE_INACTIVE
        tile.updateTile()
    }

    private fun showUnavailableBriefly() {
        val tile = qsTile ?: return
        tile.state = Tile.STATE_UNAVAILABLE
        tile.updateTile()
        // It is always restored on the next onStartListening(); no persistent state is kept.
    }
}
