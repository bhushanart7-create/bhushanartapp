import React from "react";
import { View, Text, StyleSheet } from "react-native";
import { theme } from "@/src/theme";

const MAP: Record<string, { label: string; bg: string; fg: string }> = {
  pending: { label: "Payment Pending", bg: "#FFF3E0", fg: "#B26A00" },
  paid: { label: "Paid", bg: "#E8F1EC", fg: "#3E7755" },
  cod_pending: { label: "COD — Confirmed", bg: "#EAF1F4", fg: "#4A6C7B" },
  enquiry: { label: "WhatsApp Enquiry", bg: "#E8F5E9", fg: "#1B8F4D" },
  confirmed: { label: "Confirmed", bg: "#E8F1EC", fg: "#3E7755" },
  packed: { label: "Packed", bg: "#EAF1F4", fg: "#4A6C7B" },
  shipped: { label: "Shipped", bg: "#EDE7F6", fg: "#5E35B1" },
  delivered: { label: "Delivered", bg: "#E8F5E9", fg: "#1B8F4D" },
  cancelled: { label: "Cancelled", bg: "#FDECEA", fg: "#C0392B" },
  payment_failed: { label: "Payment Failed", bg: "#FDECEA", fg: "#C0392B" },
};

export function OrderStatusBadge({ status }: { status: string }) {
  const s = MAP[status] || { label: status, bg: theme.colors.surfaceTertiary, fg: theme.colors.muted };
  return (
    <View style={[styles.badge, { backgroundColor: s.bg }]}>
      <Text style={[styles.text, { color: s.fg }]}>{s.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: theme.radius.pill },
  text: { fontSize: 11, fontWeight: "800", letterSpacing: 0.3 },
});
