const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainApplication } = require('expo/config-plugins');

const SYSTEM_STATS_MODULE_KT = `package {{PACKAGE_NAME}}

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import kotlin.math.roundToInt

class SystemStatsModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "SystemStats"

    private fun readAppRamMb(am: ActivityManager): Double {
        try {
            val statusText = File("/proc/self/status").readText()
            val match = Regex("VmRSS:\\\\s+(\\\\d+)\\\\s+kB").find(statusText)
            if (match != null) {
                val kb = match.groupValues[1].toDoubleOrNull()
                if (kb != null && kb > 0) {
                    return (kb / 1024.0 * 10.0).roundToInt() / 10.0
                }
            }
        } catch (_: Exception) {
            // Fall back to ActivityManager process memory info.
        }

        return try {
            val memInfo = am.getProcessMemoryInfo(intArrayOf(Process.myPid())).firstOrNull()
            val pssKb = memInfo?.totalPss?.toDouble() ?: 0.0
            (pssKb / 1024.0 * 10.0).roundToInt() / 10.0
        } catch (_: Exception) {
            0.0
        }
    }

    private fun readGpuPercentBestEffort(): Double {
        // Qualcomm Adreno: "<busy> <total>"
        try {
            val kgsl = File("/sys/class/kgsl/kgsl-3d0/gpubusy")
            if (kgsl.canRead()) {
                val parts = kgsl.readText().trim().split(Regex("\\\\s+"))
                if (parts.size >= 2) {
                    val busy = parts[0].toDoubleOrNull() ?: 0.0
                    val total = parts[1].toDoubleOrNull() ?: 0.0
                    if (total > 0.0) {
                        return ((busy / total) * 100.0).coerceIn(0.0, 100.0)
                    }
                }
            }
        } catch (_: Exception) {
            // Blocked by SELinux on non-root Android builds.
        }

        // ARM Mali utilization nodes
        val maliPaths = listOf(
            "/sys/class/misc/mali0/device/utilization",
            "/sys/kernel/gpu/gpu_busy"
        )
        for (nodePath in maliPaths) {
            try {
                val file = File(nodePath)
                if (file.canRead()) {
                    val value = file.readText().trim().replace("%", "").toDoubleOrNull()
                    if (value != null && value in 0.0..100.0) {
                        return value
                    }
                }
            } catch (_: Exception) {
                // Ignore inaccessible sysfs nodes.
            }
        }

        return -1.0
    }

    @ReactMethod
    fun getStats(promise: Promise) {
        try {
            val am = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            am.getMemoryInfo(memInfo)

            val totalMb = (memInfo.totalMem.toDouble() / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0
            val availMb = (memInfo.availMem.toDouble() / (1024.0 * 1024.0) * 10.0).roundToInt() / 10.0
            val usedMb = ((totalMb - availMb).coerceAtLeast(0.0) * 10.0).roundToInt() / 10.0
            val ramPercent = if (totalMb > 0.0) {
                ((usedMb / totalMb) * 100.0).coerceIn(0.0, 100.0)
            } else {
                0.0
            }
            val appRamMb = readAppRamMb(am)

            val appCpuMs = Process.getElapsedCpuTime().toDouble()
            val wallClockMs = SystemClock.elapsedRealtime().toDouble()
            val cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1)

            val gpuPercent = readGpuPercentBestEffort()

            var thermalStatus = -1
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    val pm = reactContext.getSystemService(Context.POWER_SERVICE) as PowerManager
                    thermalStatus = pm.currentThermalStatus
                } catch (_: Exception) {
                    thermalStatus = -1
                }
            }

            val result = Arguments.createMap().apply {
                putDouble("deviceRamTotalMb", totalMb)
                putDouble("deviceRamUsedMb", usedMb)
                putDouble("deviceRamAvailMb", availMb)
                putDouble("deviceRamPercent", (ramPercent * 10.0).roundToInt() / 10.0)
                putDouble("appRamMb", appRamMb)
                putBoolean("lowMemory", memInfo.lowMemory)
                putDouble("appCpuMs", appCpuMs)
                putDouble("wallClockMs", wallClockMs)
                putInt("cpuCores", cpuCores)
                putDouble("gpuPercent", gpuPercent)
                putInt("thermalStatus", thermalStatus)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("SYSTEM_STATS_ERROR", e.message, e)
        }
    }
}
`;

const SYSTEM_STATS_PACKAGE_KT = `package {{PACKAGE_NAME}}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class SystemStatsPackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext
    ): List<NativeModule> {
        return listOf(SystemStatsModule(reactContext))
    }

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> = emptyList()
}
`;

/**
 * Expo config plugin to register the native Android SystemStats module (CPU/RAM/GPU metrics).
 */
function withSystemStats(config) {
  config = withMainApplication(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') {
      return modConfig;
    }
    let contents = modConfig.modResults.contents;
    if (!contents.includes('SystemStatsPackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{[\s\S]*?)(\n\s*\})/,
        '$1\n          add(SystemStatsPackage())$2',
      );
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const packageName = modConfig.android?.package || 'com.edith.ai';
      const packageDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.'),
      );
      fs.mkdirSync(packageDir, { recursive: true });
      fs.writeFileSync(
        path.join(packageDir, 'SystemStatsModule.kt'),
        SYSTEM_STATS_MODULE_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'SystemStatsPackage.kt'),
        SYSTEM_STATS_PACKAGE_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withSystemStats;
module.exports.SYSTEM_STATS_MODULE_KT = SYSTEM_STATS_MODULE_KT;
module.exports.SYSTEM_STATS_PACKAGE_KT = SYSTEM_STATS_PACKAGE_KT;
