// Stub for react-native-maps — used in Expo Go (no native module available)
const React = require('react');
const { View } = require('react-native');

const MapView = React.forwardRef((props, ref) => React.createElement(View, { ...props, ref }));
MapView.displayName = 'MapView';

const Marker = () => null;
const Callout = () => null;
const Circle = () => null;
const Polygon = () => null;
const Polyline = () => null;

module.exports = MapView;
module.exports.default = MapView;
module.exports.Marker = Marker;
module.exports.Callout = Callout;
module.exports.Circle = Circle;
module.exports.Polygon = Polygon;
module.exports.Polyline = Polyline;
module.exports.PROVIDER_GOOGLE = 'google';
module.exports.PROVIDER_DEFAULT = null;
