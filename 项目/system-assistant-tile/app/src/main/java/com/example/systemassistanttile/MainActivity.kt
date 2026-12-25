package com.example.systemassistanttile

import android.app.Activity
import android.app.StatusBarManager
import android.content.ComponentName
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import java.util.concurrent.Executors

/**
 * Minimal setup screen. One tap asks SystemUI (API 33+) to offer adding the tile. On older
 * Android releases the user adds it from the Quick Settings edit panel as usual.
 */
class MainActivity : Activity() {
    private val executor = Executors.newSingleThreadExecutor()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val padding = (resources.displayMetrics.density * 24).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding, padding, padding)
        }
        val info = TextView(this).apply {
            text = "系统助手 Quick Settings Tile\n\n" +
                "点击控制中心中的「系统助手」，将唤起系统当前设置的默认数字助理。\n" +
                "本应用不指定任何助手包名，不启动普通应用主页，无需 Root 或特殊权限。"
            textSize = 16f
        }
        val addButton = Button(this).apply {
            text = "添加到快捷开关"
            isEnabled = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            setOnClickListener { requestAddTile() }
        }
        root.addView(info)
        root.addView(addButton)
        setContentView(root)
    }

    private fun requestAddTile() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        val sbm = getSystemService(StatusBarManager::class.java) ?: return
        sbm.requestAddTileService(
            ComponentName(this, SystemAssistantTileService::class.java),
            getString(R.string.tile_label),
            Icon.createWithResource(this, R.drawable.ic_system_assistant),
            executor
        ) { result ->
            runOnUiThread {
                // Result codes are documented in StatusBarManager; no privileged retry is made.
                android.util.Log.i("MainActivity", "requestAddTileService result=$result")
            }
        }
    }
}
