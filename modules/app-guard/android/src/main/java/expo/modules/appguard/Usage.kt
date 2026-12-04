package expo.modules.appguard

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process

/** Reads per-app foreground time from Android's usage stats. */
object Usage {
  fun hasAccess(ctx: Context): Boolean {
    val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    } else {
      @Suppress("DEPRECATION")
      ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }

  private fun isStart(type: Int) =
    type == UsageEvents.Event.ACTIVITY_RESUMED || type == 1 /* MOVE_TO_FOREGROUND on old APIs */

  private fun isStop(type: Int) =
    type == UsageEvents.Event.ACTIVITY_PAUSED || type == 2 /* MOVE_TO_BACKGROUND */ ||
      type == UsageEvents.Event.ACTIVITY_STOPPED

  /**
   * Foreground milliseconds per package in [start, end), from raw events so the
   * numbers match what the user actually saw (aggregated stats lag and round).
   */
  fun foregroundTime(ctx: Context, start: Long, end: Long): Map<String, Long> {
    val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val events = usm.queryEvents(start, end)
    val e = UsageEvents.Event()
    val openSince = HashMap<String, Long>()
    val total = HashMap<String, Long>()
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      val pkg = e.packageName ?: continue
      when {
        isStart(e.eventType) -> if (!openSince.containsKey(pkg)) openSince[pkg] = e.timeStamp
        isStop(e.eventType) -> openSince.remove(pkg)?.let { s -> total[pkg] = (total[pkg] ?: 0L) + (e.timeStamp - s) }
      }
    }
    // Still open at the end of the window (e.g. the current app).
    for ((pkg, s) in openSince) total[pkg] = (total[pkg] ?: 0L) + (end - s)
    return total
  }

  /** The app the user most recently brought to the front, looking back a short window. */
  fun currentApp(ctx: Context, lookbackMs: Long = 15_000): String? {
    val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
    val now = System.currentTimeMillis()
    val events = usm.queryEvents(now - lookbackMs, now)
    val e = UsageEvents.Event()
    var last: String? = null
    while (events.hasNextEvent()) {
      events.getNextEvent(e)
      if (isStart(e.eventType)) last = e.packageName
    }
    return last
  }

  /** Human name for a package, or null if it isn't a launchable app (system services etc.). */
  fun label(ctx: Context, pkg: String): String? {
    val pm = ctx.packageManager
    if (pm.getLaunchIntentForPackage(pkg) == null) return null
    return try {
      pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: PackageManager.NameNotFoundException) {
      null
    }
  }

  /** Launcher apps are where you go between apps; their time isn't "using an app". */
  fun launchers(ctx: Context): Set<String> {
    val intent = android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_HOME)
    return ctx.packageManager.queryIntentActivities(intent, 0).map { it.activityInfo.packageName }.toSet()
  }
}
