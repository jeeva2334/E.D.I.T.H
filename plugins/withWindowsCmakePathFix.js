const { withAppBuildGradle, withProjectBuildGradle } = require('expo/config-plugins');

const MARKER = '// @withWindowsCmakePathFix';

const PROJECT_GRADLE_SNIPPET = `
${MARKER}
// Override AGP's default -DCMAKE_OBJECT_PATH_MAX=1024 on Windows because
// Android SDK's bundled Ninja (3.22.1) fails on mkdir paths >= 260 characters.
if (System.getProperty("os.name").toLowerCase().contains("win")) {
  subprojects { subproject ->
    def applyCmakeObjectPathLimit = {
      def androidExt = subproject.extensions.findByName("android")
      if (androidExt != null && androidExt.externalNativeBuild?.cmake?.path != null) {
        androidExt.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_OBJECT_PATH_MAX=255")
      }
    }
    if (subproject.state.executed) {
      applyCmakeObjectPathLimit()
    } else {
      subproject.afterEvaluate {
        applyCmakeObjectPathLimit()
      }
    }
  }
}
`;

const APP_GRADLE_SNIPPET = `
${MARKER}
// Applied directly in :app because --configure-on-demand evaluates :app before
// the root build.gradle subprojects block, and com.facebook.react sets cmake.path in finalizeDsl.
if (System.getProperty("os.name").toLowerCase().contains("win")) {
  android.defaultConfig.externalNativeBuild.cmake.arguments("-DCMAKE_OBJECT_PATH_MAX=255")
}
`;

/**
 * Expo config plugin to prevent Windows MAX_PATH failures in Ninja/CMake builds.
 */
function withWindowsCmakePathFix(config) {
  config = withProjectBuildGradle(config, (config) => {
    if (config.modResults.language === 'groovy' && !config.modResults.contents.includes(MARKER)) {
      config.modResults.contents += PROJECT_GRADLE_SNIPPET;
    }
    return config;
  });

  config = withAppBuildGradle(config, (config) => {
    if (config.modResults.language === 'groovy' && !config.modResults.contents.includes(MARKER)) {
      config.modResults.contents += APP_GRADLE_SNIPPET;
    }
    return config;
  });

  return config;
}

module.exports = withWindowsCmakePathFix;
