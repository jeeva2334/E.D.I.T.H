const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const INSTALLED_APPS_MODULE_KT = `package {{PACKAGE_NAME}}

import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class InstalledAppsModule(
    private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AppLauncher"

    @ReactMethod
    fun getInstalledApps(promise: Promise) {
        try {
            val pm = reactContext.packageManager

            val apps = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getInstalledApplications(
                    PackageManager.ApplicationInfoFlags.of(0L)
                )
            } else {
                @Suppress("DEPRECATION")
                pm.getInstalledApplications(0)
            }

            val items = apps.map { appInfo ->
                val isSystemApp = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
                val appName = pm.getApplicationLabel(appInfo).toString().trim()
                    .ifEmpty { appInfo.packageName }
                val isLaunchable = pm.getLaunchIntentForPackage(appInfo.packageName) != null
                Triple(appName, appInfo.packageName, Pair(isSystemApp, isLaunchable))
            }.sortedWith(
                compareBy<Triple<String, String, Pair<Boolean, Boolean>>> { it.third.first }
                    .thenBy(String.CASE_INSENSITIVE_ORDER) { it.first }
            )

            val result = Arguments.createArray()
            for ((appName, packageName, flags) in items) {
                val (isSystemApp, isLaunchable) = flags
                val item = Arguments.createMap().apply {
                    putString("appName", appName)
                    putString("packageName", packageName)
                    putBoolean("isSystemApp", isSystemApp)
                    putBoolean("isLaunchable", isLaunchable)
                }
                result.pushMap(item)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("APP_LIST_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openApp(packageName: String, promise: Promise) {
        try {
            val pm = reactContext.packageManager
            val launchIntent = pm.getLaunchIntentForPackage(packageName)

            if (launchIntent == null) {
                promise.reject(
                    "APP_NOT_LAUNCHABLE",
                    "Application not found or cannot be launched: $packageName"
                )
                return
            }

            launchIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(launchIntent)
            promise.resolve("Application launched: $packageName")
        } catch (e: Exception) {
            promise.reject("APP_LAUNCH_ERROR", e.message, e)
        }
    }
}
`;

const INSTALLED_APPS_PACKAGE_KT = `package {{PACKAGE_NAME}}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class InstalledAppsPackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext
    ): List<NativeModule> {
        return listOf(InstalledAppsModule(reactContext))
    }

    override fun createViewManagers(
        reactContext: ReactApplicationContext
    ): List<ViewManager<*, *>> = emptyList()
}
`;

/**
 * Expo config plugin to configure Android package visibility and the native AppLauncher module.
 */
function withInstalledApps(config) {
  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    if (!Array.isArray(manifest['uses-permission'])) {
      manifest['uses-permission'] = [];
    }
    const queryAllPerm = 'android.permission.QUERY_ALL_PACKAGES';
    const hasQueryAll = manifest['uses-permission'].some(
      (entry) => entry.$?.['android:name'] === queryAllPerm,
    );
    if (!hasQueryAll) {
      manifest['uses-permission'].push({
        $: { 'android:name': queryAllPerm },
      });
    }

    if (!Array.isArray(manifest.queries)) {
      manifest.queries = [];
    }
    const hasLauncherQuery = manifest.queries.some((q) =>
      Array.isArray(q.intent) &&
      q.intent.some((intent) =>
        intent.action?.some((a) => a.$?.['android:name'] === 'android.intent.action.MAIN'),
      ),
    );
    if (!hasLauncherQuery) {
      manifest.queries.push({
        intent: [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
          },
        ],
      });
    }

    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') {
      return modConfig;
    }
    let contents = modConfig.modResults.contents;
    if (!contents.includes('InstalledAppsPackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{[\s\S]*?)(\n\s*\})/,
        '$1\n          add(InstalledAppsPackage())$2',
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
        path.join(packageDir, 'InstalledAppsModule.kt'),
        INSTALLED_APPS_MODULE_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      fs.writeFileSync(
        path.join(packageDir, 'InstalledAppsPackage.kt'),
        INSTALLED_APPS_PACKAGE_KT.replace(/\{\{PACKAGE_NAME\}\}/g, packageName),
      );
      return modConfig;
    },
  ]);

  return config;
}

module.exports = withInstalledApps;
