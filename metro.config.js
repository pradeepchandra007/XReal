const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Stub react-native-maps when running in Expo Go (no native module support)
// Remove the extraNodeModules entry when using a development build
config.resolver.extraNodeModules = {
  'react-native-maps': path.resolve(__dirname, 'mocks/react-native-maps.js'),
};

module.exports = config;
