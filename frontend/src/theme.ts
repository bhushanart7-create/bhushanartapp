export const theme = {
  colors: {
    surface: "#FAFAFA",
    onSurface: "#1A1A1A",
    surfaceSecondary: "#F2F2F0",
    onSurfaceSecondary: "#333333",
    surfaceTertiary: "#EAEAEA",
    onSurfaceTertiary: "#444444",
    surfaceInverse: "#1A1A1A",
    onSurfaceInverse: "#FAFAFA",
    brand: "#B35B47",
    brandPrimary: "#B35B47",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#D98A7A",
    onBrandSecondary: "#1A1A1A",
    brandTertiary: "#F5E4E0",
    onBrandTertiary: "#8F4231",
    success: "#3E7755",
    onSuccess: "#FFFFFF",
    warning: "#D2913A",
    onWarning: "#FFFFFF",
    error: "#A34141",
    onError: "#FFFFFF",
    info: "#4A6C7B",
    onInfo: "#FFFFFF",
    border: "#E0E0E0",
    borderStrong: "#BDBDBD",
    divider: "#EBEBEB",
    muted: "#6E6E6E",
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
    xxxl: 48,
  },
  radius: {
    sm: 6,
    md: 12,
    lg: 20,
    pill: 999,
  },
  font: {
    // Serif system fonts. iOS: "Georgia"/"Times New Roman"; Android: "serif"
    display: undefined as string | undefined,
    text: undefined as string | undefined,
  },
  images: {
    auth_bg:
      "https://images.unsplash.com/photo-1605721911519-3dfeb3be25e7?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHwxfHxtb2Rlcm4lMjBhYnN0cmFjdCUyMGFydCUyMHBhaW50aW5nfGVufDB8fHx8MTc4NjY5NjExMHww&ixlib=rb-4.1.0&q=85",
    empty_gallery:
      "https://images.unsplash.com/photo-1765137102463-95933b20b481?crop=entropy&cs=srgb&fm=jpg&ixid=M3w3NTY2Njl8MHwxfHNlYXJjaHwxfHxlbXB0eSUyMGFydCUyMGdhbGxlcnklMjB3YWxsfGVufDB8fHx8MTc4NjY5NjExNXww&ixlib=rb-4.1.0&q=85",
  },
};

import { Platform } from "react-native";

export const serifFont =
  Platform.select({ ios: "Georgia", android: "serif", default: "Georgia" }) || undefined;
