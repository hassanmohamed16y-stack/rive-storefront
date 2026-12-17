import { ImageResponse } from "next/og";

// Share picture for links to the store (WhatsApp, Facebook, Telegram, X).
// Drawn by the server, so no image file has to be uploaded or kept in sync.
export const alt = "RIVÉ";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #FFF8F2 0%, #F5EBE1 55%, #E8D5C4 100%)",
        color: "#5A3E2B",
      }}
    >
      <div style={{ fontSize: 168, letterSpacing: 24, fontWeight: 700 }}>RIVÉ</div>
      <div style={{ width: 160, height: 3, background: "#945958", margin: "28px 0" }} />
      <div style={{ fontSize: 40, letterSpacing: 8, color: "#945958" }}>riveeg.com</div>
    </div>,
    size,
  );
}
