import React from "react";
import { Image } from "expo-image";

const logo = require("../assets/images/bhushan-logo.png");

export function Logo({ width = 120, testID }: { width?: number; testID?: string }) {
  return (
    <Image
      source={logo}
      style={{ width, height: width, borderRadius: 8 }}
      contentFit="contain"
      testID={testID}
    />
  );
}
