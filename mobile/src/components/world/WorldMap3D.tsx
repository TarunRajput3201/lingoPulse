import React from 'react';
import { Platform } from 'react-native';
import type { WorldDestination, WorldMap3DProps } from './WorldMap3D.web';

export type { WorldDestination, WorldMap3DProps };

export const WorldMap3D: React.FC<WorldMap3DProps> = (props) => {
  if (Platform.OS === 'web') {
    const WebWorld = require('./WorldMap3D.web').WorldMap3D;
    return <WebWorld {...props} />;
  }
  const NativeWorld = require('./WorldMap3D.native').WorldMap3D;
  return <NativeWorld {...props} />;
};
