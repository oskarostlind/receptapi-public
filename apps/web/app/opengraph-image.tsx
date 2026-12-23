import { ImageResponse } from "next/og";

export const alt = "ReceptAPI – svenska recept som strukturerad data";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: "flex", background: "#f3f5f1", color: "#15201b", fontFamily: "serif", padding: 72, flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div style={{ width: 96, height: 96, borderRadius: 22, background: "#a8283b", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg viewBox="0 0 64 64" width="96" height="96">
              <g fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 12v10M27 12v10M34 12v10" />
                <path d="M20 22c0 5 3 8 7 8s7-3 7-8" />
                <path d="M27 30v22" />
                <path d="M44 18c4 0 6 2 6 6v4c0 3 1 4 3 4-2 0-3 1-3 4v4c0 4-2 6-6 6" />
              </g>
            </svg>
          </div>
          <div style={{ display: "flex", fontSize: 56, fontWeight: 700 }}>
            <span>Recept</span>
            <span style={{ color: "#a8283b" }}>API</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.05, maxWidth: 1000 }}>Svenska recept som strukturerad data.</div>
          <div style={{ fontSize: 30, color: "#4b5a52" }}>Ingredienser · allergener · steg · portionsskalning · ett API</div>
        </div>
        <div style={{ fontSize: 26, color: "#4b5a52" }}>receptapi.se</div>
      </div>
    ),
    size,
  );
}
