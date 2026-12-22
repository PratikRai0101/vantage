const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
// Preserve Expo's asset defaults; bundle the untextured miniature and the packed race offline.
config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'glb', 'bin'])];
module.exports = config;
