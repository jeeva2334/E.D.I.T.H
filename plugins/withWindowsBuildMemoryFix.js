const {
  withAppBuildGradle,
  withGradleProperties,
  withProjectBuildGradle,
} = require('expo/config-plugins');

const MARKER = '// @withWindowsBuildMemoryFix';

const PROJECT_GRADLE_SNIPPET = `
${MARKER}
// Cap CMake/Ninja parallel C++ compile & link jobs on Windows to avoid exhausting
// virtual commit memory / pagefile (LLVM ERROR: out of memory / 0x5AF) across heavy C++20 modules.
if (System.getProperty("os.name").toLowerCase().contains("win")) {
  subprojects { subproject ->
    def applyCmakeJobPoolLimit = {
      def androidExt = subproject.extensions.findByName("android")
      if (androidExt != null && androidExt.externalNativeBuild?.cmake?.path != null) {
        androidExt.defaultConfig.externalNativeBuild.cmake.arguments(
          "-DCMAKE_JOB_POOLS=compile=2",
          "-DCMAKE_JOB_POOL_COMPILE=compile",
          "-DCMAKE_JOB_POOL_LINK=compile"
        )
      }
    }
    if (subproject.state.executed) {
      applyCmakeJobPoolLimit()
    } else {
      subproject.afterEvaluate {
        applyCmakeJobPoolLimit()
      }
    }
  }
}
`;

const APP_GRADLE_SNIPPET = `
${MARKER}
if (System.getProperty("os.name").toLowerCase().contains("win")) {
  android.defaultConfig.externalNativeBuild.cmake.arguments(
    "-DCMAKE_JOB_POOLS=compile=2",
    "-DCMAKE_JOB_POOL_COMPILE=compile",
    "-DCMAKE_JOB_POOL_LINK=compile"
  )
}
`;

function setGradleProperty(properties, key, value) {
  const existing = properties.find((item) => item.type === 'property' && item.key === key);
  if (existing) {
    existing.value = value;
  } else {
    properties.push({ type: 'property', key, value });
  }
}

/**
 * Expo config plugin to prevent clang++ / Ninja OOM crashes on Windows by
 * capping Gradle parallel workers and CMake job pool concurrency.
 */
function withWindowsBuildMemoryFix(config) {
  if (process.platform === 'win32') {
    config = withGradleProperties(config, (modConfig) => {
      setGradleProperty(modConfig.modResults, 'org.gradle.parallel', 'false');
      setGradleProperty(modConfig.modResults, 'org.gradle.workers.max', '2');
      return modConfig;
    });
  }

  config = withProjectBuildGradle(config, (modConfig) => {
    if (
      modConfig.modResults.language === 'groovy' &&
      !modConfig.modResults.contents.includes(MARKER)
    ) {
      modConfig.modResults.contents += PROJECT_GRADLE_SNIPPET;
    }
    return modConfig;
  });

  config = withAppBuildGradle(config, (modConfig) => {
    if (
      modConfig.modResults.language === 'groovy' &&
      !modConfig.modResults.contents.includes(MARKER)
    ) {
      modConfig.modResults.contents += APP_GRADLE_SNIPPET;
    }
    return modConfig;
  });

  return config;
}

module.exports = withWindowsBuildMemoryFix;
