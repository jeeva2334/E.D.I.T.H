const {
  withAppBuildGradle,
  withMainApplication,
  withProjectBuildGradle,
} = require('expo/config-plugins');

const MARKER = '// @withOnnxRuntimeGradleFix';

const PROJECT_GRADLE_SNIPPET = `
${MARKER}
// Gradle 9 removed org.gradle.util.VersionNumber, which onnxruntime-react-native references.
class CompatVersionNumber implements Comparable<CompatVersionNumber> {
  final List<Integer> parts
  CompatVersionNumber(String v) {
    this.parts = (v ?: "0").split(/[^0-9]+/).findAll { it }.collect { it.toInteger() }
  }
  static CompatVersionNumber parse(String v) {
    return new CompatVersionNumber(v)
  }
  int compareTo(CompatVersionNumber other) {
    int maxLen = Math.max(this.parts.size(), other.parts.size())
    for (int i = 0; i < maxLen; i++) {
      int a = i < this.parts.size() ? this.parts[i] : 0
      int b = i < other.parts.size() ? other.parts[i] : 0
      if (a != b) return a <=> b
    }
    return 0
  }
}
allprojects {
  ext.VersionNumber = CompatVersionNumber
}
`;

/**
 * Expo config plugin to polyfill Gradle's removed VersionNumber class and ensure
 * onnxruntime-react-native is linked and registered in MainApplication.kt.
 */
function withOnnxRuntimeGradleFix(config) {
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
      !modConfig.modResults.contents.includes("project(':onnxruntime-react-native')")
    ) {
      modConfig.modResults.contents = modConfig.modResults.contents.replace(
        /dependencies\s*\{/,
        "dependencies {\n    implementation project(':onnxruntime-react-native')",
      );
    }
    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    if (modConfig.modResults.language !== 'kt') {
      return modConfig;
    }
    let contents = modConfig.modResults.contents;
    if (!contents.includes('OnnxruntimePackage()')) {
      contents = contents.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{[\s\S]*?)(\n\s*\})/,
        '$1\n          add(ai.onnxruntime.reactnative.OnnxruntimePackage())$2',
      );
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  return config;
}

module.exports = withOnnxRuntimeGradleFix;
module.exports.PROJECT_GRADLE_SNIPPET = PROJECT_GRADLE_SNIPPET;
