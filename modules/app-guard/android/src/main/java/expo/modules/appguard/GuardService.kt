package expo.modules.appguard

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/**
 * Foreground service that runs only while a block is active. Every second it
 * checks which app is in front; if it's one the student blocked, Recall is
 * brought back to the front (allowed because the user granted "Display over
 * other apps"). Stops itself when the block ends.
 */
class GuardService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var lastBounce = 0L

  private val tick = object : Runnable {
    override fun run() {
      val prefs = prefs(this@GuardService)
      val until = prefs.getLong(KEY_UNTIL, 0L)
      if (System.currentTimeMillis() >= until) {
        stopSelf()
        return
      }
      val blocked = prefs.getStringSet(KEY_PACKAGES, emptySet()) ?: emptySet()
      val current = Usage.currentApp(this@GuardService)
      val now = System.currentTimeMillis()
      if (current != null && current in blocked && now - lastBounce > 2_000) {
        lastBounce = now
        prefs.edit()
          .putInt(KEY_ATTEMPTS, prefs.getInt(KEY_ATTEMPTS, 0) + 1)
          .putString(KEY_LAST_BLOCKED, current)
          .apply()
        bringRecallBack(current)
      }
      handler.postDelayed(this, 1_000)
    }
  }

  private fun bringRecallBack(blockedPkg: String) {
    val url = prefs(this).getString(KEY_RETURN_URL, null)
    val intent = if (url != null) {
      val label = Usage.label(this, blockedPkg) ?: blockedPkg
      val sep = if (url.contains('?')) '&' else '?'
      Intent(Intent.ACTION_VIEW, Uri.parse("$url${sep}blocked=${Uri.encode(blockedPkg)}&app=${Uri.encode(label)}"))
        .setPackage(packageName)
    } else {
      packageManager.getLaunchIntentForPackage(packageName) ?: return
    }
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    try {
      startActivity(intent)
    } catch (_: Exception) {
      // Without the overlay permission Android may refuse background launches; the notification still shows.
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = prefs(this).getString(KEY_TITLE, "Focus mode on") ?: "Focus mode on"
    val body = prefs(this).getString(KEY_BODY, "Distracting apps are blocked") ?: "Distracting apps are blocked"
    val notification = buildNotification(title, body)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTIF_ID, notification)
    }
    handler.removeCallbacks(tick)
    handler.post(tick)
    return START_STICKY
  }

  override fun onDestroy() {
    handler.removeCallbacks(tick)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun buildNotification(title: String, body: String): Notification {
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL, "Focus mode", NotificationManager.IMPORTANCE_LOW))
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)
    val pi = android.app.PendingIntent.getActivity(
      this, 0, open, android.app.PendingIntent.FLAG_IMMUTABLE or android.app.PendingIntent.FLAG_UPDATE_CURRENT,
    )
    val b = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, CHANNEL) else @Suppress("DEPRECATION") Notification.Builder(this)
    return b.setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(android.R.drawable.ic_lock_idle_lock) // adaptive app icons crash as small icons on some Android 8 devices
      .setContentIntent(pi)
      .setOngoing(true)
      .build()
  }

  companion object {
    const val CHANNEL = "recall_focus_guard"
    const val NOTIF_ID = 4711
    const val KEY_UNTIL = "until"
    const val KEY_PACKAGES = "packages"
    const val KEY_ATTEMPTS = "attempts"
    const val KEY_LAST_BLOCKED = "last_blocked"
    const val KEY_RETURN_URL = "return_url"
    const val KEY_TITLE = "title"
    const val KEY_BODY = "body"

    fun prefs(ctx: Context) = ctx.getSharedPreferences("recall_app_guard", Context.MODE_PRIVATE)
  }
}
