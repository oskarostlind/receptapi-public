import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: 180, height: 180, display: "flex", alignItems: "center", justifyContent: "center", background: "#a8283b" }}>
        <svg viewBox="0 0 64 64" width="150" height="150">
          <g fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 12v10M27 12v10M34 12v10" />
            <path d="M20 22c0 5 3 8 7 8s7-3 7-8" />
            <path d="M27 30v22" />
            <path d="M44 18c4 0 6 2 6 6v4c0 3 1 4 3 4-2 0-3 1-3 4v4c0 4-2 6-6 6" />
          </g>
        </svg>
      </div>
    ),
    size,
  );
}
