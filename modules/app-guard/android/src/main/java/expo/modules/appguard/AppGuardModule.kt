package expo.modules.appguard

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class AppGuardModule : Module() {
  private val ctx: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AppGuard")

    // ---------- permissions ----------

    Function("hasUsageAccess") { Usage.hasAccess(ctx) }

    Function("canDrawOverlays") {
      Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)
    }

    Function("openUsageAccessSettings") {
      val i = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
        .setData(Uri.parse("package:${ctx.packageName}"))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      try {
        ctx.startActivity(i)
      } catch (_: Exception) {
        // Some phones don't accept the package URI here.
        ctx.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
    }

    Function("openOverlaySettings") {
      ctx.startActivity(
        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${ctx.packageName}"))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
      )
    }

    // ---------- screen time ----------

    /** [{ packageName, label, ms }] for launchable apps used in [startMs, endMs), most used first. */
    AsyncFunction("getUsage") { startMs: Double, endMs: Double ->
      if (!Usage.hasAccess(ctx)) return@AsyncFunction emptyList<Map<String, Any>>()
      val launchers = Usage.launchers(ctx)
      Usage.foregroundTime(ctx, startMs.toLong(), endMs.toLong())
        .filter { (pkg, ms) -> ms >= 1_000 && pkg !in launchers }
        .entries
        .sortedByDescending { it.value }
        .mapNotNull { (pkg, ms) ->
          Usage.label(ctx, pkg)?.let { mapOf("packageName" to pkg, "label" to it, "ms" to ms.toDouble()) }
        }
    }

    // ---------- blocking ----------

    /**
     * Blocks `packages` until `untilMs`. When one opens, Recall comes back to the
     * front at `returnUrl` (with ?blocked=<package>).
     */
    Function("startBlocking") { packages: List<String>, untilMs: Double, returnUrl: String, title: String, body: String ->
      GuardService.prefs(ctx).edit()
        .putStringSet(GuardService.KEY_PACKAGES, packages.toSet())
        .putLong(GuardService.KEY_UNTIL, untilMs.toLong())
        .putString(GuardService.KEY_RETURN_URL, returnUrl)
        .putString(GuardService.KEY_TITLE, title)
        .putString(GuardService.KEY_BODY, body)
        .putInt(GuardService.KEY_ATTEMPTS, 0)
        .remove(GuardService.KEY_LAST_BLOCKED)
        .apply()
      val i = Intent(ctx, GuardService::class.java)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i) else ctx.startService(i)
    }

    Function("stopBlocking") {
      GuardService.prefs(ctx).edit().putLong(GuardService.KEY_UNTIL, 0L).apply()
      ctx.stopService(Intent(ctx, GuardService::class.java))
    }

    /** { active, untilMs, packages, attempts, lastBlocked } */
    Function("getBlockState") {
      val p = GuardService.prefs(ctx)
      val until = p.getLong(GuardService.KEY_UNTIL, 0L)
      mapOf(
        "active" to (until > System.currentTimeMillis()),
        "untilMs" to until.toDouble(),
        "packages" to (p.getStringSet(GuardService.KEY_PACKAGES, emptySet())?.toList() ?: emptyList()),
        "attempts" to p.getInt(GuardService.KEY_ATTEMPTS, 0),
        "lastBlocked" to p.getString(GuardService.KEY_LAST_BLOCKED, null),
      )
    }
  }
}
