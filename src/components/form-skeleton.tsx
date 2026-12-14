/** Stands in for the poll form at roughly its real size while the session loads. */
export function FormSkeleton() {
  return (
    <div className="stack" style={{ '--gap': '20px' } as React.CSSProperties} aria-hidden="true">
      <div className="card skeleton-card" style={{ height: 290 }} />
      <div className="card skeleton-card" style={{ height: 640 }} />
      <div className="card skeleton-card" style={{ height: 300 }} />
    </div>
  )
}
