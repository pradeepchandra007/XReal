// Stub for react-native-maps — used in Expo Go (no native module available)
// Replace metro.config.js resolver entry when building a real dev build
import React from 'react';
import { View } from 'react-native';

const MapView = React.forwardRef((props, ref) => React.createElement(View, { ...props, ref }));
MapView.displayName = 'MapView';

const Marker = () => null;
const Callout = () => null;
const Circle = () => null;
const Polygon = () => null;
const Polyline = () => null;

export const PROVIDER_GOOGLE = 'google';
export const PROVIDER_DEFAULT = null;

export { Marker, Callout, Circle, Polygon, Polyline };
export default MapView;
