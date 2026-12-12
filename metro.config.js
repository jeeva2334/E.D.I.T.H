const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

if (!config.resolver.assetExts.includes('onnx')) {
  config.resolver.assetExts.push('onnx');
}

// Avoid Worker.postMessage OOM when bundling large ONNX assets (>250 MB) in release builds.
config.maxWorkers = 1;

module.exports = config;
