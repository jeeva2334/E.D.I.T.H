const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Allows cleartext `http://` network requests on Android 9+ for local/LAN MCP
 * and OAuth endpoints.
 */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return mod;
  });
};
