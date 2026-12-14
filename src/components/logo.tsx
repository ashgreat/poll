/** Two overlapping tiles: the times that work for both of us. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" fill="none" aria-hidden="true">
      <rect x="1.25" y="1.25" width="18" height="18" rx="5" fill="#fff" stroke="#4d1f1f" strokeWidth="2.5" />
      <rect x="10.75" y="10.75" width="18" height="18" rx="5" fill="#c4f5f5" stroke="#4d1f1f" strokeWidth="2.5" />
      <path d="M12 12h6.5a1 1 0 0 1 1 1v5a1.5 1.5 0 0 1-1.5 1.5H13a1 1 0 0 1-1-1V12z" fill="#ff5c4d" />
    </svg>
  )
}
